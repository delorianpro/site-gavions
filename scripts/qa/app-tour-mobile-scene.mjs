import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { openHarness, sleep, waitUntil } from './browser.mjs';
import { outputDir } from './config.mjs';

const require = createRequire(import.meta.url);
const axe = await readFile(require.resolve('axe-core/axe.min.js'), 'utf8');
const h = await openHarness(outputDir('app-tour-mobile-scene'));
const ids = ['inicio', 'cameras', 'alertas', 'protecao', 'imoveis'];
const bulletCounts = { inicio: 3, cameras: 3, alertas: 4, protecao: 4, imoveis: 3 };
const results = [], recordings = [], traces = [];
function check(name, pass, details) {
  results.push({ name, pass: !!pass, details });
  console.log(JSON.stringify({ name, pass: !!pass }));
  assert.ok(pass, name);
}
const snapshot = `(() => {
  const root = document.querySelector('[data-app-tour]'), stage = root.firstElementChild;
  const phone = root.querySelector('[data-phone]'), panel = root.querySelector('[role=tabpanel][data-active=true]');
  const menu = root.querySelector('[role=tablist]'), details = panel.querySelector('[data-tour-details]'),siteCta=document.querySelector('[data-mobile-cta]'),header=document.querySelector('[data-header]');
  const rect = e => { if(!e)return null;const r=e.getBoundingClientRect(); return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,width:r.width,height:r.height}; };
  return {active:root.dataset.activeStep, screen:root.querySelector('[data-tour-screen]:not([hidden])').dataset.tourScreen,
    panel:panel.id, tab:root.querySelector('[aria-selected=true]').id, count:root.querySelectorAll('[data-phone]').length,
    samePhone:phone===window.__scenePhone, phone:rect(phone), menu:rect(menu), gutter:parseFloat(getComputedStyle(root).getPropertyValue('--gutter')), stage:rect(stage), root:rect(root),
    start:root.getBoundingClientRect().top+scrollY, step:(root.getBoundingClientRect().height-stage.getBoundingClientRect().height)/5,
    expanded:root.dataset.expanded==='true', overlay:rect(panel), details:rect(details),
    detailsScroll:details.scrollTop, detailsHeight:details.scrollHeight, detailsClient:details.clientHeight,
    title:panel.querySelector('h3').textContent, bullets:panel.querySelectorAll('li').length,
    hiddenDetails:details.inert, header:rect(document.querySelector('[data-header]')), headerHidden:document.querySelector('[data-header]').inert,
    width:innerWidth,height:innerHeight,y:scrollY, overflow:document.documentElement.scrollWidth>innerWidth,
    chromeHidden:header.inert&&siteCta.inert&&siteCta.parentElement.inert&&getComputedStyle(header).visibility==='hidden'&&getComputedStyle(siteCta.parentElement).visibility==='hidden',chromeRestored:!header.inert&&!siteCta.inert&&!siteCta.parentElement.inert,localCta:!!root.querySelector('[data-tour-cta]'),hint:root.querySelector('[data-visible]').dataset.visible, focus:document.activeElement.id,
    screenOpacity:[...root.querySelectorAll('[data-tour-screen]')].map(e=>Number(getComputedStyle(e).opacity)),
    appNav:[...root.querySelector('[data-tour-screen]:not([hidden])').querySelectorAll('[data-app-navigation]')].map(e=>({id:e.dataset.appNavigation,...rect(e)}))};
})()`;
const state = sid => h.evaluate(sid, snapshot);
const stable = (a,b) => ['top','bottom','left','right','width','height'].every(k=>Math.abs(a[k]-b[k])<.6);
const synced = (s,id) => s.active===id && s.screen===id && s.panel==='p-'+id && s.tab==='t-'+id;
async function jump(sid,y) {
  await h.evaluate(sid,`scrollTo({top:${y},behavior:'instant'})`); await sleep(100);
}
async function tap(sid,selector) {
  const p=await h.evaluate(sid,`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  await h.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p]},sid);
  await h.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]},sid);
  await sleep(370);
}
async function select(sid,id) { await tap(sid,'#t-'+id); check('menu tap '+id,synced(await state(sid),id)); }
async function gesture(sid,distance,y) {
  const s=await state(sid);
  // Stage swipes start on the reader background; swipes inside expanded copy
  // deliberately keep their original center coordinate and native scrolling.
  const start = y ?? (distance > 0 ? Math.min(s.height-40,s.menu.bottom+Math.max(170,Math.abs(distance)+30)) : s.menu.bottom+30);
  const x = y === undefined ? s.root.left+6 : s.width/2;
  const travel = distance + Math.sign(distance)*16;
  await h.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y:start}]},sid);
  for(let i=1;i<=10;i++) {
    await h.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:start-travel*i/10}]},sid);
    await sleep(40);
  }
  await sleep(100);
  await h.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]},sid);
  await sleep(150);
}
async function watch(sid) {
  await h.evaluate(sid,`window.__sceneFrames=[];window.__sceneWatching=true;requestAnimationFrame(function frame(){window.__sceneFrames.push(${snapshot});if(window.__sceneWatching)requestAnimationFrame(frame)})`);
}
async function finishWatch(sid,name,phone) {
  const frames=await h.evaluate(sid,'window.__sceneWatching=false;window.__sceneFrames');
  traces.push({name,frames});
  check(name+' handset stable in every animation frame',frames.length>2&&frames.every(f=>stable(phone,f.phone)&&f.samePhone&&f.count===1),{frames:frames.length});
  check(name+' site header and CTA remain hidden throughout every frame',frames.every(f=>f.chromeHidden&&!f.localCta));
  check(name+' no blank intermediate screen',frames.every(f=>f.screenOpacity.reduce((a,b)=>a+b,0)>.85));
}
let failed;
try {
  for(const [width,height] of (process.env.QA_TOUR_EDGE_ONLY==='1' ? [] : [[320,568],[360,640],[375,667],[390,844],[393,852],[412,915],[430,932]].filter(([width])=>!process.env.QA_TOUR_WIDTHS||process.env.QA_TOUR_WIDTHS.split(',').map(Number).includes(width)))) {
    const name=`${width}x${height}`,sid=await h.createPage(name,{width,height,mobile:true,readOnly:true});
    await h.evaluate(sid,`void(window.__scenePhone=document.querySelector('#app [data-phone]'))`);
    let s=await state(sid);
    check(name+' normal header before presentation',!s.headerHidden);
    // Native entry; the first screen appears before any step boundary.
    await jump(sid,s.start-100); await gesture(sid,150);
    s=await state(sid);
    check(name+' native entry with first screen and hidden header',synced(s,'inicio')&&s.headerHidden&&s.menu.top>=0&&s.phone.bottom<=height+1,s);
    check(name+' initial exploration hint',s.hint==='true');
    const phone=s.phone;
    const expected=Math.min(width-2*s.gutter-16,(height-s.menu.bottom-4)/2.1);
    check(name+' maximizes width within available height and keeps ratio',Math.abs(phone.width-expected)<2&&Math.abs(phone.height/phone.width-2.1)<.01,{phone,expected});
    check(name+' all five menu controls visible',await h.evaluate(sid,`[...document.querySelectorAll('[data-tour-tab]')].every(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight})`));
    const record = process.env.QA_TOUR_RECORD==='1' && [320,390].includes(width) ? await h.record(sid,'scene-'+name) : null;
    // Stage gestures move to one stable scroll coordinate; geometry stays native.
    await h.evaluate(sid,`window.__sceneScrollTo=window.scrollTo;window.__sceneScrollCalls=[];window.scrollTo=(...a)=>{window.__sceneScrollCalls.push(a);return window.__sceneScrollTo(...a)}`);
    await watch(sid);
    for(let i=1;i<5;i++) {
      await gesture(sid,s.step);
      s=await state(sid);
      check(name+' one native gesture advances '+ids[i],synced(s,ids[i])&&!s.expanded&&stable(phone,s.phone),s);
    }
    for(let i=3;i>=0;i--) {
      await gesture(sid,-s.step);
      s=await state(sid);
      check(name+' native reverse '+ids[i],synced(s,ids[i])&&stable(phone,s.phone),s);
    }
    await finishWatch(sid,name+' native cycle',phone);
    check(name+' one scroll coordinate per intentional stage gesture',await h.evaluate(sid,"window.__sceneScrollCalls.length===8&&window.__sceneScrollCalls.every(a=>a[0].behavior==='instant')"));
    await h.evaluate(sid,'window.scrollTo=window.__sceneScrollTo');
    check(name+' hint stays dismissed after return',s.hint==='false');
    for(const id of ids) {
      await select(sid,id);s=await state(sid);
      check(name+' collapsed summary preserves the interface '+id,s.overlay.height<s.phone.height*.5&&s.hiddenDetails&&s.bullets===bulletCounts[id]&&!s.overflow&&stable(phone,s.phone),s);
      const before=s;
      await watch(sid); await tap(sid,'[role=tabpanel][data-active=true] button[aria-expanded]');
      s=await state(sid);
      check(name+' full copy expands above same phone '+id,s.expanded&&!s.hiddenDetails&&s.details.height>0&&s.details.top>=s.menu.bottom&&stable(phone,s.phone)&&Math.abs(s.root.height-before.root.height)<1&&s.y===before.y,s);
      await finishWatch(sid,name+' expansion '+id,phone);
      if(id==='inicio') await h.screenshot(sid,name+'-expanded.png');
      // Reach every paragraph and bullet without document progression or chaining.
      await gesture(sid,180,s.details.top+Math.min(s.details.height-20,170));
      await h.evaluate(sid,`document.querySelector('[role=tabpanel][data-active=true] [data-tour-details]').scrollTop=1e6`);
      const end=await state(sid);
      check(name+' complete internal reading stays on current stage '+id,synced(end,id)&&end.y===before.y&&end.detailsScroll+end.detailsClient>=end.detailsHeight-2,end);
      await gesture(sid,150,end.details.top+Math.min(end.details.height-20,100));
      check(name+' overscroll does not change stages '+id,(await state(sid)).y===before.y);
      await tap(sid,'[role=tabpanel][data-active=true] button[aria-expanded]');s=await state(sid);
      check(name+' collapse restores summary without moving phone '+id,!s.expanded&&stable(phone,s.phone)&&s.y===before.y);
      await tap(sid,'[role=tabpanel][data-active=true] button[aria-expanded]');
      await select(sid,ids[(ids.indexOf(id)+1)%5]);
      check(name+' changing step collapses text '+id,!(await state(sid)).expanded);
    }
    await select(sid,'inicio');
    await h.screenshot(sid,name+'-collapsed.png');
    // The floating card intentionally covers the handset's bottom controls;
    // the section's top menu remains the primary touch navigation on mobile.
    for(const id of ['cameras','alertas','protecao','inicio']) {
      await tap(sid,`#t-${id}`);
      check(name+' synchronized top-menu tap '+id,synced(await state(sid),id));
    }
    await tap(sid,'[data-tour-screen="inicio"] button[aria-label="Ver todos os imóveis"]');
    check(name+' property selector opens fifth stage',synced(await state(sid),'imoveis'));
    await tap(sid,'[data-tour-screen="imoveis"] button[aria-label="Voltar ao início do app"]');
    check(name+' property back control',synced(await state(sid),'inicio'));
    await h.evaluate(sid,axe);
    for(const expanded of [false,true]) {
      if(expanded)await tap(sid,'[role=tabpanel][data-active=true] button[aria-expanded]');
      const violations=await h.evaluate(sid,`axe.run(document.querySelector('#app'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa','best-practice']}}).then(r=>r.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})))`);
      check(name+' Axe '+(expanded?'expanded':'collapsed'),violations.length===0,violations);
    }
    await select(sid,'imoveis');s=await state(sid);
    await gesture(sid,s.step*2);
    s=await state(sid);check(name+' natural exit restores site chrome after last step',s.chromeRestored&&!s.headerHidden&&s.menu.bottom<0,s);
    await gesture(sid,-s.step*2);s=await state(sid);
    check(name+' native upward reentry',s.headerHidden&&synced(s,'imoveis')&&stable(phone,s.phone),s);
    await jump(sid,s.start-160);s=await state(sid);
    check(name+' upward exit restores site header and CTA',s.chromeRestored&&!s.headerHidden&&!s.overflow,s);
    if(record)recordings.push(await record());
    await h.send('Page.close',{},sid);
  }
  const sid=await h.createPage('edge-cases',{width:390,height:844,mobile:true,readOnly:true});
  await h.evaluate(sid,'void(window.__scenePhone=document.querySelector("#app [data-phone]"))');
  let s=await state(sid);await jump(sid,s.start+2.5*s.step);
  check('restored native document coordinate selects correct screen',synced(await state(sid),'alertas'));
  await h.send('Page.reload',{},sid);await sleep(1000);
  await waitUntil(()=>h.evaluate(sid,`document.querySelector('[data-app-tour]')?.dataset.scrollytelling==='mobile-scene'&&!document.querySelector('#f-nome').disabled`),'reload hydration');
  await h.evaluate(sid,'void(window.__scenePhone=document.querySelector("#app [data-phone]"))');
  check('reload restores selected stage',synced(await state(sid),'alertas'),await state(sid));
  for(const [width,height,mobile]of[[390,760,true],[390,844,true],[390,480,true],[390,844,true],[1366,768,false],[1280,600,false],[390,844,true]]){
    await h.send('Emulation.setDeviceMetricsOverride',{width,height,mobile,deviceScaleFactor:1},sid);await sleep(450);s=await state(sid);
    check('resize '+width+'x'+height+' preserves screen, node and header',synced(s,'alertas')&&s.samePhone&&(s.headerHidden||(width>=700&&s.step===0&&s.menu.top>=s.header.bottom-1))&&!s.overflow,s);
  }
  await select(sid,'inicio');
  await h.evaluate(sid,'document.getElementById("t-inicio").focus({preventScroll:true})');
  await h.send('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowRight',code:'ArrowRight',windowsVirtualKeyCode:39},sid);
  await h.send('Input.dispatchKeyEvent',{type:'keyUp',key:'ArrowRight',code:'ArrowRight',windowsVirtualKeyCode:39},sid);await sleep(350);
  check('accessible tab keyboard navigation',synced(await state(sid),'cameras')&&(await state(sid)).focus==='t-cameras');
  const beforePageDown=await state(sid);
  await h.send('Input.dispatchKeyEvent',{type:'keyDown',key:'PageDown',code:'PageDown',windowsVirtualKeyCode:34},sid);
  await h.send('Input.dispatchKeyEvent',{type:'keyUp',key:'PageDown',code:'PageDown',windowsVirtualKeyCode:34},sid);await sleep(600);
  check('PageDown keeps native document navigation',(await state(sid)).y>beforePageDown.y);
  await select(sid,'inicio');s=await state(sid);
  await h.evaluate(sid,axe);
  await h.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:50,y:40},sid);
  const hoverViolations=await h.evaluate(sid,`axe.run(document.querySelector('#app'),{runOnly:{type:'rule',values:['color-contrast']}}).then(r=>r.violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)})))`);
  check('selected mobile tab keeps contrast while hovered',hoverViolations.length===0,hoverViolations);
  await h.send('Input.dispatchMouseEvent',{type:'mouseWheel',x:195,y:300,deltaX:0,deltaY:s.step},sid);await sleep(450);
  check('wheel progresses without a text reading phase',synced(await state(sid),'cameras'));
  await h.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:44,bottom:34,left:0,right:0}},sid);await sleep(300);
  await select(sid,'inicio');s=await state(sid);
  check('safe areas protect notch and home indicator',s.menu.top>=44&&s.phone.bottom<=810&&s.menu.bottom<=s.phone.top&&!s.overflow,s);
  await h.screenshot(sid,'safe-area-390x844.png');
  await h.send('Emulation.setDeviceMetricsOverride',{width:568,height:320,mobile:true,deviceScaleFactor:1},sid);
  await h.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:0,bottom:21,left:44,right:44}},sid);await sleep(300);
  await select(sid,'inicio');s=await state(sid);
  check('landscape safe areas protect both menus and entire phone',s.menu.left>=44&&s.menu.right<=524&&s.phone.left>=44&&s.phone.right<=524&&s.phone.bottom<=299&&!s.overflow,s);
  await tap(sid,'[role=tabpanel][data-active=true] button[aria-expanded]');s=await state(sid);
  check('short landscape keeps full copy internally scrollable',s.expanded&&s.details.top>=s.menu.bottom&&s.detailsHeight>s.detailsClient,s);
  await h.screenshot(sid,'safe-area-568x320-expanded.png');
  await h.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,mobile:true,deviceScaleFactor:1},sid);
  await h.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:0,bottom:0,left:0,right:0}},sid);await sleep(300);
  await select(sid,'inicio');s=await state(sid);
  // One fast swipe must consume its own momentum without skipping stages.
  if(s.expanded) {
    await tap(sid,'[role=tabpanel][data-active=true] button[aria-expanded]');
    s=await state(sid);
  }
  // The guide now extends past the phone. Its action occupies the old 700px
  // origin, where Chromium retargets touch to that button. Exercise the exposed
  // canvas so this remains a stage gesture rather than a native control swipe.
  const flingStart=s.menu.bottom+Math.max(170,s.step+30);
  await h.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:s.root.left+6,y:flingStart}]},sid);
  for(let i=1;i<=6;i++){
    await h.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:s.root.left+6,y:flingStart-i*40}]},sid);await sleep(12);
  }
  await h.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]},sid);await sleep(900);
  let fling=await state(sid);
  check('fast fling advances exactly one screen and absorbs momentum',synced(fling,'cameras')&&Math.abs(fling.y-(fling.start+1.5*fling.step))<2&&fling.samePhone&&!fling.overflow,fling);
  const reduced=await h.createPage('reduced',{width:320,height:568,mobile:true,reduced:true,readOnly:true});
  await h.evaluate(reduced,'void(window.__scenePhone=document.querySelector("#app [data-phone]"))');
  s=await state(reduced);await jump(reduced,s.start+50);
  await select(reduced,'protecao');await tap(reduced,'[role=tabpanel][data-active=true] button[aria-expanded]');
  check('reduced motion removes transitions and hint animation',await h.evaluate(reduced,`(()=>{const r=document.querySelector('[data-app-tour]');return [...r.querySelectorAll('[data-tour-screen],[data-tour-details],button[aria-expanded] svg')].every(e=>getComputedStyle(e).transitionDuration.split(',').every(d=>parseFloat(d)<=.00001))&&r.getAnimations({subtree:true}).every(a=>a.playState!=='running')})()`));
  check('no runtime or hydration errors',h.logs.errors.length===0&&h.logs.console.length===0,{errors:h.logs.errors,console:h.logs.console});
} catch(error) { failed=String(error); }
finally {
  await writeFile(h.output+'/report.json',JSON.stringify({results,recordings,failed,errors:h.logs.errors,console:h.logs.console},null,2));
  await writeFile(h.output+'/frames.json',JSON.stringify(traces));
  await h.stop();
}
if(failed)throw new Error(failed);

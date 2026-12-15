import assert from 'node:assert/strict';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { openHarness, sleep, waitUntil } from './browser.mjs';
import { outputDir } from './config.mjs';

// Begin BEFORE the entry boundary. Native CDP streams deliberately exercise
// non-cancelable packets and keys whose first keydown was outside the tour.
// A data attribute alone cannot prove that the handset physically expanded.
const h = await openHarness(outputDir('app-tour-desktop-state'));
const ids = ['inicio', 'cameras', 'alertas', 'protecao', 'imoveis'];
const results = [], traces = [];
const groups=process.env.QA_TOUR_STATE_GROUP?.split(',');
const run=group=>!groups||groups.includes(group);
const approved = process.env.QA_ENTRY_APPROVED_FILE
  ? JSON.parse(await readFile(process.env.QA_ENTRY_APPROVED_FILE, 'utf8')).find(s => s.mode === 'pinned' && s.point === 'keyboard').after : null;
const probe = `(() => {
 const r=document.querySelector('[data-app-tour]'),p=r.querySelector('[data-phone]'),slot=r.querySelector('[data-tour-phone-slot]'),bar=r.querySelector('[data-tour-menu]'),b=bar.getBoundingClientRect(),box=p.getBoundingClientRect(),header=document.querySelector('[data-header]');
 const rect=e=>e.getBoundingClientRect().toJSON();
 const targetScale=Math.max(1,Math.min((innerHeight-b.height-24)/p.offsetHeight,(r.getBoundingClientRect().right-box.left-8)/p.offsetWidth));
 return {time:performance.now(),phase:r.dataset.tourPhase,index:${JSON.stringify(ids)}.indexOf(r.dataset.activeStep),active:r.dataset.activeStep,
 screen:r.querySelector('[data-screen-active=true]').dataset.tourScreen,selected:r.querySelector('[aria-selected=true]').id,
 y:scrollY,start:r.getBoundingClientRect().top+scrollY-header.getBoundingClientRect().height,
 step:(r.getBoundingClientRect().height-r.firstElementChild.getBoundingClientRect().height)/5,enabled:r.dataset.scrollytelling==='true',
 scale:new DOMMatrix(getComputedStyle(slot).transform).a,targetScale,phone:rect(p),baseHeight:p.offsetHeight,menu:rect(bar),root:rect(r),
 samePhone:p===window.__statePhone,count:r.querySelectorAll('[data-phone]').length,headerHidden:header.inert,
 viewportHeight:innerHeight,stageTop:r.firstElementChild.firstElementChild.getBoundingClientRect().top,
 visible:Math.max(0,Math.min(box.bottom,innerHeight)-Math.max(box.top,Math.max(0,header.getBoundingClientRect().bottom)))/box.height,
 opacity:[...r.querySelectorAll('[data-tour-screen]')].reduce((sum,e)=>sum+(e.hidden||getComputedStyle(e).visibility==='hidden'?0:+getComputedStyle(e).opacity),0),
 animations:slot.getAnimations().map(a=>({duration:a.effect.getTiming().duration,easing:a.effect.getTiming().easing,time:a.currentTime})),
 overflow:document.documentElement.scrollWidth>innerWidth};
})()`;
const state = sid => h.evaluate(sid, probe);
function check(name, pass, detail) {
  results.push({ name, pass: !!pass, detail }); console.log(JSON.stringify({ name, pass: !!pass })); assert.ok(pass, name);
}
const synced = (s, id) => s.active === id && s.screen === id && s.selected === 't-' + id;
const physicallyActive = s => s.phase === 'active' && Math.abs(s.scale-s.targetScale)<.001
  && Math.abs(s.phone.height-s.baseHeight*s.targetScale)<1 && Math.abs(s.menu.top)<1
  && Math.abs(s.stageTop)<1 && Math.abs(s.phone.top-(s.menu.bottom+8))<1 && s.phone.bottom<=s.viewportHeight+1;
async function create(label, width=1920, height=960, reduced=false, query='') {
  const sid = await h.createPage(label, { width, height, reduced, readOnly:true, query });
  await h.evaluate(sid, "void(window.__statePhone=document.querySelector('#app [data-phone]'))"); return sid;
}
async function prepare(sid) {
  const s=await state(sid);
  await h.evaluate(sid, `scrollTo({top:${s.start-760},behavior:'instant'});document.activeElement.blur()`); await sleep(500);
  const base=await state(sid); check('fixture starts before half the compact handset is visible',base.visible<.5&&base.phase!=='active',base); return base;
}
async function watch(sid) {
  await h.evaluate(sid, `window.__stateFrames=[];window.__stateEvents=[];window.__stateWatching=true;
  for(const type of ['wheel','keydown'])addEventListener(type,e=>window.__stateEvents.push({time:performance.now(),type,cancelable:e.cancelable,repeat:e.repeat,deltaY:e.deltaY,deltaMode:e.deltaMode}),{passive:true});
  requestAnimationFrame(function sample(){if(!window.__stateWatching)return;window.__stateFrames.push(${probe});requestAnimationFrame(sample)})`);
}
async function finish(sid, name) {
  const data=await h.evaluate(sid,'window.__stateWatching=false;({frames:window.__stateFrames,events:window.__stateEvents})'); traces.push({name,...data});
  check(name+' never navigates with a physically compact active handset', data.frames.length>8&&data.frames.every(s=>s.phase!=='active'||physicallyActive(s)),data.frames.filter(s=>s.phase==='active'&&!physicallyActive(s)));
  // Desktop's approved screenIn starts at opacity .5; test for absent frames,
  // without treating that intentional entrance fade as a rendering failure.
  check(name+' retains one handset, synchronized screens and visible content in every frame',data.frames.every(s=>s.samePhone&&s.count===1&&synced(s,ids[s.index])&&s.opacity>=.499&&!s.overflow&&Math.abs(s.phone.height/s.phone.width-2.1)<.01));
  return data;
}
async function active(sid,id) {
  try { await waitUntil(async()=>{const s=await state(sid);return physicallyActive(s)&&(!id||synced(s,id))},'physical expansion and selected screen'); }
  catch(error) { console.error(JSON.stringify(await state(sid)));throw error; }
  return state(sid);
}
async function key(sid,key,type='keyDown',autoRepeat=false) {
  await h.send('Input.dispatchKeyEvent',{type,key,code:key===' '?'Space':key,windowsVirtualKeyCode:{ArrowDown:40,ArrowUp:38,PageDown:34,PageUp:33,' ':32}[key],autoRepeat,
    ...(key===' '&&type==='keyDown'?{text:' ',unmodifiedText:' '}:{})},sid);
}
async function press(sid,k) { await key(sid,k);await key(sid,k,'keyUp'); }
async function wheel(sid,delta=100,delay=40,x=10) {
  await h.send('Input.dispatchMouseEvent',{type:'mouseWheel',x,y:400,deltaX:0,deltaY:delta},sid);await sleep(delay);
}
async function held(sid,k,count=38) {
  await key(sid,k);for(let i=0;i<count;i++){await sleep(35);await key(sid,k,'keyDown',true)}await key(sid,k,'keyUp');
}
async function menu(sid,id) { await h.evaluate(sid,`document.getElementById('t-${id}').click();document.activeElement.blur()`);return active(sid,id); }
let failure;
try {
  if(run('native'))for(const kind of ['held-key-before-gate','native-scrollbar','native-continuous']) {
    const sid=await create(kind);await prepare(sid);await watch(sid);
    const stop=process.env.QA_TOUR_RECORD==='1'?await h.record(sid,kind,{minInterval:0,maxWidth:1920,maxHeight:960}):null;
    if(kind==='held-key-before-gate')await held(sid,'ArrowDown');
    if(kind==='native-scrollbar')for(let i=0;i<18;i++)await wheel(sid,160,35,1913);
    if(kind==='native-continuous')await h.send('Input.synthesizeScrollGesture',{x:1800,y:500,yDistance:-1800,speed:1400,gestureSourceType:'mouse',preventFling:false},sid);
    await sleep(700);const end=await active(sid,'inicio'),data=await finish(sid,kind);
    check(kind+' consumes the entire incoming gesture without changing the first screen',data.frames.every(s=>s.active==='inicio'),end);
    if(kind!=='held-key-before-gate')check(kind+' actually exercised non-cancelable native wheel packets',data.events.some(e=>e.type==='wheel'&&!e.cancelable));
    check(kind+' preserves the approved 430ms expansion curve',data.frames.some(s=>s.animations.some(a=>a.duration===430&&a.easing==='cubic-bezier(0.22, 0.68, 0.25, 1)')));
    check(kind+' records real intermediate expansion sizes',data.frames.some(s=>s.scale>1.01&&s.scale<end.scale-.01));
    await press(sid,'ArrowDown');await sleep(150);check(kind+' a separate keyboard gesture advances once',synced(await active(sid),'cameras'));
    await sleep(350);await wheel(sid,-100);await sleep(450);check(kind+' switching back to mouse preserves physical expansion',synced(await active(sid),'inicio'));
    await h.screenshot(sid,kind+'.png');if(stop)traces.push({name:kind,recording:await stop()});await h.send('Page.close',{},sid);
  }

  if(run('lifecycle')){
  const sid=await create('consecutive-lifecycle');await prepare(sid);await watch(sid);await held(sid,'ArrowDown');await active(sid,'inicio');
  for(let cycle=0;cycle<3;cycle++) {
    for(const id of ids.slice(1)) { await press(sid,'ArrowDown');await active(sid,id); }
    let s=await active(sid,'imoveis');await press(sid,'ArrowDown');await sleep(750);s=await state(sid);
    check('cycle '+cycle+' last screen releases native downward scrolling',s.phase!=='active'&&s.phase!=='entering'&&s.y>s.start+5*s.step&&!s.headerHidden,s);
    await held(sid,'ArrowUp',25);s=await active(sid,'imoveis');check('cycle '+cycle+' reverse reentry only expands the last screen',synced(s,'imoveis'));
    for(const id of [...ids].reverse().slice(1)) { await press(sid,'ArrowUp');await active(sid,id); }
    await press(sid,'ArrowUp');await sleep(750);s=await state(sid);
    check('cycle '+cycle+' first screen releases native upward scrolling',s.phase!=='active'&&s.phase!=='entering'&&s.y<s.start&&!s.headerHidden,s);
    await held(sid,'ArrowDown',25);s=await active(sid,'inicio');check('cycle '+cycle+' forward reentry only expands the first screen',synced(s,'inicio'));
    await sleep(350);for(const delta of [100,80,40,20,8,4,-4,-8,-20])await wheel(sid,delta,65);
    await sleep(450);check('cycle '+cycle+' prolonged and reversing wheel tail cannot skip steps',synced(await active(sid),'cameras'));
    await sleep(350);await wheel(sid,-100);await active(sid,'inicio');
  }
  await finish(sid,'three consecutive native lifecycle cycles');await h.send('Page.close',{},sid);
  }

  if(run('geometry'))for(const [width,height] of [[1440,900],[1920,1080],[1366,768],[1366,650]]) {
    const sid=await create(width+'x'+height,width,height);await prepare(sid);await watch(sid);
    // Native scroll reaches the new half-visible gate, without a settled,
    // whole-phone fixture or a cursor restricted to the section itself.
    await h.send('Input.synthesizeScrollGesture',{x:width-30,y:height/2,yDistance:-1000,speed:900,gestureSourceType:'mouse',preventFling:false},sid);
    const end=await active(sid,'inicio');await sleep(350);const data=await finish(sid,width+'x'+height);
    const first=data.frames.find(s=>s.phase==='entering');
    check(width+'x'+height+' enters around half visibility without waiting for the menu to pin',first&&first.y<first.start&&first.visible>=.48&&first.animations.some(a=>a.duration===430),{first,end});
    check(width+'x'+height+' retains approved proportions and final viewport fit',end.phone.bottom<=height-8&&end.phone.top>=end.menu.bottom-1&&end.phone.right<=width);
    if(width===1440&&approved)check('approved final desktop phone bounds are unchanged',['x','y','width','height'].every(k=>Math.abs(end.phone[k]-approved.phone[k])<.2),{before:approved.phone,after:end.phone});
    await h.screenshot(sid,'expanded-'+width+'.png');await h.send('Page.close',{},sid);
  }

  if(run('menu')){
  const direct=await create('direct-menu-and-rapid-keys');await prepare(direct);await watch(direct);
  // A native wheel begins entry, then a deliberate menu click may redirect its
  // selected screen without replacing the already running expansion animation.
  await h.send('Input.synthesizeScrollGesture',{x:1800,y:500,yDistance:-700,speed:1800,gestureSourceType:'mouse',preventFling:false},direct);
  let s=await state(direct);
  if(s.phase==='entering') {
    await h.evaluate(direct,"window.__entryAnimation=document.querySelector('[data-tour-phone-slot]').getAnimations()[0];document.getElementById('t-alertas').click();document.activeElement.blur()");
    check('menu redirection reuses the same running expansion',await h.evaluate(direct,"document.querySelector('[data-tour-phone-slot]').getAnimations().includes(window.__entryAnimation)"));
  } else await menu(direct,'alertas');
  await active(direct,'alertas');await sleep(350);
  await press(direct,'ArrowDown');await press(direct,'ArrowUp');
  check('opposite keys in rapid succession use the synchronous current index',synced(await active(direct),'alertas'));
  for(const id of ['imoveis','inicio','protecao','cameras'])check('direct menu remains functional / '+id,synced(await menu(direct,id),id));
  await finish(direct,'menu and rapid keyboard');await h.send('Page.close',{},direct);
  }

  if(run('diagnostic'))for(const reduced of [false,true]) {
    const sid=await create('diagnostic-'+reduced,1440,900,reduced,'?appTourDebug=1');await prepare(sid);
    await held(sid,'ArrowDown');await active(sid,'inicio');
    if(process.env.QA_TOUR_EXPECT_DEBUG==='1') {
      const debug=await h.evaluate(sid,'window.__gavionsAppTourDebug?.snapshot()');
      check('development diagnostic exposes physical pose, input decisions and expansion lifecycle',debug&&debug.events.some(e=>e.type==='expansion-requested')&&debug.events.some(e=>e.type==='expansion-completed')&&debug.events.some(e=>e.type==='keydown')&&debug.current.phone.height>630,debug);
      check('diagnostic is a single explicitly enabled panel',await h.evaluate(sid,"document.querySelectorAll('[data-app-tour-debug]').length===1"));
      const directory=h.output+'/downloads';await mkdir(directory,{recursive:true});
      await h.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:directory});
      await h.evaluate(sid,"[...document.querySelector('[data-app-tour-debug]').querySelectorAll('button')].find(e=>e.textContent==='Baixar JSON').click()");
      let downloaded;
      await waitUntil(async()=>{downloaded=(await readdir(directory)).find(name=>name.endsWith('.json'));return downloaded},'diagnostic JSON download');
      const saved=JSON.parse(await readFile(directory+'/'+downloaded,'utf8'));
      check('physical-input diagnostic can be downloaded as a local JSON file',saved.schema===1&&saved.events.some(e=>e.type==='expansion-completed'));
    } else check('production excludes diagnostic panel and global even with query enabled',await h.evaluate(sid,"!window.__gavionsAppTourDebug&&!document.querySelector('[data-app-tour-debug]')"));
    if(reduced)check('reduced motion completes entry with no active handset animation',(await state(sid)).animations.length===0);
    await h.send('Page.close',{},sid);
  }
  if(run('native-options')) {
    for(const keyName of ['PageDown',' ']) {
      const sid=await create('native-key-'+keyName);await prepare(sid);await held(sid,keyName,18);await active(sid,'inicio');
      check(keyName+' held native key enters without skipping screens',synced(await state(sid),'inicio'));
      const before=(await state(sid)).y;await press(sid,keyName);await sleep(650);
      check(keyName+' remains native after entry',(await state(sid)).y>before);
      await h.send('Page.close',{},sid);
    }
    for(const reduced of [false,true]) {
      for(const [mode,delta] of [[0,8],[1,1],[2,.1]]) {
        const sid=await create('delta-'+mode+'-'+reduced,1440,900,reduced);await prepare(sid);
        // Approach with a small native gesture, then deliberately leave the
        // tour upwards to prepare a compact, outward-facing threshold fixture.
        await held(sid,'ArrowDown');await active(sid,'inicio');await press(sid,'ArrowUp');await sleep(600);
        const accepted=await h.evaluate(sid,`(()=>{const e=new WheelEvent('wheel',{deltaY:${delta},deltaMode:${mode},bubbles:true,cancelable:true});document.body.dispatchEvent(e);return e.defaultPrevented})()`);
        check('deltaMode '+mode+' enters after exit / reduced '+reduced,accepted&&synced(await active(sid),'inicio'));
        await h.send('Page.close',{},sid);
      }
      const sid=await create('continuous-wheel-reduced-'+reduced,1440,900,reduced);await prepare(sid);
      await h.send('Input.synthesizeScrollGesture',{x:1380,y:450,yDistance:-1800,speed:1400,gestureSourceType:'mouse',preventFling:false},sid);
      await sleep(500);check('continuous native wheel entry consumes its tail / reduced '+reduced,synced(await active(sid),'inicio'));await h.send('Page.close',{},sid);
    }
  }
  if(run('cursor')) {
    const sid=await create('cursor-and-native-controls',1440,900);await prepare(sid);await held(sid,'ArrowDown');await active(sid,'inicio');
    for(const location of ['left','right','control','menu','copy','canvas']) {
      await press(sid,'ArrowUp');await sleep(600);
      check(location+' fixture is compact and ready for the next inward gesture',(await state(sid)).phase==='ready');
      const point=await h.evaluate(sid,`(()=>{const r=document.querySelector('[data-app-tour]');const e=${location==='control'?"r.querySelector('[data-screen-active=true] button')":location==='menu'?"r.querySelector('[data-tour-tab]')":location==='copy'?"r.querySelector('[data-active=true] h3')":"null"};if(e){const b=e.getBoundingClientRect();return{x:b.x+b.width/2,y:b.y+b.height/2}}return{x:${location==='left'?'10':location==='right'?'document.documentElement.clientWidth-8':"r.getBoundingClientRect().x+6"},y:400}})()`);
      await h.send('Input.dispatchMouseEvent',{type:'mouseWheel',...point,deltaX:0,deltaY:100},sid);
      check(location+' wheel immediately requests entry',(await state(sid)).phase==='entering');
      check(location+' wheel only expands the current screen',synced(await active(sid),'inicio'));await sleep(350);
    }
    await press(sid,'ArrowUp');await sleep(600);
    for(const kind of ['input','reader','horizontal','zoom']) {
      const native=await h.evaluate(sid,`(()=>{let e=document.body;if('${kind}'==='input'){e=document.createElement('input');e.type='number';document.body.append(e)}if('${kind}'==='reader'){e=document.createElement('div');e.style.cssText='position:fixed;top:0;height:100px;width:100px;overflow:auto';e.innerHTML='<div style="height:1000px">Reader</div>';document.body.append(e)}const event=new WheelEvent('wheel',{deltaY:100,deltaX:'${kind}'==='horizontal'?200:0,ctrlKey:'${kind}'==='zoom',bubbles:true,cancelable:true});e.dispatchEvent(event);if(e!==document.body)e.remove();return !event.defaultPrevented})()`);
      check(kind+' retains native behavior without entering',native&&(await state(sid)).phase==='ready');
    }
    await h.send('Page.close',{},sid);
  }
  if(run('physical-replay')) {
    // Replay the supplied physical trace: a menu already sticky at 69px and
    // content still offscreen 390–400px beyond the artificial track. Previous
    // tests asserted scale/menu only and accepted an 849px phone at y=494px.
    const sid=await create('physical-trace-replay',1920,959,false,'?appTourDebug=1');
    await prepare(sid);await held(sid,'ArrowDown');const reference=await active(sid,'inicio');await watch(sid);
    const copy=await h.evaluate(sid,"document.querySelector('[data-app-tour] [data-active=true]').parentElement.getBoundingClientRect().toJSON()");
    const stop=process.env.QA_TOUR_RECORD==='1'?await h.record(sid,'physical-reentry',{minInterval:0,maxWidth:1920,maxHeight:959}):null;
    for(const distance of [120,390,400]) {
      await menu(sid,'imoveis');let s=await state(sid);
      await h.evaluate(sid,`scrollTo({top:${s.start+5*s.step+800},behavior:'instant'})`);await sleep(600);
      await h.evaluate(sid,`scrollTo({top:${s.start+5*s.step+distance},behavior:'instant'})`);await sleep(80);
      check('physical reverse entry '+distance+' has begun without changing the last screen',(await state(sid)).phase==='entering'&&synced(await state(sid),'imoveis'));
      await press(sid,'ArrowUp');s=await active(sid,'imoveis');
      check('physical reverse entry '+distance+' restores the exact approved phone position and size',['x','y','width','height'].every(k=>Math.abs(s.phone[k]-reference.phone[k])<.2),s);
      const afterCopy=await h.evaluate(sid,"document.querySelector('[data-app-tour] [data-active=true]').parentElement.getBoundingClientRect().toJSON()");
      check('physical reverse entry '+distance+' preserves phone/copy alignment',['x','y','width','height'].every(k=>Math.abs(afterCopy[k]-copy[k])<.2),{copy,afterCopy});
      await press(sid,'ArrowUp');check('fresh arrow immediately after reverse entry '+distance+' moves exactly once',synced(await active(sid),'protecao'));
    }
    await menu(sid,'inicio');
    if(process.env.QA_TOUR_EXPECT_DEBUG==='1') {
      // A real pointer click retains focus; HTMLElement.click() alone did not
      // reproduce the diagnostic swallowing the user's subsequent arrows.
      const p=await h.evaluate(sid,"(()=>{const b=document.querySelector('[data-app-tour-debug] button:last-child').getBoundingClientRect();return{x:b.x+b.width/2,y:b.y+b.height/2}})()");
      for(const type of ['mousePressed','mouseReleased'])await h.send('Input.dispatchMouseEvent',{type,...p,button:'left',clickCount:1},sid);
      check('physical diagnostic click really retains focus',await h.evaluate(sid,"!!document.activeElement.closest('[data-app-tour-debug]')"));
      await press(sid,'ArrowDown');check('one arrow with diagnostic focus advances once',synced(await active(sid),'cameras'));
      await press(sid,'ArrowUp');check('one reverse arrow with diagnostic focus advances once',synced(await active(sid),'inicio'));
      const events=await h.evaluate(sid,'window.__gavionsAppTourDebug.snapshot().events');
      check('diagnostic records the actual target and decision for physical arrows',events.some(e=>e.type==='keydown'&&e.eventTarget?.diagnostic)&&events.some(e=>e.type==='input-accepted'&&e.input==='key'));
    }
    for(const focus of ["document.querySelector('[data-app-tour] [aria-selected=true]')","document.querySelector('[data-app-tour] [data-screen-active=true] button')","document.querySelector('[data-app-tour] [data-active=true]')"]) {
      await menu(sid,'inicio');await h.evaluate(sid,`${focus}.focus({preventScroll:true})`);
      await press(sid,'ArrowDown');check('one physical arrow advances with focus / '+focus,synced(await active(sid),'cameras'));
      await press(sid,'ArrowUp');check('one physical reverse arrow returns with focus / '+focus,synced(await active(sid),'inicio'));
    }
    await key(sid,'ArrowDown');await active(sid,'cameras');
    for(let i=0;i<10;i++){await key(sid,'ArrowDown','keyDown',true);await sleep(20)}
    check('held arrow never advances beyond its first requested step',synced(await state(sid),'cameras'));
    // A missed keyup must not block the next event.repeat=false press.
    await key(sid,'ArrowDown');check('fresh keydown without a recorded keyup is responsive',synced(await active(sid),'alertas'));await key(sid,'ArrowDown','keyUp');
    await key(sid,'ArrowUp');await active(sid,'cameras');await h.evaluate(sid,"dispatchEvent(new Event('blur'))");
    await key(sid,'ArrowUp','keyDown',true);check('unowned repeat after blur cannot become a new navigation',synced(await state(sid),'cameras'));await key(sid,'ArrowUp','keyUp');
    await press(sid,'ArrowUp');check('new press after blur/repeat navigates immediately',synced(await active(sid),'inicio'));
    await h.screenshot(sid,'physical-reentry-corrected.png');
    await finish(sid,'physical trace reentries and focused keyboard');if(stop)traces.push({name:'physical trace',recording:await stop()});await h.send('Page.close',{},sid);
  }
  check('no runtime or HTTP errors',!h.logs.errors.length&&!h.logs.httpErrors.length&&!h.logs.console.some(e=>e.type==='error'),h.logs);
} catch(error) { failure=error.stack;console.error(failure); }
finally {
  await writeFile(h.output+'/report.json',JSON.stringify({results,failure,logs:h.logs},null,2));
  await writeFile(h.output+'/frames.json',JSON.stringify(traces));await h.stop();
}
if(failure)process.exitCode=1;

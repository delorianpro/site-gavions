import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { openHarness, sleep } from './browser.mjs';
import { outputDir } from './config.mjs';

const h = await openHarness(outputDir('app-tour-desktop-immersion'));
const ids = ['inicio', 'cameras', 'alertas', 'protecao', 'imoveis'];
const results = [], traces = [];
const baseline = process.env.QA_TOUR_BASELINE_DIR
  ? JSON.parse(await readFile(process.env.QA_TOUR_BASELINE_DIR + '/geometry.json', 'utf8')) : [];
const snapshot = `(() => {
 const root=document.querySelector('[data-app-tour]'),stage=root.firstElementChild,layer=stage.firstElementChild;
 const header=document.querySelector('[data-header]'),phone=root.querySelector('[data-phone]'),bar=root.querySelector('[role=tablist]').parentElement;
 const rect=e=>{const r=e.getBoundingClientRect();return {top:r.top,bottom:r.bottom,width:r.width,height:r.height}};
 return {y:scrollY,width:innerWidth,height:innerHeight,start:root.getBoundingClientRect().top+scrollY-header.getBoundingClientRect().height,
  mode:root.dataset.scrollytelling,immersive:root.dataset.immersive,active:root.dataset.activeStep,
  root:rect(root),stage:rect(stage),bar:rect(bar),phone:rect(phone),step:(root.getBoundingClientRect().height-stage.getBoundingClientRect().height)/5,
  header:{...rect(header),inert:header.inert,hidden:header.getAttribute('aria-hidden'),opacity:getComputedStyle(header).opacity,visibility:getComputedStyle(header).visibility},
  tab:root.querySelector('[aria-selected=true]').id,panel:root.querySelector('[data-active=true]').id,screen:root.querySelector('[data-tour-screen]:not([hidden])').dataset.tourScreen,
  samePhone:phone===window.__desktopPhone,phones:root.querySelectorAll('[data-phone]').length,
  overflow:document.documentElement.scrollWidth>innerWidth,animations:layer.getAnimations().filter(a=>a.playState==='running').length,
  contactInert:document.querySelector('[data-mobile-cta]').parentElement.inert,
  blocks:[...root.querySelector('[data-active=true]').querySelectorAll('h3,p,li')].map(rect)};
})()`;
const state = sid => h.evaluate(sid, snapshot);
function check(name, pass, details) {
 results.push({name,pass:!!pass,details}); console.log(JSON.stringify({name,pass:!!pass})); assert.ok(pass,name);
}
async function jump(sid,y,delay=320) {
 await h.evaluate(sid,`scrollTo({top:${y},behavior:'instant'})`); await sleep(delay); return state(sid);
}
function synced(s,id) {return s.active===id&&s.tab==='t-'+id&&s.panel==='p-'+id&&s.screen===id}
function hidden(s) {return s.immersive==='true'&&s.header.inert&&s.header.hidden==='true'&&s.header.opacity==='0'&&s.header.visibility==='hidden'}
function restored(s) {return s.immersive==='false'&&!s.header.inert&&s.header.hidden===null&&s.header.opacity==='1'&&s.header.visibility==='visible'}
async function watch(sid) {
 await h.evaluate(sid,`window.__desktopFrames=[];window.__desktopWatching=true;requestAnimationFrame(function sample(){window.__desktopFrames.push(${snapshot});if(window.__desktopWatching)requestAnimationFrame(sample)})`);
}
async function frames(sid) {return h.evaluate(sid,'window.__desktopWatching=false;window.__desktopFrames')}
async function crossing(sid,from,to,enter,name) {
 await jump(sid,from); await watch(sid);
 for(let y=from;to>from?y<=to:y>=to;y+=Math.sign(to-from)*4)await jump(sid,y,16);
 await sleep(320); const trace=await frames(sid),s=await state(sid);
 const switches=trace.filter((f,i)=>i&&f.immersive!==trace[i-1].immersive).length;
 const geometryStable=trace.every(f=>Math.abs(f.root.height-s.root.height)<1&&f.samePhone&&f.phones===1);
 const smooth=trace.every((f,i)=>!i||Math.abs(f.bar.top-trace[i-1].bar.top)<24);
 traces.push({name,switches,geometryStable,smooth,frames:trace});
 check(name+' smooth transition with one state change and stable scroll track',switches===1&&geometryStable&&smooth,{switches,geometryStable,smooth});
 check(name+' resulting header state',enter?hidden(s):restored(s),s);
 return s;
}
let failed;
try {
 for(const [width,height] of [[1920,1080],[1440,900],[1366,768],[1280,720],[1366,650],[1280,600],[1024,768],[820,1180],[844,390],[700,700]]) {
  const name=width+'x'+height,sid=await h.createPage(name,{width,height,readOnly:true}); await sleep(250);
  await h.evaluate(sid,`void(window.__desktopPhone=document.querySelector('#app [data-phone]'))`);
  let s=await state(sid);const initial=s,prior=baseline.find(b=>b.width===width&&b.height===height);
  check(name+' normal header before tour',restored(s),s);
  if(prior)check(name+' preserves handset, scroll duration and fallback',Math.abs(s.phone.width-prior.phoneWidth)<1&&Math.abs(s.phone.height-prior.phoneHeight)<1&&Math.abs(s.root.height-prior.rootHeight)<1&&s.mode===prior.mode,{current:s,prior});
  s=await crossing(sid,s.start-32,s.start+48,true,name+' downward entry');
  check(name+' menu fills header space',Math.abs(s.bar.top)<1,s.bar);
  check(name+' desktop contact controls keep normal state',!s.contactInert,s);
  const focus=await h.evaluate(sid,`(()=>{const a=document.querySelector('[data-header] a');a.focus({preventScroll:true});return document.activeElement===a})()`);
  check(name+' hidden header cannot receive focus or clicks',!focus&&await h.evaluate(sid,`!document.elementFromPoint(100,20)?.closest('[data-header]')`));
  await h.screenshot(sid,name+'-immersive.png');
  if(s.mode==='true') {
   let bounds;
   for(const order of [ids,[...ids].reverse()]) for(const id of order) {
    s=await jump(sid,s.start+(ids.indexOf(id)+.5)*s.step);
    check(name+' synchronized '+id+' '+(order===ids?'down':'up'),synced(s,id)&&hidden(s)&&Math.abs(s.bar.top)<1&&s.phone.bottom<=height&&!s.overflow,s);
    bounds??=s.phone;
    check(name+' stable handset '+id,Object.keys(bounds).every(k=>Math.abs(bounds[k]-s.phone[k])<1),s.phone);
   }
   for(const id of ids){await h.evaluate(sid,`document.getElementById('t-${id}').click()`);await sleep(950);s=await state(sid);check(name+' menu selection '+id,synced(s,id)&&hidden(s),s)}
   await h.evaluate(sid,`document.getElementById('t-inicio').click()`);await sleep(950);
   for(const id of ['cameras','alertas','protecao','inicio']){await h.evaluate(sid,`document.querySelector('[data-tour-screen]:not([hidden]) [data-app-navigation="${id}"]').click()`);await sleep(950);s=await state(sid);check(name+' app navigation '+id,synced(s,id)&&hidden(s),s)}
   const end=s.start+5*s.step+s.bar.height+s.header.height;
   await crossing(sid,end-32,end+48,false,name+' downward exit');
   await crossing(sid,end+48,end-32,true,name+' upward reentry');
  } else {
   // Preserve natural page scrolling when the full handset cannot fit vertically.
   check(name+' short viewport keeps natural scroll without artificial travel',s.step===0,s);
   for(const id of ids){await h.evaluate(sid,`document.getElementById('t-${id}').click()`);await sleep(320);s=await state(sid);check(name+' natural controls '+id,synced(s,id)&&s.samePhone,s)}
   const end=s.start+s.stage.height+s.header.height;
   await crossing(sid,end-32,end+48,false,name+' natural downward exit');
   await crossing(sid,end+48,end-32,true,name+' natural upward reentry');
  }
  s=await state(sid); await crossing(sid,s.start+48,s.start-32,false,name+' upward exit');
  s=await state(sid);check(name+' geometry unchanged after all entries and exits',Math.abs(s.root.height-initial.root.height)<1&&s.samePhone,s);
  // Small direction changes inside the hysteresis band must not toggle the header.
  await jump(sid,s.start+32);
  for(const offset of [8,2,10,1])check(name+' entry boundary hysteresis '+offset,hidden(await jump(sid,s.start+offset)));
  await jump(sid,s.start-20);
  for(const offset of [1,8,2,10])check(name+' exit boundary hysteresis '+offset,restored(await jump(sid,s.start+offset)));
  await h.send('Page.close',{},sid);
 }
 const sid=await h.createPage('resize',{width:390,height:844,mobile:true,readOnly:true});
 await h.evaluate(sid,`window.__desktopPhone=document.querySelector('#app [data-phone]');document.getElementById('t-alertas').click()`);await sleep(400);
 for(const [width,height,mobile] of [[1366,768,false],[1280,600,false],[390,844,true],[1366,768,false]]){
  await h.send('Emulation.setDeviceMetricsOverride',{width,height,mobile,deviceScaleFactor:1},sid);await sleep(500);const s=await state(sid);
  check('resize '+width+'x'+height+' preserves screen handset and immersion',hidden(s)&&synced(s,'alertas')&&s.samePhone,s);
 }
 const reduced=await h.createPage('reduced',{width:1366,height:768,reduced:true,readOnly:true});
 let s=await state(reduced);s=await jump(reduced,s.start+50,80);
 check('reduced motion skips both header and presentation transitions',hidden(s)&&s.animations===0&&await h.evaluate(reduced,`getComputedStyle(document.querySelector('[data-header]')).transitionProperty==='none'`),s);
 check('no runtime or hydration errors',h.logs.errors.length===0&&h.logs.console.length===0,{errors:h.logs.errors,console:h.logs.console});
} catch(error) {failed=String(error)} finally {
 await writeFile(h.output+'/report.json',JSON.stringify({results,failed,errors:h.logs.errors,console:h.logs.console},null,2));
 await writeFile(h.output+'/transitions.json',JSON.stringify(traces,null,2)); await h.stop();
}
if(failed)throw new Error(failed);

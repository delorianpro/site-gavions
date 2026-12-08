import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { openHarness, sleep, waitUntil } from './browser.mjs';
import { outputDir } from './config.mjs';

const h = await openHarness(outputDir('app-tour-transitions'));
const ids = ['inicio', 'cameras', 'alertas', 'protecao', 'imoveis'];
const results = [], transitions = [], recordings = [];
const snapshot = `(() => {
 const root=document.querySelector('[data-app-tour]'),reader=root.querySelector('[data-tour-reader]'),phone=root.querySelector('[data-phone]'),canvas=root.querySelector('[data-tour-content]');
 const rect=e=>{const r=e.getBoundingClientRect();return {top:r.top,bottom:r.bottom,width:r.width,height:r.height}};
 const panel=root.querySelector('[role="tabpanel"][data-active="true"]');
 return {active:root.dataset.activeStep,screen:root.querySelector('[data-tour-screen]:not([hidden])').dataset.tourScreen,panel:panel.id,tab:root.querySelector('[aria-selected="true"]').id,
  y:scrollY,width:innerWidth,height:innerHeight,phone:rect(phone),reader:rect(reader),header:rect(document.querySelector('[data-header]')),menu:rect(root.querySelector('[role="tablist"]')),
  cta:rect(document.querySelector('[data-mobile-cta]')),samePhone:window.__tourPhone===phone,count:root.querySelectorAll('[data-phone]').length,
  pan:-new DOMMatrixReadOnly(getComputedStyle(canvas).transform).m42,
  blocks:[...panel.querySelectorAll('h3,p,li')].map(rect),safeEnd:reader.getBoundingClientRect().bottom-16};
})()`;
const state = sid => h.evaluate(sid, snapshot);
function check(name, pass, details) {
 results.push({ name, pass: !!pass, details });console.log(JSON.stringify(results.at(-1)));assert.ok(pass, name);
}
async function watch(sid) {
 await h.evaluate(sid, `window.__tourFrames=[];window.__tourWatching=true;requestAnimationFrame(function sample(){window.__tourFrames.push(${snapshot});if(window.__tourWatching)requestAnimationFrame(sample)})`);
}
async function frames(sid) {
 return h.evaluate(sid, 'window.__tourWatching=false;window.__tourFrames');
}
async function swipe(sid, distance, delay=20, rest=300) {
 const s=await state(sid),up=distance>0;
 const start=up?s.height-160:Math.max(s.reader.top+12,165);
 const travel=Math.min(Math.abs(distance),up?start-78:s.height-110-start);
 await h.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:s.width/2,y:start}]},sid);
 for(let i=1;i<=12;i++){
  await h.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:s.width/2,y:start+(up?-1:1)*travel*i/12}]},sid);
  await sleep(delay);
 }
 await h.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]},sid);
 if(rest)await sleep(rest);
 return state(sid);
}
async function select(sid,id) {
 // Selection positions the demonstration; all exploratory movement below is
 // trusted touch input, with geometry sampled continuously by requestAnimationFrame.
 await h.evaluate(sid,`document.getElementById('t-${id}').click()`);await sleep(250);
}
async function read(sid,id,name) {
 await watch(sid);
 let s=await state(sid);
 for(let n=0;n<18&&s.blocks.at(-1).bottom>s.safeEnd+1;n++) {
  s=await swipe(sid,Math.min(240,s.height-260),40,80);
  check(`${name} reads ${id} without dismissing it ${n}`,s.active===id&&s.samePhone,{active:s.active,pan:s.pan});
 }
 const readingFrames=await frames(sid);
 check(`${name} exposes every text block ${id}`,s.blocks.every((_,i)=>readingFrames.some(f=>f.active===id&&f.blocks[i].top>=f.reader.top-1&&f.blocks[i].bottom<=f.safeEnd+1)),{frames:readingFrames.length,last:s.blocks.at(-1),safeEnd:s.safeEnd});
 check(`${name} last topic readable before next gesture ${id}`,s.blocks.at(-1).bottom<=s.safeEnd+1&&s.blocks.at(-1).top>=s.reader.top-1,s.blocks.at(-1));
 return s;
}
async function transition(sid,from,to,name,distance=420,delay=5) {
 await watch(sid);await swipe(sid,distance,delay,500);const trace=await frames(sid),s=await state(sid);
 const changed=trace.filter(f=>f.active!==from);
 const bad=changed.filter(f=>f.active!==to||f.phone.top<f.reader.top-.75||f.pan>.75||!f.samePhone||f.count!==1||f.screen!==to||f.tab!=='t-'+to||f.panel!=='p-'+to);
 transitions.push({viewport:[s.width,s.height],from,to,frames:trace.length,changedFrames:changed.length,badFrames:bad,first:changed[0],last:s});
 check(`${name} ${from} -> ${to}: visible handset top in EVERY changed frame`,changed.length>0&&bad.length===0,transitions.at(-1));
 check(`${name} no inertial movement or extra stage after gesture ${to}`,s.active===to&&s.pan<.75&&Math.abs(s.phone.top-s.reader.top)<1,s);
 return s;
}
let failed;
try {
 for(const [width,height] of (process.env.QA_TOUR_EDGE_ONLY==='1'?[]:[[320,568],[360,640],[375,667],[390,844],[412,915],[430,932]])) {
  const name=`${width}x${height}`,sid=await h.createPage(name,{width,height,mobile:true,readOnly:true});
  await h.evaluate(sid,`void(window.__tourPhone=document.querySelector('#app [data-phone]'))`);await select(sid,'inicio');
  const finish=process.env.QA_TOUR_RECORD==='1'&&[320,390].includes(width)?await h.record(sid,'cycle-'+name):null;
  for(let i=0;i<5;i++) {
   let s=await state(sid);
   check(`${name} presents ${ids[i]} from handset top`,s.active===ids[i]&&s.phone.top>=s.reader.top-1&&s.pan<.75&&s.samePhone,s.phone);
   await h.screenshot(sid,`${name}-${ids[i]}-top.png`);
   // No cooldown is inserted before this fresh gesture: it must move now.
   s=await swipe(sid,80,25,0);
   if(s.blocks.at(-1).bottom>s.safeEnd+1)check(`${name} next gesture responds immediately ${ids[i]}`,s.active===ids[i]&&s.pan>20,{pan:s.pan,active:s.active});
   await read(sid,ids[i],name);
   await h.screenshot(sid,`${name}-${ids[i]}-text.png`);
   if(i<4)await transition(sid,ids[i],ids[i+1],name);
  }
  for(let n=0;n<8&&(await state(sid)).menu.bottom>0;n++)await swipe(sid,360,25,100);
  check(name+' naturally leaves the final stage',(await state(sid)).menu.bottom<0,await state(sid));
  if(finish)recordings.push(await finish());
  await select(sid,'imoveis');
  for(let i=3;i>=0;i--)await transition(sid,ids[i+1],ids[i],name+' reverse',-300,10);
  // A fast gesture that starts by reading must not also change the interface.
  await select(sid,'inicio');await watch(sid);await swipe(sid,500,1,700);let s=await state(sid);const trace=await frames(sid);
  check(name+' reading fling cannot skip to another screen',trace.every(f=>f.active==='inicio')&&s.active==='inicio'&&s.samePhone,{active:s.active,frames:trace.length,pan:s.pan});
  await h.send('Page.close',{},sid);
 }
 const immediate=await h.createPage('immediate',{width:320,height:568,mobile:true,readOnly:true});await h.evaluate(immediate,`void(window.__tourPhone=document.querySelector('#app [data-phone]'))`);await select(immediate,'inicio');await read(immediate,'inicio','immediate');
 await swipe(immediate,300,5,0);const landing=await state(immediate);const next=await swipe(immediate,100,20,100);
 check('fresh touch takes over immediately after touchEnd',landing.active==='cameras'&&landing.pan<1&&next.active==='cameras'&&next.pan>30,{landing,next});
 await select(immediate,'inicio');await swipe(immediate,100,25,0);await select(immediate,'inicio');let same=await state(immediate);
 check('selecting the current tab returns smoothly to the handset top',same.pan<1&&same.phone.top>=same.reader.top-1,same);
 await h.send('Input.dispatchMouseEvent',{type:'mouseWheel',x:315,y:250,deltaY:90,deltaX:0},immediate);await sleep(250);same=await state(immediate);
 check('document wheel outside the tour responds after selection',same.pan>30&&same.active==='inicio',same);
 await h.evaluate(immediate,`document.getElementById('demonstracao').scrollIntoView({block:'start',behavior:'instant'})`);await sleep(250);same=await state(immediate);
 check('direct navigation beyond the tour is not pulled back',same.menu.bottom<0&&await h.evaluate(immediate,`document.getElementById('demonstracao').getBoundingClientRect().top>=-1&&document.getElementById('demonstracao').getBoundingClientRect().top<innerHeight/2`),same);
 await select(immediate,'inicio');await h.evaluate(immediate,`document.activeElement.blur();document.body.focus()`);
 await h.send('Input.dispatchKeyEvent',{type:'keyDown',key:'End',code:'End',windowsVirtualKeyCode:35},immediate);await h.send('Input.dispatchKeyEvent',{type:'keyUp',key:'End',code:'End',windowsVirtualKeyCode:35},immediate);await waitUntil(()=>h.evaluate(immediate,`scrollY+innerHeight>=document.documentElement.scrollHeight-2`),'native End reaches document end');
 check('native End can leave the section',await h.evaluate(immediate,`scrollY+innerHeight>=document.documentElement.scrollHeight-2`),await state(immediate));
 await h.evaluate(immediate,`document.getElementById('problema').scrollIntoView({block:'start',behavior:'instant'})`);await sleep(400);
 let point=await h.evaluate(immediate,`(()=>{const r=document.querySelector('[data-mobile-cta] a').getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
 await h.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]},immediate);await h.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]},immediate);
 await waitUntil(()=>h.evaluate(immediate,`document.getElementById('demonstracao').getBoundingClientRect().top>=-1&&document.getElementById('demonstracao').getBoundingClientRect().top<innerHeight/2`),'native CTA reaches demonstration');
 check('native bottom CTA leaves the tour without a redirect',(await state(immediate)).menu.bottom<0,await state(immediate));
 await h.evaluate(immediate,`document.getElementById('problema').scrollIntoView({block:'start',behavior:'instant'})`);await sleep(400);
 point=await h.evaluate(immediate,`(()=>{const r=document.querySelector('[aria-label="Voltar ao topo"]').getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
 await h.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]},immediate);await h.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]},immediate);
 await waitUntil(()=>h.evaluate(immediate,'scrollY<2'),'native back-to-top reaches document start');
 check('native back-to-top remains free during the tour',(await state(immediate)).y<2,await state(immediate));
 const fling=await h.createPage('inertial-fling',{width:320,height:568,mobile:true,readOnly:true});await h.evaluate(fling,`void(window.__tourPhone=document.querySelector('#app [data-phone]'))`);await select(fling,'inicio');await read(fling,'inicio','fling');await watch(fling);
 await h.evaluate(fling,`window.__tourTouchEvents=[];for(const type of ['touchstart','touchmove','touchend'])window.addEventListener(type,e=>window.__tourTouchEvents.push({type,trusted:e.isTrusted,time:performance.now(),y:scrollY}),{passive:true})`);
 await swipe(fling,430,1,900);
 const flingTrace=await frames(fling),flingChanged=flingTrace.filter(f=>f.active!=='inicio');
 check('high-velocity native touch preserves the new handset top',flingChanged.length>0&&flingChanged.every(f=>f.active==='cameras'&&f.pan<1&&f.phone.top>=f.reader.top-1&&f.samePhone),{changedFrames:flingChanged.length,first:flingChanged[0],last:flingTrace.at(-1),input:await h.evaluate(fling,'window.__tourTouchEvents')});
 const reduced=await h.createPage('reduced',{width:320,height:568,mobile:true,reduced:true,readOnly:true});await h.evaluate(reduced,`void(window.__tourPhone=document.querySelector('#app [data-phone]'))`);await select(reduced,'inicio');await read(reduced,'inicio','reduced');await transition(reduced,'inicio','cameras','reduced motion');
 check('reduced motion has no running presentation animation',await h.evaluate(reduced,`document.querySelector('[data-tour-content]').getAnimations().filter(a=>a.playState==='running').length===0`));
 const fallback=await h.createPage('scrollend-fallback',{width:390,height:844,mobile:true,readOnly:true,extraInit:`{const has=Reflect.has;Reflect.has=(object,key)=>object===window&&key==='onscrollend'?false:has(object,key)}`});await h.evaluate(fallback,`void(window.__tourPhone=document.querySelector('#app [data-phone]'))`);await select(fallback,'inicio');await read(fallback,'inicio','scrollend fallback');await transition(fallback,'inicio','cameras','scrollend fallback');
 check('no runtime or hydration errors',h.logs.errors.length===0&&h.logs.console.length===0,{errors:h.logs.errors,console:h.logs.console});
} catch(error) {failed=String(error)} finally {
 await writeFile(h.output+'/report.json',JSON.stringify({results,transitions,recordings,failed},null,2));await h.stop();
}
if(failed)throw new Error(failed);

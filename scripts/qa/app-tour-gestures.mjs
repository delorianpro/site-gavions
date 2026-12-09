import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { openHarness, sleep } from './browser.mjs';
import { outputDir } from './config.mjs';

const h = await openHarness(outputDir('app-tour-gestures'));
const ids = ['inicio', 'cameras', 'alertas', 'protecao', 'imoveis'];
const axe = await readFile(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const results = [];
const snapshot = `(() => {
 const root=document.querySelector('[data-app-tour]'),stage=root.firstElementChild;
 const panel=root.querySelector('[role=tabpanel][data-active=true]'),phone=root.querySelector('[data-phone]');
 const r=root.getBoundingClientRect(),s=stage.getBoundingClientRect(),mobile=innerWidth<700;
 const header=document.querySelector('[data-header]').getBoundingClientRect().height;
 return {active:root.dataset.activeStep,tab:root.querySelector('[aria-selected=true]').id,panel:panel.id,
  screen:root.querySelector('[data-tour-screen]:not([hidden])').dataset.tourScreen,
  start:r.top+scrollY-(mobile?0:header),step:(r.height-s.height)/5,y:scrollY,
  mode:root.dataset.scrollytelling,height:innerHeight,x:r.left+6,touchX:r.left+6,touchY:Math.max(150,s.top+170),
  phoneTop:phone.getBoundingClientRect().top,samePhone:phone===window.__gesturePhone,
  focus:document.activeElement.id,expanded:root.dataset.expanded,
  animations:root.getAnimations({subtree:true}).filter(a=>a.playState==='running').length};
})()`;
const state = sid => h.evaluate(sid, snapshot);
function check(name, pass, details) {
 results.push({name,pass:!!pass,details}); console.log(JSON.stringify({name,pass:!!pass})); assert.ok(pass,name);
}
async function expect(sid,id,name) {
 const s=await state(sid);
 check(name,s.active===id&&s.tab==='t-'+id&&s.panel==='p-'+id&&s.screen===id&&s.samePhone,s);
 return s;
}
async function select(sid,id) {
 await h.evaluate(sid,`document.getElementById('t-${id}').click();document.activeElement.blur()`);
 await sleep(1000);
  // Desktop reserves its first gesture for expansion. Exercise the existing
  // stage-navigation assertions after that separate, verified action.
  if(await h.evaluate(sid,`innerWidth>=700&&document.querySelector('[data-app-tour]').dataset.scrollytelling==='true'&&document.querySelector('[data-app-tour]').dataset.desktopExpanded!=='true'`)) {
    await wheel(sid,id==='imoveis'?-100:100);await sleep(500);
    check('desktop first gesture only expands '+id,
      await h.evaluate(sid,`document.querySelector('[data-app-tour]').dataset.desktopExpanded==='true'`)
      &&(await state(sid)).active===id);
  }
}
async function key(sid,key,type='keyDown',autoRepeat=false,modifiers=0) {
 const codes={ArrowDown:40,ArrowUp:38,ArrowRight:39,ArrowLeft:37,Tab:9,End:35,Home:36,PageDown:34};
 await h.send('Input.dispatchKeyEvent',{type,key,code:key,windowsVirtualKeyCode:codes[key],autoRepeat,modifiers},sid);
}
async function press(sid,k) {await key(sid,k);await key(sid,k,'keyUp');await sleep(90);}
async function wheel(sid,delta=100,extra={}) {
 const s=await state(sid);
 await h.send('Input.dispatchMouseEvent',{type:'mouseWheel',x:s.x,y:s.touchY,deltaX:0,deltaY:delta,...extra},sid);
 await sleep(25);
}
async function swipe(sid,distance,{fast=false,x,y,rest=450}={}) {
 const s=await state(sid),start=distance>0?Math.min(s.height-40,s.touchY+160):s.touchY;
 const px=x??s.touchX,py=y??start;
 await h.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:px,y:py}]},sid);
 for(let i=1;i<=12;i++) {
  await h.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:px,y:py-distance*i/12}]},sid);
  await sleep(fast?5:20);
 }
 await h.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]},sid);
 if(rest)await sleep(rest);
}
let failed;
try {
 const viewports=[[1440,1000,false],[1366,768,false],[820,1180,false],[320,568,true],[390,844,true],[430,932,true],[568,320,true]];
 for(const [width,height,mobile] of (process.env.QA_TOUR_EDGE_ONLY==='1'?[]:viewports.filter(([w,h])=>!process.env.QA_TOUR_VIEWPORT||process.env.QA_TOUR_VIEWPORT===w+'x'+h))) {
  const name=width+'x'+height,sid=await h.createPage(name,{width,height,mobile,readOnly:true});
  await h.evaluate(sid,`void(window.__gesturePhone=document.querySelector('#app [data-phone]'))`);
  await select(sid,'inicio');
  for(let i=1;i<5;i++) {await press(sid,'ArrowDown');await expect(sid,ids[i],name+' one ArrowDown '+ids[i]);}
  for(let i=3;i>=0;i--) {await press(sid,'ArrowUp');await expect(sid,ids[i],name+' one ArrowUp '+ids[i]);}
  await key(sid,'ArrowDown');await sleep(60);
  for(let i=0;i<20;i++){await key(sid,'ArrowDown','keyDown',true);await sleep(25);}
  await expect(sid,'cameras',name+' held key never skips');
  await key(sid,'ArrowDown','keyUp');await press(sid,'ArrowDown');
  await expect(sid,'alertas',name+' new key responds after keyup');
  await select(sid,'inicio');
  for(let i=1;i<5;i++) {await wheel(sid,100);await sleep(370);await expect(sid,ids[i],name+' one mouse wheel '+ids[i]);}
  for(let i=3;i>=0;i--) {await wheel(sid,-100);await sleep(370);await expect(sid,ids[i],name+' reverse mouse wheel '+ids[i]);}
  // A trackpad burst starts with small deltas, followed by a long decaying tail.
  for(const delta of [2,3,6,80,60,40,25,15,8,4,2,1]) {await wheel(sid,delta);await sleep(45);}
  await sleep(300);await expect(sid,'cameras',name+' trackpad burst including long momentum advances once');
  for(const delta of [-3,-6,-40,-25,-12,-3,-1]){await wheel(sid,delta);await sleep(35);}
  await sleep(350);await expect(sid,'inicio',name+' reverse trackpad gesture advances once');
  await wheel(sid,0,{deltaX:120});await sleep(300);
  await expect(sid,'inicio',name+' horizontal gesture preserved');
  // Starting a long gesture on the penultimate stage must not leak its tail.
  await select(sid,'protecao');
  for(let i=0;i<16;i++){await wheel(sid,90);await sleep(30);}
  let s=await expect(sid,'imoveis',name+' inertia cannot leave newly reached last step');
  check(name+' last step remains pinned during same gesture',Math.abs(s.y-(s.start+4.5*s.step))<2,s);
  await sleep(350);await wheel(sid,100);await sleep(350);
  s=await state(sid);check(name+' next outward gesture releases page',s.y>s.start+5*s.step+20,s);
  await select(sid,'cameras');
  for(let i=0;i<10;i++){await wheel(sid,-90);await sleep(30);}
  await expect(sid,'inicio',name+' reverse inertia cannot leave newly reached first step');
  await sleep(350);await wheel(sid,-100);await sleep(350);
  s=await state(sid);check(name+' outward reverse gesture releases page',s.y<s.start-20,s);
  await select(sid,'imoveis');await press(sid,'ArrowDown');await sleep(300);
  s=await state(sid);check(name+' ArrowDown leaves final stage',s.y>s.start+5*s.step,s);
  await select(sid,'inicio');await press(sid,'ArrowUp');await sleep(300);
  s=await state(sid);check(name+' ArrowUp leaves first stage',s.y<s.start,s);
  await select(sid,'inicio');
  await h.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2},sid);
  for(let i=1;i<5;i++){await swipe(sid,90);await expect(sid,ids[i],name+' one short swipe '+ids[i]);}
  for(let i=3;i>=0;i--){await swipe(sid,-90);await expect(sid,ids[i],name+' one reverse swipe '+ids[i]);}
  await swipe(sid,240,{fast:true,rest:0});await expect(sid,'cameras',name+' fast touch fling advances exactly once');
  await swipe(sid,90);await expect(sid,'alertas',name+' next fresh finger responds');
  await select(sid,'imoveis');await swipe(sid,200);s=await state(sid);
  check(name+' outward touch releases page',s.y>s.start+5*s.step,s);
  await select(sid,'inicio');await swipe(sid,-140);s=await state(sid);
  check(name+' reverse outward touch releases page',s.y<s.start,s);
  await select(sid,'inicio');
  // Existing tabs and app menu still own selection and focus.
  await h.evaluate(sid,`document.getElementById('t-inicio').focus({preventScroll:true})`);
  await press(sid,'ArrowRight');await sleep(900);await expect(sid,'cameras',name+' horizontal tab keyboard preserved');
  await press(sid,'ArrowDown');await expect(sid,'alertas',name+' vertical key on selected tab');
  await h.evaluate(sid,`document.querySelector('[data-tour-screen="alertas"] [data-app-navigation="protecao"]').click()`);
  await sleep(1000);await expect(sid,'protecao',name+' phone menu preserved');
  await h.evaluate(sid,`document.querySelector('[data-tour-screen="protecao"] [data-app-navigation="inicio"]').focus({preventScroll:true})`);
  const before=await state(sid);await press(sid,'ArrowDown');
  // A phone button is excluded; no programmatic jump to the next stage.
  check(name+' focused interactive control keeps native arrows',(await state(sid)).active==='protecao'&&(await state(sid)).y<before.y+150);
  await select(sid,'inicio');
  await h.evaluate(sid,`document.getElementById('t-inicio').focus({preventScroll:true})`);await press(sid,'Tab');
  check(name+' Tab can leave the selected tour tab',(await state(sid)).focus!=='t-inicio',await state(sid));
  if(mobile&&height>500) {
   await h.evaluate(sid,`document.querySelector('[role=tabpanel][data-active=true] button[aria-expanded]').click()`);await sleep(400);
   const point=await h.evaluate(sid,`(()=>{const e=document.querySelector('[role=tabpanel][data-active=true] [data-tour-details]'),r=e.getBoundingClientRect();e.focus({preventScroll:true});return{x:r.left+r.width/2,y:r.top+Math.min(100,r.height-10),scroll:e.scrollTop}})()`);
   const before=await state(sid);await press(sid,'ArrowDown');await sleep(200);
   await expect(sid,'inicio',name+' expanded reader keeps keyboard');
   await wheel(sid,100,{x:point.x,y:point.y});await sleep(300);
   check(name+' expanded reader keeps wheel',Math.abs((await state(sid)).y-before.y)<1&&(await state(sid)).active==='inicio');
   await swipe(sid,70,{x:point.x,y:point.y+30});
   check(name+' expanded reader keeps touch',Math.abs((await state(sid)).y-before.y)<1&&(await state(sid)).active==='inicio');
   await h.evaluate(sid,axe);
   const violations=await h.evaluate(sid,`axe.run(document.querySelector('#app'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa','best-practice']}}).then(r=>r.violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)})))`);
   check(name+' expanded accessibility',violations.length===0,violations);
  }
  await h.send('Page.close',{},sid);
 }
 const outside=await h.createPage('outside',{readOnly:false});
 await h.evaluate(outside,`document.getElementById('problema').scrollIntoView({behavior:'instant'});document.activeElement.blur()`);await sleep(400);
 let y=await h.evaluate(outside,'scrollY');await press(outside,'ArrowDown');await sleep(300);
 check('ArrowDown outside tour remains native',(await h.evaluate(outside,'scrollY'))>y);
 await h.evaluate(outside,`document.getElementById('f-nome').scrollIntoView({behavior:'instant',block:'center'});document.getElementById('f-nome').focus({preventScroll:true});window.__fieldArrow=null;document.getElementById('f-nome').addEventListener('keydown',e=>queueMicrotask(()=>window.__fieldArrow=e.defaultPrevented))`);
 await press(outside,'ArrowDown');
 check('form arrow is never captured',await h.evaluate(outside,'window.__fieldArrow===false'));
 await h.evaluate(outside,`document.getElementById('t-inicio').click();document.activeElement.blur()`);await sleep(1000);
 await press(outside,'End');await sleep(800);
 check('End can always leave tour',await h.evaluate(outside,'scrollY+innerHeight>=document.documentElement.scrollHeight-2'));
 const short=await h.createPage('short',{width:844,height:390,readOnly:true});
 await h.evaluate(short,`window.__gesturePhone=document.querySelector('#app [data-phone]');document.getElementById('t-alertas').click();document.activeElement.blur()`);await sleep(700);
 let s=await state(short);check('short desktop retains natural fallback',s.mode==='false'&&s.step===0,s);
 y=s.y;await press(short,'ArrowDown');await sleep(300);
 check('short fallback arrows stay native',(await state(short)).y>y);
 const reduced=await h.createPage('reduced',{width:390,height:844,mobile:true,reduced:true,readOnly:true});
 await h.evaluate(reduced,`void(window.__gesturePhone=document.querySelector('#app [data-phone]'))`);await select(reduced,'inicio');
 await press(reduced,'ArrowDown');await expect(reduced,'cameras','reduced motion keeps gestures');
 await swipe(reduced,240,{fast:true,rest:0});await expect(reduced,'alertas','fast swipe with no cooldown');
 await swipe(reduced,90);await expect(reduced,'protecao','fresh finger takes over immediately after touchEnd');
 check('reduced motion retains no running tour animations',(await state(reduced)).animations===0);
 check('no runtime or hydration errors',h.logs.errors.length===0&&h.logs.console.length===0,{errors:h.logs.errors,console:h.logs.console});
} catch(error) {failed=String(error)} finally {
 await writeFile(h.output+'/report.json',JSON.stringify({results,failed,errors:h.logs.errors,console:h.logs.console},null,2));await h.stop();
}
if(failed)throw new Error(failed);

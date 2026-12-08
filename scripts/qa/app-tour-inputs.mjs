import assert from 'node:assert/strict';
import { openHarness, sleep } from './browser.mjs';
import { outputDir } from './config.mjs';
import { writeFile } from 'node:fs/promises';
const h = await openHarness(outputDir('app-tour-inputs'));
const results = [];
const snapshot = `(()=>{const r=document.querySelector('[data-app-tour]'),s=r.firstElementChild,h=document.querySelector('[data-header]').getBoundingClientRect().height;return {active:r.dataset.activeStep,enabled:r.dataset.scrollytelling,start:r.getBoundingClientRect().top+scrollY-(r.dataset.scrollytelling==='mobile-single'?0:h),step:(r.getBoundingClientRect().height-s.getBoundingClientRect().height)/5,y:scrollY}})()`;
const state = s => h.evaluate(s,snapshot);
function check(name,pass,details){results.push({name,pass,details});console.log(JSON.stringify(results.at(-1)));assert.ok(pass,name)}
try {
 const sid = await h.createPage('inputs', {readOnly:true});
 let s = await state(sid);
 await h.evaluate(sid, `scrollTo({top:${s.start+.5*s.step},behavior:'instant'})`);
 await sleep(300);
 await h.send('Input.dispatchMouseEvent',{type:'mouseWheel',x:500,y:400,deltaY:s.step,deltaX:0},sid);
 await sleep(500);
 s=await state(sid);check('mouse and trackpad wheel',s.active==='cameras',s);
 await h.evaluate(sid, `document.activeElement.blur();document.body.focus()`);
 await h.send('Input.dispatchKeyEvent',{type:'keyDown',key:'PageDown',code:'PageDown',windowsVirtualKeyCode:34},sid);
 await h.send('Input.dispatchKeyEvent',{type:'keyUp',key:'PageDown',code:'PageDown',windowsVirtualKeyCode:34},sid);
 await sleep(700);
 s=await state(sid);check('native PageDown advances',s.active==='alertas',s);
 await h.send('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:1,mobile:false},sid);
 await sleep(500);
 s=await state(sid);check('resize releases pin and retains screen',s.enabled==='false'&&s.active==='alertas',s);
 await h.send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false},sid);
 await sleep(600);
 s=await state(sid);check('resize resumes same stage',s.enabled==='true'&&s.active==='alertas',s);
 await h.send('Page.reload',{},sid);
 await sleep(1500);
 s=await state(sid);check('reload restores scroll stage',s.active==='alertas',s);
 const mobile = await h.createPage('touch', {width:390,height:844,mobile:true,readOnly:true});
 await h.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1},mobile);
 s=await state(mobile);
 await h.evaluate(mobile,`scrollTo({top:${s.start+.5*s.step},behavior:'instant'})`);
 await sleep(400);
 const touchStartY=(await state(mobile)).y;
 for(let gesture=0;gesture<5 && (await state(mobile)).active==='inicio';gesture++) {
  await h.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:190,y:600}]},mobile);
  for(let move=1;move<=10;move++) {
   await h.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:190,y:600-move*35}]},mobile);
   await sleep(30);
  }
  await h.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]},mobile);
  await sleep(300);
 }
 await sleep(500);
 s=await state(mobile);check('touch scroll advances mobile story',s.active==='cameras'&&s.enabled==='mobile-single'&&s.y>touchStartY+100,s);
 check('no runtime errors',h.logs.errors.length===0,h.logs.errors);
} finally {await writeFile(h.output+'/report.json',JSON.stringify({results,logs:h.logs},null,2));await h.stop()}

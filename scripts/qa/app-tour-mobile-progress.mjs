import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { openHarness, sleep } from './browser.mjs';
import { outputDir } from './config.mjs';

const h = await openHarness(outputDir('app-tour-mobile-progress'));
const ids = ['inicio','cameras','alertas','protecao','imoveis'];
// Difference reported by the Poco in interaction 51, events 3893–3895.
const drift = 5676.494491577148 - 5676.494293212891;
const diagnostic = process.env.QA_PROGRESS_DIAGNOSTIC === '1';
const results = [], traces = [];
function check(name,pass,details) {
  results.push({name,pass:!!pass,details});console.log(JSON.stringify({name,pass:!!pass}));
  if(!diagnostic)assert.ok(pass,name);
}
const snapshot = `(()=>{
 const root=document.querySelector('[data-app-tour]'),stage=root.firstElementChild;
 const rect=e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height}};
 const menu=root.querySelector('[role=tablist]'),phone=root.querySelector('[data-phone]');
 const r=root.getBoundingClientRect(),s=stage.getBoundingClientRect();
 return{active:root.dataset.activeStep,tab:menu.querySelector('[aria-selected=true]').id,
 screen:root.querySelector('[data-tour-screen]:not([hidden])').dataset.tourScreen,
 panel:root.querySelector('[role=tabpanel][data-active=true]').id,focus:document.activeElement.id,
 start:r.top+scrollY,step:(r.height-s.height)/5,y:scrollY,phone:rect(phone),menu:rect(menu),
 copy:rect(root.querySelector('[role=tabpanel][data-active=true]')),root:rect(root),
 buttons:[...menu.querySelectorAll('[data-tour-tab]')].map(rect),expanded:root.dataset.desktopExpanded,
 calls:window.dataLayer?.filter(e=>e.event==='app_tab')??[],scrolls:window.__progressScrolls??[],samples:window.__progressFrames??[],drift:window.__actualDrift??null};
})()`;
const state = sid=>h.evaluate(sid,snapshot);
const synced = (s,id)=>s.active===id&&s.tab==='t-'+id&&s.panel==='p-'+id&&s.screen===id;
async function select(sid,id) {
 await h.evaluate(sid,`document.getElementById('t-${id}').click();document.activeElement.blur()`);await sleep(400);
}
async function arm(sid,id,change) {
 await h.evaluate(sid,`(()=>{
  const root=document.querySelector('[data-app-tour]'),native=root.getBoundingClientRect.bind(root);
  const scroll=window.scrollTo.bind(window);window.__progressScrolls=[];window.__progressFrames=[];window.dataLayer=[];
  window.scrollTo=(...args)=>{window.__progressScrolls.push({target:args[0]?.top,active:root.dataset.activeStep});return scroll(...args)};
  const before=native().top+scrollY;
  document.getElementById('t-${id}').addEventListener('focus',()=>{
   ${change==='subpixel'?`root.getBoundingClientRect=()=>{const r=native();return new DOMRect(r.x,r.y+${drift},r.width,r.height)};`:
     `const p=root.closest('section').previousElementSibling;const original=p.style.paddingBottom;p.style.paddingBottom=(parseFloat(getComputedStyle(p).paddingBottom)+48)+'px';window.__undoProgressPadding=()=>{p.style.paddingBottom=original};`}
   window.__actualDrift=root.getBoundingClientRect().top+scrollY-before;
  },{once:true});
  window.__progressWatching=true;requestAnimationFrame(function frame(){window.__progressFrames.push({active:root.dataset.activeStep,y:scrollY});if(window.__progressWatching)requestAnimationFrame(frame)});
  window.__undoProgress=()=>{window.__progressWatching=false;root.getBoundingClientRect=native;window.scrollTo=scroll;window.__undoProgressPadding?.();delete window.__undoProgressPadding;window.dispatchEvent(new Event('resize'))};
 })()`);
}
async function tap(sid,id) {
 const p=await h.evaluate(sid,`(()=>{const r=document.getElementById('t-${id}').getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
 await h.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p]},sid);
 await sleep(72);
 await h.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]},sid);await sleep(450);
}
let failed;
try {
 for(const [width,height] of (process.env.QA_PROGRESS_ORIGINAL_ONLY?[[393,723]]:[[393,723],[320,568],[390,844]])) {
  const sid=await h.createPage('mobile'+width,{width,height,mobile:true,readOnly:true});
  // Start with the exact Alertas -> Início pair; then cover all other pairs.
  const pairs=[[2,0],...ids.flatMap((_,from)=>ids.map((_,to)=>[from,to]).filter(([a,b])=>a!==b&&!(a===2&&b===0)))];
  for(const [from,to] of (process.env.QA_PROGRESS_ORIGINAL_ONLY?pairs.slice(0,1):pairs)) {
   await select(sid,ids[from]);const before=await state(sid);
   await arm(sid,ids[to],'subpixel');await tap(sid,ids[to]);const s=await state(sid);
   traces.push({width,height,from:ids[from],to:ids[to],change:'subpixel',before,after:s});
   check(width+' '+ids[from]+' -> '+ids[to]+' stationary touch survives subpixel remeasure',synced(s,ids[to]),s);
   check(width+' original subpixel difference injected '+from+'-'+to,s.drift>0&&Math.abs(s.drift-drift)<.00001,s.drift);
   check(width+' single selection '+from+'-'+to,s.calls.length===1&&s.calls[0].tab==='t-'+ids[to],s.calls);
   const first=s.samples.findIndex(f=>f.active===ids[to]);
   check(width+' no later step overwrite '+from+'-'+to,first>=0&&s.samples.slice(first).every(f=>f.active===ids[to]),s.samples);
   await h.evaluate(sid,'window.__undoProgress()');await sleep(100);
  }
  if(!process.env.QA_PROGRESS_ORIGINAL_ONLY) {
   for(const [from,to] of [[2,0],[0,4],[4,1],[1,3]]) {
    await select(sid,ids[from]);await arm(sid,ids[to],'real');await tap(sid,ids[to]);const s=await state(sid);
    traces.push({width,height,from:ids[from],to:ids[to],change:'real-start-shift',after:s});
    check(width+' real 48px geometry change preserves intent '+from+'-'+to,synced(s,ids[to])&&s.drift>=47.9&&s.scrolls.length>=2,s);
    await h.evaluate(sid,'window.__undoProgress()');await sleep(100);
   }
   await select(sid,'alertas');
   for(const hgt of [height+90,height-60,height]) {
    const before=await state(sid);
    await h.send('Emulation.setDeviceMetricsOverride',{width,height:hgt,mobile:true,deviceScaleFactor:1},sid);await sleep(400);
    const s=await state(sid);
    check(width+' real viewport height '+hgt+' retains Alertas',synced(s,'alertas')&&Math.abs((s.y-s.start)/s.step-2.5)<.02,s);
    if(hgt!==height)check(width+' viewport actually remeasured '+hgt,s.root.height!==before.root.height,{before,after:s});
   }
   // Preserve native, non-centered logical progress on a subsequent resize.
   await h.evaluate(sid,`(()=>{const r=document.querySelector('[data-app-tour]'),step=(r.getBoundingClientRect().height-r.firstElementChild.getBoundingClientRect().height)/5;scrollTo({top:r.getBoundingClientRect().top+scrollY+2.25*step,behavior:'instant'})})()`);await sleep(200);
   const before=await state(sid);
   await h.send('Emulation.setDeviceMetricsOverride',{width,height:height+90,mobile:true,deviceScaleFactor:1},sid);await sleep(400);
   const s=await state(sid);
   check(width+' native fractional progress preserved on resize',synced(s,'alertas')&&Math.abs((s.y-s.start)/s.step-(before.y-before.start)/before.step)<.02,{before,after:s});
  }
  await h.send('Page.close',{},sid);
 }
 check('no runtime errors',h.logs.errors.length===0,h.logs.errors);
}catch(error){failed=String(error)}finally{
 await writeFile(h.output+'/report.json',JSON.stringify({results,traces,failed,errors:h.logs.errors,console:h.logs.console},null,2));await h.stop();
}
if(failed)throw new Error(failed);

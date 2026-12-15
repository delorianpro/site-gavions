import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { openHarness, sleep } from './browser.mjs';
import { outputDir } from './config.mjs';

const h = await openHarness(outputDir('app-tour-expansion'));
const baselineOnly = process.env.QA_EXPANSION_BASELINE === '1';
const baselineDir = process.env.QA_EXPANSION_BASELINE_DIR;
const baseline = baselineDir ? JSON.parse(await readFile(baselineDir + '/report.json', 'utf8')) : null;
const ids = ['inicio', 'cameras', 'alertas', 'protecao', 'imoveis'];
const results = [], mobile = [], traces = [];
const sourceHashes=process.env.QA_EXPANSION_SOURCE_BASELINE?JSON.parse(await readFile(process.env.QA_EXPANSION_SOURCE_BASELINE,'utf8')):null;
const snapshot = `(() => {
 const root=document.querySelector('[data-app-tour]'),stage=root.firstElementChild;
 const phone=root.querySelector('[data-phone]'),menu=root.querySelector('[role=tablist]');
 const panel=root.querySelector('[role=tabpanel][data-active=true]');
 const rect=e=>{const r=e.getBoundingClientRect();return {left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height}};
 const header=document.querySelector('[data-header]').getBoundingClientRect().height;
 return {active:root.dataset.activeStep,screen:root.querySelector('[data-tour-screen]:not([hidden])').dataset.tourScreen,
 tab:menu.querySelector('[aria-selected=true]').id,panel:panel.id,expanded:root.dataset.desktopExpanded==='true',
 enabled:root.dataset.scrollytelling==='true',phone:rect(phone),menu:rect(menu),copy:rect(panel.parentElement),
 root:rect(root),stage:rect(stage),section:rect(root.closest('section')),start:root.getBoundingClientRect().top+scrollY-(innerWidth<700?0:header),
 step:(root.getBoundingClientRect().height-stage.getBoundingClientRect().height)/5,y:scrollY,
 samePhone:phone===window.__expansionPhone,count:root.querySelectorAll('[data-phone]').length,
 overflow:document.documentElement.scrollWidth>innerWidth,
 animations:root.getAnimations({subtree:true}).filter(a=>a.playState==='running').length};
})()`;
const state = sid => h.evaluate(sid, snapshot);
const synced = (s,id) => s.active===id && s.screen===id && s.tab==='t-'+id && s.panel==='p-'+id;
async function comparePixels(sid,png,oldPng,svgRegions=[]) {
 if(png.equals(oldPng))return {changed:0,significant:0,maxDelta:0,meanDelta:0};
 return h.evaluate(sid,`(async()=>{
  const pixels=await Promise.all(${JSON.stringify([png.toString('base64'),oldPng.toString('base64')])}.map(async data=>{
   const img=new Image();img.src='data:image/png;base64,'+data;await img.decode();
   const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const ctx=c.getContext('2d');ctx.drawImage(img,0,0);return ctx.getImageData(0,0,c.width,c.height).data;
  }));const regions=${JSON.stringify(svgRegions)},width=innerWidth;let changed=0,significant=0,maxDelta=0,total=0,svgChanged=0;
  for(let i=0;i<pixels[0].length;i+=4){let delta=0;for(let j=0;j<3;j++){const d=Math.abs(pixels[0][i+j]-pixels[1][i+j]);delta=Math.max(delta,d);total+=d}const x=(i/4)%width,y=Math.floor(i/4/width);if(regions.some(r=>x>=r.x&&x<r.x+r.width&&y>=r.y&&y<r.y+r.height)){if(delta)svgChanged++;for(let j=0;j<3;j++)total-=Math.abs(pixels[0][i+j]-pixels[1][i+j]);continue}if(delta)changed++;if(delta>16)significant++;maxDelta=Math.max(delta,maxDelta)}
  return {changed,significant,maxDelta,svgChanged,meanDelta:total/(pixels[0].length/4*3)};
 })()`);
}
function check(name,pass,details) {
 results.push({name,pass:!!pass,details}); console.log(JSON.stringify({name,pass:!!pass})); assert.ok(pass,name);
}
async function jump(sid,y,delay=500) {
 await h.evaluate(sid,`scrollTo({top:${y},behavior:'instant'})`); await sleep(delay); return state(sid);
}
async function select(sid,id) {
 await h.evaluate(sid,`document.getElementById('t-${id}').click();document.activeElement.blur()`); await sleep(1000); return state(sid);
}
async function wheel(sid,delta=100) {
 const s=await state(sid);
 await h.send('Input.dispatchMouseEvent',{type:'mouseWheel',x:s.root.left+6,y:160,deltaX:0,deltaY:delta},sid); await sleep(25);
}
async function watch(sid) {
 await h.evaluate(sid,`window.__expansionFrames=[];window.__expansionWatching=true;requestAnimationFrame(function sample(){window.__expansionFrames.push(${snapshot});if(window.__expansionWatching)requestAnimationFrame(sample)})`);
}
async function finish(sid,name,initial,id) {
 const frames=await h.evaluate(sid,'window.__expansionWatching=false;window.__expansionFrames');
 traces.push({name,frames});
 check(name+' preserves one phone, aspect ratio, track, copy, menu and stage',frames.length>8&&frames.every(s=>
  s.samePhone&&s.count===1&&synced(s,id)&&!s.overflow&&Math.abs(s.phone.height/s.phone.width-2.1)<.01
  &&Math.abs(s.root.height-initial.root.height)<1&&Math.abs(s.copy.left-initial.copy.left)<1&&Math.abs(s.copy.width-initial.copy.width)<1
  &&Math.abs(s.menu.top-initial.menu.top)<1),{frames:frames.length});
 check(name+' has intermediate frames without jumps',frames.some(s=>s.phone.height>initial.phone.height+2)&&frames.every((s,i)=>!i||Math.abs(s.phone.height-frames[i-1].phone.height)<100),{frames:frames.length});
}
let failed;
try {
 if(sourceHashes)for(const [file,hash]of Object.entries(sourceHashes).filter(([file])=>file.endsWith('.css'))){const current=createHash('sha256').update(await readFile(new URL('../../'+file,import.meta.url))).digest('hex');check('protected stylesheet unchanged / '+file,current===hash)}
 // The same raster captures are collected from the untouched production build
 // and the final build. Up to .1% of pixels may differ by >16/channel and
 // the average channel difference must stay <=.05 (SVG raster/compositor
 // noise); phone, card, menu and scroll geometry must be exactly identical.
 for(const [width,height] of (process.env.QA_EXPANSION_DESKTOP_ONLY==='1'?[]:[[320,568],[360,640],[375,667],[390,844],[393,852],[414,896],[430,932],[568,320]].filter(([width])=>!process.env.QA_EXPANSION_MOBILE_WIDTHS||process.env.QA_EXPANSION_MOBILE_WIDTHS.split(',').map(Number).includes(width)))) {
  const sid=await h.createPage('mobile-'+width,{width,height,mobile:true,readOnly:true});
  await h.evaluate(sid,`void(window.__expansionPhone=document.querySelector('#app [data-phone]'))`);
  for(const id of ids) for(const expanded of [false,true]) {
   if(!expanded) await select(sid,id);
   else {await h.evaluate(sid,`document.querySelector('[role=tabpanel][data-active=true] button[aria-expanded]').click()`);await sleep(450);}
   const name=`mobile-${width}x${height}-${id}-${expanded?'expanded':'collapsed'}`;
   const s=await state(sid);mobile.push({name,...s});
   await h.screenshot(sid,name+'.png');
   if(baseline) {
    const old=baseline.mobile.find(b=>b.name===name);
    const png=await readFile(h.output+'/'+name+'.png'),oldPng=await readFile(baselineDir+'/'+name+'.png');
    // Blink may retain slightly different raster origins for SVG backgrounds
    // inside the animated grid. Isolate only those 20px tick cells, and only
    // after proving the original stylesheets byte-identical. Text, layout,
    // colors and all other pixels retain the strict comparison below.
    const svgRegions=sourceHashes&&expanded?await h.evaluate(sid,`(()=>{const pane=document.querySelector('[role=tabpanel][data-active=true] [data-tour-details]'),clip=pane.getBoundingClientRect();return [...pane.querySelectorAll('li')].map(e=>{const s=getComputedStyle(e,'::before'),r=e.getBoundingClientRect(),x=r.x+parseFloat(s.left),y=r.y+parseFloat(s.top);return{x:Math.max(x,clip.left),y:Math.max(y,clip.top),width:Math.min(x+parseFloat(s.width),clip.right)-Math.max(x,clip.left),height:Math.min(y+parseFloat(s.height),clip.bottom)-Math.max(y,clip.top),svg:s.backgroundImage.includes('image/svg+xml')}}).filter(r=>r.svg&&r.width>0&&r.height>0)})()`):[];
    const raster=await comparePixels(sid,png,oldPng,svgRegions);
    check(name+' same visual and scroll geometry',raster.significant/(width*height)<=.001&&raster.meanDelta<=.05&&JSON.stringify(s.phone)===JSON.stringify(old.phone)&&JSON.stringify(s.copy)===JSON.stringify(old.copy)&&JSON.stringify(s.menu)===JSON.stringify(old.menu)&&s.root.height===old.root.height&&s.y===old.y&&!s.expanded,{...s,raster});
   }
  }
  await h.send('Page.close',{},sid);
 }
 if(!baselineOnly&&process.env.QA_EXPANSION_MOBILE_ONLY!=='1') {
  for(const [width,height] of (process.env.QA_EXPANSION_EDGE_ONLY==='1'?[]:[[1920,1080],[1440,900],[1366,768],[1280,720],[1366,650],[1280,600],[1024,768],[820,1180],[700,700],[844,390]])) {
   const name=width+'x'+height,sid=await h.createPage(name,{width,height,readOnly:true});
   await h.evaluate(sid,`void(window.__expansionPhone=document.querySelector('#app [data-phone]'))`);
   let s=await select(sid,'inicio');
   check(name+' starts compact',!s.expanded&&s.samePhone&&s.count===1,s);
   if(!s.enabled) {
    const y=s.y;
    await h.send('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowDown',code:'ArrowDown',windowsVirtualKeyCode:40},sid);
    await h.send('Input.dispatchKeyEvent',{type:'keyUp',key:'ArrowDown',code:'ArrowDown',windowsVirtualKeyCode:40},sid);
    await sleep(400);s=await state(sid);
    check(name+' natural short viewport fallback',!s.expanded&&s.y>y&&s.samePhone&&!s.overflow,s);
    for(const id of ids)check(name+' fallback menu '+id,synced(await select(sid,id),id));
    await h.send('Page.close',{},sid);continue;
   }
   const compact=s;
   await h.screenshot(sid,name+'-compact.png');
   await watch(sid);await wheel(sid);await sleep(120);
   s=await state(sid);check(name+' first gesture expands without changing step',s.expanded&&synced(s,'inicio')&&s.animations>0,s);
   // Momentum continues past the animation duration. No event may advance.
   for(const delta of [80,60,40,25,15,8,4,2,1]){await wheel(sid,delta);await sleep(60);}
   await sleep(250);await finish(sid,name+' expansion',compact,'inicio');s=await state(sid);
   check(name+' expanded phone uses available column and viewport',s.phone.height>compact.phone.height+1&&s.phone.bottom<=height-8&&s.phone.bottom+16<=s.section.bottom&&s.phone.top>=s.menu.bottom&&s.phone.right<=width-8&&s.phone.left>=s.copy.right+16,s);
   await h.screenshot(sid,name+'-expanded.png');
   const expandedBounds=s.phone;
   for(const order of [ids.slice(1),ids.slice(0,4).reverse()]) for(const id of order) {
    await wheel(sid,order[0]==='cameras'?100:-100);await sleep(450);s=await state(sid);
    check(name+' consecutive gesture '+id,synced(s,id)&&s.expanded&&JSON.stringify(s.phone)===JSON.stringify(expandedBounds),s);
   }
   for(const id of ['imoveis','cameras','protecao','inicio']) {
    s=await select(sid,id);check(name+' direct menu '+id,synced(s,id)&&s.expanded&&s.samePhone,s);
   }
   s=await select(sid,'imoveis');
   // Sample just inside the boundary, allowing native scroll rounding to settle.
   s=await jump(sid,s.start+5*s.step-16);
   check(name+' complete last step clears next section at end of track',synced(s,'imoveis')&&s.expanded&&JSON.stringify(s.phone)===JSON.stringify(expandedBounds)&&s.phone.bottom+16<=s.section.bottom,s);
   await wheel(sid);await sleep(500);s=await state(sid);
   check(name+' outward gesture collapses and releases page',!s.expanded&&s.y>s.start+5*s.step&&Math.abs(s.phone.width-compact.phone.width)<1,s);
   s=await jump(sid,s.start+4.5*s.step);
   check(name+' reverse reentry starts compact at last step',!s.expanded&&synced(s,'imoveis'),s);
   await wheel(sid,-100);await sleep(500);s=await state(sid);
   check(name+' reverse entry first gesture only expands',s.expanded&&synced(s,'imoveis'),s);
   await wheel(sid,-100);await sleep(450);s=await state(sid);
   check(name+' reverse entry next gesture navigates',s.expanded&&synced(s,'protecao'),s);
   await select(sid,'inicio');await wheel(sid,-100);await sleep(500);s=await state(sid);
   check(name+' upward exit collapses and releases page',!s.expanded&&s.y<s.start&&s.samePhone,s);
   await h.send('Page.close',{},sid);
  }
  const sid=await h.createPage('reduced',{width:1366,height:768,reduced:true,readOnly:true});
  await h.evaluate(sid,`void(window.__expansionPhone=document.querySelector('#app [data-phone]'))`);
  await select(sid,'inicio');await wheel(sid);await sleep(50);let s=await state(sid);
  check('reduced motion expands instantly on same step',s.expanded&&s.animations===0&&synced(s,'inicio'),s);
  await sleep(350);await wheel(sid);await sleep(50);s=await state(sid);
  check('reduced motion next gesture navigates',s.expanded&&s.animations===0&&synced(s,'cameras'),s);
  const edge=await h.createPage('entry-and-resize',{width:1366,height:768,readOnly:true});
  await h.evaluate(edge,`void(window.__expansionPhone=document.querySelector('#app [data-phone]'))`);
  s=await state(edge);await jump(edge,s.start+2);await wheel(edge);await sleep(500);s=await state(edge);
  check('first gesture at natural entry settles header and expands same step',s.expanded&&synced(s,'inicio')&&s.phone.top>=s.menu.bottom&&s.phone.bottom<=768-8,s);
  await select(edge,'imoveis');await wheel(edge);await sleep(60);s=await state(edge);
  check('exit animates collapse without blocking page or covering next section',!s.expanded&&s.animations>0&&s.y>s.start+5*s.step&&s.phone.bottom+16<=s.section.bottom,s);
  // Reverse before collapse finishes: continue from the current visual matrix.
  // Allow a new wheel gesture (200 ms quiet), while the 430 ms collapse is
  // still running. Earlier wheel events remain part of the outgoing tail.
  await jump(edge,s.start+4.5*s.step,210);const before=await state(edge);await wheel(edge,-100);const after=await state(edge);
  check('rapid reverse reentry keeps the same continuous handset',after.expanded&&after.samePhone&&synced(after,'imoveis')&&Math.abs(after.phone.width-before.phone.width)<50,{before,after});
  await sleep(500);
  for(const [width,height,mobile]of[[1440,900,false],[390,844,true],[1366,768,false]]) {
   await h.send('Emulation.setDeviceMetricsOverride',{width,height,mobile,deviceScaleFactor:1},edge);await sleep(600);s=await state(edge);
   check('resize '+width+'x'+height+' preserves screen, handset and boundaries',s.samePhone&&synced(s,'imoveis')&&!s.overflow&&(!mobile||!s.expanded),s);
  }
  // A new finger or key during expansion cannot change the stage.
  // A different menu selection now expands by itself. Prepare a fresh compact
  // entry through scroll, so this scenario still exercises the first wheel.
  await jump(edge,s.start-30);await jump(edge,s.start+.5*s.step);
  await wheel(edge);await sleep(70);
  await h.send('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowDown',code:'ArrowDown',windowsVirtualKeyCode:40},edge);
  await h.send('Input.dispatchKeyEvent',{type:'keyUp',key:'ArrowDown',code:'ArrowDown',windowsVirtualKeyCode:40},edge);
  s=await state(edge);check('keyboard during expansion cannot advance',s.expanded&&synced(s,'inicio'),s);
 }
 check('no runtime or hydration errors',h.logs.errors.length===0&&h.logs.console.length===0,{errors:h.logs.errors,console:h.logs.console});
}catch(error){failed=String(error)}finally{
 await writeFile(h.output+'/report.json',JSON.stringify({results,mobile,failed,errors:h.logs.errors,console:h.logs.console},null,2));
 await writeFile(h.output+'/transitions.json',JSON.stringify(traces,null,2));await h.stop();
}
if(failed)throw new Error(failed);

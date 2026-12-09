import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { openHarness, sleep } from './browser.mjs';
import { outputDir } from './config.mjs';
import { inspectIndicatorPixels } from './app-tour-indicator-pixels.mjs';

const h=await openHarness(outputDir('app-tour-indicator'));
const baselineOnly=process.env.QA_MENU_BASELINE==='1';
const previous=process.env.QA_MENU_BASELINE_DIR?JSON.parse(await readFile(process.env.QA_MENU_BASELINE_DIR+'/report.json','utf8')):null;
const axe=await readFile(createRequire(import.meta.url).resolve('axe-core/axe.min.js'),'utf8');
const ids=['inicio','cameras','alertas','protecao','imoveis'];
const results=[],states=[],traces=[],captures=[];
function check(name,pass,details){results.push({name,pass:!!pass,details});console.log(JSON.stringify({name,pass:!!pass}));assert.ok(pass,name)}
const snapshot=`(()=>{
 const root=document.querySelector('[data-app-tour]'),list=root.querySelector('[role=tablist]'),indicator=list.querySelector('[data-tour-indicator]'),ink=indicator?.firstElementChild;
 const rect=e=>{const r=e.getBoundingClientRect();return {left:r.left,top:r.top,width:r.width,height:r.height}};
 const rgba=color=>{const c=document.createElement('canvas');c.width=c.height=1;const ctx=c.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,1,1);return [...ctx.getImageData(0,0,1,1).data]};
 const buttons=[...list.querySelectorAll('[data-tour-tab]')];
 return {active:root.dataset.activeStep,screen:root.querySelector('[data-tour-screen]:not([hidden])').dataset.tourScreen,panel:root.querySelector('[role=tabpanel][data-active=true]').id,
  selected:list.querySelector('[aria-selected=true]').id,list:rect(list),ready:list.dataset.indicatorReady,settled:list.dataset.indicatorSettled,
  count:list.querySelectorAll('[data-tour-indicator]').length,indicator:indicator?{...rect(indicator),background:rgba(getComputedStyle(indicator).backgroundColor),opacity:getComputedStyle(indicator).opacity,radius:getComputedStyle(indicator).borderRadius}:null,
  ink:ink?{...rect(ink),color:rgba(getComputedStyle(ink.firstElementChild).color),labels:[...ink.children].map(e=>({rect:rect(e),text:rect(e.lastElementChild),icon:rect(e.firstElementChild)}))}:null,
  buttons:buttons.map(e=>({id:e.id,...rect(e),background:rgba(getComputedStyle(e).backgroundColor),color:rgba(getComputedStyle(e).color),font:getComputedStyle(e).font,padding:getComputedStyle(e).padding,gap:getComputedStyle(e).gap,radius:getComputedStyle(e).borderRadius,text:rect(e.lastElementChild),icon:rect(e.firstElementChild),animations:e.getAnimations().length})),
  animations:indicator?list.getAnimations({subtree:true}).map(a=>({target:a.effect.target.dataset.tourIndicator!==undefined?'indicator':a.effect.target.dataset.tourIndicatorInk!==undefined?'ink':'other',property:a.transitionProperty,state:a.playState,time:a.currentTime,duration:a.effect.getTiming().duration})):[],
  phone:rect(root.querySelector('[data-phone]')),samePhone:root.querySelector('[data-phone]')===window.__indicatorPhone,focus:document.activeElement.id,
  hidden:indicator?.getAttribute('aria-hidden'),inert:indicator?.inert,scrollLeft:list.scrollLeft};
})()`;
const state=sid=>h.evaluate(sid,snapshot);
const near=(a,b,epsilon=.35)=>['left','top','width','height'].every(k=>Math.abs(a[k]-b[k])<epsilon);
const relative=(rect,origin)=>({...rect,left:rect.left-origin.left,top:rect.top-origin.top});
async function select(sid,id,delay=380){await h.evaluate(sid,`document.getElementById('t-${id}').click();document.activeElement.blur()`);if(delay)await sleep(delay)}
async function watch(sid){await h.evaluate(sid,`window.__indicatorFrames=[];window.__indicatorWatch=true;requestAnimationFrame(function frame(){window.__indicatorFrames.push(${snapshot});if(window.__indicatorWatch)requestAnimationFrame(frame)})`)}
async function finish(sid,name,from,to,{rapid=false}={}) {
 const frames=await h.evaluate(sid,'window.__indicatorWatch=false;window.__indicatorFrames');traces.push({name,frames});
 if(baselineOnly)return;
 check(name+' samples intermediate animation frames',frames.length>=8,frames.length);
 check(name+' exactly one opaque green background in every frame',frames.every(f=>f.count===1&&f.indicator.opacity==='1'&&f.indicator.background[3]===255&&f.buttons.every(b=>b.background[3]===0&&b.animations===0)));
 check(name+' ink stays aligned with original text and icons in every frame',frames.every(f=>f.ink.labels.every((label,i)=>near(label.rect,f.buttons[i])&&near(label.text,f.buttons[i].text)&&near(label.icon,f.buttons[i].icon))));
 check(name+' phone and copy stay synchronized in every frame',frames.every(f=>f.samePhone&&f.screen===f.active&&f.panel==='p-'+f.active&&f.selected==='t-'+f.active));
 check(name+' each animation property has one transition',frames.every(f=>new Set(f.animations.map(a=>a.target+':'+a.property)).size===f.animations.length&&f.animations.filter(a=>a.target!=='other').every(a=>rapid?a.duration>0&&a.duration<=300.1:Math.abs(a.duration-300)<.1)));
 if(!rapid) {
  const first=frames[0].indicator.left,last=frames.at(-1).indicator.left,dir=Math.sign(last-first);
  check(name+' moves continuously in the selected direction',Math.abs(last-first)>1&&frames.every((f,i)=>!i||dir*(f.indicator.left-frames[i-1].indicator.left)>=-.3));
 }
 const s=await state(sid),button=s.buttons[ids.indexOf(to)];
 check(name+' lands exactly on selected button including variable width',s.active===to&&s.settled==='true'&&near(s.indicator,button),s);
}
async function menuShot(sid,file) {
 const s=await state(sid);
 // Capture the viewport first: document-coordinate clipping during sticky
 // scrolling can return blank pixels or temporarily change scrollbar geometry.
 const shot=await h.send('Page.captureScreenshot',{format:'png'},sid);
 const clip={x:Math.floor(s.list.left),y:Math.floor(s.list.top),width:Math.ceil(s.list.left+s.list.width)-Math.floor(s.list.left),height:Math.ceil(s.list.top+s.list.height)-Math.floor(s.list.top)};
 const png=await h.evaluate(sid,`(async()=>{const image=new Image();image.src='data:image/png;base64,'+${JSON.stringify(shot.data)};await image.decode();const r=${JSON.stringify(clip)},canvas=document.createElement('canvas');canvas.width=r.width;canvas.height=r.height;canvas.getContext('2d').drawImage(image,r.x,r.y,r.width,r.height,0,0,r.width,r.height);return canvas.toDataURL('image/png').split(',')[1]})()`);
 await writeFile(h.output+'/'+file,Buffer.from(png,'base64'));return file;
}
async function rasterFrames(sid,name,to) {
 await select(sid,'inicio',900);await select(sid,to,0);
 await h.evaluate(sid,`(()=>{const root=document.querySelector('[data-app-tour]'),header=document.querySelector('[data-header]'),step=(root.getBoundingClientRect().height-root.firstElementChild.getBoundingClientRect().height)/5;scrollTo({top:root.getBoundingClientRect().top+scrollY-(innerWidth<700?0:header.getBoundingClientRect().height)+(${ids.indexOf(to)}+.5)*step,behavior:'instant'})})()`);
 // Pause the browser's actual CSS transitions and inspect every animation
 // frame at 60 Hz, rather than inferring pixels from only the endpoints.
 await h.evaluate(sid,`window.__menuAnimations=document.querySelector('[role=tablist]').getAnimations({subtree:true});for(const a of window.__menuAnimations){a.pause();a.currentTime=0}`);
 for(let frame=0;frame<=18;frame++) {
  const time=frame*300/18;
  await h.evaluate(sid,`for(const a of window.__menuAnimations)a.currentTime=${time}`);
  const file=await menuShot(sid,name+'-frame-'+String(frame).padStart(2,'0')+'.png');
  captures.push({name,time,file,state:await state(sid)});
 }
 await h.evaluate(sid,'for(const a of window.__menuAnimations)a.finish()');await sleep(50);
 if(!baselineOnly){
  const pixels=await inspectIndicatorPixels(h,sid,name,captures,h.output);
  check(name+' rendered text and icon pixels keep at least 4.5:1 contrast in all 19 frames',pixels.frames===19&&pixels.samples>100&&pixels.failures.length===0&&pixels.coverage.every(c=>c.text>0&&c.icon>0),pixels);
 }
}
let failed;
try {
 for(const [width,height]of(process.env.QA_MENU_EDGE_ONLY==='1'?[]:[[1440,1000],[820,1180],[700,700],[390,844],[320,568],[568,320]])) {
  const name=width+'x'+height,sid=await h.createPage(name,{width,height,mobile:width<700,readOnly:true});
  await h.evaluate(sid,`void(window.__indicatorPhone=document.querySelector('#app [data-phone]'))`);
  for(const id of ids) {
   await select(sid,id,1000);const s=await state(sid);states.push({name,id,...s});
   await menuShot(sid,name+'-'+id+'.png');
   if(!baselineOnly){
    check(name+' static indicator '+id,s.ready==='true'&&s.count===1&&near(s.indicator,s.buttons[ids.indexOf(id)])&&s.hidden==='true'&&s.inert,s);
    const old=previous?.states.find(p=>p.name===name&&p.id===id);
    // Normalize document scrolling in the short desktop's natural fallback.
    // Menu dimensions, horizontal position, phone offset and all label geometry
    // still have to match the original; a scroll offset is not a layout change.
    if(old)check(name+' preserves static layout '+id,near({...s.list,top:0},{...old.list,top:0})&&near(relative(s.phone,s.list),relative(old.phone,old.list))&&s.buttons.every((b,i)=>near(relative(b,s.list),relative(old.buttons[i],old.list))&&near(relative(b.text,s.list),relative(old.buttons[i].text,old.list))&&near(relative(b.icon,s.list),relative(old.buttons[i].icon,old.list))&&b.font===old.buttons[i].font&&b.radius===old.buttons[i].radius&&b.padding===old.buttons[i].padding&&b.gap===old.buttons[i].gap));
   }
  }
  await select(sid,'inicio',1000);await watch(sid);await select(sid,'cameras');await finish(sid,name+' forward','inicio','cameras');
  await watch(sid);await select(sid,'inicio');await finish(sid,name+' reverse','cameras','inicio');
  await watch(sid);await select(sid,'imoveis');await finish(sid,name+' nonconsecutive','inicio','imoveis');
  await watch(sid);
  await select(sid,'inicio',65);await select(sid,'protecao',55);await select(sid,'cameras',60);await select(sid,'imoveis',380);
  await finish(sid,name+' rapid reversals','imoveis','imoveis',{rapid:true});
  if([1440,390,320].includes(width))await rasterFrames(sid,name,'imoveis');
  if(!baselineOnly){
   await h.evaluate(sid,axe);
   const violations=await h.evaluate(sid,`axe.run(document.querySelector('#app'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa','best-practice']}}).then(r=>r.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})))`);
   check(name+' accessibility and static contrast',violations.length===0,violations);
  }
  await h.send('Page.close',{},sid);
 }
 if(!baselineOnly){
  const sid=await h.createPage('resize',{width:390,height:844,mobile:true,readOnly:true});
  await h.evaluate(sid,`void(window.__indicatorPhone=document.querySelector('#app [data-phone]'))`);await select(sid,'alertas',900);
  for(const [width,height]of[[320,568],[1366,768],[700,700],[568,320],[390,844]]) {
   await h.send('Emulation.setDeviceMetricsOverride',{width,height,mobile:width<700,deviceScaleFactor:1},sid);await sleep(450);
   const s=await state(sid);check('resize '+width+'x'+height+' remeasures indicator without stale geometry',near(s.indicator,s.buttons[ids.indexOf(s.active)])&&s.samePhone,s);
  }
  await select(sid,'inicio',800);await select(sid,'imoveis',80);
  await h.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]},sid);await sleep(80);
  let s=await state(sid);check('enabling reduced motion stops a running indicator',near(s.indicator,s.buttons[4])&&s.animations.length===0,s);
  await select(sid,'cameras',50);s=await state(sid);check('reduced motion selects immediately without transitions',near(s.indicator,s.buttons[1])&&s.animations.length===0,s);
  const nojs=await h.createPage('no-js',{width:390,height:844,mobile:true,readOnly:true,jsDisabled:true});
  const dom=await h.send('DOM.getDocument',{},nojs);const html=await h.send('DOM.getOuterHTML',{nodeId:dom.root.nodeId},nojs);
  check('server markup preserves selected button and hides decorative ink without JavaScript',html.outerHTML.includes('aria-selected="true"')&&html.outerHTML.includes('data-tour-indicator="" aria-hidden="true" inert="" hidden=""'));
 }
 check('no runtime or hydration errors',h.logs.errors.length===0&&h.logs.console.length===0,{errors:h.logs.errors,console:h.logs.console});
}catch(error){failed=String(error)}finally{
 await writeFile(h.output+'/report.json',JSON.stringify({results,states,traces,captures,failed,errors:h.logs.errors,console:h.logs.console},null,2));await h.stop();
}
if(failed)throw new Error(failed);

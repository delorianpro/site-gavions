import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { openHarness, sleep, waitUntil } from './browser.mjs';
import { outputDir } from './config.mjs';
import { duration, endingStart, closingContent, phoneScene } from '../../lib/na-pratica/timeline.ts';

const output=outputDir('simulation-finish'),h=await openHarness(output),results=[];
const require=createRequire(import.meta.url),axe=await readFile(require.resolve('axe-core/axe.min.js'),'utf8');
let failure;
function check(name,pass,details){results.push({name,pass:!!pass,details});console.log(JSON.stringify(results.at(-1)));if(!pass)throw Error(name);}
async function seek(sid,time){
 await h.evaluate(sid,`(()=>{const e=document.querySelector('[data-narrative-progress]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${time});e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
 await waitUntil(()=>h.evaluate(sid,"document.querySelector('[data-narrative]').dataset.loading==='false'"),'seek');
}
const scroll="(()=>{const s=document.querySelector('[data-narrative]');scrollTo({top:s.getBoundingClientRect().top+scrollY-document.querySelector('[data-header]').getBoundingClientRect().height-12,behavior:'instant'})})()";
const probe=`(()=>{
 const s=document.querySelector('[data-narrative]'),rect=e=>e?.getBoundingClientRect().toJSON(),focus=s.querySelector('[data-message-focus]'),source=s.querySelector(focus?.dataset.messageFocus==='photo'?'[data-whatsapp-photo]':'[data-native-notification]');
 return {time:+s.dataset.time,playing:s.dataset.playing==='true',stage:rect(s),phone:rect(s.querySelector('[data-narrative-phone] [data-phone]')),controls:rect(s.querySelector('[data-narrative-play]').parentElement),focus:rect(focus),kind:focus?.dataset.messageFocus,progress:focus?.dataset.focusProgress,sourceOpacity:source?+getComputedStyle(source).opacity:null,sourceText:source?.textContent,focusText:focus?.textContent,focusNative:s.querySelector('[data-focused-notification]')?.innerHTML.replace(/ style="[^"]*"/gu,''),sourceNative:s.querySelector('[data-native-notification]')?.innerHTML.replace(/ style="[^"]*"/gu,''),caption:s.querySelector('[data-caption]')?.textContent,ending:s.querySelector('[data-institutional-ending]')?.textContent,phoneOpacity:+getComputedStyle(s.querySelector('[data-narrative-phone]')).opacity,overflow:document.documentElement.scrollWidth>innerWidth,videoCount:s.querySelectorAll('video').length,physical:rect(s.querySelector('[data-physical-state]')),copy:rect(s.querySelector('[class*="captionArea"]'))};
})()`;
const inside=(a,b)=>a.left>=b.left-.5&&a.right<=b.right+.5&&a.top>=b.top-.5&&a.bottom<=b.bottom+.5;
const equal=(a,b)=>['x','y','width','height'].every(k=>Math.abs(a[k]-b[k])<.2);
const mirrorProbe=`(()=>{
 const s=document.querySelector('[data-narrative]'),mirror=s.querySelector('[data-physical-video]'),v=s.querySelector('[data-event-player] video'),c=document.createElement('canvas');c.width=1280;c.height=720;
 const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(v,0,0,1280,720);const a=ctx.getImageData(0,0,1280,720).data,b=mirror.getContext('2d').getImageData(0,0,1280,720).data;
 let mismatch=0;for(let i=0;i<a.length;i+=4)if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>3)mismatch++;
 return {mismatch,frame:v.currentTime,scene:s.dataset.scene,kind:s.querySelector('[data-physical-state]').dataset.physicalKind,fit:getComputedStyle(mirror).objectFit,metadata:mirror.parentElement.querySelector('span').textContent,paused:v.paused,active:[...s.querySelectorAll('video')].filter(v=>!v.paused).length};
})()`;
async function click(sid,selector){
 const point=await h.evaluate(sid,`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
 await h.send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...point},sid);await h.send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...point},sid);
}
try{
 check('shorter narrative including institutional ending',duration<92&&endingStart<82&&Math.abs(duration-endingStart-10.4)<1e-5,{duration,endingStart});
 for(const [width,height] of process.env.QA_RUNTIME_ONLY?[]:[[1440,900],[1366,768],[1366,540],[1280,600],[1080,800],[768,1024],[390,844],[320,568],[844,390],[740,390]]){
  const label=`${width}x${height}`,sid=await h.createPage(label,{width,height,mobile:width<768||height<500,reduced:true,readOnly:true});
  await h.evaluate(sid,scroll);await sleep(150);
  await seek(sid,phoneScene('notification').start+.8);const baseline=await h.evaluate(sid,probe);
  for(const [id,kind,offset] of [['notification','notification',3.6],['whatsapp','photo',3.3]]){
   const scene=phoneScene(id);
   await seek(sid,scene.start+.8);let state=await h.evaluate(sid,probe);
   check(`original message precedes emphasis / ${label}/${id}`,!state.kind&&state.sourceOpacity===1,state);
   await seek(sid,scene.start+offset);state=await h.evaluate(sid,probe);
   check(`expanded message fits above controls / ${label}/${id}`,state.kind===kind&&state.progress==='1.0000'&&inside(state.focus,state.stage)&&state.focus.bottom<state.controls.top&&!state.overflow,state);
   check(`same handset and external player / ${label}/${id}`,equal(state.stage,baseline.stage)&&Math.abs(state.phone.width-baseline.phone.width)<.1&&Math.abs(state.phone.height-baseline.phone.height)<.1);
   check(`source gives way to the same content / ${label}/${id}`,state.sourceOpacity===0&&(kind==='notification'?state.sourceNative===state.focusNative:state.focusText.includes('Empresa Modelo · Entrada principal · 02:14'))&&!state.caption,state);
   if(kind==='notification')check(`notification body remains readable / ${label}`,await h.evaluate(sid,"(()=>{const e=document.querySelector('[data-focused-notification] [class*=nativeBody]'),m=new DOMMatrix(getComputedStyle(e.closest('[class*=native]')).transform);return parseFloat(getComputedStyle(e).fontSize)*m.a>=15.5})()"));
   await sleep(180);const frozen=await h.evaluate(sid,probe);check(`pause freezes shared element / ${label}/${id}`,equal(frozen.focus,state.focus)&&frozen.progress===state.progress&&frozen.time===state.time);
   await h.screenshot(sid,`${label}-${id}-expanded.png`);
   await seek(sid,scene.start+6);const restored=await h.evaluate(sid,probe);check(`source and captions restore after emphasis / ${label}/${id}`,!restored.kind&&restored.sourceOpacity===1&&!!restored.caption);
   await seek(sid,scene.start+offset);check(`reverse seek reconstructs emphasis / ${label}/${id}`,equal((await h.evaluate(sid,probe)).focus,state.focus));
  }
  for(const id of ['playback','escape','escape-clear']){
   await seek(sid,phoneScene(id).start+.8);const state=await h.evaluate(sid,probe);
   check(`escape uses approved two-column framing / ${label}/${id}`,inside(state.physical,state.stage)&&state.physical.bottom<state.controls.top&&Math.abs(state.physical.width/state.physical.height-16/9)<.01&&equal(state.stage,baseline.stage)&&Math.abs(state.phone.height-baseline.phone.height)<.1&&state.videoCount===2&&state.copy.top>state.physical.bottom,state);
   if(id!=='escape-clear'){const mirror=await h.evaluate(sid,mirrorProbe);check(`same decoded pixels on phone and enlarged video / ${label}/${id}`,mirror.mismatch===0&&mirror.paused&&mirror.kind==='video'&&mirror.fit==='contain'&&mirror.metadata==='Entrada principal · 02:14',mirror);}
   if(id==='escape')await h.screenshot(sid,`${label}-escape.png`);
  }
  for(const [id,text] of [['closing-detection',closingContent.detection],['closing-active',closingContent.active],['closing-escape',closingContent.escape],['signature',closingContent.promise+closingContent.response]]){
   await seek(sid,id==='signature'?duration:phoneScene(id).start+1.1);const state=await h.evaluate(sid,probe);
   check(`isolated institutional message / ${label}/${id}`,state.ending===text&&!state.kind&&!state.caption&&state.phoneOpacity===0&&equal(state.stage,baseline.stage),state);
   check(`ending text and official logo fit / ${label}/${id}`,await h.evaluate(sid,"(()=>{const s=document.querySelector('[data-narrative]'),r=s.getBoundingClientRect(),controls=s.querySelector('[data-narrative-play]').parentElement.getBoundingClientRect();return [...s.querySelectorAll('[data-ending-phrase],[data-ending-signature] p,[data-ending-signature] img')].every(e=>{const b=e.getBoundingClientRect();return b.left>=r.left&&b.right<=r.right&&b.top>=r.top&&b.bottom<controls.top})})()"));
   await h.screenshot(sid,`${label}-${id}.png`);
  }
  await sleep(200);check(`signature persists without automatic replay / ${label}`,(await h.evaluate(sid,probe)).ending===closingContent.promise+closingContent.response&&(await h.evaluate(sid,probe)).time>=duration-.01&&!(await h.evaluate(sid,probe)).playing);
  if([1440,390,320,740].includes(width)){
   await h.evaluate(sid,axe);
   for(const time of [phoneScene('notification').start+3.6,phoneScene('whatsapp').start+3.3,endingStart+1.1,duration]){
    await seek(sid,time);const audit=await h.evaluate(sid,"axe.run(document.querySelector('#simulacao'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}}).then(r=>({violations:r.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>n.failureSummary)}))}))");
    check(`accessibility of emphasized messages and ending / ${label}/${time.toFixed(2)}`,!audit.violations.length,audit);
   }
  }
  await seek(sid,phoneScene('whatsapp').start+.8);check(`rewind restores phone without ending or emphasis / ${label}`,!(await h.evaluate(sid,probe)).ending&&!(await h.evaluate(sid,probe)).kind&&(await h.evaluate(sid,probe)).phoneOpacity===1);
  await h.evaluate(sid,"document.querySelector('[data-sim-replay]').click()");await waitUntil(()=>h.evaluate(sid,"document.querySelector('[data-narrative]').dataset.scene==='approach'&&document.querySelector('[data-narrative]').dataset.loading==='false'"),'restart');
  check(`restart clears all closing and focus layers / ${label}`,await h.evaluate(sid,"!document.querySelector('[data-message-focus],[data-institutional-ending],[data-physical-video],[data-simulated-tap]')"));
  await h.send('Page.close',{},sid);
 }
 // Motion, fullscreen and visibility exercise in-between poses, not just keyframes.
 for(const width of [1440,390]){
  const sid=await h.createPage(`motion-${width}`,{width,height:900,mobile:width<768,readOnly:true});await h.evaluate(sid,scroll);
  await waitUntil(()=>h.evaluate(sid,"document.querySelector('[data-narrative]').dataset.playing==='true'"),'autoplay');await h.evaluate(sid,"document.querySelector('[data-narrative-play]').click()");
  const n=phoneScene('notification');await seek(sid,n.start+2.7);const partial=await h.evaluate(sid,probe);
  check(`notification interpolates from source / ${width}`,+partial.progress>0&&+partial.progress<1,partial);
  await h.evaluate(sid,"document.querySelector('[data-narrative-play]').click()");await sleep(160);await h.evaluate(sid,"document.querySelector('[data-narrative-play]').click()");
  check(`resume advances shared element on narrative clock / ${width}`,+(await h.evaluate(sid,probe)).progress>+partial.progress);
  await seek(sid,n.start+2.7);check(`seek reconstructs intermediate container / ${width}`,equal((await h.evaluate(sid,probe)).focus,partial.focus));
  await click(sid,'[data-phone-expand]');await waitUntil(()=>h.evaluate(sid,"!!document.fullscreenElement&&!document.querySelector('[data-message-focus]')"),'fullscreen and restored source');
  check(`manual inspection restores original native card / ${width}`,!(await h.evaluate(sid,probe)).kind&&(await h.evaluate(sid,probe)).sourceOpacity===1&&!(await h.evaluate(sid,probe)).playing,await h.evaluate(sid,probe));
  await h.evaluate(sid,'document.exitFullscreen()');await waitUntil(()=>h.evaluate(sid,'!document.fullscreenElement'),'exit fullscreen');await sleep(80);
  check(`exiting fullscreen restores exact shared-element pose / ${width}`,equal((await h.evaluate(sid,probe)).focus,partial.focus));
  await seek(sid,n.start+3.6);await h.evaluate(sid,"document.querySelector('[data-narrative-play]').click();scrollTo({top:0,behavior:'instant'})");await waitUntil(()=>h.evaluate(sid,"document.querySelector('[data-narrative]').dataset.playing==='false'"),'offscreen pause');
  const frozen=await h.evaluate(sid,probe);await sleep(250);check(`offscreen emphasis freezes / ${width}`,(await h.evaluate(sid,probe)).time===frozen.time);
  await h.evaluate(sid,scroll);await waitUntil(()=>h.evaluate(sid,"document.querySelector('[data-narrative]').dataset.playing==='true'"),'return to view');await h.evaluate(sid,"document.querySelector('[data-narrative-play]').click()");
  await seek(sid,phoneScene('escape').start+.5);await h.evaluate(sid,"document.querySelector('[data-narrative-play]').click()");await sleep(220);await h.evaluate(sid,"document.querySelector('[data-narrative-play]').click()");
  const mirror=await h.evaluate(sid,mirrorProbe);check(`normal playback mirrors the source without another clock / ${width}`,mirror.mismatch===0&&mirror.frame>.5&&mirror.active===0,mirror);
  await seek(sid,duration-.15);await h.evaluate(sid,"document.querySelector('[data-narrative-play]').click()");await waitUntil(()=>h.evaluate(sid,"document.querySelector('[data-narrative]').dataset.playing==='false'"),'natural end');await sleep(180);
  check(`natural end retains complete signature / ${width}`,(await h.evaluate(sid,probe)).ending===closingContent.promise+closingContent.response&&(await h.evaluate(sid,probe)).time>=duration-.01);
  await h.evaluate(sid,"document.querySelector('[data-narrative-play]').click()");await waitUntil(()=>h.evaluate(sid,"document.querySelector('[data-narrative]').dataset.scene==='approach'"),'manual replay');
  check(`manual replay clears ending / ${width}`,!(await h.evaluate(sid,probe)).ending);
  await h.send('Page.close',{},sid);
 }
 check('no browser, hydration or local asset errors',!h.logs.errors.length&&!h.logs.httpErrors.length&&!h.logs.console.some(c=>c.type==='error'),{errors:h.logs.errors,http:h.logs.httpErrors,console:h.logs.console});
}catch(error){failure=error.stack;console.error(failure);}
finally{await writeFile(`${output}/report.json`,JSON.stringify({duration,endingStart,results,failure,logs:h.logs},null,2));await h.stop();}
if(failure)process.exitCode=1;

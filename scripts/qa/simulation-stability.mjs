import { writeFile } from 'node:fs/promises';
import { openHarness, sleep, waitUntil } from './browser.mjs';
import { outputDir } from './config.mjs';
import { captionAt, captions, duration, phoneScene, sceneAt, timeline } from '../../lib/na-pratica/timeline.ts';
import { messageFocusAt } from '../../lib/na-pratica/focus.ts';

const output=outputDir('simulation-stability'),h=await openHarness(output),results=[];
const baseline=process.env.QA_STABILITY_BASELINE==='1';
let failure;
function check(name,pass,details){results.push({name,pass:!!pass,details});console.log(JSON.stringify(results.at(-1)));if(!pass&&!baseline)throw Error(name);}
async function seek(sid,time){
 await h.evaluate(sid,`(()=>{const e=document.querySelector('[data-narrative-progress]');e.step='any';Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${time});e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
 const pending=await h.evaluate(sid,"({loading:document.querySelector('[data-narrative]').dataset.loading==='true',value:+document.querySelector('[data-narrative-progress]').value})");
 if(pending.loading&&Math.abs(pending.value-time)>.001)throw Error(`Seek thumb returned to the old time: ${pending.value}, requested ${time}`);
 await waitUntil(()=>h.evaluate(sid,"document.querySelector('[data-narrative]').dataset.loading==='false'"),'presented seek',15000);
}
const install=`(()=>{
 const stage=document.querySelector('[data-narrative]'),ids=new WeakMap();let nextId=0,active=true;
 const id=e=>{if(!e)return null;if(!ids.has(e))ids.set(e,++nextId);return ids.get(e)};
 const pixels=document.createElement('canvas');pixels.width=32;pixels.height=18;const ctx=pixels.getContext('2d',{willReadFrequently:true});
 const energy=e=>{if(!e)return null;try{ctx.clearRect(0,0,32,18);ctx.drawImage(e,0,0,32,18);const d=ctx.getImageData(0,0,32,18).data;let lit=0,sum=0;for(let i=0;i<d.length;i+=4){const v=d[i]+d[i+1]+d[i+2];if(v>12)lit++;sum+=v}return{lit,sum}}catch{return null}};
 const opacity=e=>{if(!e)return 0;let value=1;for(let n=e;n&&n!==stage;n=n.parentElement){const c=getComputedStyle(n);if(n.hidden||c.display==='none'||c.visibility==='hidden')return 0;value*=+c.opacity;}return value};
 const sample=()=>{
  const c=stage.querySelector('[data-caption]'),physical=stage.querySelector('[data-physical-state]'),mirror=stage.querySelector('[data-physical-video]'),phone=stage.querySelector('[data-event-player] video'),camera=stage.querySelector('[data-sim-cam] video');
  const media=[...stage.querySelectorAll('img,video,canvas')].filter(e=>opacity(e)>.05).map(e=>{const buffer=e.nextElementSibling,covered=buffer?.hasAttribute('data-video-freeze')&&opacity(buffer)>.05&&energy(buffer)?.lit>0;return{id:id(e),tag:e.tagName,src:e.getAttribute('src'),ready:e.tagName==='VIDEO'?e.readyState>=2||!!e.poster||covered:e.tagName==='IMG'?e.complete&&e.naturalWidth>0:true,covered}});
  return {wall:performance.now(),time:+stage.dataset.time,scene:stage.dataset.scene,loading:stage.dataset.loading==='true',playing:stage.dataset.playing==='true',presented:+stage.dataset.mediaTime,
   caption:c?{node:id(c),id:c.dataset.caption,entry:+c.dataset.captionEntry,text:c.dataset.visibleText,opacity:opacity(c)}:null,focus:stage.querySelector('[data-message-focus]')?.dataset.messageFocus,
   camera:{id:id(camera),time:camera.currentTime,ready:camera.readyState,seeking:camera.seeking,src:camera.getAttribute('src')},phone:{id:id(phone),time:phone.currentTime,ready:phone.readyState,seeking:phone.seeking,src:phone.getAttribute('src')},
   physical:physical?{node:id(physical),kind:physical.dataset.physicalKind,mirror:id(mirror),opacity:opacity(physical),pixels:energy(mirror||physical.querySelector('img'))}:null,media};
 };
 const audit=window.__stability={frames:[],commits:[],events:[],sample};
 const cleanup=[];
 for(const video of stage.querySelectorAll('video'))for(const event of ['loadstart','loadeddata','seeking','seeked','waiting','playing','pause','emptied']){const handler=()=>audit.events.push({event,node:id(video),wall:performance.now(),time:+stage.dataset.time,scene:stage.dataset.scene,mediaTime:video.currentTime,ready:video.readyState});video.addEventListener(event,handler);cleanup.push(()=>video.removeEventListener(event,handler));}
 const observer=new MutationObserver(()=>{if(active)audit.commits.push(sample())});observer.observe(stage,{childList:true,subtree:true,attributes:true});
 const frame=()=>{if(!active)return;audit.frames.push(sample());requestAnimationFrame(frame)};requestAnimationFrame(frame);
 audit.stop=()=>{active=false;observer.disconnect();cleanup.forEach(fn=>fn());return{frames:audit.frames,commits:audit.commits,events:audit.events}};
})()`;
function analyze(samples){
 const missing=[],incorrectOpacity=[],black=[],unready=[],rewinds=[],remounts=[],nodesByCue=new Map();
 for(let i=0;i<samples.length;i++){
  const s=samples[i],previous=samples[i-1],scene=sceneAt(s.time),cue=captionAt(s.time,false,s.presented),focus=messageFocusAt(s.time,false,scene);
  if(cue?.phase&&cue.opacity>.1&&!focus){
   if(!s.caption||s.caption.id!==cue.id||s.caption.entry!==cue.phase.index)missing.push({index:i,time:s.time,scene:s.scene,loading:s.loading,expected:cue.id,actual:s.caption});
   else if(Math.abs(s.caption.opacity-cue.opacity)>.035)incorrectOpacity.push({index:i,time:s.time,expected:cue.opacity,actual:s.caption.opacity});
  }
  if(s.physical?.opacity>.1&&s.physical.kind==='video'&&s.physical.pixels?.lit===0)black.push({index:i,time:s.time,scene:s.scene,loading:s.loading,phone:s.phone});
  if(s.media.some(m=>!m.ready))unready.push({index:i,time:s.time,scene:s.scene,media:s.media.filter(m=>!m.ready)});
  if(previous&&s.time<previous.time-.002)rewinds.push({index:i,from:previous.time,to:s.time,fromScene:previous.scene,scene:s.scene});
  if(s.caption){const key=s.caption.id+':'+s.caption.entry,previousNode=nodesByCue.get(key);if(previousNode&&previousNode!==s.caption.node)remounts.push({index:i,time:s.time,id:s.caption.id});nodesByCue.set(key,s.caption.node);}
 }
 return{missing,incorrectOpacity,black,unready,rewinds,remounts};
}
try{
 for(const [label,width,height,fallback] of [['desktop',1440,900,false],['mobile',390,844,true]].filter(([label])=>!process.env.QA_STABILITY_VIEW||process.env.QA_STABILITY_VIEW===label)){
  const sid=await h.createPage(label,{width,height,mobile:width<768,readOnly:true,extraInit:fallback?'HTMLVideoElement.prototype.requestVideoFrameCallback=undefined;':''});
  await h.evaluate(sid,"document.querySelector('[data-narrative]').scrollIntoView({block:'center',behavior:'instant'})");
  await waitUntil(()=>h.evaluate(sid,"document.querySelector('[data-narrative]').dataset.playing==='true'"),'autoplay');
  await h.evaluate(sid,"document.querySelector('[data-narrative-play]').click()");await seek(sid,0);
  if(process.env.QA_STABILITY_CONTROLS_ONLY!=='1'){
  await h.evaluate(sid,install);
  const stopRecording=await h.record(sid,`${label}-continuous`,{minInterval:0,maxWidth:960,maxHeight:1100});
  await h.evaluate(sid,"document.querySelector('[data-narrative-play]').click()");
  await waitUntil(()=>h.evaluate(sid,`+document.querySelector('[data-narrative]').dataset.time>=${duration}-.001&&document.querySelector('[data-narrative]').dataset.playing==='false'`),'complete continuous playback',90000);
  const captured=await h.evaluate(sid,'window.__stability.stop()'),recording=await stopRecording();
  await writeFile(`${output}/${label}-trace.json`,JSON.stringify(captured));
  const audit=analyze(captured.frames),commits=analyze(captured.commits);
  await writeFile(`${output}/${label}-analysis.json`,JSON.stringify({audit,commits,recording},null,2));
  check(`all scenes appear continuously / ${label}`,timeline.every(scene=>captured.frames.some(f=>f.scene===scene.id)),{frames:captured.frames.length,recordedFrames:recording.frames});
  for(const key of ['missing','incorrectOpacity','black','unready','rewinds','remounts'])check(`no ${key} during continuous playback / ${label}`,!audit[key].length,{count:audit[key].length,examples:audit[key].slice(0,8)});
  check(`video elements keep their identity / ${label}`,new Set(captured.frames.map(f=>f.camera.id)).size===1&&new Set(captured.frames.map(f=>f.phone.id)).size===1);
  }
  if(!baseline){
   // Seeking from the ended state retains the existing play intent. Establish
   // an explicit pause before checking the manual, paused-seek scenarios.
   await seek(sid,0);
   if(await h.evaluate(sid,"document.querySelector('[data-narrative]').dataset.playing==='true'"))await h.evaluate(sid,"document.querySelector('[data-narrative-play]').click()");
   // Delay confirmation of paused seeks, without changing the media or app.
   // The target is decoded while its previous presentation must stay latched.
   if(!fallback)await h.evaluate(sid,`(()=>{const proto=HTMLVideoElement.prototype,request=proto.requestVideoFrameCallback,cancel=proto.cancelVideoFrameCallback,timers=new Map();proto.requestVideoFrameCallback=function(fn){const delayed=this.paused;let id;id=request.call(this,(...args)=>{if(delayed)timers.set(id,setTimeout(()=>{timers.delete(id);fn(...args)},160));else fn(...args)});return id};proto.cancelVideoFrameCallback=function(id){clearTimeout(timers.get(id));timers.delete(id);return cancel.call(this,id)};window.__restoreVideoFrames=()=>{proto.requestVideoFrameCallback=request;proto.cancelVideoFrameCallback=cancel;for(const timer of timers.values())clearTimeout(timer)}})()`);
   await h.evaluate(sid,install);
   const stopControls=await h.record(sid,`${label}-controls`,{minInterval:0,maxWidth:960,maxHeight:1100});
   for(const time of [captions.find(c=>c.id==='detection').start+.7,captions.find(c=>c.id==='siren').start+.7,phoneScene('playback').start+.5,phoneScene('escape').start+.5,phoneScene('escape-clear').start+.2]){
    await seek(sid,time);const paused=await h.evaluate(sid,'window.__stability.sample()');await sleep(130);
    check(`paused visual pose stays fixed / ${label}/${time.toFixed(2)}`,await h.evaluate(sid,`(()=>{const a=window.__stability.sample();return a.time===${paused.time}&&!a.playing&&JSON.stringify(a.caption)===${JSON.stringify(JSON.stringify(paused.caption))}&&JSON.stringify(a.physical?.pixels)===${JSON.stringify(JSON.stringify(paused.physical?.pixels))}})()`),{before:paused,after:await h.evaluate(sid,'window.__stability.sample()')});
    await h.evaluate(sid,"document.querySelector('[data-narrative-play]').click()");await sleep(180);await h.evaluate(sid,"document.querySelector('[data-narrative-play]').click()");
   }
   const target=captions.find(c=>c.id==='detection').start+.8;
   await h.evaluate(sid,`(()=>{const e=document.querySelector('[data-narrative-progress]');for(const time of [${phoneScene('escape').start+.8},${captions.find(c=>c.id==='siren').start+.8},${phoneScene('playback').start+.8},${target}]){Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,time);e.dispatchEvent(new Event('input',{bubbles:true}))}})()`);
   await waitUntil(()=>h.evaluate(sid,"document.querySelector('[data-narrative]').dataset.loading==='false'"),'rapid seek cancellation');
   check(`only the latest rapid seek is published / ${label}`,await h.evaluate(sid,`Math.abs(+document.querySelector('[data-narrative]').dataset.time-${target})<.001&&document.querySelector('[data-caption]').dataset.caption==='detection'`));
   await seek(sid,phoneScene('escape').start+.4);
   const point=await h.evaluate(sid,"(()=>{const r=document.querySelector('[data-phone-expand]').getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()");
   await h.send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...point},sid);await h.send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...point},sid);
   await waitUntil(()=>h.evaluate(sid,"!!document.fullscreenElement"),'phone fullscreen');
   await h.evaluate(sid,"(()=>{const e=document.querySelector('[data-event-player] input[type=range]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,1.8);e.dispatchEvent(new Event('input',{bubbles:true}))})()");
   await waitUntil(()=>h.evaluate(sid,"document.querySelector('[data-narrative]').dataset.loading==='false'"),'fullscreen seek');
   await h.evaluate(sid,"document.querySelector('[data-narrative-play]').click()");await sleep(250);await h.evaluate(sid,"document.querySelector('[data-narrative-play]').click()");
   check(`fullscreen uses a complete decoded frame / ${label}`,await h.evaluate(sid,"(()=>{const a=window.__stability.sample();return !!document.fullscreenElement&&a.phone.ready>=2&&a.physical.pixels.lit>0})()"));
   await h.evaluate(sid,'document.exitFullscreen()');await waitUntil(()=>h.evaluate(sid,'!document.fullscreenElement'),'exit fullscreen');
   await h.evaluate(sid,"document.querySelector('[data-sim-replay]').click()");await waitUntil(()=>h.evaluate(sid,"document.querySelector('[data-narrative]').dataset.scene==='approach'&&document.querySelector('[data-narrative]').dataset.loading==='false'"),'restart');
   await sleep(200);await h.evaluate(sid,"document.querySelector('[data-narrative-play]').click()");
   check(`restart restores the first scene / ${label}`,await h.evaluate(sid,"document.querySelector('[data-narrative]').dataset.scene==='approach'&&+document.querySelector('[data-narrative]').dataset.time<1"));
   const controls=await h.evaluate(sid,'window.__stability.stop()'),controlRecording=await stopControls(),controlAudit=analyze(controls.frames);
   await writeFile(`${output}/${label}-controls-trace.json`,JSON.stringify(controls));
   await writeFile(`${output}/${label}-controls-analysis.json`,JSON.stringify({audit:controlAudit,recording:controlRecording},null,2));
   // Clock reversals and new cue nodes are intentional during manual seeking.
   for(const key of ['missing','incorrectOpacity','black','unready'])check(`no ${key} during controls / ${label}`,!controlAudit[key].length,{count:controlAudit[key].length,examples:controlAudit[key].slice(0,8)});
   await h.evaluate(sid,'window.__restoreVideoFrames?.()');
  }
  await h.send('Page.close',{},sid);
 }
 check('no browser or media errors',!h.logs.errors.length&&!h.logs.httpErrors.length,{errors:h.logs.errors,http:h.logs.httpErrors});
}catch(error){failure=error.stack;console.error(failure);}
finally{await writeFile(`${output}/report.json`,JSON.stringify({duration,results,failure,logs:h.logs},null,2));await h.stop();}
if(failure)process.exitCode=1;

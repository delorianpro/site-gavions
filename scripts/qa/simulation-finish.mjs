import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { openHarness, sleep, waitUntil } from './browser.mjs';
import { outputDir } from './config.mjs';
import { focusTiming, messageFocusAt } from '../../lib/na-pratica/focus.ts';
import { gestureDuration } from '../../lib/na-pratica/gestures.ts';
import { duration, endingStart, closingContent, endingAt, signatureTiming, summaryTiming, summaryDuration, phoneScene, timeline, captions, captionDurationFor } from '../../lib/na-pratica/timeline.ts';

const output=outputDir('simulation-finish'),h=await openHarness(output),results=[];
const require=createRequire(import.meta.url),axe=await readFile(require.resolve('axe-core/axe.min.js'),'utf8');
let failure;
function check(name,pass,details){results.push({name,pass:!!pass,details});console.log(JSON.stringify(results.at(-1)));if(!pass)throw Error(name);}
async function seek(sid,time){
 await h.evaluate(sid,`(()=>{const e=document.querySelector('[data-narrative-progress]');e.step='any';Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${time});e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
 await waitUntil(()=>h.evaluate(sid,"document.querySelector('[data-narrative]').dataset.loading==='false'"),'seek');
}
const scroll="(()=>{const s=document.querySelector('[data-narrative]');scrollTo({top:s.getBoundingClientRect().top+scrollY-(matchMedia('(max-width: 767px) and (orientation: portrait)').matches?12:document.querySelector('[data-header]').getBoundingClientRect().height+12),behavior:'instant'})})()";
const probe=`(()=>{
 const s=document.querySelector('[data-narrative]'),rect=e=>e?.getBoundingClientRect().toJSON(),focus=s.querySelector('[data-message-focus]'),source=s.querySelector(focus?.dataset.messageFocus==='whatsapp'||s.dataset.scene==='whatsapp'?'[data-whatsapp-message]':'[data-native-notification]');
 return {mobile:s.dataset.mobileComposition==='portrait',time:+s.dataset.time,playing:s.dataset.playing==='true',stage:rect(s),phone:rect(s.querySelector('[data-narrative-phone] [data-phone]')),controls:rect(s.querySelector('[data-narrative-play]').parentElement),focus:rect(focus),kind:focus?.dataset.messageFocus,progress:focus?.dataset.focusProgress,sourceOpacity:source?+getComputedStyle(source).opacity:null,sourceText:source?.textContent,focusText:focus?.textContent,focusNative:s.querySelector('[data-focused-notification]')?.innerHTML.replace(/ style="[^"]*"/gu,''),sourceNative:s.querySelector('[data-native-notification]')?.innerHTML.replace(/ style="[^"]*"/gu,''),caption:s.querySelector('[data-caption]')?.textContent,ending:s.querySelector('[data-ending-summary]')?[...s.querySelectorAll('[data-ending-phrase]')].filter(e=>+getComputedStyle(e).opacity>.001).map(e=>e.textContent).join(' '):s.querySelector('[data-institutional-ending]')?.textContent,phoneOpacity:+getComputedStyle(s.querySelector('[data-narrative-phone]')).opacity,overflow:document.documentElement.scrollWidth>innerWidth,videoCount:s.querySelectorAll('video').length,physical:rect(s.querySelector('[data-physical-state]')),copy:rect(s.querySelector('[class*="captionArea"]'))};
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
 check('complete narrative reading holds and institutional ending',duration>0&&duration<=75&&timeline.length===26&&closingContent.response==='Reage!'&&captions.every(c=>c.end-c.start>=captionDurationFor(c.id)-1e-5),{duration,endingStart});
 check('summary provides staggered entrances and a complete shared reading hold',summaryTiming.interval>=.5&&summaryTiming.interval<=.8&&summaryTiming.hold>=.8&&summaryTiming.hold<=1.2&&Math.abs(phoneScene('signature').start-endingStart-summaryDuration)<1e-8);
 check('signature ends exactly when Reage entrance completes',Math.abs(duration-phoneScene('signature').start-signatureTiming.response-signatureTiming.fade)<1e-8&&endingAt(duration,false).response===1&&endingAt(duration-.001,false).response<1);
 for(const kind of ['notification','whatsapp']){
  const scene=phoneScene(kind),timing=focusTiming[kind];
  check(`focus stays inside its own scene / ${kind}`,timing.end<scene.end-scene.start&&(kind!=='whatsapp'||scene.end-scene.start-timing.end>=gestureDuration));
  for(const age of [timing.start+.01,timing.start+.25,timing.holdEnd+.2]){
   const pose=messageFocusAt(scene.start+age,false,scene),reduced=messageFocusAt(scene.start+age,true,scene);
   check(`one visible source and reduced-motion endpoint / ${kind}/${age}`,pose.source===0&&pose.content===1&&reduced.progress===1&&reduced.source===0);
  }
 }
 for(const [width,height] of process.env.QA_RUNTIME_ONLY?[]:process.env.QA_QUICK?[[1440,900],[1366,540],[390,844],[320,568],[740,390]]:[[1440,900],[1366,768],[1366,540],[1280,600],[1080,800],[768,1024],[390,844],[320,568],[844,390],[740,390]]){
  const label=`${width}x${height}`,sid=await h.createPage(label,{width,height,mobile:width<768||height<500,reduced:true,readOnly:true});
  await h.evaluate(sid,scroll);await sleep(150);
  await seek(sid,phoneScene('notification').start+.8);const baseline=await h.evaluate(sid,probe);
  for(const [id,kind,offset] of [['notification','notification',3.6],['whatsapp','whatsapp',4.5]]){
   const scene=phoneScene(id);
   await seek(sid,scene.start+.8);let state=await h.evaluate(sid,probe);
   check(`original message precedes emphasis / ${label}/${id}`,!state.kind&&state.sourceOpacity===1,state);
   await seek(sid,scene.start+offset);state=await h.evaluate(sid,probe);
   check(`expanded message fits above controls / ${label}/${id}`,state.kind===kind&&state.progress==='1.0000'&&inside(state.focus,state.stage)&&state.focus.bottom<state.controls.top&&!state.overflow,state);
   check(`same handset and external player / ${label}/${id}`,equal(state.stage,baseline.stage)&&Math.abs(state.phone.width-baseline.phone.width)<.1&&Math.abs(state.phone.height-baseline.phone.height)<.1);
   check(`source gives way to the same content / ${label}/${id}`,state.sourceOpacity===0&&(kind==='notification'?state.sourceNative===state.focusNative:state.focusText===state.sourceText&&['ALERTA DE DETECÇÃO','Galpão Central','Entrada principal','02:14','Acessar ocorrência'].every(t=>state.focusText.includes(t)))&&!state.caption,state);
   if(kind==='notification')check(`notification body remains readable / ${label}`,await h.evaluate(sid,"(()=>{const e=document.querySelector('[data-focused-notification] [class*=nativeBody]'),m=new DOMMatrix(getComputedStyle(e.closest('[class*=native]')).transform);return parseFloat(getComputedStyle(e).fontSize)*m.a>=15.5})()"));
   await h.screenshot(sid,`${label}-${id}-expanded.png`);
   if(kind==='whatsapp')check(`whole WhatsApp message is readable without a duplicate / ${label}`,await h.evaluate(sid,"(()=>{const f=document.querySelector('[data-message-focus=whatsapp]'),m=f.querySelector('[data-focused-whatsapp]'),text=m.querySelector('[class*=messageText]'),scale=new DOMMatrix(getComputedStyle(m.parentElement).transform).a,r=f.getBoundingClientRect(),photo=m.querySelector('img');return parseFloat(getComputedStyle(text).fontSize)*scale>=13&&getComputedStyle(photo).objectFit==='contain'&&(m.parentElement.dataset.focusLayout==='short'?photo.getBoundingClientRect().width<r.width*.5:photo.getBoundingClientRect().height<r.height*.65)&&[...m.querySelectorAll('p,time,img')].every(e=>{const b=e.getBoundingClientRect();return b.left>=r.left-.5&&b.right<=r.right+.5&&b.top>=r.top-.5&&b.bottom<=r.bottom+.5})&&+getComputedStyle(document.querySelector('[data-whatsapp-message]')).opacity===0&&+getComputedStyle(document.querySelector('[data-whatsapp-photo]')).opacity===0&&!document.querySelector('[role=dialog]')})()"));
   await sleep(180);const frozen=await h.evaluate(sid,probe);check(`pause freezes shared element / ${label}/${id}`,equal(frozen.focus,state.focus)&&frozen.progress===state.progress&&frozen.time===state.time);
   await seek(sid,scene.start+focusTiming[kind].end+.1);const restored=await h.evaluate(sid,probe);check(`message returns without a repeated narrative caption / ${label}/${id}`,!restored.kind&&restored.sourceOpacity===1&&!restored.caption);
   await seek(sid,scene.start+offset);check(`reverse seek reconstructs emphasis / ${label}/${id}`,equal((await h.evaluate(sid,probe)).focus,state.focus));
  }
  for(const id of ['playback','escape','escape-clear']){
   await seek(sid,phoneScene(id).start+.8);const state=await h.evaluate(sid,probe);
   check(`escape uses the viewport composition / ${label}/${id}`,inside(state.physical,state.stage)&&state.physical.bottom<state.controls.top&&Math.abs(state.physical.width/state.physical.height-16/9)<.01&&equal(state.stage,baseline.stage)&&(state.mobile?state.phone.height<baseline.phone.height&&state.copy.top<state.physical.top:Math.abs(state.phone.height-baseline.phone.height)<.1&&state.copy.top>state.physical.bottom)&&state.videoCount===2,state);
   if(id!=='escape-clear'){const mirror=await h.evaluate(sid,mirrorProbe);check(`same decoded pixels on phone and enlarged video / ${label}/${id}`,mirror.mismatch===0&&mirror.paused&&mirror.kind==='video'&&mirror.fit==='contain'&&mirror.metadata==='Entrada principal · 02:14',mirror);}
   if(id==='escape')await h.screenshot(sid,`${label}-escape.png`);
  }
  let reservedRows;
  for(const [index,id] of ['closing-detection','closing-active','closing-escape','signature'].entries()){
   const text=index===3?closingContent.promise+closingContent.response:[closingContent.detection,closingContent.active,closingContent.escape].slice(0,index+1).join(' ');
   await seek(sid,id==='signature'?duration:endingStart+summaryTiming.start+index*summaryTiming.interval+summaryTiming.enter+.1);const state=await h.evaluate(sid,probe);
   check(`cumulative summary and preserved signature / ${label}/${id}`,state.ending===text&&!state.kind&&!state.caption&&state.phoneOpacity===0&&equal(state.stage,baseline.stage),state);
   if(index<3){
    const rows=await h.evaluate(sid,"(()=>{const summary=document.querySelector('[data-ending-summary]');return {layout:[summary.offsetLeft,summary.offsetTop,summary.offsetWidth,summary.offsetHeight,...[...summary.children].flatMap(p=>[p.offsetTop,p.offsetHeight])],color:getComputedStyle(summary.lastElementChild).color}})()");
    if(!reservedRows)reservedRows=rows.layout;
    check(`all three rows reserve stable centered space / ${label}/${id}`,JSON.stringify(rows.layout)===JSON.stringify(reservedRows)&&rows.color==='rgb(134, 235, 154)',rows);
   }
   check(`ending text and official logo fit / ${label}/${id}`,await h.evaluate(sid,"(()=>{const s=document.querySelector('[data-narrative]'),r=s.getBoundingClientRect(),controls=s.querySelector('[data-narrative-play]').parentElement.getBoundingClientRect();return [...s.querySelectorAll('[data-ending-phrase],[data-ending-signature] p,[data-ending-signature] img')].every(e=>{const b=e.getBoundingClientRect();return b.left>=r.left&&b.right<=r.right&&b.top>=r.top&&b.bottom<controls.top})})()"));
   await h.screenshot(sid,`${label}-${id}.png`);
  }
  await sleep(200);check(`signature persists without automatic replay / ${label}`,(await h.evaluate(sid,probe)).ending===closingContent.promise+closingContent.response&&(await h.evaluate(sid,probe)).time>=duration-.051&&!(await h.evaluate(sid,probe)).playing);
  if(!process.env.QA_QUICK&&[1440,390,320,740].includes(width)){
   await h.evaluate(sid,axe);
   for(const time of [phoneScene('notification').start+3.6,phoneScene('whatsapp').start+4.5,endingStart+1.1,duration]){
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
  const wa=phoneScene('whatsapp'),waTiming=focusTiming.whatsapp;
  await seek(sid,wa.start+waTiming.start+.25);const waPartial=await h.evaluate(sid,probe);
  check(`WhatsApp expands from its own source / ${width}`,waPartial.kind==='whatsapp'&&+waPartial.progress>0&&+waPartial.progress<1&&waPartial.sourceOpacity===0,waPartial);
  await h.screenshot(sid,`${width}-whatsapp-enter.png`);
  await seek(sid,wa.start+waTiming.holdEnd+.25);const waReturn=await h.evaluate(sid,probe);
  check(`WhatsApp returns smoothly before the app gesture / ${width}`,waReturn.kind==='whatsapp'&&+waReturn.progress>0&&+waReturn.progress<1&&waReturn.sourceOpacity===0&&wa.end-(wa.start+waTiming.end)>=gestureDuration,waReturn);
  await h.screenshot(sid,`${width}-whatsapp-return.png`);
  await seek(sid,wa.start+waTiming.start+.25);check(`reverse seeking restores the same WhatsApp transform / ${width}`,equal((await h.evaluate(sid,probe)).focus,waPartial.focus));
  await seek(sid,wa.start+waTiming.holdEnd-.15);
  const waFlow=await h.evaluate(sid,`(async()=>{const samples=[],started=performance.now();document.querySelector('[data-narrative-play]').click();while(performance.now()-started<6000){await new Promise(r=>requestAnimationFrame(r));const s=document.querySelector('[data-narrative]'),f=s.querySelector('[data-message-focus=whatsapp]'),tap=s.querySelector('[data-simulated-tap=whatsapp]');samples.push({scene:s.dataset.scene,time:+s.dataset.time,focus:f?+f.dataset.focusProgress:null,source:+getComputedStyle(s.querySelector('[data-whatsapp-message]')).opacity,tap:!!tap,pressed:tap?.dataset.tapPressed==='true'});if(s.dataset.scene==='home-entry')break;}if(document.querySelector('[data-narrative]').dataset.playing==='true')document.querySelector('[data-narrative-play]').click();return samples;})()`);
  check(`WhatsApp retracts before the earlier tap / ${width}`,waFlow.some(s=>s.focus===1)&&waFlow.some(s=>s.focus>0&&s.focus<1)&&waFlow.some(s=>s.pressed)&&waFlow.filter(s=>s.scene==='whatsapp').every(s=>s.focus===null?(s.tap?s.source===1:true):s.source===0&&!s.tap),waFlow.filter((_,i)=>i%10===0));
  check(`earlier WhatsApp interaction flows into the app / ${width}`,waFlow.some(s=>s.scene==='open-home')&&waFlow.at(-1).scene==='home-entry'&&waFlow.at(-1).time>=phoneScene('home-entry').start-.001);
  await seek(sid,phoneScene('escape').start+.5);await h.evaluate(sid,"document.querySelector('[data-narrative-play]').click()");await sleep(220);await h.evaluate(sid,"document.querySelector('[data-narrative-play]').click()");
  const mirror=await h.evaluate(sid,mirrorProbe);check(`normal playback mirrors the source without another clock / ${width}`,mirror.mismatch===0&&mirror.frame>.5&&mirror.active===0,mirror);
  await seek(sid,endingStart+summaryTiming.start+summaryTiming.interval+.15);
  const pausedSummary=await h.evaluate(sid,"document.querySelector('[data-ending-summary]').outerHTML");await sleep(150);
  check(`pause freezes cumulative entrances / ${width}`,await h.evaluate(sid,`document.querySelector('[data-ending-summary]').outerHTML===${JSON.stringify(pausedSummary)}`));
  await seek(sid,endingStart);
  const summaryFlow=await h.evaluate(sid,`(async()=>{const samples=[],started=performance.now();document.querySelector('[data-narrative-play]').click();while(performance.now()-started<5500){await new Promise(r=>requestAnimationFrame(r));const s=document.querySelector('[data-narrative]'),group=s.querySelector('[data-ending-summary]');samples.push({time:+s.dataset.time,scene:s.dataset.scene,opacity:group?+getComputedStyle(group).opacity:null,phrases:[...s.querySelectorAll('[data-ending-phrase]')].map(e=>+getComputedStyle(e).opacity),layout:group?[group.offsetLeft,group.offsetTop,group.offsetWidth,group.offsetHeight,...[...group.children].map(e=>e.offsetTop)]:null});if(s.dataset.scene==='signature')break;}if(document.querySelector('[data-narrative]').dataset.playing==='true')document.querySelector('[data-narrative-play]').click();return samples;})()`);
  check(`natural playback accumulates one, two and three phrases / ${width}`,[1,2,3].every(count=>summaryFlow.some(s=>s.opacity===1&&s.phrases.filter(o=>o>.999).length===count))&&summaryFlow.at(-1).scene==='signature');
  const sharedHold=summaryFlow.filter(s=>s.opacity===1&&s.phrases.length===3&&s.phrases.every(o=>o===1));
  check(`complete summary gets its shared reading hold / ${width}`,sharedHold.length>1&&sharedHold.at(-1).time-sharedHold[0].time>=summaryTiming.hold-.08,{seconds:sharedHold.at(-1)?.time-sharedHold[0]?.time});
  const poses=summaryFlow.filter(s=>s.layout);
  check(`summary keeps its layout through entrances and exit / ${width}`,poses.every(s=>JSON.stringify(s.layout)===JSON.stringify(poses[0].layout))&&poses.some(s=>s.opacity>0&&s.opacity<1),poses.filter((_,i)=>i%15===0));
  await seek(sid,phoneScene('signature').start);
  const entranceStart=await h.evaluate(sid,"({time:document.querySelector('[data-narrative]').dataset.time,opacities:[...document.querySelector('[data-ending-signature]').children].map(e=>+getComputedStyle(e).opacity)})");
  check(`signature starts with the original hidden entrance pose / ${width}`,entranceStart.opacities.every(opacity=>opacity<.001),entranceStart);
  await h.evaluate(sid,"document.querySelector('[data-narrative-play]').click()");
  await waitUntil(()=>h.evaluate(sid,"(()=>{const e=document.querySelector('[data-ending-signature] > p:last-child');return e&&+getComputedStyle(e).opacity>0&&+getComputedStyle(e).opacity<1})()"),'Reage entrance');
  check(`playback continues through Reage entrance / ${width}`,await h.evaluate(sid,"document.querySelector('[data-narrative]').dataset.playing==='true'"));
  await waitUntil(()=>h.evaluate(sid,"document.querySelector('[data-narrative]').dataset.playing==='false'"),'natural end');
  check(`complete final pose and finished controls / ${width}`,await h.evaluate(sid,`(()=>{const s=document.querySelector('[data-narrative]'),p=s.querySelector('[data-narrative-progress]');return Math.abs(+s.dataset.time-${duration})<.001&&+p.max===${duration}&&p.style.getPropertyValue('--progress')==='100%'&&s.querySelector('[data-narrative-play]').getAttribute('aria-label')==='Reproduzir demonstração novamente'&&s.querySelector(':scope > [role=status]').textContent.includes('concluída')&&[...s.querySelectorAll('video')].every(v=>v.paused)&&[...s.querySelector('[data-ending-signature]').children].every(e=>{const c=getComputedStyle(e),m=new DOMMatrix(c.transform);return +c.opacity===1&&m.isIdentity&&c.filter==='blur(0px)'})})()`));
  const finalPose=await h.evaluate(sid,"document.querySelector('[data-institutional-ending]').outerHTML");await sleep(350);
  check(`final composition persists without fade or replay / ${width}`,await h.evaluate(sid,`document.querySelector('[data-institutional-ending]').outerHTML===${JSON.stringify(finalPose)}&&document.querySelector('[data-narrative]').dataset.scene==='signature'&&document.querySelector('[data-narrative]').dataset.playing==='false'`));
  check(`natural end retains complete signature / ${width}`,(await h.evaluate(sid,probe)).ending===closingContent.promise+closingContent.response&&(await h.evaluate(sid,probe)).time>=duration-.01);
  await h.evaluate(sid,"document.querySelector('[data-narrative-play]').click()");await waitUntil(()=>h.evaluate(sid,"document.querySelector('[data-narrative]').dataset.scene==='approach'"),'manual replay');
  check(`manual replay clears ending / ${width}`,!(await h.evaluate(sid,probe)).ending);
  await h.send('Page.close',{},sid);
 }
 check('no browser, hydration or local asset errors',!h.logs.errors.length&&!h.logs.httpErrors.length&&!h.logs.console.some(c=>c.type==='error'),{errors:h.logs.errors,http:h.logs.httpErrors,console:h.logs.console});
}catch(error){failure=error.stack;console.error(failure);}
finally{await writeFile(`${output}/report.json`,JSON.stringify({duration,endingStart,results,failure,logs:h.logs},null,2));await h.stop();}
if(failure)process.exitCode=1;

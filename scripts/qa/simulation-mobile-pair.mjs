import {readFile,writeFile} from 'node:fs/promises';
import {openHarness,sleep,waitUntil} from './browser.mjs';
import {outputDir} from './config.mjs';
import {captions,duration,phoneScene,timeline} from '../../lib/na-pratica/timeline.ts';

const output=outputDir('simulation-mobile-pair'),h=await openHarness(output),results=[],poses=[];
const baseline=process.env.QA_PAIR_BASELINE_DIR?JSON.parse(await readFile(`${process.env.QA_PAIR_BASELINE_DIR}/geometry.json`,'utf8')):null;
let failure;
function check(name,pass,details){results.push({name,pass:!!pass,details});console.log(JSON.stringify(results.at(-1)));if(!pass)throw Error(name);}
async function seek(sid,time){
 await h.evaluate(sid,`(()=>{const e=document.querySelector('[data-narrative-progress]');e.step='any';Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${time});e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
 await waitUntil(()=>h.evaluate(sid,"document.querySelector('[data-narrative]').dataset.loading==='false'"),'decoded frame');
 await h.evaluate(sid,'new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
}
const scroll="(()=>{const s=document.querySelector('[data-narrative]');scrollTo({top:s.getBoundingClientRect().top+scrollY-(matchMedia('(max-width:767px) and (orientation:portrait)').matches?12:document.querySelector('[data-header]').getBoundingClientRect().height+12),behavior:'instant'})})()";
const probe=`(()=>{const s=document.querySelector('[data-narrative]'),rect=e=>e?.getBoundingClientRect().toJSON(),phone=s.querySelector('[data-narrative-phone] [data-phone]'),screen=phone.firstElementChild,copy=s.querySelector('[class*=captionArea]'),physical=s.querySelector('[data-physical-state]');return{time:+s.dataset.time,stage:rect(s),section:rect(document.querySelector('#simulacao')),scroll:scrollY,phone:rect(phone),physical:rect(physical),copy:rect(copy),texts:[...copy.querySelectorAll('p')].map(rect),words:[...copy.querySelectorAll('[class*=typeWord]')].map(rect),focus:rect(s.querySelector('[data-message-focus]')),controls:rect(s.querySelector('[data-narrative-play]').parentElement),internal:[screen.offsetWidth,screen.offsetHeight,...[...screen.querySelectorAll('[data-event-player],[data-occurrence-home],[class*=playerTools]')].flatMap(e=>[e.offsetLeft,e.offsetTop,e.offsetWidth,e.offsetHeight])],font:getComputedStyle(copy.querySelector('p')||copy).fontSize,mode:s.dataset.mobileComposition,playing:s.dataset.playing,progress:+s.style.getPropertyValue('--mobile-pair'),fit:physical?getComputedStyle(physical.querySelector('canvas,img')).objectFit:null,overflow:document.documentElement.scrollWidth>innerWidth}})()`;
const equal=(a,b)=>!a||!b?a==b:['x','y','width','height'].every(k=>Math.abs(a[k]-b[k])<(k==='y'?.5:.15));
const inside=(a,b)=>a&&b&&a.left>=b.left-.5&&a.right<=b.right+.5&&a.top>=b.top-.5&&a.bottom<=b.bottom+.5;
const overlap=(a,b)=>a&&b&&a.left<b.right-.5&&a.right>b.left+.5&&a.top<b.bottom-.5&&a.bottom>b.top+.5;
const times=[['detection',captions.find(c=>c.id==='detection').start+.8],...['notification','whatsapp','home-entry','playback','escape','escape-clear','home-alert','protected'].map(id=>[id,phoneScene(id).start+.8]),['focus',phoneScene('whatsapp').start+4.5],['signature',duration]];
const capture=`(()=>{const s=document.querySelector('[data-narrative]'),ids=new WeakMap();let next=0;const id=e=>{if(!e)return null;if(!ids.has(e))ids.set(e,++next);return ids.get(e)};const c=document.createElement('canvas');c.width=32;c.height=18;const ctx=c.getContext('2d',{willReadFrequently:true});window.__pairFrames=[];window.__pairRun=true;function sample(){if(!window.__pairRun)return;const r=e=>e?.getBoundingClientRect().toJSON(),media=s.querySelector('[data-physical-video]'),phone=s.querySelector('[data-narrative-phone]');let lit=null;if(media){ctx.drawImage(media,0,0,32,18);const data=ctx.getImageData(0,0,32,18).data;lit=0;for(let i=0;i<data.length;i+=4)if(data[i]+data[i+1]+data[i+2]>12)lit++;}window.__pairFrames.push({time:+s.dataset.time,scene:s.dataset.scene,stage:r(s),scroll:scrollY,phone:r(phone.querySelector('[data-phone]')),phoneOpacity:+getComputedStyle(phone).opacity,physical:r(s.querySelector('[data-physical-state]')),progress:+s.style.getPropertyValue('--mobile-pair'),videos:[...s.querySelectorAll('video')].map(e=>({id:id(e),src:e.getAttribute('src')})),lit});requestAnimationFrame(sample)}sample()})()`;
async function runWindow(sid,from,to){
 await seek(sid,from);await h.evaluate(sid,capture);await h.evaluate(sid,"document.querySelector('[data-narrative-play]').click()");
 await waitUntil(()=>h.evaluate(sid,`+document.querySelector('[data-narrative]').dataset.time>=${to}`),'motion window',7000);
 await h.evaluate(sid,"document.querySelector('[data-narrative-play]').click();window.__pairRun=false");
 return h.evaluate(sid,'window.__pairFrames');
}
try{
 if(baseline)check('timeline, captions and total duration are unchanged',baseline.duration===duration&&JSON.stringify(baseline.timeline)===JSON.stringify(timeline)&&JSON.stringify(baseline.captions)===JSON.stringify(captions));
 for(const [width,height] of [[320,568],[360,640],[390,844],[430,932],[390,700],[1440,900],[1366,540],[768,1024],[844,390]]){
  const label=width+'x'+height,sid=await h.createPage(label,{width,height,mobile:width<768||height<500,reduced:true,readOnly:true});await h.evaluate(sid,scroll);
  for(const [id,time] of times){
   await seek(sid,time);const g=await h.evaluate(sid,probe),reference=baseline?.poses.find(p=>p.label===label&&p.id===id),old=reference?structuredClone(reference):null;
   // Compare positions within the player, independently of scroll rounding in separate sessions.
   if(old)for(const key of ['stage','phone','physical','copy','focus','controls'])if(old[key])for(const axis of ['y','top','bottom'])old[key][axis]+=g.stage.y-reference.stage.y;
   poses.push({label,width,height,id,...g});
   check(`fixed external player and controls / ${label}/${id}`,!g.overflow&&(!old||equal(g.stage,old.stage)&&equal(g.controls,old.controls)&&Math.abs(g.section.height-old.section.height)<.15),{before:old?.stage,after:g.stage});
   check(`app interface and narrative typography are unchanged / ${label}/${id}`,!old||JSON.stringify(g.internal)===JSON.stringify(old.internal)&&g.font===old.font);
   if(g.mode!=='portrait'||!g.physical||g.progress===0){
    check(`desktop or solo-phone composition is unchanged / ${label}/${id}`,!old||equal(g.phone,old.phone)&&equal(g.physical,old.physical)&&equal(g.copy,old.copy)&&equal(g.focus,old.focus));
   }else{
    check(`larger uncropped media with a smaller proportional phone / ${label}/${id}`,g.progress===1&&g.physical.width>=g.stage.width-27&&Math.abs(g.physical.width/g.physical.height-16/9)<.02&&g.fit==='contain'&&Math.abs(g.phone.width/g.phone.height-360/756)<.001&&(!old||g.physical.width>old.physical.width*1.75&&g.phone.width<old.phone.width*.9),{phone:g.phone,physical:g.physical,before:old?.physical});
    check(`side caption and lower media never overlap / ${label}/${id}`,inside(g.phone,g.stage)&&inside(g.physical,g.stage)&&!overlap(g.phone,g.physical)&&g.physical.bottom<g.controls.top&&g.copy.left>g.phone.right+10&&g.texts.every(r=>inside(r,g.copy)&&!overlap(r,g.phone)&&!overlap(r,g.physical)&&r.bottom<g.controls.top)&&g.words.every(r=>inside(r,g.copy)),g);
   }
   if(['whatsapp','escape'].includes(id))await h.screenshot(sid,label+'-'+id+'.png');
  }
  await h.send('Page.close',{},sid);
 }
 for(const [width,height] of [[320,568],[360,640],[390,844],[430,932]]){
  const label=width+'x'+height,sid=await h.createPage('motion-'+label,{width,height,mobile:true,readOnly:true});await h.evaluate(sid,scroll);
  await waitUntil(()=>h.evaluate(sid,"document.querySelector('[data-narrative]').dataset.playing==='true'"),'autoplay');await h.evaluate(sid,"document.querySelector('[data-narrative-play]').click()");
  const start=phoneScene('open-home').start,frames=await runWindow(sid,start-.08,phoneScene('home-entry').start+.12);
  check(`shared transition starts, interpolates and completes / ${label}`,frames.some(f=>f.progress===0)&&frames.some(f=>f.progress>0&&f.progress<1)&&frames.some(f=>f.progress===1));
  check(`no page movement, resizing, decoder remount or overlap in entry / ${label}`,frames.every(f=>equal(f.stage,frames[0].stage)&&f.scroll===frames[0].scroll&&f.videos.every((v,i)=>v.id===frames[0].videos[i].id&&v.src===frames[0].videos[i].src)&&(!f.physical||!overlap(f.phone,f.physical))),frames.filter((_,i)=>i%10===0));
  await seek(sid,start+.3);const paused=await h.evaluate(sid,probe);await sleep(180);const still=await h.evaluate(sid,probe);
  check(`pause freezes the exact intermediate pose / ${label}`,paused.time===still.time&&equal(paused.phone,still.phone)&&equal(paused.physical,still.physical));
  await seek(sid,start+.12);await seek(sid,start+.3);const reverse=await h.evaluate(sid,probe);
  check(`backward seek reconstructs the same pose / ${label}`,equal(reverse.phone,paused.phone)&&equal(reverse.physical,paused.physical));
  const escape=phoneScene('escape'),playing=await runWindow(sid,escape.start+.1,phoneScene('escape-clear').start+.2);
  check(`escape remains synchronized and never blanks / ${label}`,playing.some(f=>f.scene==='escape-clear')&&playing.filter(f=>f.scene==='escape').every(f=>f.lit>0&&f.progress===1&&equal(f.stage,playing[0].stage)&&equal(f.physical,playing[0].physical)&&f.videos[1].src===escape.src),playing.filter((_,i)=>i%30===0));
  await writeFile(`${output}/${label}-frames.json`,JSON.stringify({entry:frames,escape:playing}));
  await seek(sid,phoneScene('playback').start+.5);const paired=await h.evaluate(sid,probe);
  const point=await h.evaluate(sid,"(()=>{const r=document.querySelector('[data-phone-expand]').getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()");
  await h.send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...point},sid);await h.send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...point},sid);await waitUntil(()=>h.evaluate(sid,'!!document.fullscreenElement'),'fullscreen');
  check(`fullscreen preserves one complete app / ${label}`,await h.evaluate(sid,"(()=>{const r=document.querySelector('[data-narrative-phone] [data-phone]').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight&&document.querySelectorAll('[data-narrative-phone]').length===1})()"));
  await h.evaluate(sid,'document.exitFullscreen()');await waitUntil(()=>h.evaluate(sid,'!document.fullscreenElement'),'exit fullscreen');const restored=await h.evaluate(sid,probe);
  check(`fullscreen restores the paired pose / ${label}`,equal(restored.stage,paired.stage)&&equal(restored.phone,paired.phone)&&equal(restored.physical,paired.physical));
  await h.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]},sid);await seek(sid,start+.1);const reduced=await h.evaluate(sid,probe);await sleep(100);
  check(`reduced motion selects the stable endpoint / ${label}`,reduced.progress===1&&equal((await h.evaluate(sid,probe)).phone,reduced.phone));
  await h.evaluate(sid,"document.querySelector('[data-sim-replay]').click()");await waitUntil(()=>h.evaluate(sid,"document.querySelector('[data-narrative]').dataset.scene==='approach'&&document.querySelector('[data-narrative]').dataset.loading==='false'"),'restart');
  check(`restart clears the paired presentation / ${label}`,(await h.evaluate(sid,probe)).progress===0&&!await h.evaluate(sid,"!!document.querySelector('[data-physical-state]')"));
  await h.send('Page.close',{},sid);
 }
 check('no browser, hydration or media errors',!h.logs.errors.length&&!h.logs.httpErrors.length&&!h.logs.console.some(c=>c.type==='error'),{errors:h.logs.errors,http:h.logs.httpErrors,console:h.logs.console});
}catch(error){failure=error.stack;console.error(failure)}finally{await writeFile(`${output}/geometry.json`,JSON.stringify({duration,timeline,captions,poses},null,2));await writeFile(`${output}/report.json`,JSON.stringify({results,failure,logs:h.logs},null,2));await h.stop()}
if(failure)process.exitCode=1;

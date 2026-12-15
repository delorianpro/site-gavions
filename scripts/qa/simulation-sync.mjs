import { writeFile } from "node:fs/promises";
import { openHarness, sleep, waitUntil } from "./browser.mjs";
import { outputDir } from "./config.mjs";
import { captions, captionAt, captionBeats, captionEvents, captionEventDelay, duration, media, phoneScene, sourceEvents, timeline } from "../../lib/na-pratica/timeline.ts";

const output=outputDir("simulation-sync"),h=await openHarness(output),results=[];
let failure;
function check(name,pass,details){results.push({name,pass:!!pass,details});console.log(JSON.stringify(results.at(-1)));if(!pass)throw new Error(name);}
async function seek(sid,time){
    await h.evaluate(sid,`(()=>{const input=document.querySelector('[data-narrative-progress]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${time});input.dispatchEvent(new Event('input',{bubbles:true}))})()`);
    await waitUntil(()=>h.evaluate(sid,"document.querySelector('[data-narrative]').dataset.loading==='false'"),'frame presentation');
}
const probe=`(()=>{
 const stage=document.querySelector('[data-narrative]'),video=stage.querySelector('[data-sim-cam] video'),caption=stage.querySelector('[data-caption]');
 const canvas=window.__syncCanvas??=document.createElement('canvas');canvas.width=1280;canvas.height=720;
 const frozen=stage.querySelector('[data-video-freeze=camera]'),source=frozen?.style.visibility==='visible'?frozen:video;
 const context=canvas.getContext('2d',{willReadFrequently:true});if(source===frozen||video.readyState>=2)context.drawImage(source,0,0,1280,720);
 const data=context.getImageData(0,0,1280,720).data;
 const region=(x,y,w,ht,predicate)=>{let count=0;for(let row=y;row<y+ht;row++)for(let col=x;col<x+w;col++){const i=(row*1280+col)*4;if(predicate(data[i],data[i+1],data[i+2]))count++;}return count;};
 return {time:+stage.dataset.time,source:video.currentTime,presented:+stage.dataset.mediaTime,scene:stage.dataset.scene,playing:stage.dataset.playing==='true',loading:stage.dataset.loading==='true',caption:caption?.dataset.caption,phase:caption?.dataset.captionPhase,text:caption?.dataset.visibleText,opacity:caption?+getComputedStyle(caption).opacity:0,tracking:!!stage.querySelector('[data-person-box]'),
 red:region(267,267,18,20,(r,g,b)=>r>170&&r>g*1.6&&r>b*1.4),waves:region(226,249,34,49,(r,g,b)=>r>140&&r>g*1.35&&r>b*1.35),light:region(1180,180,50,50,(r,g,b)=>r>235&&g>235&&b>225)};
})()`;
async function read(sid){return h.evaluate(sid,probe);}
const byId=id=>captions.find(c=>c.id===id);
try{
    check('audited source action timestamps',sourceEvents.siren===3.25&&sourceEvents.floodlight===83/24&&sourceEvents.sirenWaves===91/24);
    const reaction=timeline.find(s=>s.id==='reaction'),lights=timeline.find(s=>s.id==='reaction-lights');
    check('no reading hold between physical equipment reactions',Math.abs(reaction.end-lights.start)<1e-6&&reaction.out===lights.in);
    check('each opening caption follows its actual source action',Object.entries(captionEvents).every(([id,event])=>byId(id).start>=event.time+(id==='detection'?0:captionEventDelay)-1e-6));
    for(const id of ['detection','siren','floodlight']){
        const c=byId(id);
        check(`stale source frames cannot reveal ${id}`,captionAt(c.start+.5,false,0)===null&&captionAt(c.start+.5,true,0)===null);
    }
    for(const [width,height,fallback] of [[1440,900,false],[390,844,true]].filter(([width])=>!process.env.QA_SYNC_VIEW||(process.env.QA_SYNC_VIEW==='mobile'?width===390:width===1440))){
        const label=`${width}-${fallback?'fallback':'frames'}`;
        const sid=await h.createPage(label,{width,height,mobile:width<768,readOnly:true,extraInit:fallback?'HTMLVideoElement.prototype.requestVideoFrameCallback=undefined;':''});
        await h.evaluate(sid,"document.querySelector('[data-narrative]').scrollIntoView({block:'center',behavior:'instant'})");
        await waitUntil(async()=>!(await read(sid)).loading&&(await read(sid)).playing,'autoplay');
        await h.evaluate(sid,"document.querySelector('[data-narrative-play]').click()");
        await seek(sid,captionEvents.detection.time+.1);let state=await read(sid);
        check(`tracking and title start at detection / ${label}`,state.tracking&&state.caption==='detection',state);
        await sleep(300);check(`pause freezes the moving detection and its title / ${label}`,(await read(sid)).caption==='detection'&&(await read(sid)).source===state.source&&(await read(sid)).time===state.time);
        await seek(sid,byId('detection').start+.1);state=await read(sid);
        check(`detection title reconstructs immediately / ${label}`,state.caption==='detection'&&state.tracking,state);
        await seek(sid,byId('detection').start+.4);const movingStart=await read(sid);
        await h.evaluate(sid,"document.querySelector('[data-narrative-play]').click()");await sleep(450);await h.evaluate(sid,"document.querySelector('[data-narrative-play]').click()");state=await read(sid);
        check(`detection moves at normal speed under its title / ${label}`,state.source>movingStart.source+.25&&state.caption==='detection'&&state.tracking,state);
        await seek(sid,lights.start-.05);state=await read(sid);
        check(`detection title clears just before floodlight / ${label}`,!state.caption&&state.presented<sourceEvents.floodlight,state);
        await seek(sid,reaction.start+.15);state=await read(sid);
        check(`siren light appears before its title and before floodlight / ${label}`,state.red>10&&state.waves===0&&state.light<10&&state.caption!=='siren',state);
        await h.screenshot(sid,`${label}-siren-led-before-title.png`);
        await seek(sid,lights.start+.3);state=await read(sid);
        check(`floodlight is already reacting while captions wait / ${label}`,state.red>10&&state.light>10&&state.caption!=='floodlight'&&state.caption!=='siren',state);
        await seek(sid,captionEvents.siren.time+.1);state=await read(sid);
        check(`red waves precede the siren title / ${label}`,state.waves>0&&state.caption!=='siren',state);
        await seek(sid,byId('siren').start+.1);state=await read(sid);
        check(`siren title is backed by displayed red waves / ${label}`,state.caption==='siren'&&state.red>10&&state.waves>0&&state.light>10&&state.presented>=sourceEvents.sirenWaves,state);
        await h.screenshot(sid,`${label}-siren-title.png`);
        await seek(sid,byId('floodlight').start+.15);state=await read(sid);
        check(`floodlight title follows visible illumination / ${label}`,state.caption==='floodlight'&&state.light>10&&state.presented>=sourceEvents.floodlight,state);
        await h.screenshot(sid,`${label}-floodlight-title.png`);
        for(const id of ['notification','whatsapp','playback','escape']){
            const scene=phoneScene(id);
            await seek(sid,scene.start+.1);check(`phone scene precedes ${id} title / ${label}`,(await read(sid)).caption!==id);
            await seek(sid,byId(id).start+.5);check(`phone title reconstructs after entry / ${label}`,(await read(sid)).caption===id);
        }
        await seek(sid,reaction.start-.2);state=await read(sid);
        check(`rewind restores a frame before the equipment actions / ${label}`,state.caption==='detection'&&state.red===0&&state.light<10&&state.presented<sourceEvents.siren,state);
        // Several seeks in the same task exercise cancellation of queued media
        // and frame callbacks. Only the last requested frame may unlock text.
        await h.evaluate(sid,`(()=>{const e=document.querySelector('[data-narrative-progress]');for(const t of [${byId('floodlight').start+.5},${byId('siren').start+.5},${reaction.start-.25}]){Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,t);e.dispatchEvent(new Event('input',{bubbles:true}))}})()`);
        await waitUntil(()=>h.evaluate(sid,"document.querySelector('[data-narrative]').dataset.loading==='false'"),'rapid reverse seeking');
        await sleep(200);state=await read(sid);
        check(`stale callbacks cannot restore future captions / ${label}`,state.caption==='detection'&&state.presented<sourceEvents.siren&&state.red===0,state);
        const beat=captionBeats('siren')[1];
        await seek(sid,byId('siren').start+beat.start+.3);const typed=await read(sid);await sleep(300);
        check(`paused typing follows the same clock / ${label}`,(await read(sid)).text===typed.text);
        await h.evaluate(sid,"document.querySelector('[data-narrative-play]').click()");await sleep(300);await h.evaluate(sid,"document.querySelector('[data-narrative-play]').click()");
        check(`resumed typing continues from the paused state / ${label}`,(await read(sid)).text.length>typed.text.length);
        await seek(sid,0);
        const samples=[];
        await h.evaluate(sid,"document.querySelector('[data-narrative-play]').click()");
        // Sample faster than the shortest transition without starving video decoding.
        while(true){const sample=await read(sid);samples.push({...sample,observedAt:Date.now()});if(sample.time>=duration-.001&&!sample.playing)break;await sleep(80);if(samples.length>3000)throw new Error('Narrative playback did not complete');}
        await writeFile(`${output}/${label}-playback.json`,JSON.stringify(samples,null,2));
        check(`normal playback never anticipates visible source actions / ${label}`,samples.every(s=>s.caption==='detection'?s.tracking&&s.presented>=sourceEvents.detection:s.caption==='siren'?s.red>10&&s.waves>0&&s.presented>=sourceEvents.sirenWaves:s.caption==='floodlight'?s.light>10&&s.presented>=sourceEvents.floodlight:true),samples.filter(s=>s.caption==='detection'?!s.tracking||s.presented<sourceEvents.detection:s.caption==='siren'?s.red<=10||s.waves<=0||s.presented<sourceEvents.sirenWaves:s.caption==='floodlight'?s.light<=10||s.presented<sourceEvents.floodlight:false).slice(0,8));
        check(`all physical action captions appear during normal playback / ${label}`,['detection','siren','floodlight'].every(id=>samples.some(s=>s.caption===id&&s.opacity>.5)));
        check(`all scenes complete in normal playback / ${label}`,timeline.every(scene=>samples.some(s=>s.scene===scene.id)));
        await h.send('Page.close',{},sid);
    }
    check('no browser or media errors',!h.logs.errors.length&&!h.logs.httpErrors.length,{errors:h.logs.errors,http:h.logs.httpErrors});
}catch(error){failure=error.stack;console.error(failure);}
finally{await writeFile(`${output}/report.json`,JSON.stringify({results,failure,logs:h.logs,media},null,2));await h.stop();}
if(failure)process.exitCode=1;

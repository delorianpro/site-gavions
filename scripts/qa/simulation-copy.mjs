import { writeFile } from "node:fs/promises";
import { openHarness, sleep, waitUntil } from "./browser.mjs";
import { outputDir } from "./config.mjs";
import { captions, captionAt, captionBeats, captionDurationFor, descriptionEntries, narrativeContent, reading, phoneScene, parallelContent, parallelTiming, parallelAt, openingDuration, timeline, typingDurationFor, duration } from "../../lib/na-pratica/timeline.ts";

const output=outputDir("simulation-copy"),h=await openHarness(output),results=[];
let failure;
function check(name,pass,details){results.push({name,pass:!!pass,details});console.log(JSON.stringify(results.at(-1)));if(!pass)throw new Error(name);}
async function seek(sid,time){
    await h.evaluate(sid,`(()=>{const e=document.querySelector('[data-narrative-progress]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${time});e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
    await waitUntil(()=>h.evaluate(sid,"document.querySelector('[data-narrative]').dataset.loading==='false'"),'media preparation');
}
const textState=`(()=>{const s=document.querySelector('[data-narrative]'),c=s.querySelector('[data-caption]'),p=s.querySelector('[data-parallel]');return {time:+s.dataset.time,id:c?.dataset.caption,entry:+c?.dataset.captionEntry,visible:c?.dataset.visibleText,full:c?.dataset.fullText,typing:c?.dataset.typing,paragraphs:c?.querySelectorAll('p').length,rect:c?.getBoundingClientRect().toJSON(),parallel:!!p,icons:p?+getComputedStyle(p.querySelector('[data-parallel-icons]')).opacity:0,response:p?+getComputedStyle(p.querySelector('[class*=parallelResponse]')).opacity:0,parallelText:p?.querySelector('[data-parallel-detail]')?.dataset.visibleText}})()`;
const inside=(a,b)=>a.left>=b.left-.5&&a.right<=b.right+.5&&a.top>=b.top-.5&&a.bottom<=b.bottom+.5;
const overlaps=(a,b)=>a&&b&&a.left<b.right-1&&a.right>b.left+1&&a.top<b.bottom-1&&a.bottom>b.top+1;
const geometry=`(()=>{const s=document.querySelector('[data-narrative]'),rect=e=>e?.getBoundingClientRect().toJSON(),c=s.querySelector('[data-caption]')||s.querySelector('[data-parallel] > div'),texts=[...c?.querySelectorAll('p')||[]].filter(p=>+getComputedStyle(p).opacity>.01),font=e=>{const p=getComputedStyle(e);return [p.fontSize,p.fontWeight,p.fontFamily,p.lineHeight].join('/')};return {stage:rect(s),controls:rect(s.querySelector('[data-narrative-play]').parentElement),caption:rect(c),person:rect(s.querySelector('[data-person-box]')),phone:s.dataset.presentation==='phone'?rect(s.querySelector('[data-narrative-phone] [data-phone]')):null,physical:rect(s.querySelector('[data-physical-state]')),texts:texts.map(rect),words:[...c?.querySelectorAll('[class*=typeWord]')||[]].filter(w=>+getComputedStyle(w.closest('p')).opacity>.01).map(rect),fonts:texts.map(font),shade:c?getComputedStyle(c,'::before').backgroundImage:'',blur:c?getComputedStyle(c,'::before').filter:'',background:c?getComputedStyle(c).backgroundColor:'',overflow:document.documentElement.scrollWidth>innerWidth}})()`;
try{
    check('timeline stays contiguous after the cuts',timeline.every((scene,index)=>scene.end>scene.start&&(index===0?scene.start===0:scene.start===timeline[index-1].end)));
    check('removed messages have no remaining caption beats',narrativeContent.detection.title==='A Gavions detecta uma pessoa.'&&narrativeContent.playback.title==='Evidências prontas para baixar em MP4.'&&descriptionEntries.playback.length===0&&!JSON.stringify({narrativeContent,parallelContent}).includes('Uma única detecção.'));
    for(const caption of captions){
        const beats=captionBeats(caption.id),details=beats.slice(1);
        check(`approved copy intact / ${caption.id}`,descriptionEntries[caption.id].join(' ')===narrativeContent[caption.id].detail);
        check(`title then independent reading holds / ${caption.id}`,beats[0].kind==='title'&&(!details.length||details[0].start>=beats[0].end)&&details.every((b,i)=>b.reveal==='type'&&b.hold>=reading.visible&&b.typingDuration===typingDurationFor(b.text)&&(i===0||b.start>=details[i-1].end+reading.phraseGap-.001))&&caption.end-caption.start>=captionDurationFor(caption.id)-.001);
        for(const beat of details){
            const time=caption.start+beat.start+.2,probe=captionAt(time,false),reduced=captionAt(time,true);
            check(`each phrase types with one clock / ${caption.id}/${beat.index}`,probe.phase.index===beat.index&&probe.entries.length===1&&probe.fullText===beat.text&&probe.visibleText.length>0&&probe.visibleText.length<beat.text.length&&probe.typing&&reduced.visibleText===beat.text&&!reduced.typing);
            const complete=captionAt(caption.start+beat.start+beat.typingDuration+.3,false);
            check(`complete phrase gets its reading hold / ${caption.id}/${beat.index}`,complete.visibleText===beat.text&&!complete.typing);
        }
    }
    check('location caption clears for the whole phone entrance',[0,.1,.5,.64].every(offset=>captionAt(openingDuration+offset,false)===null));
    const siren=captions.find(c=>c.id==='siren'),beats=captionBeats('siren'),parallel=timeline.find(s=>s.id==='parallel');
    check('shortened commercial cut stays below 75 seconds',duration>0&&duration<=75,{duration,openingDuration});
    check('phone appears early without a property-name intertitle',openingDuration<25&&!timeline.some(s=>s.id==='active')&&captions.every(c=>!c.detail.includes('Galpão Central')));
    check('parallel response has a complete reading hold',parallel.end-parallel.start-parallelTiming.response-reading.fadeIn-reading.fadeOut>=reading.titleVisible-1e-6);
    check('parallel sequence omits the redundant continuation',parallelContent.detail===''&&parallelAt(parallel.end-.4,false).response===1);
    for(const [width,height] of [[1440,900],[1366,540],[768,1024],[390,844],[320,568],[844,390],[740,390]]){
        const label=`${width}x${height}`,sid=await h.createPage(label,{width,height,mobile:width<768||height<500,readOnly:true});
        await h.evaluate(sid,"(()=>{const s=document.querySelector('[data-narrative]');scrollTo({top:s.getBoundingClientRect().top+scrollY-document.querySelector('[data-header]').getBoundingClientRect().height-12,behavior:'instant'})})()");
        await waitUntil(()=>h.evaluate(sid,"document.querySelector('[data-narrative]').dataset.playing==='true'"),'autoplay');
        await h.evaluate(sid,"document.querySelector('[data-narrative-play]').click()");
        await seek(sid,phoneScene('whatsapp').start+.8);const reference=(await h.evaluate(sid,geometry)).fonts[0];
        check(`large reference uses the official font / ${label}`,reference.toLowerCase().includes('oxanium'));
        for(const caption of captions){
            for(const beat of captionBeats(caption.id)){
                await seek(sid,caption.start+beat.start+(beat.kind==='title'?.7:beat.typingDuration+.3));
                const g=await h.evaluate(sid,geometry);
                check(`one visual language and soft scrim / ${label}/${caption.id}/${beat.index}`,g.fonts.length===1&&g.fonts[0]===reference&&g.background==='rgba(0, 0, 0, 0)'&&g.shade.includes('radial-gradient')&&g.blur==='blur(8px)',g);
                check(`phrase fits its support and clears controls / ${label}/${caption.id}/${beat.index}`,!g.overflow&&inside(g.caption,g.stage)&&g.caption.bottom<g.controls.top&&g.texts.every(p=>inside(p,g.caption)&&!overlaps(p,g.person)&&!overlaps(p,g.phone)&&!overlaps(p,g.physical))&&g.words.every(w=>inside(w,g.caption)),g);
                if(['siren','whatsapp','closeAlert'].includes(caption.id)&&beat.index===1)await h.screenshot(sid,`${label}-${caption.id}.png`);
            }
        }
        await seek(sid,siren.start+beats[1].start+.3);const partial=await h.evaluate(sid,textState);
        await sleep(180);check(`pause freezes letters / ${label}`,(await h.evaluate(sid,textState)).visible===partial.visible);
        let state=await h.evaluate(sid,textState);
        const typingRect=state.rect;
        await seek(sid,siren.start+beats[1].start+beats[1].typingDuration+.3);state=await h.evaluate(sid,textState);
        check(`typing keeps stable line breaks / ${label}`,state.visible===state.full&&Math.abs(typingRect.height-state.rect.height)<.1,state);
        await seek(sid,siren.start+beats[1].start+.3);check(`reverse seek reconstructs letters / ${label}`,(await h.evaluate(sid,textState)).visible===partial.visible);
        await h.evaluate(sid,"document.querySelector('[data-narrative-play]').click()");await sleep(240);await h.evaluate(sid,"document.querySelector('[data-narrative-play]').click()");
        check(`resume continues typing / ${label}`,(await h.evaluate(sid,textState)).visible.length>partial.visible.length);
        await seek(sid,parallel.start+parallelTiming.response+.5);state=await h.evaluate(sid,textState);
        check(`icons and concise response share the scene / ${label}`,state.icons===1&&state.response===1&&!state.parallelText,state);
        const g=await h.evaluate(sid,geometry);
        check(`parallel response keeps the large visual language / ${label}`,g.fonts.length===1&&g.fonts[0]===reference&&g.texts.every(p=>inside(p,g.stage)&&p.bottom<g.controls.top&&!overlaps(p,g.person)),{state,g});
        await seek(sid,parallel.end-.5);await h.screenshot(sid,`${label}-parallel.png`);
        await seek(sid,siren.start+.7);
        const clock=await h.evaluate(sid,`(()=>{const s=document.querySelector('[data-narrative]'),m=s.querySelector('[class*=cameraMeta]'),r=m.querySelector('[data-camera-clock]'),box=e=>e.getBoundingClientRect().toJSON();return {camera:box(s.querySelector('[data-sim-cam]')),location:box(m.firstElementChild),clock:box(r),person:box(s.querySelector('[data-person-box] > span')),time:r.dateTime,text:r.textContent,background:getComputedStyle(r).backgroundColor,digits:r.querySelectorAll('svg > g:not([data-clock-colon])').length,colon:r.querySelector('[data-clock-colon]').getAttribute('opacity')}})()`);
        check(`seven-segment occurrence clock fits / ${label}`,clock.time==='02:14'&&clock.text==='02:14'&&clock.background==='rgb(0, 0, 0)'&&clock.digits===4&&[clock.location,clock.clock].every(r=>inside(r,clock.camera))&&!overlaps(clock.clock,clock.location)&&!overlaps(clock.clock,clock.person),clock);
        const pausedClock=await h.evaluate(sid,"document.querySelector('[data-camera-clock]').innerHTML");await sleep(120);
        check(`paused clock freezes only-colon blink / ${label}`,await h.evaluate(sid,`document.querySelector('[data-camera-clock]').innerHTML===${JSON.stringify(pausedClock)}`));
        await seek(sid,2.2);const digits=await h.evaluate(sid,"[...document.querySelectorAll('[data-camera-clock] svg > g:not([data-clock-colon])')].map(g=>g.outerHTML).join('')");
        const firstColon=await h.evaluate(sid,"document.querySelector('[data-clock-colon]').getAttribute('opacity')");
        await seek(sid,2.7);
        check(`only the colon blinks / ${label}`,await h.evaluate(sid,`document.querySelector('[data-clock-colon]').getAttribute('opacity')!==${JSON.stringify(firstColon)}&&[...document.querySelectorAll('[data-camera-clock] svg > g:not([data-clock-colon])')].map(g=>g.outerHTML).join('')===${JSON.stringify(digits)}`));
        await h.screenshot(sid,`${label}-recording.png`);
        await seek(sid,openingDuration+.1);check(`no location overlay during phone entrance / ${label}`,await h.evaluate(sid,"!document.querySelector('[data-caption]')&&document.querySelector('[class*=cameraMeta]').hidden"));
        await h.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]},sid);
        await waitUntil(()=>h.evaluate(sid,"document.querySelector('[data-narrative]').dataset.reduced==='true'"),'motion preference');
        await seek(sid,siren.start+beats[1].start+.3);state=await h.evaluate(sid,textState);check(`reduced motion shows the complete current phrase / ${label}`,state.visible===state.full&&state.typing==='false');
        for(const id of ['closing-detection','closing-active','closing-escape','signature']){
            await seek(sid,phoneScene(id).start+1.5);
            check(`ending shares the narrative scale / ${label}/${id}`,await h.evaluate(sid,`(()=>{const p=[...document.querySelectorAll('[data-institutional-ending] p')];return p.every(e=>{const s=getComputedStyle(e);return [s.fontSize,s.fontWeight,s.fontFamily,s.lineHeight].join('/')===${JSON.stringify(reference)};});})()`));
        }
        await h.evaluate(sid,"document.querySelector('[data-sim-replay]').click()");await waitUntil(()=>h.evaluate(sid,"document.querySelector('[data-narrative]').dataset.scene==='approach'"),'restart');
        state=await h.evaluate(sid,textState);check(`restart clears captions / ${label}`,!state.id&&!state.parallel);
        await h.send('Page.close',{},sid);
    }
    check('closing punctuation is approved',narrativeContent.protected.title==='Sua empresa segue protegida.');
    check('no browser or asset errors',!h.logs.errors.length&&!h.logs.httpErrors.length,{errors:h.logs.errors,http:h.logs.httpErrors});
}catch(error){failure=error.stack;console.error(failure);}
finally{await writeFile(`${output}/report.json`,JSON.stringify({results,failure,logs:h.logs},null,2));await h.stop();}
if(failure)process.exitCode=1;

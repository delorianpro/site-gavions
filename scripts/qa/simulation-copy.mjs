import { writeFile } from "node:fs/promises";
import { openHarness, sleep, waitUntil } from "./browser.mjs";
import { outputDir } from "./config.mjs";
import { captions, captionAt, captionBeats, captionDurationFor, descriptionEntries, narrativeContent, reading, phoneScene, parallelContent, parallelTiming, timeline } from "../../lib/na-pratica/timeline.ts";

const output=outputDir("simulation-copy"),h=await openHarness(output),results=[];
let failure;
function check(name,pass,details){results.push({name,pass:!!pass,details});console.log(JSON.stringify(results.at(-1)));if(!pass)throw new Error(name);}
async function seek(sid,time){
    await h.evaluate(sid,`(()=>{const e=document.querySelector('[data-narrative-progress]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${time});e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
    await waitUntil(()=>h.evaluate(sid,"document.querySelector('[data-narrative]').dataset.loading==='false'"),'media preparation');
}
const textState=`(()=>{const s=document.querySelector('[data-narrative]'),c=s.querySelector('[data-caption]'),p=s.querySelector('[data-parallel]');return {time:+s.dataset.time,playing:s.dataset.playing==='true',id:c?.dataset.caption,phase:c?.dataset.captionPhase,entry:+c?.dataset.captionEntry,visible:c?.dataset.visibleText,full:c?.dataset.fullText,typing:c?.dataset.typing,paragraphs:c?.querySelectorAll('p').length,rect:c?.getBoundingClientRect().toJSON(),phrase:c?.querySelector('p')?.getBoundingClientRect().toJSON(),siren:!!s.querySelector('[data-equipment=siren]'),floodlight:!!s.querySelector('[data-equipment=floodlight]'),parallel:!!p,icons:p?[...p.querySelector('[data-parallel-icons]').children].map(e=>getComputedStyle(e.parentElement).opacity):[],parallelText:p?.querySelector('[data-parallel-detail]').dataset.visibleText}})()`;
const overlaps=(a,b)=>a&&b&&a.left<b.right-1&&a.right>b.left+1&&a.top<b.bottom-1&&a.bottom>b.top+1;
const geometry=`(()=>{const s=document.querySelector('[data-narrative]'),rect=e=>e?.getBoundingClientRect().toJSON(),c=s.querySelector('[data-caption]'),p=s.querySelector('[data-parallel]');return {stage:rect(s),controls:rect(s.querySelector('[data-narrative-play]').parentElement),caption:rect(c||p),person:rect(s.querySelector('[data-person-box]')),texts:[...(c||p)?.querySelectorAll('p')||[]].map(rect),shade:c?getComputedStyle(c,'::before').backgroundImage:'',title:c?.querySelector('p')?getComputedStyle(c.querySelector('p')).fontFamily:'',overflow:document.documentElement.scrollWidth>innerWidth}})()`;
try{
    for(const caption of captions){
        const beats=captionBeats(caption.id),details=beats.slice(1);
        check(`approved copy intact / ${caption.id}`,descriptionEntries[caption.id].join(' ')===narrativeContent[caption.id].detail);
        check(`title then cumulative phrases / ${caption.id}`,beats[0].kind==='title'&&details[0].start>=beats[0].end-.001&&details.every((b,i)=>b.end===details[0].end&&b.hold>=reading.visible-.001&&(i===0||b.start>=details[i-1].start+details[i-1].typingDuration+reading.phraseGap-.001))&&caption.end-caption.start>=captionDurationFor(caption.id)-.001);
        const t=caption.start+details[0].start+.2,probe=captionAt(t,false),reduced=captionAt(t,true);
        check(`typing and motion preference / ${caption.id}`,probe.phase.kind==='detail'&&(details[0].reveal==='technical'?probe.visibleText===probe.fullText:probe.visibleText.length<probe.fullText.length)&&reduced.entries[0].visible===details[0].text.length&&!reduced.typing);
        const complete=captionAt(caption.start+details.at(-1).start+details.at(-1).typingDuration+.3,false);
        check(`both complete phrases persist / ${caption.id}`,complete.visibleText===caption.detail&&!complete.typing);
    }
    check('the two requested siren phrases are exact',descriptionEntries.siren[0]==='Pelo tempo que você configurar.'&&descriptionEntries.siren[1]==='Quem tenta invadir sabe que foi detectado.');
    const siren=captions.find(c=>c.id==='siren'),beats=captionBeats('siren'),parallel=timeline.find(s=>s.id==='parallel');
    check('parallel scene follows lights and precedes phone',parallel.start>=captions.find(c=>c.id==='floodlight').end&&parallel.end<=phoneScene('phone-enter').start);
    check('parallel typing allows a complete reading hold',parallel.end-parallel.start-parallelTiming.typing-parallelContent.detail.length/reading.charactersPerSecond-reading.fadeOut>=reading.visible-.01);
    for(const [width,height] of [[1440,900],[1366,540],[768,1024],[390,844],[320,568],[844,390]]){
        const sid=await h.createPage(`cinematic-${width}`,{width,height,mobile:width<768||height<500,readOnly:true});
        await h.evaluate(sid,"(()=>{const s=document.querySelector('[data-narrative]');scrollTo({top:s.getBoundingClientRect().top+scrollY-document.querySelector('[data-header]').getBoundingClientRect().height-12,behavior:'instant'})})()");
        await waitUntil(()=>h.evaluate(sid,"document.querySelector('[data-narrative]').dataset.playing==='true'"),'autoplay');
        await h.evaluate(sid,"document.querySelector('[data-narrative-play]').click()");
        for(const id of ['detection','siren','floodlight']){
            const caption=captions.find(c=>c.id===id);
            await seek(sid,caption.start+.65);const g=await h.evaluate(sid,geometry);
            check(`contextual title clear of person, equipment and controls / ${width}/${id}`,g.texts.every(p=>p.left>=g.stage.left&&p.right<=g.stage.right&&p.top>=g.stage.top&&p.bottom<=g.controls.top&&!overlaps(p,g.person))&&!g.overflow&&g.shade.includes('radial-gradient'),g);
            check(`official title font / ${width}/${id}`,g.title.toLowerCase().includes('oxanium'));
            await h.screenshot(sid,`${width}x${height}-${id}-title.png`);
        }
        await seek(sid,siren.start+.55);let s=await h.evaluate(sid,textState);
        check(`title alone after both physical reactions / ${width}`,s.phase==='title'&&s.paragraphs===1&&s.full==='A sirene dispara.'&&s.siren&&s.floodlight,s);
        await seek(sid,siren.start+beats[0].end+reading.gap/2);
        check(`title leaves before typing / ${width}`,!(await h.evaluate(sid,textState)).id);
        await seek(sid,siren.start+beats[1].start+.3);const partial=await h.evaluate(sid,textState);
        check(`first phrase types progressively / ${width}`,partial.phase==='detail'&&partial.entry===1&&partial.typing==='true'&&partial.visible.length>0&&partial.visible.length<descriptionEntries.siren[0].length,partial);
        await sleep(220);
        check(`pause freezes letters / ${width}`,(await h.evaluate(sid,textState)).visible===partial.visible);
        await seek(sid,siren.start+beats[2].start+.2);s=await h.evaluate(sid,textState);
        check(`first phrase stays during grouped reveal / ${width}`,s.entry===2&&s.visible.startsWith(descriptionEntries.siren[0])&&s.typing==='false'&&s.visible.length<s.full.length,s);
        await seek(sid,siren.start+beats[2].start+beats[2].typingDuration+.4);s=await h.evaluate(sid,textState);
        check(`both phrases stay with stable line breaks / ${width}`,s.visible===narrativeContent.siren.detail&&Math.abs(partial.rect.height-s.rect.height)<.1&&Math.abs(partial.phrase.height-s.phrase.height)<.1,s);
        await h.screenshot(sid,`${width}x${height}-both-phrases.png`);
        await seek(sid,siren.start+beats[1].start+.3);
        check(`backward seeking reconstructs the letters / ${width}`,(await h.evaluate(sid,textState)).visible===partial.visible);
        await h.evaluate(sid,"document.querySelector('[data-narrative-play]').click()");await sleep(240);await h.evaluate(sid,"document.querySelector('[data-narrative-play]').click()");
        check(`resume advances typing / ${width}`,(await h.evaluate(sid,textState)).visible.length>partial.visible.length);
        await seek(sid,parallel.start+.7);s=await h.evaluate(sid,textState);
        check(`exclusive parallel introduction / ${width}`,s.parallel&&!s.id&&s.icons.every(o=>+o===0));
        await h.screenshot(sid,`${width}x${height}-one-detection.png`);
        await seek(sid,parallel.start+2.95);const typing=await h.evaluate(sid,textState),g=await h.evaluate(sid,geometry);
        check(`three icons together and stable parallel typing / ${width}`,typing.icons.length===3&&typing.icons.every(o=>+o===1)&&typing.parallelText.length>0&&typing.parallelText.length<parallelContent.detail.length&&g.texts.every(p=>p.left>=g.stage.left&&p.right<=g.stage.right&&p.top>=g.stage.top&&p.bottom<=g.controls.top&&!overlaps(p,g.person)),{typing,g});
        await sleep(220);check(`pause freezes parallel typing / ${width}`,(await h.evaluate(sid,textState)).parallelText===typing.parallelText);
        await seek(sid,parallel.end-.5);s=await h.evaluate(sid,textState);
        check(`complete parallel statement / ${width}`,s.parallelText===parallelContent.detail);
        await h.screenshot(sid,`${width}x${height}-parallel.png`);
        await seek(sid,parallel.start+2.95);check(`parallel reverse seek / ${width}`,(await h.evaluate(sid,textState)).parallelText===typing.parallelText);
        await h.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]},sid);
        await waitUntil(()=>h.evaluate(sid,"document.querySelector('[data-narrative]').dataset.reduced==='true'"),'motion preference');
        await seek(sid,parallel.start+2.95);s=await h.evaluate(sid,textState);
        check(`reduced motion keeps complete parallel statement / ${width}`,s.parallelText===parallelContent.detail);
        await seek(sid,siren.start+beats[2].start+.2);s=await h.evaluate(sid,textState);
        check(`reduced motion shows complete phrases / ${width}`,s.visible===s.full&&s.typing==='false');
        await seek(sid,phoneScene('whatsapp').start+.8);await h.screenshot(sid,`${width}x${height}-phone.png`);
        await h.evaluate(sid,"document.querySelector('[data-sim-replay]').click()");
        await waitUntil(()=>h.evaluate(sid,"document.querySelector('[data-narrative]').dataset.scene==='approach'"),'restart');
        s=await h.evaluate(sid,textState);check(`restart clears text, icons and shading / ${width}`,!s.id&&!s.parallel);
        await h.send('Page.close',{},sid);
    }
    check('no browser or asset errors',!h.logs.errors.length&&!h.logs.httpErrors.length,{errors:h.logs.errors,http:h.logs.httpErrors});
}catch(error){failure=error.stack;console.error(failure);}
finally{await writeFile(`${output}/report.json`,JSON.stringify({results,failure,logs:h.logs},null,2));await h.stop();}
if(failure)process.exitCode=1;

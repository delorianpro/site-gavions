import { writeFile } from "node:fs/promises";
import { openHarness, sleep, waitUntil } from "./browser.mjs";
import { outputDir } from "./config.mjs";
import { timeline, duration } from "../../lib/na-pratica/timeline.ts";

const output=outputDir("simulation-layout"), h=await openHarness(output), results=[];
let failure;
function check(name,pass,details){results.push({name,pass:!!pass,details});console.log(JSON.stringify(results.at(-1)));if(!pass)throw new Error(name);}
async function seek(sid,scene){
    const t=scene.start+Math.min(.8,(scene.end-scene.start)/2);
    await h.evaluate(sid,`(()=>{const e=document.querySelector('[data-narrative-progress]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${t});e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
    await waitUntil(()=>h.evaluate(sid,`document.querySelector('[data-narrative]').dataset.scene==='${scene.id}'&&document.querySelector('[data-narrative]').dataset.loading==='false'`),scene.id);
}
const geometry=`(()=>{const s=document.querySelector('[data-narrative]'),rect=e=>e?.getBoundingClientRect().toJSON(),home=s.querySelector('[data-occurrence-home]'),player=s.querySelector('[data-event-player]');return {stage:rect(s),controls:rect(s.querySelector('[data-narrative-play]').parentElement),caption:rect(s.querySelector('[data-caption]')),texts:[...s.querySelectorAll('[data-caption] p')].filter(p=>getComputedStyle(p).display!=='none').map(rect),phone:rect(s.querySelector('[data-narrative-phone] [data-phone]')),physical:rect(s.querySelector('[data-physical-state]')),camera:rect(s.querySelector('[data-sim-cam]')),homeFits:home.hidden||home.scrollHeight<=home.clientHeight+1,playerFits:player.scrollHeight<=player.clientHeight+1,next:document.querySelector('#app').getBoundingClientRect().top+scrollY,y:scrollY,header:document.querySelector('[data-header]').getBoundingClientRect().bottom,overflow:document.documentElement.scrollWidth>innerWidth}})()`;
const inside=(r,b)=>r.left>=b.left-1&&r.right<=b.right+1&&r.top>=b.top-1&&r.bottom<=b.bottom+1;
const overlap=(a,b)=>a&&b&&a.left<b.right-1&&a.right>b.left+1&&a.top<b.bottom-1&&a.bottom>b.top+1;
try{
    check("timeline and escape playback preserved",duration>0&&!timeline.some(s=>s.presentation==='expanded'));
    const views=process.env.QA_QUICK?[[1366,540],[320,568],[360,640],[375,667],[390,844],[414,896],[430,932]]:[[1440,900],[1366,600],[1366,540],[1280,600],[1080,800],[768,1024],[390,844],[320,568],[844,390],[740,390]];
    for(const [width,height] of views){
        const sid=await h.createPage(`fixed-${width}-${height}`,{width,height,mobile:width<768||height<500,reduced:true,readOnly:true});
        await h.evaluate(sid,"(()=>{const s=document.querySelector('[data-narrative]');scrollTo({top:s.getBoundingClientRect().top+scrollY-(matchMedia('(max-width: 767px) and (orientation: portrait)').matches?12:document.querySelector('[data-header]').getBoundingClientRect().height+12),behavior:'instant'})})()");
        await sleep(350);
        const baseline=await h.evaluate(sid,geometry),samples=[];
        check(`fits viewport below header ${width}x${height}`,baseline.stage.top>=Math.max(0,baseline.header-1)&&baseline.stage.bottom<=height-(width<768&&height>width?8:width<768?80:8)&&!baseline.overflow,{stage:baseline.stage,header:baseline.header});
        if(width>=768&&height>=500)check(`desktop 16:9 ${width}x${height}`,Math.abs(baseline.stage.width/baseline.stage.height-16/9)<.02);
        for(const scene of timeline){
            await seek(sid,scene);const g=await h.evaluate(sid,geometry);
            const stable=Math.abs(g.stage.height-baseline.stage.height)<.1&&Math.abs(g.stage.width-baseline.stage.width)<.1&&Math.abs(g.controls.y-baseline.controls.y)<.1&&Math.abs(g.controls.x-baseline.controls.x)<.1&&Math.abs(g.next-baseline.next)<.1&&Math.abs(g.y-baseline.y)<1;
            const captions=g.texts.every(p=>inside(p,g.stage)&&p.bottom<=g.controls.top+1);
            const wholePhone=!scene.presentation||inside(g.phone,g.stage)&&g.phone.bottom<g.controls.top&&!overlap(g.phone,g.caption)&&!overlap(g.phone,g.physical);
            const appFits=!scene.presentation||g.homeFits&&g.playerFits;
            samples.push({id:scene.id,stable,captions,wholePhone,appFits});
            if(!stable||!captions||!wholePhone||!appFits)check(`layout ${width}x${height}/${scene.id}`,false,{...g,stable,captions,wholePhone,appFits});
            if(['detection','notification','whatsapp','playback','alert-closed','protected'].includes(scene.id))await h.screenshot(sid,`${width}x${height}-${scene.id}.png`);
        }
        check(`all ${samples.length} scenes keep layout and complete phone ${width}x${height}`,samples.every(s=>s.stable&&s.captions&&s.wholePhone&&s.appFits));
        if(width===390||width===1366&&height===540){
            await seek(sid,timeline.find(s=>s.id==='whatsapp'));
            const button=await h.evaluate(sid,"(()=>{const r=document.querySelector('[data-phone-expand]').getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()");
            await h.send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...button},sid);
            await h.send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...button},sid);
            await waitUntil(()=>h.evaluate(sid,"document.fullscreenElement===document.querySelector('[data-phone-fit]')"),'manual expansion');
            check(`larger complete phone without a second app ${width}`,await h.evaluate(sid,"(()=>{const p=document.querySelector('[data-narrative-phone] [data-phone]').getBoundingClientRect();return document.querySelectorAll('[data-narrative-phone]').length===1&&p.x>=0&&p.y>=0&&p.right<=innerWidth&&p.bottom<=innerHeight&&document.querySelector('[data-narrative]').dataset.playing==='false'})()"));
            await h.screenshot(sid,`${width}-manual-inspection.png`);
            await h.evaluate(sid,"document.querySelector('[data-phone-collapse]').click()");
            await waitUntil(()=>h.evaluate(sid,"!document.fullscreenElement&&document.activeElement===document.querySelector('[data-phone-expand]')"),'return to the original player');
            const returned=await h.evaluate(sid,geometry);
            check(`expansion keeps page and controls in place ${width}`,returned.y===baseline.y&&returned.stage.height===baseline.stage.height&&returned.controls.y===baseline.controls.y);
        }
        await h.send('Page.close',{},sid);
    }
    check('no runtime or resource errors',!h.logs.errors.length&&!h.logs.httpErrors.length,{errors:h.logs.errors,http:h.logs.httpErrors});
}catch(error){failure=error.stack;console.error(failure);}
finally{await writeFile(`${output}/report.json`,JSON.stringify({results,failure,logs:h.logs},null,2));await h.stop();}
if(failure)process.exitCode=1;

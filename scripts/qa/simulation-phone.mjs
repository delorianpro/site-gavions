import { readFile, writeFile } from "node:fs/promises";
import { openHarness, sleep, waitUntil } from "./browser.mjs";
import { outputDir } from "./config.mjs";
import { phoneScene, timeline } from "../../lib/na-pratica/timeline.ts";
import { gestureAt, gestureDuration, gestureScenes } from "../../lib/na-pratica/gestures.ts";

const output=outputDir("simulation-phone"),h=await openHarness(output),results=[];
const baseline=process.env.QA_PHONE_BASELINE_DIR?JSON.parse(await readFile(`${process.env.QA_PHONE_BASELINE_DIR}/geometry.json`,"utf8")):[];
let failure;
function check(name,pass,details){results.push({name,pass:!!pass,details});console.log(JSON.stringify(results.at(-1)));if(!pass)throw new Error(name);}
async function seek(sid,time){
    await h.evaluate(sid,`(()=>{const e=document.querySelector('[data-narrative-progress]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${time});e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
    await waitUntil(()=>h.evaluate(sid,"document.querySelector('[data-narrative]').dataset.loading==='false'"),'seek');
}
const probe=`(()=>{
 const s=document.querySelector('[data-narrative]'),rect=e=>e?.getBoundingClientRect().toJSON(),p=s.querySelector('[data-narrative-phone] [data-phone]'),tap=s.querySelector('[data-simulated-tap]'),hand=tap?.querySelector('svg'),button=tap?.closest('button'),target=button?.getBoundingClientRect(),tip=hand?new DOMPoint(18,3).matrixTransform(hand.getScreenCTM()):null,palm=hand?new DOMPoint(29,40).matrixTransform(hand.getScreenCTM()):null;
 return {time:+s.dataset.time,playing:s.dataset.playing==='true',scene:s.dataset.scene,layout:s.dataset.layout,stage:rect(s),phone:rect(p),glass:rect(p.firstElementChild),copy:rect(s.querySelector('[class*="captionArea"]')),caption:rect(s.querySelector('[data-caption]')),physical:rect(s.querySelector('[data-physical-state]')),controls:rect(s.querySelector('[data-narrative-play]').parentElement),tap:tap?.dataset.simulatedTap,opacity:tap?+getComputedStyle(tap).opacity:0,hand:rect(hand),tip:tip?{x:tip.x,y:tip.y}:null,palm:palm?{x:palm.x,y:palm.y}:null,targetZ:button?getComputedStyle(button).zIndex:null,target:target?{x:target.left+target.width*(tap.dataset.simulatedTap==='escape-clear'?.8:.5),y:target.top+target.height/2}:null,transform:hand?getComputedStyle(hand).transform:null,animation:hand?getComputedStyle(hand).animationName:null,pressed:button?.dataset.demoPressed,feedback:button?getComputedStyle(button).filter:null,waves:tap?[...tap.querySelectorAll('[data-tap-wave]')].map(e=>+getComputedStyle(e).opacity):[],waveRects:tap?[...tap.querySelectorAll('[data-tap-wave]')].map(rect):[],count:s.querySelectorAll('[data-simulated-tap]').length,phoneCount:s.querySelectorAll('[data-narrative-phone]').length,phoneSame:!window.__phoneNode||window.__phoneNode===p,overflow:document.documentElement.scrollWidth>innerWidth};
})()`;
const inside=(a,b)=>a.left>=b.left-.5&&a.right<=b.right+.5&&a.top>=b.top-.5&&a.bottom<=b.bottom+.5;
const overlaps=(a,b)=>a&&b&&a.left<b.right-1&&a.right>b.left+1&&a.top<b.bottom-1&&a.bottom>b.top+1;
try{
    for(const id of gestureScenes){const scene=phoneScene(id),time=scene.end-gestureDuration+.55;
        check(`scene boundaries and reduced motion / ${id}`,gestureAt(time,true,scene)===null&&gestureAt(scene.start,false,scene)===null&&gestureAt(scene.end,false,scene)===null);
    }
    for(const [width,height] of process.env.QA_QUICK?[[1440,900],[390,844],[320,568],[740,390]]:[[1440,900],[1366,600],[1366,540],[768,1024],[390,844],[320,568],[844,390],[740,390]]){
        const label=`${width}x${height}`,sid=await h.createPage(label,{width,height,mobile:width<768||height<500,readOnly:true});
        await h.evaluate(sid,"(()=>{const s=document.querySelector('[data-narrative]');scrollTo({top:s.getBoundingClientRect().top+scrollY-document.querySelector('[data-header]').getBoundingClientRect().height-12,behavior:'instant'})})()");
        await waitUntil(()=>h.evaluate(sid,"document.querySelector('[data-narrative]').dataset.playing==='true'"),'autoplay');
        await h.evaluate(sid,"document.querySelector('[data-narrative-play]').click()");
        await seek(sid,phoneScene('whatsapp').start+.8);const initial=await h.evaluate(sid,probe);
        await h.evaluate(sid,"(()=>{window.__phoneNode=document.querySelector('[data-narrative-phone] [data-phone]');return true})()");
        for(const id of ['whatsapp','home-alert']){
            await seek(sid,phoneScene(id).start+.8);const g=await h.evaluate(sid,probe),before=baseline.find(b=>b.width===width&&b.height===height&&b.id===id);
            if(before)check(`handset and player dimensions preserved / ${label}/${id}`,Math.abs(g.phone.width-before.phone.width)<.1&&Math.abs(g.phone.height-before.phone.height)<.1&&Math.abs(g.stage.height-before.stage.height)<.1&&Math.abs(g.stage.width-before.stage.width)<.1,{before,current:g});
            check(`composition fits without overlaps / ${label}/${id}`,inside(g.phone,g.stage)&&(!g.caption||inside(g.caption,g.stage)&&g.caption.bottom<g.controls.top&&!overlaps(g.caption,g.phone))&&(!g.physical||inside(g.physical,g.stage)&&!overlaps(g.physical,g.phone)&&!overlaps(g.physical,g.caption))&&!g.overflow,g);
            if(['wide','short'].includes(g.layout)){
                const left=g.phone.left-g.stage.left,right=g.stage.right-g.copy.right,gap=g.copy.left-g.phone.right;
                check(`balanced outer margins and responsive spacing / ${label}/${id}`,Math.abs(left-right)<2&&(g.layout==='wide'?(g.physical?gap>=59&&gap<=81:gap>=63&&gap<=97):(g.physical?gap>=19&&gap<=33:gap>=23&&gap<=49)),{left,right,gap});
                const center=g.physical?(g.physical.top+g.copy.bottom)/2:(g.copy.top+g.copy.bottom)/2;
                check(`vertically centered column / ${label}/${id}`,Math.abs(center-(g.phone.top+g.phone.bottom)/2)<2,{column:center,phone:(g.phone.top+g.phone.bottom)/2});
            }
            await h.screenshot(sid,`${label}-${id}-composition.png`);
        }
        for(const id of gestureScenes){
            const scene=phoneScene(id),start=scene.end-gestureDuration;
            await seek(sid,start-.05);check(`no premature hand / ${label}/${id}`,!(await h.evaluate(sid,probe)).tap);
            await seek(sid,start+.2);check(`target highlighted before hand / ${label}/${id}`,await h.evaluate(sid,`(()=>{const tap=document.querySelector('[data-simulated-tap]');return +getComputedStyle(tap).opacity===0&&+tap.closest('button').style.getPropertyValue('--target-highlight')>.9})()`));
            await seek(sid,start+.45);const approaching=await h.evaluate(sid,probe);
            check(`smooth approach / ${label}/${id}`,approaching.tap===id&&approaching.opacity>0&&approaching.opacity<1&&Math.hypot(approaching.tip.x-approaching.target.x,approaching.tip.y-approaching.target.y)>3,approaching);
            await seek(sid,start+.8);const hover=await h.evaluate(sid,probe),expected=initial.layout==='wide'?40:initial.layout==='short'?36:28;
            check(`finger precisely on its target / ${label}/${id}`,hover.count===1&&Math.hypot(hover.tip.x-hover.target.x,hover.tip.y-hover.target.y)<.5&&Math.abs(hover.hand.width-expected)<.5&&hover.animation==='none'&&hover.phoneSame&&hover.phoneCount===1,hover);
            await seek(sid,start+1.42);const pressed=await h.evaluate(sid,probe);
            check(`press, two green waves and immediate element feedback / ${label}/${id}`,pressed.pressed==='true'&&pressed.targetZ==='11'&&pressed.waves.length===2&&pressed.waves.every(o=>o>0)&&pressed.hand.width<hover.hand.width*.93&&pressed.feedback==='brightness(1.3)'&&Math.hypot(pressed.tip.x-pressed.target.x,pressed.tip.y-pressed.target.y)<.5&&inside(pressed.hand,pressed.stage)&&pressed.hand.bottom<pressed.controls.top,pressed);
            if(id==='escape-clear'&&(width===1440||width===390)){
                const shot=await h.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false},sid);
                const pixel=await h.evaluate(sid,`(async()=>{const image=new Image();image.src='data:image/png;base64,'+${JSON.stringify(shot.data)};await image.decode();const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;const context=canvas.getContext('2d');context.drawImage(image,0,0);return [...context.getImageData(${Math.floor(pressed.palm.x)},${Math.floor(pressed.palm.y)},1,1).data]})()`);
                check(`white hand stays above the player image / ${label}`,pixel.slice(0,3).every(c=>c>245),pixel);
            }
            await sleep(160);const frozen=await h.evaluate(sid,probe);
            check(`pause freezes hand and rings / ${label}/${id}`,JSON.stringify([pressed.transform,pressed.opacity,pressed.waves,pressed.time])===JSON.stringify([frozen.transform,frozen.opacity,frozen.waves,frozen.time]));
            if(['1440x900','1366x540','390x844','320x568'].includes(label))await h.screenshot(sid,`${label}-${id}-press.png`);
            await seek(sid,start+1.73);const exit=await h.evaluate(sid,probe);
            check(`soft exit with complete rings / ${label}/${id}`,exit.opacity>0&&exit.opacity<.5&&exit.waveRects.every(r=>inside(r,exit.glass)),exit);
            await seek(sid,start+.8);const reverse=await h.evaluate(sid,probe);
            check(`reverse seek reconstructs the same hand / ${label}/${id}`,reverse.transform===hover.transform&&reverse.opacity===hover.opacity&&reverse.waves.every(o=>o===0));
            await seek(sid,scene.end+.05);const next=await h.evaluate(sid,probe);
            check(`interface responds and hand clears at transition / ${label}/${id}`,next.scene===timeline[timeline.indexOf(scene)+1].id&&!next.tap&&Math.abs(next.stage.height-initial.stage.height)<.1&&next.phoneSame,next);
        }
        const scene=phoneScene('whatsapp'),start=scene.end-gestureDuration;
        await seek(sid,start+.68);const paused=await h.evaluate(sid,probe);await h.evaluate(sid,"document.querySelector('[data-narrative-play]').click()");await waitUntil(()=>h.evaluate(sid,"!!document.querySelector('[data-simulated-tap=whatsapp][data-tap-pressed=true]')"),'gesture reaches the press pose');await h.evaluate(sid,"document.querySelector('[data-narrative-play]').click()");const resumed=await h.evaluate(sid,probe);
        check(`resume continues the gesture from the same clock / ${label}`,resumed.time>paused.time+.1&&resumed.pressed==='true',resumed);
        await h.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]},sid);
        await waitUntil(()=>h.evaluate(sid,"document.querySelector('[data-narrative]').dataset.reduced==='true'"),'motion preference');
        check(`reduced motion clears gesture and preserves content / ${label}`,!(await h.evaluate(sid,probe)).tap&&await h.evaluate(sid,"!!document.querySelector('[data-demo-occurrence-link]').textContent"));
        await h.evaluate(sid,"document.querySelector('[data-sim-replay]').click()");await waitUntil(()=>h.evaluate(sid,"document.querySelector('[data-narrative]').dataset.scene==='approach'"),'restart');
        check(`restart leaves no hand or waves / ${label}`,!(await h.evaluate(sid,probe)).tap);
        await h.send('Page.close',{},sid);
    }
    check('no browser or media errors',!h.logs.errors.length&&!h.logs.httpErrors.length,{errors:h.logs.errors,http:h.logs.httpErrors});
}catch(error){failure=error.stack;console.error(failure);}
finally{await writeFile(`${output}/report.json`,JSON.stringify({results,failure,logs:h.logs},null,2));await h.stop();}
if(failure)process.exitCode=1;

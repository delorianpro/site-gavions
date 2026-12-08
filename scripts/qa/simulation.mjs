import { writeFile } from "node:fs/promises";
import { openHarness, sleep, waitUntil } from "./browser.mjs";
import { outputDir } from "./config.mjs";
import { captions, duration, openingDuration, openingTimeline, reading, captionBeats, captionDurationFor, timeline } from "../../lib/na-pratica/timeline.ts";
const h = await openHarness(outputDir("simulation"));
const results = [];
let failed;
function check(name, pass, details) {
    results.push({ name, pass: !!pass, details });
    console.log(JSON.stringify(results.at(-1)));
    if (!pass) throw new Error(name);
}
const stateCode = `(()=>{const s=document.querySelector('[data-narrative]'),v=s.dataset.presentation==='phone'?s.querySelector('[data-event-player] video'):s.querySelector('video'),box=s.querySelector('[data-person-box]'),r=s.querySelector('[data-sim-cam]').getBoundingClientRect(),b=box?.getBoundingClientRect();return {scene:s.dataset.scene,time:+s.dataset.time,media:+s.dataset.mediaTime,loading:s.dataset.loading==='true',playing:s.dataset.playing==='true',caption:s.querySelector('[data-caption]')?.dataset.caption,phase:s.querySelector('[data-caption]')?.dataset.captionPhase,entry:Number(s.querySelector('[data-caption]')?.dataset.captionEntry??-1),visibleText:s.querySelector('[data-caption]')?.dataset.visibleText,fullText:s.querySelector('[data-caption]')?.dataset.fullText,opacity:s.querySelector('[data-caption]')?+getComputedStyle(s.querySelector('[data-caption]')).opacity:0,paused:v.paused,source:v.currentTime,rate:v.playbackRate,siren:!!s.querySelector('[data-equipment="siren"]'),light:!!s.querySelector('[data-equipment="floodlight"]'),bounds:b?{x:(b.x-r.x)/r.width,y:(b.y-r.y)/r.height,w:b.width/r.width,h:b.height/r.height}:null}})()`;
const state = sid => h.evaluate(sid, stateCode);
const enter = sid => h.evaluate(sid, "document.querySelector('[data-narrative]').scrollIntoView({block:'center',behavior:'instant'})");
const seek = async (sid, time) => { await h.evaluate(sid, `(()=>{const e=document.querySelector('[data-narrative-progress]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${time});e.dispatchEvent(new Event('input',{bubbles:true}))})()`); for(let i=0;i<60;i++){await sleep(50);if(!(await state(sid)).loading)return;}throw new Error('Seek did not settle'); };
async function pixels(session, background, foreground, boxes) {
    return h.evaluate(session, `(async()=>{
    const decode=async data=>{const img=new Image();img.src='data:image/png;base64,'+data;await img.decode();const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;const context=canvas.getContext('2d',{willReadFrequently:true});context.drawImage(img,0,0);return {width:canvas.width,height:canvas.height,data:context.getImageData(0,0,canvas.width,canvas.height).data}};
    const bg=await decode(${JSON.stringify(background)}),fg=await decode(${JSON.stringify(foreground)});
    const at=(image,x,y)=>Array.from(image.data.slice((y*image.width+x)*4,(y*image.width+x)*4+3));
    const luminance=rgb=>rgb.map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4}).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
    return ${JSON.stringify(boxes)}.map(box=>{
      if(box.x<0||box.y<0||box.x+box.w>bg.width||box.y+box.h>bg.height)throw Error('Texto fora da área amostrada');
      const ink=at(fg,Math.floor(box.probeX),Math.floor(box.probeY)),inkLum=luminance(ink);let minimum=Infinity,maximum=0,darkest,lightest;
      const left=Math.ceil(box.x+1),right=Math.max(left+1,Math.floor(box.x+box.w-1));
      for(let y=Math.ceil(box.y+1);y<Math.floor(box.y+box.h-1);y++)for(let x=left;x<right;x++){
        const color=at(bg,x,y),lum=luminance(color),ratio=(Math.max(lum,inkLum)+.05)/(Math.min(lum,inkLum)+.05);
        if(ratio<minimum){minimum=ratio;lightest=color}if(ratio>maximum){maximum=ratio;darkest=color}
      }
      return {...box,foreground:ink,backgroundAtMinimum:lightest,backgroundAtMaximum:darkest,minimum,maximum};
    });
  })()`);
}
async function contrast(session, selector = "[data-caption] p") {
    const boxes = await h.evaluate(session, `(()=>{
    const texts=[...document.querySelectorAll(${JSON.stringify(selector)})].filter(el=>{for(let node=el;node;node=node.parentElement)if(+getComputedStyle(node).opacity<.99)return false;return true});
    window.__contrastRestore=texts.map(el=>({el,style:el.getAttribute('style')}));
    // Sample the actual text runs, excluding empty paragraph space and letters
    // that have not been revealed. Balanced headings can leave wide blank areas.
    return texts.flatMap((el,index)=>{const r=el.getBoundingClientRect(),color=getComputedStyle(el).color;
      const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT),rects=[];
      while(walker.nextNode()){const node=walker.currentNode;if(!node.textContent.trim()||getComputedStyle(node.parentElement).visibility==='hidden')continue;
        const range=document.createRange();range.selectNodeContents(node);rects.push(...range.getClientRects());}
      el.style.setProperty('-webkit-text-fill-color','transparent','important');el.style.position='relative';
      return rects.map(box=>({index,tag:el.tagName,text:el.textContent,x:box.x,y:box.y,w:box.width,h:box.height,color,probeX:r.x+2,probeY:r.y+2,fontSize:parseFloat(getComputedStyle(el).fontSize)}));});
  })()`);
    try {
        const background = await h.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false }, session);
        await h.evaluate(session, `window.__contrastRestore.forEach(({el})=>{const probe=document.createElement('span');probe.setAttribute('aria-hidden','true');probe.dataset.qaProbe='';probe.style.cssText='position:absolute;left:0;top:0;width:4px;height:4px;pointer-events:none;background:'+getComputedStyle(el).color;el.append(probe)})`);
        const foreground = await h.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false }, session);
        return await pixels(session, background.data, foreground.data, boxes);
    }
    finally {
        await h.evaluate(session, `window.__contrastRestore.forEach(({el,style})=>{el.querySelector('[data-qa-probe]')?.remove();if(style===null)el.removeAttribute('style');else el.setAttribute('style',style)});delete window.__contrastRestore`);
    }
}
try {
    check("separate title and phrase reading times", captions.every(c => c.end-c.start>=captionDurationFor(c.id)-.001));
    check("institutional ending follows protection", timeline.at(-1).id === "signature" && timeline.find(t=>t.id==="closing-detection").start===timeline.find(t=>t.id==="protected").end);
    for (const width of [1440, 768, 390, 320]) {
        const sid = await h.createPage(`static-${width}`, { width, height: 1000, reduced: true, readOnly: true });
        await enter(sid);
        await waitUntil(async()=>{const s=await state(sid);return !s.loading&&s.media>=1.5&&s.caption==="detection"},"initial reduced-motion frame");
        const detected = await state(sid);
        check(`reduced-motion still / ${width}`, detected.scene === "detection" && !detected.playing && detected.paused && detected.caption === "detection", detected);
        check(`normalized tracking / ${width}`, detected.bounds && Math.abs(detected.bounds.x - 404 / 1280) < .003 && Math.abs(detected.bounds.y - 286 / 720) < .003 && Math.abs(detected.bounds.h - 414 / 720) < .003, detected.bounds);
        check(`uncropped 16:9 and no overflow / ${width}`, await h.evaluate(sid, `(()=>{const v=document.querySelector('#simulacao video'),r=v.getBoundingClientRect();return Math.abs(r.width/r.height-16/9)<.01&&getComputedStyle(v).objectFit==='contain'&&document.documentElement.scrollWidth<=innerWidth})()`));
        await h.screenshot(sid, `${width}-detection.png`);
        const samples = captions.filter(c => c.start < openingDuration).flatMap(c => captionBeats(c.id).map(b=>[c.start+b.start+(b.kind==='title'?reading.fadeIn+b.hold/2:b.typingDuration+.05),c.id,b.kind,b.index]));
        for (const [time, caption, phase, entry] of samples) {
            await seek(sid, time);
            await sleep(200);
            const s = await state(sid);
            check(`seek and caption ${caption} / ${width}`, s.caption === caption && s.phase===phase && s.entry===entry && s.media <= 4.25 && !s.playing, s);
            if (caption === "siren") check(`siren waves and floodlight precede the siren caption / ${width}`, s.siren && s.light && s.media>=91/24, s);
            else if (caption !== "detection") check(`both devices active / ${width}`, s.siren && s.light, s);
            await h.screenshot(sid, `${width}-${caption}-${entry}.png`);
            const colors = await contrast(sid);
            check(`raster text contrast / ${width}/${caption}/${entry}`, colors.length > 0 && colors.every(c => c.minimum >= (phase==='title'&&c.fontSize>=24?3:4.5)), colors.map(c => ({ text: c.text, minimum: c.minimum, required:phase==='title'&&c.fontSize>=24?3:4.5 })));
            if(phase==='detail') {
                check(`description font >= 16px / ${width}/${caption}/${entry}`, await h.evaluate(sid, `parseFloat(getComputedStyle(document.querySelector('[data-caption] p')).fontSize)>=16`));
                check(`parallel notice is absent from individual captions / ${width}/${caption}/${entry}`, await h.evaluate(sid, `!document.querySelector('[data-caption]').textContent.includes('Pausas e câmera lenta')`));
            } else check(`title appears alone / ${width}/${caption}`,await h.evaluate(sid,"document.querySelector('[data-caption]').querySelectorAll('p').length===1"));
            // Copy must fit without covering the person, tracking, siren or floodlight.
            const text = await h.evaluate(sid, `(()=>{const s=document.querySelector('[data-narrative]').getBoundingClientRect(),c=document.querySelector('[data-caption]').getBoundingClientRect(),b=document.querySelector('[data-person-box]').getBoundingClientRect();const p=document.querySelector('[data-sim-cam]').getBoundingClientRect(),equipment=[[225,222,325,322],[1160,158,1250,258]].map(([l,t,r,b])=>({left:p.left+l/1280*p.width,right:p.left+r/1280*p.width,top:p.top+t/720*p.height,bottom:p.top+b/720*p.height}));return {inside:c.left>=s.left&&c.right<=s.right&&c.bottom<=s.bottom,overlap:[b,...equipment].some(box=>c.left<box.right&&c.right>box.left&&c.top<box.bottom&&c.bottom>box.top)}})()`);
            check(`caption legibility area / ${width}/${caption}`, text.inside && !text.overlap, text);
        }
        await h.send("Page.close", {}, sid);
    }
    for (const fallback of process.env.QA_STATIC_ONLY ? [] : [false, true]) {
        const sid = await h.createPage(`playback-${fallback}`, { readOnly: true, extraInit: fallback ? "HTMLVideoElement.prototype.requestVideoFrameCallback=undefined;" : "" });
        check(`offscreen idle / fallback ${fallback}`, !(await state(sid)).playing && (await state(sid)).time === 0, await state(sid));
        await enter(sid);
        await sleep(700);
        check(`muted autoplay / fallback ${fallback}`, (await state(sid)).playing && await h.evaluate(sid, "document.querySelector('#simulacao video').muted"), await state(sid));
        await h.send("Performance.enable",{},sid);
        const beforeMetrics = await h.send("Performance.getMetrics",{},sid);
        const samples = [];
        // A complete real-time playback exercises frame-driven transitions and holds.
        for (let i = 0; i < Math.ceil((duration + 5) / .24); i++) {
            await sleep(240);
            samples.push({ ...await state(sid), observedAt: Date.now() });
            if (samples.at(-1).time >= duration - .001 && !samples.at(-1).playing) break;
        }
        const afterMetrics=await h.send("Performance.getMetrics",{},sid);
        const metric=name=>afterMetrics.metrics.find(m=>m.name===name).value-beforeMetrics.metrics.find(m=>m.name===name).value;
        const quality=await h.evaluate(sid,"[...document.querySelectorAll('#simulacao video')].map(v=>{const q=v.getVideoPlaybackQuality();return{frames:q.totalVideoFrames,dropped:q.droppedVideoFrames}})");
        results.push({name:`performance / fallback ${fallback}`,pass:true,details:{scriptSeconds:metric('ScriptDuration'),taskSeconds:metric('TaskDuration'),quality}});
        check(`narrative completes / fallback ${fallback}`, samples.at(-1).time >= duration - .001 && !samples.at(-1).playing && samples.at(-1).paused, samples.at(-1));
        check(`all initial scenes / fallback ${fallback}`, timeline.slice(1).every(scene => samples.some(s => s.scene === scene.id)), [...new Set(samples.map(s => s.scene))]);
        check(`captions and actual device frames / fallback ${fallback}`, ["detection", "siren", "floodlight", "active"].every(id => samples.some(s => s.caption === id)) && samples.every(s => !s.light || s.media >= 83 / 24 - .001) && samples.every(s => s.scene !== "escape" || s.source < 83/24) && samples.filter(s => openingTimeline.some(t => t.id === s.scene)).every(s => s.source < 4.292), samples.map(s => ({ t: s.time, source: s.source, caption: s.caption })));
        for (const id of ["detection", "siren", "floodlight"]) {
            for(const beat of captionBeats(id).filter((beat,index,beats)=>beat.kind==='title'||index===beats.length-1)) {
                const full=samples.filter(s=>s.caption===id&&s.entry===beat.index&&s.opacity>=.999&&s.visibleText===s.fullText);
                const visible=full.length>1?(full.at(-1).observedAt-full[0].observedAt)/1000:0;
                check(`complete phrase reading time / ${fallback}/${id}/${beat.index}`,visible>=beat.hold-.65&&visible<=beat.hold+.65,{sampledSeconds:visible,minimumHold:beat.hold});
            }
        }
        await h.evaluate(sid, "document.querySelector('[data-sim-replay]').click()");
        await sleep(700);
        check(`restart / fallback ${fallback}`, (await state(sid)).scene === "approach" && (await state(sid)).time < 1, await state(sid));
        await h.evaluate(sid, "document.querySelector('[data-narrative-play]').click()");
        const paused = await state(sid);
        await sleep(400);
        check(`manual pause / fallback ${fallback}`, !(await state(sid)).playing && (await state(sid)).time === paused.time, await state(sid));
        await h.evaluate(sid, "scrollTo({top:0,behavior:'instant'})");
        await sleep(200);
        await enter(sid);
        await sleep(250);
        check(`manual pause survives visibility / fallback ${fallback}`, !(await state(sid)).playing, await state(sid));
        await h.evaluate(sid, "document.querySelector('[data-narrative-play]').click()");
        await sleep(500);
        await h.evaluate(sid, "scrollTo({top:0,behavior:'instant'})");
        await sleep(200);
        const hidden = await state(sid);
        await sleep(400);
        check(`offscreen freezes story / fallback ${fallback}`, !hidden.playing && hidden.paused && (await state(sid)).time === hidden.time, hidden);
        await enter(sid);
        for (let i = 0; i < 60 && !(await state(sid)).playing; i++) await sleep(50);
        check(`synchronized resume / fallback ${fallback}`, (await state(sid)).playing && (await state(sid)).time >= hidden.time, await state(sid));
        await h.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] }, sid);
        await sleep(200);
        check(`live motion preference pauses / fallback ${fallback}`, !(await state(sid)).playing && (await state(sid)).paused, await state(sid));
        await h.send("Page.close", {}, sid);
    }
    const unsupported = await h.createPage("no-observer", { noObserver: true, readOnly: true });
    await enter(unsupported); await sleep(700);
    check("visibility fallback", (await state(unsupported)).playing, await state(unsupported));
    await h.send("Page.close", {}, unsupported);
    const noJs = await h.createPage("no-js", { jsDisabled: true, width: 390, readOnly: true });
    check("no-JS description, poster and disabled controls", await h.evaluate(noJs, "!!document.querySelector('#practice-description').textContent&&!!document.querySelector('#simulacao video').poster&&document.querySelector('[data-narrative-play]').disabled"));
    check("no browser errors", !h.logs.errors.length && !h.logs.httpErrors.length && !h.logs.console.some(e => e.type === "error"), { errors: h.logs.errors, http: h.logs.httpErrors, console: h.logs.console });
} catch (error) { failed = String(error); }
finally {
    await writeFile(h.output + "/report.json", JSON.stringify({ results, failed, logs: h.logs }, null, 2));
    await h.stop();
}
console.log(JSON.stringify({ output: h.output, checks: results.length, failed }));
if (failed) process.exitCode = 1;

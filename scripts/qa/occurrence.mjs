import { writeFile, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { openHarness, sleep } from "./browser.mjs";
import { outputDir } from "./config.mjs";
import { phoneScene, timeline, media, openingTimeline, sourceEvents, duration, flowEvidence } from "../../lib/na-pratica/timeline.ts";
const h = await openHarness(outputDir("occurrence"));
const results = [];
let failed;
const require = createRequire(import.meta.url);
const axe = await readFile(require.resolve("axe-core/axe.min.js"), "utf8");
function check(name, pass, details) {
    results.push({ name, pass: !!pass, details }); console.log(JSON.stringify(results.at(-1)));
    if (!pass) throw new Error(name);
}
async function wait(sid, expression) {
    for (let i = 0; i < 100; i++) { if (await h.evaluate(sid, expression)) return; await sleep(40); }
    throw new Error("Estado não estabilizou: " + expression);
}
async function seek(sid, scene, offset = .8) {
    const value = phoneScene(scene).start + offset;
    await h.evaluate(sid, `(()=>{const e=document.querySelector('[data-narrative-progress]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${value});e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
    await wait(sid, `document.querySelector('[data-narrative]').dataset.scene==='${scene}'&&document.querySelector('[data-narrative]').dataset.loading==='false'`);
}
const layoutCode = `(()=>{const frame=document.querySelector('[data-narrative-phone] [data-phone]'),screen=frame.firstElementChild,r=frame.getBoundingClientRect(),app=screen.querySelector('[data-occurrence-home]'),player=screen.querySelector('[data-event-player]');return {overflow:document.documentElement.scrollWidth>innerWidth,frame:r.toJSON(),homeFits:app.hidden||app.scrollHeight<=app.clientHeight+1,playerFits:player.scrollHeight<=player.clientHeight+1,mode:document.querySelector('[data-narrative-phone]').dataset.mode}})()`;
const downloads = `window.__downloads=[];const qaAnchorClick=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){if(this.download){window.__downloads.push({download:this.download,href:this.href});return}return qaAnchorClick.call(this)};document.addEventListener('click',e=>{const a=e.target.closest?.('a[download]');if(a){e.preventDefault();window.__downloads.push({download:a.download,href:a.href})}},true);window.__vibrations=0;navigator.vibrate=()=>{window.__vibrations++;return true};`;
try {
    check("confirmed flow and native destination reserved", flowEvidence.whatsappDestination === "home-alert" && flowEvidence.silenceProcedureVerified && flowEvidence.nativeDestination === "unconfirmed");
    check("WhatsApp opens home before the occurrence player", phoneScene("whatsapp").end <= phoneScene("home-entry").start && phoneScene("home-entry").end <= phoneScene("playback").start);
    check("escape cut remains exclusive at frame 83", phoneScene("escape").out === 83/24 && timeline.at(-1).id === "signature" && phoneScene("protected").end === phoneScene("closing-detection").start && openingTimeline[0].end === sourceEvents.detection && openingTimeline.find(s=>s.id==="reaction-lights").out === sourceEvents.cut);
    for (const [width,height] of process.env.QA_QUICK?[[1440,900],[390,844],[320,568]]:[[1440,1000],[1080,1000],[768,1000],[390,844],[320,568]]) {
        const sid = await h.createPage(`phone-${width}`, { width, height, mobile: width<641, reduced: true, readOnly: true, extraInit: downloads });
        await h.evaluate(sid, "document.querySelector('[data-narrative]').scrollIntoView({block:'center',behavior:'instant'})");
        await sleep(300);
        await seek(sid,"notification");
        check(`elapsed control supports minutes / ${width}`, await h.evaluate(sid,`document.querySelector('[data-narrative-progress]').nextElementSibling.textContent.includes('/ ${Math.floor(duration/60)}:${String(Math.floor(duration)%60).padStart(2,"0")}')`));
        await h.evaluate(sid,"document.querySelector('[data-narrative-phone] [data-phone]').scrollIntoView({block:'center',behavior:'instant'})");
        check(`native message and no unconfirmed destination / ${width}`, await h.evaluate(sid, `(()=>{const n=document.querySelector('[data-native-notification]');return n.tagName==='DIV'&&!n.querySelector('a,button')&&n.textContent.includes('GAVIONS · AGORA')&&n.textContent.includes('Pessoa detectada na Entrada principal')&&n.textContent.includes('Galpão Central · toque para ver o vídeo')})()`));
        await h.screenshot(sid,`${width}-notification.png`);
        await seek(sid,"whatsapp");
        check(`WhatsApp data and own occurrence photo / ${width}`, await h.evaluate(sid, `(()=>{const p=document.querySelector('[data-whatsapp-message]');return ['ALERTA DE DETECÇÃO','Galpão Central','Entrada principal','02:14','Acessar ocorrência'].every(t=>p.textContent.includes(t))&&document.querySelector('img[alt^="Pessoa no portão"]').currentSrc.endsWith('${media.photo}')})()`));
        await h.screenshot(sid,`${width}-whatsapp.png`);
        await h.evaluate(sid,"document.querySelector('[data-demo-occurrence-link]').click()");
        await wait(sid,"document.querySelector('[data-narrative]').dataset.scene==='home-entry'&&document.querySelector('[data-narrative]').dataset.loading==='false'");
        check(`WhatsApp link goes to home in alert / ${width}`, await h.evaluate(sid,"document.querySelector('[data-occurrence-home]').dataset.sirenActive==='true'&&document.querySelector('[data-occurrence-home]').dataset.lightsOn==='true'"));
        const geometry = await h.evaluate(sid, layoutCode);
        check(`phone home fits and no horizontal overflow / ${width}`, geometry.homeFits && !geometry.overflow, geometry);
        await h.screenshot(sid,`${width}-home-active.png`);
        await h.evaluate(sid,"document.querySelector('[data-open-occurrence]').click()");
        await wait(sid,"document.querySelector('[data-narrative]').dataset.scene==='playback'&&document.querySelector('[data-narrative]').dataset.loading==='false'");
        check(`keyboard focus follows the occurrence / ${width}`, await h.evaluate(sid,"document.activeElement.getAttribute('aria-label')==='Reproduzir vídeo da ocorrência'"));
        check(`last alert opens player / ${width}`, await h.evaluate(sid,"document.querySelector('[data-event-player]').dataset.visible==='true'&&Math.abs(document.querySelector('[data-event-player] video').currentTime-4.25)<.001"));
        check(`required player controls / ${width}`, await h.evaluate(sid, `(()=>{const p=document.querySelector('[data-event-player]');return ['Pessoa detectada','Entrada principal','02:14','Ver ao vivo','Baixar','Alerta','Movimento'].every(t=>p.textContent.includes(t))&&p.querySelectorAll('button').length===7&&!!p.querySelector('input[type=range]')})()`));
        check(`player fits / ${width}`, (await h.evaluate(sid,layoutCode)).playerFits);
        const alertTimeline=await h.evaluate(sid,`(()=>{const svg=document.querySelector('[data-timeline-needle]').ownerSVGElement,n=svg.querySelector('[data-timeline-needle]'),line=n.querySelector('path'),alert=svg.querySelector('[data-timeline-alerts] rect'),tick=svg.querySelector('[data-timeline-tick="02:14"] path');return {y:line.getPointAtLength(0).y+n.transform.baseVal.consolidate().matrix.f,center:alert.y.baseVal.value+alert.height.baseVal.value/2,tick:tick.getPointAtLength(0).y,text:n.querySelector('text').textContent}})()`);
        check(`needle, scale and first alert agree at 02:14 / ${width}`,Math.abs(alertTimeline.y-alertTimeline.center)<.01&&Math.abs(alertTimeline.y-alertTimeline.tick)<.01&&alertTimeline.text==='02:14:00',alertTimeline);

        await h.screenshot(sid,`${width}-player.png`);
        await h.evaluate(sid,"document.querySelector('[data-event-player] a[download]').click();document.querySelector('[aria-label=\"Capturar imagem da ocorrência\"]').click()");
        check(`local MP4 and PNG capture / ${width}`, await h.evaluate(sid, `window.__downloads.length===2&&window.__downloads[0].href.endsWith('${media.export}')&&window.__downloads[1].href.startsWith('data:image/png')`));
        await seek(sid,"home-alert");
        await h.evaluate(sid,"[...document.querySelectorAll('[data-occurrence-home] button')].find(b=>b.textContent.includes('Silenciar alerta')).click()");
        await wait(sid,"document.querySelector('[data-narrative]').dataset.scene==='alert-closed'&&document.querySelector('[data-narrative]').dataset.loading==='false'");
        check(`keyboard focus remains on equipment control / ${width}`, await h.evaluate(sid,"document.activeElement===document.querySelector('[data-lights-control]')"));
        check(`silence keeps protection and lights on without confirmation / ${width}`, await h.evaluate(sid, `(()=>{const a=document.querySelector('[data-occurrence-home]');return a.dataset.sirenActive==='false'&&a.dataset.lightsOn==='true'&&!!a.querySelector('[data-protection-card]')&&a.textContent.includes('Automático')&&!document.querySelector('#simulacao [role=dialog]')&&document.querySelector('[data-physical-state] img').currentSrc.endsWith('${media.closedPreview}')})()`));
        await h.screenshot(sid,`${width}-silenced.png`);
        await h.evaluate(sid,"document.querySelector('[data-lights-control]').click()");
        await wait(sid,"document.querySelector('[data-narrative]').dataset.scene==='protected'&&document.querySelector('[data-narrative]').dataset.loading==='false'");
        check(`lights off keeps green protection / ${width}`, await h.evaluate(sid, `(()=>{const a=document.querySelector('[data-occurrence-home]');return a.dataset.sirenActive==='false'&&a.dataset.lightsOn==='false'&&!!a.querySelector('[data-protection-card]')&&document.querySelector('[data-physical-state] img').currentSrc.endsWith('${media.poster}')})()`));
        check(`app still fits after state changes / ${width}`, (await h.evaluate(sid,layoutCode)).homeFits);
        await h.screenshot(sid,`${width}-protected.png`);
        check(`no private or external links / ${width}`, await h.evaluate(sid, "[...document.querySelectorAll('#simulacao a')].every(a=>a.hasAttribute('download')&&new URL(a.href).origin===location.origin)&&window.__vibrations===0"));
        if(!process.env.QA_QUICK)await h.evaluate(sid,axe);
        for(const id of process.env.QA_QUICK?[]:["notification","whatsapp","playback","home-alert","protected"]) {
            await seek(sid,id);
            const audit = await h.evaluate(sid,"axe.run(document.querySelector('#simulacao'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}}).then(r=>({violations:r.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})),incomplete:r.incomplete.map(v=>({id:v.id,count:v.nodes.length}))}))");
            check(`accessibility / ${width}/${id}`, !audit.violations.length,audit);
        }
        await h.send("Page.close",{},sid);
    }
    for (const width of process.env.QA_QUICK?[]:[1440,390]) {
        const shift = await h.createPage(`tour-after-phone-${width}`,{width,height:1000,mobile:width<641,readOnly:true});
        await seek(shift,"protected"); await sleep(250);
        await h.evaluate(shift,"document.querySelector('#t-cameras').click()");
        const tourPositionCode = `(()=>{const r=document.querySelector('[data-app-tour]'),b=r.getBoundingClientRect(),stage=r.firstElementChild,start=b.top+scrollY,header=document.querySelector('[data-header]').getBoundingClientRect().height;const expected=start-(innerWidth>=700?header:0)+1.5*(b.height-stage.getBoundingClientRect().height)/5;return {active:r.dataset.activeStep,y:scrollY,expected,error:Math.abs(scrollY-expected)}})()`;
        await wait(shift,`(()=>{const position=${tourPositionCode};return position.active==='cameras'&&position.error<3})()`);
        const position=await h.evaluate(shift,tourPositionCode);
        check(`tour recalculates after cinematic height changes / ${width}`,position.active==='cameras'&&position.error<3,position);
        await h.send("Page.close",{},shift);
    }
    const holding = await h.createPage("phone-visibility",{readOnly:true});
    await seek(holding,"whatsapp");
    await h.evaluate(holding,"document.querySelector('[data-narrative-phone] [data-phone]').scrollIntoView({block:'center',behavior:'instant'})");
    await wait(holding,"document.querySelector('[data-narrative]').dataset.playing==='true'");
    await h.evaluate(holding,"scrollTo({top:0,behavior:'instant'})");
    await wait(holding,"document.querySelector('[data-narrative]').dataset.playing==='false'");
    const heldTime=await h.evaluate(holding,"document.querySelector('[data-narrative]').dataset.time");await sleep(350);
    check("phone reading clock pauses offscreen",await h.evaluate(holding,`document.querySelector('[data-narrative]').dataset.time==='${heldTime}'`));
    await h.evaluate(holding,"document.querySelector('[data-narrative-phone] [data-phone]').scrollIntoView({block:'center',behavior:'instant'})");
    await wait(holding,"document.querySelector('[data-narrative]').dataset.playing==='true'");
    check("phone reading clock resumes in sync",await h.evaluate(holding,`+document.querySelector('[data-narrative]').dataset.time>=${heldTime}`));
    await h.evaluate(holding,"Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'hidden'});document.dispatchEvent(new Event('visibilitychange'))");
    const hiddenTime=await h.evaluate(holding,"document.querySelector('[data-narrative]').dataset.time");await sleep(300);
    check("hidden document freezes interface animation",await h.evaluate(holding,`document.querySelector('[data-narrative]').dataset.playing==='false'&&document.querySelector('[data-narrative]').dataset.time==='${hiddenTime}'`));
    await h.evaluate(holding,"Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'visible'});document.dispatchEvent(new Event('visibilitychange'))");
    await wait(holding,"document.querySelector('[data-narrative]').dataset.playing==='true'");
    await h.send("Page.close",{},holding);
    const sid = await h.createPage("player-runtime",{readOnly:true,extraInit:downloads});
    await seek(sid,"playback");
    await h.evaluate(sid,"document.querySelector('[data-narrative-phone] [data-phone]').scrollIntoView({block:'center',behavior:'instant'})");
    // User gesture starts the safe escape clip through the same narrative controller.
    await h.evaluate(sid,"document.querySelector('[aria-label=\"Reproduzir vídeo da ocorrência\"]').click()");
    await wait(sid,"document.querySelector('[data-narrative]').dataset.scene==='escape'&&document.querySelector('[data-narrative]').dataset.playing==='true'");
    await sleep(700);
    check("one active video and centralized media progress",await h.evaluate(sid,"[...document.querySelectorAll('#simulacao video')].filter(v=>!v.paused).length===1&&document.querySelector('[data-event-player] video').currentTime>0"));
    await h.evaluate(sid,"document.querySelector('[aria-label=\"Pausar vídeo da ocorrência\"]').click()");
    const frozen=await h.evaluate(sid,"+document.querySelector('[data-narrative]').dataset.time");await sleep(300);
    check("inner pause stops the whole narrative",await h.evaluate(sid,`document.querySelector('[data-narrative]').dataset.playing==='false'&&+document.querySelector('[data-narrative]').dataset.time===${frozen}&&[...document.querySelectorAll('#simulacao video')].every(v=>v.paused)`));
    await h.evaluate(sid,"(()=>{const e=document.querySelector('[data-event-player] input[type=range]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,2.5);e.dispatchEvent(new Event('input',{bubbles:true}))})()");
    await wait(sid,"document.querySelector('[data-narrative]').dataset.loading==='false'");
    check("needle advances by seconds on the minute scale",await h.evaluate(sid,"(()=>{const s=document.querySelector('[data-narrative]'),n=s.querySelector('[data-timeline-needle]'),elapsed=+s.dataset.mediaTime,y=n.querySelector('path').getPointAtLength(0).y+n.transform.baseVal.consolidate().matrix.f;return Math.abs(elapsed-2.5)<.05&&Math.abs(y-(132.5-elapsed*43/120))<.01&&n.querySelector('text').textContent==='02:14:02'&&y>121&&y<144})()"));
    await h.evaluate(sid,"document.querySelector('[aria-label^=\"Velocidade do vídeo\"]').click()");
    check("speed belongs to the controller",await h.evaluate(sid,"document.querySelector('[data-event-player] video').playbackRate===1.5"));
    await h.evaluate(sid,"document.querySelector('[aria-label=\"Ativar áudio do vídeo demonstrativo\"]').click()");
    check("audio control reflects real silent sample",await h.evaluate(sid,"!document.querySelector('[data-event-player] video').muted&&document.querySelector('[role=status]').textContent.includes('áudio')"));
    // Fullscreen uses real CDP pointer input to supply browser user activation.
    await h.evaluate(sid,"document.querySelector('[aria-label=\"Tela cheia do player demonstrativo\"]').scrollIntoView({block:'center',behavior:'instant'})");
    const point=await h.evaluate(sid,"(()=>{const r=document.querySelector('[aria-label=\"Tela cheia do player demonstrativo\"]').getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()");
    await h.send("Input.dispatchMouseEvent",{type:"mousePressed",button:"left",clickCount:1,...point},sid);await h.send("Input.dispatchMouseEvent",{type:"mouseReleased",button:"left",clickCount:1,...point},sid);await sleep(150);
    check("fullscreen remains inside the demo",await h.evaluate(sid,"document.fullscreenElement===document.querySelector('[data-event-player]')"));await h.evaluate(sid,"document.exitFullscreen()");
    await h.evaluate(sid,"document.querySelector('[data-sim-replay]').click()");
    await wait(sid,"document.querySelector('[data-narrative]').dataset.scene==='approach'&&document.querySelector('[data-narrative]').dataset.loading==='false'");
    check("restart resets the original surface",await h.evaluate(sid,"document.querySelector('[data-sim-cam]>video').muted&&document.querySelector('[data-event-player] video').paused&&+document.querySelector('[data-narrative]').dataset.time<1"));
    const exported=await h.evaluate(sid,`(async()=>{const v=document.createElement('video');v.src='${media.export}';v.preload='metadata';await new Promise((r,j)=>{v.onloadedmetadata=r;v.onerror=j});return{duration:v.duration,width:v.videoWidth,height:v.videoHeight}})()`);
    check("download is a real MP4 of the safe excerpts",exported.duration>7&&exported.duration<9&&exported.width===1280&&exported.height===720,exported);
    check("no runtime errors or failed local assets",!h.logs.errors.length&&!h.logs.httpErrors.length&&!h.logs.console.some(c=>c.type==='error'),{errors:h.logs.errors,http:h.logs.httpErrors,console:h.logs.console});
} catch(error) {failed=String(error);}
finally { await writeFile(h.output+"/report.json",JSON.stringify({results,failed,logs:h.logs},null,2));await h.stop(); }
console.log(JSON.stringify({output:h.output,checks:results.length,failed}));if(failed)process.exitCode=1;

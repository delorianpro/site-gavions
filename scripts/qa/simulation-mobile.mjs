import { readFile, writeFile } from 'node:fs/promises';
import { openHarness, sleep, waitUntil } from './browser.mjs';
import { outputDir } from './config.mjs';
import { captions, duration, phoneScene, signatureTiming, timeline } from '../../lib/na-pratica/timeline.ts';

const output = outputDir('simulation-mobile'), h = await openHarness(output), results = [];
const baseline = process.env.QA_MOBILE_BASELINE_DIR ? JSON.parse(await readFile(`${process.env.QA_MOBILE_BASELINE_DIR}/report.json`, 'utf8')) : null;
let failure;
function check(name, pass, details) {
  results.push({ name, pass: !!pass, details });
  console.log(JSON.stringify(results.at(-1)));
  if (!pass) throw Error(name);
}
async function seek(sid, time) {
  await h.evaluate(sid, `(()=>{const e=document.querySelector('[data-narrative-progress]');e.step='any';Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${time});e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  await waitUntil(() => h.evaluate(sid, "document.querySelector('[data-narrative]').dataset.loading==='false'"), 'presented frame');
  await h.evaluate(sid, 'new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
}
async function touch(sid, selector) {
  const point = await h.evaluate(sid, `(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  await h.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...point, id: 1 }] }, sid);
  await h.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }, sid);
  await h.evaluate(sid, 'new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
}
const probe = `(()=>{const s=document.querySelector('[data-narrative]'),r=e=>e?.getBoundingClientRect().toJSON(),phone=s.querySelector('[data-narrative-phone] [data-phone]'),a=s.querySelector('[data-occurrence-home]'),copy=s.querySelector('[class*=captionArea]');return{time:+s.dataset.time,playing:s.dataset.playing==='true',stage:r(s),camera:r(s.querySelector('[data-sim-cam]')),video:r(s.querySelector('[data-sim-cam] video')),tracking:r(s.querySelector('[data-person-box]')),phone:r(phone),physical:r(s.querySelector('[data-physical-state]')),controls:r(s.querySelector('[data-narrative-play]').parentElement),texts:[...copy.querySelectorAll('p')].map(r),focus:r(s.querySelector('[data-message-focus]')),progress:s.querySelector('[data-message-focus]')?.dataset.focusProgress,lights:a.dataset.lightsOn,phoneCount:s.querySelectorAll('[data-narrative-phone]').length,homeFits:a.hidden||a.scrollHeight<=a.clientHeight+1,overflow:document.documentElement.scrollWidth>innerWidth,header:getComputedStyle(document.querySelector('[data-header]')).visibility}})()`;
const inside = (a, b) => a && b && a.left >= b.left - 1 && a.right <= b.right + 1 && a.top >= b.top - 1 && a.bottom <= b.bottom + 1;
const overlap = (a, b) => a && b && a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
const equal = (a, b) => ['x', 'y', 'width', 'height'].every(key => Math.abs(a[key] - b[key]) < .2);
const scroll = "(()=>{const s=document.querySelector('[data-narrative]');scrollTo({top:s.getBoundingClientRect().top+scrollY-12,behavior:'instant'})})()";
const times = [
  ...['detection', 'siren', 'floodlight'].map(id => [id, captions.find(c => c.id === id).start + .8]),
  ['parallel', timeline.find(s => s.id === 'parallel').start + 1.2],
  ...['notification', 'whatsapp', 'home-alert', 'playback', 'escape', 'alert-closed', 'protected'].map(id => [id, phoneScene(id).start + .8]),
];
try {
  check('timeline ends at the completed signature entrance', Math.abs(duration-phoneScene('signature').start-signatureTiming.response-signatureTiming.fade)<1e-8, { duration });
  for (const [width, height] of process.env.QA_RUNTIME_ONLY ? [] : [[320,568],[360,640],[375,667],[390,844],[414,896],[430,932],[390,700]]) {
    const label = `${width}x${height}`, sid = await h.createPage(label, { width, height, mobile: true, reduced: true, readOnly: true });
    await h.evaluate(sid, scroll); await sleep(300);
    const initial = await h.evaluate(sid, probe);
    check(`immersive player fits viewport / ${label}`, initial.header === 'hidden' && initial.stage.top >= 0 && initial.stage.bottom <= height && !initial.overflow, initial);
    for (const [id, time] of times) {
      await seek(sid, time); const g = await h.evaluate(sid, probe);
      check(`stable page, centered readable captions / ${label}/${id}`, equal(g.stage, initial.stage) && equal(g.controls, initial.controls) && g.texts.every(r => inside(r, g.stage) && r.bottom < g.controls.top) && !g.overflow, g);
      if (['detection','siren','floodlight','parallel'].includes(id)) {
        check(`camera clears text / ${label}/${id}`, inside(g.camera,g.stage) && g.texts.every(r => !overlap(r,g.camera)),g);
        if (id === 'detection') check(`person and tracking remain complete / ${label}`, inside(g.tracking,g.camera),g);
        const points = id === 'parallel' ? [[275/1280,272/720],[1205/1280,208/720],[.55,.65]] : id === 'siren' ? [[275/1280,272/720]] : id === 'floodlight' ? [[1205/1280,208/720]] : [];
        check(`framing preserves the narrated subjects / ${label}/${id}`, points.every(([x,y]) => { const p={x:g.video.left+x*g.video.width,y:g.video.top+y*g.video.height};return p.x>=g.camera.left&&p.x<=g.camera.right&&p.y>=g.camera.top&&p.y<=g.camera.bottom; }),g);
      } else {
        check(`complete larger handset and untouched app / ${label}/${id}`, inside(g.phone,g.stage) && g.phone.bottom < g.controls.top && Math.abs(g.phone.width/g.phone.height-360/756)<.001 && g.phoneCount===1 && g.homeFits && g.texts.every(r=>!overlap(r,g.phone)),g);
        if(g.physical)check(`PiP is full 16:9 and clears every control / ${label}/${id}`,inside(g.physical,g.stage)&&!overlap(g.phone,g.physical)&&g.physical.bottom<g.controls.top&&Math.abs(g.physical.width/g.physical.height-16/9)<.02&&g.texts.every(r=>!overlap(r,g.physical)),g);
        const old=baseline?.poses.find(p=>p.label===label&&p.id===id);
        if(old)check(`handset grows without shrinking its interface / ${label}/${id}`,g.phone.width>old.phone.width*1.25,{before:old.phone,after:g.phone});
      }
      if(['detection','parallel','home-alert','playback','protected'].includes(id))await h.screenshot(sid,`${label}-${id}.png`);
    }
    for (const [id, offset] of [['notification',3.6],['whatsapp',4.5]]) {
      await seek(sid,phoneScene(id).start+offset);const g=await h.evaluate(sid,probe);
      check(`shared message fits above controls / ${label}/${id}`,g.progress==='1.0000'&&inside(g.focus,g.stage)&&g.focus.bottom<g.controls.top,g);
      await sleep(100);check(`pause freezes shared element / ${label}/${id}`,equal((await h.evaluate(sid,probe)).focus,g.focus));
      await h.screenshot(sid,`${label}-${id}-expanded.png`);
    }
    await seek(sid,phoneScene('protected').start+.2);
    for(const on of [true,false,true,false]){await touch(sid,'[data-lights-control]');check(`real touch toggles lights ${on} / ${label}`,(await h.evaluate(sid,probe)).lights===String(on));}
    await seek(sid,phoneScene('home-entry').start+.2);await touch(sid,'[data-open-occurrence]');
    await waitUntil(()=>h.evaluate(sid,"document.querySelector('[data-narrative]').dataset.scene==='playback'"),'touch opens occurrence');
    check(`main controls remain touch targets / ${label}`,await h.evaluate(sid,"[...document.querySelector('[data-narrative-play]').parentElement.querySelectorAll('button')].every(e=>{const r=e.getBoundingClientRect();return r.width>=44&&r.height>=44})"));
    if(width===320||width===390&&height===844){
      await touch(sid,'[data-phone-expand]');await waitUntil(()=>h.evaluate(sid,"document.fullscreenElement===document.querySelector('[data-phone-fit]')"),'full phone');
      check(`fullscreen preserves one complete app / ${label}`,await h.evaluate(sid,"(()=>{const r=document.querySelector('[data-narrative-phone] [data-phone]').getBoundingClientRect();return r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight&&document.querySelectorAll('[data-narrative-phone]').length===1})()"));
      await h.evaluate(sid,'document.exitFullscreen()');await waitUntil(()=>h.evaluate(sid,'!document.fullscreenElement'),'exit fullscreen');await sleep(100);
      check(`fullscreen restores composition / ${label}`,equal((await h.evaluate(sid,probe)).stage,initial.stage));
    }
    await h.evaluate(sid,"scrollTo({top:0,behavior:'instant'})");await sleep(300);
    check(`site header restores outside the video / ${label}`,(await h.evaluate(sid,probe)).header==='visible');
    await h.send('Page.close',{},sid);
  }
  const sid=await h.createPage('motion',{width:390,height:844,mobile:true,readOnly:true});await h.evaluate(sid,scroll);
  await waitUntil(()=>h.evaluate(sid,"document.querySelector('[data-narrative]').dataset.playing==='true'"),'autoplay');await h.evaluate(sid,"document.querySelector('[data-narrative-play]').click()");
  const time=captions.find(c=>c.id==='floodlight').start-.2;await seek(sid,time);let g=await h.evaluate(sid,probe);await sleep(120);
  check('pause freezes cinematic framing',equal((await h.evaluate(sid,probe)).video,g.video));
  await h.evaluate(sid,"document.querySelector('[data-narrative-play]').click()");await sleep(240);await h.evaluate(sid,"document.querySelector('[data-narrative-play]').click()");
  check('resume advances the same cinematic clock',!equal((await h.evaluate(sid,probe)).video,g.video));
  await seek(sid,time);check('backward seek reconstructs framing',equal((await h.evaluate(sid,probe)).video,g.video));
  await seek(sid,phoneScene('whatsapp').start+2.45);g=await h.evaluate(sid,probe);check('WhatsApp preserves intermediate shared transition',+g.progress>0&&+g.progress<1,g);
  await seek(sid,duration);check('approved ending remains persistent',await h.evaluate(sid,"document.querySelector('[data-ending-signature]').textContent==='Segurança que não apenas observa.Reage!'"));
  await touch(sid,'[data-sim-replay]');await waitUntil(()=>h.evaluate(sid,"document.querySelector('[data-narrative]').dataset.scene==='approach'"),'restart');
  check('restart clears ending and PiP',await h.evaluate(sid,"!document.querySelector('[data-institutional-ending],[data-physical-state]')"));
  await h.evaluate(sid,"scrollTo({top:0,behavior:'instant'})");await sleep(300);check('header is not left hidden',(await h.evaluate(sid,probe)).header==='visible');
  await h.evaluate(sid,"(()=>{const tour=document.querySelector('[data-app-tour]');scrollTo({top:tour.getBoundingClientRect().top+scrollY+12,behavior:'instant'})})()");await sleep(350);
  check('existing app tour owns its own immersion',await h.evaluate(sid,"document.querySelector('[data-app-tour]').dataset.immersive==='true'&&getComputedStyle(document.querySelector('[data-header]')).visibility==='hidden'"));
  await h.evaluate(sid,"scrollTo({top:0,behavior:'instant'})");await sleep(350);
  check('leaving either section restores site navigation',(await h.evaluate(sid,probe)).header==='visible');
  check('no browser or asset errors',!h.logs.errors.length&&!h.logs.httpErrors.length,{errors:h.logs.errors,http:h.logs.httpErrors});
}catch(error){failure=error.stack;console.error(failure);}
finally{await writeFile(`${output}/report.json`,JSON.stringify({results,failure,logs:h.logs},null,2));await h.stop();}
if(failure)process.exitCode=1;

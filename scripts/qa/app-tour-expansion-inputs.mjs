import { readFile, writeFile } from 'node:fs/promises';
import { openHarness, sleep } from './browser.mjs';
import { outputDir } from './config.mjs';

// Regression fixtures position the document, never expand the phone or call app
// handlers. Continuous streams cross the real boundaries without a quiet gap.
const h = await openHarness(outputDir('app-tour-expansion-inputs'));
const ids = ['inicio', 'cameras', 'alertas', 'protecao', 'imoveis'];
const results = [], traces = [], captures = [];
const snapshot = `(() => {
 const r=document.querySelector('[data-app-tour]'),p=r.querySelector('[data-phone]'),slot=r.querySelector('[data-tour-phone-slot]');
 const box=e=>{const b=e.getBoundingClientRect();return {x:b.x,y:b.y,width:b.width,height:b.height,bottom:b.bottom}};
 const start=r.getBoundingClientRect().top+scrollY-document.querySelector('[data-header]').getBoundingClientRect().height;
 const step=(r.getBoundingClientRect().height-r.firstElementChild.getBoundingClientRect().height)/5;
 return {t:performance.now(),active:r.dataset.activeStep,expanded:r.dataset.desktopExpanded==='true',enabled:r.dataset.scrollytelling==='true',
 screen:r.querySelector('[data-tour-screen]:not([hidden])').dataset.tourScreen,tab:r.querySelector('[aria-selected=true]').id,
 panel:r.querySelector('[role=tabpanel][data-active=true]').id,focus:document.activeElement.id,phone:box(p),menu:box(r.querySelector('[role=tablist]')),
 baseHeight:p.offsetHeight,start,end:start+step*5,step,y:scrollY,count:r.querySelectorAll('[data-phone]').length,same:p===window.__inputPhone,
 overflow:document.documentElement.scrollWidth>innerWidth,animations:slot.getAnimations().filter(a=>a.playState==='running').map(a=>({id:window.__inputAnimations.indexOf(a),time:a.currentTime,duration:a.effect.getTiming().duration})),
 slot:slot.style.transform};
})()`;
const state = sid => h.evaluate(sid, snapshot);
function check(name, pass, details) {
 results.push({ name, pass: !!pass, details });
 console.log(JSON.stringify({ name, pass: !!pass }));
}
function synced(s, index) { return s.active===ids[index] && s.screen===ids[index] && s.tab==='t-'+ids[index] && s.panel==='p-'+ids[index]; }
function enlarged(s, base) { return s.expanded && s.phone.height>base.phone.height+2 && Math.abs(s.phone.height/s.phone.width-2.1)<.01; }
async function create(label, width=1440, height=900, reduced=false) {
 const sid=await h.createPage(label,{width,height,reduced,readOnly:true});
 await h.evaluate(sid,`window.__inputPhone=document.querySelector('[data-app-tour] [data-phone]');window.__inputAnimations=[];window.__inputEvents=[];
 window.addEventListener('wheel',e=>window.__inputEvents.push({t:performance.now(),y:scrollY,dy:e.deltaY,cancelable:e.cancelable,prevented:e.defaultPrevented,target:e.target.closest('[data-tour-tab]')?.id||e.target.tagName}),{passive:true});`);
 return sid;
}
async function jump(sid,y,delay=450) {await h.evaluate(sid,`scrollTo({top:${y},behavior:'instant'});document.activeElement.blur()`);await sleep(delay);return state(sid);}
async function inside(label,width,height,reduced) {const sid=await create(label,width,height,reduced),s=await state(sid);await jump(sid,s.start+.5*s.step);return sid;}
async function wheel(sid,dy=100,tab=false,delay=35) {
 const point=await h.evaluate(sid,`(()=>{let r=document.querySelector('[data-app-tour]'),b=${tab?"r.querySelector('[data-tour-tab]')":"r"}.getBoundingClientRect();return ${tab?'{x:b.left+b.width/2,y:b.top+b.height/2}':'{x:b.left+6,y:160}'}})()`);
 await h.send('Input.dispatchMouseEvent',{type:'mouseWheel',...point,deltaX:0,deltaY:dy},sid);await sleep(delay);
}
async function key(sid,key,type='keyDown',autoRepeat=false) {
 const codes={ArrowDown:40,ArrowUp:38,ArrowRight:39,ArrowLeft:37,Home:36,End:35};
 await h.send('Input.dispatchKeyEvent',{type,key,code:key,windowsVirtualKeyCode:codes[key],autoRepeat},sid);
}
async function press(sid,k) {await key(sid,k);await key(sid,k,'keyUp');await sleep(35);}
async function click(sid,index) {
 const point=await h.evaluate(sid,`(()=>{let b=document.querySelectorAll('[data-tour-tab]')[${index}].getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2}})()`);
 await h.send('Input.dispatchMouseEvent',{type:'mousePressed',...point,button:'left',clickCount:1},sid);
 await h.send('Input.dispatchMouseEvent',{type:'mouseReleased',...point,button:'left',clickCount:1},sid);
}
async function watch(sid) {
 await h.evaluate(sid,`window.__inputFrames=[];window.__inputWatching=true;requestAnimationFrame(function sample(){const slot=document.querySelector('[data-tour-phone-slot]');for(const a of slot.getAnimations())if(!window.__inputAnimations.includes(a))window.__inputAnimations.push(a);window.__inputFrames.push(${snapshot});if(window.__inputWatching)requestAnimationFrame(sample)})`);
}
async function finish(sid,name) {
 const frames=await h.evaluate(sid,'window.__inputWatching=false;window.__inputFrames||[]');
 const events=await h.evaluate(sid,'window.__inputEvents');traces.push({name,frames,events});
 check(name+' stable single handset and aspect ratio',frames.length>0&&frames.every(s=>s.same&&s.count===1&&!s.overflow&&s.phone.height>0&&Math.abs(s.phone.height/s.phone.width-2.1)<.01));
 return frames;
}
async function shot(sid,name,label) {await h.screenshot(sid,name+'.png');captures.push({file:name+'.png',label});}
let failed;
try {
 // Each selection starts on a fresh compact phone. No helper primes expansion.
 for(const [w,height,reduced] of [[1440,900,false],[1920,1080,false],[1366,768,false],[1366,650,false],[1366,768,true]]) {
  const name=`${w}x${height}${reduced?'-reduced':''}`,sid=await inside(name,w,height,reduced),base=await state(sid);
  check(name+' initially compact',!base.expanded,base);await click(sid,0);check(name+' same active tab retains compact state',!(await state(sid)).expanded);await watch(sid);await click(sid,2);await sleep(reduced?60:120);let mid=await state(sid);
  check(name+' compact click selects and starts expansion',synced(mid,2)&&mid.expanded&&(reduced?mid.animations.length===0:mid.animations.some(a=>a.duration===430)),mid);
  if(w===1440)await shot(sid,'compact-click','Clique compacto → Alertas, expansão em andamento');
  await sleep(1000);let grown=await state(sid);check(name+' compact click reaches effective expanded dimensions',synced(grown,2)&&enlarged(grown,base),{base,grown});
  await click(sid,4);await sleep(90);let after=await state(sid);
  check(name+' expanded click never restarts expansion',synced(after,4)&&after.expanded&&after.animations.length===0&&Math.abs(after.phone.height-grown.phone.height)<.5,after);
  await sleep(950);
  for(const [k,target]of [['ArrowLeft',3],['Home',0],['End',4],['ArrowRight',0]]) {
   await press(sid,k);await sleep(950);const selected=await state(sid);
   check(name+' expanded '+k+' selects without restarting expansion',synced(selected,target)&&selected.expanded&&selected.animations.length===0&&Math.abs(selected.phone.height-grown.phone.height)<.5,selected);
  }
  await finish(sid,name);await h.send('Page.close',{},sid);
 }
 for(const [k,target]of[['ArrowRight',1],['ArrowLeft',4],['End',4],['Home',0]]) {
  const sid=await inside('key-'+k);let s=await state(sid);
  if(k==='Home') {s=await jump(sid,s.start+2.5*s.step);await h.evaluate(sid,"document.getElementById('t-alertas').focus({preventScroll:true})");}
  else await h.evaluate(sid,"document.getElementById('t-inicio').focus({preventScroll:true})");
  const base=await state(sid);await press(sid,k);await sleep(1050);s=await state(sid);
  check(k+' from compact selects expands and focuses once',synced(s,target)&&enlarged(s,base)&&s.focus==='t-'+ids[target],s);await h.send('Page.close',{},sid);
 }
 for(const direction of [1,-1]) for(let cycle=0;cycle<4;cycle++) {
  const reduced=cycle===3,name=`continuous-${direction>0?'forward':'reverse'}-${cycle}${reduced?'-reduced':''}`,sid=await create(name,1440,900,reduced),q=await state(sid);
  const base=await jump(sid,direction>0?q.start-120:q.end+120);await watch(sid);
  for(let i=0;i<14;i++)await wheel(sid,80*direction,false,40);
  let s=await state(sid);const frames=await finish(sid,name),events=await h.evaluate(sid,'window.__inputEvents');
  const first=frames.find(x=>x.expanded);
  check(name+' crosses boundary and expands without a pause',enlarged(s,base)&&synced(s,direction>0?0:4),{base,s});
  check(name+' first exploration preserves boundary stage throughout inertia',!!first&&frames.filter(x=>x.t>=first.t).every(x=>synced(x,direction>0?0:4)),{first});
  check(name+' incoming wheel really is continuous',events.length===14&&events.slice(1).every((e,i)=>e.t-events[i].t<200),events);
  if(cycle===0)await shot(sid,name,`Entrada ${direction>0?'normal':'inversa'} contínua: mesma etapa, aparelho expandido`);
  await h.send('Page.close',{},sid);
 }
 for(const direction of [-1,1]) {
  const sid=await create('menu-at-boundary-'+direction),q=await state(sid);
  const base=await jump(sid,direction<0?q.start-120:q.end+120);await watch(sid);await click(sid,2);await sleep(1350);const s=await state(sid);
  check('direct menu at boundary '+direction+' expands after smooth entry',synced(s,2)&&enlarged(s,base),{base,s});
  await finish(sid,'menu-at-boundary-'+direction);await h.send('Page.close',{},sid);
 }
 const tab=await inside('wheel-over-tabs'),base=await state(tab);await watch(tab);
 for(let i=0;i<9;i++)await wheel(tab,100,true,45);await sleep(100);let s=await state(tab);
 check('wheel over menu first stream only expands',synced(s,0)&&enlarged(s,base),s);
 await sleep(300);await wheel(tab,100,true);await sleep(450);s=await state(tab);
 check('wheel over menu next gesture navigates',synced(s,1)&&s.expanded,s);await finish(tab,'wheel-over-tabs');await h.send('Page.close',{},tab);
 const rapid=await inside('rapid-clicks'),compact=await state(rapid);await watch(rapid);
 await click(rapid,1);await sleep(60);let firstAnimation=await h.evaluate(rapid,"document.querySelector('[data-tour-phone-slot]').getAnimations()[0]?(window.__firstTransition=document.querySelector('[data-tour-phone-slot]').getAnimations()[0],true):false");
 await click(rapid,2);await sleep(55);await click(rapid,4);await sleep(70);s=await state(rapid);
 check('rapid clicks preserve original expansion animation',firstAnimation&&synced(s,4)&&await h.evaluate(rapid,"document.querySelector('[data-tour-phone-slot]').getAnimations()[0]===window.__firstTransition"),s);
 await sleep(1050);s=await state(rapid);check('rapid clicks finish on requested screen and expanded size',synced(s,4)&&enlarged(s,compact),s);await finish(rapid,'rapid-clicks');await h.send('Page.close',{},rapid);
 // Long, decaying deltas extend past the animation, without another advance.
 const mixed=await inside('mixed-inputs'),small=await state(mixed);await watch(mixed);
 for(const dy of [2,3,6,80,60,40,25,15,8,4,2,1])await wheel(mixed,dy,false,50);
 s=await state(mixed);check('touchpad tail past 430ms only expands',synced(s,0)&&enlarged(s,small),s);
 await press(mixed,'ArrowDown');await sleep(120);s=await state(mixed);check('keyboard follows wheel without extra step',synced(s,1)&&s.expanded,s);
 await key(mixed,'ArrowDown');for(let i=0;i<8;i++){await key(mixed,'ArrowDown','keyDown',true);await sleep(25)}await key(mixed,'ArrowDown','keyUp');
 s=await state(mixed);check('held keyboard never skips stages',synced(s,2)&&s.expanded,s);
 await sleep(350);for(let i=0;i<12;i++)await wheel(mixed,-90,false,35);s=await state(mixed);check('mouse burst after keyboard moves once',synced(s,1)&&s.expanded,s);
 await finish(mixed,'mixed-inputs');await h.send('Page.close',{},mixed);
 // Two complete forward/reverse cycles on the same page, using each device.
 for(const device of ['wheel','keyboard']) {
  const sid=await create('cycles-'+device),q=await state(sid);await jump(sid,q.start-25);const original=await state(sid);await watch(sid);
  const action=async d=>{if(device==='wheel')await wheel(sid,100*d);else await press(sid,d>0?'ArrowDown':'ArrowUp');await sleep(500)};
  for(let cycle=0;cycle<2;cycle++) {
   for(let i=0;i<6;i++){s=await state(sid);if(s.expanded&&synced(s,0))break;await action(1)}
   s=await state(sid);check(`${device} cycle ${cycle} forward expands on first exploration`,synced(s,0)&&enlarged(s,original),s);
   if(device==='wheel'&&cycle===0)await shot(sid,'normal-expanded','Percurso normal: primeira exploração, Início expandido');
   for(let i=1;i<5;i++){await action(1);s=await state(sid);check(`${device} cycle ${cycle} forward ${i}`,synced(s,i)&&enlarged(s,original),s)}
   await action(1);s=await state(sid);check(`${device} cycle ${cycle} exits below and collapses`,!s.expanded&&s.y>s.end&&Math.abs(s.phone.height-original.phone.height)<1,s);
   for(let i=0;i<6;i++){s=await state(sid);if(s.expanded&&synced(s,4))break;await action(-1)}
   s=await state(sid);check(`${device} cycle ${cycle} reverse expands`,synced(s,4)&&enlarged(s,original),s);
   if(device==='wheel'&&cycle===0)await shot(sid,'reverse-expanded','Percurso inverso: Imóveis expandido após reentrada');
   for(let i=3;i>=0;i--){await action(-1);s=await state(sid);check(`${device} cycle ${cycle} reverse ${i}`,synced(s,i)&&enlarged(s,original),s)}
   await action(-1);s=await state(sid);check(`${device} cycle ${cycle} exits above and collapses`,!s.expanded&&s.y<s.start&&Math.abs(s.phone.height-original.phone.height)<1,s);
  }await finish(sid,'cycles-'+device);await h.send('Page.close',{},sid);
 }
 const reverse=await create('reentry-during-collapse');s=await state(reverse);await jump(reverse,s.start+4.5*s.step);await watch(reverse);await wheel(reverse,-100);await sleep(500);
 await wheel(reverse,25);s=await state(reverse);check('exit starts collapse immediately',!s.expanded&&s.animations.length===1,s);
 await press(reverse,'ArrowUp');await sleep(90);const shrinking=await state(reverse);await press(reverse,'ArrowUp');await sleep(65);s=await state(reverse);
 check('reentry reverses running collapse from current size',shrinking.animations.length===1&&synced(s,4)&&s.expanded&&s.phone.height>=shrinking.phone.height-1&&s.phone.height<790,{shrinking,s});
 await sleep(500);s=await state(reverse);check('reentry during collapse finishes expanded',synced(s,4)&&Math.abs(s.phone.height-790)<1,s);await finish(reverse,'reentry-during-collapse');await h.send('Page.close',{},reverse);
 // Wheel on a real input and scrollable reader must retain native semantics.
 const controls=await inside('excluded-controls');await h.evaluate(controls,`const input=document.createElement('input');input.id='qa-tour-field';input.style.cssText='position:fixed;top:100px;left:20px;width:100px;z-index:100';document.querySelector('[data-app-tour]').append(input)`);
 const controlBase=await state(controls);await h.send('Input.dispatchMouseEvent',{type:'mouseWheel',x:50,y:110,deltaX:0,deltaY:100},controls);await sleep(150);
 s=await state(controls);const events=await h.evaluate(controls,'window.__inputEvents');check('input wheel is excluded from expansion',!s.expanded&&events.at(-1)?.prevented===false,{controlBase,s,events});await h.send('Page.close',{},controls);
 const reader=await inside('scrollable-reader');await h.evaluate(reader,`const pane=document.createElement('div');pane.id='qa-tour-reader';pane.style.cssText='position:fixed;top:100px;left:20px;width:160px;height:100px;overflow:auto;z-index:100';pane.innerHTML='<div style="height:1000px">Reader</div>';document.querySelector('[data-app-tour]').append(pane)`);
 await h.send('Input.dispatchMouseEvent',{type:'mouseWheel',x:50,y:110,deltaX:0,deltaY:100},reader);await sleep(180);
 s=await state(reader);check('scrollable desktop reader keeps its own wheel',!s.expanded&&s.active==='inicio'&&await h.evaluate(reader,"document.getElementById('qa-tour-reader').scrollTop>0"),s);await h.send('Page.close',{},reader);
 const low=await inside('short-fallback',1280,600);const lowBase=await state(low);await click(low,2);await sleep(800);await wheel(low);await sleep(300);s=await state(low);check('short desktop fallback retains compact phone',!s.enabled&&!s.expanded&&Math.abs(s.phone.height-lowBase.phone.height)<1,s);await h.send('Page.close',{},low);
 check('no browser runtime or hydration errors',h.logs.errors.length===0&&h.logs.console.length===0,{errors:h.logs.errors,console:h.logs.console});
} catch(error) {failed=String(error)} finally {
 await writeFile(h.output+'/report.json',JSON.stringify({results,failed,errors:h.logs.errors,console:h.logs.console},null,2));
 await writeFile(h.output+'/traces.json',JSON.stringify(traces,null,2));
 const embedded=await Promise.all(captures.map(async f=>({...f,src:'data:image/png;base64,'+(await readFile(h.output+'/'+f.file)).toString('base64')})));
 await writeFile(h.output+'/evidence.html',`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Gavions — regressão de entradas desktop</title><style>body{max-width:1200px;margin:24px auto;padding:16px;background:#101610;color:#e9f1e9;font:16px system-ui}img{width:100%}figure{margin:32px 0}figcaption{margin:12px 0}</style><h1>Percursos reais de teste — desktop</h1><p>Capturas de entradas nativas no navegador. Medidas por quadro disponíveis em traces.json.</p>${embedded.map(f=>`<figure><img src="${f.src}" alt="${f.label}"><figcaption>${f.label}</figcaption></figure>`).join('')}</html>`);
 await h.stop();
}
if(failed||results.some(r=>!r.pass))throw new Error(failed||`${results.filter(r=>!r.pass).length} regression checks failed`);

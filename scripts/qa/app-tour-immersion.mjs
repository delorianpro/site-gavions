import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { openHarness, sleep, waitUntil } from './browser.mjs';
import { outputDir } from './config.mjs';

const h=await openHarness(outputDir('app-tour-immersion'));
const results=[],measurements=[];
const baseline=process.env.QA_TOUR_BASELINE_DIR?JSON.parse(await readFile(process.env.QA_TOUR_BASELINE_DIR+'/geometry.json','utf8')):[];
const snapshot=`(()=>{
 const r=document.querySelector('[data-app-tour]'),v=r.querySelector('[data-tour-reader]'),c=r.querySelector('[data-tour-content]'),p=r.querySelector('[data-phone]'),bar=r.querySelector('[role=tablist]').parentElement;
 const header=document.querySelector('[data-header]'),cta=document.querySelector('[data-mobile-cta]'),contact=cta.parentElement,back=document.querySelector('button[aria-label="Voltar ao topo"]');
 const rect=e=>{const b=e.getBoundingClientRect();return{top:b.top,bottom:b.bottom,left:b.left,right:b.right,width:b.width,height:b.height}};
 const control=e=>({inert:e.inert,hidden:e.getAttribute('aria-hidden'),opacity:getComputedStyle(e).opacity,visibility:getComputedStyle(e).visibility,events:getComputedStyle(e).pointerEvents,rect:rect(e)});
 const safeTop=parseFloat(getComputedStyle(r).getPropertyValue('--tour-safe-top'))||0,safeBottom=parseFloat(getComputedStyle(r).getPropertyValue('--tour-safe-bottom'))||0;
 const panes=[...r.querySelectorAll('[role=tabpanel]')],pans=panes.map(p=>Math.max(0,p.lastElementChild.getBoundingClientRect().bottom-c.getBoundingClientRect().top-(v.getBoundingClientRect().height-16))),offsets=[0];pans.forEach(p=>offsets.push(offsets.at(-1)+Math.max(200,p+160)));
 return{width:innerWidth,height:innerHeight,y:scrollY,active:r.dataset.activeStep,mode:r.dataset.scrollytelling,immersive:r.dataset.immersive,root:rect(r),start:r.getBoundingClientRect().top+scrollY,
  reader:rect(v),bar:rect(bar),tabs:rect(bar.firstElementChild),phone:rect(p),samePhone:p===window.__immersionPhone,count:r.querySelectorAll('[data-phone]').length,
  header:control(header),cta:control(cta),contact:control(contact),back:control(back),backVisible:back.hasAttribute('data-visible'),skip:control(document.querySelector('[data-header-skip]')),
  pan:-new DOMMatrixReadOnly(getComputedStyle(c).transform).m42,pans,offsets,safeTop,safeBottom,overflow:document.documentElement.scrollWidth>innerWidth,
  selected:r.querySelector('[aria-selected=true]').id,panel:r.querySelector('[data-active=true]').id,screen:r.querySelector('[data-tour-screen]:not([hidden])').dataset.tourScreen};
})()`;
const state=sid=>h.evaluate(sid,snapshot);
function check(name,pass,details){results.push({name,pass:!!pass,details});console.log(JSON.stringify(results.at(-1)));assert.ok(pass,name)}
async function remember(sid){await h.evaluate(sid,`void(window.__immersionPhone=document.querySelector('#app [data-phone]'))`)}
async function jump(sid,y){await h.evaluate(sid,`scrollTo({top:${y},behavior:'instant'})`);await sleep(350)}
async function swipe(sid,delta,delay=30){
 const s=await state(sid),down=delta>0,start=down?s.height-130:Math.max(160,s.safeTop+100),travel=Math.min(Math.abs(delta),down?start-60:s.height-80-start);
 await h.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:s.width/2,y:start}]},sid);
 for(let i=1;i<=10;i++){await h.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:s.width/2,y:start+(down?-1:1)*travel*i/10}]},sid);await sleep(delay)}
 await h.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]},sid);await sleep(400);return state(sid);
}
async function select(sid,id){await h.evaluate(sid,`document.getElementById('t-${id}').click()`);await sleep(400);return state(sid)}
async function hidden(sid,name){
 await waitUntil(()=>h.evaluate(sid,`document.querySelector('[data-app-tour]').dataset.immersive==='true'&&getComputedStyle(document.querySelector('[data-header]')).opacity==='0'&&document.querySelector('[data-app-tour]').firstElementChild.firstElementChild.getAnimations().every(a=>a.playState!=='running')`),'immersion transition finishes '+name);
 const s=await state(sid);
 check(name+' central mode hides and disables all chrome',s.immersive==='true'&&s.header.inert&&s.header.hidden==='true'&&s.header.opacity==='0'&&s.header.visibility==='hidden'&&s.cta.inert&&s.contact.inert&&s.contact.opacity==='0'&&s.back.inert&&s.back.hidden==='true'&&s.skip.inert,s);
 check(name+' menu top and safe reading area',Math.abs(s.bar.top)<1&&s.tabs.top>=s.safeTop&&Math.abs(s.reader.top-s.bar.bottom)<1&&Math.abs(s.reader.bottom-(s.height-s.safeBottom))<1&&!s.overflow,{bar:s.bar,reader:s.reader,safeTop:s.safeTop,safeBottom:s.safeBottom});
 const focus=await h.evaluate(sid,`[document.querySelector('[data-header] a'),document.querySelector('[data-mobile-cta] a'),document.querySelector('[aria-label="Voltar ao topo"]'),document.querySelector('[data-header-skip]')].map(e=>{e.focus({preventScroll:true});return document.activeElement===e})`);
 check(name+' hidden controls cannot receive focus',focus.every(v=>!v),focus);
 const hit=await h.evaluate(sid,`[20,innerHeight-24].map(y=>{const e=document.elementFromPoint(innerWidth-24,y);return !!e?.closest('[data-header],[data-mobile-cta],button[aria-label="Voltar ao topo"]')})`);
 check(name+' hidden chrome does not intercept touch',hit.every(v=>!v),hit);
 return s;
}
async function restored(sid,name){
 await waitUntil(()=>h.evaluate(sid,`document.querySelector('[data-app-tour]').dataset.immersive==='false'&&getComputedStyle(document.querySelector('[data-header]')).opacity==='1'&&document.querySelector('[data-mobile-cta]').getAnimations().every(a=>a.playState!=='running')&&document.querySelector('[data-app-tour]').firstElementChild.firstElementChild.getAnimations().every(a=>a.playState!=='running')`),'normal controls restored '+name);
 const s=await state(sid);
 check(name+' header and normal control states restored',s.immersive==='false'&&!s.header.inert&&s.header.hidden===null&&s.header.opacity==='1'&&s.header.visibility==='visible'&&!s.contact.inert&&!s.skip.inert&&s.back.inert===!s.backVisible,s);
 return s;
}
let failed;
try{
 for(const[width,height]of[[320,568],[360,640],[375,667],[390,844],[412,915],[430,932]]){
  const name=`${width}x${height}`,sid=await h.createPage(name,{width,height,mobile:true,readOnly:true});await remember(sid);let s=await state(sid);
  check(name+' initial normal navigation',s.immersive==='false'&&!s.header.inert&&s.header.opacity==='1'&&!s.skip.inert,s.header);
  await jump(sid,s.start-s.header.rect.height-80);s=await state(sid);const rootHeight=s.root.height;
  check(name+' approaching demo keeps header visible',s.immersive==='false'&&s.header.opacity==='1'&&!s.cta.inert,s);
  s=await swipe(sid,120);s=await hidden(sid,name+' entry');
  check(name+' entry preserves one large handset and selected screen',s.count===1&&s.samePhone&&s.active==='inicio'&&s.phone.width===(width<=360?268:300)&&Math.abs(s.phone.height/s.phone.width-2.1)<.01&&Math.abs(s.root.height-rootHeight)<1,s);
  const prior=baseline.find(b=>b.width===width&&b.height===height);
  const gain=prior?s.reader.height-prior.reader.height:s.header.rect.height+s.cta.rect.height+16;
  measurements.push({width,height,oldReaderHeight:prior?.reader.height,newReaderHeight:s.reader.height,gained:gain,phone:s.phone});
  check(name+' recovers header CTA and their reserved gap',Math.abs(gain-(s.header.rect.height+s.cta.rect.height+16))<1,{gained:gain,reader:s.reader});
  await h.screenshot(sid,name+'-immersive.png');
  const entryY=s.y;for(const delta of[-3,2,-1,3]){await jump(sid,entryY+delta);check(name+' no boundary oscillation '+delta,(await state(sid)).immersive==='true'&&(await state(sid)).active==='inicio')}
  for(let n=0;n<6&&(await state(sid)).immersive==='true';n++)s=await swipe(sid,-180);await restored(sid,name+' early upward exit');check(name+' leaves before completing five screens',s.active==='inicio'&&Math.abs(s.root.height-rootHeight)<1,s);
  await h.screenshot(sid,name+'-restored.png');
  for(let n=0;n<6&&(await state(sid)).immersive!=='true';n++)s=await swipe(sid,220);await hidden(sid,name+' reentry');
  s=await select(sid,'alertas');check(name+' direct control presents interface from top',s.active==='alertas'&&s.pan<1&&s.phone.top>=s.reader.top-1&&s.samePhone&&s.screen==='alertas'&&s.selected==='t-alertas'&&s.panel==='p-alertas',s);
  s=await swipe(sid,60,60);const pan=s.pan,phoneTop=s.phone.top;
  for(const nextHeight of[height-70,height+70,height]){
   await h.send('Emulation.setDeviceMetricsOverride',{width,height:nextHeight,mobile:true,deviceScaleFactor:1},sid);await sleep(400);s=await hidden(sid,name+' height '+nextHeight);
   check(name+' height preserves phase and reading '+nextHeight,s.active==='alertas'&&Math.abs(s.pan-pan)<2&&Math.abs(s.phone.top-phoneTop)<2&&s.samePhone,s);
  }
  await h.send('Page.reload',{},sid);await waitUntil(()=>h.evaluate(sid,`document.querySelector('[data-app-tour]')?.dataset.immersive==='true'&&!document.querySelector('#f-nome').disabled`),'immersive reload');await sleep(400);await remember(sid);s=await hidden(sid,name+' reload');check(name+' reload preserves reading and phase',s.active==='alertas'&&Math.abs(s.pan-pan)<2,s);
  await h.send('Emulation.setDeviceMetricsOverride',{width:820,height:1180,mobile:false,deviceScaleFactor:1},sid);await sleep(500);s=await state(sid);check(name+' desktop hides header and retains phase',s.mode!=='mobile-single'&&s.active==='alertas'&&s.immersive==='true'&&s.header.inert&&s.header.opacity==='0',s);
  await h.send('Emulation.setDeviceMetricsOverride',{width,height,mobile:true,deviceScaleFactor:1},sid);await sleep(500);s=await hidden(sid,name+' mobile return');check(name+' mobile return keeps same screen and handset',s.active==='alertas'&&s.samePhone&&s.phone.width===(width<=360?268:300),s);
  await h.evaluate(sid,`document.activeElement.blur();document.body.focus()`);await h.send('Input.dispatchKeyEvent',{type:'keyDown',key:'End',code:'End',windowsVirtualKeyCode:35},sid);await h.send('Input.dispatchKeyEvent',{type:'keyUp',key:'End',code:'End',windowsVirtualKeyCode:35},sid);await waitUntil(()=>h.evaluate(sid,'scrollY+innerHeight>=document.documentElement.scrollHeight-2'),'free document exit');await sleep(350);await restored(sid,name+' forward document exit');
  s=await state(sid);const returnY=s.start+s.offsets.at(-1)+s.bar.height+s.header.rect.height+90;await jump(sid,returnY);await restored(sid,name+' below section');
  for(let n=0;n<6&&((await state(sid)).immersive!=='true'||(await state(sid)).bar.top<-.5);n++)s=await swipe(sid,-160);await hidden(sid,name+' return from below');
  await h.send('Page.close',{},sid);
 }
 for(const width of[320,390]){
  const page=await h.createPage('short-'+width,{width,height:width===320?568:844,mobile:true,readOnly:true});await remember(page);let s=await select(page,'inicio');
  for(let n=0;n<12&&(await state(page)).pan<(await state(page)).pans[0]-1;n++)await swipe(page,220);
  for(let n=0;n<4&&(await state(page)).active==='inicio';n++)await swipe(page,80);
  s=await state(page);check(width+' repeated short gestures accumulate toward the next screen',s.active==='cameras'&&s.samePhone,s);
  await select(page,'imoveis');for(let n=0;n<12&&(await state(page)).pan<(await state(page)).pans[4]-1;n++)await swipe(page,220);
  let monotonic=true;for(let n=0;n<14&&(await state(page)).immersive==='true';n++){const before=(await state(page)).y;await swipe(page,80);monotonic=monotonic&&(await state(page)).y>=before-1}
  await restored(page,width+' short gesture exit');s=await state(page);check(width+' successive short exit gestures never pull the visitor back',monotonic&&s.immersive==='false',s);
  check(width+' final text clears the note after chrome restoration',await h.evaluate(page,`(()=>{const r=document.querySelector('[data-app-tour]'),last=r.querySelector('[data-active=true] li:last-child');return last.getBoundingClientRect().bottom<=r.nextElementSibling.getBoundingClientRect().top-16})()`));
  await h.send('Page.close',{},page);
 }
 const safe=await h.createPage('safe-area',{width:390,height:844,mobile:true,readOnly:true});await remember(safe);
 await h.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:44,bottom:34,left:0,right:0}},safe);await sleep(250);let s=await select(safe,'inicio');await hidden(safe,'safe area portrait');check('real emulated safe area protects notch and home indicator',s.safeTop===44&&s.safeBottom===34&&s.tabs.top>=44&&Math.abs(s.reader.bottom-810)<1,s);await h.screenshot(safe,'safe-area-390x844.png');
 await h.send('Emulation.setDeviceMetricsOverride',{width:568,height:320,mobile:true,deviceScaleFactor:1},safe);await h.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:0,bottom:21,left:44,right:44}},safe);await sleep(400);s=await select(safe,'inicio');await hidden(safe,'safe area landscape');check('safe area protects both horizontal edges without shrinking handset',s.reader.left>=44&&s.reader.right<=524&&s.tabs.left>=44&&s.tabs.right<=524&&s.phone.width===300&&!s.overflow,s);await h.screenshot(safe,'safe-area-568x320.png');
 const reduced=await h.createPage('reduced',{width:390,height:844,mobile:true,reduced:true,readOnly:true});await remember(reduced);await select(reduced,'inicio');await hidden(reduced,'reduced motion');check('reduced motion skips immersion animations',await h.evaluate(reduced,`document.querySelector('[data-app-tour]').firstElementChild.firstElementChild.getAnimations().every(a=>a.playState!=='running')&&document.querySelector('[data-header]').getAnimations().every(a=>a.playState!=='running')&&getComputedStyle(document.querySelector('[data-header]')).transitionProperty==='none'&&getComputedStyle(document.querySelector('[data-mobile-cta]').parentElement).transitionProperty==='none'`));
 const liveReduced=await h.createPage('live-reduced',{width:390,height:844,mobile:true,readOnly:true});await remember(liveReduced);await h.evaluate(liveReduced,`document.getElementById('t-alertas').click()`);await h.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]},liveReduced);await sleep(80);
 check('changing motion preference cancels active visual animations',await h.evaluate(liveReduced,`document.querySelector('[data-tour-content]').getAnimations().every(a=>a.playState!=='running')&&document.querySelector('[data-app-tour]').firstElementChild.firstElementChild.getAnimations().every(a=>a.playState!=='running')&&getComputedStyle(document.querySelector('[data-header]')).transitionProperty==='none'`));
 check('changing motion preference keeps current screen and immersion',(await state(liveReduced)).active==='alertas'&&(await state(liveReduced)).immersive==='true'&&(await state(liveReduced)).samePhone,await state(liveReduced));
 check('no runtime or hydration errors',h.logs.errors.length===0&&h.logs.console.length===0,{errors:h.logs.errors,console:h.logs.console});
}catch(error){failed=String(error)}finally{await writeFile(h.output+'/report.json',JSON.stringify({results,measurements,failed},null,2));await h.stop()}
if(failed)throw new Error(failed);

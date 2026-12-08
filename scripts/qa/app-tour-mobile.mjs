import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { openHarness, sleep, waitUntil } from './browser.mjs';
import { outputDir } from './config.mjs';

const require=createRequire(import.meta.url);
const axe=await readFile(require.resolve('axe-core/axe.min.js'),'utf8');
const h=await openHarness(outputDir('app-tour-mobile'));
const ids=['inicio','cameras','alertas','protecao','imoveis'];
const results=[],gestures=[],recordings=[];
function check(name,pass,details){results.push({name,pass:!!pass,details});console.log(JSON.stringify(results.at(-1)));assert.ok(pass,name)}
const snapshot=`(()=>{
 const r=document.querySelector('[data-app-tour]'),reader=r.querySelector('[data-tour-reader]'),canvas=r.querySelector('[data-tour-content]'),phone=r.querySelector('[data-phone]');
 const header=document.querySelector('[data-header]'),menu=r.querySelector('[role="tablist"]'),cta=document.querySelector('[data-mobile-cta]'),back=document.querySelector('[aria-label="Voltar ao topo"]').parentElement;
 const rect=e=>{const b=e.getBoundingClientRect();return{top:b.top,bottom:b.bottom,left:b.left,right:b.right,width:b.width,height:b.height}};
 const safeEnd=Math.max(1,reader.getBoundingClientRect().height-16);
 const top=canvas.getBoundingClientRect().top;
 const panes=[...r.querySelectorAll('[role="tabpanel"]')].map(p=>({id:p.id,fullText:[...p.querySelectorAll('h3,p,li')].every(e=>e.getClientRects().length>0),end:p.lastElementChild.getBoundingClientRect().bottom-top,text:[...p.querySelectorAll('h3,p,li')].map(e=>e.textContent)}));
 const pans=panes.map(p=>Math.max(0,p.end-safeEnd)),offsets=[0];pans.forEach(p=>offsets.push(offsets.at(-1)+Math.max(200,p+160)));
 const matrix=getComputedStyle(canvas).transform,pan=matrix==='none'?0:-new DOMMatrixReadOnly(matrix).m42;
 const active=r.dataset.activeStep,screen=r.querySelector('[data-tour-screen]:not([hidden])'),panel=r.querySelector('[role="tabpanel"][data-active="true"]');
 return{mode:r.dataset.scrollytelling,active,screen:screen.dataset.tourScreen,panel:panel.id,selected:r.querySelector('[aria-selected="true"]').id,
 count:r.querySelectorAll('[data-phone]').length,samePhone:window.__qaPhone===phone,gallery:r.querySelectorAll('[data-mobile-step]').length,
 y:scrollY,width:innerWidth,height:innerHeight,visualHeight:visualViewport.height,start:r.getBoundingClientRect().top+scrollY,
 root:rect(r),reader:rect(reader),content:rect(canvas),phone:rect(phone),header:rect(header),menu:rect(menu),bar:rect(menu.parentElement),cta:rect(cta),safeEnd,pan,pans,offsets,panes,
 blocks:[...panel.querySelectorAll('h3,p,li')].map(rect),current:screen.querySelector('[aria-current="page"]')?.dataset.appNavigation,
 overflow:document.documentElement.scrollWidth>innerWidth,disclosures:r.querySelectorAll('[aria-expanded],[data-expanded]').length,progress:Number(getComputedStyle(r).getPropertyValue('--tour-progress')),
 focus:document.activeElement.dataset.appNavigation??document.activeElement.id};
})()`;
const state=sid=>h.evaluate(sid,snapshot);
async function remember(sid){await h.evaluate(sid,`void(window.__qaPhone=document.querySelector('#app [data-phone]'))`)}
async function setup(sid,y){
 // A fresh native touch releases the prior gesture's presentation. Preparation
 // can then position a particular reading block without inheriting that gesture.
 const s=await state(sid);
 if(s.reader.top>=0&&s.reader.top<s.height-120){
  const p={x:s.reader.left+1,y:s.reader.top+4};
  await h.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p]},sid);
  await h.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]},sid);
 }
 await h.evaluate(sid,`scrollTo({top:${y},behavior:'instant'})`);await sleep(200);
}
async function touch(sid,distance=240,delay=45){
 const before=await state(sid),down=distance>0;
 const start=down?Math.min(before.height-150,Math.max(400,before.height*.75)):Math.max(160,Math.min(220,before.height*.3));
 const travel=Math.min(Math.abs(distance),down?start-72:before.height-100-start);
 await h.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:before.width/2,y:start}]},sid);
 for(let i=1;i<=8;i++){await h.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:before.width/2,y:start+(down?-1:1)*travel*i/8}]},sid);await sleep(delay)}
 await h.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]},sid);await sleep(360);
 const after=await state(sid);gestures.push({viewport:[before.width,before.height],distance,delay,delta:after.y-before.y,before:before.active,after:after.active,pan:after.pan,count:after.count,samePhone:after.samePhone});return after;
}
async function tap(sid,selector,strip=false){
 if(strip)await h.evaluate(sid,`(()=>{const e=document.querySelector(${JSON.stringify(selector)}),l=e.parentElement;l.scrollTo({left:e.offsetLeft-(l.clientWidth-e.offsetWidth)/2,behavior:'instant'})})()`);
 await sleep(70);
 const p=await h.evaluate(sid,`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
 await h.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p]},sid);await h.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]},sid);
}
async function arrival(sid,id,pan=0){await waitUntil(async()=>{const s=await state(sid),i=ids.indexOf(id);return s.active===id&&s.screen===id&&s.panel==='p-'+id&&s.selected==='t-'+id&&Math.abs(s.y-(s.start+s.offsets[i]+Math.min(pan,s.pans[i])))<3},'arrival '+id);await sleep(300)}
async function select(sid,id){let s=await state(sid);if(s.menu.top<0||s.menu.bottom>s.height-100)await setup(sid,s.start+s.offsets[ids.indexOf(s.active)]);await tap(sid,'#t-'+id,true);await arrival(sid,id)}
async function readEnd(sid,index){let s=await state(sid);await setup(sid,s.start+s.offsets[index]+s.pans[index]);s=await state(sid);const last=s.blocks.at(-1);check(`${s.width}x${s.height} complete reading ${ids[index]}`,s.active===ids[index]&&last.top>=s.reader.top&&last.bottom<=s.reader.top+s.safeEnd+1,{active:s.active,last,reader:s.reader,safeEnd:s.safeEnd});return s}
async function reload(sid){await h.send('Page.reload',{},sid);await sleep(700);await waitUntil(()=>h.evaluate(sid,`document.querySelector('[data-app-tour]')?.dataset.scrollytelling==='mobile-single'&&!document.querySelector('#f-nome').disabled`),'rehydration');await remember(sid)}
let failed;
try{
 for(const[width,height]of(process.env.QA_TOUR_EDGE_ONLY==='1'?[]:[[320,568],[360,640],[375,667],[390,844],[412,915],[430,932]])){
  const name=`${width}x${height}`,sid=await h.createPage(name,{width,height,mobile:true,readOnly:true});await remember(sid);let s=await state(sid);
  check(name+' exactly ONE mockup instance',s.count===1&&s.samePhone&&s.gallery===0,{count:s.count,gallery:s.gallery});
  check(name+' original dimensions and no disclosure',s.phone.width===(width<=360?268:300)&&Math.abs(s.phone.height/s.phone.width-2.1)<.01&&s.disclosures===0&&!s.overflow,s.phone);
  await reload(sid);check(name+' reload before section',(await state(sid)).active==='inicio'&&(await state(sid)).y===0);
  s=await state(sid);await setup(sid,s.start-100);s=await touch(sid,160);
  check(name+' natural touch enters fixed demonstration',s.mode==='mobile-single'&&Math.abs(s.reader.top-s.bar.bottom)<1&&s.reader.bottom<s.cta.top,s.reader);
  const landings=[];
  for(let i=0;i<5;i++){
   if(i===0)await select(sid,'inicio');
   s=await state(sid);
   check(name+' dynamic interface and copy '+ids[i],s.active===ids[i]&&s.screen===ids[i]&&s.panel==='p-'+ids[i]&&s.selected==='t-'+ids[i]&&s.samePhone&&s.count===1,{active:s.active,count:s.count,samePhone:s.samePhone});
   const initialWidth=s.phone.width,initialHeight=s.phone.height;
   // Reach the entire handset without resizing it, then every paragraph/bullet.
   await setup(sid,s.start+s.offsets[i]);s=await state(sid);
   check(name+' handset top reachable '+ids[i],Math.abs(s.phone.top-s.reader.top)<1,s.phone);
   const bottomPan=Math.max(0,Math.min(s.pans[i],s.phone.height-s.safeEnd));
   await setup(sid,s.start+s.offsets[i]+bottomPan);s=await state(sid);
   check(name+' handset bottom reachable '+ids[i],s.phone.bottom<=s.reader.top+s.safeEnd+1&&Math.abs(s.phone.width-initialWidth)<.01&&Math.abs(s.phone.height-initialHeight)<.01,s.phone);
   for(let b=0;b<6;b++){
    s=await state(sid);const block=s.blocks[b],logicalBottom=block.bottom-s.content.top;
    const pan=Math.max(0,Math.min(s.pans[i],logicalBottom-s.safeEnd));
    await setup(sid,s.start+s.offsets[i]+pan);s=await state(sid);
    const r=s.blocks[b];check(name+' readable '+ids[i]+' block '+b,s.active===ids[i]&&r.top>=s.reader.top-1&&r.bottom<=s.reader.top+s.safeEnd+1,r);
   }
   s=await readEnd(sid,i);if(i===0)await h.screenshot(sid,name+'-texto.png');
   if(i<4){const progress=s.progress;s=await touch(sid,80);check(name+' short gesture shows progress without early advance '+ids[i],s.active===ids[i]&&s.progress>progress);await readEnd(sid,i);s=await touch(sid,240);check(name+' ONE gesture advances same phone -> '+ids[i+1],s.active===ids[i+1]&&s.samePhone&&s.count===1&&s.pan<1&&s.phone.top>=s.reader.top-1,{...gestures.at(-1),phone:s.phone,reader:s.reader});landings.push(s.y)}
  }
  for(let i=0;i<6&&(await state(sid)).menu.bottom>0;i++)await touch(sid,390);
  s=await state(sid);check(name+' free exit after final screen',s.menu.bottom<0&&s.active==='imoveis'&&s.samePhone,s.menu);
  for(let i=3;i>=0;i--){await setup(sid,landings[i]);s=await touch(sid,-240);check(name+' reverse on same phone -> '+ids[i],s.active===ids[i]&&s.samePhone&&s.count===1&&s.pan<1&&s.phone.top>=s.reader.top-1,{...gestures.at(-1),phone:s.phone,reader:s.reader})}
  for(const id of['imoveis','protecao','alertas','cameras','inicio']){await select(sid,id);s=await state(sid);check(name+' native top-menu tap '+id,s.active===id&&s.pan<1&&s.samePhone&&Math.abs(s.phone.top-s.reader.top)<1,s.phone)}
  for(const id of['cameras','protecao','alertas','inicio']){
   s=await state(sid);const selector=`[data-tour-screen]:not([hidden]) [data-app-navigation="${id}"]`;
   const r=await h.evaluate(sid,`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{top:r.top,bottom:r.bottom}})()`);
   const pan=Math.max(0,Math.min(s.pans[ids.indexOf(s.active)],s.pan+Math.max(0,r.bottom-(s.reader.top+s.safeEnd))));
   await setup(sid,s.start+s.offsets[ids.indexOf(s.active)]+pan);s=await state(sid);
   await tap(sid,selector);await arrival(sid,id);s=await state(sid);
   check(name+' native phone navigation keeps same device '+id,s.current===id&&s.samePhone&&Math.abs(s.phone.top-s.reader.top)<2&&s.pan<1,{phone:s.phone,reader:s.reader});
  }
  await select(sid,'inicio');await tap(sid,'[data-tour-screen="inicio"] [aria-label="Ver todos os imóveis"]');await arrival(sid,'imoveis');
  await tap(sid,'[data-tour-screen="imoveis"] [aria-label="Voltar ao início do app"]');await arrival(sid,'inicio');
  check(name+' property controls synchronized',(await state(sid)).samePhone);
  await select(sid,'alertas');s=await state(sid);await setup(sid,s.start+s.offsets[2]+Math.min(80,s.pans[2]));s=await state(sid);const anchor=s.phone.top;
  for(const h2 of[height-70,height+70,height]){await h.send('Emulation.setDeviceMetricsOverride',{width,height:h2,mobile:true,deviceScaleFactor:1},sid);await sleep(250);s=await state(sid);check(name+' viewport height '+h2,s.active==='alertas'&&s.mode==='mobile-single'&&s.samePhone&&Math.abs(s.phone.top-anchor)<2&&s.reader.bottom<s.cta.top,{active:s.active,phone:s.phone,reader:s.reader})}
  await reload(sid);s=await state(sid);check(name+' reload during demo retains screen',s.active==='alertas'&&s.count===1&&Math.abs(s.phone.top-anchor)<2,{active:s.active,phone:s.phone});
  await readEnd(sid,2);
  for(const h2 of[height-70,height]){
   await h.send('Emulation.setDeviceMetricsOverride',{width,height:h2,mobile:true,deviceScaleFactor:1},sid);await sleep(250);s=await state(sid);
   check(name+' last topic stays accessible while height changes '+h2,s.active==='alertas'&&s.samePhone&&s.blocks.at(-1).top>=s.reader.top&&s.blocks.at(-1).bottom<=s.reader.top+s.safeEnd+1,{last:s.blocks.at(-1),reader:s.reader});
  }
  s=await touch(sid,240);check(name+' one gesture after changing browser bars',s.active==='protecao'&&s.samePhone,gestures.at(-1));
  await h.evaluate(sid,axe);const violations=await h.evaluate(sid,`axe.run(document.querySelector('[data-app-tour]'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa','best-practice']}}).then(r=>r.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})))`);check(name+' accessibility',violations.length===0,violations);
  await select(sid,'inicio');await h.screenshot(sid,name+'-inicio.png');await h.send('Page.close',{},sid);
 }
 const sid=await h.createPage('keyboard',{width:390,height:844,mobile:true,readOnly:true});await remember(sid);await select(sid,'inicio');await h.evaluate(sid,`document.getElementById('t-inicio').focus({preventScroll:true})`);
 for(const[key,id]of[['End','imoveis'],['Home','inicio'],['ArrowRight','cameras']]){await h.send('Input.dispatchKeyEvent',{type:'keyDown',key},sid);await h.send('Input.dispatchKeyEvent',{type:'keyUp',key},sid);await arrival(sid,id);check('keyboard menu '+key,(await state(sid)).focus==='t-'+id&&(await state(sid)).samePhone)}
 await select(sid,'inicio');await h.evaluate(sid,`document.getElementById('t-inicio').focus({preventScroll:true})`);
 for(let i=0;i<6;i++){
  await h.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9},sid);await h.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9},sid);await sleep(200);
  const r=await h.evaluate(sid,`(()=>{const e=document.activeElement,r=e.getBoundingClientRect(),v=document.querySelector('[data-tour-reader]').getBoundingClientRect(),b=document.querySelector('[aria-label="Voltar ao topo"]').parentElement.getBoundingClientRect();return{top:r.top,bottom:r.bottom,readerTop:v.top,safeBottom:v.bottom-16,focus:e.dataset.appNavigation??e.getAttribute('aria-label')}})()`);
  check('Tab reveals handset control '+i,r.top>=r.readerTop&&r.bottom<=r.safeBottom+1,r);
 }
 await select(sid,'inicio');await readEnd(sid,0);let s=await touch(sid,240,80);check('slow touch advances one interface',s.active==='cameras'&&s.samePhone&&s.pan<1&&s.phone.top>=s.reader.top-1,{...gestures.at(-1),phone:s.phone,reader:s.reader});
 await select(sid,'inicio');await readEnd(sid,0);s=await touch(sid,390,15);check('fast touch preserves the same mockup',s.active==='cameras'&&s.samePhone&&s.pan<1&&s.phone.top>=s.reader.top-1,{...gestures.at(-1),phone:s.phone,reader:s.reader});
 await select(sid,'alertas');const before=await state(sid);await h.send('Emulation.setPageScaleFactor',{pageScaleFactor:1.1},sid);await sleep(200);s=await state(sid);check('visual viewport change retains screen and phone',s.active==='alertas'&&s.samePhone&&s.phone.width===before.phone.width);await h.send('Emulation.setPageScaleFactor',{pageScaleFactor:1},sid);
 const reduced=await h.createPage('reduced',{width:390,height:844,mobile:true,reduced:true,readOnly:true});await remember(reduced);await select(reduced,'imoveis');check('reduced motion navigation',(await state(reduced)).active==='imoveis');await select(reduced,'inicio');await readEnd(reduced,0);s=await touch(reduced,240);check('reduced motion progressive navigation',s.active==='cameras'&&s.samePhone);
 for(const h2 of[500,844]){await h.send('Emulation.setDeviceMetricsOverride',{width:390,height:h2,mobile:true,deviceScaleFactor:1},reduced);await sleep(200)}await select(reduced,'inicio');await readEnd(reduced,0);s=await touch(reduced,240);check('large resize preserves one-gesture advance',s.active==='cameras'&&s.samePhone);
 const tall=await h.createPage('tall',{width:390,height:1400,mobile:true,readOnly:true});await remember(tall);await select(tall,'inicio');s=await touch(tall,240);check('fully visible tall demo advances with one gesture',s.active==='cameras'&&s.samePhone);for(const h2 of[1320,1400,1280,1400]){await h.send('Emulation.setDeviceMetricsOverride',{width:390,height:h2,mobile:true,deviceScaleFactor:1},tall);await sleep(200);s=await state(tall);check('height threshold keeps single-phone mode '+h2,s.active==='cameras'&&s.samePhone&&s.mode==='mobile-single')}
 if(process.env.QA_TOUR_RECORD==='1')for(const[width,height]of[[320,568],[390,844]]){
  const page=await h.createPage('record-'+width,{width,height,mobile:true,readOnly:true});await remember(page);s=await state(page);await setup(page,s.start-160);
  const finish=await h.record(page,`single-phone-${width}x${height}`),seen=new Set(['inicio']);let maxPhones=1;
  await sleep(500);
  for(let i=0;i<45&&(await state(page)).menu.bottom>0;i++){s=await touch(page,300,65);seen.add(s.active);maxPhones=Math.max(maxPhones,s.count);if(i%2===0)await sleep(300)}
  const recording=await finish();recordings.push({...recording,seen:[...seen],maxPhones});check('recording has ONE phone and all five screens '+width,ids.every(id=>seen.has(id))&&maxPhones===1&&recording.frames>10,recordings.at(-1));await h.send('Page.close',{},page);
 }
 check('no runtime or hydration errors',h.logs.errors.length===0&&h.logs.console.length===0,{errors:h.logs.errors,console:h.logs.console});
}catch(error){failed=String(error)}finally{await writeFile(h.output+'/report.json',JSON.stringify({results,gestures,recordings,failed},null,2));await h.stop()}
if(failed)throw new Error(failed);

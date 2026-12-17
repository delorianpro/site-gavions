import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { openHarness, sleep, waitUntil } from "./browser.mjs";
import { baseUrl, outputDir } from "./config.mjs";

const output=outputDir("holiday-ribbons-navigation"),h=await openHarness(output),results=[];
const christmas=Date.parse("2026-12-25T12:00:00-03:00"),newYear=Date.parse("2027-01-01T12:00:00-03:00");
const end=Date.parse("2027-01-07T00:00:00-03:00");
const probe=`(()=>{
 const header=document.querySelector('[data-header]'),root=document.querySelector('[data-app-tour]'),bg=document.querySelector('[data-hero-background]');
 const r=header.getBoundingClientRect(),style=getComputedStyle(header);
 return {headerTop:r.top,height:r.height,position:style.position,parent:header.parentElement.tagName,
  hidden:header.inert,visibility:style.visibility,opacity:style.opacity,translate:style.translate,
  clickable:[...header.querySelectorAll('a')].filter(e=>e.getBoundingClientRect().width>0).every(e=>{const b=e.getBoundingClientRect();return e.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2))}),
  backgroundTop:bg.getBoundingClientRect().top+scrollY,backgroundActive:document.querySelector('#topo').hasAttribute('data-holiday-background'),
  start:root.getBoundingClientRect().top+scrollY,travel:root.getBoundingClientRect().height-root.firstElementChild.getBoundingClientRect().height,
  active:root.dataset.activeStep,selected:root.querySelector('[aria-selected=true]').id,
  screen:root.querySelector('[data-screen-active=true]').dataset.tourScreen,
  phoneCount:root.querySelectorAll('[data-phone]').length,phoneSame:root.querySelector('[data-phone]')===window.__holidayTourPhone,
  overflow:document.documentElement.scrollWidth>innerWidth,y:scrollY};
})()`;
const state=s=>h.evaluate(s,probe);
async function jump(s,top) {
 await h.evaluate(s,`scrollTo({top:${top},behavior:'instant'})`);
 await sleep(300);
}
async function click(s,selector) {
 const p=await h.evaluate(s,`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
 await h.send('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',clickCount:1},s);
 await h.send('Input.dispatchMouseEvent',{type:'mouseReleased',...p,button:'left',clickCount:1},s);
}
async function checkSticky(s,active) {
 // A restauração existente anima opacity/translate durante 250ms. Aguardar
 // o fim real, sem tolerar desvios da posição final nem alterar a aplicação.
 await waitUntil(async()=>{const v=await state(s);return !v.hidden&&v.visibility==='visible'&&v.opacity==='1'&&v.headerTop===0},'Header restaurado após a transição');
 const value=await state(s);
 assert.equal(value.position,'sticky');assert.equal(value.parent,'BODY');
 assert.equal(value.headerTop,0,'Header preso ao topo mesmo longe da Hero');
 assert.equal(value.hidden,false);assert.equal(value.visibility,'visible');assert.equal(value.clickable,true);
 assert.equal(value.overflow,false);assert.equal(value.backgroundActive,active);
 if(active)assert.ok(Math.abs(value.backgroundTop)<.06,'Fundo original permanece ancorado ao topo da página');
}
let failed;
try {
 const cases=[... [320,360,375,390,430,520,639,640,1440].map(width=>({width,now:christmas,name:'christmas'})),
  {width:390,now:newYear,name:'new-year'},{width:639,now:newYear,name:'new-year'},
  {width:390,now:Date.parse('2026-12-20T12:00:00-03:00'),name:'inactive'}];
 for(const {width,now,name} of cases) {
  const active=width<640&&name!=='inactive',s=await h.createPage(`${name}-${width}`,{width,height:900,mobile:width<640,readOnly:true,
   extraInit:`window.__holidayNow=${now};Date.now=()=>window.__holidayNow;`});
  await h.evaluate(s,"void(window.__holidayTourPhone=document.querySelector('#app [data-phone]'))");
  const headerHeight=(await state(s)).height;
  // Cliques reais na navegação por âncora, sem tocar no formulário.
  await click(s,'[data-header] a[href="#demonstracao"]');
  await waitUntil(async()=>{const v=await state(s);return v.y>1000&&!v.hidden&&v.headerTop===0},'Agendar mantém sticky');
  await checkSticky(s,active);
  for(const anchor of ['como-funciona','perguntas']) {
   const top=await h.evaluate(s,`document.getElementById('${anchor}').getBoundingClientRect().top+scrollY-90`);
   await jump(s,top);await checkSticky(s,active);
  }
  if(width<640) {
   const initial=await state(s);
   await jump(s,initial.start+10);
   await waitUntil(async()=>{const v=await state(s);return v.hidden&&v.visibility==='hidden'},'Imersão do app oculta header');
   // Observar os frames das transições reais; a extensão não pode afetar o header.
   await h.evaluate(s,`window.__holidayFrames=[];window.__holidayWatching=true;requestAnimationFrame(function frame(){if(!window.__holidayWatching)return;window.__holidayFrames.push(${probe});requestAnimationFrame(frame)})`);
   for(const id of ['cameras','alertas','protecao','imoveis']) {
    await click(s,'#t-'+id);
    await waitUntil(async()=>{const v=await state(s);return v.active===id&&v.screen===id&&v.selected==='t-'+id},'Etapa sincronizada '+id);
    await sleep(280);
   }
   const frames=await h.evaluate(s,'window.__holidayWatching=false;window.__holidayFrames');
   assert.ok(frames.length>8);
   for(const value of frames) {
    assert.equal(value.hidden,true);assert.equal(value.visibility,'hidden');
    assert.equal(value.phoneCount,1);assert.equal(value.phoneSame,true);assert.equal(value.overflow,false);
    assert.equal(value.height,headerHeight);
   }
   const last=await state(s);
   await jump(s,last.start+last.travel+1000);
   await waitUntil(async()=>!(await state(s)).hidden,'Saída inferior restaura header');
   await checkSticky(s,active);
   await jump(s,last.start+last.travel-10);
   await waitUntil(async()=>(await state(s)).hidden,'Reentrada oculta header');
   await jump(s,last.start-200);
   await waitUntil(async()=>!(await state(s)).hidden,'Saída superior restaura header');
   await checkSticky(s,active);
  }
  // Remoção da faixa longe do topo restaura o fundo sem limitar o sticky.
  const far=await h.evaluate(s,"document.getElementById('perguntas').getBoundingClientRect().top+scrollY-90");
  await jump(s,far);
  await h.evaluate(s,`window.__holidayNow=${end};dispatchEvent(new Event('focus'))`);
  await waitUntil(()=>h.evaluate(s,"!document.querySelector('[data-holiday-ribbon]')&&!document.querySelector('#topo').hasAttribute('data-holiday-background')"),'Encerramento em página rolada');
  await checkSticky(s,false);
  await jump(s,0);
  assert.equal((await state(s)).height,headerHeight);assert.equal((await state(s)).headerTop,0);
  results.push({width,name,passed:true});
  await h.send('Page.close',{},s);
 }
 assert.deepEqual(h.logs.errors,[]);assert.deepEqual(h.logs.console,[]);assert.deepEqual(h.logs.httpErrors,[]);
} catch(error) {failed=error.stack;}
finally {await writeFile(output+'/report.json',JSON.stringify({baseUrl,results,failed,logs:h.logs},null,2));await h.stop();}
console.log(JSON.stringify({output,checks:results.length,passed:!failed,failed}));
if(failed)process.exitCode=1;

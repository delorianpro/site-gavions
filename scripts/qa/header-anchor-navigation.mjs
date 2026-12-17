import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { openHarness, sleep, waitUntil } from "./browser.mjs";
import { baseUrl, outputDir } from "./config.mjs";

const groups=process.env.QA_ANCHOR_GROUP?.split(',');
const run=name=>!groups||groups.includes(name);
const output=outputDir('header-anchor-navigation'+(groups?'-'+groups.join('-'):''));
const h=await openHarness(output),results=[],traces=[];
let session,failed;
const ids=['inicio','cameras','alertas','protecao','imoveis'];
const probe=`(()=>{
 const root=document.querySelector('[data-app-tour]'),header=document.querySelector('[data-header]'),phone=root.querySelector('[data-phone]');
 const box=e=>e.getBoundingClientRect().toJSON();
 return {y:scrollY,hash:location.hash,phase:root.dataset.tourPhase,step:root.dataset.activeStep,navigating:root.hasAttribute('data-section-navigation'),
  selected:root.querySelector('[aria-selected=true]').id,screen:root.querySelector('[data-screen-active=true]').dataset.tourScreen,
  start:box(root).top+scrollY-(innerWidth>=700?box(header).height:0),travel:box(root).height-box(root.firstElementChild).height,
  menu:box(root.querySelector('[data-tour-menu]')),root:box(root),phone:box(phone),count:root.querySelectorAll('[data-phone]').length,
  samePhone:phone===window.__anchorPhone,header:box(header),hidden:header.inert,visibility:getComputedStyle(header).visibility,
  headerPosition:getComputedStyle(header).position,overflow:document.documentElement.scrollWidth>innerWidth};
})()`;
const state=s=>h.evaluate(s,probe);
const targetProbe=id=>`(()=>{const e=document.getElementById(${JSON.stringify(id)}),s=getComputedStyle(e),p=getComputedStyle(document.documentElement),max=document.documentElement.scrollHeight-innerHeight;return {y:scrollY,target:Math.max(0,Math.min(max,e.getBoundingClientRect().top+scrollY-(parseFloat(p.scrollPaddingTop)||0)-(parseFloat(s.scrollMarginTop)||0))),hash:location.hash}})()`;
async function create(label,width=1440,height=900,reduced=false,query='') {
 session=await h.createPage(label,{width,height,mobile:width<700,reduced,readOnly:true,query,
  extraInit:`Date.now=()=>${Date.parse('2026-12-20T12:00:00-03:00')};`});
 await h.evaluate(session,"void(window.__anchorPhone=document.querySelector('[data-app-tour] [data-phone]'))");
 return session;
}
async function close(s) {await h.send('Page.close',{},s);session=null;}
function record(name,detail) {results.push({name,passed:true,detail});console.log(JSON.stringify({name,passed:true}));}
async function arrive(s,id,hash=true) {
 let previous=NaN,stable=0;
 await waitUntil(async()=>{
  const v=await h.evaluate(s,targetProbe(id));
  stable=Math.abs(v.y-previous)<.5?stable+1:0;previous=v.y;
  return Math.abs(v.y-v.target)<=1.1&&stable>=3&&(!hash||v.hash==='#'+id);
 },'Chegada final a #'+id);
 // The presentation must not reclaim the destination after native scroll ends.
 const frames=await h.evaluate(s,`new Promise(resolve=>{const samples=[];function frame(){samples.push(${targetProbe(id)});if(samples.length<8)requestAnimationFrame(frame);else resolve(samples)}requestAnimationFrame(frame)})`);
 assert.ok(frames.every(v=>Math.abs(v.y-v.target)<=1.1),'Permanece no destino após estabilizar');
 const v=await state(s);assert.equal(v.overflow,false);assert.equal(v.headerPosition,'sticky');assert.equal(v.count,1);assert.equal(v.samePhone,true);assert.equal(v.navigating,false,'Suspensão encerrada no destino');
 return v;
}
async function click(s,selector) {
 const p=await h.evaluate(s,`(()=>{const e=document.querySelector(${JSON.stringify(selector)}),r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2,width:r.width,height:r.height,inert:!!e.closest('[inert]'),hit:e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}})()`);
 assert.ok(p.width>0&&p.height>0&&!p.inert&&p.hit,'Controle disponível: '+selector);
 await h.send('Input.dispatchMouseEvent',{type:'mousePressed',x:p.x,y:p.y,button:'left',clickCount:1},s);
 await h.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x,y:p.y,button:'left',clickCount:1},s);
}
async function key(s,value) {
 const codes={Enter:13,ArrowDown:40,ArrowUp:38,ArrowRight:39,ArrowLeft:37,Home:36,End:35,PageDown:34,PageUp:33};
 await h.send('Input.dispatchKeyEvent',{type:'keyDown',key:value,code:value,windowsVirtualKeyCode:codes[value],...(value==='Enter'?{text:'\r',unmodifiedText:'\r'}:{})},s);
 await h.send('Input.dispatchKeyEvent',{type:'keyUp',key:value,code:value,windowsVirtualKeyCode:codes[value]},s);
}
async function jump(s,y) {
 await h.evaluate(s,`scrollTo({top:${y},behavior:'instant'})`);
 await h.evaluate(s,'new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
}
async function watch(s) {await h.evaluate(s,`window.__anchorFrames=[];window.__anchorWatch=true;requestAnimationFrame(function frame(){if(!window.__anchorWatch)return;window.__anchorFrames.push(${probe});requestAnimationFrame(frame)})`);}
async function finish(s,name) {
 const frames=await h.evaluate(s,'window.__anchorWatch=false;window.__anchorFrames');traces.push({name,frames});
 assert.ok(frames.length>3);assert.ok(frames.every(v=>v.phase!=='entering'&&v.phase!=='active'),'Âncora tem prioridade durante todo o percurso');
}
async function inFlight(s) {
 await waitUntil(async()=>{const v=await state(s);return v.navigating&&v.y>v.start-350&&v.y<v.start+v.travel-100},'Percurso atravessa O App');
}
async function active(s,step) {
 await waitUntil(async()=>{const v=await state(s);return v.phase==='active'&&v.hidden&&(!step||v.step===step)&&v.screen===v.step&&v.selected==='t-'+v.step},'Apresentação retomada por gesto/menu');
 return state(s);
}
async function wheel(s,delta=100) {await h.send('Input.dispatchMouseEvent',{type:'mouseWheel',x:10,y:400,deltaX:0,deltaY:delta},s);}
try {
 if(run('anchors'))for(const [width,height,reduced] of [[1440,900,false],[1366,768,false],[980,800,false],[700,900,false],[390,844,false],[320,568,false],[1440,900,true],[390,844,true]]) {
  const s=await create(`anchors-${width}-${reduced}`,width,height,reduced);
  const destinations=await h.evaluate(s,"[...document.querySelectorAll('[data-header] a')].filter(e=>e.getBoundingClientRect().width>0).map(e=>e.hash.slice(1))");
  for(const from of ['above','below'])for(const id of destinations) {
   const position=from==='above'?0:await h.evaluate(s,"document.getElementById('demonstracao').getBoundingClientRect().top+scrollY-76");
   await jump(s,position);await watch(s);
   await click(s,`[data-header] a[href="#${id}"]`);
   const v=await arrive(s,id);await finish(s,`${width}-${reduced}-${from}-${id}`);
   assert.equal(v.hidden,false,'Header restaurado no destino');
   record(`${width} ${reduced?'reduced':'motion'} ${from} -> #${id}`,{y:v.y,hash:v.hash});
  }
  await close(s);
 }
 if(run('history')) {
  const s=await create('history');
  for(const id of ['recursos','perguntas']) {await click(s,`[data-header] a[href="#${id}"]`);await arrive(s,id);}
  await h.evaluate(s,'history.back()');await arrive(s,'recursos');record('History Back chega ao destino anterior');
  await h.evaluate(s,'history.forward()');await arrive(s,'perguntas');record('History Forward preserva destino e hash');
  await h.evaluate(s,"location.hash='#central'");await arrive(s,'central');record('Mudança direta de hash atravessa a apresentação');
  await h.evaluate(s,'history.back()');await arrive(s,'perguntas');record('Back após mudança direta de hash');
  for(const id of ['como-funciona','perguntas']) {await click(s,`[data-header] a[href="#${id}"]`);await arrive(s,id);}
  await h.evaluate(s,'history.back()');await arrive(s,'como-funciona');record('Back atravessa O App no sentido superior');
  await h.evaluate(s,'history.forward()');await arrive(s,'perguntas');record('Forward atravessa O App no sentido inferior');
  await close(s);
  for(const [width,reduced,id] of [[1440,false,'app'],[1440,false,'recursos'],[1440,false,'demonstracao'],[390,false,'recursos'],[390,true,'perguntas']]) {
   const s=await create(`direct-${width}-${id}`,width,900,reduced,'#'+id);await arrive(s,id);record(`URL direta ${width} #${id}`);await close(s);
  }
 }
 if(run('consecutive')) {
  const s=await create('consecutive');
  const length=await h.evaluate(s,'history.length');
  await click(s,'[data-header] a[href="#demonstracao"]');
  await waitUntil(()=>h.evaluate(s,'scrollY>200&&scrollY<3000'),'Primeira âncora ainda em movimento');
  await click(s,'[data-header] a[href="#central"]');await arrive(s,'central');
  assert.equal(await h.evaluate(s,'history.length'),length+2,'Uma entrada nativa por clique');record('Segundo clique substitui destino em movimento');
  await h.evaluate(s,'history.back()');
  await arrive(s,'demonstracao');
  record('Back após cliques consecutivos chega à âncora anterior');
  await close(s);
 }
 if(run('keyboard')) {
  const s=await create('keyboard');
  for(const id of ['recursos','demonstracao','topo']) {
   await h.evaluate(s,`document.querySelector('[data-header] a[href="#${id}"]').focus({preventScroll:true})`);
   await key(s,'Enter');await arrive(s,id);record('Enter no link #'+id);
  }

  for(const [keyValue,edge] of [['Home','start'],['End','end']]) {
   await jump(s,0);
   await click(s,'[data-header] a[href="#demonstracao"]');await inFlight(s);
   await h.send('Input.dispatchKeyEvent',{type:'keyDown',key:keyValue,code:keyValue,windowsVirtualKeyCode:keyValue==='Home'?36:35,modifiers:2},s);
   await h.send('Input.dispatchKeyEvent',{type:'keyUp',key:keyValue,code:keyValue,windowsVirtualKeyCode:keyValue==='Home'?36:35},s);
   await waitUntil(()=>h.evaluate(s,`Math.abs(scrollY-(${edge==='start'?'0':'document.documentElement.scrollHeight-innerHeight'}))<=1&&!document.querySelector('[data-app-tour]').hasAttribute('data-section-navigation')`),'Ctrl+'+keyValue+' chega ao limite e libera controle');
   record('Ctrl+'+keyValue+' interrompe âncora e preserva navegação nativa');
  }
  await close(s);
 }
 if(run('from-app'))for(const [width,height,reduced] of [[1440,900,false],[390,844,false],[1440,900,true],[390,844,true]]) {
  const s=await create(`from-app-${width}-${reduced}`,width,height,reduced);
  for(const id of ['perguntas','topo']) {
   const v=await state(s);
   await jump(s,v.start+v.travel*.3);
   if(width>=700)await active(s);
   else await waitUntil(async()=>(await state(s)).hidden,'Cena mobile imersiva antes da navegação');
   assert.equal((await state(s)).hidden,true,'Navegação começa na apresentação ativa');
   // The immersive header is intentionally inert. Exercise a native fragment
   // change from that context, without clicking an unavailable header control.
   await h.evaluate(s,`location.hash=${JSON.stringify('#'+id)}`);
   const arrived=await arrive(s,id);
   assert.equal(arrived.hidden,false,'Saída da apresentação restaura header');
   record(`${width} ${reduced?'reduced':'motion'} active O App -> #${id}`,{y:arrived.y,hash:arrived.hash});
  }
  await close(s);
 }
 if(run('interrupt'))for(const input of ['wheel','keyboard','pointer','menu','touch']) {
  const mobile=input==='touch',s=await create('interrupt-'+input,mobile?390:1440,mobile?844:900);
  const approach=await state(s);
  await jump(s,approach.start-600);
  await click(s,'[data-header] a[href="#demonstracao"]');await inFlight(s);
  if(input==='wheel')await wheel(s);
  if(input==='keyboard')await key(s,'ArrowDown');
  if(input==='pointer') {
   await h.send('Input.dispatchMouseEvent',{type:'mousePressed',x:5,y:400,button:'left',clickCount:1},s);
   await h.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:5,y:400,button:'left',clickCount:1},s);
   await wheel(s);
  }
  if(input==='menu') {
   await waitUntil(async()=>{const v=await state(s);return v.navigating&&Math.abs(v.menu.top-v.header.height)<1&&v.menu.bottom<900},'Menu fixado e clicável durante percurso');
   await click(s,'#t-alertas');
  }
  if(input==='touch') {
   const x=await h.evaluate(s,"document.querySelector('[data-app-tour]').getBoundingClientRect().left+6");
   await h.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y:500}]},s);
   for(let i=1;i<=8;i++){await h.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:500-i*25}]},s);await sleep(35);}
   await h.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]},s);
   await waitUntil(async()=>!(await state(s)).navigating,'Toque encerra suspensão');
   await sleep(350);
   const v=await h.evaluate(s,targetProbe('demonstracao'));assert.ok(Math.abs(v.y-v.target)>1000,'Swipe interrompe navegação programática');
   const mobileState=await state(s);
   await jump(s,mobileState.start+mobileState.travel*.25);
   await waitUntil(async()=>(await state(s)).hidden,'Retorno à cena mobile');
   await click(s,'#t-alertas');await waitUntil(async()=>(await state(s)).step==='alertas','Menu mobile continua disponível');
  } else {
   const current=await active(s,input==='menu'?'alertas':undefined);
   assert.equal(current.navigating,false,'Interrupção encerra suspensão');
   assert.ok(Math.abs((await h.evaluate(s,targetProbe('demonstracao'))).y-(await h.evaluate(s,targetProbe('demonstracao'))).target)>1000);
   if(ids.indexOf(current.step)<4) {
    await sleep(350);await key(s,'ArrowDown');await active(s,ids[ids.indexOf(current.step)+1]);
   }
  }
  record('Interrupção por '+input+' libera controle e preserva interação');await close(s);
 }
 assert.deepEqual(h.logs.errors,[]);assert.deepEqual(h.logs.console,[]);assert.deepEqual(h.logs.httpErrors,[]);
} catch(error) {
 failed=error.stack;
 if(session){try{await h.screenshot(session,'failure.png');traces.push({name:'failure',state:await state(session)});}catch{}}
} finally {
 await writeFile(output+'/report.json',JSON.stringify({baseUrl,results,failed,traces,logs:h.logs},null,2));await h.stop();
}
console.log(JSON.stringify({output,checks:results.length,passed:!failed,failed}));
if(failed)process.exitCode=1;

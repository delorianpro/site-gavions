import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { openHarness, sleep } from './browser.mjs';
import { outputDir } from './config.mjs';

const h=await openHarness(outputDir('app-tour-mobile-card'));
const baselineOnly=process.env.QA_CARD_BASELINE==='1';
const baseline=process.env.QA_CARD_BASELINE_DIR?JSON.parse(await readFile(process.env.QA_CARD_BASELINE_DIR+'/report.json','utf8')):null;
const ids=['inicio','cameras','alertas','protecao','imoveis'];
const axe=await readFile(createRequire(import.meta.url).resolve('axe-core/axe.min.js'),'utf8');
const results=[],states=[],traces=[];
const snapshot=`(()=>{
 const root=document.querySelector('[data-app-tour]'),stage=root.firstElementChild,phone=root.querySelector('[data-phone]');
 const panel=root.querySelector('[role=tabpanel][data-active=true]'),card=panel.parentElement,details=panel.querySelector('[data-tour-details]');
 const menu=root.querySelector('[role=tablist]'),cta=panel.querySelector('button[aria-expanded]');
 const rect=e=>{const r=e.getBoundingClientRect();return {left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height}};
 const textStyle=e=>{const s=getComputedStyle(e);return{font:s.font,color:s.color,lineHeight:s.lineHeight}};
 return{active:root.dataset.activeStep,screen:root.querySelector('[data-tour-screen]:not([hidden])').dataset.tourScreen,panel:panel.id,tab:menu.querySelector('[aria-selected=true]').id,
  phone:rect(phone),samePhone:phone===window.__cardPhone,count:root.querySelectorAll('[data-phone]').length,
  card:rect(card),menu:rect(menu),indicator:rect(menu.querySelector('[data-tour-indicator]')),panelRect:rect(panel),details:rect(details),cta:rect(cta),
  root:rect(root),stage:rect(stage),y:scrollY,documentHeight:document.documentElement.scrollHeight,expanded:root.dataset.expanded==='true',
  summary:panel.querySelector('p').textContent,copy:details.textContent,textStyles:[...panel.querySelectorAll('h3,p,li,button')].map(textStyle),
  detailsScroll:details.scrollTop,detailsHeight:details.scrollHeight,detailsClient:details.clientHeight,
  background:getComputedStyle(card).backgroundImage,border:getComputedStyle(card).borderTopWidth,radius:getComputedStyle(card).borderTopLeftRadius,
  pagination:root.querySelectorAll('[role=progressbar][aria-label="Etapas do app"]').length,tabsBar:rect(menu.parentElement),
  ctaStyle:{color:getComputedStyle(cta).color,weight:getComputedStyle(cta).fontWeight,border:getComputedStyle(cta).borderTopWidth,icon:cta.querySelector('svg').getBoundingClientRect().width},
  overflow:document.documentElement.scrollWidth>innerWidth,cardOverflow:card.scrollWidth>card.clientWidth,
  start:root.getBoundingClientRect().top+scrollY-(innerWidth<700?0:document.querySelector('[data-header]').getBoundingClientRect().height),
  step:(root.getBoundingClientRect().height-stage.getBoundingClientRect().height)/5,
  frameTarget:root.querySelector('[data-tour-screen]:not([hidden])').querySelector('button[aria-label="Ver todos os imóveis"]')?.getBoundingClientRect().bottom,
  animations:root.getAnimations({subtree:true}).filter(a=>a.playState==='running').length};
})()`;
const state=sid=>h.evaluate(sid,snapshot);
const near=(a,b)=>['left','top','width','height'].every(k=>Math.abs(a[k]-b[k])<.6);
const inside=s=>s.card.left>=s.phone.left+4&&s.card.right<=s.phone.right-4&&s.card.bottom<=s.phone.bottom-4&&s.card.top>=s.phone.top-1;
const synced=(s,id)=>s.active===id&&s.screen===id&&s.tab==='t-'+id&&s.panel==='p-'+id;
function check(name,pass,details){results.push({name,pass:!!pass,details});console.log(JSON.stringify({name,pass:!!pass}));assert.ok(pass,name)}
async function select(sid,id){await h.evaluate(sid,`document.getElementById('t-${id}').click();document.activeElement.blur();(()=>{const root=document.querySelector('[data-app-tour]'),step=(root.getBoundingClientRect().height-root.firstElementChild.getBoundingClientRect().height)/5;if(step)scrollTo({top:root.getBoundingClientRect().top+scrollY-(innerWidth<700?0:document.querySelector('[data-header]').getBoundingClientRect().height)+(${ids.indexOf(id)}+.5)*step,behavior:'instant'})})()`);await sleep(400)}
async function tap(sid,selector){const point=await h.evaluate(sid,`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2}})()`);await h.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]},sid);await h.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]},sid);await sleep(360)}
async function watch(sid){await h.evaluate(sid,`window.__cardFrames=[];window.__cardWatching=true;requestAnimationFrame(function sample(){window.__cardFrames.push(${snapshot});if(window.__cardWatching)requestAnimationFrame(sample)})`)}
async function finish(sid,name,phone,bottom){const frames=await h.evaluate(sid,'window.__cardWatching=false;window.__cardFrames');traces.push({name,frames});check(name+' stays inside the same fixed phone in every frame',frames.length>5&&frames.every(s=>s.samePhone&&s.count===1&&near(s.phone,phone)&&inside(s)&&Math.abs(s.card.bottom-bottom)<.6&&synced(s,s.active)),{frames:frames.length})}
let failed;
try{
 for(const [width,height]of[[1440,1000],[1366,768],[820,1180]]){
  const name=width+'x'+height,sid=await h.createPage(name,{width,height,readOnly:true});
  await h.evaluate(sid,`void(window.__cardPhone=document.querySelector('#app [data-phone]'))`);
  for(const id of ids){await select(sid,id);const s=await state(sid);states.push({name,id,...s});await h.screenshot(sid,name+'-'+id+'.png');
   const old=baseline?.states.find(b=>b.name===name&&b.id===id);
   if(!baselineOnly&&old)check(name+' desktop unchanged '+id,near(s.phone,old.phone)&&near(s.card,old.card)&&near(s.menu,old.menu)&&near(s.indicator,old.indicator)&&s.summary===old.summary&&s.copy===old.copy&&JSON.stringify(s.textStyles)===JSON.stringify(old.textStyles),s);
  }
  await h.send('Page.close',{},sid);
 }
 for(const [width,height]of[[320,568],[360,640],[375,667],[390,844],[414,896],[430,932]]){
  const name=width+'x'+height,sid=await h.createPage(name,{width,height,mobile:true,readOnly:true});
  await h.evaluate(sid,`void(window.__cardPhone=document.querySelector('#app [data-phone]'))`);
  await select(sid,'inicio');let s=await state(sid);const phone=s.phone;
  if(baselineOnly){states.push({name,id:'inicio',...s});await h.screenshot(sid,name+'-before.png');await h.send('Page.close',{},sid);continue}
  const old=baseline?.states.find(b=>b.name===name&&b.id==='inicio');
  if(old)check(name+' reclaims pagination space without changing the scroll track',phone.width>=old.phone.width&&Math.abs(phone.bottom-old.phone.bottom)<1&&Math.abs(s.root.height-old.root.height)<1&&s.step===old.step&&near(s.menu,old.menu),s);
  check(name+' removes pagination and its reserved row',s.pagination===0&&Math.abs(s.tabsBar.bottom-s.menu.bottom)<1,s);
  for(const id of ids){
   await select(sid,id);s=await state(sid);states.push({name,id,state:'collapsed',...s});
   check(name+' collapsed card '+id,inside(s)&&near(s.phone,phone)&&s.card.top>s.phone.top+s.phone.height*.45&&s.border==='1px'&&s.radius!=='0px'&&!s.overflow&&!s.cardOverflow&&synced(s,id),s);
   check(name+' gradient and prominent expansion action '+id,s.background.includes('linear-gradient')&&s.ctaStyle.border==='1px'&&Number(s.ctaStyle.weight)>=700&&s.ctaStyle.icon>=20,s.ctaStyle);
   await h.screenshot(sid,name+'-'+id+'-collapsed.png');
   const before=s;await watch(sid);await tap(sid,'[role=tabpanel][data-active=true] button[aria-expanded]');s=await state(sid);
   check(name+' CTA expands inside card '+id,s.expanded&&inside(s)&&s.details.top>=s.card.top&&s.details.bottom<=s.cta.top+1&&s.detailsClient>25&&s.cta.bottom<=s.card.bottom&&s.y===before.y&&s.documentHeight===before.documentHeight&&s.root.height===before.root.height&&!s.cardOverflow,s);
   await finish(sid,name+' expansion '+id,phone,before.card.bottom);
   await h.screenshot(sid,name+'-'+id+'-expanded.png');
   const p=await h.evaluate(sid,`(()=>{const r=document.querySelector('[role=tabpanel][data-active=true] [data-tour-details]').getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+Math.min(40,r.height/2)}})()`);
   await h.send('Input.dispatchMouseEvent',{type:'mouseWheel',x:p.x,y:p.y,deltaX:0,deltaY:150},sid);await sleep(180);
   s=await state(sid);check(name+' internal reading does not scroll page '+id,s.active===id&&s.y===before.y&&(s.detailsHeight<=s.detailsClient+1||s.detailsScroll>0),s);
   await h.evaluate(sid,`document.querySelector('[role=tabpanel][data-active=true] [data-tour-details]').scrollTop=1e6`);s=await state(sid);
   check(name+' all long copy remains reachable '+id,s.detailsScroll+s.detailsClient>=s.detailsHeight-2&&s.copy===before.copy,s);
   await watch(sid);await tap(sid,'[role=tabpanel][data-active=true] button[aria-expanded]');s=await state(sid);
   check(name+' CTA collapses without moving phone '+id,!s.expanded&&s.y===before.y&&near(s.card,before.card)&&near(s.phone,phone),s);
   await finish(sid,name+' collapse '+id,phone,before.card.bottom);
  }
  await select(sid,'inicio');s=await state(sid);await watch(sid);
  for(const id of['imoveis','cameras','protecao','alertas','inicio'])await tap(sid,'#t-'+id);
  await finish(sid,name+' menu transitions',phone,s.card.bottom);
  await watch(sid);await h.evaluate(sid,`document.getElementById('t-imoveis').click();setTimeout(()=>document.getElementById('t-cameras').click(),60);setTimeout(()=>document.getElementById('t-protecao').click(),120)`);await sleep(500);
  check(name+' rapid nonconsecutive selections stay synchronized',synced(await state(sid),'protecao')&&near((await state(sid)).phone,phone));
  await finish(sid,name+' rapid transitions',phone,s.card.bottom);
  // Touch the line edges, away from its text/icon, and inspect pressed feedback.
  const edge=await state(sid),point={x:edge.cta.left+3,y:edge.cta.top+edge.cta.height/2};
  await h.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]},sid);await sleep(100);
  const feedback=await h.evaluate(sid,`(()=>{const b=document.querySelector('[role=tabpanel][data-active=true] button[aria-expanded]');return{active:b.matches(':active')||b.dataset.pressed==='true',background:getComputedStyle(b).backgroundColor,hit:document.elementFromPoint(${point.x},${point.y})?.closest('button')===b}})()`);
  check(name+' whole CTA line provides pressed feedback',feedback.active&&feedback.hit&&feedback.background!=='rgba(0, 0, 0, 0)',feedback);
  await h.screenshot(sid,name+'-cta-pressed.png');
  await h.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]},sid);await sleep(360);
  check(name+' CTA left edge expands the content',(await state(sid)).expanded);
  const right=await state(sid),rightPoint={x:right.cta.right-3,y:right.cta.top+right.cta.height/2};
  await h.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[rightPoint]},sid);await h.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]},sid);await sleep(360);
  check(name+' CTA right edge collapses the content',!(await state(sid)).expanded);
  await h.evaluate(sid,axe);
  for(const expanded of[false,true]){
   if(expanded)await tap(sid,'[role=tabpanel][data-active=true] button[aria-expanded]');
   const violations=await h.evaluate(sid,`axe.run(document.querySelector('#app'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa','best-practice']}}).then(r=>r.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})))`);
   check(name+' accessibility '+(expanded?'expanded':'collapsed'),violations.length===0,violations);
  }
  await h.send('Page.close',{},sid);
 }
 if(!baselineOnly){const sid=await h.createPage('reduced',{width:320,height:568,mobile:true,reduced:true,readOnly:true});await h.evaluate(sid,`void(window.__cardPhone=document.querySelector('#app [data-phone]'))`);await select(sid,'alertas');await tap(sid,'[role=tabpanel][data-active=true] button[aria-expanded]');const s=await state(sid);check('reduced motion preserves anchored expansion without animation',s.expanded&&inside(s)&&s.animations===0,s)}
 check('no runtime or hydration errors',h.logs.errors.length===0&&h.logs.console.length===0,{errors:h.logs.errors,console:h.logs.console});
}catch(error){failed=String(error)}finally{await writeFile(h.output+'/report.json',JSON.stringify({results,states,traces,failed,errors:h.logs.errors,console:h.logs.console},null,2));await h.stop()}
if(failed)throw new Error(failed);

import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { openHarness, sleep, waitUntil } from './browser.mjs';
import { outputDir } from './config.mjs';

const h=await openHarness(outputDir('app-tour-fidelity'));
const ids=['inicio','cameras','alertas','protecao','imoveis'];
const bulletCounts={inicio:3,cameras:3,alertas:4,protecao:4,imoveis:3};
const baseline=process.env.QA_FIDELITY_BASELINE_DIR?JSON.parse(await readFile(process.env.QA_FIDELITY_BASELINE_DIR+'/report.json','utf8')):null;
const results=[],states=[];
const axe=await readFile(createRequire(import.meta.url).resolve('axe-core/axe.min.js'),'utf8');
const snapshot=`(()=>{
 const root=document.querySelector('[data-app-tour]'),panel=root.querySelector('[role=tabpanel][data-active=true]'),screen=root.querySelector('[data-tour-screen]:not([hidden])'),app=screen.firstElementChild,body=app.querySelector('[class*=appBody]');
 const rect=e=>{const r=e.getBoundingClientRect();return{left:r.left,top:r.top,width:r.width,height:r.height,bottom:r.bottom,right:r.right}};
 const phone=root.querySelector('[data-phone]'),menu=root.querySelector('[role=tablist]'),style=getComputedStyle(app);
 const overflows=[body,...body.querySelectorAll('[class*=pcard]')].filter(e=>e.scrollHeight>e.clientHeight+2||e.scrollWidth>e.clientWidth+2).map(e=>({class:e.className,scroll:e.scrollHeight,client:e.clientHeight}));
 return{active:root.dataset.activeStep,screen:screen.dataset.tourScreen,tab:menu.querySelector('[aria-selected=true]').id,phone:rect(phone),menu:rect(menu),rootHeight:root.getBoundingClientRect().height,stageHeight:root.firstElementChild.getBoundingClientRect().height,mode:root.dataset.scrollytelling,heading:panel.querySelector('h3').textContent,bullets:[...panel.querySelectorAll('li')].map(e=>e.textContent),font:parseFloat(getComputedStyle(panel.querySelector('li')).fontSize),text:app.textContent,colors:{bg:style.backgroundColor,blue:style.getPropertyValue('--app-blue'),green:style.getPropertyValue('--app-green')},images:[...app.querySelectorAll('img')].map(e=>({src:e.getAttribute('src'),loaded:e.complete&&e.naturalWidth>0})),illustrations:app.querySelectorAll('use[href^="#bg-"]').length,overflows,phoneCount:root.querySelectorAll('[data-phone]').length,pageOverflow:document.documentElement.scrollWidth>innerWidth,controls:[...app.querySelectorAll('button')].map(e=>e.getAttribute('aria-label')??e.dataset.appNavigation)};
})()`;
const state=sid=>h.evaluate(sid,snapshot);
function check(name,pass,details){results.push({name,pass:!!pass,details});console.log(JSON.stringify({name,pass:!!pass}));}
let failed;
try{
 for(const [width,height]of[[1440,900],[1366,650],[700,700],[320,568],[390,844],[430,932],[568,320]]){
  const name=width+'x'+height,sid=await h.createPage(name,{width,height,mobile:width<700,readOnly:true});
  if(width===1440)await h.evaluate(sid,axe);
  for(const id of ids){
   await h.evaluate(sid,`document.getElementById('t-${id}').click();document.activeElement.blur()`);await sleep(950);
   await waitUntil(()=>h.evaluate(sid,`document.querySelector('[data-app-tour]').getAnimations({subtree:true}).every(a=>a.playState!=='running')&&[...document.querySelector('[data-tour-screen]:not([hidden])').querySelectorAll('img')].every(i=>i.complete&&i.naturalWidth>0)`),'settled UI and local media');
   const s=await state(sid);states.push({name:name+'-'+id,...s});
   check(name+' '+id+' same tour content, navigation and single phone',s.active===id&&s.screen===id&&s.tab==='t-'+id&&s.phoneCount===1&&s.bullets.length===bulletCounts[id]&&!s.pageOverflow,s);
   check(name+' '+id+' no internal clipping',s.overflows.length===0,s.overflows);
   check(name+' '+id+' isolated app palette and fictional data',s.colors.bg==='rgb(4, 9, 21)'&&s.colors.blue!==s.colors.green&&!/Delorian|V-Falatian|Obra Jardim Europa/.test(s.text),s.colors);
   if(width===1440){const violations=await h.evaluate(sid,`axe.run(document.querySelector('#app'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa','best-practice']}}).then(r=>r.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})))`);check(id+' app accessibility',violations.length===0,violations);}
   if(id==='cameras'||id==='alertas')check(name+' '+id+' local camera media instead of illustrations',s.illustrations===0&&s.images.every(i=>i.loaded)&&s.images.filter(i=>i.src.includes('/na-pratica/derived/')).length===(id==='cameras'?6:3),s.images);
   const old=baseline?.states.find(x=>x.name===name+'-'+id);
   // Native scroll rounding can shift a natural-flow sticky position by a
   // fraction of a pixel when the preceding Hero changes height.
   if(old)check(name+' '+id+' original outside geometry and approved copy',s.phone.left===old.phone.left&&s.phone.width===old.phone.width&&s.phone.height===old.phone.height&&s.menu.left===old.menu.left&&s.menu.width===old.menu.width&&s.menu.height===old.menu.height&&Math.abs((s.phone.top-s.menu.top)-(old.phone.top-old.menu.top))<1&&s.rootHeight===old.rootHeight&&s.stageHeight===old.stageHeight&&s.mode===old.mode&&s.heading===old.heading&&JSON.stringify(s.bullets)===JSON.stringify(old.bullets)&&s.font===old.font,{current:s,prior:old});
   // Crop the captured viewport in canvas. CDP document-coordinate clipping
   // can return blank pixels while the handset is in its sticky scene.
   const shot=await h.send('Page.captureScreenshot',{format:'png'},sid);
   await writeFile(h.output+'/'+name+'-'+id+'.png',Buffer.from(shot.data,'base64'));
   const png=await h.evaluate(sid,`(async()=>{const image=new Image();image.src='data:image/png;base64,'+${JSON.stringify(shot.data)};await image.decode();const r=${JSON.stringify(s.phone)},c=document.createElement('canvas'),x=Math.floor(r.left),y=Math.floor(r.top);c.width=Math.ceil(r.right)-x;c.height=Math.ceil(r.bottom)-y;c.getContext('2d').drawImage(image,x,y,c.width,c.height,0,0,c.width,c.height);return c.toDataURL('image/png').split(',')[1]})()`);
   await writeFile(h.output+'/'+name+'-'+id+'-phone.png',Buffer.from(png,'base64'));
  }
  await h.send('Page.close',{},sid);
 }
 check('no runtime, hydration or local asset errors',h.logs.errors.length===0&&h.logs.console.length===0&&h.logs.httpErrors.length===0,{errors:h.logs.errors,console:h.logs.console,http:h.logs.httpErrors});
}catch(error){failed=String(error)}finally{await writeFile(h.output+'/report.json',JSON.stringify({results,states,failed},null,2));await h.stop()}
if(failed)throw Error(failed);
assert.ok(results.every(r=>r.pass),'Fidelity checks failed; see report.json');

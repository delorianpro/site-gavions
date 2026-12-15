import {readFile,writeFile} from 'node:fs/promises';
import {openHarness,sleep,waitUntil} from './browser.mjs';
import {outputDir} from './config.mjs';
import {phoneScene,captions,captionBeats,reading} from '../../lib/na-pratica/timeline.ts';

const output=outputDir('simulation-media'),h=await openHarness(output),results=[];
const baseline=process.env.QA_MEDIA_BASELINE_DIR?JSON.parse(await readFile(`${process.env.QA_MEDIA_BASELINE_DIR}/geometry.json`,'utf8')):[];
let failure;
function check(name,pass,details){results.push({name,pass:!!pass,details});console.log(JSON.stringify(results.at(-1)));if(!pass)throw new Error(name);}
async function seek(sid,time){await h.evaluate(sid,`(()=>{const e=document.querySelector('[data-narrative-progress]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${time});e.dispatchEvent(new Event('input',{bubbles:true}))})()`);await waitUntil(()=>h.evaluate(sid,"document.querySelector('[data-narrative]').dataset.loading==='false'"),'frame preparation');}
const geometry=`(()=>{const s=document.querySelector('[data-narrative]'),rect=e=>e?.getBoundingClientRect().toJSON(),copy=s.querySelector('[class*="captionArea"]'),physical=s.querySelector('[data-physical-state]');return {mobile:s.dataset.mobileComposition==='portrait',stage:rect(s),phone:rect(s.querySelector('[data-narrative-phone] [data-phone]')),copy:rect(copy),caption:rect(copy.querySelector('[data-caption]')),texts:[...copy.querySelectorAll('p')].map(rect),physical:rect(physical),metadata:physical?.querySelector('span').textContent,radius:physical?getComputedStyle(physical).borderRadius:null,imageFit:physical?getComputedStyle(physical.querySelector('img')).objectFit:null,background:getComputedStyle(s.querySelector('[class*="phoneBackdrop"] img')).filter,controls:rect(s.querySelector('[data-narrative-play]').parentElement),layout:s.dataset.layout,preview:s.dataset.phonePreview,phoneCount:s.querySelectorAll('[data-narrative-phone]').length,overflow:document.documentElement.scrollWidth>innerWidth}})()`;
const inside=(a,b)=>a.left>=b.left-.5&&a.right<=b.right+.5&&a.top>=b.top-.5&&a.bottom<=b.bottom+.5;
const overlap=(a,b)=>a&&b&&a.left<b.right-1&&a.right>b.left+1&&a.top<b.bottom-1&&a.bottom>b.top+1;
const equal=(a,b)=>['x','y','width','height'].every(k=>Math.abs(a[k]-b[k])<.15);
try{
 for(const [width,height] of process.env.QA_QUICK?[[1440,900],[390,844],[320,568],[740,390]]:[[1440,900],[1366,600],[1366,540],[1280,600],[1080,800],[768,1024],[390,844],[320,568],[844,390],[740,390]]){
  const label=`${width}x${height}`,sid=await h.createPage(label,{width,height,mobile:width<768||height<500,reduced:true,readOnly:true});
  await h.evaluate(sid,"(()=>{const s=document.querySelector('[data-narrative]');scrollTo({top:s.getBoundingClientRect().top+scrollY-(matchMedia('(max-width:767px) and (orientation:portrait)').matches?12:document.querySelector('[data-header]').getBoundingClientRect().height+12),behavior:'instant'})})()");await sleep(200);
  await seek(sid,phoneScene('whatsapp').start+.8);const simple=await h.evaluate(sid,geometry),beforeSimple=baseline.find(b=>b.width===width&&b.height===height&&b.id==='whatsapp');
  if(beforeSimple)check(`phone/text-only composition is unchanged / ${label}`,equal(simple.stage,beforeSimple.stage)&&equal(simple.phone,beforeSimple.phone)&&equal(simple.caption,beforeSimple.caption),{before:beforeSimple,current:simple});
  await seek(sid,phoneScene('home-alert').start+.8);const paired=await h.evaluate(sid,geometry),before=baseline.find(b=>b.width===width&&b.height===height&&b.id==='home-alert');
  check(`fixed player and viewport-specific handset dimensions / ${label}`,equal(paired.stage,simple.stage)&&(paired.mobile?paired.phone.width<simple.phone.width&&paired.phone.height<simple.phone.height:Math.abs(paired.phone.width-simple.phone.width)<.1&&Math.abs(paired.phone.height-simple.phone.height)<.1&&(!before||Math.abs(paired.phone.width-before.phone.width)<.1&&Math.abs(paired.phone.height-before.phone.height)<.1)),{before,current:paired});
  check(`media remains 16:9 with camera, time and finish / ${label}`,Math.abs(paired.physical.width/paired.physical.height-16/9)<.01&&paired.metadata==='Entrada principal · 02:14'&&paired.radius===(paired.mobile?'10px':'8px')&&paired.imageFit==='contain'&&paired.background.includes('blur(10px)'),paired);
  if(paired.layout==='wide'){
   check(`larger media above reserved captions / ${label}`,paired.copy.top-paired.physical.bottom>=23&&paired.copy.top-paired.physical.bottom<=33&&Math.abs(paired.copy.left-paired.physical.left)<.1&&Math.abs(paired.copy.width-paired.physical.width)<.1&&(!before||equal(paired.physical,before.physical)),paired);
   const gap=paired.physical.left-paired.phone.right;
   check(`two balanced columns with 60–80px gap / ${label}`,gap>=59&&gap<=81&&Math.abs((paired.phone.left-paired.stage.left)-(paired.stage.right-paired.physical.right))<2,{gap,paired});
   if(width===1440&&height===900)check('desktop media is within the 620–680px reference',paired.physical.width>=620&&paired.physical.width<=680,paired.physical);
  }else if(paired.layout==='short')check(`media precedes captions on short screens / ${label}`,paired.copy.top>=paired.physical.bottom+11,paired);
  const close=captions.find(c=>c.id==='closeAlert'),protectedCopy=captions.find(c=>c.id==='protected');
  const samples=[phoneScene('home-entry').start+.2,close.start+.01,...captionBeats('closeAlert').map(b=>close.start+b.start+(b.kind==='title'?.7:b.typingDuration+.1)),close.start+captionBeats('closeAlert')[0].end+reading.gap/2,close.end-.1,protectedCopy.start+.5,...captionBeats('protected').slice(1).map(b=>protectedCopy.start+b.start+b.typingDuration+.1)];
  for(const time of samples){await seek(sid,time);const g=await h.evaluate(sid,geometry);
   check(`fixed media, handset and reserved legend / ${label}/${time.toFixed(2)}`,equal(g.phone,paired.phone)&&equal(g.physical,paired.physical)&&equal(g.copy,paired.copy)&&equal(g.stage,paired.stage)&&equal(g.controls,paired.controls),g);
   check(`all text fits without covering media or controls / ${label}/${time.toFixed(2)}`,g.texts.every(p=>inside(p,g.stage)&&p.bottom<=g.controls.top-1&&!overlap(p,g.physical)&&!overlap(p,g.phone)&&(!['wide','short'].includes(g.layout)||inside(p,g.copy)))&&inside(g.physical,g.stage)&&g.physical.bottom<g.controls.top&&!overlap(g.phone,g.physical)&&!g.overflow&&g.phoneCount===1,g);
  }
  for(const id of ['home-entry','home-alert','alert-closed','protected']){await seek(sid,phoneScene(id).start+.8);await h.screenshot(sid,`${label}-${id}.png`);}
  if(width===1440||width===390){
   const point=await h.evaluate(sid,"(()=>{const b=document.querySelector('[data-phone-expand]').getBoundingClientRect();return{x:b.x+b.width/2,y:b.y+b.height/2}})()");
   await h.send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...point},sid);await h.send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...point},sid);
   await waitUntil(()=>h.evaluate(sid,"document.fullscreenElement===document.querySelector('[data-phone-fit]')"),'phone expansion');
   check(`manual phone expansion preserves its framing / ${label}`,await h.evaluate(sid,"(()=>{const p=document.querySelector('[data-narrative-phone] [data-phone]').getBoundingClientRect();return p.x>=0&&p.y>=0&&p.right<=innerWidth&&p.bottom<=innerHeight&&document.querySelectorAll('[data-narrative-phone]').length===1})()"));
   await h.evaluate(sid,"document.querySelector('[data-phone-collapse]').click()");await waitUntil(()=>h.evaluate(sid,'!document.fullscreenElement'),'exit fullscreen');
   const restored=await h.evaluate(sid,geometry);check(`paired layout restores after expansion / ${label}`,equal(restored.phone,paired.phone)&&equal(restored.physical,paired.physical)&&equal(restored.copy,paired.copy));
  }
  await h.send('Page.close',{},sid);
 }
 check('no browser or asset errors',!h.logs.errors.length&&!h.logs.httpErrors.length,{errors:h.logs.errors,http:h.logs.httpErrors});
}catch(error){failure=error.stack;console.error(failure);}
finally{await writeFile(`${output}/report.json`,JSON.stringify({results,failure,logs:h.logs},null,2));await h.stop();}
if(failure)process.exitCode=1;

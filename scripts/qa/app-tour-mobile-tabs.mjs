import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { openHarness, sleep } from './browser.mjs';
import { outputDir } from './config.mjs';

// CDP touchscreen input deliberately crosses Chromium's native pan slop while
// remaining inside one button. Mouse clicks and motionless taps miss this bug.
const h = await openHarness(outputDir('app-tour-mobile-tabs'));
const ids = ['inicio', 'cameras', 'alertas', 'protecao', 'imoveis'];
const results = [], traces = [];
const diagnostic = process.env.QA_TAP_DIAGNOSTIC === '1';
const state = sid => h.evaluate(sid, `(() => {
  const root=document.querySelector('[data-app-tour]'), list=root.querySelector('[role=tablist]');
  const r=root.getBoundingClientRect(), s=root.firstElementChild.getBoundingClientRect();
  const selected=list.querySelector('[aria-selected=true]'), indicator=list.querySelector('[data-tour-indicator]');
  const a=selected.getBoundingClientRect(), b=indicator.getBoundingClientRect();
  return {active:root.dataset.activeStep, tab:selected.id, panel:root.querySelector('[data-active=true][role=tabpanel]').id,
    screen:root.querySelector('[data-tour-screen]:not([hidden])').dataset.tourScreen,
    aligned:Math.abs(a.left-b.left)<.4&&Math.abs(a.width-b.width)<.4,
    start:r.top+scrollY, step:(r.height-s.height)/5, y:scrollY, x:r.left+6,
    expanded:root.dataset.expanded, calls:window.dataLayer.filter(e=>e.event==='app_tab'), events:window.__tapEvents};
})()`);
function check(name, pass, details) {
  results.push({name, pass:!!pass, details});
  console.log(JSON.stringify({name, pass:!!pass}));
  if (!diagnostic) assert.ok(pass, name);
}
async function reset(sid, id) {
  await h.evaluate(sid, `document.getElementById('t-${id}').click();document.activeElement.blur()`);
  await sleep(350);
}
async function touch(sid, p, {dx=0, dy=0, cancel=false, moves=3, hold=15}={}) {
  await h.send('Input.dispatchTouchEvent', {type:'touchStart',touchPoints:[p]}, sid);
  for(let i=1;i<=moves;i++) {
    await h.send('Input.dispatchTouchEvent', {type:'touchMove',touchPoints:[{x:p.x+dx*i/moves,y:p.y+dy*i/moves}]}, sid);
    if(hold) await sleep(hold);
  }
  await h.send('Input.dispatchTouchEvent', {type:cancel?'touchCancel':'touchEnd',touchPoints:[]}, sid);
}
async function tap(sid, id, region, options={}) {
  const p=await h.evaluate(sid, `(() => {
    window.dataLayer=[];window.__tapEvents=[];
    const button=document.getElementById('t-${id}'), r=button.getBoundingClientRect();
    const child=button.querySelector(${JSON.stringify(region==='icon'?'[data-icon]':'span:last-child')}).getBoundingClientRect();
    return ${region==='left'?'{x:r.left+3,y:r.top+r.height/2}':region==='right'?'{x:r.right-3,y:r.top+r.height/2}':region==='top'?'{x:r.left+r.width/2,y:r.top+3}':region==='bottom'?'{x:r.left+r.width/2,y:r.bottom-3}':'{x:child.left+child.width/2,y:child.top+child.height/2}'};
  })()`);
  await touch(sid,p,options);
}
async function expect(sid,id,name,{aligned=false}={}) {
  const s=await state(sid);
  traces.push({name,...s});
  check(name,s.active===id&&s.tab==='t-'+id&&s.panel==='p-'+id&&s.screen===id&&(!aligned||s.aligned),s);
  check(name+' exactly one selection',s.calls.length===1&&s.calls[0].tab==='t-'+id,s.calls);
}
let failed;
try {
  for(const [width,height] of [[320,568],[390,844],[393,852],[430,932],[568,320]].filter(([w,h])=>!process.env.QA_TAP_VIEWPORT||process.env.QA_TAP_VIEWPORT===w+'x'+h)) {
    const name=width+'x'+height;
    const sid=await h.createPage(name,{width,height,mobile:true,readOnly:true});
    await h.evaluate(sid, `window.dataLayer=[];window.__tapEvents=[];
      for(const type of ['touchstart','touchmove','touchend','touchcancel','pointerdown','pointerup','pointercancel','click'])
        document.addEventListener(type,e=>{const row={type,target:e.target.closest?.('[data-tour-tab]')?.id,cancelable:e.cancelable};queueMicrotask(()=>{row.prevented=e.defaultPrevented;window.__tapEvents.push(row)})});`);
    await reset(sid,'inicio');
    for(const id of ids) {
      await tap(sid,id,'text');await sleep(350);
      await expect(sid,id,name+' stationary '+id,{aligned:true});
    }
    for(const region of ['text','icon','left','right','top','bottom']) {
      for(const [i,id] of ids.entries()) {
        await reset(sid,ids[(i+2)%5]);
        // All final coordinates remain inside the original button.
        const delta=region==='icon'?{dx:2,dy:4}:region==='text'?{dy:16}:region==='top'?{dy:17}:region==='bottom'?{dy:-17}:{dy:-16};
        await tap(sid,id,region,delta);await sleep(350);
        await expect(sid,id,name+' '+region+' '+id,{aligned:true});
      }
    }
    // No animation settling between selections, including long jumps/reversals.
    for(let i=0;i<25;i++) {
      const id=ids[(i*3+1)%5];
      await tap(sid,id,'text',{dy:i%2?16:-16,hold:0});await sleep(20);
      await expect(sid,id,name+' rapid '+i);
    }
    await sleep(350);check(name+' indicator settles after rapid taps',(await state(sid)).aligned);
    for(const expanded of [true,false]) {
      await reset(sid,'inicio');
      await h.evaluate(sid,`(()=>{const b=document.querySelector('[data-active=true][role=tabpanel] button[aria-expanded]');if(b.getAttribute('aria-expanded')!==${JSON.stringify(String(expanded))})b.click()})()`);
      await sleep(350);
      check(name+' card state '+expanded,(await state(sid)).expanded===String(expanded));
      await tap(sid,'protecao','text',{dy:16});await sleep(350);
      await expect(sid,'protecao',name+' tap with card '+expanded,{aligned:true});
    }
    for(const [label,options] of [['cancel',{dy:2,cancel:true}],['long swipe',{dy:55}],['horizontal drag',{dx:90}]]) {
      await reset(sid,'alertas');
      await tap(sid,'imoveis','text',options);await sleep(350);
      const s=await state(sid);
      check(name+' '+label+' does not select a tab',s.calls.length===0&&(label==='long swipe'?s.active!=='imoveis':s.active==='alertas'),s);
    }
    // A movement that returns to the button after crossing the intent threshold
    // must remain a scroll, even though its final displacement is small.
    await reset(sid,'alertas');
    const p=await h.evaluate(sid,`(()=>{window.dataLayer=[];const r=document.getElementById('t-imoveis').getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2}})()`);
    await h.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p]},sid);
    for(const dy of [45,16])await h.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x,y:p.y+dy}]},sid);
    await h.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]},sid);await sleep(350);
    check(name+' returning scroll does not select',(await state(sid)).calls.length===0);
    // Existing section swipe then an immediate menu selection.
    await reset(sid,'inicio');let s=await state(sid);
    await touch(sid,{x:s.x,y:220},{dy:-80});
    check(name+' section swipe advances once',(await state(sid)).active==='cameras');
    await tap(sid,'imoveis','text',{dy:16});await sleep(350);
    await expect(sid,'imoveis',name+' immediately after swipe',{aligned:true});
    // Exit naturally from both boundaries, then reenter and use the menu.
    for(const [id,dy] of [['inicio',110],['imoveis',-110]]) {
      await reset(sid,id);s=await state(sid);
      await touch(sid,{x:s.x,y:250},{dy});await sleep(450);
      const outside=await state(sid);
      check(name+' exit '+id,dy>0?outside.y<outside.start:outside.y>outside.start+5*outside.step,outside);
      await h.evaluate(sid,`scrollTo({top:${outside.start+2.5*outside.step},behavior:'instant'})`);await sleep(350);
      await tap(sid,'cameras','text',{dy:16});await sleep(350);
      await expect(sid,'cameras',name+' reentry '+id,{aligned:true});
    }
    await h.send('Page.close',{},sid);
  }
  check('no runtime errors',h.logs.errors.length===0,h.logs.errors);
} catch(error) {failed=String(error)} finally {
  await writeFile(h.output+'/report.json',JSON.stringify({results,traces,failed,errors:h.logs.errors,console:h.logs.console},null,2));
  await h.stop();
}
if(failed)throw new Error(failed);
if(!diagnostic)assert.ok(results.every(r=>r.pass));

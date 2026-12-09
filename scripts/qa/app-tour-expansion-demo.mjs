import { readFile, writeFile } from 'node:fs/promises';
import { openHarness, sleep } from './browser.mjs';
import { outputDir } from './config.mjs';

// Capture actual browser-rendered frames at deterministic animation times.
// Pausing the existing WAAPI animation affects only this isolated QA page.
const h=await openHarness(outputDir('app-tour-expansion-demo'));
const frames=[];
try {
 const sid=await h.createPage('demo',{width:1440,height:900,readOnly:true});
 await h.evaluate(sid,`document.getElementById('t-inicio').click();document.activeElement.blur()`);await sleep(1100);
 async function shot(name,label) {
  await h.screenshot(sid,name+'.png');frames.push({file:name+'.png',label,hold:!/-\d+$/.test(name)});
 }
 async function sample(prefix,label) {
  await h.evaluate(sid,`window.__demoAnimation=document.querySelector('[data-tour-phone-slot]').getAnimations()[0];if(!window.__demoAnimation)throw Error('Missing transition');window.__demoAnimation.pause()`);
  for(const ms of [0,43,86,129,172,215,258,301,344,387,430]) {
   await h.evaluate(sid,`window.__demoAnimation.currentTime=${ms}`);await sleep(25);await shot(prefix+'-'+ms,label+' · '+ms+' ms');
  }
  await h.evaluate(sid,`window.__demoAnimation.finish()`);
 }
 await shot('compact','Estado inicial');
 const x=await h.evaluate(sid,`document.querySelector('[data-app-tour]').getBoundingClientRect().left+6`);
 await h.send('Input.dispatchMouseEvent',{type:'mouseWheel',x,y:160,deltaX:0,deltaY:100},sid);await sleep(35);
 await sample('expansion','Primeiro gesto: expansão, mesma etapa');
 await shot('expanded','Aparelho expandido');
 await h.evaluate(sid,`document.getElementById('t-imoveis').click()`);await sleep(1100);
 await shot('last-step','Menu direto: Vários imóveis');
 await h.send('Input.dispatchMouseEvent',{type:'mouseWheel',x,y:160,deltaX:0,deltaY:100},sid);await sleep(35);
 await sample('collapse','Saída: recolhimento e rolagem liberada');
 await shot('exit','Estado compacto após sair');
 // Reenter with a real, uninterrupted wheel stream from below the boundary.
 // Only visual capture pauses WAAPI; the regression suite never pauses it.
 for(let i=0;i<3;i++) {
  await h.send('Input.dispatchMouseEvent',{type:'mouseWheel',x,y:160,deltaX:0,deltaY:-80},sid);await sleep(35);
 }
 await sample('reverse-expansion','Reentrada contínua inversa: expansão, mesma etapa');
 await shot('reverse-expanded','Reentrada: Vários imóveis permanece expandido');
 await h.evaluate(sid,`document.getElementById('t-inicio').click()`);await sleep(1100);
 await shot('reverse-first-step','Percurso inverso: retorno ao Início pelo menu');
 await h.send('Input.dispatchMouseEvent',{type:'mouseWheel',x,y:160,deltaX:0,deltaY:-100},sid);await sleep(35);
 await sample('reverse-collapse','Saída superior: recolhimento e rolagem liberada');
 await shot('reverse-exit','Estado compacto após sair pelo início');
 const embedded=await Promise.all(frames.map(async f=>({...f,src:'data:image/png;base64,'+(await readFile(h.output+'/'+f.file)).toString('base64')})));
 await writeFile(h.output+'/demo.html',`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Gavions — transição desktop</title><style>body{margin:0;background:#0c110d;color:#eaf1eb;font:16px system-ui}main{max-width:1440px;margin:auto}img{width:100%;display:block}footer{display:flex;align-items:center;gap:16px;padding:16px}button{padding:10px 18px;border:0;border-radius:10px;background:#74ef58;color:#071005;cursor:pointer}input{flex:1}p{margin:0;padding:0 16px 16px;color:#aeb9b0}</style><main><img id="frame" alt="Captura real da seção Gavions no desktop"><footer><button id="play">Pausar</button><input id="position" type="range" min="0" max="${frames.length-1}" value="0" aria-label="Quadro da transição"></footer><p id="label"></p></main><script>const frames=${JSON.stringify(embedded)};let i=0,playing=true,timer;const img=document.getElementById('frame'),label=document.getElementById('label'),slider=document.getElementById('position'),button=document.getElementById('play');function render(){img.src=frames[i].src;label.textContent=frames[i].label;slider.value=i}function tick(){if(playing){i=(i+1)%frames.length;render()}timer=setTimeout(tick,frames[i].hold?1100:43)}button.onclick=()=>{playing=!playing;button.textContent=playing?'Pausar':'Reproduzir'};slider.oninput=()=>{playing=false;button.textContent='Reproduzir';i=+slider.value;render()};render();tick();</script></html>`);
 await writeFile(h.output+'/frames.json',JSON.stringify(frames,null,2));
 console.log(JSON.stringify({demo:h.output+'/demo.html',frames:frames.length}));
}finally{await h.stop()}

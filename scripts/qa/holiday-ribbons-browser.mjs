import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { openHarness, waitUntil } from "./browser.mjs";
import { baseUrl, outputDir } from "./config.mjs";

const output = outputDir("holiday-ribbons-browser");
const start = Date.parse("2026-12-21T00:00:00-03:00");
const transition = Date.parse("2026-12-31T00:00:00-03:00");
const end = Date.parse("2027-01-07T00:00:00-03:00");
const widths = [320, 360, 375, 390, 430, 520, 639, 640, 641, 768, 979, 980, 1100, 1280, 1359, 1360, 1366, 1440, 1491, 1492, 1920];
const mobileBaseline = process.env.QA_BADGE_MOBILE_BASELINE
  ? JSON.parse(await readFile(process.env.QA_BADGE_MOBILE_BASELINE, "utf8")) : null;
const imageFile = (id, width) => width < 640
  ? id === 'christmas' ? 'faixa-mobile-natal.webp' : 'faixa-mobile-ano-novo.webp'
  : id === 'christmas' ? 'badge-feliz-natal.webp' : 'badge-feliz-ano-novo.webp';
const baseline = process.env.QA_HOLIDAY_BASELINE
  ? JSON.parse(await readFile(process.env.QA_HOLIDAY_BASELINE, "utf8")) : null;
const backgroundBaseline = process.env.QA_HOLIDAY_BACKGROUND_BASELINE
  ? JSON.parse(await readFile(process.env.QA_HOLIDAY_BACKGROUND_BASELINE, "utf8")) : null;
const html = await (await fetch(baseUrl)).text();
assert.doesNotMatch(html, /<(?:img|source|link)[^>]+\/ribbons\//);
assert.doesNotMatch(html, /data-holiday-ribbon=/);
const geometry = `(() => {
  return [document.querySelector('[data-header]'),...document.querySelectorAll('#topo, #topo *')]
    .filter(e => !e.closest('[data-holiday-ribbon]'))
    // A caixa do conteúdo não muda. O fundo expandido é medido separadamente
    // pelo snapshot e checkBackground, inclusive sua extensão e sua pintura.
    .map(e=>{const r=(e.matches('[data-hero-background]')?document.querySelector('#topo'):e).getBoundingClientRect(),s=getComputedStyle(e);return {
      tag:e.tagName,class:e.className,x:r.x,y:r.y,width:r.width,height:r.height,
      font:s.fontSize,transform:s.transform,translate:s.translate,animation:s.animation,padding:s.padding,margin:s.margin
    }});
})()`;
const snapshot = `(() => {
  const box = e => {const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom}};
  const ribbon=document.querySelector('[data-holiday-ribbon]'),img=ribbon?.querySelector('img');
  const hero=document.querySelector('#topo');
  const rb=ribbon&&box(ribbon),overlaps=[];
  let transparentPixels=0;
  // A transparência ao redor do cordão não ocupa visualmente essas caixas.
  // Conferir os pixels da arte contra os textos e o contorno real do celular.
  if(img?.complete&&img.naturalWidth){
    const canvas=document.createElement('canvas');canvas.width=Math.ceil(rb.width);canvas.height=Math.ceil(rb.height);
    const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0,canvas.width,canvas.height);
    const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
    for(let i=3;i<pixels.length;i+=4)if(pixels[i]===0)transparentPixels++;
    for(const e of hero.querySelectorAll('h1,[data-button],ul,[data-phone],[class*="float"],[class*="eyebrow"]')){
      let rects;
      if(e.matches('h1,[class*="eyebrow"]')){const range=document.createRange();range.selectNodeContents(e);rects=[...range.getClientRects()];}
      else rects=[e.getBoundingClientRect()];
      let ink=0;const radius=e.matches('[data-phone]')?parseFloat(getComputedStyle(e).borderTopLeftRadius):0;
      for(const r of rects)for(let y=Math.max(0,Math.ceil(r.top-rb.y));y<Math.min(canvas.height,Math.floor(r.bottom-rb.y));y++)
        for(let x=Math.max(0,Math.ceil(r.left-rb.x));x<Math.min(canvas.width,Math.floor(r.right-rb.x));x++){
          if(radius){const px=x+rb.x+.5,py=y+rb.y+.5,cx=Math.max(r.left+radius,Math.min(px,r.right-radius)),cy=Math.max(r.top+radius,Math.min(py,r.bottom-radius));if((px-cx)**2+(py-cy)**2>radius**2)continue;}
          if(pixels[(y*canvas.width+x)*4+3]>64)ink++;
        }
      if(ink)overlaps.push({element:e.className,ink});
    }
  }
  const decorationStyle=ribbon&&getComputedStyle(ribbon);
  const header=document.querySelector('[data-header]');
  const background=hero.querySelector('[data-hero-background]'),bgStyle=getComputedStyle(background);
  const headerBox=box(header);
  const headerLayout=[...header.querySelectorAll('*')].map(e=>{
    const r=box(e);return {tag:e.tagName,x:r.x,y:r.y-(r.width||r.height||r.x||r.y?headerBox.y:0),width:r.width,height:r.height};
  });
  const headerOverlaps=rb?[...header.querySelectorAll('a,[data-button]')].filter(e=>{
    const b=box(e);return b.width&&b.height&&rb.x<b.right&&rb.right>b.x&&rb.y<b.bottom&&rb.bottom>b.y;
  }).map(e=>e.getAttribute('aria-label')||e.innerText):[];
  const headerClickable=[...header.querySelectorAll('a,[data-button]')].filter(e=>e.getBoundingClientRect().width>0).every(e=>{
    const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
  });
  return {id:ribbon?.dataset.holidayRibbon??null,count:document.querySelectorAll('[data-holiday-ribbon]').length,
    overflow:Math.max(0,document.documentElement.scrollWidth-innerWidth),headerTop:box(document.querySelector('[data-header]')).y,
    phoneTranslate:getComputedStyle(hero.querySelector('[data-phone]')).translate,box:rb,hero:box(hero),overlaps,
    image:img&&{src:img.currentSrc,alt:img.alt,loaded:img.complete&&img.naturalWidth>0,
      naturalWidth:img.naturalWidth,naturalHeight:img.naturalHeight,box:box(img)},
    interactive:ribbon?.querySelectorAll('a,button,[tabindex]').length??0,
    pointerEvents:ribbon&&getComputedStyle(ribbon).pointerEvents,
    position:decorationStyle?.position,transform:decorationStyle?.transform,
    pageTop:rb&&rb.y+scrollY,bodyAttached:ribbon?.parentElement===document.body,headerClickable,headerOverlaps,headerLayout,
    beforeHeader:ribbon&&Boolean(ribbon.compareDocumentPosition(header)&Node.DOCUMENT_POSITION_FOLLOWING),
    className:ribbon?.className,transparentPixels,
    unclipped:!ribbon||[ribbon,ribbon.querySelector('picture'),img].every(e=>{
      // Chromium usa overflow:clip no próprio img. Com a caixa na proporção
      // intrínseca, todos os pixels cabem; os ancestrais precisam estar livres.
      const s=getComputedStyle(e);return (e===img||s.overflow==='visible')&&s.clipPath==='none'&&s.transform==='none';
    }),
    hitRibbon:rb&&Boolean(document.elementFromPoint(rb.x+rb.width/2,rb.y+rb.height/2)?.closest('[data-holiday-ribbon]')),
    background:{box:box(background),paint:bgStyle.backgroundImage,size:bgStyle.backgroundSize,
      position:bgStyle.backgroundPosition,mask:bgStyle.maskImage,
      active:hero.hasAttribute('data-holiday-background'),extension:hero.style.getPropertyValue('--holiday-hero-background-extension'),
      count:document.querySelectorAll('[data-hero-background]').length,insideHero:background.parentElement===hero,overflow:getComputedStyle(hero).overflow},
    headerPosition:getComputedStyle(header).position,headerParent:header.parentElement.tagName,
    maxMounted:window.__maxHolidayMounted??0};
})()`;
const siteGeometry = `([...document.querySelectorAll('[data-header],main>section,footer')].map(e=>{
  const r=e.getBoundingClientRect(),s=getComputedStyle(e);return {tag:e.tagName,x:r.x,y:r.y,width:r.width,height:r.height,
    position:s.position,padding:s.padding,margin:s.margin};
}))`;
function compare(actual, expected, message, crossBuild = false) {
  assert.equal(actual.length, expected.length, `${message}: mesmos elementos`);
  actual.forEach((element,index)=>{
    for(const [key,value] of Object.entries(element)) {
      // Next gera nomes diferentes de classes e keyframes em dev e produção.
      if(crossBuild && (key==='class'||key==='animation')) continue;
      if(typeof value === 'number') assert.ok(Math.abs(value-expected[index][key]) < .06, `${message}: ${index}.${key}: ${value} ≈ ${expected[index][key]}`);
      else assert.deepEqual(value,expected[index][key],`${message}: ${index}.${key}`);
    }
  });
}
function normalizeGeometry(elements, state, width) {
  const offset=width<640&&state.id?state.box.height:0;
  // Elementos sem caixa (source, defs, display:none) continuam em (0, 0).
  return elements.map(element=>({...element,y:element.y-(element.width||element.height||element.x||element.y?offset:0)}));
}
function checkMobileBanner(state, width, id) {
  assert.equal(state.position,'relative');
  assert.equal(state.pageTop,0,'Faixa encostada no topo da página');
  assert.equal(state.box.x,0);
  assert.equal(state.box.width,width,'Faixa ocupa toda a largura');
  assert.equal(state.headerTop,state.box.bottom,'Header imediatamente abaixo, sem sobreposição ou espaço extra');
  assert.equal(state.image.box.height,state.box.height);
  assert.equal(state.image.box.width,state.box.width);
  assert.equal(state.beforeHeader,true);
  assert.equal(state.unclipped,true,'Imagem completa, sem recorte ou rotação');
  assert.ok(state.transparentPixels>0,'Transparência da arte preservada');
  assert.match(state.className,id==='christmas'?/christmasMobileBanner/:/newYearMobileBanner/);
  assert.deepEqual(state.headerOverlaps,[],'Logo e botões livres da faixa');
}
function checkBackground(state, width, original) {
  const bg=state.background,active=width<640&&Boolean(state.id);
  assert.equal(bg.active,active,'Extensão somente durante a faixa mobile');
  assert.equal(bg.count,1,'Um único fundo original, sem cópia na faixa');
  assert.equal(bg.insideHero,true,'O próprio elemento de fundo permanece na Hero');
  assert.equal(bg.overflow,active?'visible':'hidden');
  for(const key of ['paint','size','position','mask']) assert.equal(bg[key],original[key],`Fundo original: ${key} preservado`);
  assert.equal(state.headerPosition,'sticky');
  assert.equal(state.headerParent,'BODY','Nenhum wrapper limita o sticky');
  assert.equal(bg.box.x,state.hero.x);
  assert.equal(bg.box.width,state.hero.width);
  assert.ok(Math.abs(bg.box.bottom-state.hero.bottom)<.06,'Fundo termina no mesmo limite da Hero');
  if(active) {
    assert.ok(Math.abs(bg.box.y-state.box.y)<.06,'Fundo contínuo desde o topo da faixa');
    assert.ok(Math.abs(bg.box.height-(state.hero.bottom-state.box.y))<.06);
    assert.ok(parseFloat(bg.extension)>0);
  } else {
    assert.equal(bg.extension,'','Medida temporária removida fora da faixa mobile');
    assert.deepEqual(bg.box,state.hero,'Fundo com a caixa original fora da faixa mobile');
  }
}
const h=await openHarness(output), results=[];
let failed;
try {
  for(const width of widths) {
    const s=await h.createPage(`lifecycle-${width}`,{
      width,height:1000,mobile:width<640,reduced:true,readOnly:true,freezeSimulation:true,
      extraInit:`window.__holidayNow=${start-86400000}; Date.now=()=>window.__holidayNow;
        new MutationObserver(()=>{window.__maxHolidayMounted=Math.max(window.__maxHolidayMounted??0,document.querySelectorAll('[data-holiday-ribbon]').length)}).observe(document,{childList:true,subtree:true});`,
    });
    const original=await h.evaluate(s,geometry);
    const originalState=await h.evaluate(s,snapshot),originalHeader=originalState.headerLayout;
    const reference=baseline?.find(entry=>entry.width===width);
    if(reference) compare(original,reference.state,`${width}: Hero original antes da implementação`,process.env.QA_HOLIDAY_MODE==='production');
    for(const [name,now,id] of [
      ['before',start-1,null],['christmas-start',start,'christmas'],
      ['christmas',Date.parse('2026-12-25T12:00:00-03:00'),'christmas'],
      ['christmas-last-ms',transition-1,'christmas'],['transition',transition,'new-year'],
      ['new-year',Date.parse('2027-01-01T12:00:00-03:00'),'new-year'],
      ['new-year-last-ms',end-1,'new-year'],['end',end,null],['after',end+86400000,null],
    ]) {
      await h.evaluate(s,`window.__holidayNow=${now};window.dispatchEvent(new Event('focus'));`);
      await waitUntil(async()=> (await h.evaluate(s,snapshot)).id===id,`${width}: ${name}`);
      if(id) await h.evaluate(s,`document.querySelector('[data-holiday-ribbon] img').decode().then(()=>true)`);
      const state=await h.evaluate(s,snapshot);
      checkBackground(state,width,originalState.background);
      const backgroundReference=backgroundBaseline?.find(entry=>entry.width===width&&entry.name===(id??'before'));
      if(backgroundReference) {
        compare(await h.evaluate(s,siteGeometry),backgroundReference.state.geometry,`${width} ${name}: todas as seções preservadas`);
        for(const key of ['paint','size','position','mask']) assert.equal(state.background[key],backgroundReference.state.background[key]);
      }
      assert.equal(state.count,id?1:0);
      assert.ok(state.maxMounted<=1,'Sem sobreposição de ribbons');
      assert.equal(state.overflow,0);
      if(width>=640||!id) assert.equal(state.headerTop,0);
      assert.equal(state.phoneTranslate,'none');
      if(width<640) assert.deepEqual(state.overlaps,[],`${width}: badge mobile não encobre conteúdo`);
      assert.equal(state.interactive,0);
      assert.equal(state.headerClickable,true);
      compare(normalizeGeometry(await h.evaluate(s,geometry),state,width),original,`${width} ${name}: layout preservado, descontada apenas a altura da faixa`);
      compare(state.headerLayout,originalHeader,`${width} ${name}: conteúdo interno do header preservado`);
      if(id) {
        if(width<640) checkMobileBanner(state,width,id);
        assert.equal(state.pointerEvents,'none');
        if(width>=640) assert.equal(state.position,'absolute');
        assert.equal(state.transform,'none');
        assert.ok(Number.isFinite(state.pageTop));
        assert.equal(state.bodyAttached,true,'Independente da estrutura da Hero');
        assert.equal(state.hitRibbon,false);
        assert.equal(state.image.loaded,true);
        assert.ok(state.image.src.endsWith(imageFile(id,width)),`${width}: arte correspondente à largura`);
        assert.ok(state.image.alt.length>0);
        assert.ok(Math.abs(state.image.box.width/state.image.box.height-state.image.naturalWidth/state.image.naturalHeight)<.005);
        assert.ok(state.box.x>=0&&state.box.right<=state.hero.right+.1);
        if(width>=640) assert.ok(state.box.x+state.box.width/2>state.hero.right/2,'Badge na região direita');
        assert.ok(state.box.bottom<=state.hero.bottom+.1);
        const reference=mobileBaseline?.find(entry=>entry.width===width)?.state;
        if(reference){
          const measured=normalizeGeometry(await h.evaluate(s,geometry),state,width).map(element=>({...element,class:undefined}));
          compare(measured,reference.geometry,`${width}: interface anterior ao ajuste`,process.env.QA_HOLIDAY_MODE==='production');
          if(width>=640){
            for(const key of ['x','y','width','height'])assert.ok(Math.abs(state.box[key]-reference.badge[key])<.06,`${width}: posição e dimensões anteriores preservadas`);
          }
        }
      }
      results.push({width,name,state});
    }
    const requests=h.logs.requests.filter(r=>r.label===`lifecycle-${width}`&&/\/ribbons\//.test(r.url));
    assert.ok(requests.length>=2);
    assert.ok(requests.every(r=>['christmas','new-year'].some(id=>r.url.endsWith(imageFile(id,width)))),`${width}: apenas as versões adequadas são carregadas`);
    // Capturas após medir: captureBeyondViewport do CDP pode redimensionar o viewport
    // temporariamente. Capturas do viewport e rolagem mantêm as larguras reais.
    for(const [name,now] of [['before',start-1],['christmas',start],['new-year',transition]]) {
      await h.evaluate(s,`window.scrollTo({top:0,behavior:'instant'});window.__holidayNow=${now};window.dispatchEvent(new Event('focus'));`);
      const id=name==='before'?null:name==='christmas'?'christmas':'new-year';
      await waitUntil(async()=>(await h.evaluate(s,snapshot)).id===id,`captura ${width} ${name}`);
      if(id) await h.evaluate(s,`document.querySelector('[data-holiday-ribbon] img').decode().then(()=>true)`);
      await h.screenshot(s,`${width}-${name}.png`);
      if(id){
        const top=await h.evaluate(s,snapshot);
        await h.evaluate(s,`window.scrollTo({top:400,behavior:'instant'});new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
        const scrolled=await h.evaluate(s,snapshot);
        assert.equal(scrolled.pageTop,top.pageTop);
        assert.equal(scrolled.box.y,top.box.y-400,'Badge sai da janela junto com a página');
        assert.equal(scrolled.headerTop,0,'Header conserva seu comportamento sticky');
        await h.evaluate(s,`window.scrollTo({top:0,behavior:'instant'});new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
      }
    }
    await h.send('Page.close',{},s);
  }
  // O próprio picture troca a arte nos dois sentidos, sem recarga ou relógio novo.
  for(const [id,now] of [['christmas',start],['new-year',transition]]){
    const s=await h.createPage(`resize-${id}`,{width:639,height:1000,mobile:true,reduced:true,readOnly:true,
      extraInit:`Date.now=()=>${now};`});
    for(const width of [639,640,639]){
      await h.send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<640},s);
      await waitUntil(async()=>{
        const state=await h.evaluate(s,snapshot);return state.id===id&&state.image?.src.endsWith(imageFile(id,width));
      },`${id}: troca responsiva em ${width}px`);
      await h.evaluate(s,`document.querySelector('[data-holiday-ribbon] img').decode().then(()=>true)`);
      const state=await h.evaluate(s,snapshot);
      assert.equal(state.overflow,0);
      assert.ok(Math.abs(state.image.box.width/state.image.box.height-state.image.naturalWidth/state.image.naturalHeight)<.005);
      if(width<640) checkMobileBanner(state,width,id);
      else {
        assert.equal(state.position,'absolute');
        assert.equal(state.headerTop,0,'Sem espaço reservado ao voltar ao desktop');
        assert.equal(state.box.width,100,'Preserva largura anterior em 640px');
        assert.equal(state.pageTop,50,'Preserva topo anterior em 640px');
      }
      checkBackground(state,width,state.background);
      results.push({name:'responsive-resize',width,id,state});
    }
    await h.send('Page.close',{},s);
  }
  // Ajustes em uma classe não podem vazar para a arte do outro período.
  {
    const s=await h.createPage('independent-css',{width:390,mobile:true,reduced:true,readOnly:true,
      extraInit:`window.__holidayNow=${start};Date.now=()=>window.__holidayNow;`});
    for(const [id,now,percentage,left] of [['christmas',start,80,4],['new-year',transition,90,6]]) {
      await h.evaluate(s,`window.__holidayNow=${now};window.dispatchEvent(new Event('focus'));`);
      await waitUntil(async()=>(await h.evaluate(s,snapshot)).id===id,id);
      await h.evaluate(s,`document.querySelector('[data-holiday-ribbon] img').decode().then(()=>true)`);
      const initial=await h.evaluate(s,snapshot);
      checkMobileBanner(initial,390,id);
      await h.evaluate(s,`(()=>{
        const ribbon=document.querySelector('[data-holiday-ribbon]');
        const name=[...ribbon.classList].find(c=>c.includes('MobileBanner'));
        const style=document.createElement('style');style.dataset.qaBanner='';
        style.textContent='.'+CSS.escape(name)+'{--mobile-banner-width:${percentage}%;--mobile-banner-left:3px;--mobile-banner-top:2px;--mobile-banner-margin-left:${left}px;--mobile-banner-margin-bottom:10px}';
        document.head.append(style);
      })()`);
      const edited=await h.evaluate(s,snapshot);
      assert.ok(Math.abs(edited.box.width-390*percentage/100)<.02);
      assert.equal(edited.box.x,left+3);
      assert.equal(edited.box.y,2);
      assert.equal(edited.headerTop,edited.box.height+10,'Margens reservam espaço; top não altera o fluxo');
      results.push({name:'independent-css',id,state:edited});
    }
    await h.evaluate(s,`window.__holidayNow=${start};window.dispatchEvent(new Event('focus'));`);
    await waitUntil(async()=>(await h.evaluate(s,snapshot)).id==='christmas','Retorno ao Natal ajustado');
    await h.evaluate(s,`document.querySelector('[data-holiday-ribbon] img').decode().then(()=>true)`);
    assert.equal((await h.evaluate(s,snapshot)).box.width,312,'Ajuste do Ano Novo não altera o Natal');
    await h.evaluate(s,`document.querySelectorAll('[data-qa-banner]').forEach(e=>e.remove())`);
    checkMobileBanner(await h.evaluate(s,snapshot),390,'christmas');
    await h.send('Page.close',{},s);
  }
  // Cargas novas também não podem solicitar imagens fora do período ativo.
  for(const width of [390,640,1440]) for(const [name,now,id] of [['before',start-1,null],['christmas',start,'christmas'],['new-year',transition,'new-year'],['after',end,null]]) {
    const label=`fresh-${width}-${name}`;
    const s=await h.createPage(label,{width,mobile:width<640,reduced:true,readOnly:true,
      extraInit:`Date.now=()=>${now};`});
    await waitUntil(async()=>(await h.evaluate(s,snapshot)).id===id,label);
    if(id) await h.evaluate(s,`document.querySelector('[data-holiday-ribbon] img').decode().then(()=>true)`);
    const requests=h.logs.requests.filter(r=>r.label===label&&/\/ribbons\//.test(r.url));
    if(!id) assert.deepEqual(requests,[]);
    else assert.ok(requests.length>0&&requests.every(r=>r.url.endsWith(imageFile(id,width))));
    results.push({name:label,requests});
    await h.send('Page.close',{},s);
  }
  // Cada virada acontece pelo temporizador, sem recarga ou eventos de foco.
  for(const [name,boundary,expected] of [['start',start,'christmas'],['transition',transition,'new-year'],['end',end,null]]) {
    const s=await h.createPage(`timer-${name}`,{width:390,mobile:true,reduced:true,readOnly:true,
      extraInit:`window.__holidayNow=${boundary-1000};Date.now=()=>window.__holidayNow;`});
    await h.evaluate(s,`window.__holidayNow=${boundary};`);
    await waitUntil(async()=>(await h.evaluate(s,snapshot)).id===expected,`timer ${name}`,5000);
    if(expected) await h.evaluate(s,`document.querySelector('[data-holiday-ribbon] img').decode().then(()=>true)`);
    const state=await h.evaluate(s,snapshot);
    if(expected) checkMobileBanner(state,390,expected);
    else {assert.equal(state.count,0);assert.equal(state.headerTop,0,'Remoção por timer elimina o espaço da faixa');}
    checkBackground(state,390,state.background);
    results.push({name:`live-timer-${name}`,state});
    await h.send('Page.close',{},s);
  }
  // O calendário usa instantes absolutos mesmo em fusos extremos do visitante.
  for(const timezoneId of ['Pacific/Honolulu','Asia/Tokyo']) {
    const s=await h.createPage(timezoneId,{readOnly:true,reduced:true,extraInit:`Date.now=()=>${transition};`});
    await h.send('Emulation.setTimezoneOverride',{timezoneId},s);
    await h.evaluate(s,`window.dispatchEvent(new Event('focus'));`);
    await waitUntil(async()=>(await h.evaluate(s,snapshot)).id==='new-year',timezoneId);
    results.push({name:timezoneId,state:await h.evaluate(s,snapshot)});
    await h.send('Page.close',{},s);
  }
  const production=process.env.QA_HOLIDAY_MODE==='production';
  for(const [name,value,expected] of [
    ['preview-christmas','2026-12-25T12:00:00-03:00',production?null:'christmas'],
    ['preview-new-year','2027-01-01T12:00:00-03:00',production?null:'new-year'],
  ]) {
    const s=await h.createPage(name,{width:390,mobile:true,reduced:true,readOnly:true,
      query:'?holidayAt='+encodeURIComponent(value),extraInit:`Date.now=()=>${start-86400000};`});
    await waitUntil(async()=>(await h.evaluate(s,snapshot)).id===expected,name);
    if(production) assert.deepEqual(h.logs.requests.filter(r=>r.label===name&&/\/ribbons\//.test(r.url)),[]);
    results.push({name,expected,state:await h.evaluate(s,snapshot)});
    await h.send('Page.close',{},s);
  }
  assert.deepEqual(h.logs.errors,[]);
  assert.deepEqual(h.logs.console,[],"Sem avisos de hidratação ou de imagens");
  assert.deepEqual(h.logs.httpErrors,[]);
} catch(error) { failed=error.stack; }
finally {
  await writeFile(output+'/report.json',JSON.stringify({baseUrl,results,failed,logs:h.logs},null,2));
  await h.stop();
}
console.log(JSON.stringify({output,checks:results.length,passed:!failed,failed}));
if(failed) process.exitCode=1;

import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { openHarness, waitUntil } from "./browser.mjs";
import { baseUrl, outputDir } from "./config.mjs";

const output = outputDir("black-friday-hydration");
const response = await fetch(baseUrl + "/");
assert.equal(response.status, 200);
const html = await response.text();
// O HTML estático nunca deve publicar uma oferta sem confirmar o prazo no cliente.
assert.doesNotMatch(html, /data-black-friday(?:=|-countdown)/);
assert.doesNotMatch(html, /<img[^>]+(?:black-friday-ribbon-badge|ribbon-black-friday-ofc)/);

const h = await openHarness(output);
const results = [];
const end = Date.parse("2026-12-05T17:00:00-03:00");
const threshold = end - 48 * 3600000;
const snapshot = `(() => {
  const box = e => { const r = e.getBoundingClientRect(); return {x:r.x,y:r.y,width:r.width,height:r.height}; };
  return [...document.querySelectorAll('[data-black-friday-countdown]')].map(e => ({
    text: e.children[1].textContent,
    label: e.children[1].getAttribute('aria-label'),
    format: e.dataset.countdownFormat,
    classes: [e,...e.children].map(child => child.className),
    inlineStyles: [e,...e.children].map(child => child.getAttribute('style')),
    unitsVisible: getComputedStyle(e.children[2]).display !== 'none',
    box: box(e), badge: box(e.closest('[data-black-friday]'))
  }));
})()`;
const assertStable = state => {
  assert.equal(state.length, 2);
  for (const counter of state) {
    assert.ok(counter.inlineStyles.every(style => style === null));
  }
};
const absentSnapshot = `(() => ({
  campaign: document.querySelectorAll('[data-black-friday], [data-black-friday-countdown]').length,
  artwork: document.querySelectorAll('img[src*="black-friday"], source[srcset*="black-friday"]').length,
  text: /BLACK FRIDAY|40% OFF|TERMINA EM/.test(document.body.innerText),
  secondIntervals: Object.values(window.__qa?.activeIntervals ?? {}).filter(ms => ms === 1000),
  overflow: Math.max(0, document.documentElement.scrollWidth - innerWidth),
  headerTop: document.querySelector('[data-header]').getBoundingClientRect().top,
  phoneTranslate: getComputedStyle(document.querySelector('#topo [data-phone]')).translate
}))()`;
const assertAbsent = async session => {
  const state = await h.evaluate(session, absentSnapshot);
  assert.equal(state.campaign, 0, "Sem wrappers, contador ou áreas residuais da campanha");
  assert.equal(state.artwork, 0);
  assert.equal(state.text, false);
  assert.deepEqual(state.secondIntervals, []);
  assert.equal(state.overflow, 0);
  assert.equal(state.headerTop, 0, "Sem espaço reservado antes do cabeçalho");
  assert.equal(state.phoneTranslate, "none", "Sem deslocamento reservado para o ribbon");
  return state;
};
let failed;
try {
  for (const width of [1920, 1366, 1100, 1099, 390, 320]) {
    const serverPage = await h.createPage(`ssr-${width}`, {
      width, height: 1000, mobile: width <= 640, reduced: true, readOnly: true, jsDisabled: true,
    });
    results.push({width, name:"ssr-without-campaign", state:await assertAbsent(serverPage)});
    await h.screenshot(serverPage, `expired-no-js-${width}.png`);
    await h.send("Page.close", {}, serverPage);
    for (const [name, now, text, format] of [
      ["days", end - 5 * 86400000, "05 DIAS", "days"],
      ["hours", threshold, "48:00:00", "time"],
      ["deadline", end, null, null],
      ["expired", end + 1, null, null],
      ["current", Date.now(), null, null],
    ]) {
      const session = await h.createPage(`hydration-${width}-${name}`, {
        width, height: 1000, mobile: width <= 640, reduced: true, readOnly: true, freezeSimulation: true,
        // Apenas o navegador de teste muda de horário; não há flags na aplicação.
        extraInit: `
          window.__campaignNow = ${now}; Date.now = () => window.__campaignNow;
          window.__campaignReloadPending = false;
          window.__campaignSeen = false;
          new MutationObserver(records => {
            if(records.some(record => [...record.addedNodes].some(node => node.nodeType === 1 &&
              (node.matches('[data-black-friday]') || node.querySelector('[data-black-friday]')))))
              window.__campaignSeen = true;
          }).observe(document, {childList:true,subtree:true});`,
      });
      for (let load = 0; load < 2; load++) {
        if (load) {
          await h.send("Network.clearBrowserCache", {}, session);
          await h.evaluate(session, "window.__campaignReloadPending = true");
          await h.send("Page.reload", {}, session);
          await waitUntil(async () => {
            try {
              return await h.evaluate(session, "window.__campaignReloadPending === false && !!document.querySelector('#f-nome') && !document.querySelector('#f-nome').matches(':disabled')");
            } catch { return false; }
          }, `${width} ${name}: documento recarregado e hidratado`);
        }
        if (text === null) {
          const state = await assertAbsent(session);
          assert.equal(await h.evaluate(session, "window.__campaignSeen"), false, "Nenhum flash da oferta vencida");
          results.push({width,name,load,state});
          if (!load && name === "current") await h.screenshot(session, `expired-${width}.png`);
        } else {
          await waitUntil(async () => {
            const state = await h.evaluate(session, snapshot);
            return state.length === 2 && state.every(counter => counter.text === text);
          }, `${width} ${name}: hidratação/recarga`);
          const state = await h.evaluate(session, snapshot);
          assertStable(state);
          assert.ok(state.every(counter => counter.format === format && counter.unitsVisible === (format === "time")));
          const visibleVariant = await h.evaluate(session, `[...document.querySelectorAll('[data-black-friday]')].filter(e => getComputedStyle(e).display !== 'none').map(e => e.dataset.blackFriday)`);
          assert.deepEqual(visibleVariant, [width >= 1100 ? "desktop" : "mobile"]);
          results.push({width,name,load,state});
        }
      }
      if (name === "days") {
        const initial = await h.evaluate(session, snapshot);
        for (const [time,expected,expectedFormat] of [
          [threshold - 1000,"03 DIAS","days"],
          [threshold,"48:00:00","time"],
          [threshold + 1000,"47:59:59","time"],
          [end - 1000,"00:00:01","time"],
        ]) {
          await h.evaluate(session, `window.__campaignNow=${time};window.__qa.advanceSimulation(1000);`);
          await waitUntil(async () => {
            const state = await h.evaluate(session,snapshot);
            return state.length === 2 && state.every(counter => counter.text === expected);
          }, `${width}: ${expected}`);
          const state = await h.evaluate(session,snapshot);
          assertStable(state);
          state.forEach((counter,index) => {
            assert.equal(counter.format,expectedFormat);
            assert.deepEqual(counter.classes,initial[index].classes);
            for(const element of ["box","badge"]) for(const key of ["x","y","width","height"])
              assert.ok(Math.abs(counter[element][key]-initial[index][element][key])<.06, `${width}: layout estável durante a campanha`);
          });
          results.push({width,name:"transition",expected,state});
        }
        await h.evaluate(session, `window.__campaignNow=${end};window.__qa.advanceSimulation(1000);`);
        await waitUntil(async () => (await h.evaluate(session,snapshot)).length === 0, `${width}: desmontagem no encerramento`);
        results.push({width,name:"live-expiration",state:await assertAbsent(session)});
      }
      await h.send("Page.close", {}, session);
    }
  }
  const expiredRequests = h.logs.requests.filter(request => /-(?:deadline|expired|current)$/.test(request.label) && /\/assets\/img\/[^/]*black-friday/.test(request.url));
  assert.deepEqual(expiredRequests, [], "As artes vencidas não devem ser solicitadas");
  assert.deepEqual(h.logs.errors, []);
  assert.deepEqual(h.logs.console, [], "Console sem avisos, incluindo hydration mismatch");
  assert.deepEqual(h.logs.httpErrors, []);
} catch (error) {
  failed = String(error);
} finally {
  await writeFile(output + "/report.json", JSON.stringify({baseUrl,results,failed,logs:h.logs}, null, 2));
  await h.stop();
}
console.log(JSON.stringify({output,checks:results.length,passed:!failed,failed}));
if(failed) process.exitCode = 1;

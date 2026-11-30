import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { openHarness, waitUntil } from "./browser.mjs";
import { baseUrl, outputDir } from "./config.mjs";

const output = outputDir("black-friday-hydration");
const response = await fetch(baseUrl + "/");
assert.equal(response.status, 200);
const html = await response.text();
const serverCounters = [...html.matchAll(/<div[^>]*data-black-friday-countdown=""[^>]*>[\s\S]*?<\/div>/g)].map(match => match[0]);
assert.equal(serverCounters.length, 2);
for (const counter of serverCounters) {
  assert.match(counter, /data-countdown-format="time"/);
  assert.match(counter, /---:--:--/);
  assert.doesNotMatch(counter, /\sstyle=/);
}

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
let failed;
try {
  for (const width of [1920, 1366, 390, 320]) {
    const serverPage = await h.createPage(`ssr-${width}`, {
      width, height: 1000, reduced: true, readOnly: true, jsDisabled: true,
    });
    const serverLayout = await h.evaluate(serverPage, snapshot);
    assertStable(serverLayout);
    assert.ok(serverLayout.every(counter => counter.text === "---:--:--" && counter.format === "time"));
    results.push({width, name:"ssr-layout", state:serverLayout});
    await h.send("Page.close", {}, serverPage);
    for (const [name, now, text, format] of [
      ["days", end - 5 * 86400000, "05 DIAS", "days"],
      ["hours", threshold, "48:00:00", "time"],
      ["expired", end + 1000, "00:00:00", "time"],
    ]) {
      const session = await h.createPage(`hydration-${width}-${name}`, {
        width, height: 1000, reduced: true, readOnly: true, freezeSimulation: true,
        // Apenas o navegador de teste muda de horário. O SSR continua usando o horário real.
        extraInit: `
          window.__campaignNow = ${now}; Date.now = () => window.__campaignNow;
          window.__countdownInitialHTML = [];
          new MutationObserver(() => {
            [...document.querySelectorAll('[data-black-friday-countdown]')].forEach((e,i) => {
              if(e.children.length === 3 && e.children[2].children.length === 3 && !window.__countdownInitialHTML[i])
                window.__countdownInitialHTML[i] = e.outerHTML;
            });
          }).observe(document, {childList:true,subtree:true});`,
      });
      for (let load = 0; load < 2; load++) {
        if (load) {
          await h.send("Network.clearBrowserCache", {}, session);
          await h.send("Page.reload", {}, session);
        }
        await waitUntil(async () => {
          const state = await h.evaluate(session, snapshot);
          return state.length === 2 && state.every(counter => counter.text === text);
        }, `${width} ${name}: hidratação/recarga`);
        const state = await h.evaluate(session, snapshot);
        assertStable(state);
        state.forEach((counter,index) => {
          assert.deepEqual(counter.classes, serverLayout[index].classes);
          for (const element of ["box", "badge"]) for (const key of ["x", "y", "width", "height"])
            assert.ok(Math.abs(counter[element][key] - serverLayout[index][element][key]) < .06, `${width}: SSR e cliente sem mudança de layout`);
        });
        assert.ok(state.every(counter => counter.format === format && counter.unitsVisible === (format === "time")));
        const initialHTML = await h.evaluate(session, "window.__countdownInitialHTML");
        assert.deepEqual(initialHTML, serverCounters, "HTML inicial do navegador deve coincidir com o SSR");
        results.push({width,name,load,state});
      }
      if (name === "days") {
        const initial = await h.evaluate(session, snapshot);
        for (const [time,expected,expectedFormat] of [
          [threshold - 1000,"03 DIAS","days"],
          [threshold,"48:00:00","time"],
          [threshold + 1000,"47:59:59","time"],
          [end - 1000,"00:00:01","time"],
          [end,"00:00:00","time"],
        ]) {
          await h.evaluate(session, `window.__campaignNow=${time};window.__qa.advanceSimulation(1000);`);
          await waitUntil(async () => (await h.evaluate(session,snapshot)).every(counter => counter.text === expected), `${width}: ${expected}`);
          const state = await h.evaluate(session,snapshot);
          assertStable(state);
          state.forEach((counter,index) => {
            assert.equal(counter.format,expectedFormat);
            assert.deepEqual(counter.classes,initial[index].classes);
            for(const element of ["box","badge"]) for(const key of ["x","y","width","height"])
              assert.ok(Math.abs(counter[element][key]-initial[index][element][key])<.06, `${width}: layout estável`);
          });
          results.push({width,name:"transition",expected,state});
        }
        const timers = await h.evaluate(session, "Object.values(window.__qa.activeIntervals).filter(ms=>ms===1000)");
        assert.deepEqual(timers, [], "Nenhum intervalo de um segundo deve persistir após o encerramento");
      }
      await h.send("Page.close", {}, session);
    }
  }
  assert.deepEqual(h.logs.errors, []);
  assert.deepEqual(h.logs.console, [], "Console sem avisos, incluindo hydration mismatch");
  assert.deepEqual(h.logs.httpErrors, []);
} catch (error) {
  failed = String(error);
} finally {
  await writeFile(output + "/report.json", JSON.stringify({baseUrl,serverCounters,results,failed,logs:h.logs}, null, 2));
  await h.stop();
}
console.log(JSON.stringify({output,checks:results.length,passed:!failed,failed}));
if(failed) process.exitCode = 1;

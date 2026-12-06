import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import vm from "node:vm";
import { projectRoot, outputDir } from "./config.mjs";

const require = createRequire(import.meta.url);
const ts = require(path.join(projectRoot, "node_modules/typescript"));
const source = ts.transpileModule(readFileSync(path.join(projectRoot, "lib/black-friday.ts"), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const componentSource = ts.transpileModule(readFileSync(path.join(projectRoot, "components/layout/BlackFridayCountdown.tsx"), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
function renderCountdown(api) {
  const component = {};
  vm.runInNewContext(componentSource, {
    exports: component,
    require: name => {
      if (name === "@/lib/black-friday") return api;
      if (name.endsWith(".module.css")) return { default: { countdown: "countdown", ends: "ends", time: "time", units: "units" } };
      return require(name);
    },
  });
  return renderToStaticMarkup(React.createElement(component.BlackFridayCountdown));
}
const output = outputDir("black-friday");
const results = [];

// Relógio e eventos isolados: nenhum temporizador ou configuração real é alterado.
function visitor(initialNow) {
  const intervals = new Map(), events = new Map(), api = {};
  let now = initialNow, sequence = 0, dateReads = 0;
  class FakeDate extends Date { static now() { dateReads++; return now; } }
  vm.runInNewContext(source, {
    exports: api,
    Date: FakeDate,
    window: {
      setInterval: (fn, delay) => { const id = ++sequence; intervals.set(id, { fn, delay }); return id; },
      clearInterval: id => intervals.delete(id),
    },
    document: {
      addEventListener: (type, fn) => events.set(type, fn),
      removeEventListener: (type, fn) => { if (events.get(type) === fn) events.delete(type); },
    },
  });
  return {
    api, intervals, events,
    get dateReads() { return dateReads; },
    tick: timestamp => { now = timestamp; for (const timer of [...intervals.values()]) timer.fn(); },
    resume: timestamp => { now = timestamp; events.get("visibilitychange")?.(); },
  };
}

function test(name, run) {
  try { run(); results.push({ name, pass: true }); }
  catch (error) { results.push({ name, pass: false, error: String(error) }); }
}

const start = Date.parse("2026-11-25T17:00:00-03:00");
const end = Date.parse("2026-12-05T17:00:00-03:00");
const { api } = visitor(start);

test("Configuração oficial: dez dias e fuso explícito de Brasília", () => {
  assert.equal(api.blackFridayCampaign.endsAt, "2026-12-05T17:00:00-03:00");
  assert.equal(end - api.blackFridayCampaign.durationHours * 3600000, start);
  assert.equal(end, Date.parse("2026-12-05T20:00:00Z"));
});

for (const [name, now, expected] of [
  ["Antes do início", start - 86400000, "10 DIAS"],
  ["Um milissegundo antes do início", start - 1, "10 DIAS"],
  ["Início oficial", start, "10 DIAS"],
  ["Primeiro segundo", start + 1000, "10 DIAS"],
  ["Cinco dias exatos", end - 5 * 86400000, "05 DIAS"],
  ["Cinco dias com arredondamento para cima", end - (4 * 86400000 + 1), "05 DIAS"],
  ["Quatro dias exatos", end - 4 * 86400000, "04 DIAS"],
  ["99 horas arredondadas para dias", end - 99 * 3600000, "05 DIAS"],
  ["Um segundo acima de 48 horas", end - (48 * 3600000 + 1000), "03 DIAS"],
  ["Um milissegundo acima de 48 horas", end - (48 * 3600000 + 1), "03 DIAS"],
  ["Exatamente 48 horas", end - 48 * 3600000, "48:00:00"],
  ["Um milissegundo abaixo de 48 horas", end - 48 * 3600000 + 1, "48:00:00"],
  ["Um segundo abaixo de 48 horas", end - 48 * 3600000 + 1000, "47:59:59"],
  ["Uma posição significativa nas horas", end - 9 * 3600000, "09:00:00"],
  ["Troca de minuto", end - 60000, "00:01:00"],
  ["Último milissegundo", end - 1, "00:00:01"],
  ["Encerramento exato", end, "00:00:00"],
  ["Após o encerramento", end + 86400000, "00:00:00"],
]) {
  test(name, () => assert.equal(api.formatBlackFridayCountdown(api.getBlackFridayRemainingSeconds(now)).time, expected));
}

test("Modo e texto acessível acompanham o formato", () => {
  const days = api.formatBlackFridayCountdown(48 * 3600 + 1);
  assert.equal(days.isDays, true);
  assert.equal(days.label, "3 dias restantes");
  const hours = api.formatBlackFridayCountdown(48 * 3600);
  assert.equal(hours.isDays, false);
  assert.equal(hours.label, "48 horas, 0 minutos e 0 segundos");
});

test("Desktop e mobile transitam juntos em 48 horas sem recarga nem novo intervalo", () => {
  const threshold = end - 48 * 3600000;
  const v = visitor(threshold - 1000);
  const desktop = [], mobile = [];
  const display = () => v.api.formatBlackFridayCountdown(v.api.blackFridayClock.getSnapshot()).time;
  const stopDesktop = v.api.blackFridayClock.subscribe(() => desktop.push(display()));
  const stopMobile = v.api.blackFridayClock.subscribe(() => mobile.push(display()));
  desktop.length = 0;
  desktop.push(display());
  mobile.push(display());
  const [timerId] = v.intervals.keys();
  v.tick(threshold);
  v.tick(threshold + 1000);
  for (const displays of [desktop, mobile]) {
    assert.deepEqual(displays, ["03 DIAS", "48:00:00", "47:59:59"]);
  }
  assert.deepEqual([...v.intervals.keys()], [timerId]);
  stopDesktop(); stopMobile();
});

test("Retorno à aba cruza o limite usando o prazo original", () => {
  const threshold = end - 48 * 3600000;
  const v = visitor(threshold - 1000);
  const stop = v.api.blackFridayClock.subscribe(() => {});
  v.resume(threshold + 1000);
  assert.equal(v.api.formatBlackFridayCountdown(v.api.blackFridayClock.getSnapshot()).time, "47:59:59");
  stop();
});

test("Uma assinatura do relógio para desktop e mobile, sem notificações redundantes", () => {
  const v = visitor(start - 2000);
  let calls = 0;
  const first = v.api.blackFridayClock.subscribe(() => calls++);
  const second = v.api.blackFridayClock.subscribe(() => calls++);
  assert.equal(v.intervals.size, 1);
  assert.equal([...v.intervals.values()][0].delay, 1000);
  const initialCalls = calls;
  v.tick(start - 1000);
  v.tick(start);
  assert.equal(calls, initialCalls);
  v.tick(start + 1000);
  assert.equal(calls, initialCalls + 2);
  assert.equal(v.api.blackFridayClock.getSnapshot(), 863999);
  first();
  assert.equal(v.intervals.size, 1);
  second();
  assert.equal(v.intervals.size, 0);
  assert.equal(v.events.size, 0);
});

test("Recarga, outro visitante e retorno de aba usam o mesmo prazo absoluto", () => {
  const now = start + 123456000;
  const v = visitor(start);
  const stop = v.api.blackFridayClock.subscribe(() => {});
  v.resume(now);
  const reloaded = visitor(now);
  const stopReloaded = reloaded.api.blackFridayClock.subscribe(() => {});
  assert.equal(v.api.blackFridayClock.getSnapshot(), reloaded.api.blackFridayClock.getSnapshot());
  assert.equal(v.api.blackFridayClock.getSnapshot(), api.getBlackFridayRemainingSeconds(now));
  stop(); stopReloaded();
});

test("Intervalo encerra em zero e não é criado para visitantes após o prazo", () => {
  const v = visitor(end - 1000);
  const stop = v.api.blackFridayClock.subscribe(() => {});
  v.tick(end);
  assert.equal(v.api.blackFridayClock.getSnapshot(), 0);
  assert.equal(v.intervals.size, 0);
  assert.equal(v.events.size, 0);
  v.tick(end + 60000);
  assert.equal(v.api.blackFridayClock.getSnapshot(), 0);
  stop();
  const expired = visitor(end + 1000);
  const stopExpired = expired.api.blackFridayClock.subscribe(() => {});
  assert.equal(expired.api.blackFridayClock.getSnapshot(), 0);
  assert.equal(expired.intervals.size, 0);
  stopExpired();
});

test("Visibilidade usa o mesmo prazo e encerra exatamente às 17h de Brasília", () => {
  const v = visitor(end - 1);
  assert.equal(v.api.blackFridayVisibility.getSnapshot(), false);
  const stop = v.api.blackFridayVisibility.subscribe(() => {});
  assert.equal(v.api.blackFridayVisibility.getSnapshot(), true);
  v.tick(end);
  assert.equal(v.api.blackFridayVisibility.getSnapshot(), false);
  assert.equal(v.intervals.size, 0);
  assert.equal(v.events.size, 0);
  stop();
  for (const now of [end, end + 1, end + 86400000]) {
    const expired = visitor(now);
    const unsubscribe = expired.api.blackFridayVisibility.subscribe(() => {});
    assert.equal(expired.api.blackFridayVisibility.getSnapshot(), false);
    assert.equal(expired.intervals.size, 0);
    assert.equal(expired.events.size, 0);
    unsubscribe();
  }
});

test("SSR omite a campanha e o snapshot de visibilidade só muda no encerramento", () => {
  const v = visitor(end - 2000);
  const stop = v.api.blackFridayVisibility.subscribe(() => {});
  const active = v.api.blackFridayVisibility.getSnapshot();
  assert.equal(active, true);
  v.tick(end - 1000);
  assert.equal(v.api.blackFridayVisibility.getSnapshot(), active);
  assert.equal(v.api.blackFridayVisibility.getServerSnapshot(), false);
  v.tick(end);
  assert.equal(v.api.blackFridayVisibility.getSnapshot(), false);
  stop();
});

test("Desmontagem e remontagem, inclusive Strict Mode, limpam o intervalo", () => {
  const v = visitor(start);
  const stop = v.api.blackFridayClock.subscribe(() => {});
  stop();
  v.tick(start + 5000);
  const stopAgain = v.api.blackFridayClock.subscribe(() => {});
  assert.equal(v.intervals.size, 1);
  assert.equal(v.api.blackFridayClock.getSnapshot(), 863995);
  stopAgain();
  assert.equal(v.intervals.size, 0);
  assert.equal(v.events.size, 0);
});

test("HTML inicial determinístico antes, durante e depois da campanha", () => {
  for (const now of [start - 1000, start + 1000, end + 1000]) {
    assert.equal(visitor(now).api.blackFridayClock.getServerSnapshot(), null);
  }
});

test("Importação e renderização inicial não consultam Date.now", () => {
  const v = visitor(start);
  assert.equal(v.dateReads, 0);
  assert.equal(v.api.blackFridayClock.getSnapshot(), null);
  assert.equal(v.api.blackFridayClock.getServerSnapshot(), null);
  renderCountdown(v.api);
  assert.equal(v.dateReads, 0);
  const stop = v.api.blackFridayClock.subscribe(() => {});
  assert.ok(v.dateReads > 0);
  stop();
  assert.equal(v.intervals.size, 0);
  assert.equal(v.events.size, 0);
});

test("SSR e snapshot de hidratação permanecem idênticos mesmo com o relógio ativo", () => {
  let expectedHTML;
  for (const now of [start, end - 48 * 3600000, end + 1000]) {
    const v = visitor(now);
    const initialHTML = renderCountdown(v.api);
    expectedHTML ??= initialHTML;
    assert.equal(initialHTML, expectedHTML);
    assert.match(initialHTML, /data-countdown-format="time"/);
    assert.match(initialHTML, /---:--:--/);
    assert.doesNotMatch(initialHTML, / style=/);
    const stop = v.api.blackFridayClock.subscribe(() => {});
    assert.notEqual(v.api.blackFridayClock.getSnapshot(), null);
    assert.equal(v.api.blackFridayClock.getServerSnapshot(), null);
    assert.equal(renderCountdown(v.api), initialHTML);
    stop();
    assert.equal(v.intervals.size, 0);
    assert.equal(v.events.size, 0);
  }
});

writeFileSync(path.join(output, "report.json"), JSON.stringify(results, null, 2));
console.log(JSON.stringify({ output, total: results.length, passed: results.filter(r => r.pass).length, failed: results.filter(r => !r.pass) }));
if (results.some(r => !r.pass)) process.exitCode = 1;

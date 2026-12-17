import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import vm from "node:vm";
import { projectRoot, outputDir } from "./config.mjs";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const compile = file => ts.transpileModule(readFileSync(path.join(projectRoot, file), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const configuration = compile("lib/holiday-ribbons.ts");
const clock = compile("lib/holiday-ribbon-clock.ts");
const output = outputDir("holiday-ribbons");
const results = [];
const start = Date.parse("2026-12-21T00:00:00-03:00");
const transition = Date.parse("2026-12-31T00:00:00-03:00");
const end = Date.parse("2027-01-07T00:00:00-03:00");

function visitor(initialNow, mode = "production", search = "") {
  let now = initialNow, sequence = 0, reads = 0;
  const timers = new Map(), events = new Map(), config = {}, api = {};
  const eventTarget = prefix => ({
    addEventListener: (type, fn) => events.set(prefix + type, fn),
    removeEventListener: type => events.delete(prefix + type),
  });
  class FakeDate extends Date { static now() { reads++; return now; } }
  const context = { Date: FakeDate, URLSearchParams, process: { env: { NODE_ENV: mode } } };
  vm.runInNewContext(configuration, { ...context, exports: config });
  vm.runInNewContext(clock, {
    ...context, exports: api, require: () => config,
    window: {
      ...eventTarget("window:"), location: { search },
      setTimeout: (fn, delay) => { const id = ++sequence; timers.set(id, { fn, delay }); return id; },
      clearTimeout: id => timers.delete(id),
    },
    document: eventTarget("document:"),
  });
  return {
    config, clock: api.holidayRibbonClock, timers, events,
    get reads() { return reads; },
    tick(timestamp) { now = timestamp; for (const timer of [...timers.values()]) timer.fn(); },
    event(type, timestamp) { now = timestamp; events.get(type)?.(); },
  };
}
function test(name, run) {
  try { run(); results.push({ name, pass: true }); }
  catch (error) { results.push({ name, pass: false, error: String(error) }); }
}
const { config } = visitor(start);
test("Badges originais com dimensões e textos acessíveis corretos", () => {
  for (const [index, name, alt] of [[0, "natal", "Feliz Natal!"], [1, "ano-novo", "Feliz Ano Novo!"]]) {
    const badge = config.holidayRibbons[index];
    assert.equal(badge.src, `/ribbons/badge-feliz-${name}.webp`);
    assert.equal(badge.width, 887);
    assert.equal(badge.height, 1774);
    assert.equal(badge.alt, alt);
    assert.ok(readFileSync(path.join(projectRoot, "public", badge.src)).length > 0);
  }
});
test("Faixas mobile originais com dimensões intrínsecas e transparência", () => {
  for (const [index, name, width, height] of [[0, "natal", 2169, 252], [1, "ano-novo", 2104, 228]]) {
    const mobile = config.holidayRibbons[index].mobile;
    assert.equal(mobile.src, `/ribbons/faixa-mobile-${name}.webp`);
    assert.equal(mobile.width, width);
    assert.equal(mobile.height, height);
    const image = readFileSync(path.join(projectRoot, "public", mobile.src));
    assert.equal(image.toString("ascii", 0, 4), "RIFF");
    assert.equal(image.toString("ascii", 8, 12), "WEBP");
    // VP8X contém flags e dimensões reais do canvas do WebP, sem reexportá-lo.
    const header = image.indexOf(Buffer.from("VP8X"));
    assert.ok(header >= 0);
    assert.ok(image[header + 8] & 0x10, "Canal alfa preservado");
    assert.equal(image.readUIntLE(header + 12, 3) + 1, width);
    assert.equal(image.readUIntLE(header + 15, 3) + 1, height);
  }
});
test("Brasília, UTC e continuidade da configuração", () => {
  assert.equal(start, Date.parse("2026-12-21T03:00:00Z"));
  assert.equal(transition, Date.parse("2026-12-31T03:00:00Z"));
  assert.equal(end, Date.parse("2027-01-07T03:00:00Z"));
  assert.equal(config.holidayRibbons[0].endsAt, config.holidayRibbons[1].startsAt);
});
for (const [name, now, expected] of [
  ["Antes do Natal", start - 86400000, null],
  ["Último milissegundo antes do Natal", start - 1, null],
  ["Início exato do Natal", start, "christmas"],
  ["Dia de Natal", Date.parse("2026-12-25T12:00:00-03:00"), "christmas"],
  ["Último milissegundo do Natal", transition - 1, "christmas"],
  ["Transição exata", transition, "new-year"],
  ["Primeiro milissegundo de Ano Novo", transition + 1, "new-year"],
  ["Primeiro de janeiro", Date.parse("2027-01-01T12:00:00-03:00"), "new-year"],
  ["Último milissegundo das comemorações", end - 1, "new-year"],
  ["Encerramento exato", end, null],
  ["Após encerramento", end + 86400000, null],
]) test(name, () => assert.equal(config.getHolidayRibbon(now)?.id ?? null, expected));

test("Uma visita permanece aberta desde antes do Natal até depois do encerramento", () => {
  const v = visitor(start - 1), states = [];
  const stop = v.clock.subscribe(() => states.push(v.clock.getSnapshot()?.id ?? null));
  assert.equal(v.timers.size, 1);
  assert.equal([...v.timers.values()][0].delay, 1);
  v.tick(start);
  v.tick(start + 10000);
  v.tick(transition);
  v.tick(end);
  assert.deepEqual(states, ["christmas", "new-year", null]);
  assert.equal(v.timers.size, 0);
  stop();
  assert.equal(v.events.size, 0);
});

test("Temporizadores limitados a 60 segundos, sem overflow para datas distantes", () => {
  const v = visitor(Date.parse("2026-01-01T00:00:00Z"));
  const stop = v.clock.subscribe(() => {});
  assert.equal([...v.timers.values()][0].delay, 60000);
  stop();
});
for (const type of ["document:visibilitychange", "window:focus", "window:pageshow"]) {
  test(`Retomada por ${type} recalcula o período e o próximo prazo`, () => {
    const v = visitor(start - 1);
    const stop = v.clock.subscribe(() => {});
    v.event(type, transition);
    assert.equal(v.clock.getSnapshot().id, "new-year");
    v.event(type, end);
    assert.equal(v.clock.getSnapshot(), null);
    assert.equal(v.timers.size, 0);
    stop();
  });
}
test("Assinaturas compartilham relógio; Strict Mode e desmontagem limpam os recursos", () => {
  const v = visitor(start);
  const a = v.clock.subscribe(() => {}), b = v.clock.subscribe(() => {});
  assert.equal(v.timers.size, 1);
  a();
  assert.equal(v.timers.size, 1);
  b();
  assert.equal(v.timers.size, 0);
  assert.equal(v.events.size, 0);
  const c = v.clock.subscribe(() => {});
  assert.equal(v.clock.getSnapshot().id, "christmas");
  assert.equal(v.timers.size, 1);
  c();
  assert.equal(v.events.size, 0);
});
test("Importação e SSR não consultam o horário; snapshot do servidor sempre nulo", () => {
  for (const now of [start - 1, start, transition, end]) {
    const v = visitor(now);
    assert.equal(v.clock.getServerSnapshot(), null);
    assert.equal(v.clock.getSnapshot(), null);
    assert.equal(v.reads, 0);
    const stop = v.clock.subscribe(() => {});
    assert.equal(v.clock.getServerSnapshot(), null);
    stop();
  }
});
test("Prévia em desenvolvimento continua avançando e atravessa a transição", () => {
  const v = visitor(start - 86400000, "development", "?holidayAt=2026-12-30T23:59:59-03:00");
  const stop = v.clock.subscribe(() => {});
  assert.equal(v.clock.getSnapshot().id, "christmas");
  v.tick(start - 86400000 + 1000);
  assert.equal(v.clock.getSnapshot().id, "new-year");
  stop();
});
test("Produção ignora a prévia, mesmo com query válida", () => {
  const v = visitor(start - 86400000, "production", "?holidayAt=2026-12-25T12:00:00-03:00");
  const stop = v.clock.subscribe(() => {});
  assert.equal(v.clock.getSnapshot(), null);
  stop();
});
for (const query of ["?holidayAt=2026-12-25T12:00:00", "?holidayAt=invalid", "?holidayAt=2026-99-99T00:00:00Z"]) {
  test(`Prévia inválida ou sem fuso ignorada: ${query}`, () => {
    const v = visitor(start - 86400000, "development", query);
    const stop = v.clock.subscribe(() => {});
    assert.equal(v.clock.getSnapshot(), null);
    stop();
  });
}
writeFileSync(path.join(output, "report.json"), JSON.stringify(results, null, 2));
console.log(JSON.stringify({ output, total: results.length, passed: results.filter(r => r.pass).length, failed: results.filter(r => !r.pass) }));
if (results.some(r => !r.pass)) process.exitCode = 1;

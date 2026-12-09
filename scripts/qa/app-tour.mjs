import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { openHarness, sleep, waitUntil } from './browser.mjs';
import { outputDir } from './config.mjs';

const h = await openHarness(outputDir('app-tour'));
const ids = ['inicio', 'cameras', 'alertas', 'protecao', 'imoveis'];
const require = createRequire(import.meta.url);
const axe = await readFile(require.resolve('axe-core/axe.min.js'), 'utf8');
const results = [];
function check(name, condition, details) {
    results.push({ name, pass: !!condition, details });
    console.log(JSON.stringify(results.at(-1)));
    assert.ok(condition, name);
}
const snapshot = `(() => {
    const root = document.querySelector('[data-app-tour]'), stage = root.firstElementChild;
    const header = document.querySelector('[data-header]').getBoundingClientRect();
    const phone = root.querySelector('[data-phone]').getBoundingClientRect();
    const menu = root.querySelector('[role="tablist"]').getBoundingClientRect();
    const selected = root.querySelector('[aria-selected="true"]');
    const screen = root.querySelector('[data-tour-screen]:not([hidden])');
    const copy = root.querySelector('[role="tabpanel"][data-active="true"]');
    const r = root.getBoundingClientRect();
    return { enabled: root.dataset.scrollytelling === 'true', active: root.dataset.activeStep,
        tab: selected.id, screen: screen.dataset.tourScreen, copy: copy.id,
        start: r.top + scrollY - header.height, step: (r.height - stage.getBoundingClientRect().height) / 5,
        y: scrollY, headerBottom: header.bottom, menuTop: menu.top, menuLeft: menu.left, menuRight: menu.right,
        tabLeft: selected.getBoundingClientRect().left, tabRight: selected.getBoundingClientRect().right,
        phone: { top: phone.top, bottom: phone.bottom, left: phone.left, right: phone.right, width: phone.width, height: phone.height },
        focus: document.activeElement.dataset.appNavigation ?? document.activeElement.id,
        current: screen.querySelector('[aria-current="page"]')?.dataset.appNavigation,
        horizontalOverflow: document.documentElement.scrollWidth > innerWidth,
        stageBottom: stage.getBoundingClientRect().bottom,
        ctaTop: getComputedStyle(document.querySelector('[data-mobile-cta]')).display === 'none' ? innerHeight : document.querySelector('[data-mobile-cta]').getBoundingClientRect().top,
        visiblePanels: [...root.querySelectorAll('[role="tabpanel"]')].filter(p => getComputedStyle(p).visibility === 'visible').length,
    };
})()`;
const state = sid => h.evaluate(sid, snapshot);
function synced(s, id) {
    return s.active === id && s.tab === 't-' + id && s.screen === id && s.copy === 'p-' + id;
}
async function scroll(sid, top) {
    await h.evaluate(sid, `window.scrollTo({top:${top},behavior:'instant'})`);
    // The existing immersion wrapper settles in 250 ms; compare final geometry.
    await sleep(320);
    // Under concurrent browser QA the entry frame can be scheduled later.
    // Wait for the real animations instead of sampling a moving handset.
    await waitUntil(() => h.evaluate(sid, `document.querySelector('[data-app-tour]').getAnimations({subtree:true}).every(animation => animation.playState !== 'running')`), 'tour animations settle');
}
async function clickStep(sid, id, selector = `#t-${id}`) {
    await h.evaluate(sid, `document.querySelector(${JSON.stringify(selector)}).click()`);
    await waitUntil(async () => {
        const s = await state(sid);
        return synced(s, id) && (!s.enabled || Math.abs(s.y - (s.start + (ids.indexOf(id) + .5) * s.step)) < 3);
    }, 'click synchronizes scroll and screen: ' + id);
    await sleep(250);
    check('click ' + selector, synced(await state(sid), id), await state(sid));
}
let failed;
try {
    for (const [name, width, height] of [['desktop', 1440, 1000], ['laptop', 1366, 768], ['tablet', 820, 1180]]) {
        const sid = await h.createPage(name, { width, height, readOnly: true });
        await sleep(250);
        let s = await state(sid);
        check(name + ' fits and enables scrollytelling', s.enabled, s);
        await scroll(sid, s.start - 130);
        s = await state(sid);
        check(name + ' enters naturally', s.menuTop > s.headerBottom && synced(s, 'inicio'), s);
        let bounds;
        for (let i = 0; i < ids.length; i++) {
            await scroll(sid, s.start + (i + .5) * s.step);
            const current = await state(sid);
            check(name + ' scroll -> ' + ids[i], synced(current, ids[i]) && current.visiblePanels === 1, current);
            check(name + ' sticky and no overlap ' + ids[i], current.menuTop >= current.headerBottom
                && current.phone.bottom < current.ctaTop && !current.horizontalOverflow, current);
            bounds ??= current.phone;
            check(name + ' phone stays in place ' + ids[i], Object.keys(bounds).every(key => Math.abs(bounds[key] - current.phone[key]) < 1), current.phone);
        }
        await h.screenshot(sid, name + '.png');
        for (let i = ids.length - 2; i >= 0; i--) {
            await scroll(sid, s.start + (i + .5) * s.step);
            check(name + ' reverse -> ' + ids[i], synced(await state(sid), ids[i]));
        }
        // Oscillation on either side of a boundary must not flicker the stage.
        for (const offset of [5, -5, 15, -15]) {
            await scroll(sid, s.start + s.step + offset);
            check(name + ' boundary hysteresis ' + offset, synced(await state(sid), 'inicio'));
        }
        await clickStep(sid, 'imoveis');
        s = await state(sid);
        check(name + ' selected tab is horizontally visible', s.tabLeft >= s.menuLeft - 1 && s.tabRight <= s.menuRight + 1, s);
        await clickStep(sid, 'inicio', '[data-tour-screen="imoveis"] button[aria-label="Voltar ao início do app"]');
        for (const id of ['cameras', 'protecao', 'alertas', 'inicio']) {
            await clickStep(sid, id, `[data-tour-screen]:not([hidden]) [data-app-navigation="${id}"]`);
            check(name + ' app nav current ' + id, (await state(sid)).current === id);
        }
        await clickStep(sid, 'imoveis', '[data-tour-screen="inicio"] button[aria-label="Ver todos os imóveis"]');
        await clickStep(sid, 'cameras');
        s = await state(sid);
        await scroll(sid, s.y + .8 * s.step);
        check(name + ' continues after click', synced(await state(sid), 'alertas'));
        await clickStep(sid, 'imoveis');
        await scroll(sid, s.start + 5 * s.step + 250);
        check(name + ' exits naturally and releases pin', (await state(sid)).phone.top < bounds.top && (await state(sid)).stageBottom < height, await state(sid));
        await scroll(sid, s.start + 5 * s.step + 1200);
        check(name + ' menu stays within its section', (await state(sid)).menuTop < 0, await state(sid));
        await scroll(sid, s.start + 2.5 * s.step);
        check(name + ' reverse entry', synced(await state(sid), 'alertas'));
        check(name + ' no invented Conta action', await h.evaluate(sid, `!document.querySelector('[data-tour-screen]:not([hidden]) button[data-app-navigation="conta"]')`));
        if (name === 'desktop') {
            await h.evaluate(sid, axe);
            for (const id of ids) {
                const now = await state(sid);
                await scroll(sid, now.start + (ids.indexOf(id) + .5) * now.step);
                const violations = await h.evaluate(sid, `axe.run(document.querySelector('#app'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa','best-practice']}}).then(r=>r.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})))`);
                check(name + ' accessibility ' + id, violations.length === 0, violations);
            }
        }
        // Keep the scenarios independent and avoid many live campaign timers.
        const { targetInfo } = await h.send('Target.getTargetInfo', {}, sid);
        await h.send('Target.closeTarget', { targetId: targetInfo.targetId });
    }
    const keyboard = await h.createPage('keyboard', { readOnly: true });
    await clickStep(keyboard, 'inicio');
    await h.evaluate(keyboard, `document.getElementById('t-inicio').focus({preventScroll:true})`);
    for (const [key, id] of [['ArrowRight', 'cameras'], ['End', 'imoveis'], ['Home', 'inicio'], ['ArrowLeft', 'imoveis']]) {
        await h.send('Input.dispatchKeyEvent', { type: 'keyDown', key }, keyboard);
        await h.send('Input.dispatchKeyEvent', { type: 'keyUp', key }, keyboard);
        await sleep(1200);
        const s = await state(keyboard);
        check('keyboard ' + key, synced(s, id) && s.focus === 't-' + id, s);
    }
    await clickStep(keyboard, 'inicio');
    await h.evaluate(keyboard, `document.querySelector('[data-tour-screen="inicio"] [data-app-navigation="cameras"]').focus({preventScroll:true})`);
    await h.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' }, keyboard);
    await h.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }, keyboard);
    await sleep(1300);
    check('phone keyboard focus survives screen change', (await state(keyboard)).focus === 'cameras' && synced(await state(keyboard), 'cameras'), await state(keyboard));
    const short = await h.createPage('short', { width: 844, height: 390, readOnly: true });
    check('short viewport uses natural layout', !(await state(short)).enabled);
    await clickStep(short, 'protecao');
    await h.evaluate(short, `document.querySelector('[data-tour-screen="protecao"] [data-app-navigation="alertas"]').click()`);
    await sleep(300);
    check('short viewport controls still synchronized', synced(await state(short), 'alertas'));
    check('short viewport has no artificial travel', (await state(short)).step === 0, await state(short));
    const reduced = await h.createPage('reduced', { reduced: true, readOnly: true });
    await clickStep(reduced, 'imoveis');
    check('reduced motion disables screen animation', await h.evaluate(reduced, `getComputedStyle(document.querySelector('[data-tour-screen="imoveis"]')).animationName === 'none'`));
    await clickStep(reduced, 'inicio');
    const r = await state(reduced);
    await scroll(reduced, r.start + 2.5 * r.step);
    check('reduced motion preserves scroll navigation', synced(await state(reduced), 'alertas'));
    check('no runtime errors', h.logs.errors.length === 0, h.logs.errors);
} catch (error) {
    failed = error;
} finally {
    await writeFile(h.output + '/report.json', JSON.stringify({ results, errors: h.logs.errors, console: h.logs.console }, null, 2));
    await h.stop();
}
if (failed) throw failed;

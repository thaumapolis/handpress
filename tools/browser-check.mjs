/*
 * Drive the built page in a real browser and assert what a visitor would notice.
 *
 * The claims on the screen are the test list: that the galley shows a setting and the
 * sheet shows paper until something is pulled; that pulling puts ink on the sheet and
 * says so in a printer's words; that the three numbers in the readout are measured off
 * the print rather than read back off the dials; that cutting the ink back costs the
 * sheet dearer than a full charge; that turning the sheet over really shows the back;
 * that the copy paginates and the folio follows; and that on a phone none of the loop
 * is more than a flick from the sheet.
 *
 * The ink model itself is tested mechanism-by-mechanism in tests/press.test.mjs. What
 * is measured here is gross on purpose: pixels that changed, a count that grew, a
 * number that agrees with the array it was measured from. Exact colours are the
 * goldens' business, not this file's.
 *
 * UPDATE_GOLDEN=1 records frames instead of comparing them; look at every one before
 * accepting it. BROWSER=firefox|chromium picks the engine, and the engine is named in
 * every failure, because a frame painted by one engine is not a baseline for the other.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { comparePng, goldenDir, listGoldens, shouldUpdate, writeBaseline } from './golden.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.resolve(root, process.argv[2] ?? '.tmp/shots');
const pagePath = path.resolve(root, process.env.HTML_OUT ?? 'index.html');
const engineName = process.env.BROWSER ?? 'chromium';
mkdirSync(outDir, { recursive: true });

const failures = [];
function check(name, ok, detail = '') {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `  ${detail}` : ''}`);
  if (!ok) failures.push(name);
}

const entry = process.env.PLAYWRIGHT_ENTRY;
const specifier = entry ? (entry.startsWith('/') ? pathToFileURL(entry).href : entry) : 'playwright';
const pkg = await import(specifier);
const engine = pkg[engineName] ?? pkg.default?.[engineName];
if (engine === undefined) throw new Error(`${specifier} exposes no ${engineName}`);
const browser = await engine.launch({
  executablePath: process.env.BROWSER_PATH || undefined,
  args: engineName === 'chromium' ? ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=swiftshader'] : [],
});

const VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 800, goldens: ['firstlook', 'printed', 'foul'] },
  { name: 'phone-portrait', width: 390, height: 844, isMobile: true, goldens: ['firstlook', 'printed'] },
  { name: 'phone-landscape', width: 844, height: 390, isMobile: true, goldens: ['firstlook'] },
];

/**
 * The states a baseline records.
 *
 * Each is the exact recipe the sliders take, so a golden can be re-made from the
 * numbers in this file and nothing else. `pull` says whether the frame is an
 * impression or only the bed waiting for one.
 */
const STATES = {
  firstlook: { pull: false },
  printed: { pull: true, recipe: { ink: 0.55, pressure: 0.5, damp: 0.35 } },
  foul: { pull: true, recipe: { ink: 0.95, pressure: 0.9, damp: 0.9 } },
};

async function openPage(browser, viewport) {
  const ctx = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    hasTouch: !!viewport.isMobile,
    deviceScaleFactor: 1,
    // `isMobile` is left alone deliberately. It is honoured by Chromium and WebKit
    // and ignored by Firefox -- except that a Firefox context created with it never
    // answers setViewportSize again, which is a rotation, which is the third shape a
    // phone visitor really has (measured on playwright-core 1.64.1: a context without
    // it resizes in 180-600 ms, a context with it hangs). The layout being checked
    // depends on the viewport width, not on the emulation flag.
  });
  const page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') problems.push(`console: ${msg.text()}`);
  });
  // The shop remembers the last session, which is a kindness to a visitor and a
  // disaster for a baseline: the rack count and the copy would depend on whatever a
  // previous check left behind.
  await page.addInitScript(() => {
    try { localStorage.clear(); } catch { /* no storage: nothing to clear */ }
  });
  await page.goto(pathToFileURL(pagePath).href);
  await page.waitForTimeout(300);
  return { ctx, page, problems };
}

/** Read one canvas back as ink statistics, the way a visitor reads it: dark or not. */
function canvasStats(id) {
  const el = document.getElementById(id);
  const g = el.getContext('2d', { willReadFrequently: true });
  const img = g.getImageData(0, 0, el.width, el.height).data;
  let dark = 0, mid = 0, sum = 0;
  for (let i = 0; i < img.length; i += 4) {
    const l = (img[i] * 3 + img[i + 1] * 4 + img[i + 2]) / 7;
    sum += l;
    if (l < 110) dark += 1;
    else if (l < 215) mid += 1;
  }
  const n = img.length / 4;
  return { w: el.width, h: el.height, dark: dark / n, mid: mid / n, mean: sum / n };
}

function layout() {
  const boxOf = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { id: el.id || sel, x0: r.left, y0: r.top + scrollY, x1: r.right, y1: r.bottom + scrollY, w: r.width, h: r.height };
  };
  return {
    panels: ['.press', '.stick', '.ink'].map(boxOf),
    targets: ['#pull', '#flip', '#prevPage', '#nextPage', '#presets button'].map((s) => {
      const el = document.querySelector(s);
      const r = el.getBoundingClientRect();
      return { s, w: Math.round(r.width), h: Math.round(r.height) };
    }),
    sheet: boxOf('#sheet'),
    pull: boxOf('#pull'), proof: boxOf('#proof'),
    order: [...document.querySelectorAll('main > section')].map((el) => el.className.replace('panel ', '')),
    overflow: {
      x: document.documentElement.scrollWidth - window.innerWidth,
      y: document.documentElement.scrollHeight - window.innerHeight,
    },
    label: document.getElementById('pageLabel').textContent,
    verdict: document.getElementById('verdict').textContent,
    hint: document.getElementById('bedHint').textContent,
    cards: document.querySelectorAll('.card').length,
    readout: {
      landed: document.getElementById('rLanded').textContent,
      density: document.getElementById('rDensity').textContent,
      silt: document.getElementById('rSilt').textContent,
      bite: document.getElementById('rBite').textContent,
    },
  };
}

const percent = (text) => Number((text.match(/(\d+)%/) ?? [0, -1])[1]);
const overlaps = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

async function checkFrame(page, viewport) {
  const l = await page.evaluate(layout);
  const g = await page.evaluate(canvasStats, 'galley');
  const s = await page.evaluate(canvasStats, 'sheet');
  const tag = viewport.name;

  check(`${tag}: the galley shows a setting, not a blank stick`, g.dark > 0.02,
    `${(g.dark * 100).toFixed(1)}% of it is type`);
  check(`${tag}: the bed holds paper before anything is pulled`, s.dark < 0.01 && s.mean > 190,
    `${(s.dark * 100).toFixed(2)}% dark, mean ${s.mean.toFixed(0)}`);
  check(`${tag}: the sheet is the subject of the page`, s.w * s.h > 0.05 * viewport.width * viewport.height,
    `${Math.round(s.w)}x${Math.round(s.h)} raster px in ${viewport.width}x${viewport.height}`);
  check(`${tag}: nothing overflows sideways`, l.overflow.x <= 1, JSON.stringify(l.overflow));
  const offscreen = l.panels.filter((p) => p.x0 < -1 || p.y0 < -1 || p.x1 > viewport.width + 1);
  check(`${tag}: every panel is on the page`, offscreen.length === 0, JSON.stringify(offscreen));
  const small = l.targets.filter((b) => b.h < 38 || b.w < 38);
  check(`${tag}: every control is a touch target`, small.length === 0, JSON.stringify(small));
  // The claim the reorder buys: on a phone the ink comes straight after the press.
  if (viewport.width < 1000) {
    const inkPanel = l.panels.find((p) => p.id === '.ink');
    const stick = l.panels.find((p) => p.id === '.stick');
    check(`${tag}: the ink is within reach of the sheet`, inkPanel.y0 < stick.y0,
      `ink at ${Math.round(inkPanel.y0)}, stick at ${Math.round(stick.y0)}`);
  }
}

async function checkPull(page, viewport) {
  const tag = viewport.name;
  const before = await page.evaluate(canvasStats, 'sheet');
  const l0 = await page.evaluate(layout);
  await page.evaluate(() => window.handpress.pull());
  await page.waitForTimeout(400);
  const after = await page.evaluate(canvasStats, 'sheet');
  const l1 = await page.evaluate(layout);
  const a = await page.evaluate(() => window.handpress.audit());

  // "Inked" is dark or middling rather than dark alone. How dark a printed line gets on
  // screen depends on how many samples the window gives it: a full page shown 320 px wide
  // has 4.7% of its pixels below 110 luma, the same page shown 155 px wide has 0.1%,
  // because the lines are anti-aliased into grey before they are ever black. The mean and
  // the fraction of the sheet that is no longer paper are claims about the print at any
  // scale; a fixed blackness threshold is a claim about the rasteriser.
  const inked = (s) => s.dark + s.mid;
  check(`${tag}: pulling puts ink on the sheet`,
    after.mean < before.mean - 20 && inked(after) > inked(before) + 0.02,
    `mean ${before.mean.toFixed(0)} to ${after.mean.toFixed(0)}, ${(inked(after) * 100).toFixed(1)}% of it inked`);
  check(`${tag}: the sheet says what happened, in words`,
    l1.verdict !== l0.verdict && /clean pull|short ink|foul|pale|set-off/i.test(l1.verdict), l1.verdict.slice(0, 60));
  check(`${tag}: the line under the bed agrees with the verdict`, /clean pull|short ink|foul work|pale|set-off/.test(l1.hint),
    l1.hint.slice(0, 60));
  check(`${tag}: the readout is measured off the print, not off the dials`,
    percent(l1.readout.landed) === Math.round(a.inked * 100)
    && percent(l1.readout.density) === Math.round(a.mean * 100)
    && percent(l1.readout.silt) === Math.round(a.fouled * 100),
    `${l1.readout.landed.match(/\d+%/)} vs ${Math.round(a.inked * 100)}% audited`);
  check(`${tag}: the impression goes up on the rack`, l1.cards === l0.cards + 1, `${l0.cards} to ${l1.cards}`);
  return { after, a };
}

async function checkInk(page, viewport) {
  const tag = viewport.name;
  await page.evaluate(() => window.handpress.set({ ink: 0.55, pressure: 0.5, damp: 0.35 }));
  await page.evaluate(() => window.handpress.pull());
  await page.waitForTimeout(300);
  const good = await page.evaluate(() => window.handpress.audit());
  await page.evaluate(() => window.handpress.set({ ink: 0.1, pressure: 0.45, damp: 0.2 }));
  await page.evaluate(() => window.handpress.pull());
  await page.waitForTimeout(300);
  const short = await page.evaluate(() => window.handpress.audit());
  check(`${tag}: short ink leaves most of the type off the sheet`,
    short.inked < good.inked - 0.15, `${(good.inked * 100).toFixed(0)}% then ${(short.inked * 100).toFixed(0)}%`);
  check(`${tag}: and it is called short ink`, /short ink/i.test(await page.evaluate(() => document.getElementById('bedHint').textContent)));

  await page.evaluate(() => window.handpress.set({ ink: 0.95, pressure: 0.9, damp: 0.9 }));
  await page.evaluate(() => window.handpress.pull());
  await page.waitForTimeout(300);
  const foul = await page.evaluate(() => window.handpress.audit());
  check(`${tag}: over-ink closes the whites the type shuts in`, foul.fouled > 0.3,
    `${(foul.fouled * 100).toFixed(0)}% of counters fouled`);
  await page.evaluate(() => window.handpress.set({ ink: 0.55, pressure: 0.5, damp: 0.35 }));
}

async function checkVerso(page, viewport) {
  const tag = viewport.name;
  await page.evaluate(() => window.handpress.pull());
  await page.waitForTimeout(300);
  const front = await page.evaluate(canvasStats, 'sheet');
  await page.click('#flip');
  await page.waitForTimeout(200);
  const back = await page.evaluate(canvasStats, 'sheet');
  const pressed = await page.getAttribute('#flip', 'aria-pressed');
  // The back is the same sheet seen the other way: much lighter, and the ink in
  // different places, because the image is mirrored. A flip that repaints nothing
  // is the failure this catches.
  check(`${tag}: turning the sheet over shows the back`, back.dark < front.dark * 0.5 && back.mean > front.mean + 8,
    `front mean ${front.mean.toFixed(0)} to back mean ${back.mean.toFixed(0)}`);
  check(`${tag}: and the button knows it has been pressed`, pressed === 'true', String(pressed));
  await page.click('#flip');
  await page.waitForTimeout(150);
}

async function checkPages(page, viewport) {
  const tag = viewport.name;
  const first = await page.evaluate(layout);
  const count = Number((first.label.match(/of (\d+)/) ?? [0, 1])[1]);
  check(`${tag}: the copy runs to more than one leaf`, count > 1, first.label);
  await page.click('#nextPage');
  await page.waitForTimeout(300);
  const second = await page.evaluate(layout);
  check(`${tag}: the folio follows the pager`, second.label === `page ${2} of ${count}`, second.label);
  const g = await page.evaluate(canvasStats, 'galley');
  check(`${tag}: the second leaf carries type too`, g.dark > 0.01, `${(g.dark * 100).toFixed(1)}%`);
  await page.click('#prevPage');
  await page.waitForTimeout(250);
}

/**
 * The short wide screen is where the loop is easiest to lose.
 *
 * There is room beside the sheet, so the bench can be moved there; there is no room
 * under it, so the pull is pinned to the bottom of the screen instead. Both are asserted
 * rather than trusted, because a pinned control is exactly the kind of thing that looks
 * right in one screenshot and lies across the paper at another scroll position.
 */
async function checkCockpit(page, viewport) {
  const tag = viewport.name;
  const l = await page.evaluate(layout);
  const fold = viewport.height;
  check(`${tag}: the pull is on the first screen`, l.pull.y1 <= fold + 1 && l.pull.y0 >= 0,
    `bar ${Math.round(l.pull.y0)}-${Math.round(l.pull.y1)} in ${fold} px of height`);
  check(`${tag}: and it never lies across the sheet`, !overlaps(l.pull, l.sheet),
    `bar top ${Math.round(l.pull.y0)}, paper bottom ${Math.round(l.sheet.y1)}`);
  const ink = l.panels.find((p) => p.id === '.ink');
  check(`${tag}: the bench sits beside the sheet, not under it`, ink.y0 < l.sheet.y1,
    `ink top ${Math.round(ink.y0)}, paper bottom ${Math.round(l.sheet.y1)}`);
  check(`${tag}: the proof shares the screen with the sliders`, l.proof.y0 < fold && l.proof.y1 > 0,
    `proof ${Math.round(l.proof.y0)}-${Math.round(l.proof.y1)}`);
}

async function checkLeading(page, viewport) {
  const before = await page.evaluate(() => document.getElementById('pageLabel').textContent);
  await page.evaluate(() => window.handpress.set({ lead: 9 }));
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => document.getElementById('pageLabel').textContent);
  check(`${viewport.name}: more leading means more leaves`,
    Number(after.match(/of (\d+)/)[1]) > Number(before.match(/of (\d+)/)[1]), `${before} -> ${after}`);
  await page.evaluate(() => window.handpress.set({ lead: 2 }));
  await page.waitForTimeout(250);
}

/**
 * A resize must settle, and settle at once.
 *
 * The bed is sized from the box it is in, so an app that resizes what it observes can
 * repaint forever. Comparing two late samples does not catch that: a feedback loop can
 * *converge* before the window opens and read as calm. Measuring the total repaints
 * since the resize catches it either way, and is deterministic about it.
 *
 * Four is the budget, from the triggers that legitimately exist: the `resize`
 * listener and the ResizeObserver on the bed, each coalesced to one frame, and one
 * more apiece for the frame in which the new box is actually readable. A loop costs
 * tens -- the one this check caught cost 20 for a single rotation.
 */
async function checkResize(ctx, page, viewport) {
  const read = () => page.evaluate(() => ({ ...window.handpress.counters }));
  const before = await read();
  await page.setViewportSize({ width: Math.round(viewport.width * 0.8), height: Math.round(viewport.height * 0.8) });
  await page.waitForTimeout(1200);
  const after = await read();
  const drift = Object.fromEntries(Object.keys(after).map((k) => [k, after[k] - before[k]]));
  const worst = Math.max(...Object.values(drift));
  check(`${viewport.name}: a resize settles instead of thrashing`, worst <= 4,
    `repainted ${JSON.stringify(drift)} for one resize (budget 4)`);
  const s = await page.evaluate(canvasStats, 'sheet');
  check(`${viewport.name}: and leaves a usable sheet`, s.h > 120 && s.mean > 120,
    `${Math.round(s.w)}x${Math.round(s.h)} px, mean ${s.mean.toFixed(0)}`);
  // The line under the bed belongs to the sheet, not to the moment it was pulled. It used
  // to be written only by the pull, so a rotation -- or any resize, which is what a phone
  // does on a bus -- left an inked sheet with nothing under it.
  const said = await page.evaluate(() => document.getElementById('bedHint').textContent);
  check(`${viewport.name}: and the resize keeps the line under the sheet`,
    /clean pull|short ink|foul work|pale|set-off|other settings/.test(said), said.slice(0, 52) || '(blank)');
  await ctx.close();
}

async function captureGolden(page, viewport, name) {
  const state = STATES[name];
  if (Object.keys(state.recipe ?? {}).length > 0) await page.evaluate((s) => window.handpress.set(s), state.recipe);
  if (state.pull) {
    await page.evaluate(() => window.handpress.pull());
    await page.waitForTimeout(650);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(150);
  const file = `${viewport.name}-${name}.png`;
  const shot = path.join(outDir, file);
  await page.screenshot({ path: shot });
  const dir = goldenDir(root);
  if (shouldUpdate()) {
    writeBaseline(dir, file, readFileSync(shot));
    console.log(`  recorded ${file}`);
    return;
  }
  if (!listGoldens(dir).includes(file)) {
    check(`golden ${file}`, false, `no baseline committed in ${path.relative(root, dir)}`);
    return;
  }
  const diff = await comparePng(page, shot, path.join(dir, file));
  check(`golden ${file}`, diff === null, diff === null ? `matches on ${engineName}` : `${diff} (on ${engineName})`);
}

for (const viewport of VIEWPORTS) {
  for (const name of viewport.goldens) {
    const { ctx, page, problems } = await openPage(browser, viewport);
    await captureGolden(page, viewport, name);
    check(`${viewport.name}-${name}: painted without console trouble`, problems.length === 0, problems.join(' | '));
    await ctx.close();
  }

  const { ctx, page, problems } = await openPage(browser, viewport);
  check(`${viewport.name}: the page runs clean`, problems.length === 0, problems.join(' | '));
  await checkFrame(page, viewport);
  await checkPull(page, viewport);
  if (viewport.name === 'phone-landscape') {
    await checkCockpit(page, viewport);
  } else {
    await checkVerso(page, viewport);
    await checkPages(page, viewport);
    await checkLeading(page, viewport);
    await checkInk(page, viewport);
  }
  check(`${viewport.name}: every gesture left the page able to draw`, problems.length === 0, problems.join(' | '));
  await checkResize(ctx, page, viewport);
}

await browser.close();

if (failures.length > 0) {
  console.log(`\n${failures.length} browser check(s) FAILED on ${engineName}`);
  process.exit(1);
}
console.log(`\nall browser checks passed on ${engineName}`);

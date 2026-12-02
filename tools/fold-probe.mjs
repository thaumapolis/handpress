#!/usr/bin/env node
/*
 * What is on the first screen, in the states the press can actually be in.
 *
 * A suite of 542 browser checks was green while the one verb whose object leaves the page
 * sat 222 px below the fold at 1280 x 800 and 303 px at 390 x 844. Existence, size and
 * wiring are all assertable and none of them is visibility, so this answers the question
 * in one run: for eight windows and three states, where each part of the bench sits
 * against the fold, and how big the sheet is while it does.
 *
 * The states are not the arrival frame, because arrival is the cheapest case. Which verbs
 * stand on the press bar, and how long the page label is between the arrows, both move:
 * a made-up quarto is that row at its longest. Each window waits for the press to settle
 * and then for the layout the opening proof leaves behind, which is what a visitor is
 * handed.
 *
 * Price a layout change by comparing two builds, never by editing one: the bed sizes the
 * sheet against boxes it measured before the edit, so a mutation in the live document
 * answers "free" when the answer is not free.
 *
 *   nix develop --command node tools/build.mjs index.html
 *   nix develop --command node tools/fold-probe.mjs index.html > /tmp/after.jsonl
 *   nix develop --command node tools/fold-probe.mjs index.html /tmp/shots   # and the frames
 *   git worktree add --detach /tmp/hp-head HEAD
 *   (cd /tmp/hp-head && nix develop --command node tools/build.mjs index.html)
 *   nix develop --command node tools/fold-probe.mjs /tmp/hp-head/index.html > /tmp/before.jsonl
 *   jq -s 'group_by(.window + "/" + .state) | map({at: .[0].window + "/" + .[0].state, before: .[0], after: .[1]})' ...
 *
 * One JSON object per window and state, so the comparison is a `jq` join rather than a
 * table read by eye.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const html = process.argv[2] ?? 'index.html';
// A second argument writes the arrival frame of every window there. The numbers say where a
// box sits; only the picture says whether two arrows with nothing between them read as a
// page count that gave up.
const shots = process.argv[3] ?? null;
const entry = process.env.PLAYWRIGHT_ENTRY;
const specifier = entry ? (entry.startsWith('/') ? pathToFileURL(entry).href : entry) : 'playwright';
const pkg = await import(specifier);
const engine = pkg.chromium ?? pkg.default?.chromium;
if (engine === undefined) throw new Error(`${specifier} exposes no chromium`);
const browser = await engine.launch({
  executablePath: process.env.BROWSER_PATH || undefined,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=swiftshader'],
});

const WINDOWS = [
  ['1920x1080', 1920, 1080, false], ['1440x900', 1440, 900, false], ['1280x800', 1280, 800, false],
  ['1150x800', 1150, 800, false], ['1024x768', 1024, 768, false], ['390x844', 390, 844, true],
  ['844x390', 844, 390, true], ['740x360', 740, 360, true],
];
// The parts a verb can be asked to live beside, and the paper they are paid out of.
const PARTS = ['.pressbar', '.slip', '.bed', '.hint', '.actions', '#pull', '#keep', '#kept', '.readout'];

const read = (page) => page.evaluate((parts) => {
  const box = (sel) => {
    const el = document.querySelector(sel);
    if (el === null) return null;
    const r = el.getBoundingClientRect();
    return { y0: Math.round(r.y), y1: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height),
      hidden: el.hidden || getComputedStyle(el).display === 'none' };
  };
  const bar = document.querySelector('.pressbar');
  const verbs = [...bar.children].filter((el) => !(el.hidden || getComputedStyle(el).display === 'none'));
  const label = document.getElementById('pageLabel');
  const sheet = document.getElementById('sheet');
  return {
    fold: window.innerHeight,
    doc: Math.round(document.documentElement.scrollHeight),
    rowLines: new Set(verbs.map((el) => Math.round(el.getBoundingClientRect().y))).size,
    rowOutside: bar.scrollWidth - bar.clientWidth,
    label: label.textContent,
    labelRoom: [label.clientWidth, label.scrollWidth],
    leaf: [Math.round(sheet.getBoundingClientRect().width), Math.round(sheet.getBoundingClientRect().height)],
    parts: Object.fromEntries(parts.map((p) => [p, box(p)])),
  };
}, PARTS);

for (const [window_, width, height, touch] of WINDOWS) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: touch });
  const page = await ctx.newPage();
  await page.addInitScript(() => { try { localStorage.clear(); } catch { /* nowhere to clear */ } });
  await page.goto(pathToFileURL(html).href);
  await page.waitForFunction(() => window.handpress !== undefined && !window.handpress.busy());
  // The opening proof repaints the docket above the bed, which moves the bed and so the
  // sheet: measured before it lands is a different layout from the one on screen.
  await page.waitForTimeout(3500);
  const lines = { arrival: await read(page) };
  if (shots !== null) {
    mkdirSync(shots, { recursive: true });
    writeFileSync(`${shots}/${window_}-arrival.png`, await page.screenshot());
  }
  await page.click('#pull');
  await page.waitForFunction(() => window.handpress !== undefined && !window.handpress.busy());
  await page.waitForTimeout(1200);
  lines.pulled = await read(page);
  await page.evaluate(() => document.querySelector('#makeUp button[data-makeup="quarto"]').click());
  await page.waitForTimeout(1200);
  lines.quarto = await read(page);
    for (const [state, d] of Object.entries(lines)) console.log(JSON.stringify({ window: window_, state, ...d }));
  await ctx.close();
}
await browser.close();

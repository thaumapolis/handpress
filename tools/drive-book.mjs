#!/usr/bin/env node
/*
 * Serve the whole order book, the way a diligent printer would, and say whether it ends.
 *
 * Why this is its own run rather than another section of browser-check.mjs: the claim it
 * tests is the one every other check sits on top of. Sixty pulls' worth of commissions is
 * what turns this press into something a stranger would spend thirty minutes on, and until
 * now the sentence that ends it -- `Here ends the book, served in full.` -- had only ever
 * been pinned in Node, by handing colophon.js a tally it was told to trust. Nothing in a
 * browser had walked the book, so nothing knew whether the book can be walked: whether the
 * metal survives the last octavo run, whether the ledger advances for every client, whether
 * the press still says what it is doing fifty sheets in.
 *
 * The policy is a careful shop, not an optimal one: beat the ink before every pull, dress
 * the pile whenever it has fallen short, wipe the form once it crosses the point the row
 * wakes at, and cast a new fount when the face has worn enough to lose a sheet. A diligent
 * printer who cannot finish has found a design bug rather than a hard game, so this fails
 * loudly and names the commission and the pull where it stopped.
 *
 *   nix develop --command node tools/drive-book.mjs
 *   nix develop --command node tools/drive-book.mjs index.html 390 844
 */
import { pathToFileURL } from 'node:url';

const html = process.argv[2] ?? 'index.html';
const width = Number(process.argv[3] ?? 1280);
const height = Number(process.argv[4] ?? 800);
const PULL_CAP = 400;
const STALL_CAP = 40;
// A leaf run is the quick one -- no chase to change between sheets, so the rhythm is pull,
// hand it over, pull again -- and pulling that fast lays every sheet onto one that is still
// wet. Measured (tests/press.test.mjs, and `isSetOff` in grade.js): at the shop's own 0.55 a
// second sheet inside the drying time takes 0.20 of black onto its open paper, which the
// docket counts as a fault. A thin film keeps the ghost at 0.08 and the sheet clean, which
// is what the app's own advice amounts to; the only other cure is forty-five seconds a sheet.
// A made-up sheet meets the tympan's packing between its formes rather than the next sheet,
// so it gets the full film back.
const LEAF_INK = 0.35;

const entry = process.env.PLAYWRIGHT_ENTRY;
const specifier = entry ? (entry.startsWith('/') ? pathToFileURL(entry).href : entry) : 'playwright';
const pkg = await import(specifier);
const engine = pkg.chromium ?? pkg.default?.chromium;
if (engine === undefined) throw new Error(`${specifier} exposes no chromium`);
const browser = await engine.launch({
  executablePath: process.env.BROWSER_PATH || undefined,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=swiftshader'],
});
const ctx = await browser.newContext({ viewport: { width, height } });
const page = await ctx.newPage();
const problems = [];
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });

// A book finished from a saved afternoon is a different question, so start clean.
await page.addInitScript(() => { try { localStorage.clear(); } catch { /* nowhere to clear */ } });
await page.goto(pathToFileURL(html).href);
await page.waitForFunction(() => window.handpress !== undefined && !window.handpress.busy());
await page.waitForTimeout(500);

const click = (sel) => page.click(sel);
const ask = (fn, arg) => page.evaluate(fn, arg);
const settle = async () => {
  await page.waitForFunction(() => !window.handpress.busy());
  await page.waitForTimeout(60);
};

// The shop pulls its own proof before anybody arrives, so the day does not start at zero and
// neither can this arithmetic: whatever the account already holds is the baseline, and the
// claim is about the pulls this run made.
const boot = await ask(() => window.handpress.day());
const shopInk = await ask(() => window.handpress.state.ink);

let pulls = 0;
let recasts = 0;
let spoiltSeen = 0;
let current = null;
let commissionPulls = 0;
const served = [];

while (pulls < PULL_CAP) {
  const up = await ask(() => {
    const o = window.handpress.order();
    if (o === null) return null;
    return { id: o.id, client: o.client, need: o.need, makeUp: o.makeUp,
      done: window.handpress.job().done, spoilt: window.handpress.job().spoilt };
  });
  if (up === null) break;

  if (current === null || current.id !== up.id) {
    if (current !== null) {
      served.push(`${current.client} in ${commissionPulls} pulls`);
      console.log(`served ${served[served.length - 1]}`);
    }
    current = up;
    commissionPulls = 0;
    // Thin the film for a leaf run, fat again for a chase. Beating moves the slate's charge
    // 85% of the way to the aim each time (SHOP.TAKE), so this costs two verbs and no
    // waiting -- the difference between a careful shop and a patient one.
    await ask((ink) => window.handpress.set({ ink }), up.makeUp === 'leaf' ? LEAF_INK : shopInk);
    await click(`#makeUp button[data-makeup="${up.makeUp}"]`);
    await page.waitForTimeout(250);
    console.log(`  ${up.client} wants ${up.need} ${up.makeUp}: ${new Date().toISOString().slice(11, 19)}`);
  }

  // The bench, tended before every sheet: the four verbs the shop offers, in the order a
  // printer notices the need. Nothing here invents a fifth.
  const need = await ask(() => {
    const s = window.handpress.shop(); const st = window.handpress.state;
    return { beat: s.charge < st.ink * 0.9, wet: s.wet < st.damp - 0.02, wipe: s.grime > 0.25 };
  });
  if (need.beat) { await click('#beatInk'); await settle(); }
  if (need.wet) { await click('#wetPile'); await settle(); }
  if (need.wipe) { await click('#wipeForm'); await settle(); }

  // A made-up sheet is two pulls, and the press deliberately does not turn the paper for
  // anybody -- the chase comes off and a new one goes on, which is a hand's work. So the
  // driver obeys the sentence under the sheet rather than reconstructing `state.forme`:
  // whenever the shop says turn it, it turns it, with the same arrow a visitor presses.
  const turn = await ask(() => /turn the sheet|fresh sheet is on the chase/.test(document.getElementById('bedHint').textContent));
  if (turn) {
    // Which arrow is live depends on which side the chase is standing on, so take the one
    // the press is offering rather than assuming it is the one on the right.
    const picked = await ask(() => {
      for (const id of ['nextPage', 'prevPage']) {
        const b = document.getElementById(id);
        if (!b.disabled) { b.click(); return id; }
      }
      return null;
    });
    if (picked === null) throw new Error(`the press told me to turn the sheet with no arrow live at pull ${pulls}`);
    await settle();
  }

  const before = await ask(() => ({ done: window.handpress.job().done }));
  await ask(() => window.handpress.pull());
  await settle();
  pulls += 1;
  commissionPulls += 1;

  const after = await ask(() => ({
    done: window.handpress.job().done, spoilt: window.handpress.job().spoilt,
    wear: window.handpress.shop().wear, hint: document.getElementById('bedHint').textContent,
  }));
  if (after.spoilt > spoiltSeen) {
    spoiltSeen = after.spoilt;
    console.log(`  spoilt one at pull ${pulls} (wear ${after.wear.toFixed(2)}): ${after.hint.slice(0, 90)}`);
    // Wear is the one fault neither ink nor water puts right, and the bench has a verb for
    // it, so a careful shop uses it rather than going on wasting paper.
    if (after.wear > 0.3) {
      await click('#recast');
      await settle();
      recasts += 1;
      console.log(`  cast a new fount at ${after.wear.toFixed(2)} of wear`);
    }
  }
  if (after.done === before.done && after.spoilt === spoiltSeen && commissionPulls > STALL_CAP) {
    await browser.close();
    throw new Error(`${up.client} stopped advancing after ${commissionPulls} pulls of ${up.makeUp}: ${after.hint}`);
  }
}
if (current !== null) {
  served.push(`${current.client} in ${commissionPulls} pulls`);
  console.log(`served ${served[served.length - 1]}`);
}

const end = await ask(() => ({
  order: window.handpress.order(),
  tally: document.getElementById('slipTally').textContent,
  dayline: document.getElementById('dayline').textContent,
  slips: document.getElementById('slip').textContent.replace(/\s+/g, ' ').trim(),
  rack: window.handpress.run().length,
  day: window.handpress.day(),
}));
console.log(`\nbook: ${end.tally} | ${end.dayline}`);
console.log(`slip says: ${end.slips}`);

// The payoff sentence, taken the way a visitor takes it: from the chip, into the copy box.
await click('#dayPreset');
await page.waitForTimeout(300);
const colophon = await ask(() => document.getElementById('copy').value.trim());
console.log(`\ncolophon: ${colophon}`);
console.log(`\n${pulls} pulls, ${recasts} recasts, ${end.rack} sheets on the rack`);

const failed = problems.slice();
if (end.order !== null) failed.push(`the book stopped on ${end.order.client}`);
if (!/Here ends the book/.test(colophon)) failed.push('the printed account does not end the book');
if (served.length !== 6) failed.push(`served ${served.length} of 6 commissions`);
// The day's line is the arithmetic the colophon is made of, so it has to count the run that
// happened rather than the pictures still hanging on the rack. `day.paper` is the press's
// own numbering of every sheet it laid, a second count from different machinery, so this
// cannot be satisfied by the tally agreeing with itself.
if (end.day.formes !== boot.formes + pulls) {
  failed.push(`the day advanced ${end.day.formes - boot.formes} formes over ${pulls} pulls`);
}
if (end.day.sheets !== end.day.paper) {
  failed.push(`the day counts ${end.day.sheets} sheets against ${end.day.paper} papers laid`);
}
await browser.close();
if (failed.length > 0) throw new Error(failed.join('; '));
console.log('the book is walkable: every commission served, and the shop says so');

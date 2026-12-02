/*
 * What decides whether the next sheet is spoiled: the dials, or the sheet on the bed.
 *
 *   node tools/sweep-setoff.mjs
 *
 * `bedSummary` warns, before the paper goes down, that the sheet below is still wet. The
 * warning has to predict a fault that `grade.js` will only measure after the pull, so it
 * stands or falls on how often it means what it says: the cure it offers is forty-five
 * seconds of waiting, and a warning that fires over a sheet that would have come out
 * clean trains a visitor to ignore the one that would not have.
 *
 * Two candidates, and the sweep is what chooses:
 *   - the recipe now on the shop (`printModel(recipeNow()).setOff`), which is the film the
 *     balls are carrying;
 *   - `lastPrint.setOff`, the coefficient the sheet *below* was pulled with, which is the
 *     ink that is actually there to give up.
 *
 * Method: print the forme with the sheet-below's model, mirror its cover the way
 * `pullImpression` does, print the second sheet with the sheet-above's model, and measure
 * the ghost with `ghostAudit` -- the same call the shipped grade makes. `paper` is then the
 * statistic `FAULT.soiled` bounds.
 *
 * What is not claimed: that 81 pairs is a distribution. It is the grid the two predictors
 * disagree on, and the disagreement is the point.
 */
import { printModel, printSheet, distanceField, ghostAudit, DEFAULTS } from '../src/press.js';
import { FAULT, isSetOff } from '../src/grade.js';

const S = 2, W = 480, H = 120;
const ink8 = new Uint8Array(W * H);
const rect = (x0, y0, x1, y1) => {
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) ink8[y * W + x] = 255;
};
for (const x of [20, 44, 68, 200, 224, 248]) rect(x, 10, x + 16, 110);   // stems
for (const x of [100, 108, 116, 290, 298, 306]) rect(x, 10, x + 2, 110);  // hairlines
const dist = distanceField(ink8, W, H);

const below = [0.2, 0.3, 0.35, 0.4, 0.5, 0.55, 0.7, 0.85, 1.0];
const above = [0.2, 0.3, 0.35, 0.4, 0.5, 0.55, 0.7, 0.85, 1.0];

const pair = (inkBelow, inkAbove) => {
  const bm = printModel({ ...DEFAULTS, ink: inkBelow });
  const first = printSheet({ dist, s: S, w: W, h: H, model: bm });
  const a = Uint8Array.from(first.cover, (v) => Math.round(v * 255));
  const am = printModel({ ...DEFAULTS, ink: inkAbove });
  const ghost = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) ghost[y * W + x] = (a[y * W + (W - 1 - x)] / 255) * bm.setOff;
  }
  const second = printSheet({ dist, s: S, w: W, h: H, model: am, ghost });
  const g = ghostAudit({ ghost, cover: second.cover, own: second.own, ink8, density: am.density });
  return { setOffBelow: bm.setOff, setOffAbove: am.setOff, ...g, fault: isSetOff({ ghostPeak: g.peak, ghostPaper: g.paper }) };
};

const rows = [];
for (const b of below) for (const a of above) rows.push({ b, a, ...pair(b, a) });

const header = ['below', 'above', 'setOff\nbelow', 'setOff\nabove', 'ghost\npaper', 'ghost\npeak', 'fault',
  'warns on\nthe dials', 'warns on\nthe sheet'];
console.log(header.map((h) => h.padEnd(10)).join(''));
for (const r of rows) {
  const cols = [r.b.toFixed(2), r.a.toFixed(2), r.setOffBelow.toFixed(3), r.setOffAbove.toFixed(3),
    r.paper.toFixed(3), r.peak.toFixed(3), r.fault ? 'yes' : 'no',
    r.setOffAbove > FAULT.soiled ? 'yes' : 'no', r.setOffBelow > FAULT.soiled ? 'yes' : 'no'];
  console.log(cols.map((c) => c.padEnd(10)).join(''));
}

const tally = (key) => {
  let falseAlarm = 0, silence = 0;
  for (const r of rows) {
    const warns = r[key] > FAULT.soiled;
    if (warns && !r.fault) falseAlarm++;
    if (!warns && r.fault) silence++;
  }
  return { falseAlarm, silence };
};
const dials = tally('setOffAbove');
const sheet = tally('setOffBelow');
console.log(`\nsend-back line: FAULT.soiled = ${FAULT.soiled}, over ${rows.length} pairs`);
console.log(`warned on the dials:       ${dials.falseAlarm} alarms over a clean sheet, ${dials.silence} spoils not warned`);
console.log(`warned on the sheet below: ${sheet.falseAlarm} alarms over a clean sheet, ${sheet.silence} spoils not warned`);
for (const r of rows) {
  if ((r.setOffBelow > FAULT.soiled) !== r.fault) {
    console.log(`\nthe one the sheet-below rule gets wrong: below ${r.b}, above ${r.a} -- setOff `
      + `${r.setOffBelow.toFixed(3)} against paper ${r.paper.toFixed(3)}`);
  }
}

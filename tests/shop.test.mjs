/*
 * The shop, in Node: what a day of pulling costs, and what the printer can do back.
 *
 * These are shape claims, not rate claims. There is no published figure for how fast a
 * pile of paper dries or how much film a forme lifts off a leather ball, so nothing here
 * asserts a number a densitometer would check. What is asserted is the thing that would
 * make the shop a lie if it were false: ink is conserved and cannot come back, a beating
 * never overshoots the slate it is beaten on, an empty forme cannot drink, and a run that
 * is left alone actually drifts -- which last claim is the whole reason this file exists.
 */
import {
  SHOP, IN_TRUE, OUT, openShop, workBalls, dampPile, spentInk, dried, afterPull,
  outOfTrue, needsWork, wantsWiping, wipeForm,
} from '../src/shop.js';

let failed = 0;
const ok = (name, cond, detail = '') => {
  console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${name}${detail ? `  ${detail}` : ''}`);
  if (!cond) failed++;
};
const near = (a, b, eps = 1e-12) => Math.abs(a - b) <= eps;

// A page set at 12 pt on 24 picas covers about a twelfth of the sheet; measured off the
// forme's own coverage field (the mean of ink8) rather than guessed, at 12 on 14 leading.
const PAGE = 0.09;

/* ------------------------------------------------------------------- the drain -- */
{
  const shop = openShop({ ink: 0.55, damp: 0.35 });
  const run = [];
  let s = shop;
  for (let i = 0; i < 24; i++) { s = afterPull(s, PAGE); run.push(s.charge); }

  ok('a run left alone drifts: twenty-four sheets take the charge below a third',
    run[23] < shop.charge / 3, `${shop.charge} -> ${run[23].toFixed(3)}`);
  ok('and it drifts early enough to matter: five sheets is a tenth of the ink off',
    run[4] < shop.charge * 0.9, `${run[4].toFixed(3)} after five`);
  ok('the fall is monotone -- nothing in the shop puts ink back',
    run.every((v, i) => i === 0 || v < run[i - 1]));
  ok('the fall is smooth: no sheet costs twice what the one before it cost',
    run.every((v, i) => i === 0 || run[i - 1] - v <= (run[i - 2] ?? run[i - 1] - v) * 1.0001 + 1e-12));
}

{
  ok('ink is conserved: a pull can never spend more than the balls carry',
    [1, 0.5, 0.02, 0].every((c) => spentInk(c, 1) <= c + 1e-15),
    [1, 0.5, 0.02, 0].map((c) => `${c}->${spentInk(c, 1).toFixed(4)}`).join(' '));
  ok('a dry ball prints nothing and spends nothing', spentInk(0, PAGE) === 0);
  ok('an empty forme cannot drink', spentInk(0.55, 0) === 0);
  ok('negative coverage is not a way to charge the balls', spentInk(0.55, -1) === 0);
  ok('drinking is proportional to the type on the sheet, while it can be',
    near(spentInk(0.55, 0.02) * 2, spentInk(0.55, 0.04))
    && near(spentInk(0.55, 0.04) * 2, spentInk(0.55, 0.08)));
  ok('and it is capped, so the balls survive their own forme',
    spentInk(0.9, 1) <= 0.9 * SHOP.MAX_DRAIN + 1e-15, `${spentInk(0.9, 1).toFixed(4)}`);
  ok('the cap is under a third of a charge: an edition does not empty the balls at once',
    SHOP.MAX_DRAIN < 1 / 3);
}

/* -------------------------------------------------------------------- the hand -- */
{
  const aim = 0.55;
  const shop = openShop({ ink: aim, damp: 0.35 });
  const beats = [];
  let s = { ...shop, charge: 0 };
  for (let i = 0; i < 8; i++) { s = workBalls(s, aim); beats.push(s.charge); }

  ok('one beating closes most of the gap, and never all of it',
    beats[0] > 0.5 * aim && beats[0] < aim, beats[0].toFixed(3));
  ok('two beatings bring the balls nearly to the slate',
    Math.abs(beats[1] - aim) < 0.05, beats[1].toFixed(3));
  ok('the charge rises and never overshoots the slate it is beaten on',
    beats.every((v, i) => i === 0 || (v > beats[i - 1] && v <= aim)));
  ok('worked on a clean slate, the same action takes the ink off',
    (() => {
      let w = { ...shop, charge: 0.5 };
      const seen = [];
      for (let i = 0; i < 5; i++) { w = workBalls(w, 0); seen.push(w.charge); }
      return seen[4] < 0.05 && seen.every((v, i) => i === 0 || v < seen[i - 1]) && seen.every((v) => v >= 0);
    })(), `${beats.length} beats on nothing`);
  ok('the cloth brings the pile nearer the wet you asked for than the hand does',
    SHOP.SOAK > SHOP.TAKE, `${SHOP.SOAK} > ${SHOP.TAKE}`);
  ok('and it does not oversoak: a dry pile wetted to a damp aim ends damp, not sodden',
    near(dampPile({ wet: 0 }, 0.35).wet, 0.35 * SHOP.SOAK) && dampPile({ wet: 0 }, 0.35).wet < 0.35);
  ok('a pile wetter than the aim comes down to it, the same law the other way',
    dampPile({ wet: 0.9 }, 0.35).wet < 0.9 && dampPile({ wet: 0.9 }, 0.35).wet > 0.35);
}

/* ---------------------------------------------------------------------- the pile -- */
{
  ok('the pile dries by a little per sheet, and cannot dry below dry',
    dried(1) === 1 - SHOP.DRY_PER_SHEET && dried(0.001) === 0 && dried(0) === 0);
  let wet = 0.35;
  const days = [];
  for (let i = 0; i < 60; i++) { wet = dried(wet); days.push(wet); }
  ok('a damp pile is bone dry inside two days\' work', days[40] === 0, `dry after ${days.findIndex((v) => v === 0) + 1} sheets`);
  ok('and it is still damp enough to matter a fifth of the way in', days[6] > 0.25, `${days[6].toFixed(3)} after seven sheets`);
  ok('the pile is the slowest thing in the shop: a sheet costs less damp than ink',
    SHOP.DRY_PER_SHEET < spentInk(0.55, PAGE), `${SHOP.DRY_PER_SHEET} < ${spentInk(0.55, PAGE).toFixed(4)}`);
}

/* ------------------------------------------------------------------- out of true -- */
{
  ok('a state within a fiftieth of the aim is in true', outOfTrue(0.55, 0.55) === OUT.TRUE
    && outOfTrue(0.55 + IN_TRUE / 2, 0.55) === OUT.TRUE);
  ok('short and over are decided the same way round', outOfTrue(0.4, 0.55) === OUT.SHORT
    && outOfTrue(0.7, 0.55) === OUT.OVER);
  ok('the boundary is symmetric', needsWork(0.55 - IN_TRUE * 1.5, 0.55) === needsWork(0.55 + IN_TRUE * 1.5, 0.55));
  ok('nothing to print is not the same as nothing to do', needsWork(0, 0) === false);
  ok('the three verdicts are the only ones there are',
    new Set([outOfTrue(0, 1), outOfTrue(1, 0), outOfTrue(0.5, 0.5)]).size === 3);
}

/* ------------------------------------------------------------------ the account -- */
{
  const shop = openShop({ ink: 0.55, damp: 0.35 });
  const cost = spentInk(shop.charge, PAGE);
  const next = afterPull(shop, PAGE);
  ok('the sheet prints with the charge it finds: the shop is spent after, not before',
    next.charge === shop.charge - cost && shop.charge === 0.55, `${cost.toFixed(4)} spent`);
  ok('the pull says what it drank, and it is the same ink that went', next.drank === cost);
  ok('and it counts the sheet', next.sheets === shop.sheets + 1);
  ok('afterPull leaves the shop it was given alone', shop.wet === 0.35 && next.wet !== shop.wet
    && Object.keys(shop).length === 6);
}

/* --------------------------------------------------------------------- dirt -- */

{
  const aim = { ink: 0.55, damp: 0.35 };
  const shop = openShop(aim);
  ok('a form newly locked up, or newly wiped, carries no dirt', shop.grime === 0);
  ok('and a sheet laid on it begins to fouling it', afterPull(shop, PAGE).grime > 0);

  // The one-directional half of the law: nothing in here takes dirt off the low metal,
  // because the paper cannot reach it and the balls only lay more. `wipeForm` is the
  // whole of the way back, and it is the only way.
  let s = openShop(aim);
  const rise = [];
  for (let i = 0; i < 30; i++) { s = afterPull({ ...s, charge: aim.ink }, PAGE); rise.push(s.grime); }
  ok('dirt rises with every inked pull and never falls: there is no passive way back',
    rise.every((v, i) => i === 0 || v > rise[i - 1]), `after thirty passes ${s.grime.toFixed(3)}`);
  ok('and it saturates -- a fouled shoulder holds no more than a fouled shoulder can',
    rise[29] < 1 && rise[29] - rise[28] < rise[1] - rise[0],
    `first pass ${rise[0].toFixed(4)}, thirtieth ${rise[29].toFixed(4)}`);
  ok('it cannot be pushed past holding, however many sheets you feed it',
    Array.from({ length: 400 }).reduce((q) => afterPull({ ...q, charge: aim.ink }, PAGE), s).grime <= 1);

  const cloth = wipeForm(s);
  ok('the cloth takes it all off, which is the whole of what a wipe is', cloth.grime === 0);
  ok('and takes nothing else with it -- not the ink on the balls, not the damp in the pile',
    cloth.charge === s.charge && cloth.wet === s.wet && cloth.wear === s.wear
    && cloth.sheets === s.sheets && Object.keys(cloth).length === Object.keys(s).length);
  ok('and the shop it was given is left alone', s.grime === rise[29] && wipeForm(s) !== s);

  // What the drift is a function of: the film on the leather, and nothing else. A dry
  // ball has nothing to grind in; a full one has all of it.
  ok('an empty ball fouls nothing', afterPull({ ...shop, charge: 0 }, PAGE).grime === 0);
  ok('and the fouling is proportional to what the balls carry while they roll',
    afterPull({ ...shop, charge: 0.2 }, PAGE).grime < afterPull({ ...shop, charge: 0.8 }, PAGE).grime);
  // Deliberately not a function of the type on the bed. `coverage` is a share of a chase,
  // and on the running page it measures how much of the sheet is blank -- 0.0105 for an
  // octavo locked up with the default copy against 0.27 filled out to a quire, which is a
  // fact about the copy and not about the shoulders. See the note on DIRT in `shop.js`.
  ok('one pass dirties the form the same whatever is standing on the bed',
    afterPull(shop, 0).grime === afterPull(shop, PAGE).grime
    && afterPull(shop, PAGE).grime === afterPull(shop, 1).grime,
    `${afterPull(shop, 0).grime.toFixed(4)} per pass at the shop's own ink`);

  // The row's own question, asked here rather than in the page: the cloth should not be
  // offered on the first pass of a morning, and should be offered well before the fault.
  ok('a first pass does not wake the row', !wantsWiping(afterPull(shop, PAGE).grime));
  // Where that dirtiness sits against the fault is a question about the rendered sheet, and
  // it is answered there -- `tests/press.test.mjs` measures the row waking at between a
  // quarter and three quarters of the fouling that loses a sheet. Here the state is enough:
  // the row is off at the start of the day and on above the number the shop carries.
  ok('and the row wakes above its own number', wantsWiping(SHOP.WIPE_AT + 0.01)
    && !wantsWiping(SHOP.WIPE_AT));
  ok('a wiped form is not worth wiping', !wantsWiping(0));
}

/* ------------------------------------------------------- keeping a day in hand -- */
{
  // A printer who beats the balls before every sheet, and never lets the pile go: does
  // the shop hold? It holds below the slate -- the balls are never as full as the table,
  // because every pull lifts film off them -- but it must not fall away under them.
  const aim = { ink: 0.55, damp: 0.35 };
  let s = openShop(aim);
  const low = [];
  for (let i = 0; i < 40; i++) {
    if (needsWork(s.charge, aim.ink)) s = workBalls(s, aim.ink);
    low.push(s.charge);
    s = afterPull(s, PAGE);
  }
  ok('a tended press keeps its ink: no sheet in forty falls below four fifths of the slate',
    Math.min(...low) >= aim.ink * 0.8, `lowest ${Math.min(...low).toFixed(3)} of ${aim.ink}`);

  // Left alone, the same forty sheets end far below where the first started, which is
  // the drift a visitor is meant to notice rather than read about.
  let idle = openShop(aim);
  for (let i = 0; i < 40; i++) idle = afterPull(idle, PAGE);
  ok('left alone for forty sheets the balls are a tenth of what they were',
    idle.charge < aim.ink * 0.1, idle.charge.toFixed(4));
  ok('and the pile is dry with them', idle.wet === 0, idle.wet.toFixed(3));
}

console.log(failed === 0 ? 'shop: all passed' : `shop: ${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);

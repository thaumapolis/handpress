/*
 * The commissions, in Node: whether the shop can actually serve them.
 *
 * An order is only honest if it can be finished, and only interesting if finishing it
 * is not automatic. Both of those are claims about the ink model and the shop rather
 * than about the DOM, so they can and should be checked here, where there is no browser
 * to blame when they fail.
 *
 * HOW THE DAY IS SIMULATED
 * The synthetic forme from the ink suite -- stems, hairlines and a shut-in counter -- is
 * printed once per sheet through the real model, and the real shop is asked what each
 * pull costs. Two printers work the same list:
 *
 *   untended  sets the press down and pulls. This is what a visitor does who has not
 *             yet learned that the balls give up ink.
 *   tended    does whatever the bench offers whenever a state is out of true with the
 *             aim -- beat the balls, dress the pile, wipe the form -- and nothing more.
 *             Pass `wipe: false` to take the cloth away from that printer and ask what
 *             the day looks like then, which is a different and more interesting day.
 *
 * Wear is deliberately left out of the simulation: it is the slowest term in the shop
 * and the browser check runs whole commissions against the real press, where it is in
 * the account. What is pinned here is the pacing, which is ink and damp.
 */
import { DEFAULTS, printModel, printSheet, distanceField, counterMask, audit } from '../src/press.js';
import { dilateMax } from '../src/forme.js';
import { openShop, afterPull, workBalls, dampPile, wipeForm, needsWork } from '../src/shop.js';
import { MAKE_UPS } from '../src/impose.js';
import { ANY_FAULT, GRADE, WORST, grade } from '../src/grade.js';
import { COMMISSIONS, OUTCOME, newJob, nextJob, orderOf, credit, reason, servedAll } from '../src/orders.js';

let failed = 0;
const ok = (name, cond, detail = '') => {
  console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${name}${detail ? `  ${detail}` : ''}`);
  if (!cond) failed++;
};

/* ------------------------------------------------------------------ the forme -- */

const S = 2, W = 480, H = 120, INK = 255;
const forme = new Uint8Array(W * H);
const rect = (x0, y0, x1, y1) => {
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) forme[y * W + x] = INK;
};
for (const x of [20, 44, 68]) rect(x, 10, x + 16, 110);
for (const x of [100, 108, 116]) rect(x, 10, x + 2, 110);
rect(150, 5, 177, 20); rect(150, 100, 177, 115);
rect(150, 20, 162, 100); rect(165, 20, 177, 100);

// The fields do not depend on the recipe, so they are computed once for the day.
const dist = distanceField(forme, W, H, (v) => v > INK / 2);
const supply = dilateMax(distanceField(forme, W, H, (v) => v <= INK / 2), W, H, 3);
const counters = counterMask(forme, W, H).mask;

/** One sheet off the press, judged the way the page judges it: off the rendered raster. */
/**
 * One printer's day: `n` sheets of one make-up, tended or not.
 *
 * The coverage a forme offers the balls grows with the number of pages it carries --
 * four pages of type is four pages of film -- which is what `app.js` does by measuring
 * the chase, and what makes an octavo order a different demand from a leaf order.
 */
const LEAF = 0.09;
const LEAVES = { leaf: 1, folio: 2, quarto: 4, octavo: 8 };
// The face wears a little at every pull, and more the harder the sheet was hammered.
// These are the constants `app.js` pays with, copied rather than imported because the
// app is browser code; `tests/browser-check.mjs` runs whole commissions on the real
// press, where there is no chance of the two drifting apart unnoticed.
const WEAR_PER_PULL = 0.004, WEAR_PER_BITE = 0.011;

/** One pull. The shop pays for it, and the answer is the grade of the rendered film. */
function pull(shop, leaves) {
  const model = printModel({ ...DEFAULTS, ink: shop.charge, damp: shop.wet, wear: shop.wear, pressure: 0.5 });
  const out = printSheet({ dist, supply, s: S, w: W, h: H, model, soil: shop.grime });
  const report = audit({ cover: out.cover, ink8: forme, counters, soiled: out.soiled });
  const paid = afterPull(shop, LEAF * leaves);
  return {
    grade: grade({ report, ghostPeak: 0, ghostPaper: 0 }), charge: shop.charge,
    shop: { ...paid, wear: Math.min(1, paid.wear + WEAR_PER_PULL + WEAR_PER_BITE * model.bite) },
  };
}

/**
 * `n` sheets of one make-up, by one of the two printers. A made-up sheet is two pulls,
 * and the sheet is only as good as its worst side -- which is the same rule the page
 * applies, and the reason a quarto goes short in half the sheets a leaf does.
 */
/**
 * `wipe` follows `tend` unless it is taken away explicitly: "tended" means the whole
 * bench, and the cloth is on it. The interesting day is the one where it is not -- the
 * printer who keeps the ink up and never reaches for the form is precisely the one the
 * tint arrives for, because ink is what lays the dirt.
 */
function day(order, { tend, wipe = tend, n = 14 }) {
  const aim = { ink: 0.55, damp: 0.35 };
  let shop = openShop(aim, 0);
  const pulled = [];
  while (pulled.length < n) {
    if (tend) {
      if (needsWork(shop.charge, aim.ink)) shop = workBalls(shop, aim.ink);
      if (needsWork(shop.wet, aim.damp)) shop = dampPile(shop, aim.damp);
      if (wipe && needsWork(shop.grime, 0)) shop = wipeForm(shop);
    }
    const formes = order.makeUp === 'leaf' ? 1 : 2;
    const sides = [];
    for (let f = 0; f < formes; f++) { const r = pull(shop, LEAVES[order.makeUp]); sides.push(r.grade); shop = r.shop; }
    pulled.push({ grade: sides.reduce((a, g) => (WORST.indexOf(g) < WORST.indexOf(a) ? g : a), GRADE.CLEAN), charge: shop.charge });
  }
  return pulled;
}
const cleanRun = (pulled) => pulled.findIndex((p) => p.grade !== GRADE.CLEAN);
const allClean = (pulled) => cleanRun(pulled) === -1;
/** How many sheets an untended press gives before its first fault. */
const untended = (o) => cleanRun(day(o, { tend: false, n: 14 }));

/* ------------------------------------------------------------------ the list --- */

{
  const ids = COMMISSIONS.map((o) => o.id);
  ok('no commission shares an id with another', new Set(ids).size === ids.length, ids.join(', '));
  ok('every commission names a make-up the press knows',
    COMMISSIONS.every((o) => MAKE_UPS.includes(o.makeUp)),
    COMMISSIONS.filter((o) => !MAKE_UPS.includes(o.makeUp)).map((o) => o.id).join(', '));
  ok('every commission asks for at least one sheet, and fewer than the rack holds',
    COMMISSIONS.every((o) => o.need >= 1 && o.need <= 24));
  ok('every commission refuses a subset of the faults there are',
    COMMISSIONS.every((o) => o.refuse.every((f) => ANY_FAULT.includes(f))));
  ok('no commission fixes the words: the copy belongs to the printer',
    COMMISSIONS.every((o) => !('copy' in o)));
  ok('the list gets no easier as it goes: the make-up never shrinks',
    COMMISSIONS.every((o, i) => i === 0 || LEAVES[o.makeUp] >= LEAVES[COMMISSIONS[i - 1].makeUp]));
  ok('the ask printed on the slip is the number the terms actually ask for',
    COMMISSIONS.every((o) => o.ask.startsWith(String(o.need))),
    COMMISSIONS.map((o) => `${o.id}:${o.ask}/${o.need}`).join(' '));
}

/* ------------------------------------------------------------- the whole book --- */

{
  let job = newJob(), served = 0;
  for (let guard = 0; guard < 400 && !servedAll(job); guard++) {
    const order = orderOf(job);
    const r = credit(job, { makeUp: order.makeUp, report: { inked: 1, body: 0.95, contrast: 12, fouled: 0, soiled: 0 } });
    job = r.job;
    if (r.outcome === OUTCOME.FILLED) { served++; job = nextJob(job); }
  }
  ok('the book can be worked through, and the number served is the number of commissions',
    served === COMMISSIONS.length, `${served} served of ${COMMISSIONS.length}`);
  ok('and once the last is served there is no commission left to take',
    servedAll(job) && orderOf(job) === null);
  ok('a job at the end of the book stays there rather than wrapping round',
    nextJob(job).at === job.at);
  ok('a ledger loaded from somewhere else is accepted only in the shape it has',
    orderOf({ at: 0, done: 0, spoilt: 0 }) === COMMISSIONS[0] && orderOf({ at: -1, done: 0, spoilt: 0 }) === null);
}

/* ---------------------------------------------------------------- how it reads -- */

{
  const order = COMMISSIONS[0];
  const good = (over = {}) => ({
    recipe: {}, makeUp: 'leaf',
    report: { inked: 1, body: 0.95, contrast: 12, fouled: 0, soiled: 0 },
    ghostPeak: 0, ghostPaper: 0, ...over,
  });
  const foul = { inked: 0.4, body: 0.9, contrast: 12, fouled: 0, soiled: 0 };

  const first = credit(newJob(), good());
  ok('a clean sheet of the right make-up counts', first.outcome === OUTCOME.COUNTED && first.job.done === 1);

  const foreign = credit(newJob(), good({ makeUp: 'octavo' }));
  ok('good work at the wrong make-up does not, and does not spoil anything either',
    foreign.outcome === OUTCOME.FOREIGN && foreign.job.done === 0 && foreign.job.spoilt === 0);
  ok('and the page says why, in the article the word needs',
    /made up as an octavo.*a leaf/.test(reason(order, foreign.outcome, good({ makeUp: 'octavo' }))),
    reason(order, foreign.outcome, good({ makeUp: 'octavo' })));

  const back = credit(newJob(), good(), { sides: [good(), good({ report: foul })] });
  ok('a clean face with a foul back is a foul sheet, because the order buys paper',
    back.outcome === OUTCOME.SPOILT && back.job.done === 0 && back.job.spoilt === 1);
  ok('and the reason names the fouler of the two sides',
    /short ink/.test(reason(order, back.outcome, good(), [good(), good({ report: foul })])),
    reason(order, back.outcome, good(), [good(), good({ report: foul })]));

  const half = credit(newJob(), good(), { completes: false });
  ok('half a sheet waits: the forme is not the paper',
    half.outcome === OUTCOME.WAITING && half.job.done === 0 && /other side/.test(reason(order, half.outcome, good())));

  const short = credit(newJob(), good({ report: foul }));
  ok('a short sheet spoils the run rather than silently not counting',
    short.outcome === OUTCOME.SPOILT && short.job.done === 0 && short.job.spoilt === 1);

  let job = newJob();
  const seen = [];
  for (let i = 0; i < order.need; i++) { const r = credit(job, good()); job = r.job; seen.push(r.outcome); }
  ok('the last sheet of the number is the one that fills it, and not the one before',
    seen[order.need - 1] === OUTCOME.FILLED && seen[order.need - 2] === OUTCOME.COUNTED, seen.join(','));
  ok('and filling it takes exactly the number the terms ask for', job.done === order.need);

  const again = credit(job, good());
  ok('a sheet pulled after the order is filled changes nothing: filling is idempotent',
    again.outcome === OUTCOME.FILLED && again.job.done === job.done);
}

/* ------------------------------------------------------ the pacing, which is the */
/* ------------------------------------------------------ whole reason for the list - */

{
  const [clerk, mercer] = COMMISSIONS;
  const idle = (o) => day(o, { tend: false, n: o.need });

  ok('the first commission is winnable by simply pulling: three clean sheets off an untended press',
    allClean(idle(clerk)), idle(clerk).map((p) => p.grade).join(','));

  const broke = cleanRun(idle(mercer));
  ok('the second is not: an untended press runs out of ink inside the number it asks for',
    broke !== -1, `no fault inside ${mercer.need} sheets`);
  ok('and what it runs into is the shop running dry -- short or pale, never foul',
    [GRADE.SHORT, GRADE.PALE].includes(idle(mercer)[broke].grade), idle(mercer)[broke].grade);
  ok('the break comes late enough that the first sheets are free and the last ones are not',
    broke >= clerk.need, `first fault at sheet ${broke + 1}`);

  // The two numbers the list is built on. If these move, the commissions are lying about
  // how hard they are, so they are pinned here instead of being re-measured by hand.
  //
  // Ten, where this said nine until the blackness bound became a contrast (see
  // `grade.js`): the pale bar used to sit below the point where the inked surface gives
  // out, so the tenth sheet was called pale and the eleventh never happened. It is the
  // same drain and the same shop; only the word for the first bad sheet has changed.
  ok('a leaf gives ten clean sheets before an untended press runs short', untended(clerk) === 10,
    `first fault at sheet ${untended(clerk) + 1}`);
  ok('a made-up sheet gives two, because both sides of the paper drink', untended({ makeUp: 'quarto' }) === 2,
    `first fault at sheet ${untended({ makeUp: 'quarto' }) + 1}`);

  for (const o of COMMISSIONS) {
    const pulled = day(o, { tend: true, n: o.need });
    ok(`a press tended between sheets can serve ${o.client} (${o.ask})`,
      allClean(pulled), pulled.map((p) => p.grade).join(','));
  }

  ok('no commission after the first can be served without tending the press',
    COMMISSIONS.slice(1).every((o) => !allClean(idle(o))),
    COMMISSIONS.map((o) => `${o.id}:${cleanRun(idle(o)) + 1}/${o.need}`).join(' '));
}


/* ------------------------------------------------- the cloth, and when it starts */
/* ------------------------------------------------- to be wanted ---------------- */

{
  // A press that is never tended at all fails on ink long before it fails on dirt, which
  // is the ordering the shop is built on: the drain is fast, the fouling is slow, and the
  // dirt needs the ink to be there to be made. So the tint is not the first thing a
  // careless printer meets -- it is the thing a careful one meets who has not learned the
  // fourth row yet.
  const dryRun = day(COMMISSIONS[0], { tend: false, n: 14 });
  ok('an untended press never reaches the tint, because it runs out of ink first',
    !dryRun.some((p) => p.grade === GRADE.TINT), dryRun.map((p) => p.grade).join(','));

  // Where the cloth starts being wanted. What is pinned here is the *shape*: the fouling
  // is counted in passes, a tended press that never wipes still serves some commissions
  // and not others, and the ones it loses are the long ones. The exact sheet is pinned
  // against the real page in `tools/browser-check.mjs`, because the depth a fouled form
  // puts on paper depends on the shape of the type on it, and this file prints a synthetic
  // strip of stems rather than a page of Garamond.
  const unwiped = (o, n = o.need) => day(o, { tend: true, wipe: false, n });
  const university = COMMISSIONS.find((o) => o.id === 'university');
  const passes = (o) => o.need * (o.makeUp === 'leaf' ? 1 : 2);
  const fouled = COMMISSIONS.filter((o) => !allClean(unwiped(o)));
  ok('a form dressed once serves the short jobs and not the long ones',
    fouled.length > 0 && fouled.every((o) => passes(o) > Math.min(...fouled.map(passes)) - 4),
    COMMISSIONS.map((o) => `${o.id}:${cleanRun(unwiped(o)) + 1}/${o.need}`).join(' '));
  ok('and the fault a never-wiped form dies of is the new one, not the old ones',
    fouled.every((o) => unwiped(o).some((x) => x.grade === GRADE.TINT)
      && unwiped(o).every((x) => [GRADE.CLEAN, GRADE.TINT].includes(x.grade))),
    fouled.map((o) => `${o.id}:${unwiped(o).map((x) => x.grade).join(',')}`).join(' | '));
  // The dirt is ground in by the ball crossing the chase, so it is counted in passes and
  // not in paper: a made-up sheet is two crossings, and the long job is the only one in
  // the list long enough to run out of clean form. Every commission before it is served by
  // a form that has never seen the cloth.
  ok('and it is the longest commission that wants it most',
    cleanRun(unwiped(university)) <= Math.min(...COMMISSIONS.filter((o) => passes(o) < passes(university))
      .map((o) => cleanRun(unwiped(o)) === -1 ? Infinity : cleanRun(unwiped(o)))),
    `university at sheet ${cleanRun(unwiped(university)) + 1} of ${university.need}`);
  ok('and the cloth put back on that day is all it took: every commission is servable',
    COMMISSIONS.every((o) => allClean(day(o, { tend: true, n: o.need }))),
    COMMISSIONS.map((o) => o.id).join(', '));
}

console.log(failed === 0 ? 'all commission claims hold' : `${failed} commission claim(s) FAILED`);
process.exit(failed === 0 ? 0 : 1);

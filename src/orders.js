/*
 * Commissions: the reason a shop exists.
 *
 * WHY THIS FILE IS HERE
 * A press with nothing to make is an instrument, and an instrument holds a stranger for
 * as long as it takes to move the sliders three times. The machine for holding somebody
 * longer is a job: something outside the press that asks for a number of good sheets and
 * cannot be satisfied by the first setting that comes to hand.
 *
 * WHAT THIS FILE IS NOT
 * It is not a difficulty curve and it is not a physics model. There is no invented law
 * here and no rate to argue about: the whole mechanism is bookkeeping over two things
 * that already exist and are already measured -- `grade()` in grade.js, which counts the
 * rendered sheet, and the shop in shop.js, which spends ink and damp and wear whether or
 * not anybody is watching. The commission does not make the press harder. It points at
 * the part of the press that was already hard.
 *
 * WHY THAT IS ENOUGH TO BE A GAME
 * `shop.js` drains the balls by a share of what they carry at every pull, so a run of
 * sheets left untended fails on its own terms some way in; and the only remedy is the
 * action on the bench, which closes four fifths of the gap and never all of it. So
 * "six clean sheets" is a real instruction rather than a decorative one: the first three
 * come for free and the last three have to be tended for. `tests/orders.test.mjs` pins
 * that, by running the shop forward and finding the sheet where a clean pull stops being
 * automatic. Nothing had to be tuned for it to be true.
 *
 * THE TERMS ARE ONCE EACH ABOUT THE HEAD AND THE HANDS
 * Every commission fixes the make-up (the head: a sheet is a sheet of paper, and the
 * book is what folding it makes) and the standard (the hands: what the ink has to do).
 * None of them fixes the words. The setting of the copy is the part of the craft that
 * belongs to the printer, and an order that dictated it would be a template.
 */

import { ANY_FAULT, GRADE, WORST, grade } from './grade.js';

/** What happened to a sheet, as far as the commission is concerned. Four, and no fifth. */
export const OUTCOME = {
  /** A forme of a made-up sheet: the paper is half finished and nothing is owed yet. */
  WAITING: 'waiting',
  /** Good work, but nothing this commission bought: the wrong make-up, or a full one. */
  FOREIGN: 'foreign',
  /** For this order, and below its terms. */
  SPOILT: 'spoilt',
  /** For this order, and up to them. */
  COUNTED: 'counted',
  /** The one that finished it. */
  FILLED: 'filled',
};

/**
 * The commissions, in the order a shop would be given them.
 *
 * The shape of the list is one idea repeated with each term moved, and the terms come
 * from measuring the press rather than from feeling. Measured with the ink suite's own
 * forme and the shop's own rates (`tests/orders.test.mjs`), starting from a shop brought
 * into true and pulling without touching the bench again:
 *
 *   a leaf          gives 9 clean sheets, then goes pale and then short
 *   a made-up sheet gives 2, because both sides of the paper drink
 *
 * So the first commission asks for three, which anybody can serve, and the second for
 * thirteen, which nobody can: the ink has to be fetched, and the press says so in the
 * sentence under the sheet. From there the make-up grows -- folio, quarto, octavo --
 * because that is where the rest of the craft lives, and because a made-up sheet asks
 * the balls for four and eight times what a proof does without anything new being said
 * about it. The last run is long on purpose: sixty pulls in the whole book is where the
 * wear on the metal, which nothing else in the shop makes visible, arrives.
 */
export const COMMISSIONS = [
  {
    id: 'clerk',
    client: 'A parish clerk',
    ask: '3 clean leaves',
    terms: 'Three clean sheets off the setting that is on the press now. He is not particular about the words, and he is in a hurry.',
    makeUp: 'leaf', need: 3, refuse: ANY_FAULT,
  },
  {
    id: 'mercer',
    client: 'A mercer of the staple',
    ask: '13 clean leaves',
    terms: 'Thirteen clean sheets of the same copy, for a brotherhood\u2019s book. He pays for the lot together, and he will count them.',
    makeUp: 'leaf', need: 13, refuse: ANY_FAULT,
  },
  {
    id: 'schoolmaster',
    client: 'A schoolmaster',
    ask: '4 clean folio sheets',
    terms: 'Four clean sheets made up as a folio, so that folding one gives two leaves of a book. A proof leaf folded once is not a folio: the chase has to carry the pages, two of them to a side.',
    makeUp: 'folio', need: 4, refuse: ANY_FAULT,
  },
  {
    id: 'divine',
    client: 'A bachelor of divinity',
    ask: '5 clean quarto sheets',
    terms: 'Five clean sheets made up as a quarto. Four pages to a side, two of them set half round, and both sides of the paper before a sheet counts as one.',
    makeUp: 'quarto', need: 5, refuse: ANY_FAULT,
  },
  {
    id: 'stationer',
    client: 'A stationer of books',
    ask: '5 clean octavo sheets',
    terms: 'Five clean sheets made up as an octavo. Eight pages to a side, three folds, and a fount that will not thank you for it.',
    makeUp: 'octavo', need: 5, refuse: ANY_FAULT,
  },
  {
    id: 'university',
    client: 'The university',
    ask: '8 clean octavo sheets',
    terms: 'Eight clean octavo sheets, and they are to match one another. This is the long one: the balls will want working before every pull and the pile before most, and by the end of it the metal itself will have something to say.',
    makeUp: 'octavo', need: 8, refuse: ANY_FAULT,
  },
];

/** The commission a job is on, or `null` once the book is full. */
export const orderOf = (job) => (job.at >= 0 && job.at < COMMISSIONS.length ? COMMISSIONS[job.at] : null);

/** An empty ledger, at the first commission and owing everything. */
export const newJob = () => ({ at: 0, done: 0, spoilt: 0 });

/** Is the paper made up the way the order says? */
const madeThisWay = (order, item) => (item.makeUp ?? 'leaf') === order.makeUp;

/**
 * Do the prints come up to the terms? Judged off the sheets, never off the dials.
 *
 * A made-up sheet is two pulls, and the commission buys paper rather than pulls: a
 * clean face with a foul back is a foul sheet. Both sides are therefore in the dock
 * together, worst grade first, which is also what makes the reason line true.
 */
export const accepts = (order, sides) => !order.refuse.includes(worstOf(sides));

/** The worst grade among the pulls that made this piece of paper. */
const worstOf = (sides) => sides.map(grade).reduce((a, g) => (WORST.indexOf(g) < WORST.indexOf(a) ? g : a), GRADE.CLEAN);

/**
 * What one pull does to the job, and what the page should say about it.
 *
 * `completes` is not a rule but an observation, and it belongs to the press rather than
 * here: a forme of a made-up sheet is half a sheet of paper, and the order buys sheets.
 * Everything else is decided from the item alone, so the same pull counted twice cannot
 * happen by accident and a sheet counted after a reload is judged by the same numbers.
 * Filling an order is idempotent: the page advances the ledger on the pull that fills it,
 * and a double count is the one arithmetic error this file could not be seen to make.
 */
export function credit(job, item, { completes = true, sides = [item] } = {}) {
  const order = orderOf(job);
  if (order === null) return { job, outcome: OUTCOME.FOREIGN };
  if (!completes) return { job, outcome: OUTCOME.WAITING };
  if (!madeThisWay(order, item)) return { job, outcome: OUTCOME.FOREIGN };
  if (job.done >= order.need) return { job, outcome: OUTCOME.FILLED };
  if (!accepts(order, sides)) return { job: { ...job, spoilt: job.spoilt + 1 }, outcome: OUTCOME.SPOILT };
  const done = job.done + 1;
  return { job: { ...job, done }, outcome: done >= order.need ? OUTCOME.FILLED : OUTCOME.COUNTED };
}

/** On to the next commission. Returns the same ledger once there is not one to take. */
export const nextJob = (job) => (job.at >= COMMISSIONS.length - 1 ? { ...job, at: COMMISSIONS.length } : { at: job.at + 1, done: 0, spoilt: 0 });

/** Every commission served, and the shop has earned the sentence that says so. */
export const servedAll = (job) => job.at >= COMMISSIONS.length;

/**
 * Why a sheet did not count, in the sheet's own words.
 *
 * `FOREIGN` has to be said out loud. The alternative is a counter that refuses to move
 * while the reader has just pulled a beautiful sheet, which is the one way a game like
 * this loses somebody without their knowing why.
 */
/** 'a quarto', 'an octavo': the article belongs to the word, not to the caller. */
const article = (w) => (w.match(/^[aeiou]/) ? `an ${w}` : `a ${w}`);

export function reason(order, outcome, item, sides = [item]) {
  if (outcome === OUTCOME.WAITING) return 'half a sheet: the other side of this paper is still wanted';
  if (outcome === OUTCOME.FOREIGN) {
    return (item.makeUp ?? 'leaf') !== order.makeUp
      ? `not this order: this paper is made up as ${article(item.makeUp ?? 'leaf')}, and the commission is ${article(order.makeUp)}`
      : 'not this order: that commission is already served';
  }
  if (outcome === OUTCOME.SPOILT) return `a ${worstOf(sides)} sheet, which the terms refuse`;
  return '';
}

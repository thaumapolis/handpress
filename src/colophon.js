/*
 * The shop's own account, in the form of a colophon.
 *
 * A press has always ended a piece of work by saying what the work was: whose shop, how
 * much paper, what condition the type and the ink were in, and when. This is that
 * sentence, and every number in it comes out of the rack, the shop and the stick. Nothing
 * is rounded up and nothing is inferred: a day of one sheet says so in the singular, and a
 * day with one fouled sheet says that too, because the fault is the day's as much as the
 * clean ones are.
 *
 * It is prose rather than a panel for one reason. There is nowhere here to keep a sheet:
 * no server, no file the page may write. The only way to carry a printed page out of this
 * shop is to print it, and the only way to print it is to set it as type like any other
 * copy. So the account is words the press can be pointed at, and `save the sheet` takes it
 * away at the press's own resolution.
 *
 * The grades are named in `WORST`, worst first, which is the order the docket counts in.
 * Insertion order would make the same day print different words depending on which sheet
 * came off first, and a printed page that cannot be reprinted is a bad kind of clever.
 */
import { WORST } from './grade.js';

const dp = (n) => n.toFixed(2);

/**
 * The account of one day at one setting.
 *
 * `grades` is the docket's own tally, keyed by the `GRADE` words; `formes` is the number of
 * pulls, which is only worth saying when it is more than the paper (two formes of a quarter
 * sheet are one sheet). `finished` is whether the whole order book has been served, which
 * is the one sentence the colophon is allowed to be certain about.
 */
export function colophon(day) {
  const paper = `${day.sheets} sheet${day.sheets === 1 ? '' : 's'} of paper`;
  const formes = day.formes > day.sheets ? `, ${day.formes} formes` : '';
  const named = WORST.filter((g) => (day.grades.get(g) ?? 0) > 0)
    .map((g) => `${day.grades.get(g)} ${g}`);
  const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
    .format(day.date);
  // Filtered rather than trimmed, because the sentence about the book is the one part that
  // is sometimes absent, and a leading space would be set as a word by the compositor.
  return [
    day.finished ? 'Here ends the book, served in full.' : '',
    `This day\u2019s work, set and pulled in this shop: ${paper}${formes}, of which ${named.join(', ')}.`,
    `The face is worn to ${dp(day.wear)} of itself; the balls carry ${dp(day.ink)} of the`,
    `${dp(day.aimInk)} lay on the slate; the pile stands at ${dp(day.damp)} of the ${dp(day.aimDamp)} dressed for it.`,
    `Set in ${day.size} point to a ${day.measure} pica measure, and printed on ${date}.`,
  ].filter((line) => line !== '').join(' ');
}

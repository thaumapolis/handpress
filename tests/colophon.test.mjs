/*
 * The colophon, in Node: whether the shop's account says what the day actually was.
 *
 * The claim being defended is a small but nasty one. Once the account is prose, it can
 * disagree with the rack in ways nobody would think to assert -- a plural that should be
 * singular, a fouled sheet that quietly stops being named, a number that came from
 * somewhere else. And it is the one text in this app that a visitor may carry out of the
 * shop as a printed page, which makes a wrong number in it a wrong number on paper.
 *
 * So the tests are the ways it could be wrong rather than a transcript of one sentence:
 * the paper counted, the formes named only when there were more of them than there was
 * paper, every fault named in the docket's own order, and no quantity anywhere in the
 * text that did not come out of the day it was given.
 */
import { GRADE, WORST } from '../src/grade.js';
import { colophon } from '../src/colophon.js';

let failed = 0;
const ok = (name, cond, detail = '') => {
  console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${name}${detail ? `  ${detail}` : ''}`);
  if (!cond) failed++;
};

const DAY = {
  sheets: 13, formes: 14,
  grades: new Map([[GRADE.CLEAN, 11], [GRADE.SHORT, 1], [GRADE.SETOFF, 1]]),
  wear: 0.061, ink: 0.418, aimInk: 0.55, damp: 0.312, aimDamp: 0.35,
  size: 18, measure: 24, finished: false,
  date: new Date(2026, 11, 2, 9, 0, 0),
};
const ONE = { ...DAY, sheets: 1, formes: 1, grades: new Map([[GRADE.CLEAN, 1]]), finished: false };

const text = colophon(DAY);
console.log(`\n  ${text}\n`);

ok('it is set as a page, not as a sentence with a hole at the front',
  !text.startsWith(' ') && !text.endsWith(' ') && !colophon({ ...DAY, finished: true }).startsWith(' '),
  JSON.stringify(text.slice(0, 12)));
ok('the day is told in paper, and one sheet of it is one sheet',
  text.includes('13 sheets of paper') && colophon(ONE).includes('1 sheet of paper'),
  colophon(ONE));
// A quarter sheet is two formes of one leaf: the formes are only worth a reader's while
// when there were more of them than there was paper, which is `paintDay`'s rule too.
ok('the formes are named when there were more of them than there was paper',
  text.includes('13 sheets of paper, 14 formes'), text.slice(0, 90));
ok('and left out when every pull was a sheet of its own',
  !colophon(ONE).includes('1 formes') && colophon(ONE).includes('1 sheet of paper, of which'),
  colophon(ONE));
// Insertion order would make the same day print different words depending on which sheet
// came off first. A printed page has to be re-printable.
ok('the grades come in the shop\u2019s order of regret, not the rack\u2019s order',
  WORST.filter((g) => (DAY.grades.get(g) ?? 0) > 0).every((g, i, gs) => {
    const at = gs.map((k) => text.indexOf(`${DAY.grades.get(k)} ${k}`));
    return at.every((a) => a >= 0) && at.every((a, j) => j === 0 || a > at[j - 1]);
  }),
  WORST.map((g) => `${DAY.grades.get(g)} ${g}`).filter((s) => text.includes(s)).join(' | '));
ok('and every fault the day has is on the page',
  [...DAY.grades].every(([g, n]) => text.includes(`${n} ${g}`)),
  [...DAY.grades].map(([g, n]) => `${n} ${g}`).join(', '));
ok('the shop is quoted to the sample it was measured to',
  text.includes('worn to 0.06') && text.includes('carry 0.42 of the 0.55')
  && text.includes('0.31 of the 0.35'), text.slice(90));
ok('the setting is said as the stick says it',
  text.includes('Set in 18 point to a 24 pica measure'), text.slice(-120));
ok('the day is dated in words a colophon would use',
  text.includes('printed on 2 December 2026'), text.slice(-60));
ok('the book is only said to be ended when the order book is served',
  !text.includes('Here ends the book')
  && colophon({ ...DAY, finished: true }).startsWith('Here ends the book, served in full.'),
  colophon({ ...DAY, finished: true }).slice(0, 60));

// The claim the whole module rests on: the account contains no quantity that did not come
// out of the day it was handed. Every run of digits has to be one of the given numbers as
// the page prints them, or a digit of the date it was printed on.
{
  const numbers = [DAY.sheets, DAY.formes, DAY.size, DAY.measure,
    ...DAY.grades.values(), DAY.wear, DAY.ink, DAY.aimInk, DAY.damp, DAY.aimDamp];
  // Both shapes count as given: the day is handed 0.061 and the page prints 0.06, which is
  // the same figure told to the sample the readouts quote it at.
  const allowed = new Set();
  for (const n of numbers) for (const form of [String(n), n.toFixed(2)]) {
    for (const part of form.split('.')) allowed.add(part);
  }
  const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
    .format(DAY.date);
  for (const part of date.match(/\d+/g) ?? []) allowed.add(part);
  const found = text.match(/\d+/g) ?? [];
  const invented = found.filter((run) => !allowed.has(run));
  ok('and nothing is invented: every figure in it is a figure the day had',
    invented.length === 0 && found.length >= 9,
    `invented ${invented.join(', ')} of ${found.length} figures, allowed ${[...allowed].join(' ')}`);
}

console.log(failed === 0 ? 'all colophon claims hold' : `${failed} colophon claim(s) FAILED`);
process.exit(failed === 0 ? 0 : 1);

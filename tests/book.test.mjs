/*
 * The copy, in Node: which page of the book comes from which pull.
 *
 * The fold itself is tested in impose.test.mjs, both ways round. What this file holds
 * down is the step from a printed sheet to a bound book, because that step is where a
 * second -- wrong -- fold would hide, and because the claims a reader meets depend on it:
 * the copy reads 1 to N across every gathering; no face is bound twice and none is lost;
 * a forme that was never pulled leaves paper where its pages will be; and pulling a
 * forme twice puts the second sheet in the book rather than the first.
 */
import { bookPlan, bindCopy, collate } from '../src/book.js';
import { impose, signature, MAKE_UPS } from '../src/impose.js';

let failed = 0;
const ok = (name, cond, detail = '') => {
  console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${name}${detail ? `  ${detail}` : ''}`);
  if (!cond) failed++;
};

/** A pull off the press, as `app.js` keeps it: enough to bind a copy from. */
const pullOf = (id, makeUp, sheet, formSide) => ({
  id, makeUp, sheet, formSide, recipe: { text: 'x', measure: 24, size: 12, lead: 2 },
});
const sameSetting = () => true;

/* ------------------------------------------------------------------ the work --- */
for (const makeUp of ['folio', 'quarto', 'octavo']) {
  const per = signature(makeUp).pages;
  const pageCount = per * 2 + 3;                    // two full sheets and a part one
  const plan = bookPlan({ makeUp, pageCount });

  ok(`${makeUp}: the copy is as long as the work and no longer`,
    plan.faces.length === pageCount, `${plan.faces.length} faces for ${pageCount} pages`);
  ok(`${makeUp}: the copy reads 1 to ${pageCount} in order`,
    plan.faces.every((f, i) => f.number === i + 1),
    plan.faces.slice(0, 12).map((f) => f.number).join(','));
  ok(`${makeUp}: the work is ${Math.ceil(pageCount / per)} sheets of paper`,
    plan.sheets === Math.ceil(pageCount / per), `${plan.sheets}`);

  // The place each face was printed, taken from the imposition of the sheet that carries
  // it -- a second route to the same fact, which is what makes this more than a restatement.
  const cells = new Map();
  for (let s = 0; s < plan.sheets; s++) {
    const q = impose({ makeUp, pages: new Array(pageCount), first: s * per + 1 });
    for (const o of q.order) cells.set(`${o.number}`, `${s}|${o.side}|${o.col},${o.row}|${o.turned}`);
  }
  ok(`${makeUp}: every face lies where that sheet's fold puts it, cell and side and turning`,
    plan.faces.every((f) => cells.get(`${f.number}`) === `${f.sheet}|${f.side}|${f.col},${f.row}|${f.turned}`));

  const keys = plan.faces.map((f) => `${f.sheet}|${f.side}|${f.col},${f.row}`);
  ok(`${makeUp}: no printed face is bound twice`, new Set(keys).size === keys.length);

  // A leaf is two faces of one cell of the folded sheet. The two faces are held in the
  // frame of the forme that prints each of them -- and the second forme is printed with
  // the sheet turned over sideways, so the same piece of paper lies in mirrored columns
  // of the two. That is unfolded here rather than hidden: `col` is put back into the
  // sheet's own frame before the two faces are compared, which is the claim worth having.
  const sig = signature(makeUp);
  const leafAt = (f) => `${f.sheet}|${f.side === 0 ? f.col : sig.cols - 1 - f.col},${f.row}`;
  const leaves = [];
  for (let i = 0; i + 1 < plan.faces.length; i += 2) {
    const [a, b] = [plan.faces[i], plan.faces[i + 1]];
    leaves.push(leafAt(a) === leafAt(b) && a.side !== b.side);
  }
  ok(`${makeUp}: a leaf never spans two gatherings, and its two faces are the two sides of one piece of paper`,
    leaves.every(Boolean), `${leaves.filter(Boolean).length} of ${leaves.length} leaves`);
}

/* --------------------------------------------------------------- the binding --- */
{
  const plan = bookPlan({ makeUp: 'quarto', pageCount: 12 });
  const outer = impose({ makeUp: 'quarto', pages: new Array(12), first: 1 }).sides[0].map((p) => p.number).sort((a, b) => a - b);

  const bare = bindCopy({ plan, run: [], matches: sameSetting });
  ok('nothing pulled: the copy is all paper, and still every page of the work',
    bare.length === 12 && bare.every((f) => f.item === null));

  const one = bindCopy({ plan, run: [pullOf('b', 'quarto', 0, 0)], matches: sameSetting });
  ok('one forme pulled: exactly the pages that forme carries have ink',
    one.filter((f) => f.item !== null).map((f) => f.number).join(',') === outer.join(','),
    `forme 1 carries ${outer.join(', ')}`);
  ok('and the pages of the next gathering are still paper',
    one.slice(8).every((f) => f.item === null));

  const onFirstForme = outer[0];
  const twice = bindCopy({ plan, run: [pullOf('new', 'quarto', 0, 0), pullOf('old', 'quarto', 0, 0)], matches: sameSetting });
  ok('a forme pulled twice goes into the copy as the second sheet',
    twice.find((f) => f.number === onFirstForme).item.id === 'new', `page ${onFirstForme}`);

  const other = bindCopy({
    plan, run: [pullOf('reset', 'quarto', 0, 0)],
    matches: (r) => r.measure === 30,
  });
  ok('a sheet from another setting is not part of this copy',
    other.every((f) => f.item === null));

  const proofs = bindCopy({ plan, run: [{ id: 'p', makeUp: 'quarto', sheet: 0, formSide: null, recipe: {} }], matches: sameSetting });
  ok('a proof leaf binds into no forme', proofs.every((f) => f.item === null));

  const both = bindCopy({
    plan, run: [pullOf('d', 'quarto', 1, 1), pullOf('c', 'quarto', 1, 0), pullOf('b', 'quarto', 0, 1), pullOf('a', 'quarto', 0, 0)],
    matches: sameSetting,
  });
  ok('all four formes pulled: every face of the work has ink behind it',
    both.every((f) => f.item !== null));

  const tally = collate(both);
  ok('the day is counted in sheets of paper: a full gathering and the four folios the copy ends on',
    tally.length === 2 && tally[0].faces === 8 && tally[1].faces === 4 && tally.every((s) => s.printed === s.faces),
    tally.map((s) => `${s.sheet + 1}:${s.printed}/${s.faces}`).join(' '));
  const half = collate(one);
  ok('a sheet with one forme printed is not half finished: four of its eight faces have ink',
    half[0].printed === 4 && half[0].faces === 8 && half[1].printed === 0,
    half.map((s) => `${s.sheet + 1}:${s.printed}/${s.faces}`).join(' '));
}
{
  // A work that ends in the middle of a gathering: the copy stops with the copy. The
  // chase still held the rest of the cells and printed paper in them, but nobody writes
  // those into the book and the two blanks are not the same claim.
  const plan = bookPlan({ makeUp: 'quarto', pageCount: 10 });
  ok('the last sheet of a work contributes the folios it has, and no invented blanks',
    plan.sheets === 2 && plan.faces.length === 10 && plan.faces[8].number === 9 && plan.faces[8].sheet === 1);
}

console.log(failed === 0 ? 'book: all claims pass' : `book: ${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);

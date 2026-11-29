/*
 * Making up a sheet, in Node: does the fold come out as a book?
 *
 * Two kinds of claim are made here, and they are kept apart on purpose.
 *
 * ANCHORED TO THE TRADE. The page sets of a folio, a quarto and an octavo forme are
 * documented practice, printed in every manual on printing and checkable against any
 * book folded that way. `impose` derives them by folding paper in code rather than
 * looking them up, so agreeing with them is a real test and not a tautology: it says the
 * fold was modelled the way a folder works.
 *
 * DERIVED AND CHECKED BY A SECOND ROUTE. The round trip (`readQuire`) prints nothing and
 * folds nothing that `impose` folded: it takes the two formes as a press would receive
 * them, lays the ink back on the sheet, folds it, and asks whether each page comes round
 * upright and in the right place. That is the claim no eye can check on the press itself,
 * because a page set the wrong way round is a perfectly good page.
 *
 * What is *not* claimed: that any page is set sideways. Only creases along the two axes
 * of the sheet are folded, so every turn here is upright or half round -- see the head of
 * src/impose.js.
 */
import { MAKE_UP, MAKE_UPS, signature, impose, readQuire } from '../src/impose.js';

let failed = 0;
const ok = (name, cond, detail = '') => {
  console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${name}${detail ? `  ${detail}` : ''}`);
  if (!cond) failed++;
};

const set = (list) => list.map((p) => p.number).sort((a, b) => a - b).join(',');
const copy = (n) => Array.from({ length: n }, (_, i) => ({ text: `page ${i + 1}` }));

/* --------------------------------------------------------------- the shapes -- */
{
  const want = { leaf: [1, 2], folio: [2, 4], quarto: [4, 8], octavo: [8, 16] };
  for (const makeUp of MAKE_UPS) {
    const sig = signature(makeUp);
    ok(`a ${makeUp} sheet carries ${want[makeUp][1]} pages on ${want[makeUp][0]} leaves`,
      sig.leaves === want[makeUp][0] && sig.pages === want[makeUp][1],
      `${sig.cols} x ${sig.rows} cells`);
  }
}

/* ------------------------------------------------ the formes, against the trade -- */
{
  const r = impose({ makeUp: 'folio', pages: copy(4) });
  const outer = set(r.sides[1]), inner = set(r.sides[0]);
  // A folio's outside is the first and last page of the sheet, and nothing else.
  ok('a folio\'s outer forme carries pages 1 and 4, as every manual says',
    outer === '1,4', `got ${outer}`);
  ok('and its inner forme carries 2 and 3', inner === '2,3', `got ${inner}`);
}
{
  const r = impose({ makeUp: 'quarto', pages: copy(8) });
  const outer = set(r.sides[1]), inner = set(r.sides[0]);
  ok('a quarter sheet\'s outer forme is 1, 4, 5, 8', outer === '1,4,5,8', `got ${outer}`);
  ok('and its inner forme is 2, 3, 6, 7', inner === '2,3,6,7', `got ${inner}`);
}
{
  const r = impose({ makeUp: 'octavo', pages: copy(16) });
  const outer = set(r.sides[1]);
  ok('an octavo\'s outer forme is 1, 4, 5, 8, 9, 12, 13, 16',
    outer === '1,4,5,8,9,12,13,16', `got ${outer}`);
}

/* ------------------------------------------------- the fold, folded back again -- */
{
  for (const makeUp of MAKE_UPS) {
    const r = impose({ makeUp, pages: copy(64) });
    const read = readQuire({ makeUp, sides: r.sides });
    const order = read.map((b) => b.number).join(',');
    const want = Array.from({ length: r.pages }, (_, i) => i + 1).join(',');
    ok(`a folded ${makeUp} reads 1 to ${r.pages}`, order === want, `got ${order}`);
    ok(`and every page of a folded ${makeUp} stands upright`,
      read.every((b) => b.upright), read.filter((b) => !b.upright).map((b) => b.number).join(','));
    ok(`and its faces alternate up, so each leaf is one leaf`,
      r.alternates === true);
  }
}

/* ------------------------------------------------------- what is on the cells -- */
{
  for (const makeUp of MAKE_UPS) {
    const r = impose({ makeUp, pages: copy(64) });
    const all = [...r.sides[0], ...r.sides[1]];
    const numbers = all.map((p) => p.number).sort((a, b) => a - b);
    ok(`every page of a ${makeUp} sheet is on exactly one forme`,
      numbers.length === r.pages && numbers.every((n, i) => n === i + 1),
      numbers.join(','));
    const perSide = r.sides.map((s) => new Set(s.map((p) => `${p.col},${p.row}`)).size);
    ok(`and both formes fill the ${r.grid.cols} x ${r.grid.rows} grid of a ${makeUp}`,
      perSide[0] === r.leaves && perSide[1] === r.leaves, `${perSide.join('/')} cells`);
    // The two pages of one leaf are consecutive, and they lie on the same cell of the
    // sheet -- one on each face of it. This is what "a leaf" means, so it had better hold.
    // The second forme is stated as the press sees it, with the sheet turned sideways,
    // so its columns come back into the sheet's own frame before they can be compared.
    const onSecond = (n) => r.sides[1].some((p) => p.number === n);
    const flat = (p) => (onSecond(p.number) ? { col: r.grid.cols - 1 - p.col, row: p.row } : p);
    let paired = true;
    for (let i = 0; i < r.leaves; i++) {
      const a = flat(all.find((p) => p.number === 2 * i + 1));
      const b = flat(all.find((p) => p.number === 2 * i + 2));
      if (a.col !== b.col || a.row !== b.row) paired = false;
    }
    ok(`and pages 2n-1, 2n share a leaf of a ${makeUp} sheet`, paired);
  }
}

/* ------------------------------------------------- which way the type is set -- */
{
  const r = impose({ makeUp: 'quarto', pages: copy(8) });
  const turns = r.sides.map((s) => s.map((p) => p.turn).sort((a, b) => a - b).join('/'));
  ok('a quarter sheet is set half upright, half half round',
    turns.every((t) => t === '0/0/180/180'), turns.join(' and '));
  const o = impose({ makeUp: 'octavo', pages: copy(16) });
  ok('and an octavo half and half as well',
    o.sides.every((s) => s.filter((p) => p.turn === 180).length === s.length / 2),
    o.sides.map((s) => s.filter((p) => p.turn === 180).length).join('/'));
  ok('and nothing on this press is set sideways, which is what the file says it does not do',
    [...o.sides[0], ...o.sides[1], ...r.sides[0], ...r.sides[1]].every((p) => p.turn === 0 || p.turn === 180));
}

/* ------------------------------------------------------------- a short copy -- */
{
  const r = impose({ makeUp: 'octavo', pages: copy(11) });
  const blanks = [...r.sides[0], ...r.sides[1]].filter((p) => p.blank);
  ok('a sheet of sixteen with eleven pages of copy prints five blanks, not five errors',
    blanks.length === 5 && blanks.every((p) => p.number > 11), `${blanks.map((p) => p.number).join(',')}`);
  ok('and the last leaf of the book is the one that is empty',
    blanks.every((p) => p.number >= 12) && blanks.length === 5);
  const read = readQuire({ makeUp: 'octavo', sides: r.sides });
  ok('and it still folds into a book', read.length === 16 && read.every((b) => b.upright));
}

/* -------------------------------------------------- the leaf the press defaults to -- */
{
  const r = impose({ makeUp: 'leaf', pages: copy(2) });
  ok('a single leaf prints page 1 on the first forme and page 2 on the second',
    set(r.sides[0]) === '1' && set(r.sides[1]) === '2');
  ok('and both stand upright, which is what a reader expects of a proof',
    r.sides[0][0].turn === 0 && r.sides[1][0].turn === 0);
}

/* ------------------------------------------------------------ it is determined -- */
{
  const a = JSON.stringify(impose({ makeUp: 'octavo', pages: copy(16) }));
  const b = JSON.stringify(impose({ makeUp: 'octavo', pages: copy(16) }));
  ok('and the same sheet made twice comes out identical', a === b);
  ok('the make-up names come from one place',
    Object.keys(MAKE_UP).join(',') === MAKE_UPS.join(','));
}

/* ------------------------------------------------------ more than one sheet -- */
{
  // A book is several sheets, and the second one is made up exactly as the first was --
  // the same fold, the same half-round pages -- with a different eight numbers. Getting
  // this wrong is invisible on the press: the second quire prints beautifully and binds
  // into the wrong place in the book.
  const pages = copy(24);
  const one = impose({ makeUp: 'quarto', pages, first: 1 });
  const two = impose({ makeUp: 'quarto', pages, first: 9 });
  ok('the second quarter sheet carries pages 9 to 16',
    set(two.sides[1]) === '9,12,13,16' && set(two.sides[0]) === '10,11,14,15',
    `${set(two.sides[1])} | ${set(two.sides[0])}`);
  ok('and it is the same arrangement, shifted by a sheet: same cells, same turns',
    two.sides.every((side, i) => side.every((p, j) => p.col === one.sides[i][j].col
      && p.row === one.sides[i][j].row && p.turn === one.sides[i][j].turn
      && p.number === one.sides[i][j].number + 8)));
  ok('its reading runs 9 to 16, not 1 to 8', two.reading.join(',') === '9,10,11,12,13,14,15,16',
    two.reading.join(','));
  const read = readQuire({ makeUp: 'quarto', sides: two.sides, first: 9 });
  ok('folded back, the second sheet reads 9 to 16 in order',
    read.every((f, i) => f.order === 9 + i), read.map((f) => f.order).join(','));
  ok('and every page of it stands upright in the reader\u2019s hand',
    read.every((f) => f.upright));
}
{
  // The last sheet of a work is the awkward one. An octavo fold wants sixteen pages; a
  // work that ends on page eleven has three to give this sheet, so thirteen cells of the
  // chase print paper and the quire binds with them. That is what the copy does to the
  // sheet, and the model is not allowed to tidy it away.
  const last = impose({ makeUp: 'octavo', pages: copy(11), first: 9 });
  const full = last.sides.flat().filter((p) => !p.blank).map((p) => p.number).sort((a, b) => a - b);
  const empty = last.sides.flat().filter((p) => p.blank);
  ok('the last sheet of a work that ends on page eleven prints the three it has',
    full.join(',') === '9,10,11', full.join(','));
  ok('and calls the other thirteen blank, with no page behind any of them',
    empty.length === 13 && empty.every((p) => p.page === null), `${empty.length} blank cells`);
}


console.log(failed === 0 ? '\nimpose: all passed' : `\nimpose: ${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);

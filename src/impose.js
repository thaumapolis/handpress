/*
 * Making up a sheet: which page goes where on the forme.
 *
 * WHY THIS FILE EXISTS
 * A press does not print pages. It prints a *sheet of paper*, and the book is what is
 * left after you fold that sheet. A compositor who set pages 1, 2, 3, 4 in a row and
 * folded the result would hand the reader 1, 4, 2, 3 -- and this is the one mistake in
 * the whole shop that cannot be caught by looking, because every page comes off
 * beautifully printed and only the order is ruined.
 *
 * So the arrangement on the stone is arithmetic, and it is worth doing properly for two
 * reasons: it is what turns "print a leaf" into "print a book", and -- unlike ink -- it
 * is *determined*. There is nothing here to tune until the picture looks right. Either
 * the fold reads 1, 2, 3, 4 or it does not, and a test can say which.
 *
 * HOW THE FOLD IS DERIVED, RATHER THAN LOOKED UP
 * Imposition tables are easy to copy and easy to get wrong, and a copied table would
 * only prove that I copied it. So nothing is tabulated: the sheet is folded in code.
 *
 * The trick is to describe every face of the paper from the point of view of somebody
 * reading it -- looking at the wet ink from the outside, which is the only view a
 * reader ever has. From there, folding is almost trivial, and it is worth doing the
 * sum once by hand with a piece of paper because the answer surprises people:
 *
 *   crease up the sheet (the far half comes over)  the type still reads the same way
 *   crease across the sheet                        the type turns half round
 *
 * Neither crease ever mirrors the type. The mirror that folding seems to involve lives
 * in *which side of the paper the ink is on*, and a reader looking at the ink never
 * meets it -- they turn the leaf over instead, which puts it back. (Worked through in
 * coordinates: a half-turn about a crease along the y axis maps (x,y,z) to (-x,y,-z),
 * so a glyph's right and up vectors and its ink normal all come round into the reader's
 * frame unchanged; a crease along x maps (x,y,z) to (x,-y,-z), which flips both right
 * and up -- a half turn.) That is also why this file has no matrix algebra in it: with
 * the reader as the frame of reference, a face needs three facts and no more.
 *
 * So a face is: which cell of the sheet it lies in, which side of the paper carries its
 * ink (which forme prints it), whether its ink faces up in the pile, and which way it
 * turns. Folding halves the sheet at each crease, lays the far half on the near half --
 * which reverses the order of what is in it, and turns every ink face the other way --
 * and adds nothing or a half turn according to the crease. Three creases later the
 * whole sheet is one pile; read that pile from the top and you are reading the book.
 *
 * WHAT IS NOT CLAIMED
 * Only creases along the two axes of the sheet are modelled, so every page stands
 * upright or upside down on the forme. Real octavos are often set sideways across the
 * sheet, which comes from paper grain, the size of the chase, and which way the folder
 * was told to turn the bundle -- none of which this press simulates. A press that
 * folds along its creases and sets everything square is a plain press, and says so.
 */

/**
 * How a sheet is made up: its creases, in the order the folder works them.
 *
 * `v` runs up the sheet and halves its width; `h` runs across and halves its height.
 * The names are the trade's and they name the leaf rather than the sheet: a folio leaf
 * is half a sheet, a quarto a quarter, an octavo an eighth -- which is why "octavo"
 * means both a way of folding and a size of book.
 */
export const MAKE_UP = {
  leaf: { creases: [], words: 'one leaf, proofed as it stands', short: 'a leaf' },
  folio: { creases: ['v'], words: 'a folio sheet: 2 leaves, 4 pages', short: 'a folio' },
  quarto: { creases: ['v', 'h'], words: 'a quarter sheet: 4 leaves, 8 pages', short: 'a quarto' },
  octavo: { creases: ['v', 'h', 'v'], words: 'an octavo sheet: 8 leaves, 16 pages', short: 'an octavo' },
};
export const MAKE_UPS = Object.keys(MAKE_UP);

/** The grid of leaves the creases cut, and how many pages the sheet carries. */
export function signature(makeUp) {
  const creases = MAKE_UP[makeUp].creases;
  const cols = 2 ** creases.filter((c) => c === 'v').length;
  const rows = 2 ** creases.filter((c) => c === 'h').length;
  return { makeUp, cols, rows, leaves: cols * rows, pages: cols * rows * 2 };
}

/**
 * Fold a sheet through every crease and return the pile, top face first.
 *
 * The single place the fold lives: `impose` folds a blank sheet and writes the pages
 * into it, `readQuire` folds a printed one and reads it back. Both go through here so
 * that the two cannot hold different physics -- a fold that agreed with itself in one
 * direction only is exactly the mistake this file is about.
 *
 * A face carries: where it lay on the flat sheet, which side of the paper the ink is on
 * (0 = the side the press prints first), whether that ink faces up in the pile, and how
 * far it has been turned on the way, in the eye of anybody reading the ink.
 */
function foldGrid(makeUp, faceAt) {
  const { cols, rows } = signature(makeUp);
  let cells = Array.from({ length: rows }, (_, y) => Array.from({ length: cols }, (_, x) => faceAt(x, y)));

  for (const crease of MAKE_UP[makeUp].creases) {
    const wide = crease === 'v';
    const halfW = wide ? cells[0].length / 2 : cells[0].length;
    const halfH = wide ? cells.length : cells.length / 2;
    const twist = crease === 'v' ? 0 : 180;
    const next = [];
    for (let y = 0; y < halfH; y++) {
      next[y] = [];
      for (let x = 0; x < halfW; x++) {
        const far = wide
          ? cells[y][cells[y].length - 1 - x]
          : cells[cells.length - 1 - y][x];
        // Laying a bundle down again reverses what was in it and turns its ink over;
        // a crease across the sheet also swings the type half round.
        const over = far
          .map((f) => ({ ...f, up: !f.up, turned: (f.turned + twist) % 360 }))
          .reverse();
        next[y][x] = [...over, ...cells[y][x]];
      }
    }
    cells = next;
  }
  return cells[0][0];
}

/**
 * The forme, as it goes on the press.
 *
 * Number the pile from the top and you have the book; look at where each numbered face
 * came from and you have the imposition table. The one thing to add is which way the
 * type is *set*, which is the fold run backwards: a face the fold turns through
 * `turn` must be printed through `turn` inverted, so that it arrives upright. Both
 * creases turn by a half or not at all, so inverting is the same half turn.
 *
 * The second forme is printed with the sheet turned over sideways, so the press sees
 * the sheet's back with its columns the other way round -- a page set at the left of
 * the first forme comes back at the right of the second.
 *
 * `pages` is the copy's pagination; faces past the end of it are printed empty. A quire
 * short of the end of a work was finished with blanks, and a printer's waste paper was
 * largely other people's blank pages.
 *
 * `first` is the folio of this sheet's first page, because a book is more than one
 * sheet: the second quarter sheet of a work carries pages 9 to 16, and it is made up
 * exactly as the first was -- the same fold, the same half-round pages, a different
 * eight numbers. Nothing here counts from nought, because nothing in a book does.
 */
export function impose({ makeUp, pages, first = 1 }) {
  const sig = signature(makeUp);
  const pile = foldGrid(makeUp, (col, row) => [
    { col, row, side: 0, up: true, turned: 0 },
    { col, row, side: 1, up: false, turned: 0 },
  ]);
  const sides = [[], []];

  const order = [];
  pile.forEach((f, i) => {
    const number = first + i;
    // The cell in the frame of the forme that prints it, which is what a reader of the
    // printed sheet -- or of the folded book -- has to look at.
    const at = { col: f.side === 0 ? f.col : sig.cols - 1 - f.col, row: f.row };
    const place = {
      number,
      page: number <= pages.length ? pages[number - 1] : null,
      blank: number > pages.length,
      ...at,
      turn: (360 - f.turned) % 360,
    };
    sides[f.side].push(place);
    // In reading order, where to find the page once the sheet is printed and folded:
    // which side of the paper carries it, which cell of that forme, and how far the fold
    // turns it -- which is the set turn undone, so a reader sees it stand up.
    order.push({ ...at, side: f.side, number, blank: place.blank, turned: f.turned });
  });
  const byCell = (a, b) => a.row - b.row || a.col - b.col || a.number - b.number;
  sides.forEach((s) => s.sort(byCell));

  return {
    makeUp,
    grid: { cols: sig.cols, rows: sig.rows },
    words: MAKE_UP[makeUp].words,
    short: MAKE_UP[makeUp].short,
    leaves: sig.leaves,
    pages: sig.pages,
    sides,
    order,
    reading: pile.map((_, i) => first + i),
    alternates: pile.every((f, i) => f.up === (i % 2 === 0)),
  };
}

/**
 * Fold a printed sheet back into a book and read it -- the test, by a second route.
 *
 * `impose` goes from a fold to a forme. This takes the two formes as a press would
 * receive them, lays their ink back onto the sheet, folds it, and asks of every page
 * whether it comes round upright and in order. A page set the wrong way round prints
 * perfectly and reads backwards, which is the error no amount of looking at the press
 * would catch; it cannot get through here either, because the turn is applied afresh to
 * the placement rather than carried over from the derivation.
 */
export function readQuire({ makeUp, sides, first = 1 }) {
  const sig = signature(makeUp);
  const at = new Map();
  sides.forEach((list, side) => {
    for (const p of list) {
      // `impose` states the second forme the way the press sees it, with the sheet
      // turned over sideways; the fold runs in the sheet's own frame, so that forme is
      // laid back with its columns the other way round. The round trip below is what
      // proves the two conventions say the same thing about the same sheet of paper.
      const col = side === 0 ? p.col : sig.cols - 1 - p.col;
      at.set(`${col},${p.row},${side}`, p);
    }
  });
  const pile = foldGrid(makeUp, (col, row) => [0, 1].map((side) => {
    const p = at.get(`${col},${row},${side}`);
    if (p === undefined) throw new Error(`cell ${col},${row} side ${side} of a ${makeUp} sheet is empty`);
    return { number: p.number, up: side === 0, turned: 0, set: p.turn };
  }));
  return pile.map((f, i) => ({
    number: f.number,
    // The folio the reader is on, in the book's numbering rather than the sheet's: a
    // quire that is the second in a work reads 9, 10, 11, and its first face is 9.
    order: first + i,
    upright: (f.set + f.turned) % 360 === 0,
  }));
}

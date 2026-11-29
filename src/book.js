/*
 * The copy: the book the pulled sheets make once they are gathered and stitched.
 *
 * WHY A FILE FOR WHAT LOOKS LIKE A LOOP
 * Folding one sheet is `impose.js`, and reading one sheet back is `readQuire`. A *book*
 * is several of those laid one on top of the next, which sounds like nothing more than a
 * concatenation -- and a concatenation written in the interface layer is where a second,
 * subtly different fold gets invented. So this file holds the whole of it, and holds it by
 * calling `impose` once per gathering rather than by re-deriving anything: there is still
 * exactly one fold in this press, and every face of the work goes through it.
 *
 * WHAT THE COPY IS MADE OF
 * Two things that the press knows separately: the *work* (how many pages the copy runs
 * to, and at what make-up), and the *pulls* (what has actually been printed). A page of
 * the copy is supplied by the newest pull of the forme that carries it, which gives the
 * two properties worth testing:
 *
 *   A forme that has never been pulled leaves its pages in the copy as paper, not as an
 *   error. That is the day's work measured against the work itself: one sheet of three
 *   printed is a third of a book, and the other two thirds are real blanks that a
 *   binder would fold just the same.
 *
 *   Pulling a forme twice puts the second sheet in the copy, because a pressman pulls
 *   again when a sheet comes out bad and the copy is bound from what was kept. Nothing
 *   averages the two and nothing looks at the first.
 *
 * The faces run in the book's own numbering and in reading order, so the interface has
 * one cursor and one label, and `number` is a fact about the book rather than about the
 * sheet currently under the platen.
 */

import { impose, signature } from './impose.js';

/**
 * Every face of the work, in the order a reader meets it, with where its ink was printed.
 *
 * `pageCount` is the length of the copy at this setting, which is what paginates: the
 * work is as long as the type makes it, not as long as the paste. Faces past the end of
 * it are not in the copy at all -- they were never written -- which is a different thing
 * from a blank leaf inside it, and the two must not be confused.
 */
export function bookPlan({ makeUp, pageCount }) {
  const sig = signature(makeUp);
  const sheets = Math.max(1, Math.ceil(pageCount / sig.pages));
  // `impose` reads only the length of this array: it is the pagination, and the faces
  // here are places on the paper rather than the pages of the setting.
  const pages = new Array(pageCount);
  const faces = [];
  for (let sheet = 0; sheet < sheets; sheet++) {
    const quire = impose({ makeUp, pages, first: sheet * sig.pages + 1 });
    for (const face of quire.order) {
      if (face.blank) continue;
      // The cell is stated flat, exactly as `impose` states a face of the pile, because
      // this is the object `cropLeaf` is handed: a shape it has to agree with, and a nested
      // one silently reads as `undefined` and crops nothing at all.
      faces.push({
        number: face.number,
        sheet,
        side: face.side,
        col: face.col,
        row: face.row,
        turned: face.turned,
      });
    }
  }
  return { makeUp, sheets, pagesPerSheet: sig.pages, faces };
}

/**
 * Which pull supplies each face.
 *
 * `run` is newest first, so the first item that matches a forme wins. `matches` decides
 * what counts as the same work: a copy is one setting of one text, and a sheet pulled
 * from other copy -- or at another measure, which repaginates the whole work -- belongs
 * to a different book and cannot be bound into this one.
 */
export function bindCopy({ plan, run, matches }) {
  const pulled = new Map();
  for (const item of run) {
    if (item.makeUp !== plan.makeUp) continue;
    if (typeof item.formSide !== 'number') continue;
    if (!matches(item.recipe)) continue;
    const key = `${item.sheet ?? 0}|${item.formSide}`;
    if (!pulled.has(key)) pulled.set(key, item);
  }
  return plan.faces.map((face) => ({ ...face, item: pulled.get(`${face.sheet}|${face.side}`) ?? null }));
}

/**
 * How much of the work has been pulled, gathering by gathering.
 *
 * The count is per sheet of paper rather than per page, because that is what a pressman
 * counts: two formes make a sheet, and a sheet with one side printed is not half a book,
 * it is a sheet that is not finished.
 */
export function collate(bound) {
  const sheets = [];
  for (const face of bound) {
    let s = sheets[face.sheet];
    if (s === undefined) { s = { sheet: face.sheet, faces: 0, printed: 0 }; sheets[face.sheet] = s; }
    s.faces += 1;
    if (face.item !== null) s.printed += 1;
  }
  return sheets;
}

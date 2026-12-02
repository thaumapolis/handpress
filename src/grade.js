/*
 * What a sheet is, in one word, decided off the measured print.
 *
 * WHY THIS IS A MODULE AND NOT A LINE IN THE PAGE
 * The word used to be made in `app.js`, which was fine while the only consumer was the
 * sentence under the bed. A commission has to make the same judgement about a sheet it
 * was not present for -- one pulled before a reload, one being looked at on the rack --
 * and it has to be checkable in Node, because "every order on this press can actually be
 * finished" is a claim about the thresholds and not about the DOM.
 *
 * WHAT THE THRESHOLDS ARE
 * They are craft categories, not measurements, and they are stated as the questions a
 * printer asks of the sheet rather than as numbers chosen to make a graph look nice:
 *
 *   SHORT  Has the ink taken the thin strokes? Three sheets in ten of the type's own
 *          surface failing to reach visible density is a sheet with holes in it.
 *   FOUL   Have the whites the type shuts in closed? One counter in five is a page
 *          where the letters have begun to run together.
 *   PALE   Is what landed actually black? The darkest quarter of the deposit has to
 *          hold 4.5:1 against the paper, which is what body text needs to be read
 *          without effort. Ink that arrives as a grey deposit prints a grey page.
 *   TINT   Have the open whites greyed up? The type's own counters closing is foul work;
 *          this is the other half of a dirty form -- the paper lying *outside* the letters,
 *          which only greys once the packing has been squeezed past the shoulders. The
 *          bound is the darkest quarter of the paper the form can reach -- the block of type
 *          and its gutters, not the margins, which lie on clean furniture -- counted the same
 *          way blackness is, because a mean over that paper would move with the type size
 *          rather than with the form. It is set where a sheet photographed beside a clean one
 *          at the same ink looked grubby enough to send back: a tenth of lamp black between
 *          the letters. A form has to run a dozen passes at a full ink to reach it, which is
 *          the second half of the longest commission on the book.
 *   SETOFF Has a wet sheet left its ghost on this one? The print itself is sound.
 *
 * The first three are counted off the rendered sheet by `audit()` in press.js, which is
 * what lets the press disagree with the sliders that made it; set-off is not a count of
 * this sheet at all, but a fact about the one that lay on top of it while it was wet.
 *
 * `observed` 2026-12-01: PALE is the narrowest of these, and two sweeps say how narrow.
 * Over 24,200 settings of the model -- ink in steps of 0.02, pressure and damp in steps
 * of 0.1, wear at four levels -- 21,060 sheets came out whole, and the palest of them
 * measured 4.29:1 at ink 0.20 under no pressure on a dry sheet. Swept again through the
 * page, on the shipped face, posed through the shop's own hook at 7, 12 and 20 point:
 * 1,140 settings, 713 whole, and the palest whole sheet **3.92:1** -- 7 point, balls at
 * 0.26, platen at 0.0, pile at 0.10. So a grey but whole page is a state this press can
 * be put into, and it lives in one corner of it: small type, thin film, light screw,
 * nearly dry paper, which is what the verdict under the bed names. Everywhere else the
 * press loses its hairlines before it loses its black, and the fault that arrives is
 * short ink -- which is what draining an untended shop actually walks a visitor into, and
 * what `tests/orders.test.mjs` counts. Both ends are pinned: `press.test.mjs` holds the
 * model's corner, and `docs/shot-weak.png` is a sheet that really was graded pale.
 */

import { READABLE } from './press.js';

export const GRADE = { SHORT: 'short ink', FOUL: 'foul', PALE: 'pale', TINT: 'tinted', SETOFF: 'set-off', CLEAN: 'clean' };

/**
 * Where a sheet fails each question. Kept beside the words so they cannot drift.
 *
 * Three of them are craft counts and are honestly fitted: three sheets in ten with holes
 * is a bad sheet because a printer says so, and no citation will do the work for that.
 * The third is not fitted, and that is the point of it. The bound on blackness is
 * WCAG 2.1's minimum contrast for body text -- 4.5:1, SC 1.4.3 -- which is the same
 * question the fault asks ("will this be read with effort") and is stated as a ratio of
 * mark to paper rather than as a level. A level was the old bar, and it sat where the
 * model happened to be at 12 point: set the same copy at 14 and the film could drain to
 * a third of its ink without ever crossing it, because the number of samples a stem
 * covers grows with the size while the deposit they carry does not. A ratio goes where
 * the ink goes.
 */
export const FAULT = { inked: 0.7, fouled: 0.2, contrast: 4.5, soiled: 0.1 };

/**
 * Whether the ghost on a sheet is a *fault*, which is not the same question as whether a
 * ghost is on the sheet at all.
 *
 * Two ways to fail it, because a ghost spoils a sheet in two ways. It can be legible as
 * type: `ghostPeak` past READABLE, the same bound the audit uses to say a pixel took the
 * film. Or it can grey the paper past the line a tint is sent back at: `ghostPaper` past
 * FAULT.soiled, counted over the open paper it touched rather than at its darkest sample,
 * because a mirrored page lies across the white rather than inside one letter.
 *
 * The second test is the whole reason this is a function and not the peak on its own.
 * `observed` 2026-12-02, measured off the model at the shop's own defaults: a second leaf
 * pulled inside the drying time peaks at 0.21 -- under READABLE -- while laying 0.20 of
 * black across a sixth of the sheet's open paper. The docket called that a clean pull, and
 * the line under the bed spent the same sentence describing the ghost on it.
 */
export function isSetOff(item) {
  return item.ghostPeak > READABLE || item.ghostPaper > FAULT.soiled;
}

/**
 * The shop's order of regret, worst first: a sheet that has lost its thin strokes is
 * worse than one whose whites are dirty, and both are worse than a sheet that is merely
 * grey. A tint follows: it lies over the whole page rather than inside one letter, but it
 * takes nothing a reader needs, and a tinted sheet can still be read as it stands. Set-off
 * is last because it marks a print that is otherwise sound.
 */
export const WORST = [GRADE.SHORT, GRADE.FOUL, GRADE.PALE, GRADE.TINT, GRADE.SETOFF, GRADE.CLEAN];

export function grade(item) {
  const r = item.report;
  if (r.inked < FAULT.inked) return GRADE.SHORT;
  if (r.fouled > FAULT.fouled) return GRADE.FOUL;
  if (r.contrast < FAULT.contrast) return GRADE.PALE;
  if (r.soiled > FAULT.soiled) return GRADE.TINT;
  if (isSetOff(item)) return GRADE.SETOFF;
  return GRADE.CLEAN;
}

/** The faults a client who wants a good sheet refuses. Every fault there is. */
export const ANY_FAULT = [GRADE.SHORT, GRADE.FOUL, GRADE.PALE, GRADE.TINT, GRADE.SETOFF];

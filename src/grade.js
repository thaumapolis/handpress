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
 *   PALE   Is what landed actually black? Ink that arrives as a grey deposit prints a
 *          page you read with effort.
 *   SETOFF Has a wet sheet left its ghost on this one? The print itself is sound.
 *
 * All three numbers are counted off the rendered sheet by `audit()` in press.js, which
 * is what lets the press disagree with the sliders that made it.
 */

export const GRADE = { SHORT: 'short ink', FOUL: 'foul', PALE: 'pale', SETOFF: 'set-off', CLEAN: 'clean' };

/** Where a sheet fails each question. Kept beside the words so they cannot drift. */
export const FAULT = { inked: 0.7, fouled: 0.2, mean: 0.55 };

/**
 * The shop's order of regret, worst first: a sheet that has lost its thin strokes is
 * worse than one whose whites are dirty, and both are worse than a sheet that is merely
 * grey; set-off is last because it marks a print that is otherwise sound.
 */
export const WORST = [GRADE.SHORT, GRADE.FOUL, GRADE.PALE, GRADE.SETOFF, GRADE.CLEAN];

export function grade(item) {
  const r = item.report;
  if (r.inked < FAULT.inked) return GRADE.SHORT;
  if (r.fouled > FAULT.fouled) return GRADE.FOUL;
  if (r.mean < FAULT.mean) return GRADE.PALE;
  if (item.ghosted) return GRADE.SETOFF;
  return GRADE.CLEAN;
}

/** The faults a client who wants a good sheet refuses. Every fault there is. */
export const ANY_FAULT = [GRADE.SHORT, GRADE.FOUL, GRADE.PALE, GRADE.SETOFF];

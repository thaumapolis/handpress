/*
 * The compositor's arithmetic, in Node, with widths invented rather than measured.
 *
 * These are the claims the page makes about setting type. They are asserted on the
 * data the renderer draws from, not on pictures: if a line is said to be justified,
 * the last word must actually end at the measure, and if two lines are said to be
 * justified by the same rule, the extra space per gap must actually be equal.
 */
import { composeLines, layoutLines, paginate, runWidth, spaceOf, wordPositions } from '../src/compose.js';
import { PX_PER_POINT, MM_PER_POINT, pointsToPx, picasToPx, leadingPx } from '../src/units.js';

let failed = 0;
const ok = (name, cond, detail = '') => {
  console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${name}${detail ? `  ${detail}` : ''}`);
  if (!cond) failed++;
};
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

// A fake face with arithmetic a human can check: 0.5 em per character, 0.25 em for a
// space. Nothing here depends on which font the machine happens to have.
const sizePx = 20;
const widthOf = (s) => s.length * sizePx * 0.5 + (s.match(/ /g)?.length ?? 0) * sizePx * 0.25;

const measure = 200;
const lines = composeLines(['aaa bb ccc dd e ff ggg h', 'ii jj'], { measurePx: measure, widthOf, sizePx });

ok('lines break at the measure', lines.every((l) => l.natural <= measure || l.words.length === 1),
  lines.map((l) => `${l.natural}:${l.words.length}`).join(' '));
ok('no word is lost', lines.reduce((n, l) => n + l.words.length, 0) === 10);
ok('the last line of a paragraph stays ragged',
  lines[lines.length - 1].justified === false && lines[lines.length - 1].stretch === 0);

const full = lines.filter((l) => l.justified);
ok('some lines justified', full.length > 0, `${full.length} of ${lines.length}`);
for (const [i, line] of full.entries()) {
  const pos = wordPositions(line, { widthOf });
  const end = pos[pos.length - 1].x + pos[pos.length - 1].width;
  ok(`justified line ${i} ends at the measure`, near(end, measure, 1e-9), `${end} vs ${measure}`);
}
{
  // Equal spacing is the whole claim about justification: one number per line, not a
  // per-word decision, because the material only offers the same filler each time.
  const line = full[0];
  const pos = wordPositions(line, { widthOf });
  const gaps = pos.slice(0, -1).map((p, i) => pos[i + 1].x - (p.x + p.width));
  ok('every space in a justified line opens by the same amount',
    gaps.every((g) => near(g, gaps[0], 1e-9)), gaps.map((g) => g.toFixed(3)).join(','));
}

{
  // A single word wider than the measure cannot be broken: it takes the line to
  // itself and the page says so, rather than the line being quietly squeezed.
  const wide = composeLines(['aaaaaaaaaaaaaaaaaaaa bb'], { measurePx: 100, widthOf, sizePx });
  ok('an overlong word is not split', wide[0].words.length === 1);
  ok('and is reported as over measure', wide[0].overMeasure === true);
  ok('the next word goes to the next line', wide[1]?.words[0] === 'bb');
}

{
  const indented = composeLines(['aaa bb ccc dd e ff ggg h'], { measurePx: 200, widthOf, sizePx, firstIndentPx: 30 });
  ok('the first line is opened with a quad', indented[0].indent === 30);
  const pos = wordPositions(indented[0], { widthOf });
  ok('the indent is where the type starts', pos[0].x === 30);
  const end = pos[pos.length - 1].x + pos[pos.length - 1].width;
  // The quad shortens the first line's run of words, but the line is still justified
  // to the same right-hand edge: it is the stick that moved, not the page.
  ok('and it is still justified to the measure', near(end, measure, 1e-9), `${end} vs ${measure}`);
  // Not "fewer words than the next line" -- the next line may have longer words in it,
  // and a greedy break owes nobody an ordering. What the quad does guarantee is that
  // the first line cannot carry more type *because* of the indent.
  const flush = composeLines(['aaa bb ccc dd e ff ggg h'], { measurePx: 200, widthOf, sizePx });
  ok('an indent never lets the first line carry more than a flush line would',
    indented[0].words.length <= flush[0].words.length, `${indented[0].words.length} vs ${flush[0].words.length}`);
  ok('later lines are not indented', indented[1].indent === 0);
}

{
  // "Loose" is a complaint a compositor would make out loud, so it has to fire on
  // the condition they would make it for: spaces opened past what the metal allows.
  const tight = composeLines(['aaa bb ccc dd ee ff gg hh ii jj kk'], { measurePx: 205, widthOf, sizePx, maxStretch: 0.35 });
  const reported = tight.filter((l) => l.loose);
  const widest = Math.max(...tight.filter((l) => l.justified).map((l) => l.stretch));
  ok('loose fires exactly when the spaces open past the limit',
    reported.length > 0 === widest > 0.35 * sizePx, `widest ${widest.toFixed(2)} pt of space`);
}

{
  const laid = layoutLines(composeLines(['a b c d e f g h i j k l m n o p'], { measurePx: 60, widthOf, sizePx }),
    { leadingPxValue: 25, firstBaselinePx: 10 });
  ok('baselines step by the leading', laid.every((l, i) => near(l.baseline, 10 + i * 25)));
  ok('a line keeps its index for pagination', laid[3].index === 3);
}

{
  // Make-up: which lines go on which page. Lines are counted here, not measured,
  // because the claim is about the division and not about the width of anything.
  const marks = (n) => Array.from({ length: n }, (_, i) => ({ i }));
  const shape = (n, cap) => paginate(marks(n), cap).map((p) => p.length).join();
  ok('a page exactly full stays one page', shape(28, 28) === '28', shape(28, 28));
  ok('a setting shorter than a page is one page', shape(4, 28) === '4', shape(4, 28));
  ok('no lines make no pages', paginate(marks(0), 28).length === 0);
  ok('a four-line tail is shared with the page before it', shape(32, 28) === '16,16', shape(32, 28));
  ok('a tail of half a page or more is left as it was set', shape(42, 28) === '28,14', shape(42, 28));
  ok('a tail under half a page is shared', shape(40, 28) === '20,20', shape(40, 28));
  ok('sharing reaches only the last two pages', shape(60, 28) === '28,16,16', shape(60, 28));
  // The shapes above are examples; these are the edges the rule has to hold at, for
  // every length and every leaf the press can be set to.
  const swept = [];
  for (let n = 1; n <= 400; n++) {
    for (const cap of [6, 14, 23, 28]) {
      const pages = paginate(marks(n), cap);
      const counts = pages.map((p) => p.length);
      if (counts.reduce((a, b) => a + b, 0) !== n) swept.push(`lost lines at ${n}/${cap}`);
      if (pages.flat().map((l) => l.i).join() !== marks(n).map((l) => l.i).join()) swept.push(`reordered at ${n}/${cap}`);
      if (counts.some((c) => c > cap)) swept.push(`overflow at ${n}/${cap}: ${counts}`);
      if (pages.length !== Math.ceil(n / cap)) swept.push(`page count at ${n}/${cap}: ${pages.length}`);
      if (n > cap && Math.min(...counts) * 2 < cap) swept.push(`stub left at ${n}/${cap}: ${counts}`);
    }
  }
  ok('every setting keeps its lines, its order and its page count, and leaves no stub',
    swept.length === 0, swept.slice(0, 4).join('; '));
  let refused = false;
  try { paginate(marks(3), 0); } catch (error) { refused = error instanceof RangeError; }
  ok('a page that holds no lines is refused', refused);
}

{
  // A word space is a body of metal the shop picks out of the case, not a glyph
  // metric the fount happens to carry. The face here is deliberately pinched -- 0.02
  // em for U+0020, narrower than any mat -- and the page must still be spaced at a
  // quarter em, because that is the only gap a compositor can actually buy.
  const tight = (t) => t.length * sizePx * 0.5 + (t.match(/ /g)?.length ?? 0) * sizePx * 0.02;
  const [one] = composeLines(['aaa bb'], { measurePx: 200, widthOf: tight, sizePx });
  const pos = wordPositions(one, { widthOf: tight });
  const gap = pos[1].x - (pos[0].x + pos[0].width);
  ok('the gap between words is the shop mat, not the face advance',
     near(gap, spaceOf(sizePx)) && near(gap, 0.25 * sizePx),
     `set ${gap} against mat ${spaceOf(sizePx)}, face offers ${tight(' ')}`);
  ok('a ragged line is spaced by the mat alone, with nothing stretched',
     one.justified === false && one.stretch === 0 && near(gap, one.space),
     `stretch ${one.stretch}`);
  ok('the width of a run is the metal a stick is filled to',
     near(runWidth(one.words, { widthOf: tight, sizePx }), 55),
     `${runWidth(one.words, { widthOf: tight, sizePx })} against 55`);
  ok('and that width is the same number the line reports as natural',
     near(runWidth(one.words, { widthOf: tight, sizePx }), one.natural),
     `${runWidth(one.words, { widthOf: tight, sizePx })} against ${one.natural}`);
}

ok('one point is 0.376065 mm by definition', MM_PER_POINT === 0.376065);
ok('a CSS inch is 96 px, so a point is 96*0.376065/25.4 px', near(PX_PER_POINT, (96 * 0.376065) / 25.4));
ok('12 point is 17.06 px, not the PostScript 16', near(pointsToPx(12), 17.056176377952756, 1e-12));
ok('a pica is twelve points, so 24 picas is 409.35 px', near(picasToPx(24), 409.3482330708661, 1e-9));
ok('12 on 14 leading is fourteen points of line', near(leadingPx(12, 2), pointsToPx(14)));
ok('setting on solid is one body per line', near(leadingPx(12, 0), pointsToPx(12)));

console.log(failed === 0 ? 'compose: all passed' : `compose: ${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);

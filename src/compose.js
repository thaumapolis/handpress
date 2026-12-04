/*
 * Setting type: breaking a passage into lines, and justifying them.
 *
 * A compositor works to a measure -- the width the composing stick is set to -- and
 * fills it word by word, spacing between words with thin metal. Two consequences of
 * that physical process are the whole of this file:
 *
 *   1. A line is broken by fitting whole words, greedily, up to the measure. Nothing
 *      smarter than greedy here, deliberately: Knuth-Plass breaks a paragraph by
 *      minimising a global cost over every possible set of breakpoints, which is a
 *      better algorithm than a compositor's eye and is a study for later, not a
 *      foundation. Say which one this is rather than letting the ragged right look
 *      mysterious.
 *   2. Justification stretches the spaces, not the letters. Metal glyphs do not
 *      widen; only the material between words does. So every space in a justified
 *      line gets exactly the same extra width, and a line that cannot be justified
 *      without spacing beyond what the metal allows is reported as loose rather than
 *      silently faked. That report is a fact about the passage and the measure, and
 *      it is the reason a short last line stays ragged: it has no spaces to stretch.
 *
 *   3. The space between two words is a body of metal, not a glyph. A compositor
 *      picks a space mat out of the case; he does not widen a letter. So the gap is a
 *      fixed fraction of the body -- a quarter em, the quarter quad -- and not the
 *      fount's own advance for U+0020, which in the embedded face is 0.20 em and closes
 *      word spaces at the size a screen shows a leaf at, over a print that reads open.
 *
 * Widths come from an injected `widthOf`, because this module must run in Node for
 * tests as well as in the browser. Nothing here touches a canvas.
 */

/** The space mat: a quarter of the body, the same between every two words. */
const SPACE_EM = 0.25;

/** The body of metal between two words set at this size. */
export function spaceOf(sizePx) {
  return sizePx * SPACE_EM;
}

/** How wide a run of words stands, metal and all -- the width a stick would fill. */
export function runWidth(words, { widthOf, sizePx }) {
  const space = spaceOf(sizePx);
  let w = 0;
  for (let i = 0; i < words.length; i++) w += widthOf(words[i]) + (i < words.length - 1 ? space : 0);
  return w;
}

/** What one composed line holds, in the order a compositor would pick it up. */
export function composeLines(paragraphs, { measurePx, widthOf, maxStretch = 0.35, sizePx, firstIndentPx = 0 }) {
  const lines = [];
  for (let p = 0; p < paragraphs.length; p++) {
    const words = paragraphs[p].split(/\s+/).filter((w) => w.length > 0);
    if (words.length === 0) {
      lines.push({ paragraph: p, words: [], natural: 0, stretch: 0, justified: false, overMeasure: false });
      continue;
    }
    let i = 0;
    while (i < words.length) {
      // The first line of a paragraph is opened with a quad, so it has less measure
      // to fill and is justified to what is left of it.
      const indent = i === 0 ? firstIndentPx : 0;
      const line = { paragraph: p, words: [], natural: 0, indent, space: spaceOf(sizePx) };
      const room = measurePx - indent;
      let natural = 0;
      while (i < words.length) {
        const w = widthOf(words[i]);
        // The space that would sit before this word if it joins the line.
        const gap = line.words.length > 0 ? line.space : 0;
        // A word is allowed onto a line that is already full only when it is the
        // first on it: otherwise the line would report itself as over-measure for
        // a word it did not need to contain.
        if (line.words.length > 0 && natural + gap + w > room) break;
        natural += gap + w;
        line.words.push(words[i]);
        i++;
      }
      line.natural = natural;
      const gaps = line.words.length - 1;
      const deficit = room - natural;
      const lastWordOnLine = i >= words.length;
      // Stretch per space. A single-word line has no space to stretch, and the last
      // line of a paragraph is left ragged, which is the rule every book follows.
      line.stretch = gaps > 0 && !lastWordOnLine && deficit > 0 ? deficit / gaps : 0;
      line.justified = line.stretch > 0;
      line.overMeasure = natural > room + 0.5;
      line.loose = line.justified && line.stretch > maxStretch * sizePx;
      line.deficit = deficit;
      lines.push(line);
    }
  }
  return lines;
}

/**
 * Divide the set lines into pages.
 *
 * The press charges the same for a page carrying four lines as for one carrying
 * twenty-eight, but a reader meeting the sheet does not: a stub page at the end of the
 * copy looks on the drying rack like a fault in the work rather than like the end of the
 * copy. So the pages are made up rather than merely counted off -- fill each page to what
 * the leaf holds, and if the last would carry less than half of that, share the last two
 * pages evenly. A long setting is left as it was set, because its tail is not a stub; a
 * two-page setting of thirty-two lines becomes sixteen and sixteen rather than
 * twenty-eight and four.
 *
 * Sharing the last two cannot overflow them: together they hold at most twice what one
 * page holds, so half of that is within it. Nor can it leave a second stub: the pair is
 * at least one page plus a line, so each half is at least half a page.
 */
export function paginate(lines, capacity) {
  if (!(capacity >= 1)) throw new RangeError(`a page must hold at least one line, got ${capacity}`);
  const pages = [];
  for (let i = 0; i < lines.length; i += capacity) pages.push(lines.slice(i, i + capacity));
  if (pages.length > 1 && pages[pages.length - 1].length * 2 < capacity) {
    const tail = pages[pages.length - 2].concat(pages[pages.length - 1]);
    const half = Math.ceil(tail.length / 2);
    pages.splice(pages.length - 2, 2, tail.slice(0, half), tail.slice(half));
  }
  return pages;
}

/**
 * Where the baselines go, given the line boxes. Kept separate from `composeLines` so
 * the break-up of a passage can be tested without any idea of leading, and so a later
 * change to leading cannot change where a line ends.
 */
export function layoutLines(lines, { leadingPxValue, firstBaselinePx }) {
  return lines.map((line, i) => ({ ...line, index: i, baseline: firstBaselinePx + i * leadingPxValue }));
}

/**
 * Word positions along one line, in px from the measure's left edge.
 *
 * This is the same arithmetic the page draws with and the same arithmetic the tests
 * assert, which is the point: "the printed line is justified" and "the spacing was
 * equal" cannot drift apart into a picture and a claim about the picture.
 */
export function wordPositions(line, { widthOf }) {
  if (line.space === undefined) {
    throw new Error('a line carries the width of its space mat; compose a line with composeLines');
  }
  const out = [];
  let x = line.indent ?? 0;
  for (let i = 0; i < line.words.length; i++) {
    const w = widthOf(line.words[i]);
    out.push({ word: line.words[i], x, width: w });
    x += w + (i < line.words.length - 1 ? line.space + line.stretch : 0);
  }
  return out;
}

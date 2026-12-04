/*
 * From a setting to a coverage field, and back to pixels.
 *
 * This is the only file that touches a canvas. It knows two things: how a page is
 * built out of a setting (margins, the block of type, how many lines the forme
 * holds), and how to put that page on a raster either as *type as set* -- crisp,
 * black, what the compositor sees when the stick comes off the galley board -- or as
 * the *coverage field* the ink model consumes.
 *
 * Everything is measured in "layout px", where 1 px is 1/96 of an inch, and the
 * conversion to the page's true size in millimetres is exact (see units.js). The
 * raster is then laid over that at whatever scale fits the screen, times the device
 * pixel ratio, so a line set at 24 picas is 24 picas wide when you hold a rule to
 * the screen at 100%.
 */

import { pointsToPx, picasToPx, leadingPx } from './units.js';
import { composeLines, layoutLines, paginate, spaceOf, wordPositions } from './compose.js';
import { printModel, printSheet, audit, faultWhere, ghostAudit, counterMask, distanceField, PAPER } from './press.js';

/** The same sheet the model paints, for the parts the interface paints itself. */
const hex = (c) => `#${[c.r, c.g, c.b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
export const PAPER_HEX = hex(PAPER);

/**
 * The fount the sheet is set in.
 *
 * The first family is embedded by the build (see `tools/make_fount.py`), so the widths
 * the compositor gets are the widths of *this* face on every machine, and the line
 * breaks, the catchwords and the ink of a setting are the same here, on a runner and in
 * a preview pane. What follows is a stack for the case the subset cannot serve: text
 * outside its Latin ranges, or a build that has not been given the face. Falling back
 * per glyph is what a shop with a short case would do, and the browser check names the
 * face it found so a silent fallback cannot pass as the real thing.
 */
export const FACE = '"Handpress Roman","DejaVu Serif","Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif';

/*
 * The resolution a sheet is printed at, in raster pixels per layout pixel.
 *
 * Deliberately nothing to do with the screen. A page is a physical object: at 2 px
 * per 1/96", a hairline in 12-point type is a couple of samples wide, which is about
 * what it is on paper, and the model can then do the same thing every time. Bind the
 * raster to devicePixelRatio instead and the same setting prints a different sheet on
 * a phone than on a monitor -- which is exactly the sort of dishonesty that a viewer
 * cannot see and a measurement catches (measured: 76% of the inked surface printing
 * on a 1x screen against 86% on a 2x one, with the sliders untouched). The raster is
 * downscaled to whatever fits the bed, which is what looking at a print from further
 * away means.
 */
export const PRINT_Q = 2;

/** The raster this leaf is printed at, and the scale from layout px to it. */
export function raster(geom) {
  const w = Math.round(geom.pageW * PRINT_Q), h = Math.round(geom.pageH * PRINT_Q);
  return { w, h, s: w / geom.pageW };
}

// A book's page, in picas: the side margins, the space above the first line, the
// space below the last. Roughly what a good 18th-century book carries.
const SIDE = 2.4, HEAD = 3.2, TAIL = 4.2, LEAF_RATIO = 1.42;

const canvases = new Map();
function scratch(name, w, h) {
  let c = canvases.get(name);
  if (!c) { c = document.createElement('canvas'); canvases.set(name, c); }
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  return { c, ctx };
}

let measureScratch = null;
/** Real advance widths of the device's serif at this size. */
function widthOfFactory(sizePx) {
  if (!measureScratch) measureScratch = document.createElement('canvas').getContext('2d');
  measureScratch.font = `${sizePx}px ${FACE}`;
  const ctx = measureScratch;
  return (s) => ctx.measureText(s).width;
}

/**
 * Set the copy: break it into lines, hang it on baselines, and divide it into pages.
 *
 * The forme is a fixed leaf, so the number of lines a page holds follows from the
 * leading -- more leading, fewer lines, more pages. That is why changing the leading
 * repaginates rather than merely re-spacing: it is what a compositor would get. The lines
 * are then made up by `paginate`, which is where a tail too short to be a page gets
 * shared out instead of printing a stub.
 */
export function layout({ text, sizePt, leadPt, measurePica }) {
  const sizePx = pointsToPx(sizePt);
  const leadPx = leadingPx(sizePt, leadPt);
  const measurePx = picasToPx(measurePica);
  const widthOf = widthOfFactory(sizePx);
  const paragraphs = text.split(/\n+/);
  const lines = composeLines(paragraphs, {
    measurePx, widthOf, sizePx, firstIndentPx: sizePx * 0.5,
  });

  const pageW = measurePx + 2 * picasToPx(SIDE);
  const pageH = pageW * LEAF_RATIO;
  const headPx = picasToPx(HEAD), tailPx = picasToPx(TAIL), sidePx = picasToPx(SIDE);
  const firstBaseline = headPx + sizePx * 0.74;
  const linesPerPage = Math.max(6, Math.floor((pageH - headPx - tailPx) / leadPx));

  const pages = paginate(lines, linesPerPage)
    .map((page) => layoutLines(page, { leadingPxValue: leadPx, firstBaselinePx: firstBaseline }));
  if (pages.length === 0) pages.push([]);
  // Two things a compositor set as part of the forme, and which therefore have to be
  // in the type geometry rather than drawn on top: the folio, so a reader knows where
  // they are, and the catchword -- the first word of the *next* page, set alone at the
  // foot of this one, so that a binder could tell whether the sheets were in order.
  // It is generated by the pagination, which makes it the most honest thing on the
  // page: change the measure and both change.
  pages.forEach((page, i) => {
    page.folio = i + 1;
    const next = pages[i + 1]?.find((l) => l.words.length > 0);
    page.catchword = next ? next.words[0] : null;
  });

  return {
    sizePx, leadPx, measurePx, pageW, pageH, sidePx, tailPx, firstBaseline, linesPerPage, pages, lines,
    widthOf, spacePx: spaceOf(sizePx),
    // Enough identity to key a cache on: same copy, body, leading and measure means
    // the same type geometry, whatever else has happened in the shop.
    signature: `${text.length}:${text.slice(0, 32)}|${sizePt}|${leadPt}|${measurePica}`,
    // mm, so the interface can say what the leaf actually is.
    pageMM: { w: (pageW / 96) * 25.4, h: (pageH / 96) * 25.4 },
  };
}

/** One line of type, word by word, at the positions the compositor left them. */
function drawLines(ctx, lines, geom, s) {
  ctx.font = `${geom.sizePx * s}px ${FACE}`;
  ctx.textBaseline = 'alphabetic';
  for (const line of lines) {
    if (line.words.length === 0) continue;
    for (const word of wordPositions(line, { widthOf: geom.widthOf })) {
      ctx.fillText(word.word, (geom.sidePx + word.x) * s, line.baseline * s);
    }
  }
}

/**
 * The folio and the catchword, in the margins, smaller than the text. Drawn into the
 * same field as the type, so they ink and fail and bite exactly as the type does.
 */
export function drawFurniture(ctx, page, geom, s) {
  if (!page || (page.folio === undefined && !page.catchword)) return;
  ctx.font = `${geom.sizePx * 0.78 * s}px ${FACE}`;
  ctx.textBaseline = 'alphabetic';
  const right = geom.pageW - geom.sidePx;
  // Everything here is in the page's own units and then scaled, exactly as the type is:
  // the font got its `s` from the start while the coordinates did not, which put the
  // folio in the head margin by luck and the catchword in the middle of the text block,
  // where it printed over the fourth line of every page that had one.
  if (page.folio !== undefined) {
    const mark = String(page.folio);
    ctx.textAlign = 'center';
    ctx.fillText(mark, (geom.pageW / 2) * s, (geom.firstBaseline - geom.sizePx * 0.9) * s);
  }
  if (page.catchword) {
    // A catchword is set at the foot, flush outside the measure, and never justified.
    const foot = geom.pageH - geom.tailPx * 0.45;
    ctx.textAlign = 'right';
    ctx.fillText(page.catchword, right * s, foot * s);
  }
  ctx.textAlign = 'left';
}

/** Draw one page of the setting into a raster, in black on white or white on black. */
function drawPage(ctx, geom, pageIndex, s, { ink, paper }) {
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.fillStyle = ink;
  const page = geom.pages[pageIndex] ?? [];
  drawLines(ctx, page, geom, s);
  drawFurniture(ctx, page, geom, s);
}

/** Widest value within `radius` samples, by two separable passes. */
export function dilateMax(src, w, h, radius) {
  const tmp = new Float32Array(w * h);
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i++) {
      let m = 0;
      for (let k = -radius; k <= radius; k++) {
        const v = src[y * w + Math.min(w - 1, Math.max(0, x + k))];
        if (v > m) m = v;
      }
      tmp[i] = m;
    }
  }
  const out = new Float32Array(w * h);
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i++) {
      let m = 0;
      for (let k = -radius; k <= radius; k++) {
        const v = tmp[Math.min(h - 1, Math.max(0, y + k)) * w + x];
        if (v > m) m = v;
      }
      out[i] = m;
    }
  }
  return out;
}

/**
 * The type's geometry for one page: which pixels carry ink, how far every other
 * pixel is from ink, and which whites the letters shut in.
 *
 * All three follow from the setting alone -- not from the ink, the pressure, or the
 * screen -- so they are worked out once per setting and kept. The distance transform
 * and the flood fill are the two expensive moves of a pull, and caching them is what
 * keeps an impression inside a frame budget.
 */
const fieldCache = new Map();
let fieldSig = null;
/*
 * A forme of eight leaves needs eight pages' fields at once, so the cache is kept per
 * *setting* rather than globally: changing the setting drops every page of the old one
 * (they are worthless and they are the expensive kind of memory), and within one setting
 * a sheet's worth of pages is kept. The distance transforms are the bulk of a pull, so
 * without this a forme would recompute eight of them on every impression.
 */
const FIELDS_KEPT = 12;

export function typeField(geom, pageIndex) {
  const key = `${geom.signature}|${pageIndex}|${PRINT_Q}`;
  if (fieldSig !== geom.signature) { fieldCache.clear(); fieldSig = geom.signature; }
  const hit = fieldCache.get(key);
  if (hit) return hit;
  const s = PRINT_Q;
  const w = Math.round(geom.pageW * s), h = Math.round(geom.pageH * s);
  const crisp = scratch('crisp', w, h);
  drawPage(crisp.ctx, geom, pageIndex, s, { ink: '#fff', paper: '#000' });
  const data = crisp.ctx.getImageData(0, 0, w, h).data;
  const ink8 = new Uint8Array(w * h);
  for (let i = 0; i < ink8.length; i++) ink8[i] = data[i * 4];
  // One transform read two ways: outward, how far the film must travel to reach a
  // pixel; inward, how thick the type is where a pixel sits. The inward reading is
  // then grown by three samples, because ink that has travelled is standing in paper
  // where the type's own width is nought -- what has to travel with the film is the
  // supply of the type it came from, or a counter could never silt.
  const thickness = distanceField(ink8, w, h, (v) => v <= 127);
  const made = {
    ink8,
    dist: distanceField(ink8, w, h, (v) => v > 127),
    supply: dilateMax(thickness, w, h, 3),
    w, h, s,
    ...counterMask(ink8, w, h),
  };
  fieldCache.set(key, made);
  while (fieldCache.size > FIELDS_KEPT) fieldCache.delete(fieldCache.keys().next().value);
  return made;
}

/**
 * Print a page: lay the type, let the film do what the settings say, then measure
 * what landed against what was asked for.
 */
export function pull({ geom, pageIndex, recipe, ghost = null, wantFilm = false }) {
  const model = printModel(recipe);
  const f = typeField(geom, pageIndex);
  // Dirt is a state of the shop and not of the setting, so it rides in on the recipe and
  // is read here: a bare recipe -- a proof, a test, a leaf with no shop behind it -- has
  // no opinion about the cloth, and prints as though the form had been wiped.
  const sheet = printSheet({ dist: f.dist, supply: f.supply, s: f.s, w: f.w, h: f.h, model, ghost,
    wantFilm, soil: recipe.soil ?? 0 });
  // Measured off this forme's film (`own`), which is the same thing the platen did,
  // rather than off the sheet as it now looks, which may include ink the last sheet
  // gave up. `cover` is what goes on the bed; `own` is what the report is answerable to.
  // The ghost is measured here rather than by whoever laid it, so that the arithmetic
  // behind "is this sheet marked" lives in one place next to the drawing of it.
  const setOff = ghostAudit({ ghost, cover: sheet.cover, own: sheet.own, ink8: f.ink8,
    density: model.density });
  return { model, ...f, ...sheet,
    ghostPeak: setOff.peak, ghostPaper: setOff.paper,
    report: {
      ...audit({ cover: sheet.own, ink8: f.ink8, counters: f.mask, soiled: sheet.soiled }),
      // Where the two faults are worst, in this leaf's own samples, measured against the
      // same film the numbers above are answerable to. A forme has no single answer --
      // `sheet.js` takes the worst page's box and lays it where that page stands on the
      // sheet -- and a leaf with nothing wrong on it answers null rather than a guess.
      where: faultWhere({ cover: sheet.own, ink8: f.ink8, counters: f.mask, w: f.w, h: f.h }),
    } };
}

/**
 * How much of a leaf the type covers, off the forme's own coverage field: the share of
 * its surface that can give ink to the balls, and so what a pull spends ink in.
 *
 * Measured rather than estimated because the whole point of spending ink by area is
 * that it should follow the setting: change the body from 12 to 24 point and this
 * number moves, and so does how long the balls last. A forme of eight leaves covers
 * eight leaves, and drinks accordingly.
 */
export function coverageOf(ink8) {
  let sum = 0;
  for (let i = 0; i < ink8.length; i++) sum += ink8[i];
  return sum / ink8.length / 255;
}

/**
 * An unprinted sheet: the paper, and nothing else.
 *
 * Nothing anywhere is within reach of ink, so the model prints paper and stops. Kept
 * here rather than in the interface because both a proof leaf and an empty cell of a
 * made-up sheet need it, and the two must be the same paper.
 */
export function paperRaster(w, h, model) {
  return printSheet({
    dist: new Float32Array(w * h).fill(1e9), s: PRINT_Q, w, h, model,
  });
}

/**
 * The setting as a compositor sees it: crisp black on paper, no ink involved. This is
 * what the galley shows, and it is deliberately a different picture from the sheet --
 * the type is not the print, and conflating them would hide every ink effect here.
 */
export function paintSetting(canvas, { geom, pageIndex, cssW, cssH, q }) {
  const s = cssW / geom.pageW;
  const w = Math.round(cssW * q), h = Math.round(cssH * q);
  canvas.width = w; canvas.height = h;
  canvas.style.width = `${cssW}px`; canvas.style.height = `${cssH}px`;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = PAPER_HEX;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#1a1512';
  const page = geom.pages[pageIndex] ?? [];
  const visible = page.filter((line) => line.baseline * s <= cssH - 2);
  drawLines(ctx, visible, geom, s);
  return { linesShown: visible.length, linesTotal: page.length };
}

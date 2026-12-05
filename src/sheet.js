/*
 * A forme: several pages of type locked up in one chase, printed together on one sheet.
 *
 * WHY THIS IS ITS OWN FILE
 * `forme.js` knows how to print a leaf and `impose.js` knows which page has to sit
 * where. Neither knows what it costs to lay eight of them on one sheet, and the app
 * should not have to know either. So this file holds the one thing in between: take a
 * plan, print every cell of it, and hand back a sheet.
 *
 * WHY EACH LEAF IS PRINTED ON ITS OWN
 * Two reasons, and the second is the honest one.
 *
 * Cost: the ink model works sample by sample, so a forme of eight sampled at the press's
 * own density is eight times the arithmetic of a proof. Printing leaf by leaf and laying
 * the leaves down costs the same samples and no more.
 *
 * Physics: the film travels a distance in millimetres, and the threshold that decides
 * whether paper takes it is a property of the film and the paper, not of the chase. Two
 * pages a picas apart do not influence each other's ink -- there is no mechanism in the
 * model that would let them, and blurring the whole forme at once would invent one.
 * Printing each leaf in its own frame and then turning it to place it is therefore not
 * an approximation of the bigger picture. It IS the bigger picture, at the price of one
 * thing this press does not claim: a page at the edge of a forme gets no ink from the
 * page next to it, which is right, and no support from the furniture round it, which is
 * an omission the single leaf has too.
 *
 * WHAT IS NOT MODELLED ACROSS A MADE-UP SHEET
 * Set-off -- a wet sheet giving ink to the next -- is worked out for a single leaf, from
 * the leaf that was on the bed before. A made-up sheet is a different problem: the sheet
 * is turned between formes, so its wet face meets the packing, and what comes off that
 * depends on the cloth on the tympan, which nothing here has a name for. So a forme
 * printed on a made-up sheet says nothing about set-off, rather than guessing.
 */
import { coverageOf, paperRaster, pull, raster } from './forme.js';
import { FAULT } from './grade.js';
import { FILM_REACH_MM, INK, PX_PER_MM, SOIL, clamp01, hash2, printModel } from './press.js';
import { signature } from './impose.js';

const canvases = new Map();
function scratch(name, w, h) {
  let c = canvases.get(name);
  if (!c) { c = document.createElement('canvas'); canvases.set(name, c); }
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  return c;
}

/** The sheet a make-up prints on, in layout px: the leaf, times the grid of leaves. */
export function sheetOf(geom, makeUp) {
  const { cols, rows } = signature(makeUp);
  return { cols, rows, w: geom.pageW * cols, h: geom.pageH * rows };
}

let paperCache = null;
/** The paper every empty cell of a forme starts from, made once per leaf raster. */
function paperLeaf(w, h) {
  const key = `${w}x${h}`;
  if (paperCache && paperCache.key === key) return paperCache.canvas;
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const paper = paperRaster(w, h, printModel({ ink: 0, pressure: 0, damp: 0 }));
  canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(paper.recto), w, h), 0, 0);
  paperCache = { key, canvas };
  return canvas;
}

/**
 * Print one forme and return the sheet it makes.
 *
 * `placements` is one side of an `impose` result: every cell of the grid, each with the
 * page that belongs there (or none, for a blank leaf), and which way the type is set.
 *
 * The sheet comes back as a canvas in the frame of *that* forme, which is what the press
 * sees while that side is uppermost -- so the bed can show it as it stands, and the
 * second forme needs no second mirror to be read.
 */
export function printForme({ geom, makeUp, placements, recipe }) {
  const grid = signature(makeUp);
  const r = raster(geom);
  // A forme is kept: the press holds both sides of the sheet on the bed at once, and the
  // folded book crops leaves out of whichever one carries them. So this canvas outlives
  // the call, and a pooled one would be overwritten by the next forme -- which is exactly
  // what it was, until both formes of a sheet turned out to be the same picture and a
  // fresh quire showed ink nobody had pulled. Everything else in here is a buffer that is
  // read before the next call, and pools safely.
  const sheet = document.createElement('canvas');
  sheet.width = r.w * grid.cols; sheet.height = r.h * grid.rows;
  const sctx = sheet.getContext('2d');
  const paper = paperLeaf(r.w, r.h);
  for (let row = 0; row < grid.rows; row++) {
    for (let col = 0; col < grid.cols; col++) sctx.drawImage(paper, col * r.w, row * r.h);
  }

  const printed = [];
  let covered = 0;
  for (const place of placements) {
    if (place.blank) continue;
    // The page's place in the copy is one less than its folio: a forme of eight asks
    // `forme.js` for the eighth leaf it set, not for the object it laid out.
    const one = pull({ geom, pageIndex: place.number - 1, recipe });
    const cell = scratch('leaf', r.w, r.h);
    cell.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(one.recto), r.w, r.h), 0, 0);
    // The type lies in the chase the way it was set: half round, where the fold will
    // bring it upright again.
    sctx.save();
    sctx.translate((place.col + 0.5) * r.w, (place.row + 0.5) * r.h);
    if (place.turn) sctx.rotate((place.turn * Math.PI) / 180);
    sctx.drawImage(cell, -r.w / 2, -r.h / 2);
    sctx.restore();
    // Where the page stands in the chase travels with its report, because a fault on a
    // half-round page is upside down on the sheet too, and a marker that forgot which way
    // the type was set would point at the wrong letters.
    printed.push({
      number: place.number, report: one.report, coverage: coverageOf(one.ink8),
      col: place.col, row: place.row, turn: place.turn ?? 0,
    });
    covered += 1;
  }

  return {
    canvas: sheet, w: sheet.width, h: sheet.height, grid, leaf: { w: r.w, h: r.h },
    printed,
    report: mergeReports(printed, r),
    // What the balls give up for this impression, counted in leaves' worth of film: the
    // surface of type summed over the chase rather than averaged across it. A folio lays
    // twice the metal on the ink that a proof leaf does, and ink is conserved over the
    // whole sheet, so the sum is the quantity the shop has to keep an eye on. A single
    // leaf -- a sheet that is one cell -- comes back as exactly its own coverage, which
    // is why this number and the one `pull` reports are the same measurement.
    coverage: printed.reduce((n, x) => n + x.coverage, 0),
    cellsFilled: covered,
    // Zero, not "unknown": a made-up sheet meets the tympan's packing between its formes,
    // not the next wet sheet, and nothing here has a name for that cloth (see the head of
    // this file). Saying so with the same two numbers a leaf carries is what keeps the
    // grade from having to guess which absence is which.
    ghostPeak: 0, ghostPaper: 0,
  };
}

/**
 * The forme as it stands with the paper lifted: iron, type, and the film the balls laid.
 *
 * WHY LOOK AT THE METAL AT ALL
 * Every ink number on this page is measured after the sheet has gone, which is the right
 * place for a verdict and the wrong place for the judgement a printer has to make first:
 * you ink the type, look at it, and only then lay the paper. The two views genuinely
 * disagree. The film on the metal is the ink ball's doing -- `uptake`, and how far a thin
 * film has broken up into separated drops (`film`) and mottled (`mottle`). Whether the
 * sheet takes that film is the platen's and the letters': threshold, pressure, damp, wear,
 * and the width of the feature (`seat`, `capacity`). So a forme can stand glossy black
 * over the whole face and print a page the readout calls pale, and anybody who has only
 * ever looked at prints never finds out which of the two they were short of.
 *
 * This is the same model and not a second one wearing a costume: `printSheet` is asked for
 * the film it already computes (`inkFilm`, the `available` term of the deposit arithmetic)
 * and the print itself is left alone. Nothing in here decides how much ink there is.
 *
 * WHY IT READS BACKWARDS
 * Because the metal does. `printForme` hands back the ink *on the paper*, right-reading;
 * the chase carries the mirror of that, so mirroring is the one honest transformation
 * available between the two pictures. It is also what makes a made-up sheet legible as a
 * folded sheet rather than as a grid of little pages: the formes of a quire face each
 * other across the paper, and here you can see the head of one page looking at the foot of
 * the next.
 *
 * WHERE THE LIGHT COMES FROM, AND WHY THE SHEET IS THE WHOLE PICTURE
 * A forme is a plate of dull iron with black shapes on it, and black shapes on iron do not
 * read from across a room: a page of type covers under a tenth of the metal with ink, so a
 * diffuse darkening of the faces all but vanishes at the size the bed shows a chase. An
 * actual printer reads an inked forme by its sheen, because ink is the only glossy thing on
 * a press -- the faces take the window and the plate between them does not, and a film thin
 * enough to print pale is a film broken into drops that does not take it either.
 *
 * So the sheen is the picture, and it is the model's own number that decides it: `wet` is
 * `uptake` times the model's `available`, and where that is low or broken the gloss goes
 * with it. That is a claim a check can make fall over -- raise the ink and the sheen off
 * the metal must rise with it -- rather than a highlight painted over the top.
 *
 * One lamp, from the bench's upper left, fixed to the room rather than to the leaf: the
 * light does not turn when the sheet is turned. So each cell is shaded with the lamp
 * carried back through its own half-turn and through the mirroring (`lampInCell` for the
 * direction a raised flank has to face, `screenOf` for where the cell lies under the
 * window), and the fall of the light over the whole chase is painted once, after the
 * mirroring, across all of it.
 */
/**
 * Which way the lamp is, seen from one cell of the chase.
 *
 * A cell reaches the screen by its own half-turn and then by the mirroring of the whole
 * chase, and the gradient of a surface reaches it the other way round: the direction in
 * which rising metal faces the light, in the cell's frame, is the screen's direction
 * carried back through both. Only 0 and 180 occur -- impose sets every page upright or
 * upside down -- and a general rotation costs nothing to write, so it is written.
 */
/** Where the window is, in the frame of the bench, and how far its light reaches. */
const LAMP = { u: 0.16, v: 0.03, reach: 1.2 };

/**
 * How much of the window a point of the chase is turned to.
 *
 * A flat plate reflects a lamp that has size, so the reflection is a fall-off across the
 * table rather than a constant. Measured in the bench's frame, never the cell's.
 */
function lampGlow(u, v) {
  const dx = (u - LAMP.u) * 1.55;
  const dy = v - LAMP.v;
  const t = 1 - Math.sqrt(dx * dx + dy * dy) / LAMP.reach;
  return t <= 0 ? 0 : t * t;
}

/**
 * Where a cell of the chase lies under the lamp, as a fraction of the plate.
 *
 * The chase is mirrored and half its pages stand upside down, so a cell's own coordinates
 * are not the room's. Both maps are affine, which is what lets this hand back two slopes
 * and two offsets instead of doing the arithmetic per sample.
 */
function screenOf({ col, row, w, h, gridW, gridH, turn }) {
  const flip = turn !== 0;
  return {
    turn,
    su: (flip ? 1 : -1) / gridW, bu: (gridW - 1 - col * w - (flip ? w - 1 : 0)) / gridW,
    sv: (flip ? 1 : -1) / gridH, bv: (row * h + (flip ? h - 1 : 0)) / gridH,
  };
}

function lampInCell(turn) {
  const a = (-turn * Math.PI) / 180;
  const mx = -1 * 1;
  const my = 1 * 1;
  return [mx * Math.cos(a) - my * Math.sin(a), mx * Math.sin(a) + my * Math.cos(a)];
}

export function inkedForme({ geom, makeUp, placements, recipe }) {
  const grid = signature(makeUp);
  const r = raster(geom);
  const w = r.w * grid.cols;
  const h = r.h * grid.rows;
  const laid = scratch('laid', w, h);
  const lctx = laid.getContext('2d');
  lctx.setTransform(1, 0, 0, 1, 0, 0);
  // The room first: every cell, printed or not, stands in the same dark. Filling rather
  // than clearing matters -- the bed paints this canvas over the CSS paper, so a
  // transparent cell would come back as a sheet of paper on a press that has none on it.
  lctx.fillStyle = `rgb(${FURNITURE.r},${FURNITURE.g},${FURNITURE.b})`;
  lctx.fillRect(0, 0, w, h);

  for (const place of placements) {
    // An empty cell is not a hole in the table: a form is locked up with furniture, so what
    // stands there is the same wood that fills the margins of a set page, and it is the one
    // part of the chase that carries no type at all.
    const one = place.blank ? null
      : { ...pull({ geom, pageIndex: place.number - 1, recipe, wantFilm: true }), soil: recipe.soil ?? 0 };
    const cell = chaseCell(r.w, r.h, one,
      screenOf({ col: place.col, row: place.row, w: r.w, h: r.h, gridW: w, gridH: h, turn: place.turn }));
    lctx.save();
    lctx.translate((place.col + 0.5) * r.w, (place.row + 0.5) * r.h);
    if (place.turn) lctx.rotate((place.turn * Math.PI) / 180);
    lctx.drawImage(cell, -r.w / 2, -r.h / 2);
    lctx.restore();
  }

  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const octx = out.getContext('2d');
  octx.setTransform(-1, 0, 0, 1, w, 0);
  octx.drawImage(laid, 0, 0);
  // The lamp falls across the bench, so the far corner of the chase is a third darker
  // than the corner nearest the window. Painted in the room's frame after the mirroring,
  // because the chase flips and the light does not.
  octx.setTransform(1, 0, 0, 1, 0, 0);
  const lamp = octx.createLinearGradient(0, 0, w, h);
  lamp.addColorStop(0, 'rgb(255,255,255)');
  // Cool at the far end. A warm multiply over a cool plate brings the cream back, and the
  // cream is the whole reading this palette is against; a window is not a candle.
  lamp.addColorStop(1, 'rgb(178,180,188)');
  octx.globalCompositeOperation = 'multiply';
  octx.fillStyle = lamp;
  octx.fillRect(0, 0, w, h);
  octx.globalCompositeOperation = 'source-over';
  // The chase: the iron frame the form stands in, bright along the two edges turned to the
  // lamp and in shadow along the two below it. This is staging rather than arithmetic -- the
  // bed paints the wood and the light the same way -- and it is what says the plate is an
  // object lying on a table rather than a picture pasted where the paper was.
  const bevel = Math.max(5, Math.round(0.011 * Math.min(w, h)));
  octx.fillStyle = 'rgb(180,174,164)';
  octx.fillRect(0, 0, w, bevel);
  octx.fillRect(0, 0, bevel, h);
  octx.fillStyle = 'rgb(46,40,34)';
  octx.fillRect(0, h - bevel, w, bevel);
  octx.fillRect(w - bevel, 0, bevel, h);
  return { canvas: out, w, h, leaf: { w: r.w, h: r.h }, grid };
}

/**
 * One cell of the chase: its metal, its wood, and the ink the ball left on both.
 *
 * Three surfaces, and the distance from a printing face is what tells them apart:
 *
 *   FACE      the surface that prints, type-high and polished by the balls. Bright metal,
 *             until there is ink on it -- and the ink covers it by its density, not by its
 *             thickness, so a fifth of a film is a grey smudge and not a pale wash.
 *   SHOULDER  the low metal round every face: the shoulders of the sorts, the spacebands,
 *             the leads between the lines. It is *below* type height, which is why it does
 *             not print, and the ball still rolls ink over it, which is why it wears dirty
 *             and why a form has to be wiped. Two reaches belong to it and they are not one:
 *             the ball's film stands `FILM_REACH_MM` off a face, while the metal itself,
 *             and the dirt on it, reach as far as the pressed sheet met them --
 *             `SOIL.BAND_MM`, the same band the print dirties the paper over. It is
 *             what makes a page of type read as a dark block from across a room instead of
 *             as a smudge too faint to see.
 *   FURNITURE the wood and metal that fill the rest of the chase, out of reach of the balls
 *             altogether and clean as the day it was cut.
 *
 * The measure for all three is the same: a forme is a plate with dark shapes on it, seen
 * from as far off as the bed shows a sheet. The first version of this function painted every
 * pixel the type does not cover as a recess, and the result was a near-black card -- 64% of
 * the lifted sheet measured under 32 of 255 in luma, with nothing above 63 at all -- because
 * a page of type covers under a tenth of the metal it stands in, and a darkening over a
 * tenth of the area is not a picture from across a room.
 *
 * `ink8` is the type's footprint, `inkFilm` the model's `available` term over it, `dist`
 * the distance from the face -- all three already measured for the sheet. Nothing here
 * decides how much ink there is.
 */
/**
 * How much of a face's film the low metal carries when the form has been wiped.
 *
 * A judgement about leather and metal, stated once where it can be argued with: the ball is
 * soft and the shoulders are a few thousandths below the face, so they meet it glancingly.
 * Below about a third the web reads clean and a page of type does not darken at all; above
 * two thirds the whole block goes black and the smear is the only thing left to see.
 *
 * `observed` 2026-12-01: at 0.34 the lifted sheet reads as dark faces in a grey page block,
 * with the reversal legible at the glass's own magnification. It is not the whole story of
 * what stands on the low metal -- see `dirtness` below, which is what a day of printing does
 * to a form that has not been wiped. Superseded as a picture of the plate by `met` in
 * `chaseCell`: this was read with the filth spread over `FILM_REACH_MM` rather than over
 * the band the sheet met, which is the difference between needing a glass and not.
 */
const GRIME = 0.34;

/**
 * The share of a face's film standing on the low metal, given how dirty the form is.
 *
 * Two endpoints and a straight line between them, because both endpoints are facts rather
 * than tunings: a wiped form carries the ball's glancing third (`GRIME`), and a form fouled
 * through a day carries as much dirt as ink, so the shoulders are as black as the faces.
 * Dirt does not *add* film beyond a full one -- the shoulders hold a film and then they are
 * fouled, which is what the saturating drift in `shop.js` already says -- so the line
 * cannot pass the face, and the face is where the print's own darkness comes from.
 *
 * `chaseCell` spends the two ends of this line separately, because they are two things
 * wearing one number: the glancing third is the ball's film and dies with it, and
 * `dirtness(soil) - GRIME` is the day's deposit, which `press.js` weights by the platen
 * alone. Read as a single term it inherited the ball's dependency *and* the ball's reach,
 * so a filthy form went pale on the afternoon its filth was the whole story.
 */
const dirtness = (soil) => GRIME + (1 - GRIME) * Math.max(0, Math.min(1, soil));

/*
 * The three surfaces, in the one place their colour can be argued with.
 *
 * `observed` 2026-12-05, before this: 202/200/196, 132/126/120, 172/148/119 -- three warm
 * neutrals, the packing the lightest of them. At the bed's own scale the chase read as a
 * **faded page of type, mirrored, on cream**: the reversal was the only thing saying it was
 * metal, and a reader who has not reached the caption thinks the app has broken. Candidates
 * were rendered side by side from one build (see knowledge/ideas/flagship.md), and the one
 * that fixed the reading was the **hue**, not the lightness: iron is the only cool object on
 * a warm bench, and every luminance was left where it was.
 *
 * Lightness is not free here, which is the other half of what the study measured. Pushing the
 * furniture dark -- the way a photograph of a real chase shows it -- took the plate's own
 * relief from 40 to 35 of 255 and put 83% of it under luma 110, where the ink already lives,
 * so the dirt stopped having anywhere to go: `the iron under your hands looks the change`
 * is a delta on that band. Darkening the metal buys an object and spends the symptom.
 *
 * The furniture is therefore neutral rather than tan, which says metal furniture -- brass and
 * steel reglet, which is what a good shop chases up with -- rather than the pine a photograph
 * shows. That is a staging choice and it is stated here rather than left to the next reader.
 */
const FACE = { r: 194, g: 200, b: 208 };
const SHOULDER = { r: 126, g: 132, b: 142 };
const FURNITURE = { r: 150, g: 146, b: 144 };

function chaseCell(w, h, one, at) {
  const canvas = scratch('chaseCell', w, h);
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(w, h);
  const px = img.data;
  const [lx, ly] = lampInCell(at.turn);

  if (one === null) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const oo = (y * w + x) * 4;
        const k = 0.94 + 0.07 * hash2(x >> 1, y >> 1) + 0.05 * hash2(x, y);
        px[oo] = FURNITURE.r * k; px[oo + 1] = FURNITURE.g * k; px[oo + 2] = FURNITURE.b * k; px[oo + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return canvas;
  }

  const { ink8, inkFilm, dist, s, model } = one;
  const reachPx = FILM_REACH_MM * PX_PER_MM * s;
  // How far the pressed sheet met the metal -- and this is not a new number. `press.js`
  // lays a fouled form's dirt on the paper within `SOIL.BAND_MM` of the type, three
  // millimetres and six times the ball's reach, because the sheet is driven into the
  // recesses and touches low metal a long way from any printing face. The form has been
  // drawing its filth over the ball's half millimetre, which makes the symptom spread six
  // times further than the cause it comes off: a reader could see the grey sheet and could
  // not see anything on the iron to account for it. `met` is the print's band, so the two
  // views of one cause agree, and it also says what the surface *is* -- metal the paper
  // pressed against, rather than packing -- which the ball's reach got wrong between the
  // words of every line. A word space is the shop's quarter-em mat, three points or
  // 1.13 mm on the copy's 12-point body, so its middle stands 0.57 mm off the next
  // face: outside the ball's half millimetre of film, inside the three the pressed
  // sheet meets. Keyed on the film, the metal between two words was packing wood.
  const meetPx = SOIL.BAND_MM * PX_PER_MM * s;
  // `dirtness` says how black the low metal stands, from the ball's glancing third on a
  // wiped form up to as black as the faces on a fouled one. Split here because the two
  // halves obey different laws: the glancing third is the ball's film and falls off with
  // it, and the rest is what the day left behind, which `press.js` weights by the platen
  // alone. One quantity, two reaches, two dependencies.
  const carrying = dirtness(one.soil) - GRIME;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const oo = i * 4;
      const here = ink8[i] / 255;
      const near = clamp01(1 - dist[i] * 0.1 / reachPx);
      const met = clamp01(1 - dist[i] * 0.1 / meetPx);
      // The ball's film read as optical density rather than as a thickness: lamp black is
      // nearly opaque well before it is a film you could measure.
      const stain = 1 - Math.exp(-3 * model.uptake * inkFilm[i]);
      // Two deposits again, and now each one borrows the other view's law rather than a
      // guess: what the ball laid is the film, glancing on the shoulders (`GRIME`) and
      // falling off over `FILM_REACH_MM`, and it is nothing where the ball has nothing to
      // give; what the form carries is `soil`, spread over the band the paper met, and
      // `press.js` multiplies *that* by the platen alone -- never by the ink -- which is
      // why a sheet can come out clean off a starving press and grey just the same. The
      // old single term multiplied the day's dirt by the ball's film, so the cause faded
      // out in exactly the state whose symptom it explains.
      const dirt = clamp01(here * stain + (1 - here) * (near * GRIME * stain + met * carrying));
      // The tooth is two scales wide and both are far below the downscale the bed applies,
      // so they arrive as a surface rather than as the crawl of a bitmap.
      const tooth = 0.94 + 0.07 * hash2(x >> 1, y >> 1) + 0.05 * hash2(x, y);
      // `near` is 1 on a face and 0 out beyond the reach of the balls, so the low metal
      // beside a face is SHOULDER and the ground beyond it is FURNITURE. This ran the other
      // way for as long as the surface has existed: a halo of packing-tan stencilled round
      // every letter, and shoulder grey filling the margins. That inversion is the whole of
      // the plate's mud -- the reversal could not be read without the glass, and the suite
      // could not see it because the only assertion on the plate is a range (mean 136 of 255
      // either way). With the blend the way the three surfaces are named, the type stands
      // 34 to 41 grey points out of the field around it against 18 to 22 before, which is
      // what `the reversed type stands out of the metal it is locked in` now holds.
      // Low metal where the sheet pressed it, packing beyond. `met`, not `near`: a word
      // space is three millimetres of spaceband, and keyed on the ball's half millimetre
      // the middle of every line was painted as wood.
      const wr = FURNITURE.r + (SHOULDER.r - FURNITURE.r) * met;
      const wg = FURNITURE.g + (SHOULDER.g - FURNITURE.g) * met;
      const wb = FURNITURE.b + (SHOULDER.b - FURNITURE.b) * met;
      const mr = wr + (FACE.r - wr) * here;
      const mg = wg + (FACE.g - wg) * here;
      const mb = wb + (FACE.b - wb) * here;
      // A raised flank turned to the lamp. `ink8` is the height of the metal as well as its
      // footprint, so the gradient of the footprint is the slope of the shoulder, and this
      // is the only thing that makes metal read as standing up rather than stencilled.
      const left = x > 0 ? ink8[i - 1] : 0;
      const right = x < w - 1 ? ink8[i + 1] : 0;
      const up = y > 0 ? ink8[i - w] : 0;
      const down = y < h - 1 ? ink8[i + w] : 0;
      const facing = Math.max(0, (lx * (right - left) + ly * (down - up)) / 510);
      // The window, on the metal, where there is ink to throw it. A matte plate returns a
      // fortieth of what a filmed face does, and a film thin enough to break up breaks the
      // sheen with it -- which is the print's own granularity, seen on the cause.
      const sheen = (0.025 + 0.975 * dirt * dirt) * lampGlow(at.su * x + at.bu, at.sv * y + at.bv);
      const glare = facing * (0.16 + 0.84 * dirt);
      // Gains of a sixth and a tenth: enough that the lamp lies across the plate and that a
      // broken film breaks with it, little enough that ink stays the darkest thing on the
      // table. The first pass gave the sheen three tenths, and under the window the letters
      // came out brighter than the iron between them -- a plate of silver, and a lie.
      const k = tooth;
      px[oo] = clamp01(((mr * (1 - dirt) + INK.r * dirt) * k) / 255 + sheen * 0.16 + glare * 0.11) * 255;
      px[oo + 1] = clamp01(((mg * (1 - dirt) + INK.g * dirt) * k) / 255 + sheen * 0.13 + glare * 0.09) * 255;
      px[oo + 2] = clamp01(((mb * (1 - dirt) + INK.b * dirt) * k) / 255 + sheen * 0.1 + glare * 0.07) * 255;
      px[oo + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/**
 * One verdict for a forme of several pages.
 *
 * Weighted by the surface that took ink, because a page that caught hardly any has
 * little to report and should not dilute the pages that did. `worst` carries the number
 * of the page furthest from clean, which is the one a printer would be told about.
 */
/**
 * Lay a page's fault box in the sheet's samples.
 *
 * A page turned half round in the chase carries its fault half round with it: the box is
 * the same size and sits the opposite way inside the same cell. Folding only ever adds
 * nothing or a half turn (see `impose.js`), so anything else is a bug rather than a case,
 * and saying so here beats drawing a marker at a place the type is not.
 */
function laidOnSheet(page, pick, leaf) {
  if (page === null || leaf === undefined || leaf === null) return null;
  const rect = pick(page.report);
  if (rect === null || rect === undefined) return null;
  if (page.turn !== 0 && page.turn !== 180) {
    throw new Error(`a page turned ${page.turn} degrees: impose only ever adds 0 or 180`);
  }
  const [x, y, w, h] = rect;
  const px = page.col * leaf.w + (page.turn === 180 ? leaf.w - x - w : x);
  const py = page.row * leaf.h + (page.turn === 180 ? leaf.h - y - h : y);
  return [px, py, w, h];
}

/**
 * One report for a forme out of one report per page.
 *
 * `leaf` is the leaf raster the pages were printed at, which is what makes a page's
 * coordinates become the sheet's. Without it the merged report could say a fault exists
 * but not where it is, and "somewhere on this sheet" is not a thing a printer can act on.
 */
export function mergeReports(printed, leaf) {
  if (printed.length === 0) {
    return { inked: 0, body: 0, contrast: 1, fouled: 0, soiled: 0, pages: 0, worst: null, worstReport: null,
      where: { short: null, fouled: null } };
  }
  const weight = (x) => Math.max(1e-6, x.report.inked);
  const total = printed.reduce((n, x) => n + weight(x), 0);
  const blend = (pick) => printed.reduce((n, x) => n + pick(x.report) * weight(x), 0) / total;
  // A page is worse the less of its ink landed, and worse still if it silted the whites:
  // fouling counts double because closing a counter destroys a letter rather than dimming it.
  const score = (r) => r.inked - 2 * r.fouled - (r.contrast < FAULT.contrast ? 0.5 : 0);
  const worst = printed.reduce((a, b) => (score(b.report) < score(a.report) ? b : a));
  // The worst page for one measured thing, in the direction that means worse.
  const worstBy = (rank) => printed.reduce((a, b) => (rank(b.report) < rank(a.report) ? b : a));
  return {
    inked: blend((r) => r.inked),
    // Neither blackness number is a weighted mean. A sheet is judged by its lightest
    // page, which is the one a reader holds up and complains about, so the forme is as
    // black as its whitest grievance.
    body: Math.min(...printed.map((x) => x.report.body)),
    contrast: Math.min(...printed.map((x) => x.report.contrast)),
    fouled: blend((r) => r.fouled),
    // The same weighted mean as the fouling: dirt is laid on the open paper of every page
    // by the same form, so a page with little ink on it is not a page with clean paper
    // beside it, and weighting by inked surface keeps one rule for both kinds of white.
    soiled: blend((r) => r.soiled),
    pages: printed.length,
    worst: worst.number,
    worstReport: worst.report,
    // One box per kind of fault, each taken from the page that is worst *for that kind*:
    // a forme can be short of ink on one leaf and silted on another, and the sheet's
    // complaint is the loudest one, page by page. `folded` keeps the fold honest -- the
    // pages of a quarto are not all the way up.
    where: {
      short: laidOnSheet(worstBy((r) => r.inked), (r) => r.where?.short ?? null, leaf),
      fouled: laidOnSheet(worstBy((r) => -r.fouled), (r) => r.where?.fouled ?? null, leaf),
    },
  };
}

/**
 * Cut one leaf out of a printed forme, the way it reads in the folded book.
 *
 * The crop is taken from the printed raster and turned back upright -- never enlarged
 * here, which is the same rule the bed follows: a print seen closer than the press laid
 * it shows the sampling, and the sampling is not the printing.
 */
export function cropLeaf(forme, at) {
  const { w, h } = forme.leaf;
  const out = scratch(`leaf-${at.col},${at.row}`, w, h);
  const ctx = out.getContext('2d');
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.translate(w / 2, h / 2);
  // The forme holds the type as it was set; the fold turns it by `at.turned`, so the
  // reader sees it upright after the same turn. For half turns the two are the same
  // angle, and writing it this way keeps the claim true if a sideways make-up arrives.
  ctx.rotate((at.turned * Math.PI) / 180);
  ctx.drawImage(forme.canvas, at.col * w, at.row * h, w, h, -w / 2, -h / 2, w, h);
  ctx.restore();
  return out;
}

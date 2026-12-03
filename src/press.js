/*
 * What ink does when a platen comes down.
 *
 * THE HONESTY QUESTION, ANSWERED FIRST
 * ------------------------------------
 * There is no published quantitative model of ink-film transfer on a hand press that
 * I can look up and implement. There *is* a body of craft behaviour that every
 * printer describes the same way, and that is what this file encodes. The claim is
 * therefore narrow and testable: not "this is ink physics", but "these documented
 * effects fall out of two mechanisms rather than being painted in separately". Each
 * effect below names the observation it is answering.
 *
 * THREE MECHANISMS, AND ONLY THREE -- TWO READINGS OF ONE FIELD, AND A THRESHOLD
 * ------------------------------------------------------------------------------
 * 1. TRAVEL. A glyph is a region. Under the platen the film travels outward from it
 *    before it sets, so the printed region is the glyph grown by that distance: an
 *    offset, computed from a distance transform rather than by blurring. The
 *    distinction matters, and was got wrong once in this file -- a blur lowers the
 *    *peak* of a thin feature, so a heavy hand made the page pale and made hairlines
 *    vanish, which is backwards (measured: 49% of the inked surface printing at a
 *    full charge against 92% at a middling one). An offset keeps the middle of a stem
 *    black, thickens a hairline instead of erasing it, and closes a counter the
 *    moment travel passes half its width.
 *
 *    Travel is an absolute distance, not a fraction of the type size, because that is
 *    what ink and paper are: the same millimetres at 8 point as at 26. It follows --
 *    period-true rather than tuned -- that a small fount punishes a heavy hand far
 *    more than a big one does, which is a thing to learn rather than a dial to ignore.
 *
 * 2. CAPACITY, the same field read inwards. The distance from a pixel to the nearest
 *    paper is half the width of the feature it sits in, and width is what determines
 *    whether a feature can touch the sheet at all: a broad one meets the paper's
 *    asperities somewhere along its width, a narrow one may bridge between them and
 *    seat nothing. Contact is therefore a *threshold* cost, not a dimmer -- narrow
 *    things need more film to print, and once they print they print black. So a
 *    hairline survives a good ink and drops out of a short one, which is the
 *    documented behaviour, and it is why an earlier form of this line was wrong:
 *    making capacity multiply the level asked hairlines to be both nearly black at
 *    the shop default and much paler on short ink, and one number cannot do that
 *    (measured below: the real face leaves hardly any room to be wrong in).
 *
 *    The width used at a pixel is the widest type *near* it rather than the widest
 *    type *at* it, because ink that has travelled is standing in paper, where the
 *    width is by definition nought: a counter would never silt if the film had to
 *    carry its own supply, which is exactly how this file first got it wrong.
 *
 * 3. THRESHOLD. Paper takes ink only where there is enough of it. Where the film
 *    exceeds what the sheet will take, ink lands; below it, nothing does. Ink film,
 *    pressure and damp paper all lower that threshold, and a worn face raises it.
 *
 * Printing is `threshold(offset(region, travel) * film - seat(short of capacity))`, and
 * the rest is consequence:
 *
 *   - short ink          a thin film is not a continuous one: below some thickness it
 *                        arrives as separated ink, so the print breaks up, and breaks
 *                        first in its thinnest features (granularity: noise whose
 *                        amplitude vanishes as the film thickens -- see `film`)
 *   - over-inked         travel and a low threshold together: letters go fat, and the
 *                        counters -- the enclosed whites in e, o, a -- silt and close
 *   - light impression   the film is not pressed into the sheet: pale, dry, with the
 *                        paper's own texture standing through the image
 *   - heavy impression   the type bites: ridges on the back of the sheet
 *   - damp paper         swollen fibres take ink more readily, so the threshold drops
 *                        and the film travels further and the edge fuzes; dry paper
 *                        prints lighter, sharper and more mottled
 *   - thin paper         the image shows through to the back, mirrored and diffuse
 *   - still wet          set-off: ink leaves a printed sheet for the next one laid on
 *                        it, as a mirrored ghost of that earlier image
 *
 * All of it is array arithmetic with no hidden state, so `tests/press.test.mjs` can
 * feed in synthetic regions and assert the effects rather than trusting a screenshot.
 * Noise is a hash of coordinates, never Math.random, because a print is supposed to
 * look the same twice.
 */

import { PX_PER_CSS_INCH, MM_PER_CSS_INCH } from './units.js';

export const DEFAULTS = { ink: 0.55, pressure: 0.5, damp: 0.35, wear: 0 };

/**
 * How much ink a pixel needs before it is a mark rather than the memory of one.
 *
 * One number, two jobs that must agree: the audit asks how much of the type took ink,
 * and the sheet asks whether a set-off ghost from the sheet below actually reads. Both
 * are the same question -- would a printer, looking at this pixel, say there is ink
 * here -- so it is defined once. It is a judgement about the eye, not a measurement:
 * below it are the faintest traces, which a press leaves on almost everything.
 */
/**
 * The least set-off a reader can see on the sheet, which is a weaker question than
 * READABLE and cannot borrow its bar.
 *
 * READABLE asks whether a ghost is legible *as type*, which is what makes it a fault.
 * This asks whether there is anything on the sheet at all that the words have not
 * mentioned, and the answer came out of measuring the two things against each other in
 * Chromium: a ghost this strong darkens the paper about three points of luma, which is
 * as deep as the paper's own texture goes (its median to its darkest twentieth measures
 * 3.4), and a second sheet pulled straight on top of the first, at the shop's own
 * settings, leaves one at 0.21 -- round eleven points, and plainly on the leaf.
 */
export const SEEABLE = 0.06;

export const READABLE = 0.35;

/** Layout px (1/96 in) per millimetre: the travel of ink is a physical distance. */
export const PX_PER_MM = PX_PER_CSS_INCH / MM_PER_CSS_INCH;

/** Lamp black in linseed, dry: very dark, and not quite pure black. */
export const INK = { r: 21, g: 18, b: 17 };

/**
 * How far ink stands on the metal from a printing face, in millimetres.
 *
 * The balls are soft leather with a film of ink in them, and they are rolled over the whole
 * forme, so ink is left on the low metal round the faces as well as on the faces
 * themselves -- which is why a formes's letters wear dirty and why a compositor wipes a
 * form before it goes on the bed. Only the view of the inked metal reads that band, and it
 * reads it as far as the film is left, so the same distance sizes both the band and the
 * region the film field is computed over.
 */
export const FILM_REACH_MM = 0.5;

/** Two pi, once. */
const TAU = 2 * Math.PI;

/**
 * What a dirty form puts on the sheet.
 *
 * The low metal round the faces carries film that nothing prints with, because the paper
 * never reaches it. That is true right up to the moment it stops being true: the packing
 * compresses, the sheet comes down onto the shoulders, and the ink that had nowhere to go
 * has somewhere to go. So a tint is not a second ink deposit, it is a *contact*, and three
 * numbers say where the contact is and how deep it goes:
 *
 *   CONTACT  How much of a full impression closes the gap. The shoulders sit a few
 *            thousandths below the faces and the packing has to be squeezed by that much
 *            before paper touches them, which makes this a threshold rather than a rate.
 *            It is read off `bite`, which is already this press's name for how deep the
 *            type goes in, rather than given a fresh reading of the platen. Four times
 *            `bite` reaches the shoulders at a platen of 0.5, which is where the shop
 *            stands: from a middling impression up the gap is shut, and below it the form
 *            keeps its dirt -- `tests/press.test.mjs` measures a quarter screw laying a
 *            quarter of what a firm one lays.
 *   BAND     How far from a face the packing dimples, in millimetres, and therefore how
 *            wide a patch of paper the form can reach. The contact is not all over the
 *            sheet: it is where the low metal is, and a wide white lies on furniture the
 *            balls never inked, which is why a fouled form marks the block of type and
 *            leaves the margins clean. Three millimetres is a little over two leads at
 *            body size, because the low metal is not only the shoulder of a glyph: the
 *            leads between the lines, the spacebands and the slugs are all of it, and they
 *            carry the film across the gutter from one line to the next. Square the band,
 *            because the dimple is a slope and not an edge.
 *
 *            Measured on a page of body text at the shop's own ink, the mean over the paper
 *            the form reaches comes out at a little over half `MAX`: 0.047 of black at a
 *            third dirt, 0.124 at four fifths. `FAULT.soiled` sits between those, where the
 *            sheet looked grubby enough to send back once a clean one was laid beside it.
 *   MAX      The deepest the tint can go: paper laid hard against a form fouled through a
 *            day, immediately beside a face. A sheet whose block carries a tenth of lamp
 *            black between its letters is one nobody would deliver, and a form that has run
 *            a morning without the cloth is nowhere near it. Three tenths is the ceiling the
 *            day reaches at the worst point of the worst sheet, which is why the fault has
 *            room to sit well below it.
 *
 * `observed` 2026-12-02. Two dead attempts are recorded here because both are the mistake
 * this codebase keeps making in favour of the even and the broad. The first was a wash over
 * the whole sheet on a nine millimetre lattice, argued from a fouled form making a page
 * grey all over: at 3.6% of black it was photographed against a clean sheet at the same ink
 * and the same platen, and the two pictures were not distinguishable, because a tint spread
 * over a sheet is a white-point shift and nobody has the clean sheet beside the one they
 * are looking at. The second put the dirt where the metal is but at the *shoulder* -- half a
 * millimetre -- and the result was a grey halo hugging every letter with the interlines left
 * bright, which reads as soft focus rather than as a dirty form. What works is the block:
 * the leads and spacebands are low metal too, so the whole text block takes the film and the
 * margins do not, and at three per cent between the letters that is visible in one picture
 * with nothing to compare it against.
 */
export const SOIL = { CONTACT: 4, BAND_MM: 3, MAX: 0.3 };

/** A laid white, warmed: the sheet the press prints on, exported so the interface
 *  can paint paper the same colour as the model does. */
export const PAPER = { r: 250, g: 244, b: 231 };

/** Deterministic hash of an integer coordinate pair to [0, 1). No RNG, no state. */
export function hash2(x, y) {
  let h = (x | 0) * 374761393 + (y | 0) * 668265263;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Noise resampled onto a wrapping lattice, generated once per sheet and read per
 * pixel. The wrap keeps generation at period^2 hashes instead of one bilinear per
 * device pixel; it is invisible at the cell sizes used here, and hashing coordinates
 * rather than carrying an RNG is what makes a print identical between two runs.
 */
function lattice(w, h, cell, period, ox, oy) {
  const cols = Math.ceil(w / cell) + 2, rows = Math.ceil(h / cell) + 2;
  const out = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) out[r * cols + c] = hash2((c + ox) % period, (r + oy) % period);
  }
  return { a: out, cols, rows, cell };
}

function sample(l, x, y) {
  const gx = x / l.cell, gy = y / l.cell;
  const c = Math.max(0, Math.min(l.cols - 2, Math.floor(gx)));
  const r = Math.max(0, Math.min(l.rows - 2, Math.floor(gy)));
  const fx = gx - Math.floor(gx), fy = gy - Math.floor(gy);
  const i = r * l.cols + c;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  return (l.a[i] + (l.a[i + 1] - l.a[i]) * sx) * (1 - sy)
    + (l.a[i + l.cols] + (l.a[i + l.cols + 1] - l.a[i + l.cols]) * sx) * sy;
}

export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * Every number the renderer needs, from the four controls.
 *
 * Monotone by construction, and checked as such in tests: more ink never makes a
 * print lighter or thinner, more pressure never makes an impression shallower, more
 * wear never makes it blacker. A model where that could fail is a model nobody can
 * steer.
 */
export function printModel({ ink, pressure, damp, wear = 0 }) {
  // Saturating, because a roller carries just so much: the last of a dozen extra
  // turns of the ball does far less than the first.
  const uptake = 1 - Math.exp(-3.1 * ink);
  return {
    // Where the threshold sits, 0..1. Ink and pressure both lower it; damp paper
    // takes ink more readily and lowers it further; a worn face raises it, because a
    // battered sort leaves less of itself behind on the sheet.
    threshold: clamp01(0.62 - 0.34 * uptake - 0.1 * pressure - 0.09 * damp + 0.14 * wear),
    // How dark the ink that lands appears. Lamp black is very nearly opaque at any
    // decent film, so this saturates hard: what varies is how much lands, not how
    // black the bits are that do.
    density: clamp01(0.55 + 0.75 * uptake * (0.7 + 0.4 * pressure) + 0.08 * damp),
    // How far the film travels outward before it sets, in layout px (1/96 in).
    // Absolute, deliberately: 0.25 mm is 0.25 mm whatever the type is set at.
    travel: PX_PER_MM * 0.22 * Math.pow(ink, 1.6) * (0.25 + 0.75 * damp),
    // Softness of the edge, from fibre swelling: damp paper prints fuzzier over the
    // same travel. Never zero, or the offset staircases at a low raster.
    fuzz: Math.max(0.12, PX_PER_MM * 0.07 * damp),
    // Unevenness of the film: worst on short ink and dry paper, which is the mottle
    // a printer chases by inking up and misting the sheet.
    mottle: clamp01(Math.pow(1 - ink, 2.2) * (0.22 + 0.3 * (1 - damp))),
    mottleCell: 7 - 3 * damp,
    // The width at which a feature is broad enough to meet the sheet somewhere along
    // it and so seat ink as easily as anything, in layout px.
    //
    // Measured, not assumed, and re-measured the week the sheet changed fount: the
    // widths below are the shipped face under `tools/measure-face.mjs`, which draws the
    // page's own copy and reads stroke widths off the ridges of an inward distance
    // transform. Two rasters are worth having. At 8 samples per layout px the measure is
    // of the face; at the 2 samples this press prints at, it is of what the model can
    // actually see.
    //
    //   pt   hairline (p05)   stem (p95)   widest   stem at the print raster
    //    7        0.07 mm      0.24 mm     0.33 mm        0.27 mm
    //   10        0.07 mm      0.33 mm     0.42 mm        0.53 mm
    //   12        0.07 mm      0.40 mm     0.51 mm        0.62 mm
    //   18        0.07 mm      0.60 mm     0.77 mm        0.79 mm
    //   26        0.07 mm      0.84 mm     1.06 mm        1.06 mm
    //
    // A hairline is 0.07 mm at every size, because a hairline is a hairline -- and that
    // is the number the whole mechanism lives on. The face this page was set in until
    // now, DejaVu Serif, had a thinnest stroke of 0.26 mm against a median of 0.26 mm:
    // a face with no hairlines, so `seat` had nothing to sort and a short ink could only
    // make the page pale. The EB Garamond cut has hairlines one fifth as thick as its
    // smallest stem, which is why the same constant now prints a page that loses its
    // thinnest strokes before its thickest.
    //
    // Half a millimetre sits seven hairlines above the hairline and, at body sizes,
    // above the stems too -- which changes the character of the mechanism and is worth
    // saying plainly rather than leaving to the arithmetic. At 12 point nothing in the
    // face reaches the line, so the cost is graded across the whole setting instead of
    // sorting strokes into two classes, and only display type from about 18 point up
    // has stems broad enough to seat freely. That is the honest reading of a garalde;
    // it is also why a 26 point heading forgives a thin film that 10 point cannot.
    minFeature: PX_PER_MM * 0.5,
    // What a feature that falls short of that width pays in extra film before it
    // seats at all. Worst on a dry sheet under a light pull, because that is the pair
    // where the paper refuses to conform; a heavy platen on damp paper prints a
    // hairline black.
    //
    // The size of it is bounded from both ends by what a reader sees. The bound was
    // re-measured against the shipped face on 2026-12-01 instead of inherited: the same
    // synthetic pair `tests/press.test.mjs` uses -- a stem of 8 layout px against a
    // hairline of 1, which is what this face's hairline actually is at the print raster --
    // swept over `seat` at the shop's own recipe and at a cut-back one.
    //
    //   seat   hairline / stem, shop recipe    hairline / stem, ink cut to 0.1
    //   0.00                 1.00                             1.03
    //   0.12                 0.92                             0.83
    //   0.20                 0.86                             0.69
    //   0.35                 0.76                             0.46
    //   0.40                 0.72                             0.39
    //
    // At nought the mechanism does not exist: short ink leaves hairline and stem the same
    // grey, which is the page DejaVu Serif used to print. It is sorting already at 0.12 --
    // so the lower bound the previous comment quoted from the old fount was too high, and
    // so was the pair of numbers it quoted with it: "a hairline at 90% of a stem, costing
    // it 30% when the ink is cut back" belongs to that face, and this one sits at 86% and
    // 69%. The top end bites where it always did: by 0.35 a properly set press prints its
    // finest strokes a quarter weaker than its thickest, and a page whose hairlines are a
    // different colour from its stems is a bad page whatever the arithmetic says.
    //
    // 0.2 was kept because it sits between those two facts, not to make a number in a
    // comment come true. What the constant is not relied on for is the ordering, which is
    // asserted twice over: `tests/press.test.mjs` on synthetic regions, and the page's own
    // pictures.
    seat: 0.2 * (0.6 + 0.4 * clamp01((1 - pressure) * (1 - 0.6 * damp))),
    // Granularity: a thin film is not a continuous one. Amplitude falls to nothing as
    // the film becomes an actual film, which is why a well-inked forme prints solid
    // and a short one prints broken, and broken in its thinnest features.
    film: clamp01(Math.pow(1.1 * (1 - uptake), 1.5)),
    filmCell: 2,
    // The image standing through to the back of the sheet.
    showThrough: 0.09 + 0.11 * damp,
    // The ghost a wet sheet leaves on the next one laid on it.
    setOff: clamp01(Math.pow(ink, 1.8) * (0.35 + 0.75 * damp)),
    // Bite: how far the type enters the sheet, and so how visible the ridge is.
    bite: Math.pow(pressure, 2),
    // Paper texture stands through the image when the impression is light.
    dryness: clamp01((1 - pressure) * (1 - 0.6 * damp)),
    // Exposed so the interface can say what the film is doing in words.
    uptake,
  };
}

/**
 * Distance from every pixel to the nearest part of the type, in tenths of a pixel.
 *
 * The two-pass chamfer: sweep the sheet forwards and then backwards, letting each
 * pixel take the least its neighbours can offer, 10 for a step along an axis and 14
 * across a diagonal. Euclidean to within a per cent or so at a fraction of the cost
 * of an exact transform, and the error is invisible at the distances ink travels.
 *
 * `seed` says which pixels count as the thing being measured from: the default is the
 * type, giving the distance out to it; passing `(v) => v <= 127` measures from the
 * paper instead, which inside a letter is its half-width.
 *
 * A property of the type alone, so forme.js caches it per setting: what the letters
 * look like does not care how much ink is on the ball.
 */
export function distanceField(ink8, w, h, seed = (v) => v > 127) {
  const n = w * h;
  const FAR = 1e9;
  const d = new Float32Array(n);
  // The complement seeded at zero: read one way this is "how far to the type", read
  // the other it is "how thick the type is here".
  for (let i = 0; i < n; i++) d[i] = seed(ink8[i]) ? 0 : FAR;
  let i = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i++) {
      let v = d[i];
      if (y > 0) {
        const u = i - w;
        if (d[u] + 10 < v) v = d[u] + 10;
        if (x > 0 && d[u - 1] + 14 < v) v = d[u - 1] + 14;
        if (x + 1 < w && d[u + 1] + 14 < v) v = d[u + 1] + 14;
      }
      if (x > 0 && d[i - 1] + 10 < v) v = d[i - 1] + 10;
      d[i] = v;
    }
  }
  for (let y = h - 1; y >= 0; y--) {
    for (let x = w - 1, j = y * w + x; x >= 0; x--, j--) {
      let v = d[j];
      if (y + 1 < h) {
        const u = j + w;
        if (d[u] + 10 < v) v = d[u] + 10;
        if (x > 0 && d[u - 1] + 14 < v) v = d[u - 1] + 14;
        if (x + 1 < w && d[u + 1] + 14 < v) v = d[u + 1] + 14;
      }
      if (x + 1 < w && d[j + 1] + 10 < v) v = d[j + 1] + 10;
      d[j] = v;
    }
  }
  return d;
}

/**
 * Which of the sheet's white pixels are *counters*: white the type shuts in, as
 * opposed to paper open to the world. Decided the way you would decide it by looking
 * -- can this white be reached from outside the letters without crossing ink? A flood
 * fill over white, eight-way, from the border inwards; whatever it cannot reach is
 * enclosed, and enclosed white is what a travelling film closes up.
 *
 * Depends on the type alone, so the caller caches it. A typed stack and the neighbour
 * test inline, because this walks a megapixel.
 */
export function counterMask(ink8, w, h) {
  const n = w * h;
  const seen = new Uint8Array(n);
  const stack = new Int32Array(n);
  let top = 0;
  const open = (k) => {
    if (ink8[k] <= 127 && !seen[k]) { seen[k] = 1; stack[top++] = k; }
  };
  for (let x = 0; x < w; x++) { open(x); open((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { open(y * w); open(y * w + w - 1); }
  while (top > 0) {
    const k = stack[--top];
    const x = k % w, y = (k / w) | 0;
    for (let dy = -1; dy <= 1; dy++) {
      const yy = y + dy;
      if (yy < 0 || yy >= h) continue;
      for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx;
        if (xx >= 0 && xx < w) open(yy * w + xx);
      }
    }
  }
  const mask = new Uint8Array(n);
  let area = 0;
  for (let k = 0; k < n; k++) if (ink8[k] <= 127 && !seen[k]) { mask[k] = 1; area++; }
  return { mask, area };
}

// Paper's own appearance at a given raster size: fibre, freckles, and the tooth that
// stands through a light impression. Independent of the ink model, so it is built
// once per size and reused; deterministic because it is hashed, never random.
//
// THE TEXTURE IS SMOOTHED BECAUSE THE RASTER CANNOT RESOLVE IT
// ------------------------------------------------------------
// Fibre is far finer than a raster pixel, and the first version of this said so by
// hashing every pixel independently. That is white noise at the pitch of the sampling,
// which is the one thing a picture is not allowed to contain: the bed then shrinks the
// sheet to fit the screen, and a texture nobody could see turned into a grid everybody
// could. So the fibre and the tooth come off lattices a few raster pixels apart, which
// is what a clump of fibre actually looks like when you are as far away as a reader --
// and a freckle is a whole freckle, two by two, not one sampled pixel of one.
//
// Which is the second lesson, and it did not come from looking at this file: a browser
// shrinking a picture takes about one sample per output pixel rather than averaging the
// ones it steps over, so smoothing a field to two or three pixels does not save it --
// measured, the thinned field still differed between neighbours at 1.10 of its own
// spread against 1.34 for white noise and 1.41 for two independent draws. Nothing
// survives that except structure that was coarse to begin with.
//
// So the sheet has the structure paper really has. It is laid paper: wires about a
// millimetre apart in the mould, tied by chain lines about twenty-five, which is why a
// held-up old leaf shows fine lines and a ladder of coarser ones. Those are coarse
// enough to be seen from a reading distance, which is the only reason a picture of a
// sheet is allowed to have any texture at all.
export const LAYED_MM = 1.05;
export const CHAIN_MM = 25;

/**
 * The two wires of the mould at a point, each 1 in the shadow of a wire and 0 on the
 * raised paper between them. `s` is the raster's samples per layout pixel, because a
 * wire is a distance and this has to be spoken to pixels.
 *
 * Laid lines run across the sheet and chain lines up it, which is a choice about the
 * mould this press fixes rather than derives: grain direction decides it for real, and
 * imposition here knows about grain but the paper does not yet.
 */
export const laid01 = (x, y, s) => 0.5 - 0.5 * Math.cos(TAU * y / (LAYED_MM * PX_PER_MM * s));
export const chain01 = (x, y, s) => 0.5 - 0.5 * Math.cos(TAU * x / (CHAIN_MM * PX_PER_MM * s));

const paperCache = new Map();

export function paperField(w, h, s) {
  const key = `${w}x${h}x${s}`;
  const hit = paperCache.get(key);
  if (hit) return hit;
  const n = w * h;
  const fibre = new Float32Array(n), speck = new Float32Array(n), tooth = new Float32Array(n);
  // Clumps of pulp, at about four tenths of a millimetre: coarse enough that the bed
  // can shrink the sheet and still find a clump on the far side of every pixel.
  const pulp = lattice(w, h, 0.4 * PX_PER_MM * s, 251, 31, 47);
  const teeth = lattice(w, h, 0.3 * PX_PER_MM * s, 241, 991, 37);
  for (let y = 0, k = 0; y < h; y++) {
    for (let x = 0; x < w; x++, k++) {
      // Pulp is the bulk of it; the wires are the part a reader could see holding the
      // leaf to a window, and the chain lines the part visible from further off.
      fibre[k] = 0.5 * sample(pulp, x, y) + 0.3 * laid01(x, y, s) + 0.2 * chain01(x, y, s);
      speck[k] = hash2((x >> 1) + 7717, (y >> 1) + 113) > 0.972 ? 1 : 0;
      tooth[k] = sample(teeth, x, y);
    }
  }
  const made = { w, h, fibre, speck, tooth };
  paperCache.set(key, made);
  if (paperCache.size > 4) paperCache.delete(paperCache.keys().next().value);
  return made;
}

/**
 * Print a sheet.
 *
 * `dist` is the distance field of the type as cast (distanceField), in tenths of a
 * pixel, and `supply` the same field read inwards and dilated (see forme.js), which
 * says how wide the type that could have fed this pixel is. `s` is how many raster
 * pixels make a layout pixel, so the model's millimetres can be spoken to the raster.
 * `ghost` is optional: the cover of the sheet that lay on this one while it was wet,
 * already mirrored, for set-off.
 *
 * Returns both faces as RGBA buffers plus `cover`, the ink that actually landed, so
 * the interface can measure the print instead of describing the settings.
 */
export function printSheet({ dist, supply = null, s, w, h, model, paper = PAPER, ghost = null,
  wantFilm = false, soil = 0 }) {
  const n = w * h;
  const recto = new Uint8ClampedArray(n * 4);
  const verso = new Uint8ClampedArray(n * 4);
  const cover = new Float32Array(n);
  // Set-off is another sheet's ink, not this forme's, so it is kept out of the copy
  // the measurement is taken from: the array exists only when there is a ghost to keep
  // out of it. A press starved of ink reads as starved even when the sheet it is
  // printing onto happens to give some back, which is the difference between a number
  // that describes the pull and a number that describes the paper.
  const own = ghost === null ? null : new Float32Array(n);
  // The film standing on the forme before the sheet has taken any of it: the `available`
  // term of the arithmetic below, which is a different question from `own` (the deposit
  // the paper received). Ink and damp make the film; pressure, wear and the width of a
  // feature decide whether the sheet takes it. That gap is why a printer looks at the
  // inked type before laying paper, and why a forme can stand black and print pale.
  // Only the view of the inked metal asks for it, so only that view pays for the array.
  const inkFilm = wantFilm ? new Float32Array(n) : null;
  const { threshold, density, travel, fuzz, mottle, mottleCell, film, filmCell, showThrough, bite, dryness, seat, minFeature } = model;
  const p = paperField(w, h, s);
  const mot = lattice(w, h, mottleCell, 97, 5, 11);
  const fil = lattice(w, h, filmCell, 251, 31, 47);
  // Dirt on the low metal only reaches the sheet where the packing has been squeezed past
  // the shoulders, so an untended form under a light platen prints clean -- and the printer
  // finds out about it on the next firm pull. The array is the tint painted, in the same
  // units the audit counts, and it exists only when there is dirt to paint: with none,
  // every line below is the arithmetic it always was, to the byte. It is computed from
  // `dist` alone, which the far-field test below already reads, so it costs no sampling.
  const soiling = soil > 0;
  const soiled = soiling ? new Float32Array(n) : null;
  const pressed = SOIL.MAX * soil * Math.min(1, SOIL.CONTACT * model.bite);
  const bandPx = SOIL.BAND_MM * PX_PER_MM * s * 10;
  const inv = 1 / Math.max(1e-6, 1 - threshold);
  const rPx = travel * s;
  const softPx = Math.max(0.12, fuzz * s);
  const edge = 2 * softPx;
  // Beyond this the film cannot have arrived at all, from either side. Measured against a
  // build with that skip switched off, the bound is exact at the shop's defaults and at every
  // pale and heavy setting tried -- zero pixels differ, byte for byte. It costs anything only
  // at the fattest film there is (ink 0.95 on a sodden pile), where it drops a fringe worth
  // eight per cent of the ink's mass and no sample of it crosses the threshold for being a
  // mark: nothing landed, no verdict, and no fault moves. Widening it is a question about
  // spread, and a different commit.
  const reach = (rPx + softPx + 0.05) * 10;
  // How far the film field itself is computed, which is further than the sheet is printed:
  // the view of the inked metal reads the band of ink the ball leaves round every face. Kept
  // apart from `reach` deliberately -- widening the one below would have let a faint film
  // print where the arithmetic used to stop, and no view of the metal is worth moving a
  // printed sheet by. The band is thin against a page, so this costs a few per cent.
  const filmReach = wantFilm ? FILM_REACH_MM * PX_PER_MM * s * 10 : 0;
  const minFeaturePx = minFeature * s;
  const noCapacity = supply === null;
  const toothLoss = 0.32 * dryness * dryness;
  // How far past a printed edge the sheet is still stretched: the deformation is not a
  // line, and a slope spread over nothing is a scratch rather than a ridge.
  const skirt = 10 * Math.max(3, 3 * rPx);
  // The skip below has to be made against the widest thing either face asks about. The
  // ridge reaches `skirt` past a printed edge and is read one sample to either side, which
  // is wider than the ink's own `reach`; skipping on the ink's bound cut the shoulder about
  // one sample out, and a shoulder cut to one sample is a step, not a slope. That step is
  // why the bite used to look like an outline drawn round the type. The margin is the
  // stencil: two samples, in the tenths `dist` is kept in.
  const versoReach = Math.max(reach, skirt + 20);
  // How hard the shop's one light falls on that slope, and how much of it the sheet can give
  // back. It is a gain on a gradient, so the paper sets the ceiling rather than taste: laid
  // paper sits near 250 of 255, which leaves two per cent above it and a hundred times that
  // below. Ask the lit side for more than it has and it clips, and a clipped shoulder is a
  // white line round every letter -- the one thing this drawing exists not to be. So the
  // highlight is compressed into `HEADROOM` (order preserved, nothing reversed) while the
  // shadow keeps the whole range under it, which is where the headroom actually is. At
  // thirty-five hundredths a full platen moves the shadowed shoulder about 47 points of grey
  // against a paper texture that moves 3.4, lights the other about 4, and lays no sample at
  // white -- the numbers `tests/press.test.mjs` prints. That is a ridge you read with the
  // glass on it; from across the shop the shoulder is under a screen pixel wide, and a
  // hammered leaf simply looks marked, which is the truth at that distance.
  const relief = 0.35;
  const HEADROOM = 0.02;
  const clampByte = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);

  // How much of a full film is standing at one point of the forme: the ball's own
  // unevenness, and the way a thin film gathers into drops and leaves iron between them.
  const availAt = (x, y) => clamp01(1 - film * (2 * sample(fil, x, y) - 1))
    * (1 - mottle * (1 - sample(mot, x, y)));

  // The ridge, and the one light it is drawn under. Both are pure functions of `dist`, so
  // they live outside the loop: the shading is asked for at two places -- the ordinary path
  // and the shoulder out beyond the ink's reach -- and must not differ between them.
  const hump = (hx, hy) => {
    const cx = hx < 0 ? 0 : hx >= w ? w - 1 : hx;
    const cy = hy < 0 ? 0 : hy >= h - 1 ? h - 1 : hy;
    return bite * (1 - Math.min(1, dist[cy * w + (w - 1 - cx)] / skirt));
  };
  // Light from the upper left: two edges of every stem catch it and two are in shadow, which
  // is what a ridge looks like under a window.
  const litAt = (hx, hy) => {
    const slope = relief * (hump(hx + 1, hy) - hump(hx - 1, hy) + hump(hx, hy + 1) - hump(hx, hy - 1));
    return 1 + (slope > 0 ? slope / (1 + slope / HEADROOM) : slope);
  };

  let o = 0;
  for (let y = 0, i = 0; y < h; y++, o += w * 4) {
    for (let x = 0; x < w; x++, i++) {
      const oo = o + x * 4;
      const shade = 1 - p.fibre[i] * 0.038 - p.speck[i] * 0.045;
      const pr = paper.r * shade, pg = paper.g * shade, pb = paper.b * shade;
      // The whites, before any of this pull's ink: a fouled form lays its dirt on the
      // paper itself, so it is under the print rather than over it, and it is on the face
      // that met the metal and not on the one that lay against the packing.
      let fd = 0;
      if (soiling) {
        const band = 1 - dist[i] / bandPx;
        if (band > 0) { fd = pressed * band * band; soiled[i] = fd; }
      }
      const fr = pr + (INK.r - pr) * fd, fg = pg + (INK.g - pg) * fd, fb = pb + (INK.b - pb) * fd;
      // The back of the sheet faces the other way, so this pixel's ink is over there.
      const gi = y * w + (w - 1 - x);

      // Most of a page is paper, and a distance field says exactly where ink could
      // have got to: nothing beyond the reach needs any of the arithmetic below. The
      // test has to be made on both faces, because the verso shows what lies at the
      // mirrored pixel and not at this one -- asking only about the front clipped the
      // show-through and the bite to wherever the *front* happened to have type, so a
      // sheet's back went blank out at its own margins.
      if (inkFilm !== null && dist[i] <= filmReach) inkFilm[i] = availAt(x, y);
      if (dist[i] > reach && dist[gi] > reach && (ghost === null || ghost[i] < 1e-4)) {
        // Nothing prints here, on either face, by the ink's own reckoning -- and that is the
        // bound the front is judged by, unchanged. The back is the wider question: the ridge
        // reaches `skirt` past a printed edge, so where the mirrored pixel lies within that
        // the shoulder is still drawn, and the pixel is dropped outright only beyond it.
        const ridge = dist[gi] <= versoReach;
        cover[i] = 0;
        recto[oo] = fr; recto[oo + 1] = fg; recto[oo + 2] = fb; recto[oo + 3] = 255;
        if (ridge) {
          // The front is left exactly as the fast path writes it: the bound above belongs to
          // the ink and this is not a change to what prints. Show-through is out here for the
          // reason it always was. Only the relief is new, and only on the back.
          const lit = litAt(x, y);
          verso[oo] = clampByte(pr * lit); verso[oo + 1] = clampByte(pg * lit); verso[oo + 2] = clampByte(pb * lit);
        } else {
          verso[oo] = pr; verso[oo + 1] = pg; verso[oo + 2] = pb;
        }
        verso[oo + 3] = 255;
        continue;
      }

      // Where the film has got to, and how continuous it was when it arrived.
      const filmHere = clamp01((rPx + softPx - dist[i] * 0.1) / edge + 0.5);
      // How broad the type hereabouts is, as a fraction of the width that meets the
      // sheet for certain. Measured inwards from the paper and grown with the film, so
      // the ink that has travelled into a counter carries its neighbour's width with it.
      const capacity = noCapacity ? 1 : Math.min(1, (2 * supply[i] * 0.1) / minFeaturePx);
      const available = availAt(x, y);
      // A narrow feature pays for its narrowness in film, not in depth of black.
      let c = clamp01((filmHere * available - threshold - (1 - capacity) * seat) * inv) * density;
      // A light impression never seats the ink into the valleys of the sheet.
      c *= 1 - toothLoss * p.tooth[i];
      if (own !== null) own[i] = c;
      if (ghost !== null) c = clamp01(c + ghost[i] * density);
      cover[i] = c;

      recto[oo] = fr + (INK.r - fr) * c;
      recto[oo + 1] = fg + (INK.g - fg) * c;
      recto[oo + 2] = fb + (INK.b - fb) * c;
      recto[oo + 3] = 255;

      // Verso: the ridge the type left, which sits where the printed region has an
      // edge -- so it is drawn from the gradient of the film, and reads as an outline
      // of the letters rather than as a copy of them -- plus the image standing
      // through thin paper. Both mirrored, since the back of a sheet faces the other
      // way, so this is what you see when you turn it over.
      const at = clamp01((rPx + softPx - dist[gi] * 0.1) / edge + 0.5);
      // The ridge is the *outline* of the type, because that is what a bite is: the
      // sheet is stretched around the edge of the letters, and the middle of a stem
      // presses a flat that nobody can see from the back. Found topologically -- this
      // sample is on the type and one of its neighbours is not -- rather than as a
      // band placed at the printed distance, which cannot exist at this raster: ink
      // travels four tenths of one sample at the shop setting, so a window that narrow
      // lands between samples and the ridge simply was not there (measured: 0.035 of
      // darkness on the back whether the platen came down at full weight or not at
      // all). At travels above a sample the outline sits just inside the printed edge
      // rather than on it, which is a fifth of a millimetre and invisible here.
      const v = clamp01(showThrough * at);
      // The bite, drawn as the shape it is. The type stretches the sheet around its
      // edges, so from the back the printed parts stand proud and the only thing the eye
      // can catch is the slope at the boundary -- which is why a bite is described as a
      // ridge and not as a mark. Shading that slope under one fixed light is the same
      // fact the readout puts a word on, seen rather than counted: the deeper the platen
      // went, the steeper the ring and the brighter the side of it turned to the light.
      const lit = litAt(x, y);
      verso[oo] = clampByte(pr * lit * (1 - 0.28 * v));
      verso[oo + 1] = clampByte(pg * lit * (1 - 0.30 * v));
      verso[oo + 2] = clampByte(pb * lit * (1 - 0.32 * v));
      verso[oo + 3] = 255;
    }
  }
  return { recto, verso, cover, own: own ?? cover, inkFilm, soiled };
}

/**
 * Measure what actually printed, from the cover array the renderer produced.
 *
 * Not a score and not the settings restated: a count over the rendered sheet, so it
 * can disagree with what the sliders seem to ask for, which is the only way the press
 * can ever tell the user something they did not already know.
 *
 *   inked    how much of the area the type carries took enough ink to see (cover
 *            above 0.35, where a mark stops being a ghost of itself). Audited from the
 *            sheet's own film, not from the composite: see printSheet.
 *            The picture a visitor sees still carries the set-off ghost, and the
 *            verdict says so; what must not happen is a short forme being told it
 *            printed 100% because the sheet below it was still wet.
 *   body     how thick the deposit is over the darkest quarter of the type's own area:
 *            the blackest part of the page, which is the part the question "is it
 *            black" gets asked of. See `bodyCover`.
 *   contrast that same body as a ratio against the sheet, on the scale the eye reads
 *            contrast on. This is the number the pale fault is decided on, because a
 *            ratio holds across type sizes where a level does not -- see `FAULT`.
 *   fouled   of the white the type shuts in -- its counters -- how much has taken ink
 *            anyway. The silting a printer looks for, measured where it happens.
 *   soiled   how much lamp black the open paper has picked up from the form's low metal.
 *            Not a count of pixels but a depth, and averaged over the paper the form can
 *            actually reach -- the spaces between and inside the letters, out to where the
 *            packing stops dimpling -- rather than over the whole sheet, because a margin
 *            that lies on clean furniture tells you nothing about the form and would count
 *            eighty per cent of the samples on a leaf. `foul work` asks whether the shut-in
 *            whites have closed, which a tint never does; `soiled` asks how grey the open
 *            ones have been left. Only present when there was dirt to paint, and then it is
 *            the quantity the pixels were blended with, line for line.
 */
/**
 * The share of light a colour gives back, weighted the way the eye is weighted.
 *
 * This is WCAG 2.1's relative luminance -- sRGB components linearised, then
 * 0.2126 R + 0.7152 G + 0.0722 B (https://www.w3.org/TR/WCAG21/#relative-luminance).
 * It is used here rather than a plain channel mean for one reason: it is the only
 * luminance rule in the code with a cited reason behind it, and the reason is the
 * question being asked. WCAG exists to predict whether a person can read one colour
 * off another on a screen, and "is this page black enough to read" is that question
 * asked of ink instead of of pixels.
 */
export function relativeLuminance({ r, g, b }) {
  const linear = (v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

/**
 * The contrast a deposit of this cover holds against the sheet it lies on.
 *
 * The blend is the compositor's own -- paper tinted toward lamp black by `cover` -- so
 * this is what the pixel says, not a second opinion about it. Ratio, not difference:
 * the reader judges a mark against whatever the paper is, and a ratio is the form of
 * that judgement which does not move when the type is set bigger.
 */
export function depositContrast(cover) {
  const mark = {
    r: PAPER.r + (INK.r - PAPER.r) * cover,
    g: PAPER.g + (INK.g - PAPER.g) * cover,
    b: PAPER.b + (INK.b - PAPER.b) * cover,
  };
  return (relativeLuminance(PAPER) + 0.05) / (relativeLuminance(mark) + 0.05);
}

/**
 * The body of a print: how thick the deposit is over the darkest quarter of the type.
 *
 * WHY THE DARKEST QUARTER AND NOT THE MEAN OF WHAT LANDED
 * The mean used here until 2026-12-01 was taken over the samples that had already
 * passed the visibility test, so its population changed as the sheet degraded: the
 * faint samples left the average instead of sitting in it, and which samples were in it
 * depended on how bad the print was. A quarter of the type's own footprint is a fixed
 * share whatever the press is doing, and it is the share the printer's question is
 * asked of -- the blackest part of this page should be black. The darkest *sample*
 * would answer that and then some, but grain makes a single sample dark out of nothing,
 * so it is a quarter of them: the interior of a stem is far more than a quarter of the
 * samples a page of type covers, so if the darkest quarter is grey, nothing a reader
 * looks at is black.
 *
 * HOW IT IS COUNTED, AND WHY IT IS THE SAME NUMBER
 * The definition is a sort, and the first implementation was one: the samples went into a
 * JS array and `Array.prototype.sort` compared half a million boxed doubles with a
 * comparator. At the bed's own raster -- 1.4 M samples, half a million of them ink -- that
 * comparator cost 122 ms against 30 ms for the same values in a Float32Array, copy
 * included, and it was paid twice an impression because the dirt below measures its own
 * darkest quarter the same way. Over a sheet like that, `audit` measured 214 ms and now
 * measures 65. The populations are Float32Arrays, which sort numerically with no
 * comparator at all, and `cover` and `soiled` are Float32Arrays already, so nothing is
 * widened on the way. The sum is still taken from the top downwards, which is what makes
 * this the bit-for-bit float the comparator sort used to return rather than an
 * approximation of it: `tests/press.test.mjs` keeps the sorted definition beside this one
 * and asks both on tie-heavy, pre-sorted, and awkwardly-sized populations. Selecting the
 * k-th value in linear time would save the remaining 30 ms and give up the ordering the
 * sum reads, so it is not here. */
export function bodyCover(values, count) {
  if (count === 0) return 0;
  const ranked = values.subarray(0, count);
  ranked.sort();
  const keep = Math.max(1, Math.round(count / 4));
  let sum = 0;
  for (let i = count - 1; i >= count - keep; i--) sum += ranked[i];
  return sum / keep;
}

/**
 * What a set-off leaves on a sheet, measured the way a reader meets it.
 *
 * WHY THIS IS NOT INSIDE `audit`
 * `audit` answers for *this* forme: it is handed `own`, the deposit the paper took from
 * the metal, precisely so that a press starved of ink still reads as starved when the
 * sheet underneath happens to give some back. A set-off is the other sheet's work, so it
 * gets its own number and its own fault, and neither one is allowed to launder the other.
 *
 * TWO QUESTIONS, BECAUSE A GHOST FAILES A SHEET TWO WAYS
 * `peak` is the darkest it ever gets -- the bound for "legible as type", which is what
 * READABLE was always about. `paper` is the darkest quarter of the *open* paper it
 * touched, counted exactly the way a tint is counted, because to a reader a mirrored
 * page and a grubby page are the same complaint about the same white. `observed`
 * 2026-12-02: at the shop's own defaults a second leaf pulled inside the drying time
 * peaks at 0.21 and lays 0.20 on the open paper across a sixth of the sheet, so the peak
 * alone called a mirror image of the whole page a clean pull while the line under the
 * bed was busy describing it.
 */
export function ghostAudit({ ghost, cover, own, ink8, density }) {
  if (ghost === null) return { peak: 0, paper: 0 };
  let peak = 0;
  const buffers = populationBuffers(ghost.length);
  const touched = buffers.dirt;
  let count = 0;
  for (let i = 0; i < ghost.length; i++) {
    const laid = ghost[i] * density;
    if (laid > peak) peak = laid;
    // Open paper only, and only what this pull added: the type's own deposit is the
    // forme's business, and `own` is kept out of the subtraction for that reason.
    if (ink8[i] <= 127) {
      const added = cover[i] - own[i];
      if (added > 0) touched[count++] = added;
    }
  }
  return { peak, paper: bodyCover(touched, count) };
}

/**
 * The cover that closes a counter: the film has spread into a white the type shut in.
 *
 * Named because `audit` counts it and `faultWhere` points at it, and a fault whose
 * threshold is written twice is two faults.
 */
export const COUNTER_CLOSED = 0.3;

/**
 * Where on the leaf the two faults are worst.
 *
 * `audit` counts; this points. It is a separate call rather than another pair of
 * accumulators in that loop for two reasons. The first is cost: counting is one
 * comparison per sample, and pointing needs a grid plus a second look at the worst cell
 * of it, and a sheet with nothing wrong with it should not pay for the second look. The
 * second is that the answer is a different kind of thing -- a place, not a share -- and
 * the readout has no right to a place it did not measure.
 *
 * The two kinds are exactly the two `audit` already counts, off the same masks with the
 * same bounds: a *short* mark is metal that asked for ink and did not get enough of it,
 * and a *fouled* white is a counter the film has closed. Faults are binned into a grid of
 * roughly square cells and the answer is the tight box round the faults inside the worst
 * cell, which is a place a reader can be sent to. Taking the box round every fault on the
 * sheet instead would answer "everywhere" for the common fault, which points at nothing.
 *
 * The boxes are in the leaf's own samples, top-left origin, and say nothing about which
 * way the leaf is standing: `sheet.js` turns them when it lays them on a forme.
 */
const FAULT_GRID = 16;
let faultBins = { short: new Int32Array(0), fouled: new Int32Array(0) };

export function faultWhere({ cover, ink8, counters, w, h }) {
  const cols = FAULT_GRID;
  const rows = Math.max(1, Math.round((cols * h) / w));
  const cells = cols * rows;
  if (faultBins.short.length < cells) {
    faultBins = { short: new Int32Array(cells), fouled: new Int32Array(cells) };
  }
  const binShort = faultBins.short;
  const binFoul = faultBins.fouled;
  binShort.fill(0, 0, cells);
  binFoul.fill(0, 0, cells);
  const hasCounters = counters !== null && counters !== undefined;
  const isShort = (i) => ink8[i] > 127 && cover[i] <= READABLE;
  const isFouled = (i) => hasCounters && counters[i] === 1 && cover[i] > COUNTER_CLOSED;
  for (let y = 0; y < h; y++) {
    const rowBin = ((y * rows) / h) | 0;
    const base = y * w;
    for (let x = 0; x < w; x++) {
      const i = base + x;
      // The cell is worked out only for a pixel that has already failed, which is the
      // difference between a division per sample and a division per fault. The two tests
      // are the predicates below and not a second spelling of them: a fault whose bounds
      // are written twice is two faults, and only one of them would ever move.
      if (isShort(i)) binShort[rowBin * cols + (((x * cols) / w) | 0)]++;
      else if (isFouled(i)) binFoul[rowBin * cols + (((x * cols) / w) | 0)]++;
    }
  }
  const worstBox = (bins, covers) => {
    let best = -1;
    let bestN = 0;
    for (let k = 0; k < cells; k++) {
      if (bins[k] > bestN) {
        bestN = bins[k];
        best = k;
      }
    }
    if (best < 0) return null;
    const col = best % cols;
    const row = (best / cols) | 0;
    const x0 = Math.floor((col * w) / cols);
    const x1 = Math.ceil(((col + 1) * w) / cols);
    const y0 = Math.floor((row * h) / rows);
    const y1 = Math.ceil(((row + 1) * h) / rows);
    let minX = w;
    let minY = h;
    let maxX = -1;
    let maxY = -1;
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        if (!covers(y * w + x)) continue;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    return maxX < 0 ? null : [minX, minY, maxX - minX + 1, maxY - minY + 1];
  };
  return { short: worstBox(binShort, isShort), fouled: worstBox(binFoul, isFouled) };
}

/**
 * The two populations `audit` counts, in buffers grown once to the largest sheet.
 *
 * Both are as long as the sheet has samples in the worst case, and dead the moment the
 * two quantiles are read off them. They are kept, and filled from index 0 with a count,
 * rather than allocated per impression, for the reason the first version of this file
 * measured: `audit` is the most expensive thing a pull does, and the population was
 * until now a JS array of boxed doubles that grew by reallocation while the plate came
 * down. A Float32Array holds the same values -- `cover` and `soiled` are Float32Arrays
 * already, so widening to double bought a copy and nothing else.
 *
 * `audit` runs once per impression, on the thread that prints, and is not reentrant.
 */
let populations = { landed: new Float32Array(0), dirt: new Float32Array(0) };
function populationBuffers(n) {
  if (populations.landed.length < n) populations = { landed: new Float32Array(n), dirt: new Float32Array(n) };
  return populations;
}

export function audit({ cover, ink8, counters, soiled = null }) {
  let ink = 0, inked = 0;
  let white = 0, fouled = 0;
  const buffers = populationBuffers(cover.length);
  const landed = buffers.landed;
  const dirt = buffers.dirt;
  let landedCount = 0;
  let dirtCount = 0;
  for (let i = 0; i < cover.length; i++) {
    if (ink8[i] > 127) {
      ink++;
      landed[landedCount++] = cover[i];
      if (cover[i] > READABLE) inked++;
    } else {
      // The open paper: not the type's own footprint, and nothing this pull printed on
      // it -- the halo a thin film throws is ink, and counting it as dirt would measure
      // the press's fault twice over under two different names.
      // `soiled` is sparse by construction: it has a hole in it wherever there is no low
      // metal near enough to touch. Paper outside that reach is not clean because the form
      // was wiped, it is clean because there was nothing there to take off, so it is not
      // in the denominator of a question about the form.
      if (soiled !== null && soiled[i] > 0 && cover[i] < SEEABLE) dirt[dirtCount++] = soiled[i];
      if (counters !== null && counters[i] === 1) {
        white++;
        if (cover[i] > COUNTER_CLOSED) fouled++;
      }
    }
  }
  const body = bodyCover(landed, landedCount);
  return {
    inkArea: ink,
    inked: ink === 0 ? 0 : inked / ink,
    body,
    contrast: depositContrast(body),
    counterArea: white,
    fouled: white === 0 ? 0 : fouled / white,
    openPaper: dirtCount,
    // The darkest quarter of the reachable paper, which is the same trick `bodyCover` uses
    // on the ink and for the same two reasons. A mean over that paper depends on how much
    // of it there is -- a page of 26 point has more open space within reach of a face than
    // a page of 9 point, and the same fouled form would print one of them "dirtier" -- and
    // a printer's question is not the average but the worst: how grey is the paper by my
    // type. The share that sits in the darkest quarter is nearly the whole of a text block,
    // so this is not a single lucky sample either.
    soiled: bodyCover(dirt, dirtCount),
  };
}

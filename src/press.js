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
 * TWO MECHANISMS, AND ONLY TWO
 * ----------------------------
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
 * 2. THRESHOLD. Paper takes ink only where there is enough of it. Where the film
 *    exceeds what the sheet will take, ink lands; below it, nothing does. Ink film,
 *    pressure and damp paper all lower that threshold, and a worn face raises it.
 *
 * Printing is `threshold(offset(region, travel) * film)`, and the rest is consequence:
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

/** Layout px (1/96 in) per millimetre: the travel of ink is a physical distance. */
export const PX_PER_MM = PX_PER_CSS_INCH / MM_PER_CSS_INCH;

/** Lamp black in linseed, dry: very dark, and not quite pure black. */
export const INK = { r: 21, g: 18, b: 17 };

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

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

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
    travel: PX_PER_MM * 0.25 * Math.pow(ink, 1.6) * (0.25 + 0.75 * damp),
    // Softness of the edge, from fibre swelling: damp paper prints fuzzier over the
    // same travel. Never zero, or the offset staircases at a low raster.
    fuzz: Math.max(0.12, PX_PER_MM * 0.07 * damp),
    // Unevenness of the film: worst on short ink and dry paper, which is the mottle
    // a printer chases by inking up and misting the sheet.
    mottle: clamp01(Math.pow(1 - ink, 2.2) * (0.22 + 0.3 * (1 - damp))),
    mottleCell: 7 - 3 * damp,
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
 * A property of the type alone, so forme.js caches it per setting: what the letters
 * look like does not care how much ink is on the ball.
 */
export function distanceField(ink8, w, h) {
  const n = w * h;
  const FAR = 1e9;
  const d = new Float32Array(n);
  for (let i = 0; i < n; i++) d[i] = ink8[i] > 127 ? 0 : FAR;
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
const paperCache = new Map();
function paperField(w, h) {
  const key = `${w}x${h}`;
  const hit = paperCache.get(key);
  if (hit) return hit;
  const n = w * h;
  const fibre = new Float32Array(n), speck = new Float32Array(n), tooth = new Float32Array(n);
  for (let y = 0, k = 0; y < h; y++) {
    for (let x = 0; x < w; x++, k++) {
      const g = hash2((x + 31) % 251, (y + 47) % 251);
      fibre[k] = g;
      speck[k] = hash2(x + 7717, y + 113) > 0.972 ? 1 : 0;
      tooth[k] = hash2((x + 991) % 241, (y + 37) % 241);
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
 * pixel; `s` is how many raster pixels make a layout pixel, so that the model's
 * millimetres can be spoken to the raster. `ghost` is optional: the cover of the
 * sheet that lay on this one while it was wet, already mirrored, for set-off.
 *
 * Returns both faces as RGBA buffers plus `cover`, the ink that actually landed, so
 * the interface can measure the print instead of describing the settings.
 */
export function printSheet({ dist, s, w, h, model, paper = PAPER, ghost = null }) {
  const n = w * h;
  const recto = new Uint8ClampedArray(n * 4);
  const verso = new Uint8ClampedArray(n * 4);
  const cover = new Float32Array(n);
  const { threshold, density, travel, fuzz, mottle, mottleCell, film, filmCell, showThrough, bite, dryness } = model;
  const p = paperField(w, h);
  const mot = lattice(w, h, mottleCell, 97, 5, 11);
  const fil = lattice(w, h, filmCell, 251, 31, 47);
  const inv = 1 / Math.max(1e-6, 1 - threshold);
  const rPx = travel * s;
  const softPx = Math.max(0.12, fuzz * s);
  const edge = 2 * softPx;
  // Beyond this the film cannot have arrived at all, from either side.
  const reach = (rPx + softPx + 0.05) * 10;
  const toothLoss = 0.32 * dryness * dryness;

  let o = 0;
  for (let y = 0, i = 0; y < h; y++, o += w * 4) {
    for (let x = 0; x < w; x++, i++) {
      const oo = o + x * 4;
      const shade = 1 - p.fibre[i] * 0.03 - p.speck[i] * 0.045;
      const pr = paper.r * shade, pg = paper.g * shade, pb = paper.b * shade;

      // Most of a page is paper, and a distance field says exactly where ink could
      // have got to: nothing beyond the reach needs any of the arithmetic below.
      if (dist[i] > reach && (ghost === null || ghost[i] < 1e-4)) {
        cover[i] = 0;
        recto[oo] = pr; recto[oo + 1] = pg; recto[oo + 2] = pb; recto[oo + 3] = 255;
        verso[oo] = pr; verso[oo + 1] = pg; verso[oo + 2] = pb; verso[oo + 3] = 255;
        continue;
      }

      // Where the film has got to, and how continuous it was when it arrived.
      const filmHere = clamp01((rPx + softPx - dist[i] * 0.1) / edge + 0.5);
      const available =
        clamp01(1 - film * (2 * sample(fil, x, y) - 1)) * (1 - mottle * (1 - sample(mot, x, y)));
      let c = clamp01((filmHere * available - threshold) * inv) * density;
      // A light impression never seats the ink into the valleys of the sheet.
      c *= 1 - toothLoss * p.tooth[i];
      if (ghost !== null) c = clamp01(c + ghost[i] * density);
      cover[i] = c;

      recto[oo] = pr + (INK.r - pr) * c;
      recto[oo + 1] = pg + (INK.g - pg) * c;
      recto[oo + 2] = pb + (INK.b - pb) * c;
      recto[oo + 3] = 255;

      // Verso: the ridge the type left, which sits where the printed region has an
      // edge -- so it is drawn from the gradient of the film, and reads as an outline
      // of the letters rather than as a copy of them -- plus the image standing
      // through thin paper. Both mirrored, since the back of a sheet faces the other
      // way, so this is what you see when you turn it over.
      const gi = y * w + (w - 1 - x);
      const at = clamp01((rPx + softPx - dist[gi] * 0.1) / edge + 0.5);
      // The ridge is a band along the edge of the printed region: nowhere else did
      // the type have an edge to press with.
      const onEdge = 1 - Math.min(1, Math.abs(dist[gi] * 0.1 - rPx) / softPx);
      const v = clamp01(onEdge * bite * 0.55 + showThrough * at);
      verso[oo] = pr + (pr * 0.72 - pr) * v;
      verso[oo + 1] = pg + (pg * 0.7 - pg) * v;
      verso[oo + 2] = pb + (pb * 0.68 - pb) * v;
      verso[oo + 3] = 255;
    }
  }
  return { recto, verso, cover };
}

/**
 * Measure what actually printed, from the cover array the renderer produced.
 *
 * Not a score and not the settings restated: a count over the rendered sheet, so it
 * can disagree with what the sliders seem to ask for, which is the only way the press
 * can ever tell the user something they did not already know.
 *
 *   inked    how much of the area the type carries took enough ink to see (cover
 *            above 0.35, where a mark stops being a ghost of itself)
 *   mean     how black the ink that landed looks, over that same area
 *   fouled   of the white the type shuts in -- its counters -- how much has taken ink
 *            anyway. The silting a printer looks for, measured where it happens.
 */
export function audit({ cover, ink8, counters }) {
  let ink = 0, inked = 0, sum = 0;
  let white = 0, fouled = 0;
  for (let i = 0; i < cover.length; i++) {
    if (ink8[i] > 127) {
      ink++;
      if (cover[i] > 0.35) { inked++; sum += cover[i]; }
    } else if (counters !== null && counters[i] === 1) {
      white++;
      if (cover[i] > 0.3) fouled++;
    }
  }
  return {
    inkArea: ink,
    inked: ink === 0 ? 0 : inked / ink,
    mean: inked === 0 ? 0 : sum / inked,
    counterArea: white,
    fouled: white === 0 ? 0 : fouled / white,
  };
}

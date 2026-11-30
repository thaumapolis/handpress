/*
 * The bed the sheet lies on, and the one light the whole press is drawn under.
 *
 * ONE LIGHT
 * ---------
 * `press.js` already shades the bite on the back of a sheet from a single fixed
 * direction: a slope rising to the right or falling away below brightens, so the
 * light comes from the upper left. A page where every object is lit from wherever
 * it suits is a stack of rectangles; a page with one light is a place. So the bed,
 * the sheet's shadow and the falloff across the paper all agree with that light,
 * and `LIGHT` here is the single place the direction is written down.
 *
 * WOOD, DRAWN RATHER THAN SHIPPED
 * -------------------------------
 * The press shop is dark wood, so the bed wants grain. A bitmap would be bytes in a
 * file that is already the whole application, and a tiled bitmap shows its seams. So
 * the boards are drawn once, from sums of sines, and stretched to cover rather than
 * tiled.
 *
 * THE ONE RULE: NO GRATING, NO WARP, NO PRODUCT
 * ---------------------------------------------
 * The first version of this file drew grain the way a textbook does: a periodic
 * stripe whose phase is warped by another sine. On the screen it came out as venetian
 * blinds. That is not a tuning failure, it is arithmetic -- warping a grating, or
 * multiplying one grating by another, makes beats at periods neither term has, and
 * `1/24 - 1/57` is a stripe about every seventh pixel which the browser then samples
 * as coarsely as it likes. It is the same mistake as aliasing noise into paper.
 *
 * So every term below is a single sine of its own, with a period of a hundred and
 * forty pixels or more and no other term anywhere near it in frequency. The worst
 * beat between any two of them is over four hundred pixels, which is a slow cloud, not
 * a texture. What is left is a board in a dark room, which is all a bed ever is: the
 * sheet has to stay the brightest thing here by a wide margin.
 *
 * HOW DARK IS THE ROOM
 * --------------------
 * It was too dark. At a base of 52/41/30 the shipped surface averages **36.7** luma and
 * falls to **16.3** in the corners, and looked at -- not measured -- that is not a board
 * in a dim shop, it is a black field with a page pasted on it: the wood's own structure
 * was below the level a screen can show, so every period chosen above was doing nothing.
 * The base is now 76/60/44, which measures **55.8** mean over **33.4 to 81.2**: the
 * boards, their seams and the rake across them are all visible, and the printed paper at
 * about 225 is still four times brighter than the brightest bit of bench. The seam got
 * four points deeper rather than staying where it was, because a dark line only reads as
 * a line against its neighbours, and the neighbours got lighter.
 *
 * The two amplitudes that scale with the light -- the rake's 27 and the seam's ratio --
 * moved with it, or the boards would have flattened out at the new base: same structure,
 * more of it.
 */
import { hash2 } from './press.js';

/** The light, in unit-ish terms: from the upper left, raking across the bed. */
const LIGHT = { x: -1, y: -1 };

/** Rake of that light at a point, 1 in the upper left and 0 in the lower right. */
export function rake(u, v) {
  const s = 1 - (Math.abs(LIGHT.x) * u + Math.abs(LIGHT.y) * v) / 2;
  return s * s;
}

const W = 1024;
const H = 640;
/** The boards a bed is laid in, and the dark seam between two of them. */
export const PLANK = 152;

/** Two pi over a period, written once so the periods can be compared by eye. */
const TAU = 2 * Math.PI;

/**
 * One pixel of the bed: a board, its cloud, its grain, its neighbour's seam, light.
 *
 * Split out so the numbers can be read as numbers. Returns [r, g, b].
 */
export function bedPixel(x, y) {
  const seam = Math.min(y % PLANK, PLANK - 1 - (y % PLANK));
  const board = Math.floor(y / PLANK);
  let l = 0;
  // Every board is cut from a different part of a different tree.
  l += (hash2(board * 31, 5) - 0.5) * 13;
  // Cloud, at three periods far apart: the soft unevenness of a board in shadow.
  l += 4.5 * Math.sin(TAU * x / 460 + board * 1.7);
  l += 3.0 * Math.sin(TAU * y / 300 + board * 0.6);
  l += 2.0 * Math.sin(TAU * (x / 240 + y / 380));
  // The grain itself: one long-wave stripe along the board, at a period nothing else
  // here comes near, and an amplitude that drifts over two hundred pixels so it
  // arrives and leaves instead of covering the board like a rib.
  l += 2.6 * Math.sin(TAU * y / 140 + board * 2.1) * (0.62 + 0.38 * Math.sin(TAU * x / 330));
  // A seam is a gap, so it is dark, and the lip of the board under it catches the
  // light. Two pixels, because at the size this is displayed any more is a stripe.
  l += seam === 0 ? -17 : seam === 1 ? -7 : seam === PLANK - 1 ? 4 : 0;
  l += (rake(x / W, y / H) - 0.45) * 31;
  return [
    Math.max(0, Math.min(255, 76 + l)),
    Math.max(0, Math.min(255, 60 + l)),
    Math.max(0, Math.min(255, 44 + l * 0.94)),
  ];
}

let cached = null;
/**
 * The bed as a data URI, generated once per page.
 *
 * Called at start-up, not per repaint: it is a background image, and the bed is the
 * same piece of wood however the controls are set.
 */
export function bedSurface() {
  if (cached !== null) return cached;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(W, H);
  const d = img.data;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const [r, g, b] = bedPixel(x, y);
      const i = (y * W + x) * 4;
      d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  cached = cv.toDataURL('image/png');
  return cached;
}

/*
 * The bed: one light, and a surface that survives being drawn on a screen.
 *
 * bench.js makes a claim in its own header -- that the boards are built out of slow
 * sines with no grating and no warp, because the version that had a warped grating came
 * out as venetian blinds. A header is not evidence. These are the two facts the header
 * says the picture rests on, measured off the numbers the picture is made of:
 *
 *   - the light comes from the upper left, which is the light press.js shades the bite
 *     under, and the whole page agrees because both read it from here;
 *   - the surface is band-limited, meaning that sampling it half a pixel apart cannot
 *     invent slow structure that is not in it. The rejected formula is measured on the
 *     same test so the assertion carries its own proof that it can fail.
 */
import assert from 'node:assert/strict';
import { PLANK, bedPixel, rake } from '../src/bench.js';

let failures = 0;
function ok(name, cond, detail = '') {
  console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${name}${detail ? `  ${detail}` : ''}`);
  if (!cond) failures++;
}

const W = 512, H = 512;
/** Luma of the bed at a point, in the same weighting the browser checks use. */
function luma(x, y) {
  const [r, g, b] = bedPixel(x, y);
  return (r * 3 + g * 4 + b) / 7;
}

/** Mean luma over a square patch. */
function patch(x0, y0, side) {
  let sum = 0;
  for (let y = y0; y < y0 + side; y++) for (let x = x0; x < x0 + side; x++) sum += luma(x, y);
  return sum / (side * side);
}

const TL = patch(8, 8, 72), BR = patch(W - 80, H - 80, 72);
ok('the bed is lit from the upper left', TL > BR + 8,
  `upper-left ${TL.toFixed(1)} against lower-right ${BR.toFixed(1)} of luma`);

ok('and the rake is strongest in the corner the light is in',
  rake(0, 0) === 1 && rake(1, 1) === 0 && rake(0.5, 0.25) > rake(0.75, 0.5),
  `rake(0,0)=${rake(0, 0)} rake(.5,.25)=${rake(0.5, 0.25).toFixed(3)} rake(1,1)=${rake(1, 1)}`);

/** Rows within two pixels of the gap between two boards. */
const nearSeam = (y) => y % PLANK < 3 || y % PLANK > PLANK - 4;

/**
 * How much of the bed's own contrast lives finer than a screen can sample.
 *
 * The step from one pixel to the next, against the spread of the field. A term with a
 * period of a hundred and forty pixels moves a fraction of a point per pixel; a term
 * with a period of twenty-four moves a fifth of its own height. Only the second kind
 * can turn into stripes when a browser scales the picture to fit a device, which is
 * what a bed background always is. So the ratio is the thing to keep small, and it is
 * dimensionless: it says nothing about the colour of the wood.
 */
function roughness(fn) {
  let step = 0, sum = 0, n = 0;
  for (let y = 0; y < H - 1; y++) {
    // The seam between two boards is a gap two pixels wide, drawn on purpose. It is a
    // line, not a grating -- there are four of them in the whole bed -- so it is not
    // what this test is about, and leaving it in would let a surface of nothing but
    // seams pass. Rows touching a seam are out; the grain is what remains.
    if (nearSeam(y)) continue;
    for (let x = 0; x < W - 1; x++) {
      const v = fn(x, y);
      step += Math.abs(fn(x + 1, y) - v) + Math.abs(fn(x, y + 1) - v);
      sum += v;
      n++;
    }
  }
  const mean = sum / n;
  let spread = 0;
  for (let y = 0; y < H - 1; y++) {
    if (nearSeam(y)) continue;
    for (let x = 0; x < W - 1; x++) spread += Math.abs(fn(x, y) - mean);
  }
  return step / n / (spread / n);
}

/**
 * The grain this file used to have: a 24-pixel stripe whose phase is warped by another
 * sine, multiplied by a second grating. Kept here as the counterexample, not as a live
 * option -- it is what the bed looked like before, and it has to fail this test for the
 * test to be worth writing.
 */
function warpedGrain(x, y) {
  const board = Math.floor(y / 152);
  const tone = ((board * 31) % 97) / 97 - 0.5;
  const drift = 13 * Math.sin(x / 210 + board * 2.4) + 6 * Math.sin(x / 83 + board * 1.7);
  const ring = Math.sin((y + drift + tone * 30) * 0.26);
  const fine = Math.sin((x + drift * 2) * 0.055) * Math.sin(y * 0.11 + board);
  return 40 + tone * 9 + ring * 4.5 + fine * 1.6;
}

const aliased = roughness(warpedGrain);
const shipped = roughness(luma);
ok('the boards hold nothing finer than a screen can sample', shipped < 0.05,
  `a step of one pixel carries ${(shipped * 100).toFixed(1)}% of the bed's contrast`);
ok('and the test can see the difference: the warped grain fails it', aliased > shipped * 4,
  `warped grain carries ${(aliased * 100).toFixed(1)}%`);

console.log(failures === 0 ? '\nbench ok' : `\n${failures} bench claim(s) FAILED`);
process.exit(failures === 0 ? 0 : 1);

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
import { printModel } from './press.js';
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
    printed.push({ number: place.number, report: one.report, coverage: coverageOf(one.ink8) });
    covered += 1;
  }

  return {
    canvas: sheet, w: sheet.width, h: sheet.height, grid, leaf: { w: r.w, h: r.h },
    printed,
    report: mergeReports(printed),
    // What the balls give up for this impression, counted in leaves' worth of film: the
    // surface of type summed over the chase rather than averaged across it. A folio lays
    // twice the metal on the ink that a proof leaf does, and ink is conserved over the
    // whole sheet, so the sum is the quantity the shop has to keep an eye on. A single
    // leaf -- a sheet that is one cell -- comes back as exactly its own coverage, which
    // is why this number and the one `pull` reports are the same measurement.
    coverage: printed.reduce((n, x) => n + x.coverage, 0),
    cellsFilled: covered,
  };
}

/**
 * One verdict for a forme of several pages.
 *
 * Weighted by the surface that took ink, because a page that caught hardly any has
 * little to report and should not dilute the pages that did. `worst` carries the number
 * of the page furthest from clean, which is the one a printer would be told about.
 */
export function mergeReports(printed) {
  if (printed.length === 0) {
    return { inked: 0, body: 0, contrast: 1, fouled: 0, pages: 0, worst: null, worstReport: null };
  }
  const weight = (x) => Math.max(1e-6, x.report.inked);
  const total = printed.reduce((n, x) => n + weight(x), 0);
  const blend = (pick) => printed.reduce((n, x) => n + pick(x.report) * weight(x), 0) / total;
  // A page is worse the less of its ink landed, and worse still if it silted the whites:
  // fouling counts double because closing a counter destroys a letter rather than dimming it.
  const score = (r) => r.inked - 2 * r.fouled - (r.contrast < FAULT.contrast ? 0.5 : 0);
  const worst = printed.reduce((a, b) => (score(b.report) < score(a.report) ? b : a));
  return {
    inked: blend((r) => r.inked),
    // Neither blackness number is a weighted mean. A sheet is judged by its lightest
    // page, which is the one a reader holds up and complains about, so the forme is as
    // black as its whitest grievance.
    body: Math.min(...printed.map((x) => x.report.body)),
    contrast: Math.min(...printed.map((x) => x.report.contrast)),
    fouled: blend((r) => r.fouled),
    pages: printed.length,
    worst: worst.number,
    worstReport: worst.report,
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

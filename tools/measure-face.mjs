/*
 * The fount on the sheet, measured rather than described.
 *
 *   nix develop --command node tools/measure-face.mjs
 *
 * `src/press.js` makes one quantitative claim about the face: that its hairlines are
 * far thinner than its stems, and that a width sits between the two at every body size
 * the interface offers -- which is what lets a short ink cost a page its hairlines and
 * nothing else. That claim used to be a table pasted into a comment, and it went stale
 * the week the sheet changed fount. So the table is produced here instead, off the
 * built page, in the same raster the press prints at.
 *
 * What is measured: a line of the page's own copy, drawn in the embedded face at the
 * print raster (PRINT_Q samples per layout pixel), thresholded to the type, and then
 * the inward distance transform of the ink -- the distance from every inked sample to
 * the nearest paper. Twice that distance is the width of the feature the sample sits
 * in, which is exactly the quantity `press.js` calls capacity.
 *
 * What is *not* claimed: that any of this is a property of ink. It is a property of
 * the face, and it is the reason the face was chosen.
 */
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { PRINT_Q } from '../src/forme.js';
import { PX_PER_POINT, MM_PER_CSS_INCH, PX_PER_CSS_INCH } from '../src/units.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pagePath = path.resolve(root, process.env.HTML_OUT ?? 'index.html');
const engineName = process.env.BROWSER ?? 'chromium';
// The body slider offers 7 to 26 point, so the table covers the range it offers.
const SIZES = [7, 10, 12, 18, 26];
// The print raster is what the press sees; this is what the *face* is, measured far
// enough above the print raster that a hairline is more than one sample wide.
const PROBE_Q = 8;

const entry = process.env.PLAYWRIGHT_ENTRY;
const specifier = entry ? (entry.startsWith('/') ? pathToFileURL(entry).href : entry) : 'playwright';
const pkg = await import(specifier);
const engine = pkg[engineName] ?? pkg.default?.[engineName];
if (engine === undefined) throw new Error(`${specifier} exposes no ${engineName}`);
const browser = await engine.launch({
  executablePath: process.env.BROWSER_PATH || undefined,
  args: engineName === 'chromium' ? ['--no-sandbox', '--disable-dev-shm-usage'] : [],
});
const page = await browser.newPage();
await page.goto(pathToFileURL(pagePath).href);
await page.waitForFunction(() => window.handpress !== undefined && !window.handpress.busy());

const widths = await page.evaluate(([sizes, qs, pxPerPoint]) => {
  const text = document.getElementById('copy').value.replace(/\s+/g, ' ').slice(0, 400);
  // A chamfer 3-4 pass: an integer approximation to the Euclidean distance, good to
  // about 12% and exact enough to tell a hairline from a stem.
  const inside = (ink, w, h) => {
    // Seeded on the paper, so that every value that moves is an inked sample measuring
    // how far it is from the edge: the inward transform. Seeded on the type instead --
    // which is the mistake this tool made first -- every inked sample stays nought and
    // the table comes out all zeros.
    const d = new Float64Array(w * h);
    for (let i = 0; i < ink.length; i++) d[i] = ink[i] > 127 ? 1e9 : 0;
    const relax = (a, b, cost) => { if (d[b] + cost < d[a]) d[a] = d[b] + cost; };
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (d[i] === 0) continue;
        if (x > 0) relax(i, i - 1, 3);
        if (y > 0) relax(i, i - w, 3);
        if (x > 0 && y > 0) relax(i, i - w - 1, 4);
        if (x < w - 1 && y > 0) relax(i, i - w + 1, 4);
      }
    }
    for (let y = h - 1; y >= 0; y--) {
      for (let x = w - 1; x >= 0; x--) {
        const i = y * w + x;
        if (d[i] === 0) continue;
        if (x < w - 1) relax(i, i + 1, 3);
        if (y < h - 1) relax(i, i + w, 3);
        if (x < w - 1 && y < h - 1) relax(i, i + w + 1, 4);
        if (x > 0 && y < h - 1) relax(i, i + w - 1, 4);
      }
    }
    return d;
  };

  return qs.flatMap((q) => sizes.map((pt) => {
    const c = document.createElement('canvas');
    const g = c.getContext('2d', { willReadFrequently: true });
    g.font = `${(pt * pxPerPoint * q).toFixed(2)}px "Handpress Roman","DejaVu Serif"`;
    const wide = Math.ceil(g.measureText(text).width) + 8;
    const tall = Math.ceil(pt * pxPerPoint * q * 1.6);
    c.width = wide; c.height = tall;
    g.fillStyle = '#000'; g.fillRect(0, 0, wide, tall);
    g.font = `${(pt * pxPerPoint * q).toFixed(2)}px "Handpress Roman","DejaVu Serif"`;
    g.fillStyle = '#fff'; g.textBaseline = 'alphabetic';
    g.fillText(text, 4, tall - tall * 0.35);
    const a = g.getImageData(0, 0, wide, tall).data;
    const ink = new Uint8Array(wide * tall);
    for (let i = 0; i < ink.length; i++) ink[i] = a[i * 4];
    const d = inside(ink, wide, tall);
    // Twice the distance to paper, measured at the *ridges*: a sample that is further
    // from the edge than its neighbours to the left and right sits on the spine of the
    // stroke it belongs to, and twice its distance is that stroke's width. Sampling the
    // ink instead of the ridges gives a pile of edge samples and a median that says
    // nothing about either a hairline or a stem.
    const w2 = [];
    for (let y = 0; y < tall; y++) {
      for (let x = 1; x < wide - 1; x++) {
        const i = y * wide + x;
        if (d[i] > 0 && d[i] >= d[i - 1] && d[i] > d[i + 1]) w2.push((2 * d[i]) / 3);
      }
    }
    w2.sort((x, y) => x - y);
    const at = (p) => w2[Math.floor(w2.length * p)];
    return { q, pt, p05: at(0.05), p50: at(0.5), p95: at(0.95), max: w2[w2.length - 1], ridges: w2.length };
  }));
}, [SIZES, [PRINT_Q, PROBE_Q], PX_PER_POINT]);

const mm = (samples, q) => (samples / q) * (MM_PER_CSS_INCH / PX_PER_CSS_INCH);
console.log(`stroke widths of the shipped face, at ${PRINT_Q} and ${PROBE_Q} samples per layout px`);
console.log('raster  pt   p05 (hairline)     p50              p95 (stem)        max');
for (const r of widths) {
  const cell = (x) => `${x.toFixed(1)} s  ${mm(x, r.q).toFixed(3)} mm`;
  console.log(`${String(r.q).padStart(6)} ${String(r.pt).padStart(2)}  ${cell(r.p05).padEnd(19)}${cell(r.p50).padEnd(17)}${cell(r.p95).padEnd(17)}${cell(r.max)}`);
}
await browser.close();
process.exit(0);

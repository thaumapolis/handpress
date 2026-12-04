/*
 * A printer's glass: the sheet's own pixels, one screen pixel to a print sample.
 *
 * WHY THIS EXISTS
 * The bed shows the whole sheet, which is the only way to judge a print, and the whole
 * sheet is smaller than the raster that made it. Measured at 1280 x 800 with the demo
 * setting: the press lays 982 samples across a leaf the bed draws 353 pixels wide. Every
 * screen pixel of the bed is therefore the average of 2.78 samples, and a hairline in
 * twelve-point type is 0.07 mm -- half a sample -- so it has no pixel of its own to live
 * in. No filter fixes that.
 *
 * What the filters do, measured on that source at that bed, on three paths: a single
 * `drawImage`, a stepped halving, and a box average of every sample a pixel covers (the
 * last is what `app.js`'s `blit` does now). The first two agree -- 0.03 of edge energy per
 * pixel -- because `imageSmoothingQuality: 'high'` is two-point bilinear and a halving
 * hands it the same two points again; they are one measurement, not two. The box is the
 * one that differs: bilinear arrives 0.438 of luma darker than the sheet and closes 17
 * word spaces on the way, the box 0.001 off. So the shrink is not innocent either, and
 * that is settled elsewhere; what it does *not* change is the reason this file exists.
 * A hairline half a sample wide has no pixel to live in at any ratio, and the honest
 * answer to that is not a better filter but a place where the samples are not collapsed.
 *
 * WHY EXACTLY ONE PIXEL PER SAMPLE
 * It is the one magnification with a definition behind it rather than a taste. Further out,
 * and the screen is averaging again -- which is what the bed is doing and what this is for.
 * So the glass does not have a zoom control: it has one setting, and the number it reports
 * is measured off the blit that put the sheet on the bed in the first place.
 *
 * ONE STEP FURTHER IN, AND WHY IT IS STILL NOT INVENTING ANYTHING
 * A fault is small: the silted white inside an `e` at twelve point is a handful of samples,
 * and a handful of screen pixels is not a thing a reader can settle. So `block` draws each
 * print sample as a `block` x `block` square of screen pixels instead of one. Nothing is
 * invented, because the copy is nearest neighbour at every `block`: the screen repeats the
 * sample it was given rather than mixing neighbours into edges the press did not leave --
 * which is the same argument the copy already makes at device scale, where a 2x screen has
 * always drawn each sample as a 2 x 2 block of device pixels. What changes is that the
 * steps are big enough to see, and the plate says so instead of quoting a shrink.
 *
 * It is reached from one place: tapping the ring the press draws round its complaint, where
 * the question on the screen is precisely "which handful of samples?". A glass raised any
 * other way is at one pixel per sample, and `block` is not a control.
 *
 * WHAT IT COSTS
 * Nothing drawn: the glass is a second `drawImage` out of the same canvas the bed is
 * already holding, at a fraction of its size.
 */

/** The glass's diameter in CSS px before the sheet's own size caps it. */
export const GLASS_DIAMETER = 216;

/**
 * Where a glass of `diameter` CSS px sits, and what it shows.
 *
 * `x`,`y` is the pointer in the sheet's own CSS box. The centre is kept inside that box,
 * which is the constraint that binds: the field the glass shows is `diameter` *samples*
 * wide, and a sample is smaller than a screen pixel on the bed, so a centre with room for
 * the glass always has room for its field.
 *
 * Returns the box to draw the glass at, the square of the source to copy, and what the
 * glass magnifies -- which is not a choice but the ratio the bed is already shrinking by.
 */
export function glassAt({ x, y, cssW, cssH, srcW, srcH, diameter = GLASS_DIAMETER, block = 1 }) {
  const d = Math.max(64, Math.min(diameter, cssW, cssH));
  // The brass ring stays on the paper. That is a constraint on the drawing of the glass, and
  // it is the reason a glass near an edge is not centred where the reader asked.
  const cx = Math.min(Math.max(x, d / 2), cssW - d / 2);
  const cy = Math.min(Math.max(y, d / 2), cssH - d / 2);
  // One print sample per `block` CSS pixels of glass, so the field is `d / block` samples on
  // a side -- capped by the raster itself, which is smaller than the glass only for a sheet
  // that is barely a leaf at all.
  const side = Math.max(1, Math.min(Math.round(d / block), srcW, srcH));
  // The field is centred on the point that was asked for, NOT on the ring's centre, and
  // clamped only against the raster. Those two are the same place everywhere except near the
  // edge of a leaf, where the ring has been held back: taking the field from `cx` there throws
  // the request away, and on a phone lying on its side -- a glass 142 px over a leaf 224 px
  // tall -- it throws away the fault the reader tapped the ring to be shown. A real linen
  // tester slid to a letter near the gutter still shows that letter, off centre, and so does
  // this; `cross` says where under the glass it landed.
  const ax = (x / cssW) * srcW;
  const ay = (y / cssH) * srcH;
  // Whole samples, so the copy lands on the glass's own pixel grid rather than astride it.
  const sx = Math.min(Math.max(Math.round(ax - side / 2), 0), srcW - side);
  const sy = Math.min(Math.max(Math.round(ay - side / 2), 0), srcH - side);
  return {
    css: { x: Math.round(cx - d / 2), y: Math.round(cy - d / 2), d },
    src: { x: sx, y: sy, side },
    // Times the sheet on the bed: the bed shows `cssW` pixels for `srcW` samples, and the
    // glass shows `block` pixels for one sample. Stated in samples rather than in `px`
    // because that is the fact a reader can check against the print.
    mag: (block * srcW) / cssW,
    // What the plate says. It is a chip standing on the foot of the bed, and at 844 x 390 --
    // a phone lying on its side -- that bed is 157 px wide, so the sentence that reads best on
    // a desktop (`1 print sample = 2 × 2 px`) arrived there as a pill wrapped over two lines with
    // the lens cutting through it. This is the shortest wording that is still a claim about the
    // sheet rather than a number: the same sentence at both magnifications, with the step the
    // ring took visible in it. The words behind it are in the onboarding and in the ring.
    said: `1 sample = ${block}×${block} px`,
    // The same claim with the words taken out, for the one place the sentence cannot go: a
    // lens called from the foot of the paper lies across the wood the plate stands on, and at
    // 1280 x 800 the clear band beside it is 71 px against a sentence 188 px long. See
    // `keepPlateClear` in `app.js`, which tries this before it gives the plate up.
    saidShort: `${block}×${block} px`,
    block,
    // Where the asked-for point lies inside the field, in samples from its top-left. Half the
    // field in the ordinary case; anything else means the ring was held back by the paper's
    // edge, and the crosshair has to say so rather than sit in the middle telling a story.
    cross: { x: ax - sx, y: ay - sy },
  };
}

/**
 * Copy the field into the glass.
 *
 * The canvas holds `d * q` device pixels for `d` CSS pixels, and the field is `d` samples,
 * so on a 1x screen the copy is 1:1 and exact and on a 2x or 3x screen every sample is
 * drawn as a whole block of device pixels. Nearest neighbour either way: a glass that
 * interpolated would be inventing edges at exactly the moment it claims to show the ones
 * the press left.
 */
export function drawGlass(canvas, source, at, q) {
  const backing = Math.max(1, Math.round(at.css.d * q));
  if (canvas.width !== backing || canvas.height !== backing) { canvas.width = backing; canvas.height = backing; }
  canvas.style.width = `${at.css.d}px`;
  canvas.style.height = `${at.css.d}px`;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, backing, backing);
  ctx.drawImage(source, at.src.x, at.src.y, at.src.side, at.src.side, 0, 0, backing, backing);
  // The crosshair of a linen tester, which is what this is: without it there is nothing
  // to aim a letter against, and the whole point is one letter at a time. It marks the point
  // that was asked for, which is the centre whenever the ring had room to be centred and is
  // not when the paper's edge held the ring back.
  // Whole device pixels. `fillRect` antialiases a fractional rect even with
  // `imageSmoothingEnabled` off, and the old arithmetic put the hairline at `px - 0.5 * q`:
  // one CSS pixel of aim spread over two columns at half coverage, which is why it read as two
  // stray ticks rather than as an instrument. The same rounding that stops the blur keeps the
  // mark honest to within half a device pixel of the point it claims.
  const px = (at.cross.x * backing) / at.src.side;
  const py = (at.cross.y * backing) / at.src.side;
  const t = Math.max(1, Math.round(q));
  const hx = Math.round(px) - Math.round(t / 2);
  const hy = Math.round(py) - Math.round(t / 2);
  const arm = Math.max(12, Math.round(backing * 0.16));
  const gap = Math.max(3, Math.round(backing * 0.02));
  // Difference rather than a colour. The hairline spends its life running out of the paper and
  // into a letter, and any one colour is invisible on whichever of the two it is darkest
  // against: the copper this was drew over black ink and vanished, which is precisely the
  // place a reader needs an aim. Against white it subtracts, so it sits dark on the sheet and
  // pale inside the ink, and the point it marks is legible on both.
  ctx.save();
  ctx.globalCompositeOperation = 'difference';
  ctx.fillStyle = 'rgba(255,255,255,.88)';
  ctx.fillRect(hx, hy - arm - gap, t, arm);
  ctx.fillRect(hx, hy + gap, t, arm);
  ctx.fillRect(hx - arm - gap, hy, arm, t);
  ctx.fillRect(hx + gap, hy, arm, t);
  ctx.restore();
}

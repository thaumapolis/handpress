/*
 * A printer's glass: the sheet's own pixels, one screen pixel to a print sample.
 *
 * WHY THIS EXISTS
 * The bed shows the whole sheet, which is the only way to judge a print, and the whole
 * sheet is smaller than the raster that made it. Measured at 1280 x 800 with the demo
 * setting: the press lays 982 samples across a leaf the bed draws 353 pixels wide. Every
 * screen pixel of the bed is therefore the average of 2.78 samples, and a hairline in
 * twelve-point type is 0.07 mm -- half a sample -- so it has no pixel of its own to live
 * in. No filter fixes that. Measured on the same source through the same two paths: a
 * single `drawImage` and a stepped halving agree to 0.03 of edge energy per pixel and to
 * 0.0 of mean luma, because Chromium's `imageSmoothingQuality: 'high'` is already doing
 * the box filter properly. The loss is information, not resampling, and the only honest
 * answer is to stop averaging: to put the reader somewhere the samples are not collapsed.
 *
 * WHY EXACTLY ONE PIXEL PER SAMPLE
 * It is the one magnification with a definition behind it rather than a taste. Closer, and
 * the screen invents pixels the press never laid; further, and it is averaging again --
 * which is what the bed is doing and what this is for. So the glass does not have a zoom
 * control: it has one setting, and the number it reports is measured off the blit that put
 * the sheet on the bed in the first place.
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
export function glassAt({ x, y, cssW, cssH, srcW, srcH, diameter = GLASS_DIAMETER }) {
  const d = Math.max(64, Math.min(diameter, cssW, cssH));
  const cx = Math.min(Math.max(x, d / 2), cssW - d / 2);
  const cy = Math.min(Math.max(y, d / 2), cssH - d / 2);
  // One print sample per CSS pixel of glass, so the field is `d` samples on a side --
  // capped by the raster itself, which is smaller than the glass only for a sheet that is
  // barely a leaf at all.
  const side = Math.max(1, Math.min(Math.round(d), srcW, srcH));
  // Whole samples, so the copy lands on the glass's own pixel grid rather than astride it.
  const sx = Math.min(Math.max(Math.round((cx / cssW) * srcW - side / 2), 0), srcW - side);
  const sy = Math.min(Math.max(Math.round((cy / cssH) * srcH - side / 2), 0), srcH - side);
  return {
    css: { x: Math.round(cx - d / 2), y: Math.round(cy - d / 2), d },
    src: { x: sx, y: sy, side },
    // Times the sheet on the bed: the bed shows `cssW` pixels for `srcW` samples, and the
    // glass shows one pixel for one sample. Stated in samples rather than in `px` because
    // that is the fact a reader can check against the print.
    mag: srcW / cssW,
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
  // to aim a letter against, and the whole point is one letter at a time.
  const c = backing / 2;
  const arm = Math.max(6, Math.round(backing * 0.055));
  const gap = Math.max(3, Math.round(backing * 0.028));
  ctx.fillStyle = 'rgba(196,124,64,.5)';
  ctx.fillRect(c - 0.5 * q, c - arm - gap, q, arm);
  ctx.fillRect(c - 0.5 * q, c + gap, q, arm);
  ctx.fillRect(c - arm - gap, c - 0.5 * q, arm, q);
  ctx.fillRect(c + gap, c - 0.5 * q, arm, q);
}

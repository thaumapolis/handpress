/*
 * The units a compositor actually uses, and the only place they are defined.
 *
 * Type is not measured in pixels. It is measured in points, twelve to a pica, and
 * the point since 1785 has been 1/72.27 of an inch (Fournier's, adopted and refined
 * by Didot, standardised in America as 0.376065 mm). Pixels are a screen convention
 * invented two centuries later. Keeping the arithmetic in the historical units and
 * converting once, at the last moment, is what lets the page say "this line is 24
 * picas wide" and mean it -- and what makes a line set at 12 pt on 14 pt leading the
 * thing a printer would recognise rather than a rounded fraction.
 *
 * The conversion is exact by construction: one point is exactly 0.376065 mm, and one
 * CSS inch is exactly 96 px. Everything else follows.
 */

export const MM_PER_POINT = 0.376065;
export const PX_PER_CSS_INCH = 96;
export const MM_PER_CSS_INCH = 25.4;

/*
 * CSS px in one typographic point: 96 px/in x 0.376065 mm/pt / 25.4 mm/in
 * = 36.102 / 25.4 = 1.4213 px.
 *
 * That is a Didot point, which is a little over six per cent bigger than the two
 * points a screen is built on: the Anglo-American printing point of 1/72.27 of an
 * English inch (0.35146 mm) and PostScript's 1/72 inch (0.35278 mm). A twelve-point
 * body is therefore 17.06 px here and 16 px in a browser setting its `pt` unit by
 * PostScript. The difference is small and real: type set on the Continent was
 * measurably bigger than the same number ordered in London.
 */
export const PX_PER_POINT = (PX_PER_CSS_INCH * MM_PER_POINT) / MM_PER_CSS_INCH;

export const POINTS_PER_PICA = 12;

export const pointsToPx = (pt) => pt * PX_PER_POINT;
export const picasToPx = (line) => line * POINTS_PER_PICA * PX_PER_POINT;
export const pxToPicas = (px) => px / (POINTS_PER_PICA * PX_PER_POINT);

/**
 * How a line of type is described: the body it is cast on, and the distance from one
 * baseline to the next. "12 on 14" is twelve-point type with two points of lead
 * between the lines; "12 on solid" has none. Leading is therefore an *addition* in
 * points, never a ratio, because that is what was physically inserted between the
 * lines -- a strip of lead, which is where the word comes from.
 */
export const leadingPx = (sizePt, leadPt) => pointsToPx(sizePt + leadPt);

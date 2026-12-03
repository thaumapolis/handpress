/*
 * What the ink model has to do, on regions invented to isolate each behaviour.
 *
 * The model's claim (press.js) is that a handful of documented printer's effects
 * follow from three mechanisms -- an offset by a distance, a capacity that comes from
 * the same field read inwards, and a threshold -- rather than being painted in one by
 * one. So each test here feeds in a synthetic forme and asks for one effect. A failure
 * means an effect stopped following from the mechanism, which is the only way this
 * file can catch the model quietly turning back into special cases.
 *
 * Shapes are given in raster pixels at the raster the press actually prints at
 * (forme.PRINT_Q, two samples per layout pixel), with `s` set to match. At 1:1 a
 * hairline is one sample wide and the whole exercise degenerates into antialiasing.
 */
import { printModel, printSheet, distanceField, counterMask, audit, faultWhere, ghostAudit, bodyCover, depositContrast, paperField, laid01, chain01, LAYED_MM, CHAIN_MM, PX_PER_MM, DEFAULTS, READABLE, SEEABLE, SOIL, relativeLuminance } from '../src/press.js';
import { SHOP } from '../src/shop.js';
import { FAULT, isSetOff } from '../src/grade.js';
import { dilateMax, drawFurniture } from '../src/forme.js';
import { mergeReports } from '../src/sheet.js';

let failed = 0;
const ok = (name, cond, detail = '') => {
  console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${name}${detail ? `  ${detail}` : ''}`);
  if (!cond) failed++;
};

const S = 2, W = 480, H = 120;
const INK = 255;
const forme = new Uint8Array(W * H);
const rect = (x0, y0, x1, y1) => {
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) forme[y * W + x] = INK;
};
// Three of each, not one. The film's own grain is spatial, so a single stem against
// a single hairline measures which side of a noise cell they happened to fall on;
// three of each averages that away and leaves the mechanism.
for (const x of [20, 44, 68]) rect(x, 10, x + 16, 110);      // stems, 16 samples: 8 layout px
for (const x of [100, 108, 116]) rect(x, 10, x + 2, 110);    // hairlines, 2 samples
// The pair the shipped face really offers at 12 pt is one sample against eight
// (0.07 mm and 0.40 mm -- see tools/measure-face.mjs). Four times that pair is used
// here because a one-sample hairline is a rounding test, not an ink test; what is
// asserted is the *ordering* the widths imply, which is scale-free.
rect(150, 5, 177, 20); rect(150, 100, 177, 115);             // caps above and below...
rect(150, 20, 162, 100); rect(165, 20, 177, 100);            // ...and two jaws: 3 of white, shut in

const STEMS = [[24, 32], [48, 56], [72, 80]];
const HAIRS = [101, 109, 117];
const inStems = (x) => STEMS.some(([a, b]) => x >= a && x < b);
const isStem = (x, y) => inStems(x) && y >= 16 && y < 104;
const isHair = (x, y) => HAIRS.includes(x) && y >= 16 && y < 104;
const isCounter = (x, y) => x >= 162 && x < 165 && y >= 30 && y < 90;
// The bite belongs to the verso, and the verso is mirrored: the first stem runs x 20..35,
// so from the back the printed block runs from W - 1 - 35 = 444 to W - 1 - 20 = 459 and
// the shoulder the type stretched is the three samples of paper outside each edge. Both
// windows are paper on the *front* too -- 443 mirrors 36 and 460 mirrors 19, and neither
// is inside a stem -- so the ink in them is identical and only the slope can tell them apart.
const litShoulder = (x, y) => x >= 441 && x < 444 && y >= 20 && y < 100;
const shadowShoulder = (x, y) => x >= 460 && x < 463 && y >= 20 && y < 100;
// Paper whose mirror is paper too: x 339..359 reflects the clean channel between the
// hairlines and the jaws, so anything found here is show-through and nothing else.
const isFarPaper = (x, y) => x >= 339 && x < 360 && y >= 15 && y < 105;
const isGhost = (x, y) => x >= 204 && x < 208 && y >= 30 && y < 90;

const pull = (over = {}) => {
  const model = printModel({ ...DEFAULTS, ...over });
  const dist = distanceField(forme, W, H, (v) => v > INK / 2);
  const thickness = distanceField(forme, W, H, (v) => v <= INK / 2);
  const supply = dilateMax(thickness, W, H, 3);
  return { model, dist, supply, out: printSheet({ dist, supply, s: S, w: W, h: H, model }) };
};
const mean = (cover, test) => {
  let n = 0, sum = 0;
  for (let i = 0; i < cover.length; i++) if (test(i % W, (i / W) | 0)) { n++; sum += cover[i]; }
  return n ? sum / n : 0;
};
const fraction = (cover, test, thr) => {
  let n = 0, hit = 0;
  for (let i = 0; i < cover.length; i++) if (test(i % W, (i / W) | 0)) { n++; if (cover[i] > thr) hit++; }
  return n ? hit / n : 0;
};
// How much of a set of features reads at all: the share of their samples that took
// enough ink to be a mark, averaged over the features. 0.45 is where a patch of ink
// stops being a smudge and starts being a stroke.
const reads = (cover, xs, width) => {
  let sum = 0;
  for (const a of xs) {
    let n = 0, hit = 0;
    for (let y = 16; y < 104; y++) for (let x = a; x < a + width; x++) { n++; if (cover[y * W + x] > 0.45) hit++; }
    sum += hit / n;
  }
  return sum / xs.length;
};
/** The mean of one channel over a region, in units of 0..255 -- the units a picture is in. */
const luma = (rgba, test) => {
  let n = 0, sum = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    const k = i / 4;
    if (test(k % W, (k / W) | 0)) { n++; sum += rgba[i]; }
  }
  return n ? sum / n : 0;
};

const darkness = (rgba, test) => {
  let n = 0, sum = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    const k = i / 4;
    if (test(k % W, (k / W) | 0)) { n++; sum += (255 - rgba[i]) / 255; }
  }
  return n ? sum / n : 0;
};

const good = pull();
ok('a decent film prints solid', mean(good.out.cover, isStem) > 0.85, mean(good.out.cover, isStem).toFixed(3));
ok('a hairline survives a decent film', mean(good.out.cover, isHair) > 0.55, mean(good.out.cover, isHair).toFixed(3));
ok('a counter stays open on a decent film', mean(good.out.cover, isCounter) < 0.05, mean(good.out.cover, isCounter).toFixed(3));
ok('paper far from the type is untouched', mean(good.out.cover, isFarPaper) === 0);

{
  // Short ink: the film stops being continuous, so the print breaks -- and breaks
  // where there is least of it. This is the capacity mechanism, and the one the
  // interface warns about, so it has to be a *differential* and not a dimmer.
  const short = pull({ ink: 0.1, pressure: 0.5, damp: 0.25 });
  const stem = mean(short.out.cover, isStem), hair = mean(short.out.cover, isHair);
  ok('short ink prints less than a full one', stem < mean(good.out.cover, isStem) - 0.1, `${stem.toFixed(2)} vs ${mean(good.out.cover, isStem).toFixed(2)}`);
  // Mean blackness is the wrong question at this end: a print this broken is mostly
  // holes whatever the feature. What a reader notices is that the hairline stops
  // reading -- so ask how much of each feature took ink at all.
  ok('short ink punishes the hairline harder than the stem',
    reads(short.out.cover, HAIRS, 2) < reads(short.out.cover, STEMS.map(([a]) => a), 16) * 0.72,
    `hairlines ${reads(short.out.cover, HAIRS, 2).toFixed(2)} read against stems ${reads(short.out.cover, STEMS.map(([a]) => a), 16).toFixed(2)}`);
  ok('a full charge puts them back in proportion',
    mean(good.out.cover, isHair) / mean(good.out.cover, isStem) > 0.65);
  ok('the same pixel asked twice gives the same answer',
    printSheet({ dist: short.dist, supply: short.supply, s: S, w: W, h: H, model: short.model }).cover.join(',')
      === short.out.cover.join(','));
}

{
  // Over-ink: the film travels, and a counter narrow enough closes. A blur could
  // fake the fattening; only an offset closes a hole without greying the stems.
  const wet = pull({ ink: 1, damp: 1, pressure: 0.7 });
  const stiff = pull({ ink: 0.2, damp: 0.02, pressure: 0.7 });
  ok('travel closes a counter that was open', mean(wet.out.cover, isCounter) > 0.5, mean(wet.out.cover, isCounter).toFixed(3));
  ok('a stiff film leaves it open', mean(stiff.out.cover, isCounter) < 0.05);
  ok('the stem stays black while the film travels', mean(wet.out.cover, isStem) > 0.9, mean(wet.out.cover, isStem).toFixed(3));
  ok('a hairline thickens rather than washing out', mean(wet.out.cover, isHair) > 0.85, mean(wet.out.cover, isHair).toFixed(3));
  ok('fattening is measurable: ink has landed past the edge the type is set to',
    fraction(wet.out.cover, (x, y) => x >= 36 && x < 38 && y >= 20 && y < 100, 0.5) > 0.6,
    fraction(wet.out.cover, (x, y) => x >= 36 && x < 38 && y >= 20 && y < 100, 0.5).toFixed(2));
}

{
  // Travel is a length, not a proportion, and it is bounded: ink does not run.
  const travel = (ink, damp) => printModel({ ...DEFAULTS, ink, damp }).travel;
  const mm = (px) => px * (25.4 / 96);
  ok('travel stays under a third of a millimetre at the limit', mm(travel(1, 1)) < 0.33, `${mm(travel(1, 1)).toFixed(2)} mm`);
  ok('travel rises with ink', travel(0.9, 0.5) > travel(0.5, 0.5) && travel(0.5, 0.5) > travel(0.2, 0.5));
  ok('travel rises with damp', travel(0.6, 0.9) > travel(0.6, 0.1));
  ok('a layout pixel is a ninety-sixth of an inch', Math.abs(PX_PER_MM * (25.4 / 96) - 1) < 1e-9);
}

{
  // Monotonicity: a control that can go either way is a control nobody can steer.
  const meanAt = (over) => mean(pull(over).out.cover, isStem);
  const inks = [0, 0.2, 0.4, 0.6, 0.8, 1].map((ink) => meanAt({ ink }));
  ok('more ink never prints lighter', inks.every((v, i) => i === 0 || v >= inks[i - 1] - 1e-9), inks.map((v) => v.toFixed(2)).join(' '));
  const ps = [0, 0.25, 0.5, 0.75, 1].map((pressure) => printModel({ ...DEFAULTS, pressure }));
  ok('more pressure never bites less', ps.every((m, i) => i === 0 || m.bite >= ps[i - 1].bite));
  ok('more pressure never prints lighter', ps.every((m, i) => i === 0 || m.density >= ps[i - 1].density));
  const worn = [0, 0.3, 0.7, 1].map((wear) => printModel({ ...DEFAULTS, wear }));
  ok('a worn face never prints blacker', worn.every((m, i) => i === 0 || m.density <= worn[i - 1].density));
  ok('a worn face raises the threshold', worn.every((m, i) => i === 0 || m.threshold >= worn[i - 1].threshold));
  ok('wear is a slow burn: forty pulls cost something, but do not spoil the fount',
    printModel({ ...DEFAULTS, wear: 0.25 }).threshold > printModel(DEFAULTS).threshold + 0.02
      && printModel({ ...DEFAULTS, wear: 0.25 }).density > 0.8);
}

{
  // The bite belongs to the back of the sheet, and only there -- and the claim the readout
  // puts a word on ("a ridge to read", "biting through") is a *direction*: one light from
  // the upper left, so one flank of every letter lightens while the other darkens. Both
  // shoulders are paper on either face, so this cannot be had from show-through, and it is
  // not a mean, which the shading conserves by construction.
  const heavy = pull({ pressure: 1, damp: 0.5 });
  const bare = pull({ pressure: 0, damp: 0.5 });
  const mid = pull({ pressure: 0.5, damp: 0.5 });
  const rise = luma(heavy.out.verso, litShoulder) - luma(bare.out.verso, litShoulder);
  const fall = luma(heavy.out.verso, shadowShoulder) - luma(bare.out.verso, shadowShoulder);
  const fallMid = luma(mid.out.verso, shadowShoulder) - luma(bare.out.verso, shadowShoulder);
  ok('the bite lights the flank turned to the light and shadows the one turned away',
    rise > 2 && fall < -6,
    `${rise.toFixed(1)} up on the lit shoulder, ${fall.toFixed(1)} on the shadowed one`);
  ok('and half a screw lays a quarter of the shadow, which is what a kissed sheet is',
    fallMid / fall > 0.15 && fallMid / fall < 0.35,
    `${fallMid.toFixed(1)} against ${fall.toFixed(1)}, so ${(100 * fallMid / fall).toFixed(0)}% at half the screw`);
  // A ridge is a shoulder and not a rule. The fall has to be spread over the three samples
  // the model says the sheet is stretched across, because all of it on one sample is an
  // outline drawn round the type. Measured as the share the steepest sample carries: a
  // shoulder cut short at one column -- which is what this was while the far-field skip
  // truncated the skirt at the ink's own reach -- puts the whole fall on one and reads 1.00.
  const col = (rgba, x) => luma(rgba, (px, y) => px === x && y >= 20 && y < 100);
  const steps = [460, 461, 462].map((x) => Math.abs(col(heavy.out.verso, x) - col(bare.out.verso, x)));
  const share = Math.max(...steps) / steps.reduce((a, b) => a + b, 0);
  ok('and the fall is spread over the shoulder rather than drawn on one sample',
    share < 0.6, `the steepest sample carries ${(100 * share).toFixed(0)}% of it`);
  // White is the top of the scale and laid paper starts near it, so a highlight asked for
  // more than the sheet has left clips -- and a clipped shoulder is the white line this
  // drawing exists not to be. Zero is the only acceptable answer.
  let atWhite = 0;
  for (let i = 0; i < heavy.out.verso.length; i += 4) if (heavy.out.verso[i] >= 255) atWhite++;
  ok('and no highlight is laid down at flat white', atWhite === 0, `${atWhite} verso samples at 255`);
  ok('and the front of the sheet is the same sheet either way',
    darkness(heavy.out.recto, isFarPaper) === darkness(bare.out.recto, isFarPaper));
}

{
  // Set-off: a wet sheet gives ink to whatever lies on it, mirrored.
  const ghost = new Float32Array(W * H);
  for (let y = 30; y < 90; y++) for (let x = 204; x < 208; x++) ghost[y * W + x] = 0.5;
  const marked = printSheet({ dist: good.dist, width: good.width, s: S, w: W, h: H, model: good.model, ghost });
  ok('set-off marks paper the type never touched', mean(marked.cover, isGhost) > 0.3, mean(marked.cover, isGhost).toFixed(3));
  ok('and only where the wet sheet lay', mean(marked.cover, isFarPaper) < mean(marked.cover, isGhost));
  ok('without a wet neighbour that paper stays clean', mean(good.out.cover, isFarPaper) === 0);
  ok('set-off is worst wet and heavy',
    printModel({ ...DEFAULTS, ink: 1, damp: 1 }).setOff > printModel({ ...DEFAULTS, ink: 0.5, damp: 0.1 }).setOff);
}

{
  // A ghost is a fault when it marks the sheet, which is not the same question as whether
  // it is legible as type. Counting only the peak let the shop's own defaults print a
  // mirror image of the page across the white and grade the result clean while the line
  // under the bed described the ghost -- `observed` 2026-12-02, `grade.js` `isSetOff`.
  // Second sheet of a quick pair, on the forme this file already prints.
  const quickPair = (ink, damp) => {
    const model = printModel({ ink, pressure: 0.5, damp, wear: 0 });
    const first = printSheet({ dist: good.dist, s: S, w: W, h: H, model });
    const prev = Uint8Array.from(first.cover, (v) => Math.round(v * 255));
    const ghost = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      ghost[y * W + x] = (prev[y * W + (W - 1 - x)] / 255) * model.setOff;
    }
    const second = printSheet({ dist: good.dist, s: S, w: W, h: H, model, ghost });
    return ghostAudit({ ghost, cover: second.cover, own: second.own, ink8: forme, density: model.density });
  };

  const shopDefault = quickPair(DEFAULTS.ink, DEFAULTS.damp);
  const thinFilm = quickPair(0.3, DEFAULTS.damp);

  ok('at the shop\u2019s own settings a quick second sheet greys the open paper past the send-back line',
    shopDefault.paper > FAULT.soiled && !(shopDefault.peak > READABLE),
    `paper ${shopDefault.paper.toFixed(3)} against ${FAULT.soiled}, peaking ${shopDefault.peak.toFixed(3)} against ${READABLE}`);
  ok('so the sheet is a fault even though the peak never reaches READABLE',
    isSetOff({ ghostPeak: shopDefault.peak, ghostPaper: shopDefault.paper }),
    `peak ${shopDefault.peak.toFixed(3)}, paper ${shopDefault.paper.toFixed(3)}`);
  ok('a thin film keeps the ghost on the sheet without greying the paper back',
    thinFilm.paper <= FAULT.soiled, `paper ${thinFilm.paper.toFixed(3)}`);
  ok('and that sheet is not a fault, which is the band the line under the bed speaks for',
    !isSetOff({ ghostPeak: thinFilm.peak, ghostPaper: thinFilm.paper }),
    `peak ${thinFilm.peak.toFixed(3)} (said above ${SEEABLE}), paper ${thinFilm.paper.toFixed(3)}`);
  ok('a pull with no wet sheet under it carries no ghost at all',
    ghostAudit({ ghost: null, cover: good.out.cover, own: good.out.cover, ink8: forme,
      density: good.model.density }).paper === 0);
}

{
  // The audit answers for the forme, not for whatever sheet the forme happened to be
  // printed onto. A ghost laid across the type is ink the sheet below gave up: the
  // picture must show it and the numbers must not credit it, or a starved press reads
  // as adequate whenever it prints onto damp paper. Measured in the page before this
  // was fixed: a forme at 0.12 reported 70% of its surface landed under a wet sheet
  // and 63% on a dry one, which is the difference between telling a printer to ink up
  // and telling them they are fine.
  const starving = pull({ ink: 0.12, pressure: 0.5, damp: 0.35 });
  const onType = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) if (starving.dist[i] === 0) onType[i] = 0.9;
  const wet = printSheet({ dist: starving.dist, supply: starving.supply, s: S, w: W, h: H, model: starving.model, ghost: onType });
  const counters = counterMask(forme, W, H).mask;
  const fromFilm = audit({ cover: wet.own, ink8: forme, counters });
  const fromSheet = audit({ cover: wet.cover, ink8: forme, counters });
  const dry = audit({ cover: starving.out.cover, ink8: forme, counters });
  ok('a ghost laid across the type is not counted as this forme\u2019s ink',
    fromFilm.inked === dry.inked && fromSheet.inked > fromFilm.inked,
    `${(dry.inked * 100).toFixed(0)}% from the film against ${(fromSheet.inked * 100).toFixed(0)}% off the composite`);
  ok('and the sheet still carries the ghost it was printed onto',
    mean(wet.cover, isStem) > mean(starving.out.cover, isStem) + 0.1,
    `stems ${mean(starving.out.cover, isStem).toFixed(2)} dry, ${mean(wet.cover, isStem).toFixed(2)} over a wet sheet`);
}

{
  // "Fouled" only means something if the mask knows a closed white from an open one.
  const ring = new Uint8Array(W * H);
  for (let y = 20; y < 60; y++) for (let x = 170; x < 220; x++) ring[y * W + x] = INK;
  for (let y = 30; y < 50; y++) for (let x = 180; x < 210; x++) ring[y * W + x] = 0;
  const c = counterMask(ring, W, H);
  const inHole = (x, y) => x >= 185 && x < 205 && y >= 35 && y < 45;
  ok('white shut inside a ring is a counter',
    c.mask.filter((v, i) => v === 1 && inHole(i % W, (i / W) | 0)).length === 200);
  ok('and the count is the hole, not the sheet', c.area === 30 * 20, `${c.area} vs ${30 * 20}`);
  ok('a solid block holds no white', counterMask(new Uint8Array(W * H).fill(INK), W, H).area === 0);
  const cShape = new Uint8Array(W * H);
  for (let y = 20; y < 60; y++) for (let x = 170; x < 220; x++) cShape[y * W + x] = INK;
  for (let y = 30; y < 50; y++) for (let x = 180; x < 225; x++) cShape[y * W + x] = 0; // open to the right
  ok('white open to the paper is not a counter', counterMask(cShape, W, H).area === 0, `${counterMask(cShape, W, H).area}`);
}

{
  const clean = audit({ cover: good.out.cover, ink8: forme, counters: counterMask(forme, W, H).mask });
  ok('the audit sees the inked area it was shown', clean.inkArea > 2000, `${clean.inkArea}`);
  ok('a clean sheet reports nothing fouled', clean.fouled < 0.02, `${clean.fouled.toFixed(3)}`);
  const wet = pull({ ink: 1, damp: 1, pressure: 0.7 });
  const fouled = audit({ cover: wet.out.cover, ink8: forme, counters: counterMask(forme, W, H).mask });
  ok('a silted sheet reports itself fouled', fouled.fouled > 0.5, `${fouled.fouled.toFixed(2)}`);
  ok('an empty forme reports zero without dividing by it',
    audit({ cover: new Float32Array(4), ink8: new Uint8Array(4), counters: new Uint8Array(4) }).inked === 0);
}

{
  // Where the fault is, not only how much of it there is. The marker the bed draws comes
  // out of these boxes, so a box that does not sit on the fault it names is worse than no
  // box at all: it teaches the reader to look at the wrong letters.
  const counters = counterMask(forme, W, H).mask;
  const silted = pull({ ink: 1, damp: 1, pressure: 0.7 });
  const starved = pull({ ink: 0.12 });
  const isFoul = (cover) => (i) => counters[i] === 1 && cover[i] > 0.3;
  const isShort = (cover) => (i) => forme[i] > INK / 2 && cover[i] <= READABLE;
  const countIn = (cover, test, box) => {
    if (box === null) return 0;
    const [bx, by, bw, bh] = box;
    let n = 0;
    for (let y = by; y < by + bh; y++) {
      for (let x = bx; x < bx + bw; x++) if (test(y * W + x)) n++;
    }
    return n;
  };
  const countAll = (cover, test) => {
    let n = 0;
    for (let i = 0; i < cover.length; i++) if (test(i)) n++;
    return n;
  };
  // The grid the pointing uses, rebuilt here independently: a box is honest when it holds
  // as much of the fault as the busiest cell of that grid does, and no more of the sheet
  // than the fault itself needs.
  const COLS = 16;
  const ROWS = Math.round((COLS * H) / W);
  const busiest = (cover, test) => {
    let top = 0;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        let n = 0;
        const x0 = Math.floor((c * W) / COLS), x1 = Math.ceil(((c + 1) * W) / COLS);
        const y0 = Math.floor((r * H) / ROWS), y1 = Math.ceil(((r + 1) * H) / ROWS);
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (test(y * W + x)) n++;
        if (n > top) top = n;
      }
    }
    return top;
  };

  const foulBox = faultWhere({ cover: silted.out.cover, ink8: forme, counters, w: W, h: H }).fouled;
  const foulTest = isFoul(silted.out.cover);
  ok('a silted sheet can be pointed at', foulBox !== null);
  ok('and the box holds as much of the fouling as the busiest cell of the grid does',
    countIn(silted.out.cover, foulTest, foulBox) === busiest(silted.out.cover, foulTest),
    `${countIn(silted.out.cover, foulTest, foulBox)} of ${countAll(silted.out.cover, foulTest)} in the box`);
  ok('and it is the fault, not the page', foulBox !== null && foulBox[2] * foulBox[3] < 0.25 * W * H,
    foulBox === null ? 'null' : `${foulBox[2]}x${foulBox[3]} of ${W}x${H}`);
  ok('the counter it names is one the type shuts in',
    foulBox !== null && isCounter(foulBox[0] + (foulBox[2] >> 1), foulBox[1] + (foulBox[3] >> 1)),
    foulBox === null ? 'null' : `centre ${foulBox[0] + (foulBox[2] >> 1)},${foulBox[1] + (foulBox[3] >> 1)}`);

  const shortBox = faultWhere({ cover: starved.out.cover, ink8: forme, counters, w: W, h: H }).short;
  const shortTest = isShort(starved.out.cover);
  ok('a starved sheet can be pointed at too', shortBox !== null && countAll(starved.out.cover, shortTest) > 0,
    `${countAll(starved.out.cover, shortTest)} short samples`);
  ok('and its box holds the whole of the busiest cell\u2019s shortfall',
    countIn(starved.out.cover, shortTest, shortBox) === busiest(starved.out.cover, shortTest),
    `${countIn(starved.out.cover, shortTest, shortBox)} of ${countAll(starved.out.cover, shortTest)}`);
  ok('a sheet with no short sample has no short box, which is the difference between a null and a lie',
    countAll(silted.out.cover, isShort(silted.out.cover)) === 0
      && faultWhere({ cover: silted.out.cover, ink8: forme, counters, w: W, h: H }).short === null);

  const empty = faultWhere({ cover: new Float32Array(4), ink8: new Uint8Array(4), counters: null, w: 2, h: 2 });
  ok('a leaf with no counters and no ink answers null twice',
    empty.short === null && empty.fouled === null, JSON.stringify(empty));
}

{
  // The boxes are per leaf, and a forme is several leaves laid out and some of them turned
  // half round. The marker is drawn in the sheet's samples, so the fold has to be applied
  // exactly once and in the right direction.
  const leaf = { w: 200, h: 100 };
  const box = [10, 20, 30, 40];
  const page = (col, row, turn) => [{
    number: 1, coverage: 0.1, col, row, turn,
    report: { inked: 1, body: 0.9, contrast: 20, fouled: 0.5, soiled: 0, where: { short: box, fouled: box } },
  }];
  const merged = (col, row, turn) => mergeReports(page(col, row, turn), leaf).where.fouled;
  ok('an upright page keeps its box and moves to its cell',
    merged(1, 1, 0).join() === (200 + 10) + ',' + (100 + 20) + ',30,40', merged(1, 1, 0).join());
  ok('a half-round page carries its fault half round with it',
    merged(0, 0, 180).join() === (200 - 10 - 30) + ',' + (100 - 20 - 40) + ',30,40', merged(0, 0, 180).join());
  ok('and the same size of box either way, because the fault did not change shape',
    merged(0, 0, 180)[2] === box[2] && merged(0, 0, 180)[3] === box[3]);
  ok('a forme with no leaf geometry gives no box rather than a wrong one',
    mergeReports(page(0, 0, 0), undefined).where.fouled === null);
}

{
  // How black the sheet is, measured as the mark against the paper it lies on.
  //
  // The bar is WCAG 2.1's minimum contrast for body text, and the property that made it
  // worth switching to is that it is a ratio: measured against a *level* of blackness,
  // the same starving film was a fault at 12 point and not a fault at 14, because a
  // bigger face covers more samples with the same deposit and the level never moved. The
  // size-independence itself belongs to the shipped face and is asserted in the browser
  // check; what is pinned here is that the quantity behaves -- monotone in the film,
  // paper against itself where there is no ink, and crossing the bar between a charged
  // ball and a dry one on a broad stem, which is the one place a page can be grey
  // without being holey.
  ok('blackness rises with the film and nowhere falls',
    depositContrast(0.9) > depositContrast(0.6) && depositContrast(0.6) > depositContrast(0.3)
    && depositContrast(0.3) > depositContrast(0),
    `0.9 ${depositContrast(0.9).toFixed(1)}:1, 0.6 ${depositContrast(0.6).toFixed(1)}:1, 0.3 ${depositContrast(0.3).toFixed(1)}:1`);
  ok('bare paper is one to one against itself', depositContrast(0) === 1);
  const charged = audit({ cover: good.out.cover, ink8: forme, counters: null });
  const dry = audit({ cover: pull({ ink: 0.05, pressure: 0.5, damp: 0.35 }).out.cover, ink8: forme, counters: null });
  ok('a charged ball lays a black the reader need not argue with',
    charged.contrast > FAULT.contrast, `${charged.contrast.toFixed(1)}:1`);
  ok('and a starved one lays something that is not black',
    dry.contrast < FAULT.contrast, `${dry.contrast.toFixed(1)}:1`);
  // The corner where a sheet is whole and still pale, found by sweeping 24,200 settings
  // of the shop on 2026-12-01 -- thin film, no pressure, dry paper. Without a state like
  // this the pale fault would be a word the press can say and never means, which is the
  // thing worth catching here: the claim is not "the number moved", it is "a sheet exists
  // that this verdict is about".
  const weak = audit({ cover: pull({ ink: 0.2, pressure: 0, damp: 0.1 }).out.cover, ink8: forme, counters: null });
  ok('a sheet can be whole and pale at once, which is what pale is for',
    weak.inked >= 0.7 && weak.contrast < FAULT.contrast,
    `${(weak.inked * 100).toFixed(1)}% landed at ${weak.contrast.toFixed(2)}:1`);
  ok('the two agree about a sheet with nothing on it',
    audit({ cover: new Float32Array(4), ink8: new Uint8Array(4), counters: null }).contrast === 1);
}

/* ------------------------------------------------------------------ furniture -- */

// The folio and the catchword are set into the same field as the type, so they have to be
// placed in page units and scaled by the same factor: a font that scales while the
// coordinates do not puts the catchword in the middle of the text block, printing a stray
// word over the lines. Two things are pinned -- that placement is proportional to the
// raster (which the bug violated), and that each mark sits where a compositor would look
// for it relative to the type on the same page.
{
  const geom = { pageW: 400, pageH: 560, sidePx: 34, tailPx: 58, sizePx: 17, firstBaseline: 62 };
  const page = [{ words: [{ word: 'In' }], baseline: 62 }, { words: [{ word: 'the' }], baseline: 82 }];
  page.folio = 3;
  page.catchword = 'beginning';
  const marks = (q) => {
    const seen = [];
    const ctx = { font: '', textAlign: 'left', textBaseline: '', fillText: (txt, x, y) => seen.push({ txt, x, y }) };
    drawFurniture(ctx, page, geom, q);
    return Object.fromEntries(seen.map((m) => [m.txt, [m.x, m.y]]));
  };
  const one = marks(1), two = marks(2);
  ok('furniture is placed in page units and scaled like the type',
    one['3'][0] * 2 === two['3'][0] && one['3'][1] * 2 === two['3'][1]
    && one.beginning[0] * 2 === two.beginning[0] && one.beginning[1] * 2 === two.beginning[1],
    `folio ${one['3']} at 1x, ${two['3']} at 2x`);
  ok('the folio sits above the first line and the catchword below the last',
    two['3'][1] < page[0].baseline * 2 && two.beginning[1] > page[page.length - 1].baseline * 2,
    `folio y ${two['3'][1]} against first ${page[0].baseline * 2}, catchword ${two.beginning[1]} against last ${page[page.length - 1].baseline * 2}`);
}

{
  // The paper's geometry, and whether a screen can hold it.
  //
  // A browser shrinking a picture takes about one sample per output pixel rather than
  // averaging the ones it passes over, so a texture finer than the shrink does not turn
  // into a softer texture: it turns into a grid that was never in the paper. That is how
  // this sheet used to look on a desktop screen, and no amount of smoothing two-pixel
  // noise mended it -- measured, the thinned field still stepped at 1.10 of its own
  // spread against 1.34 for white noise and 1.41 for two independent draws. What does
  // survive a shrink is structure that was coarse in the first place, which is what laid
  // paper actually is: wires about a millimetre apart, tied by chain lines about
  // twenty-five. So the claims are about distances, and the one below that a shrink needs
  // two samples to a period is the difference between paper and a screen door.
  const s = 2;
  const pxPerMm = PX_PER_MM * s;
  /** The pitch of a cosine along an axis, found by counting its crossings. */
  const pitch = (at, axis, span) => {
    const step = 0.02;
    const line = (v) => (axis === 'y' ? at(0, v) : at(v, 0));
    let sum = 0;
    for (let v = 0; v <= span; v += step) sum += line(v);
    const mid = sum / (span / step);
    let cross = 0, prev = line(0) - mid;
    for (let v = step; v <= span; v += step) {
      const now = line(v) - mid;
      if (now === 0 || now > 0 !== prev > 0) cross++;
      prev = now;
    }
    return span / (cross / 2);
  };
  const laid = pitch((x, y) => laid01(x, y, s), 'y', 300);
  const chain = pitch((x, y) => chain01(x, y, s), 'x', 3000);
  ok('the sheet is laid paper, with the wires a millimetre apart',
    Math.abs(laid / pxPerMm - LAYED_MM) < 0.02 * LAYED_MM,
    `${(laid / pxPerMm).toFixed(2)} mm between the wires at ${s} samples to the layout pixel`);
  ok('and chain lines tie them about twenty-five millimetres apart',
    Math.abs(chain / pxPerMm - CHAIN_MM) < 0.2 * CHAIN_MM,
    `${(chain / pxPerMm).toFixed(1)} mm`);
  // The bed shrinks the raster to the screen: 2.56 raster pixels to one at
  // devicePixelRatio 1, measured on a 1280-wide window. Two samples to a period is what
  // a sampling cannot fold below.
  const stride = 2.56;
  ok('and the wires are coarse enough for a screen to hold without folding',
    laid > 2 * stride * 1.2,
    `${laid.toFixed(1)} raster px to a period against a shrink of ${stride} px per screen px`);

  const p = paperField(320, 320, s);
  const spreadAlong = (axis) => {
    let m = 0, n = 0;
    for (let y = 0; y < 320; y++) for (let x = 0; x < 320; x++) { m += p.fibre[y * 320 + x]; n++; }
    m /= n;
    let v = 0, c = 0;
    for (let y = 0; y < 319; y++) for (let x = 0; x < 320; x++) {
      v += Math.abs(p.fibre[y * 320 + x] - (axis === 'y' ? p.fibre[(y + 1) * 320 + x] : p.fibre[y * 320 + x + 1]));
      c++;
    }
    return v / c;
  };
  ok('and the sheet carries that geometry, not only the code for it',
    spreadAlong('y') > spreadAlong('x') * 1.15,
    `the fibre steps ${(spreadAlong('y')).toFixed(4)} across the wires against ${(spreadAlong('x')).toFixed(4)} along them`);
}

/* ------------------------------------------------------------ a fouled form --- */

{
  // The claim under the tint (press.js `SOIL`) is that dirt is a *contact*, not a second
  // print: the low metal carries film the sheet cannot reach until the packing has been
  // squeezed past the shoulders, and when it does the paper takes it. Five things follow,
  // and all five are what stop this becoming an effect painted over the picture.
  const dist = distanceField(forme, W, H, (v) => v > INK / 2);
  const supply = dilateMax(distanceField(forme, W, H, (v) => v <= INK / 2), W, H, 3);
  const counters = counterMask(forme, W, H).mask;
  const plate = (pressure = 0.7) => printModel({ ...DEFAULTS, pressure });
  const bed = (soil, pressure = 0.7) => printSheet({
    dist, supply, s: S, w: W, h: H, model: plate(pressure), soil,
  });
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

  const clean = bed(0);
  ok('a form with nothing on the low metal prints exactly the sheet it always printed',
    clean.soiled === null
    && same(clean.recto, printSheet({ dist, supply, s: S, w: W, h: H, model: plate() }).recto),
    'no array, and the same bytes');

  const fouled = bed(0.5);
  ok('and the dirt never touches the print: the ink that landed is exactly what it was',
    same(clean.cover, fouled.cover), 'the deposit is untouched, only the paper moved');
  ok('nor the back of the sheet, which lay against the packing and not against the metal',
    same(clean.verso, fouled.verso), 'the verso is byte-identical');

  const depth = (soil, pressure = 0.7) => {
    const one = bed(soil, pressure);
    return audit({ cover: one.cover, ink8: forme, counters, soiled: one.soiled }).soiled;
  };
  const GRADES = [0.1, 0.3, 0.5, 0.8, 1];
  ok('the more dirt, the greyer the paper -- monotonically, to the last sample',
    GRADES.every((g, i) => i === 0 || depth(g, 0.7) > depth(GRADES[i - 1], 0.7)),
    `at a firm platen: ${GRADES.map((g) => depth(g, 0.7).toFixed(3)).join(' ')}`);
  const PLATENS = [0.2, 0.4, 0.6, 0.8, 1];
  ok('and the harder the platen, the deeper the tint, because the packing is what closes the gap',
    PLATENS.every((q, i) => i === 0 || depth(0.6, q) >= depth(0.6, PLATENS[i - 1])),
    `at six tenths dirt: ${PLATENS.map((q) => depth(0.6, q).toFixed(3)).join(' ')}`);
  ok('a quarter of a screw lays a quarter of what a firm one lays, so a gentle press keeps its form',
    depth(1, 0.25) <= depth(1, 0.7) / 4 + 1e-9, `${depth(1, 0.25).toFixed(3)} against ${depth(1, 0.7).toFixed(3)}`);

  // The depth is stated in the ink's own units -- a blend of paper toward lamp black -- so
  // it can be asked of the picture rather than of the arithmetic. Everything below is
  // counted off the rendered recto, over the paper the form can actually reach.
  const bandPx = SOIL.BAND_MM * PX_PER_MM * S * 10;
  const nearPaper = (i) => forme[i] <= 127 && dist[i] > 0 && dist[i] < bandPx;
  const farPaper = (i) => forme[i] <= 127 && dist[i] > 2 * bandPx;
  const lumaOver = (out, test = (i) => forme[i] <= 127) => {
    let n = 0, sum = 0;
    for (let i = 0; i < W * H; i++) {
      if (!test(i) || out.cover[i] >= 0.06) continue;
      sum += relativeLuminance({ r: out.recto[i * 4], g: out.recto[i * 4 + 1], b: out.recto[i * 4 + 2] });
      n++;
    }
    return n === 0 ? 1 : sum / n;
  };
  // Where a day of printing puts the sheet, in the units the fault is decided in: the
  // dirtiness at which the audit first refuses the sheet. Found rather than assumed, so
  // that the shop's rate and the press's depth cannot drift apart unnoticed.
  let dirtAtFault = 1;
  for (let g = 0.02; g <= 1; g += 0.02) if (depth(g) > FAULT.soiled) { dirtAtFault = g; break; }

  ok('a fouled form leaves the wide white exactly as it was: the dirt is where the metal is',
    same(bed(0).recto.filter((_, b) => farPaper(b >> 2)), bed(1, 1).recto.filter((_, b) => farPaper(b >> 2))),
    'every margin sample byte-identical');
  ok('a sheet at the fault bound is a visible sheet: the paper beside the type gives up a fortieth of its light',
    lumaOver(bed(0)) - lumaOver(bed(dirtAtFault)) >= 0.02,
    `${((lumaOver(bed(0)) - lumaOver(bed(dirtAtFault))) * 255).toFixed(1)} points at a depth of ${depth(dirtAtFault).toFixed(3)}`);
  ok('and a form left unwiped for a day greys the block hard without turning it grey-black',
    lumaOver(bed(0)) - lumaOver(bed(1, 1)) > 0.05 && lumaOver(bed(1, 1)) > 0.6,
    `${((lumaOver(bed(0)) - lumaOver(bed(1, 1))) * 255).toFixed(1)} points lost, ${lumaOver(bed(1, 1)).toFixed(2)} of light left`);
  // The row's warning and the sheet's consequence, tied together in one assertion: the row
  // is meant to wake with time on it, and the fault is meant to be the thing it warns of.
  ok('the row wakes at between a quarter and three quarters of the fouling that loses a sheet',
    depth(SHOP.WIPE_AT) > FAULT.soiled / 4 && depth(SHOP.WIPE_AT) < (3 / 4) * FAULT.soiled,
    `wakes at ${depth(SHOP.WIPE_AT).toFixed(3)} of black against a fault at ${FAULT.soiled} (crossed at ${dirtAtFault.toFixed(2)} dirt)`);
}

{
  // The darkest quarter is *defined* by a sort, and `bodyCover` no longer sorts a JS array
  // with a comparator because that comparator was the most expensive thing an impression
  // did (see press.js). So the fast route has to be the slow route -- not close, not
  // monotone, the same float -- on the shapes where a partial selection or a stale buffer
  // tail would show up: ties, both sorted orders, and counts that are not multiples of four.
  const quarterAsSorted = (values, count) => {
    const landed = [];
    for (let i = 0; i < count; i++) landed.push(values[i]);
    if (landed.length === 0) return 0;
    landed.sort((a, b) => b - a);
    const keep = Math.max(1, Math.round(landed.length / 4));
    let sum = 0;
    for (let i = 0; i < keep; i++) sum += landed[i];
    return sum / keep;
  };
  let seed = 0x2f6e2b1;
  const rand = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  let differs = 0, compared = 0;
  for (const count of [0, 1, 2, 3, 4, 5, 7, 13, 64, 999, 20000]) {
    for (let trial = 0; trial < 4; trial++) {
      const values = new Float32Array(Math.max(count, 1));
      for (let i = 0; i < count; i++) {
        values[i] = trial === 0 ? rand()
          : trial === 1 ? (rand() < 0.9 ? 1 : rand() * 0.02)
          : trial === 2 ? i / Math.max(1, count - 1)
          : 1 - i / Math.max(1, count - 1);
      }
      compared++;
      if (!Object.is(bodyCover(values, count), quarterAsSorted(values, count))) differs++;
    }
  }
  ok('the darkest quarter is the sorted darkest quarter, computed the quick way', differs === 0,
    `${compared} populations, bit-for-bit on random, tie-heavy, and both sorted orders`);

  // The populations live in buffers kept between impressions, because a sheet's worth of
  // them is dead as soon as the two quantiles are read. What that can break is the count:
  // the tail of the last, bigger sheet is still in memory. `audit` decides by counting, so
  // ask it about a small sheet and check the answer against the definition.
  const sW = 40, sH = 30, sN = sW * sH;
  const sInk = new Uint8Array(sN), sCover = new Float32Array(sN);
  const sInked = new Float32Array(sN);
  let sCount = 0;
  for (let i = 0; i < sN; i++) {
    sInk[i] = i % 3 === 1 ? 255 : 0;
    sCover[i] = (i % 17) / 17;
    if (sInk[i] > 127) sInked[sCount++] = sCover[i];
  }
  const small = audit({ cover: sCover, ink8: sInk, counters: null });
  ok('and a small sheet audited after a big one is measured on its own population',
    Object.is(small.body, quarterAsSorted(sInked, sCount)) && small.inkArea === sCount,
    `${sCount} inked samples of ${sN}, body ${small.body.toFixed(6)}`);
}

console.log(failed === 0 ? 'press: all passed' : `press: ${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);

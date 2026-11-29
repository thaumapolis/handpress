/*
 * The press itself: the state of the shop, the canvas that shows the sheet, and the
 * wiring between them.
 *
 * Three rules this file keeps to, because they are what makes the instrument legible
 * rather than merely animated:
 *
 *   - The bed shows a *sheet*, never a live preview. Setting type is instant, so the
 *     galley in the stick updates as you drag; pulling an impression costs a sheet,
 *     so it happens only when you say so.
 *   - The numbers under the bed are measured off the printed raster (press.js
 *     `audit`), never read back from the sliders. That is the only way the press can
 *     ever disagree with you.
 *   - A print is a function of its recipe, so nothing stores a picture: the run
 *     stores text and settings, and re-renders. The noise is hashed, not random, so
 *     a card redraws identically years later.
 *   - And the recipe is the state of the *shop*, not the state of the sliders. The
 *     controls say what the printer wants; shop.js says what the press has, and the
 *     sheet answers to the second. That gap is the whole of the difficulty here, so it
 *     is the one thing the interface must not blur: `state` holds the wishes, `shop`
 *     holds the ink.
 */

import { layout, pull, raster, typeField, paintSetting, dilateMax, FACE, PRINT_Q, PAPER_HEX } from './forme.js';
import { DEFAULTS, READABLE, printModel, printSheet, distanceField } from './press.js';
import { IN_TRUE, OUT, WORTH_A_WORD, afterPull, dampPile, needsWork, openShop, outOfTrue, workBalls } from './shop.js';

const STORE_KEY = 'handpress.v2';
// What one impression costs the face: the drag of the sheet off a printed forme, plus
// as much again where the platen has driven the type into the paper.
const WEAR_PER_PULL = 0.004;
const WEAR_PER_BITE = 0.011;
const DRY_MS = 45000;            // how long a sheet stays wet enough to mark the next
const RUN_LIMIT = 24;            // sheets on the rack
const THUMB_W = 72;              // css px, per card on the rack

const PRESETS = [
  {
    // Long enough to fill a leaf and spill onto the next at 24 picas in twelve point,
    // because a sheet full of type is what the press is for, and because the folio and
    // the catchword are only real if there is a second page for them to talk about.
    id: 'genesis', label: 'Genesis, 1611', text:
      'In the beginning God created the Heauen and the Earth. And the Earth was without forme, and void; and darkenesse was vpon the face of the deepe. And the Spirit of God mooued vpon the face of the waters.\n' +
      'And God said, Let there be light: and there was light. And God saw the light, that it was good: and God diuided the light from the darkenesse.\n' +
      'And God called the light Day, and the darkenesse he called Night. And the euening and the morning were the first day.\n' +
      'And God said, Let there be a firmament in the midft of the waters, and let it diuide the waters from the waters. And it was fo. And God made the firmament, and diuided the waters which were vnder the firmament, from the waters which were vpon the firmament: and it was fo.\n' +
      'And God called the firmament Heauen. And the euening and the morning were the fecond day.\n' +
      'And God said, Let the waters vnder the heauen be gathered together vnto one place, and let the dry land appeare: and it was fo.\n' +
      'And God called the dry land Earth; and the gathering together of the waters called he Seas: and God saw that it was good.\n' +
      'And God said, Let the earth bring forth grafs, the herb yielding feed, and the fruit tree yielding fruit after his kinde, whose feed is in it felfe, vpon the earth: and it was fo.\n' +
      'And God said, Let there be lights in the firmament of heauen to diuide the day from the night: and let them be for tokens, and for feasons, and for dayes and yeares.\n' +
      'And God made two great lights; the greater light to rule the day, and the leffer light to rule the night: he made the ftars alfo. And God saw that it was good.\n' +
      'And the euening and the morning were the fourth day.',
  },
  {
    id: 'chaucer', label: 'Chaucer, 1476', text:
      'Whan that Aprille with his shoures soote\n' +
      'The droghte of March hath perced to the roote,\n' +
      'And bathed euery veyne in swich licour\n' +
      'Of which vertu engendred is the flour;\n' +
      'Whan Zephirus eek with his sweete breeth\n' +
      'Inspired hath in euery holt and heeth\n' +
      'The tendre croppes, and the yonge sonne\n' +
      'Hath in the Ram his halfe cours yronne,',
  },
  {
    id: 'caxton', label: 'Caxton\u2019s colophon', text:
      'Here endith the boke called the recuylle of the hystoryes of Troye, translated out of Frensshe in to Englyssh by me Geffraed Chaucer, some tyme one of the waites of Aynes in Estfeld. And enprynted by me William Caxton, in thabbey of Westmestre, the last day of Jully, the yeere of our incarnacion. M.CCCC.lxxvi. Laude and glory to God.',
  },
  {
    id: 'pangram', label: 'All the letters', text:
      'The quick brown fox iumps ouer the lazy dog. Sphinx of black quartz, iudge my vow. Pack my box with fiue dozen liquor iugs. Iackdaws loue my big sphinx of quartz. How vexingly quick daft zebras iump!',
  },
];

const $ = (id) => document.getElementById(id);
const els = {
  copy: $('copy'), presets: $('presets'),
  measure: $('measure'), size: $('size'), lead: $('lead'),
  oMeasure: $('oMeasure'), oSize: $('oSize'), oLead: $('oLead'),
  ink: $('ink'), pressure: $('pressure'), damp: $('damp'),
  oInk: $('oInk'), oPressure: $('oPressure'), oDamp: $('oDamp'),
  gauge: $('gauge'), proof: $('proof'), galley: $('galley'), setStat: $('setStat'),
  sheet: $('sheet'), platen: $('platen'), bedHint: $('bedHint'), proofNote: $('proofNote'), bed: document.querySelector('.bed'),
  pull: $('pull'), flip: $('flip'), prevPage: $('prevPage'), nextPage: $('nextPage'), pageLabel: $('pageLabel'),
  rLanded: $('rLanded'), rDensity: $('rDensity'), rSilt: $('rSilt'), rBite: $('rBite'), verdict: $('verdict'),
  rowBalls: $('rowBalls'), ballsBar: $('ballsBar'), ballsN: $('ballsN'), beatInk: $('beatInk'),
  rowPile: $('rowPile'), pileBar: $('pileBar'), pileN: $('pileN'), wetPile: $('wetPile'),
  rowWear: $('rowWear'), wearBar: $('wearBar'), wearN: $('wearN'), recast: $('recast'),
  dayline: $('dayline'), shelves: $('shelves'), rackEmpty: $('rackEmpty'), foot: $('foot'),
};

/* What the printer has chosen. Every one of these is a control on the page. */
const state = {
  text: PRESETS[0].text, preset: PRESETS[0].id,
  measure: 24, size: 12, lead: 2,
  ink: DEFAULTS.ink, pressure: DEFAULTS.pressure, damp: DEFAULTS.damp,
  page: 0, side: 'recto',
};

/*
 * What the shop carries: the balls, the pile, the face. Three states that a pull
 * spends and that only an action puts right again. Deliberately not in `state`,
 * because `state` is what the sliders say, and the sliders are wishes.
 */
let shop = openShop(state);

let geom = null;
/** The sheet currently on the bed: either blank, or an impression with its buffers. */
let view = { item: null, buffers: null, metrics: null };
/** The last thing printed, for set-off onto the next sheet while it is still wet. */
let lastPrint = null;
let run = [];
let pulling = false;
/** Counted because a layout that repaints itself is a bug a screenshot cannot see. */
const counters = { relayout: 0, bed: 0, proof: 0, pull: 0 };

/* ------------------------------------------------------------------ recipe ---- */

/*
 * The recipe the next sheet would print with: the setting, and the shop's states.
 * The slate and the pile travel with it -- the aims as they stood when the sheet was
 * pulled -- so a sheet from an hour ago can still be asked whether it came off a press
 * that was in true, without knowing what the sliders happen to say now.
 */
const recipeNow = () => ({
  text: state.text, measure: state.measure, size: state.size, lead: state.lead,
  ink: shop.charge, pressure: state.pressure, damp: shop.wet, wear: shop.wear,
  slate: state.ink, pile: state.damp, page: state.page,
});
// Whether the setting on the bed is still the setting in front of you. The shop's own
// drift is deliberately left out: the balls give up ink after every pull, so a
// comparison that included them would call every sheet stale the moment it was
// printed, which is a message that teaches nobody anything.
const sameSetting = (a) => a.text === state.text && a.measure === state.measure && a.size === state.size
  && a.lead === state.lead && Math.abs(a.pressure - state.pressure) < 1e-9 && a.page === state.page;

/* --------------------------------------------------------------- persistence -- */
/* Storage is a convenience, not a dependency: an opaque-origin iframe is allowed to
 * throw on the first touch, and the press must work anyway. */

function save() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({
      state: { ...state }, shop: { ...shop },
      run: run.slice(0, RUN_LIMIT).map((i) => ({ ...i, wetUntil: 0 })),
    }));
  } catch { /* nowhere to keep it; carry on */ }
}

function load() {
  let raw = null;
  try { raw = localStorage.getItem(STORE_KEY); } catch { return; }
  if (!raw) return;
  let data;
  try { data = JSON.parse(raw); } catch { return; }
  if (data && data.state) {
    for (const k of Object.keys(state)) if (typeof data.state[k] === typeof state[k]) state[k] = data.state[k];
    // Wear lived in `state` before the shop was a thing of its own. A sitting saved
    // under the old key keeps the fount it earned; the rest of the shop opens in true
    // with the aim, because a press left overnight is not emptier than you left it,
    // and pretending otherwise would punish a visitor for coming back.
    const worn = typeof data.state.wear === 'number' ? data.state.wear : 0;
    shop = openShop(state, worn);
  }
  if (data && data.shop && typeof data.shop.charge === 'number' && typeof data.shop.wet === 'number') {
    shop = { ...shop, ...data.shop };
  }
  if (Array.isArray(data.run)) {
    run = data.run.filter((i) => i && i.recipe && typeof i.recipe.text === 'string').slice(0, RUN_LIMIT);
  }
}

/* -------------------------------------------------------------------- layout -- */

function relayout() {
  counters.relayout++;
  geom = layout({ text: state.text, sizePt: state.size, leadPt: state.lead, measurePica: state.measure });
  state.page = Math.max(0, Math.min(state.page, geom.pages.length - 1));
  els.pageLabel.textContent = `page ${state.page + 1} of ${geom.pages.length}`;
  els.prevPage.disabled = state.page === 0;
  els.nextPage.disabled = state.page >= geom.pages.length - 1;

  const settable = geom.lines.filter((l) => l.words.length > 0).length;
  const loose = geom.lines.filter((l) => l.loose).length;
  const ragged = geom.lines.filter((l) => l.justified).length;
  const words = geom.lines.reduce((n, l) => n + l.words.length, 0);
  const over = geom.lines.filter((l) => l.overMeasure).length;
  els.setStat.innerHTML =
    `<b>${words}</b> words in <b>${settable}</b> lines over <b>${geom.pages.length}</b> page` +
    `${geom.pages.length > 1 ? 's' : ''} · <b>${ragged}</b> justified` +
    `${loose ? ` · <b>${loose}</b> loose line${loose > 1 ? 's' : ''} (the spaces would have to open more than the metal allows)` : ''}` +
    `${over ? ` · <b>${over}</b> line${over > 1 ? 's' : ''} too wide for the measure` : ''}`;

  paintGalley();
  paintBed();
}

/** How big the sheet can be on screen. The print itself is unaffected by this. */
function bedMetrics() {
  const availW = Math.max(180, els.bed.clientWidth - 20);
  // A tall window gives the sheet two thirds of itself. A short one -- a phone on its
  // side -- gets what is left of its height after the pager, the panel's padding and the
  // pull, which is 170 px measured, and is the number that leaves the whole leaf and the
  // bar on the screen together. A sheet you cannot finish seeing beside a bar you cannot
  // reach is neither.
  const budget = window.innerHeight < 620
    ? Math.max(150, window.innerHeight - 170)
    : Math.min(Math.max(window.innerHeight * 0.68, 300), 820);
  const scale = Math.min(1, availW / geom.pageW, budget / geom.pageH);
  return { cssW: Math.round(geom.pageW * scale), cssH: Math.round(geom.pageH * scale) };
}

let blitScratch = null;
/**
 * Put a printed raster on the bed.
 *
 * The raster is the press's (forme.PRINT_Q) and the canvas is the screen's, so this
 * is a resize of a finished sheet, smoothed the way a sheet looks when you hold it
 * further off. Never the other way round: upscaling a small raster would show the
 * sampling rather than the printing.
 */
function blit(canvas, rgba, srcW, srcH, cssW, cssH) {
  const q = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(1, Math.round(cssW * q)), h = Math.max(1, Math.round(cssH * q));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  canvas.style.width = `${cssW}px`; canvas.style.height = `${cssH}px`;
  if (!blitScratch) blitScratch = document.createElement('canvas');
  if (blitScratch.width !== srcW || blitScratch.height !== srcH) { blitScratch.width = srcW; blitScratch.height = srcH; }
  const sctx = blitScratch.getContext('2d');
  sctx.putImageData(new ImageData(new Uint8ClampedArray(rgba), srcW, srcH), 0, 0);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(blitScratch, 0, 0, srcW, srcH, 0, 0, w, h);
}

// An unprinted sheet is the same paper every time: nothing in the ink model can
// change a place where there is no film. So print it once per raster and keep it.
let blank = null;
function blankSheet(w, h) {
  if (blank && blank.w === w && blank.h === h) return blank;
  // Nothing anywhere is within reach of ink, so the model prints paper and stops.
  const paper = printSheet({
    dist: new Float32Array(w * h).fill(1e9), s: PRINT_Q, w, h, model: printModel({ ...DEFAULTS, wear: 0 }),
  });
  blank = { w, h, recto: paper.recto, verso: paper.verso };
  return blank;
}

function paintGalley() {
  const cssW = Math.max(120, els.galley.parentElement.clientWidth - 26);
  const q = Math.min(2, window.devicePixelRatio || 1);
  const cssH = Math.min(300, Math.round(cssW / geom.pageW * geom.pageH));
  const r = paintSetting(els.galley, { geom, pageIndex: state.page, cssW, cssH, q });
  return r;
}


function paintBed() {
  counters.bed++;
  const m = bedMetrics();
  view.metrics = m;
  const r = raster(geom);
  const src = view.buffers ?? blankSheet(r.w, r.h);
  const side = state.side === 'verso' ? 'verso' : 'recto';
  blit(els.sheet, src[side], src.w ?? r.w, src.h ?? r.h, m.cssW, m.cssH);
  hint(bedSummary());
}

/**
 * The line under the bed, for whichever sheet is on it.
 *
 * It used to be written only by the pull, which meant the sentence survived until the
 * window changed size and the bed repainted the sheet without it: an inked leaf with
 * nothing to say about itself. Deriving it from the sheet is the same information and
 * cannot go missing, because there is no path that paints a sheet without painting this.
 */
function bedSummary() {
  if (!view.buffers) return ['tap the sheet, or press the bar, to pull an impression', ''];
  if (!view.item) return null;
  if (!sameSetting(view.item.recipe)) {
    return ['this sheet was pulled with other settings \u2014 pull another to see them', ''];
  }
  const said = summary(view.item);
  // What nothing else says is the opposite of a fault: a sheet that came out well off
  // a press that is on its way down. That is the one warning a printer would want, and
  // the only place it can live is here, under the sheet, where the eye already is.
  //
  // It therefore waits for the sheet to be graded clean first. A fault keeps its own
  // sentence, which already names the shop when the shop is to blame; two instructions
  // under one sheet is one too many.
  const shortBalls = state.ink - shop.charge > WORTH_A_WORD;
  const dryPile = state.damp - shop.wet > WORTH_A_WORD;
  if (grade(view.item) === GRADE.CLEAN && (shortBalls || dryPile)) {
    return shortBalls
      ? [`the balls carry ${shop.charge.toFixed(2)} of the ${state.ink.toFixed(2)} on the slate \u2014 work them, or the next sheet will say so`, 'warn']
      : [`the pile is at ${shop.wet.toFixed(2)} of the ${state.damp.toFixed(2)} you dressed it to \u2014 damp the paper`, 'warn'];
  }
  return said;
}

/** Takes a [text, kind] pair, or nothing at all when the sheet has nothing to say. */
function hint(what) {
  const [text = '', kind = ''] = what ?? [];
  els.bedHint.textContent = text;
  els.bedHint.className = `hint ${kind}`;
}

/* ------------------------------------------------------------------- pulling -- */

async function pullImpression() {
  if (pulling) return;
  counters.pull++;
  const words = geom.lines.reduce((n, l) => n + l.words.length, 0);
  if (words === 0) {
    verdict('Nothing to print', 'The stick is empty. Write some copy, or take one of the set passages above.');
    return;
  }
  pulling = true;
  els.pull.disabled = true;
  els.platen.classList.remove('pull');
  void els.platen.offsetWidth;
  els.platen.classList.add('pull');
  const started = performance.now();

  const m = bedMetrics();
  const recipe = recipeNow();
  const r = raster(geom);
  // A sheet laid on one that is still wet takes ink off it: a mirrored ghost of the
  // earlier image. Only when the leaf is the same size, which is the usual case.
  //
  // `ghostPeak` is the darkest pixel that transfer leaves, and it decides whether the
  // sheet is called set-off at all. It has to: the coefficient is never quite nought, so
  // asking only "was there a wet sheet underneath" meant that every pull after the first
  // was reported as marked by it -- including at the shop default, where the ghost peaks
  // at about a fifth of a mark and nobody has ever seen it on a sheet.
  let ghost = null;
  let ghostPeak = 0;
  if (lastPrint && started - lastPrint.t < DRY_MS && lastPrint.w === r.w && lastPrint.h === r.h) {
    ghost = new Float32Array(r.w * r.h);
    for (let y = 0; y < r.h; y++) {
      for (let x = 0; x < r.w; x++) ghost[y * r.w + x] = (lastPrint.a[y * r.w + (r.w - 1 - x)] / 255) * lastPrint.setOff;
    }
  }

  const res = pull({ geom, pageIndex: state.page, recipe, ghost });
  if (ghost !== null) {
    // The film that arrives also gets density, so it is measured as it lands rather than
    // as it left: this is the same quantity the audit compares pixels against.
    for (let i = 0; i < ghost.length; i++) if (ghost[i] * res.model.density > ghostPeak) ghostPeak = ghost[i] * res.model.density;
  }
  const item = {
    id: Date.now() + Math.round(performance.now()), t: Date.now(), recipe,
    report: res.report, bite: res.model.bite, setOff: res.model.setOff,
    w: res.w, h: res.h, ghosted: ghostPeak > READABLE, ghostPeak, wetUntil: Date.now() + DRY_MS,
  };
  run.unshift(item);
  if (run.length > RUN_LIMIT) run.length = RUN_LIMIT;

  // The sheet is printed, so now it pays. Ink is conserved -- what is on paper is off
  // the balls -- and the pile is one sheet thinner and a little drier. The order is the
  // order of the press: the sheet met the charge it found, which is the recipe above,
  // and the drain is what the *next* sheet will have to work with.
  //
  // How much the forme drank comes off the forme's own coverage field: a page of 8
  // point offers more metal to the balls than a heading at 24, and empties them sooner.
  const paid = afterPull(shop, coverageOf(res.ink8));
  // The face wears too, and a worn face leaves less behind. It is the slowest thing in
  // the shop, deliberately: a day's work should be legible on the fount, not ruin it.
  shop = { ...paid, wear: Math.min(1, paid.wear + WEAR_PER_PULL + WEAR_PER_BITE * res.model.bite) };

  lastPrint = { a: Uint8Array.from(res.cover, (v) => Math.round(v * 255)), w: res.w, h: res.h, setOff: res.model.setOff, t: started };
  view = { item, buffers: { recto: res.recto, verso: res.verso, w: res.w, h: res.h }, metrics: m };
  state.side = 'recto';
  els.flip.setAttribute('aria-pressed', 'false');

  // The loop closes here, under the sheet: what just happened, in a printer's words,
  // measured off the print rather than read back from the dials. paintBed asks the sheet
  // for that sentence, so this is where it appears and where a repaint keeps it.
  paintBed();
  readout(item);
  addCard(item);
  paintShop();
  paintGauge();
  paintProof();
  paintDay();
  save();

  const wait = Math.max(0, 470 - (performance.now() - started));
  await new Promise((r) => setTimeout(r, wait));
  els.platen.classList.remove('pull');
  els.pull.disabled = false;
  pulling = false;
}

/* ------------------------------------------------------------------- reading -- */

const pct = (v) => `${Math.round(v * 100)}%`;

/**
 * How much of the sheet the type covers, off the forme's own coverage field.
 *
 * Measured rather than estimated because the whole point of spending ink by area is
 * that it should follow the setting: change the body from 12 to 24 point and this
 * number moves, and so does how long the balls last.
 */
function coverageOf(ink8) {
  let sum = 0;
  for (let i = 0; i < ink8.length; i++) sum += ink8[i];
  return sum / ink8.length / 255;
}

/**
 * What a sheet is, in one word, decided off the measured print.
 *
 * This is the single place the judgement is made. The line under the bed, the
 * paragraph in the readout and the day's tally on the rack all read it from here, so
 * they cannot disagree about whether a sheet is short -- which, until now, was three
 * copies of the same four thresholds kept in step by hand.
 */
const GRADE = { SHORT: 'short ink', FOUL: 'foul', PALE: 'pale', SETOFF: 'set-off', CLEAN: 'clean' };

function grade(item) {
  const r = item.report;
  if (r.inked < 0.7) return GRADE.SHORT;
  if (r.fouled > 0.2) return GRADE.FOUL;
  if (r.mean < 0.55) return GRADE.PALE;
  if (item.ghosted) return GRADE.SETOFF;
  return GRADE.CLEAN;
}

/** One line under the sheet, so the eye need not travel to learn anything. */
function summary(item) {
  const r = item.report;
  const kind = grade(item);
  if (kind === GRADE.SHORT) return [`short ink \u00b7 only ${pct(r.inked)} of the inked surface reached the sheet`, 'bad'];
  if (kind === GRADE.FOUL) return [`foul work \u00b7 ${pct(r.fouled)} of the counters have closed`, 'bad'];
  if (kind === GRADE.PALE) return [`pale \u00b7 the ink landed but only ${pct(r.mean)} black`, ''];
  if (kind === GRADE.SETOFF) return ['set-off \u00b7 the wet sheet above gave up ink onto this one', 'bad'];
  return [`clean pull \u00b7 ${pct(r.inked)} landed \u00b7 ${pct(r.mean)} black \u00b7 counters open`, 'good'];
}

/**
 * A sentence for the shop's share of the blame, and only when it has one.
 *
 * The recipe carries the aim as well as the ink, so this can tell the difference
 * between a press set to print pale and a press that ran out. The first is a choice;
 * the second is a thing to get up and do something about.
 */
function shopBlame(item) {
  const r = item.recipe;
  if (r.slate - r.ink > IN_TRUE) {
    return ` The balls carried <b>${r.ink.toFixed(2)}</b> against the <b>${r.slate.toFixed(2)}</b> you have on the slate: work them, and the film will hold.`;
  }
  if (r.pile - r.damp > IN_TRUE) {
    return ` The pile had dried to <b>${r.damp.toFixed(2)}</b> of the <b>${r.pile.toFixed(2)}</b> you dressed it to: damp the paper.`;
  }
  return '';
}

function readout(item) {
  const r = item.report;
  els.rLanded.innerHTML = `${pct(r.inked)} <small>of the inked surface</small>`;
  els.rDensity.innerHTML = `${pct(r.mean)} <small>mean blackness</small>`;
  els.rSilt.innerHTML = `${pct(r.fouled)} <small>of shut-in white</small>`;
  els.rBite.innerHTML = item.bite > 0.7 ? 'biting through' : item.bite > 0.35 ? 'a ridge to read' : item.bite > 0.12 ? 'a faint ridge' : 'no ridge';
  const kind = grade(item);
  if (kind === GRADE.SHORT) {
    verdict('Short ink', `Only ${pct(r.inked)} of the surface the type carries reached the sheet, and the thinnest strokes went first.${shopBlame(item)} Or damp the paper: damp fibres take the film more readily.`, 'bad');
  } else if (kind === GRADE.FOUL) {
    verdict('Foul work', `${pct(r.fouled)} of the white the type shuts in has taken ink: the counters in letters like <b>e</b> and <b>o</b> are silting up. Ease off the ink, or let the paper dry -- a damp sheet lets the film run.`, 'bad');
  } else if (kind === GRADE.PALE) {
    const why = shopBlame(item) || ' The platen is not coming down hard enough, or the film is thin.';
    verdict('Pale', `The ink landed (${pct(r.inked)}) but it is not black: a mean of ${pct(r.mean)}.${why}`, '');
  } else if (item.ghosted) {
    verdict('Set-off', `A good sheet -- but the one before it was still wet, so it has marked this one with a ghost of its own image. Let a sheet dry before pulling the next.`, 'bad');
  } else {
    verdict('A clean pull', `${pct(r.inked)} of the inked surface printed at a mean blackness of ${pct(r.mean)}, and the whites stayed open. ${item.bite > 0.6 ? 'The type has bitten deep enough to read on the back.' : 'Turn the sheet over to see the back.'}`, 'good');
  }
}

function verdict(title, body, kind) {
  els.verdict.className = `verdict ${kind ?? ''}`;
  els.verdict.innerHTML = `<b>${title}.</b> ${body}`;
}

const GAUGES = [
  ['threshold', (m) => m.threshold, 'where the paper stops taking ink'],
  // a millimetre of travel is about the worst a hand press will do, so the bar runs
  // the range a printer would actually work in
  ['travel', (m) => Math.min(1, m.travel / 0.95), 'how far the film runs outward'],
  ['grain', (m) => Math.max(m.film, m.mottle), 'how broken the film is'],
  ['bite', (m) => m.bite, 'how deep the type goes in'],
];

function paintGauge() {
  const m = printModel(recipeNow());
  els.gauge.innerHTML = GAUGES.map(([label, f, title]) => {
    const v = Math.max(0, Math.min(1, f(m)));
    return `<div class="g" title="${title}"><span>${label}</span><span class="bar"><i style="width:${(v * 100).toFixed(0)}%"></i></span><span class="n">${v.toFixed(2)}</span></div>`;
  }).join('');
}

/**
 * The three states of the shop, as three rows you can act on.
 *
 * Each row answers two questions in one place: what the press has, and what you asked
 * for. When those differ the row lights and its button wakes up, which is the whole
 * instruction -- there is no fourth place on this page that says "the ink is low".
 * The markup is static so the buttons keep their listeners; this only moves numbers.
 */
function paintShop() {
  shopRow(els.rowBalls, els.ballsBar, els.ballsN, shop.charge, state.ink, 'ink');
  shopRow(els.rowPile, els.pileBar, els.pileN, shop.wet, state.damp, 'damp');
  shopRow(els.rowWear, els.wearBar, els.wearN, shop.wear, 0, 'wear');
  els.beatInk.disabled = !needsWork(shop.charge, state.ink);
  els.wetPile.disabled = !needsWork(shop.wet, state.damp);
  els.recast.disabled = !needsWork(shop.wear, 0);
}

function shopRow(row, bar, num, have, want, kind) {
  bar.style.width = `${(Math.max(0, Math.min(1, have)) * 100).toFixed(0)}%`;
  row.classList.toggle('want', outOfTrue(have, want) !== OUT.TRUE);
  num.innerHTML = `${have.toFixed(2)} &middot; ${wordFor(kind, have)}`;
}

/**
 * The day's account, above the sheets it counts.
 *
 * The rack is a pile of pictures; this is the one sentence that says whether the day
 * was worth anything, graded off each sheet's own measurement rather than off the
 * settings that made it. It is an account, not a score: there is no prize, and the
 * fouled sheets stay on the rack because a real day's work has fouled sheets in it.
 */
function paintDay() {
  if (run.length === 0) { els.dayline.hidden = true; return; }
  const tally = new Map();
  for (const item of run) tally.set(grade(item), (tally.get(grade(item)) ?? 0) + 1);
  const parts = [...tally].map(([kind, n]) => `<b>${n}</b> ${kind}`);
  els.dayline.innerHTML = `Today: ${run.length} sheet${run.length === 1 ? '' : 's'} &mdash; ${parts.join(', ')}.`;
  els.dayline.hidden = false;
}

const WORDS = {
  // The ink words describe the ball or the slate in itself, not in relation to the
  // other one -- that is what the row's colour and the line under the sheet are for. They
  // still have to agree with it: `full` used to start at 0.80, which let a row read
  // "0.62 - full" directly above "the balls carry 0.62 of the 0.85 - work them". The top
  // word now arrives only where the film really is heaviest, which is also where the
  // counters begin to close.
  ink: [[0.15, 'barely charged'], [0.35, 'short'], [0.6, 'fair'],
        [0.78, 'well charged'], [0.93, 'full'], [1.01, 'overloaded']],
  pressure: [[0.2, 'kissing'], [0.4, 'light'], [0.62, 'middling'], [0.85, 'firm'], [1.01, 'hammer']],
  damp: [[0.12, 'bone dry'], [0.35, 'damp'], [0.62, 'damp still'], [0.85, 'well wetted'], [1.01, 'sodden']],
  wear: [[0.02, 'as cast'], [0.2, 'a little worn'], [0.5, 'worn'], [0.8, 'battered'], [1.01, 'done for']],
};
const wordFor = (kind, v) => WORDS[kind].find(([lim]) => v < lim)[1];

function paintOutputs() {
  els.oMeasure.textContent = `${state.measure} picas`;
  els.oSize.textContent = `${state.size} pt`;
  els.oLead.textContent = state.lead === 0 ? `0 pt \u00b7 \u201c${state.size} on solid\u201d`
    : `${state.lead} pt \u00b7 \u201c${state.size} on ${state.size + state.lead}\u201d`;
  els.oInk.textContent = `${wordFor('ink', state.ink)} \u00b7 ${state.ink.toFixed(2)}`;
  els.oPressure.textContent = `${wordFor('pressure', state.pressure)} \u00b7 ${state.pressure.toFixed(2)}`;
  els.oDamp.textContent = `${wordFor('damp', state.damp)} \u00b7 ${state.damp.toFixed(2)}`;
}

/* ---------------------------------------------------------------- proof strip - */

const PROOF_TEXT = 'impression';

function paintProof() { counters.proof++;
  const q = Math.min(2, window.devicePixelRatio || 1);
  const cssW = Math.max(120, els.proof.parentElement.clientWidth - 26), cssH = 74;
  els.proof.width = Math.round(cssW * q); els.proof.height = Math.round(cssH * q);
  els.proof.style.width = `${cssW}px`; els.proof.style.height = `${cssH}px`;

  const recipe = recipeNow();
  const model = printModel(recipe);
  const sizePx = geom.sizePx;

  // Set the word at true size into a field, print it, then enlarge that print: the
  // magnifier is over a finished sheet, so it shows this impression bigger rather
  // than showing a bigger fount.
  const probe = document.createElement('canvas').getContext('2d');
  probe.font = `${sizePx}px ${FACE}`;
  const textW = probe.measureText(PROOF_TEXT).width;
  const mag = Math.max(1, Math.min(2.4, (cssW - 26) / textW));

  // Enough samples that magnifying shows the sheet, not the sampling.
  const Q = Math.max(2, Math.ceil(mag * q));
  const w = Math.max(24, Math.ceil((textW + sizePx * 0.6) * Q)), h = Math.max(16, Math.ceil(sizePx * 1.42 * Q));
  const fc = document.createElement('canvas'); fc.width = w; fc.height = h;
  const fctx = fc.getContext('2d', { willReadFrequently: true });
  fctx.fillStyle = '#000'; fctx.fillRect(0, 0, w, h);
  fctx.fillStyle = '#fff'; fctx.font = `${sizePx * Q}px ${FACE}`; fctx.textBaseline = 'alphabetic';
  fctx.fillText(PROOF_TEXT, sizePx * 0.3 * Q, h - sizePx * 0.42 * Q);
  const alphaData = fctx.getImageData(0, 0, w, h).data;

  const ink8 = new Uint8Array(w * h);
  for (let i = 0; i < ink8.length; i++) ink8[i] = alphaData[i * 4];
  const dist = distanceField(ink8, w, h, (v) => v > 127);
  // A proof word is small, so the supply is taken from the type's own thickness
  // grown by the same three samples the sheet uses.
  const thickness = distanceField(ink8, w, h, (v) => v <= 127);
  const supply = dilateMax(thickness, w, h, 3);
  const printed = printSheet({ dist, supply, s: Q, w, h, model });

  const pc = document.createElement('canvas'); pc.width = w; pc.height = h;
  pc.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(printed.recto), w, h), 0, 0);

  els.proofNote.textContent = `×${mag.toFixed(1)} magnified · the same sheet, not more type`;
  const ctx = els.proof.getContext('2d');
  ctx.fillStyle = PAPER_HEX; ctx.fillRect(0, 0, els.proof.width, els.proof.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const drawW = (w / Q) * mag, drawH = (h / Q) * mag;
  ctx.drawImage(pc, 8 * q, Math.round((els.proof.height - drawH) / 2), drawW, drawH);
}

/* ----------------------------------------------------------------------- rack - */

function addCard(item) {
  if (els.rackEmpty) els.rackEmpty.style.display = 'none';
  while (run.length > RUN_LIMIT && els.shelves.lastElementChild) els.shelves.lastElementChild.remove();
  els.shelves.prepend(cardFor(item));
  for (const c of els.shelves.children) c.removeAttribute('aria-current');
  els.shelves.firstElementChild.setAttribute('aria-current', 'true');
  refreshWet();
}

function cardFor(item) {
  const card = document.createElement('div');
  card.className = 'card';
  const cssW = THUMB_W, cssH = Math.round(THUMB_W * (geom.pageH / geom.pageW));
  const cv = document.createElement('canvas');
  cv.style.width = `${cssW}px`; cv.style.height = `${cssH}px`;
  card.append(cv);
  const meta = document.createElement('div');
  meta.className = 'meta';
  meta.innerHTML = `<b>#${run.length - run.indexOf(item)}</b><span>${item.recipe.size}/${item.recipe.size + item.recipe.lead} \u00b7 ${pct(item.report.inked)}</span>`;
  card.append(meta);
  const dot = document.createElement('span');
  dot.className = 'wet';
  card.append(dot);
  card.title = `Impression pulled ${new Date(item.t).toLocaleTimeString()} \u00b7 ink ${item.recipe.ink.toFixed(2)}, pressure ${item.recipe.pressure.toFixed(2)}, damp ${item.recipe.damp.toFixed(2)}${item.ghosted ? ' \u00b7 marked by set-off' : ''}`;
  card.addEventListener('click', () => inspect(item, card));
  renderThumb(cv, item, cssW, cssH);
  return card;
}

/**
 * A card redraws from its recipe, at the press's own resolution and then shrunk --
 * so a thumbnail is that sheet seen small, not a different sheet. Work is spread
 * over frames: a rack of two dozen is a second of background printing, not a stall.
 */
function renderThumb(canvas, item, cssW, cssH) {
  queue(() => {
    const g = layout({
      text: item.recipe.text, sizePt: item.recipe.size, leadPt: item.recipe.lead, measurePica: item.recipe.measure,
    });
    const page = Math.min(item.recipe.page, g.pages.length - 1);
    const f = typeField(g, page);
    const sheet = printSheet({
      dist: f.dist, supply: f.supply, s: f.s, w: f.w, h: f.h, model: printModel(item.recipe),
    });
    const { w, h } = f;
    const q = Math.min(2, window.devicePixelRatio || 1);
    const dw = Math.round(cssW * q), dh = Math.round(dw * (h / w));
    canvas.width = dw; canvas.height = dh;
    canvas.style.width = `${cssW}px`; canvas.style.height = `${Math.round(dw / q * (h / w))}px`;
    const off = document.createElement('canvas');
    off.width = w; off.height = h;
    off.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(sheet.recto), w, h), 0, 0);
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(off, 0, 0, w, h, 0, 0, dw, dh);
  });
}

const thumbQueue = [];
let thumbRunning = false;
function queue(job) {
  thumbQueue.push(job);
  if (thumbRunning) return;
  thumbRunning = true;
  const step = () => {
    const until = performance.now() + 20;
    while (thumbQueue.length && performance.now() < until) thumbQueue.shift()();
    if (thumbQueue.length) requestAnimationFrame(step);
    else thumbRunning = false;
  };
  requestAnimationFrame(step);
}

function inspect(item, card) {
  const m = bedMetrics();
  const g = layout({
    text: item.recipe.text, sizePt: item.recipe.size, leadPt: item.recipe.lead, measurePica: item.recipe.measure,
  });
  const f = typeField(g, Math.min(item.recipe.page, g.pages.length - 1));
  const sheet = printSheet({
    dist: f.dist, supply: f.supply, s: f.s, w: f.w, h: f.h, model: printModel(item.recipe),
  });
  view = { item, buffers: { recto: sheet.recto, verso: sheet.verso, w: f.w, h: f.h }, metrics: m };
  state.side = 'recto';
  els.flip.setAttribute('aria-pressed', 'false');
  paintBed();
  readout(item);
  for (const c of els.shelves.children) c.removeAttribute('aria-current');
  card.setAttribute('aria-current', 'true');
}

function refreshWet() {
  const now = Date.now();
  for (const [i, card] of [...els.shelves.children].entries()) {
    const item = run[i];
    if (item) card.classList.toggle('wet', item.wetUntil > now);
  }
}

/* ------------------------------------------------------------------ plumbing -- */

function buildPresets() {
  els.presets.innerHTML = '';
  for (const p of PRESETS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = p.label;
    b.setAttribute('aria-pressed', String(p.id === state.preset));
    b.addEventListener('click', () => {
      state.text = p.text; state.preset = p.id; state.page = 0;
      els.copy.value = p.text;
      for (const c of els.presets.children) c.setAttribute('aria-pressed', 'false');
      b.setAttribute('aria-pressed', 'true');
      relayout(); save();
    });
    els.presets.append(b);
  }
}

function bind(el, key, after) {
  el.addEventListener('input', () => {
    state[key] = Number(el.value);
    paintOutputs(); paintGauge(); paintProof(); paintShop();
    if (after) after();
    save();
  });
}

let lastBox = '';
function onResize() {
  const box = `${els.bed.clientWidth}x${els.galley.parentElement.clientWidth}x${window.innerHeight}`;
  if (box === lastBox) return;
  lastBox = box;
  requestAnimationFrame(() => { relayout(); paintProof(); });
}

function init() {
  load();
  els.copy.value = state.text;
  els.measure.value = state.measure; els.size.value = state.size; els.lead.value = state.lead;
  els.ink.value = state.ink; els.pressure.value = state.pressure; els.damp.value = state.damp;

  buildPresets();
  bind(els.measure, 'measure', () => { state.page = 0; relayout(); });
  bind(els.size, 'size', () => { state.page = 0; relayout(); });
  bind(els.lead, 'lead', () => { state.page = 0; relayout(); });
  bind(els.ink, 'ink'); bind(els.pressure, 'pressure'); bind(els.damp, 'damp');

  els.copy.addEventListener('input', () => {
    state.text = els.copy.value; state.preset = null; state.page = 0;
    for (const c of els.presets.children) c.setAttribute('aria-pressed', 'false');
    relayout(); save();
  });

  els.pull.addEventListener('click', pullImpression);
  els.sheet.addEventListener('click', pullImpression);
  els.sheet.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pullImpression(); }
  });
  els.flip.addEventListener('click', () => {
    if (!view.buffers) return;
    state.side = state.side === 'recto' ? 'verso' : 'recto';
    els.flip.setAttribute('aria-pressed', String(state.side === 'verso'));
    paintBed();
  });
  els.prevPage.addEventListener('click', () => { state.page = Math.max(0, state.page - 1); relayout(); save(); });
  els.nextPage.addEventListener('click', () => { state.page = Math.min(geom.pages.length - 1, state.page + 1); relayout(); save(); });
  // Three ways to put the press right. Each one moves a state a long way toward the
  // aim and none of the way past it, so the number under your finger is always honest
  // about what the press can still be talked into.
  els.beatInk.addEventListener('click', () => {
    shop = workBalls(shop, state.ink);
    paintShop(); paintGauge(); paintProof(); save();
  });
  els.wetPile.addEventListener('click', () => {
    shop = dampPile(shop, state.damp);
    paintShop(); paintGauge(); paintProof(); save();
  });
  els.recast.addEventListener('click', () => {
    shop = { ...shop, wear: 0 };
    paintShop(); paintGauge(); paintProof(); save();
    verdict('A new fount', 'The letters are clean metal again: no wear, full faces, the hairlines intact. What you print with it from here is on you.');
  });

  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); pullImpression(); }
    const t = e.target;
    if (t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT')) return;
    if (e.key === 'ArrowLeft') els.prevPage.click();
    if (e.key === 'ArrowRight') els.nextPage.click();
  });

  window.addEventListener('resize', onResize);
  if ('ResizeObserver' in window) new ResizeObserver(onResize).observe(els.bed);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => relayout());

  paintOutputs(); paintGauge(); paintShop(); relayout(); paintProof();

  if (run.length > 0) {
    els.rackEmpty.style.display = 'none';
    els.shelves.innerHTML = '';
    for (const item of run) els.shelves.append(cardFor(item));
    refreshWet();
    readout(run[0]);
    paintDay();
    verdict('From the rack', `${run.length} sheet${run.length > 1 ? 's' : ''} from an earlier sitting. Tap one to put it back on the bed.`);
  }
  setInterval(refreshWet, 5000);

  els.foot.textContent =
    'Type is set in Didot points (0.376065 mm), twelve to a pica, at true size on this screen. ' +
    'The ink is a craft-qualitative model -- threshold over a spread coverage field -- and the numbers under the bed are measured off the printed raster, not read back from the sliders. ' +
    'Nothing is fetched and nothing is uploaded: your copy stays in this tab.';

  // A hook for the browser tests: the state, the model it implies, and a way to pull
  // without a mouse.
  // A hook for the browser tests: the state, the model it implies, and a way to pull
  // without a mouse. `set` changes what the controls ask for and nothing else -- the
  // press stays exactly as untidy as it was -- while `setShop` puts the shop into some
  // other state directly. Keeping the two verbs apart is what lets a test ask whether
  // the page really prints the ink the balls carry rather than the ink the slider does.
  window.handpress = {
    state, counters, geom: () => geom, run: () => run, shop: () => shop,
    model: () => printModel(recipeNow()), recipe: recipeNow,
    set(patch) {
      Object.assign(state, patch); syncControls();
      relayout(); paintOutputs(); paintGauge(); paintProof(); paintShop();
    },
    setShop(patch) { shop = { ...shop, ...patch }; paintShop(); paintGauge(); paintProof(); },
    async pull() { await pullImpression(); },
    audit: () => view.item ? view.item.report : null,
  };
}

function syncControls() {
  els.copy.value = state.text;
  els.measure.value = state.measure; els.size.value = state.size; els.lead.value = state.lead;
  els.ink.value = state.ink; els.pressure.value = state.pressure; els.damp.value = state.damp;
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();

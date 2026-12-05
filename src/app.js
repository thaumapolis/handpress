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

import { layout, pull, raster, typeField, paintSetting, dilateMax, coverageOf, FACE, PRINT_Q, PAPER_HEX } from './forme.js';
import { runWidth, spaceOf, wordPositions } from './compose.js';
import { DEFAULTS, READABLE, SEEABLE, printModel, printSheet, distanceField } from './press.js';
import { IN_TRUE, SHOP, WORTH_A_WORD, afterPull, dampPile, needsWork, openShop, wantsWiping, wipeForm, workBalls } from './shop.js';
import { MAKE_UP, impose, signature } from './impose.js';
import { cropLeaf, inkedForme, printForme, sheetOf } from './sheet.js';
import { bookPlan, bindCopy, collate } from './book.js';
import { bedSurface } from './bench.js';
import { FAULT, GRADE, WORST, grade, isSetOff } from './grade.js';
import { COMMISSIONS, OUTCOME, credit, newJob, nextJob, orderOf, reason, servedAll } from './orders.js';
import { colophon } from './colophon.js';
import { drawGlass, glassAt } from './glass.js';
import { handling, impression, makeVoice } from './sound.js';

// v3: a report saved by an older press has no `contrast` in it, and a sheet whose
// blackness cannot be measured must not be graded as though it were. The rack is only
// pictures, so the price of being strict about it is a rack that starts empty.
const STORE_KEY = 'handpress.v3';
// What one impression costs the face: the drag of the sheet off a printed forme, plus
// as much again where the platen has driven the type into the paper.
const WEAR_PER_PULL = 0.004;
const WEAR_PER_BITE = 0.011;
const DRY_MS = 45000;            // how long a sheet stays wet enough to mark the next
const RUN_LIMIT = 24;            // sheets on the rack
const THUMB_W = 72;              // css px, per card on the rack

/**
 * Copy long enough to fill a quarter sheet, so that trying the fold does not start
 * from a half-empty chase. This is the only preset here that is not a period text:
 * it was written for this page, and its label says so, because inventing an
 * attribution to fill a forme would be the wrong sort of clever. It is the press's
 * own instruction sheet, so what a visitor prints when they try the fold is an
 * account of the fold -- and every claim in it is a claim the interface makes too.
 */
const NOTES = [
  'Set the type first and think about the sheet afterwards, and you will have a fine page and no book. A press prints a sheet of paper. The book is what that sheet becomes when it is folded, and the folding settles the order of the pages long before a single letter is set. A good deal of the craft is remembering that.',
  'Begin with the stick. Set the measure, which is the width of a line, and the body, which is the height of the metal the letters are cast on, and the leading, the strip of lead laid between the lines. Words go in one at a time and the line is justified: the spaces open to fill the measure, and if they must open further than the metal will bear, the line is loose and anybody standing by will tell you so.',
  'Then make the sheet up. A folio is a sheet creased once, and it gives four pages. A quarto is creased twice, and gives eight. An octavo is creased three times and gives sixteen. The names count leaves rather than pages, which is why an octavo is a smaller book than a folio, and why one word means both a fold and a size.',
  'Now the part that surprises people. The pages on a sheet are not in reading order, and they must not be. The outer forme of a quarto carries pages one, four, five and eight, and the inner carries two, three, six and seven. Set them one, two, three, four in a row and every page will come off the press beautifully printed, and the book will read wrong. It is the one mistake in the shop that nobody can catch by looking at the sheet.',
  'Neither does all the type stand the same way. A crease that runs up the sheet leaves the type as it was set. A crease that runs across it turns the type half round, so half the pages of a quarto are printed upside down on the chase because the fold will bring them up. Folding is arithmetic rather than opinion, which is why the arrangement on this press is derived by folding a sheet in code and read back again, instead of being copied out of a table nobody checked.',
  'Two things go into the forme that are not in the copy. The folio is the page number, set small in the head, so a reader knows where they are. The catchword is the first word of the next page, set alone at the foot of this one, and it is there for the binder: a quire whose catchwords do not answer one another is a quire that went astray somewhere between the press and the stitching. Both change when you alter the measure, because both come out of the way the copy breaks into pages.',
  'Ink the balls on the slate, never on the type. Work them in circles over the table until the leather carries an even film, and remember that the table is a ceiling as well as a target. You cannot give the balls more ink than lies on the slate, and you cannot give them all of it either, because every pull lifts some away. A press attended to before every sheet still prints a little under the ink that was asked for. That is not a fault waiting to be tuned out of the machine.',
  'Dress the paper with a wet cloth and leave it alone. Damp paper takes the film quickly and holds a hairline; a dry pile prints lighter, sharper and more mottled, because a dry sheet is not hungry in every place alike. A pile dries as the day goes forward, and there is no way to put the water back but the cloth, so a long run drifts, and the rack is where the drift shows.',
  'Judge a sheet by its whites rather than by its letters. A clean pull is a page where the paper is still paper everywhere that paper should be. If the thin strokes have gone, the hairline of an e or the stroke that makes the eye of an a, then the film has broken and the press is short of ink or the paper is too dry. If the whites inside the letters have closed, then the film has spread, and there is too much ink on the balls, or the paper is sodden and letting it run. When the press rings part of a sheet, it is one of these two, and the ring marks where it is worst: tap it, and the glass comes down there.',
  'Those two faults are the whole of the ink, and they lie in opposite directions, so you cannot mend one by adding more of the other. Everything else on the sheet, the mottling, the bite on the back of a leaf, the ghost a wet sheet leaves on the next one laid over it, is the same two causes in different weather.',
  'Pressure is a different matter and is not the same thing as ink. Light pressure lets the texture of the paper stand through the print, because the ink only meets the high places. Heavy pressure makes the type bite, so that you can read the ridge with a fingertip on the back of a leaf -- and the back is drawn that way, as relief under one light from the upper left, so the deeper the platen went the steeper the ring round every letter. Pressure also makes the paper take film more readily, so a hammered sheet will fill up its own whites on a moderate ink.',
  'The face wears. A hundred sheets of heavy work will round the edges of the letters and the print will lose its crispness, and no care at the inking table will bring it back, because the metal is what has changed. Wear is not a punishment for bad practice. It is a state of the type, and the only remedy for it is new metal.',
  'Print both formes, then fold the sheet, and the bed becomes a book. The pages that face each other are not the two sides of one leaf: they are the back of one leaf and the front of the next, which is why an even folio is always on the left hand and an odd one on the right. Where the window is narrow the bed shows one of the two at a time, and the turn is the same. Open the sheet flat again and the chase is waiting exactly as you left it.',
  'What this press does not pretend to do, since a claim is worth no more than the edges of it. The ink is a craft model: it sets out to fail the way printers say a sheet fails, and it is not a densitometer. Only creases along the two axes of the paper are folded, so nothing here is ever set sideways, though a real octavo often is. A made up sheet is inked as one pass of the balls across the whole chase, so it costs more ink than a proof and prints no lighter across itself than a proof does, which a real forme would. A book is several sheets, and this press prints them in order, but one at a time: both formes of a quire before the next goes on the bed. A real shop let a heap of worked sheets stand before turning it, and the order and the hours of that heap are where a good deal of the craft lives; here the two halves of a sheet are a minute apart. If the copy runs short of a sheet the empty cells print paper, which is what a real one did too.',
  'Take the sheet off the bed by one corner and do not touch the printed face. It comes off damp: the paper lies darker and glossier than a dry sheet, and brightens as it gives the water up. A sheet laid over another that is still wet will give it ink and take a mirrored copy of it back. Hang them by a corner, or lay them on clean paper with nothing over them, and let the shop do the rest. By the end of a day the rack is full and the sheets begin to sound different when you turn them over, which is as good a sign of dryness as any.',
  'A copy is bound out of the whole work, not out of the sheet that happens to be on the press. Read a book you have printed here and you meet every pull you ever made: the sheet you drew short of ink keeps its pale ink, the sheet that silted its counters keeps them closed, whatever the dials say now. That is not a courtesy to the past. It is what a copy is for -- an account of the day in the order a reader will meet it, which is a harsher order than the printer\u2019s, because the reader meets your worst sheet between two good ones and has no way to know you had already put right what did it.',
  'A book is more than one sheet, and a pressman works by the week rather than the hour. The paper is dressed overnight under cloths, so that a morning starts with a pile that is damp through; the formes are pulled one after another, the sheet turned between them so that both faces come off in a day; and the sheets are dried and gathered and pressed again before anybody stitches them. None of that order is ceremony. Water, ink and weather keep their own hours, and a shop that fights them wastes paper.',
  'Stop for the faults that cannot be read through, and let the rest pass. A hairline that has dropped out of a letter is a fault, because the reader meets a different letter from the one that was set. A white that has silted up inside a letter is worse, because it closes a letter and sometimes makes two of them into one. A little mottle, a print darker on one side than the other, a sheet that has kissed the edge of the chase: those are marks of a hand at work, and a page with none of them on it was turned out by a machine and is worth less to look at, not more.',
  'Read a proof at the distance the book will be read, and then again close enough to see the paper. At arm\'s length a page is a texture, and a good page reads even: the ink lies about equally everywhere and no line shouts. Close in, you are looking for what the texture hides, the broken stroke and the closed white, and the state of the press that made them. The two readings answer different questions, and a printer who only ever does the second one cannot tell a good sheet from a busy one.',
  'Last, and the reason any of it is worth doing: a clean sheet off a press is a different object from a clean sheet off anything else. The ink is where the type touched and nowhere else, the paper has been made to take it by water and by weight, and every letter on the page is a piece of metal that stood in a chase a short step from your hand. When it comes out right you can see all of that in it at once, and when it comes out wrong you can very often say which of four or five things did it.',
  'A forme is locked up before it goes on the press, and the locking is not a detail. The type stands in the chase with furniture of wood or metal packed against it, and quoins driven home to hold everything still. A letter that is not held will rise a little, and will print a blot where it should print a hairline; a line that was never pushed home will not reach the sheet at all, and will leave a clean white gap in the middle of a word that took an hour to set. Half of what looks like a fault of the ink is a fault of the lock-up, and the only cure is to take the forme down and do it again.',
  'Judge the setting before you judge the printing, because they are different judgements and the type will not wait for the ink. A page of good type reads as one colour: the lines are as full as the measure, the spaces have not had to open so wide that the eye reads down the gaps instead of across the words, and no line has been forced past the measure at all. A line that is loose is not a beauty fault, it is the compositor telling you that the copy would not fill the line at that width, and a page full of them is a page set at the wrong measure.',
  'The four numbers under the bed are counted off the sheet that was just printed, not read back off the dials that made it. Move a slider and they do not stir. That is the one thing this page claims about itself that is worth the trouble of checking.',
].join('\n\n');

const PRESETS = [
  {
    // The whole of the first chapter of Genesis, in the orthography of 1611, and long
    // enough that the default setting fills two leaves rather than filling one and
    // leaving four lines on the next: a sheet full of type is what the press is for, and
    // the folio and the catchword are only real if there is a second page for them to
    // talk about. Public domain, and the spelling is the edition's and not ours.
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
      'And the euening and the morning were the fourth day.\n' +
      'And God said, Let vs make man after our image, after our likenesse: and let them haue rule ouer the fish of the sea, and ouer the fowl of the heauens, and ouer the cattell, and ouer the whole earth, and ouer euery creeping thing that creepeth vpon the earth.\n' +
      'So God created man in his owne image, in the image of God created he him: male and female created he them.\n' +
      'And God blessed them, and God said vnto them, Be fruitfull, and multiplie, and replenish the earth, and subdue it: and haue dominion ouer the fish of the sea, and ouer the fowl of the heauens, and ouer euery liuing creature that mooueth vpon the earth.\n' +
      'And God said, Behold, I haue giuen you euery herb bearing feed, which is vpon the face of all the earth, and euery tree, in the which is the fruit of a tree yielding feed; to you it shall be for meat.\n' +
      'And to euery beast of the earth, and to euery fowl of the heauens, and to euery thing that creepeth vpon the earth, which hath life in it: and I haue giuen euery greene herb for meat: and it was fo.\n' +
      'And God saw euery thing that he had made, and, behold, it was very good. And the euening and the morning were the fixth day.',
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
  {
    // Long enough to fill a quarter sheet at the default setting, which nothing else
    // here is: the shortest way to see an empty forme is to make one up out of a
    // two-page excerpt. This is not a period text -- it was written for this page, and
    // says so in its own label -- because inventing an attribution to fill a chase
    // would be the wrong kind of clever. It is also the press's own instruction sheet,
    // so what a visitor prints when they try the fold is an account of the fold.
    id: 'notes', label: 'A printer\u2019s notes', text: NOTES,
  },

];

const $ = (id) => document.getElementById(id);
const els = {
  copy: $('copy'), presets: $('presets'),
  measure: $('measure'), size: $('size'), lead: $('lead'),
  oMeasure: $('oMeasure'), oSize: $('oSize'), oLead: $('oLead'),
  ink: $('ink'), pressure: $('pressure'), damp: $('damp'), voice: $('voice'), voiceN: $('voiceN'),
  oInk: $('oInk'), oPressure: $('oPressure'), oDamp: $('oDamp'),
  gauge: $('gauge'), proof: $('proof'), galley: $('galley'), setStat: $('setStat'),
  glass: $('glass'), glassCanvas: $('glassCanvas'), bednote: $('bednote'), faultMark: $('faultMark'),
  slip: $('slip'), slipWho: $('slipWho'), slipAsk: $('slipAsk'), slipTally: $('slipTally'), slipNote: $('slipNote'),
  sheet: $('sheet'), sheetwrap: document.querySelector('.sheetwrap'), platen: $('platen'), pladim: $('pladim'), bedHint: $('bedHint'), proofNote: $('proofNote'), bed: document.querySelector('.bed'), press: document.querySelector('.press'),
  pull: $('pull'), flip: $('flip'), fold: $('fold'), lift: $('lift'), prevPage: $('prevPage'), nextPage: $('nextPage'), pageLabel: $('pageLabel'),
  main: document.querySelector('main'),
  makeUp: $('makeUp'), oMakeUp: $('oMakeUp'), makeUpNote: $('makeUpNote'),
  rLanded: $('rLanded'), rDensity: $('rDensity'), rSilt: $('rSilt'), rSoil: $('rSoil'),
  rBite: $('rBite'), verdict: $('verdict'), keep: $('keep'), kept: $('kept'),
  rowBalls: $('rowBalls'), ballsBar: $('ballsBar'), ballsLine: $('ballsLine'), ballsWas: $('ballsWas'), ballsN: $('ballsN'), beatInk: $('beatInk'),
  rowPile: $('rowPile'), pileBar: $('pileBar'), pileLine: $('pileLine'), pileWas: $('pileWas'), pileN: $('pileN'), wetPile: $('wetPile'),
  rowForm: $('rowForm'), formBar: $('formBar'), formLine: $('formLine'), formWas: $('formWas'), formN: $('formN'), wipeForm: $('wipeForm'),
  rowWear: $('rowWear'), wearBar: $('wearBar'), wearLine: $('wearLine'), wearWas: $('wearWas'), wearN: $('wearN'), recast: $('recast'),
  dayline: $('dayline'), shelves: $('shelves'), rackEmpty: $('rackEmpty'), foot: $('foot'),
};

/* What the printer has chosen. Every one of these is a control on the page. */
const state = {
  text: PRESETS[0].text, preset: PRESETS[0].id,
  measure: 24, size: 12, lead: 2,
  ink: DEFAULTS.ink, pressure: DEFAULTS.pressure, damp: DEFAULTS.damp,
  page: 0, side: 'recto',
  // How the sheet is made up, and where it has got to: which sheet of the book is on
  // the press, which side of that paper is uppermost, whether it has been folded, and
  // which leaf is being read once it has.
  makeUp: 'leaf', sheet: 0, forme: 0, folded: false, leaf: 0,
  // Whether the paper is off the bed, so that the metal can be looked at before the next
  // sheet takes its ink. Two states and no third, so a flag rather than an enum.
  lifted: false,
};

/*
 * What the shop carries: the balls, the pile, the face. Three states that a pull
 * spends and that only an action puts right again. Deliberately not in `state`,
 * because `state` is what the sliders say, and the sliders are wishes.
 */
let shop = openShop(state);
/*
 * What the shop owes, and to whom. Not in `state` either, for the same reason as the
 * ink: the commission is a fact about the shop rather than about the controls, and a
 * visitor who moves a slider has not thereby changed who is waiting at the counter.
 */
let job = newJob();

let geom = null;
/**
 * The sheet on the bed. A proof leaf lives in `buffers`; a made-up sheet lives in
 * `forms`, one printed forme per side of the paper, either of which can still be blank.
 */
let view = { item: null, buffers: null, metrics: null, forms: [null, null], formIds: [null, null], bed: null };
/** The last thing printed, for set-off onto the next sheet while it is still wet. */
let lastPrint = null;
let run = [];
/** Counts sheets of paper laid on the bed, so the day's account cannot count one pull twice. */
let lastPaper = 0;
/**
 * The day's own ledger: every piece of paper this press has laid, against the foulest side
 * any of it earned. Deliberately not read off `run` -- `run` is the rack, and the rack is a
 * shelf of RUN_LIMIT pictures, so counting the day from it told a sixty-pull day it had
 * pulled twelve sheets, and the colophon printed the same understatement as its headline.
 * `grade()` is a function of the impression alone -- the measured report, and whether
 * set-off marked it -- so a paper's foulest side can be settled at the pull and never
 * revised, which is what lets the ledger be an increment rather than a second list.
 */
const dayLedger = new Map();
let dayPulls = 0;

/** Settle one impression into the day's account: a paper is judged by its foulest side. */
function keepDay(item) {
  const g = grade(item);
  const paper = item.paper ?? item.id;
  const worst = dayLedger.get(paper);
  dayLedger.set(paper, worst === undefined ? g
    : WORST.indexOf(g) < WORST.indexOf(worst) ? g : worst);
  dayPulls += 1;
}
/** The slip's remark about the last pull, and how it is coloured. Not saved: see paintSlip. */
let slipNote = '';
let slipKind = '';
let pulling = false;
/**
 * True from the moment the page belongs to a first-time visitor until the shop has finished
 * pulling their proof. `pulling` alone cannot answer that: the proof waits for the fonts, so
 * there is a stretch in which nothing is being printed and the first screen is still blank.
 */
let opening = false;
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
  soil: shop.grime,
  slate: state.ink, pile: state.damp, page: state.page,
});
/** What counts as the same work: a sheet set from other copy, or at another measure, is a
 * different book, and `bindCopy` will not let it into this one. */
const sameWork = (r) => r.text === state.text && r.measure === state.measure
  && r.size === state.size && r.lead === state.lead;

// Whether the setting on the bed is still the setting in front of you. The shop's own
// drift is deliberately left out: the balls give up ink after every pull, so a
// comparison that included them would call every sheet stale the moment it was
// printed, which is a message that teaches nobody anything.
//
// Which leaf of the setting was pulled is kept out of `samePacking` on purpose, because the
// two ways of disagreeing want two different answers: the press was set to something else,
// or the paper under the chase is another leaf of the same book.
const samePacking = (a) => sameWork(a) && Math.abs(a.pressure - state.pressure) < 1e-9;
const sameSetting = (a) => samePacking(a) && a.page === state.page;

/* ------------------------------------------------------------------- make-up --- */

/*
 * Which page has to go where on the sheet. `impose.js` derives it; this caches it
 * against the setting, because the fold is arithmetic and only changes when the copy
 * does -- and because the bed asks for it on every repaint.
 */
let planCache = null;
function plan() {
  const key = `${geom.signature}|${state.makeUp}|${state.sheet}`;
  if (planCache && planCache.key === key) return planCache.value;
  planCache = { key, value: impose({ makeUp: state.makeUp, pages: geom.pages, first: firstFolio() }) };
  return planCache.value;
}

/** A leaf on the bed is what this press has always done; anything else is a forme. */
const madeUp = () => state.makeUp !== 'leaf';

/**
 * How many sheets the copy needs at this make-up.
 *
 * A book is a number of quires, and the copy decides how many: eight pages are one
 * quarter sheet, and nine are two, the second of them nearly empty -- which is a real
 * thing about printing rather than a rounding artefact. The last sheet of a work is
 * always the awkward one, and this counts it.
 */
const sheetCount = () => (madeUp()
  ? Math.max(1, Math.ceil(geom.pages.length / signature(state.makeUp).pages))
  : 1);

/** The folio this sheet starts at, in the book's numbering. */
const firstFolio = () => state.sheet * signature(state.makeUp).pages + 1;

/** Has anything at all been printed on the sheet that is on the bed? */
const printedSomething = () => view.buffers !== null || view.forms[0] !== null || view.forms[1] !== null;

/**
 * Can the sheet be folded? Only if both its formes have been printed, and the sheet on
 * the bed is still the sheet the plan would make: fold a quarto whose copy has since
 * been reset and the leaves would be numbered against pages that no longer exist.
 */
function foldable() {
  return madeUp() && view.forms[0] !== null && view.forms[1] !== null
    && view.item !== null && view.item.makeUp === state.makeUp
    && (view.item.sheet ?? 0) === state.sheet && sameSetting(view.item.recipe);
}

/** Is the bed showing a folded book rather than a flat sheet? */
const reading = () => state.folded && foldable();
/** Whether the standing chase carries ink on both sides. Not "is the paper finished" -- a
 * worked forme keeps both sides on the bed long after the paper under it has changed -- but
 * the two places that decide whether the arrow has somewhere to go ask exactly this. */
const chaseInked = () => view.forms[0] !== null && view.forms[1] !== null;

/* ------------------------------------------------------------------- the copy -- */
/*
 * Reading the work rather than the sheet that happens to be on the press.
 *
 * Folding used to read one gathering: the arrow stopped at the last leaf of the sheet
 * under the platen, and the line beneath it explained where the rest of the book was.
 * That was honest, and it was also a wall -- a book is several gatherings stitched
 * together and nobody has ever had to stop reading at one.
 *
 * So the copy is the whole work: every face of it in reading order, each supplied by the
 * newest pull of the forme that carries it (`book.js` holds that arithmetic, and it holds
 * the fold by calling `impose` rather than by re-deriving it). Two consequences are worth
 * more than the feature that brings them:
 *
 *   A face whose forme has never been pulled is paper, and says so. That is the day's
 *   work measured against the work itself: a sheet of three printed is a third of a
 *   book, and the other two thirds of the copy are real blanks that a binder would fold
 *   just the same.
 *
 *   The forme is re-printed from the recipe the pull left behind -- the same arithmetic
 *   the rack uses to put a card back on the bed -- because a copy is not a screenshot of
 *   one. Page 9 stays pale if the pull that made it was short of ink, whatever the dials
 *   say now. That is a claim about the model, and it is why the shop's drift is worth
 *   tending: the copy is where you find out what the press was carrying an hour ago.
 *
 * The press itself does not move while you read. The label between the arrows says which
 * sheet of the work is being read, and the label on the other side of that row says which
 * sheet is locked up on the press; they are different questions, and neither is allowed to
 * answer the other by silence.
 */
let copyPlan = null;
/** Layouts re-derived from stored recipes, keyed on the setting that made them. */
const geoms = new Map();
/** At most two re-printed formes, which is one gathering: the spread of a leaf's two faces. */
let copyForms = [];

/** The work at this setting: how many sheets it needs and every face of it. */
function book() {
  const key = `${state.makeUp}|${geom.signature}`;
  if (copyPlan === null || copyPlan.key !== key) {
    copyPlan = { key, value: bookPlan({ makeUp: state.makeUp, pageCount: geom.pages.length }) };
  }
  return copyPlan.value;
}

/** Every face of the work, with the pull that supplies its ink or `null` for paper. */
const copyFaces = () => bindCopy({ plan: book(), run, matches: sameWork });

/**
 * The layout a stored recipe was set with.
 *
 * A recipe carries its own text, measure, body and leading, which is all a page needs;
 * `layout` is cheap and its own signature is the cache key, so re-deriving a page from an
 * hour-old pull cannot quietly borrow the setting on the sliders now.
 */
function geomFor(recipe) {
  const key = JSON.stringify([recipe.text, recipe.measure, recipe.size, recipe.lead]);
  const held = geoms.get(key);
  if (held !== undefined) return held;
  const g = layout({
    text: recipe.text, sizePt: recipe.size, leadPt: recipe.lead, measurePica: recipe.measure,
  });
  geoms.set(key, g);
  if (geoms.size > 4) geoms.delete(geoms.keys().next().value);
  return g;
}

/** Print a forme again from the pull that made it: the press's own arithmetic, no more. */
function reprintForme(item) {
  const makeUp = item.makeUp ?? 'leaf';
  const g = geomFor(item.recipe);
  const p = impose({ makeUp, pages: g.pages, first: (item.sheet ?? 0) * signature(makeUp).pages + 1 });
  return printForme({ geom: g, makeUp, placements: p.sides[item.formSide], recipe: item.recipe });
}

/**
 * The forme a face of the copy was printed on, re-printed once and kept.
 *
 * Held while the sheet is on the bed costs nothing -- `view.forms` already is that forme,
 * and the id of the pull that made it says so. Anything else is printed again from its
 * recipe, which is a second of work for a forme of eight pages: `readFace` is called from
 * the paint, so it must never fail to answer, and the wait is said out loud by whoever
 * can afford to say it (the arrow) rather than spent silently inside a repaint.
 */
function copyForme(face) {
  const key = `${face.sheet}|${face.side}`;
  if (face.sheet === state.sheet && view.forms[face.side] !== null
    && (view.formIds[face.side] ?? null) === face.item.id) {
    return view.forms[face.side];
  }
  const held = copyForms.find((f) => f.key === key);
  if (held !== undefined) {
    if (copyForms[0] !== held) copyForms = [held, ...copyForms.filter((f) => f !== held)];
    return held.forme;
  }
  const forme = reprintForme(face.item);
  copyForms = [{ key, forme }, ...copyForms.filter((f) => f.key !== key)].slice(0, 2);
  return forme;
}

/** Is the forme a face needs already in this press's hands, rather than owed by a reprint? */
function heldForme(face) {
  if (face.sheet === state.sheet && view.forms[face.side] !== null
    && (view.formIds[face.side] ?? null) === face.item.id) return true;
  return copyForms.some((f) => f.key === `${face.sheet}|${face.side}`);
}

/** Anything the copy had to print for itself is stale the moment the press pulls again. */
function dropCopiedFormes() { copyForms = []; }

/**
 * The face under the reader's eye, the forme that carries it, and the report for that one
 * page. `null` only when there is no work to read; a face with `item === null` is paper.
 */
function readFace() {
  const faces = copyFaces();
  if (faces.length === 0) return null;
  const face = faces[cursor()];
  if (face.item === null) return { face, forme: null, report: null };
  const forme = copyForme(face);
  const own = forme.printed.find((x) => x.number === face.number);
  return { face, forme, report: own === undefined ? null : own.report };
}

/* ------------------------------------------------------------------ spreads -- */

/** The fold between two facing pages, as a fraction of a leaf. One number, two users:
 * the layout box and the source picture are drawn to the same proportion, so the gutter
 * is the same width on a phone thumbnail and on a desktop sheet. */
const FOLD = 0.045;

/**
 * Whether the bed shows the copy as an opening rather than as a single leaf.
 *
 * Two pages side by side is what a bound book is, and on a desktop it costs the reader
 * nothing: the same window that gave one leaf 300 px gives two leaves about 290 each,
 * because the binding constraint was always the height. A window short enough to pin its
 * pull bar is the opposite case -- the height is all there is, and halving the width would
 * put 12 pt type under the size it is worth setting -- so those keep the leaf, as a phone
 * on its side does.
 */
/**
 * Whether the bench is wide enough to open the book on two facing pages.
 *
 * Asked of the panel, not of the bed. The bed's own box is the width the *current* layout
 * gave it, and with the lever standing in the wood beside the sheet -- `barmost`, which a
 * tall single leaf earns -- that box is a hundred and sixteen pixels narrower than the one
 * a spread would get, because a sheet wide enough for two pages puts the lever back under
 * itself. Measuring the bed here asked a leaf-shaped question of a spread and answered it
 * at 1280 x 800: the book stopped opening, while nothing about the bench had narrowed.
 */
function spreadRoom() {
  if (window.innerHeight <= 620) return false;
  const style = getComputedStyle(els.press);
  const padX = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
  return (els.press.clientWidth - padX - 20) / 2 >= 230;
}
const spreading = () => reading() && spreadRoom();

/**
 * Which face of the copy the reader's eye is on.
 *
 * In an opening the eye lands on the right-hand page, and the right-hand page of every
 * opening is a recto -- an odd folio, an even index -- so the cursor is rounded down to the
 * leaf it belongs to. One cursor serves both layouts: turn the window narrow and the page
 * under your eye is the same page, now alone.
 */
function cursor() {
  const faces = copyFaces();
  const at = Math.max(0, Math.min(state.leaf, faces.length - 1));
  if (!spreading()) return at;
  // A work that ends on an even folio ends on the back of its last leaf, and there is no
  // recto to face it. That leaf is still the last thing in the book, so the opening it
  // belongs to is the one with blank paper where the next leaf would have been -- rounding
  // it down instead would hide the final page of the copy behind a page that does not exist.
  return at === faces.length - 1 && at % 2 === 1 ? at : at - (at % 2);
}

/**
 * The opening under the eye: the back of one leaf and the front of the next.
 *
 * Pages that face each other are not a pair set side by side; they are two leaves meeting
 * at the gutter, which is why an opening reads 2 and 3, then 4 and 5. Page 1 opens a book on
 * the right with the inside of the cover to its left, so `left` is null in a copy that is
 * nothing but printed paper -- and at a gathering's boundary the two pages of one opening
 * lie on two different sheets of paper, which is the fact the single leaf could never show.
 */
function readSpread() {
  const faces = copyFaces();
  if (faces.length === 0) return null;
  const at = cursor();
  // A leaf is an opening with nothing on the bound side of it, which is what lets one reader
  // answer for both layouts.
  if (!spreading()) return { at, left: null, right: faces[at] };
  // Either side may be missing -- the cover at the foot of page one, the end of the work
  // after the last verso -- and the paper on that side is drawn blank for it.
  if (at === faces.length - 1 && at % 2 === 1) return { at, left: faces[at], right: null };
  return { at, right: faces[at], left: at > 0 ? faces[at - 1] : null };
}

/** The two pages of an opening that belong to the work, in reading order. */
const spreadFaces = (open) => [open.left, open.right].filter((f) => f !== null && f !== undefined);

let paperLeafCache = null;
/** The paper of a leaf with nothing printed on it, at the resolution the ink would be. */
function paperLeaf() {
  const r = raster(geom);
  const key = `${r.w}x${r.h}`;
  if (paperLeafCache === null || paperLeafCache.key !== key) {
    const c = document.createElement('canvas');
    c.width = r.w;
    c.height = r.h;
    c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(blankSheet(r.w, r.h).recto), r.w, r.h), 0, 0);
    paperLeafCache = { key, value: c };
  }
  return paperLeafCache.value;
}

/** One page of the copy, upright, at leaf resolution. Unprinted paper answers too. */
function leafFace(face) {
  if (face === null || face.item === null) return paperLeaf();
  return cropLeaf(copyForme(face), face);
}

let spreadScratch = null;
/**
 * The opening as one picture: two leaves of ink, the fold between them, nothing else.
 *
 * The gutter is painted into the sheet rather than hung off it in CSS, because it belongs to
 * the paper: the two leaves are stitched there and the inner margin of each falls into the
 * hollow. It is a falloff on each side meeting in a core, drawn over the crops -- the crops
 * themselves are untouched, so what the press believes about the ink is exactly what it was
 * before the book was opened flat on the bed.
 */
function spreadSource(open) {
  const r = raster(geom);
  const fold = Math.max(4, Math.round(r.w * FOLD));
  const w = r.w * 2 + fold;
  const out = spreadScratch === null ? (spreadScratch = document.createElement('canvas')) : spreadScratch;
  if (out.width !== w || out.height !== r.h) { out.width = w; out.height = r.h; }
  const ctx = out.getContext('2d');
  ctx.clearRect(0, 0, w, r.h);
  ctx.drawImage(leafFace(open.left), 0, 0, r.w, r.h);
  ctx.drawImage(leafFace(open.right), r.w + fold, 0, r.w, r.h);
  const band = fold * 2.6;
  const g = ctx.createLinearGradient(r.w - band / 2, 0, r.w + fold + band / 2, 0);
  g.addColorStop(0, 'rgba(41,29,16,0)');
  g.addColorStop(0.42, 'rgba(41,29,16,0.30)');
  g.addColorStop(0.5, 'rgba(24,16,8,0.52)');
  g.addColorStop(0.58, 'rgba(41,29,16,0.30)');
  g.addColorStop(1, 'rgba(41,29,16,0)');
  ctx.fillStyle = g;
  ctx.fillRect(r.w - band / 2, 0, fold + band, r.h);
  return { canvas: out, w, h: r.h };
}

/*
 * How the copy sits against the sheet that has been chosen.
 *
 * A compositor sets a full forme; this press prints the forme it is given, and if the
 * copy runs out the remaining cells of the chase stand empty and print paper. That is
 * true, and it is invisible unless somebody says it -- a half-empty sheet looks like a
 * design decision rather than a shortfall. So the note under the fold answers the one
 * question the picture cannot answer on its own: is this sheet full because it is
 * meant to be, or because there was nothing else to set?
 */
function fitNote() {
  const p = plan();
  const have = geom.pages.length;
  if (!madeUp()) {
    return 'A press prints a sheet of paper, not a page. Choose the fold: one side of a sheet '
      + 'is locked up and printed at once, with its pages set the way the fold will bring them upright.';
  }
  const word = (n) => `${n} page${n === 1 ? '' : 's'}`;
  const sheet = p.words.charAt(0).toUpperCase() + p.words.slice(1);
  if (have === p.pages) return `${sheet}. Your copy runs to ${word(have)}, so every cell of the chase takes type.`;
  if (have < p.pages) {
    return `${sheet}. Your copy runs to ${word(have)}, so ${p.pages - have} of its ${word(p.pages)} print `
      + 'blank paper: a compositor sets a full forme, and this one has run out of copy. Choose the '
      + 'printer\u2019s notes, paste in more, or choose a smaller fold.';
  }
  const last = Math.min(have, (state.sheet + 1) * p.pages);
  const first = firstFolio();
  // The last sheet of a work is never full, and a compositor fills the chase anyway: the
  // cells beyond the copy print paper and go into the binding. Worth saying, because it is
  // what the bed is showing and the one thing the arithmetic would otherwise skip.
  const blanks = (state.sheet + 1) * p.pages - last;
  return `${sheet}. Your copy runs to ${word(have)}, which is ${sheetCount()} sheet`
    + `${sheetCount() === 1 ? '' : 's'}: this one carries `
    + `${first === last ? `page ${first}` : `pages ${first} to ${last}`}`
    + (blanks > 0 ? `, and the other ${word(blanks)} of it ${blanks === 1 ? 'prints' : 'print'}`
      + ' blank paper, as the last sheet of every work does.' : '.');
}

/** What the bed is a picture of, in layout px: one leaf, or a sheet of leaves. */
function bedBox() {
  if (madeUp() && !reading()) return sheetOf(geom, state.makeUp);
  if (spreading()) return { w: geom.pageW * 2 + geom.pageW * FOLD, h: geom.pageH };
  return { w: geom.pageW, h: geom.pageH };
}

let formePaper = null;
/** An unprinted made-up sheet: the paper of every cell, and nothing on it. */
function blankForme() {
  const key = `${geom.signature}|${state.makeUp}`;
  if (formePaper && formePaper.key === key) return formePaper.value;
  formePaper = { key, value: printForme({ geom, makeUp: state.makeUp, placements: [], recipe: DEFAULTS }) };
  return formePaper.value;
}

let formeInk = null;
/**
 * The forme as it stands with the paper lifted, for whichever side is uppermost.
 *
 * Keyed on the whole recipe and not merely on the setting: the film on the metal is the
 * balls' doing, so a pull that spends the charge -- or a pile that dries out -- has to
 * repaint it. `recipeNow` carries both, and its key order is the order of its own literal.
 */
function inkedNow() {
  const key = `${state.sheet}|${state.forme}|${JSON.stringify(recipeNow())}`;
  if (formeInk && formeInk.key === key) return formeInk.value;
  const placements = madeUp() ? plan().sides[state.forme]
    // A proof leaf is a chase of one: the same picture, one cell, and no imposition to
    // explain it, which is what a visitor who has not made the sheet up yet is owed.
    : [{ number: state.page + 1, col: 0, row: 0, turn: 0, blank: false }];
  formeInk = { key, value: inkedForme({ geom, makeUp: state.makeUp, placements, recipe: recipeNow() }) };
  return formeInk.value;
}

/**
 * What the readout and the line under the sheet are answerable to right now: the whole
 * forme while the bed shows a forme, and the single leaf once the sheet is folded and a
 * page is being read. Measured off ink either way -- which is the whole point of the
 * readout -- so a folded page shows the ink that page actually got, and a forme shows
 * the ink weighted across the pages that share the sheet.
 */
function shown() {
  const item = view.item;
  if (item === null) return null;
  if (reading()) {
    const r = readFace();
    // The page is measured off the forme that carries it, not off the pull that happens
    // to be the press's last: a forme holds eight pages and each of them took its own
    // ink, so a reader turned to page 6 is entitled to the six's own numbers.
    if (r?.forme !== null && r?.forme !== undefined && r.report !== null) {
      // A page read out of a bound leaf is measured for its ink, and set-off is a fact
      // about a piece of paper rather than about a page -- so this view says nothing,
      // which is the same answer a forme gives.
      return { ...r.face.item, report: r.report, ghostPeak: 0, ghostPaper: 0, ghostShows: false };
    }
    return null;
  }
  return item;
}

/* --------------------------------------------------------------- persistence -- */
/* Storage is a convenience, not a dependency: an opaque-origin iframe is allowed to
 * throw on the first touch, and the press must work anyway. */

function save() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({
      state: { ...state }, shop: { ...shop },
      run: run.slice(0, RUN_LIMIT).map((i) => ({ ...i, wetUntil: 0 })), job: { ...job },
      // The ledger travels; the pictures on the shelf are only a window onto it.
      day: { pulls: dayPulls, sheets: [...dayLedger] },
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
  // The ledger is loaded whole or not at all: a commission with a tally that cannot be
  // read is not worth guessing at, and a fresh order book costs a visitor one sentence.
  if (data && data.job && Number.isInteger(data.job.at) && data.job.at >= 0 && data.job.at <= COMMISSIONS.length
      && Number.isInteger(data.job.done) && Number.isInteger(data.job.spoilt)) {
    job = { at: data.job.at, done: data.job.done, spoilt: data.job.spoilt };
  }
  if (Array.isArray(data.run)) {
    run = data.run.filter((i) => i && i.recipe && typeof i.recipe.text === 'string').slice(0, RUN_LIMIT);
    // The rack comes back; the sheet counter has to come back with it, or the next sheet
    // laid on the bed would be given a number the rack has already used and the day's
    // account would quietly count two pieces of paper as one.
    for (const item of run) lastPaper = Math.max(lastPaper, item.paper ?? 0);
  }
  // The day comes back with the rack. A save written before the ledger existed carries the
  // cards and nothing else, and a returning visitor's day must not restart at zero, so the
  // account is rebuilt from whatever the rack came back with -- which is what the line
  // above the rack said for that session anyway, short by exactly the sheets its own shelf
  // had already dropped, and short no further.
  const kept = Number.isInteger(data.day?.pulls) && Array.isArray(data.day?.sheets)
    ? data.day : null;
  if (kept === null) {
    for (const item of run) keepDay(item);
  } else {
    dayPulls = Math.max(0, kept.pulls);
    for (const [paper, g] of kept.sheets) {
      if (Number.isInteger(paper) && WORST.includes(g)) dayLedger.set(paper, g);
    }
  }
}

/* -------------------------------------------------------------------- layout -- */

function relayout() {
  counters.relayout++;
  geom = layout({ text: state.text, sizePt: state.size, leadPt: state.lead, measurePica: state.measure });
  state.page = Math.max(0, Math.min(state.page, geom.pages.length - 1));
  state.sheet = Math.max(0, Math.min(state.sheet, sheetCount() - 1));
  const faces = reading() ? book().faces.length : plan().pages;
  state.leaf = Math.max(0, Math.min(state.leaf, faces - 1));
  paintPager();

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
  // Sizing the sheet is what decides how wide the panel is, and the panel is what decides
  // how much of the sentence the row can show. See `fitPager`.
  fitPager();
}

/**
 * Where the paper begins, measured in the page rather than on the screen.
 *
 * The pinned pull bar measures from the bottom of the window and the bed measures from
 * the top of the document, and the two only meet at a scroll position. Adding the scroll
 * back makes this the same number wherever the reader has scrolled to, which is what a
 * budget has to be: a fact about the layout, not about the moment. The wrapper rather
 * than the bed, because the bed's own padding is height the paper never gets.
 */
function paperTop() {
  return els.sheetwrap.getBoundingClientRect().top + window.scrollY;
}

/** How big the sheet can be on screen. The print itself is unaffected by this. */
/**
 * What the station needs under the paper: the terse line, and the bar.
 *
 * Measured as the distance between two edges rather than as a sum of heights, because the
 * gap belongs to the stylesheet and changes with it -- a pinned bar has no hint beside it
 * at all, and a hint that wraps on a phone is two lines where a desktop gets one. The
 * distance from the bottom of the bar to the bottom of the paper does not care how tall
 * the paper is, so this stays true while the sheet is being resized, which a height
 * summed from a ruler once would not.
 */
function belowPaper() {
  return els.pull.parentElement.getBoundingClientRect().bottom - els.sheetwrap.getBoundingClientRect().bottom;
}

/**
 * The scale the paper gets in the layout the press is showing, in a window the lever is
 * not pinned to.
 *
 * A tall window gives the sheet two thirds of itself -- but a sheet generous enough to
 * take two thirds pushes the lever off the first screen, and the lever is what the whole
 * loop hangs from. Measured in Chromium at 1280 x 800 with the bare two-thirds rule: the
 * paper ended at 716 and the bar at 838, so the commonest laptop met a blank sheet with no
 * visible way to print on it, and had to scroll to find out whether a pull had done
 * anything at all. Two thirds still decides whenever it is the smaller; this is the ceiling
 * that keeps the lever and its line on the same screen as the paper, with 8 px of air. The
 * floor is for a window between 620 px and about 700, where the station genuinely cannot
 * fit and it is better to scroll a little than to be handed a stamp.
 *
 * Both caps are read off the live boxes rather than composed from constants, and that
 * matters more than it looks: the leaf is a fixed point, not a formula. The compositor sets
 * type to fill the room it is given, so a wider bed asks for a bigger page, which changes
 * what the bed is a picture of, which changes the room. A layout cannot be priced from
 * outside itself, which is why `leverPays` asks this question twice instead of doing
 * arithmetic about the two answers.
 */
function tallScale(box) {
  const availW = Math.max(180, els.bed.clientWidth - 20);
  const fits = Math.max(240, window.innerHeight - paperTop() - belowPaper() - 8);
  // Two thirds of the window is the paper's share while the lever lies under it: beyond
  // that the bar is pushed off the first screen, which is a sheet with no visible way to
  // print on it. Standing in the wood beside the sheet that reason no longer applies, and
  // `fits` is the ceiling that still does the protecting -- it is read from the layout
  // being priced, so it already knows the lever is beside the paper, air included.
  //
  // Measured at 1920 x 1080 before this distinction existed: the share capped the leaf at
  // 734 px of a 751 px room while the bed kept 195 px of empty wood beside it and the pull
  // ran 760 px wide underneath -- so the rule written to keep the press on one screen was
  // spending paper on a layout that had already solved that problem a different way.
  const share = els.press.classList.contains('barmost') ? 1 : 0.68;
  const budget = Math.min(Math.max(window.innerHeight * share, 300), 820, fits);
  return Math.min(sheetMax(), availW / box.w, budget / box.h);
}

/**
 * Whether the lever standing in the wood beside the sheet draws a bigger page than the
 * lever lying under it.
 *
 * Beside is not automatically better. The paper pays for the bar in height and for the
 * lever in width, and which is the dearer coin depends on the window. Measured, same copy,
 * 800 px of height: at 1280 wide the middle column is 540 px, the lever takes 127 of them
 * and the leaf still grows from 331 px to 365; at 1150 the column is 410 px, the same 127
 * leave a bed of 255, and the leaf falls to 235 -- less paper than a window a third
 * narrower draws. A rule about a minimum column width gets this wrong at one end or the
 * other, because the two layouts differ in both directions at once.
 *
 * So the decision is the one a printer makes with their eyes on the bench: lay the bed out
 * both ways and keep the way that draws the bigger sheet. `tallScale` reads the boxes, and
 * the two distances it needs -- where the paper starts, and what hangs under it to the
 * bottom of the bar -- are measured between edges that move together with the sheet, so
 * each reading reports its own layout and not the size the sheet happens to be wearing.
 * It costs two forced layouts, measured at 0.5 ms a decision against the 1 ms a resize
 * already takes (headless Firefox, 1280 x 800, median of 20) -- which is what a decision
 * made from the bench rather than from a constant costs.
 */
function leverPays(box) {
  const was = els.press.classList.contains('barmost');
  els.press.classList.add('barmost');
  const aside = tallScale(box);
  els.press.classList.remove('barmost');
  const below = tallScale(box);
  els.press.classList.toggle('barmost', was);
  return aside > below;
}

function bedMetrics() {
  const box = bedBox();
  // The bar is the one piece of chrome the paper pays for in height, and a window short
  // enough to pin it to the bottom of the screen has no height to pay with. So where the
  // sheet lies the tall way -- a leaf, a quarto, an octavo, which is what a press is for --
  // the bench has room beside it and the lever stands there instead: `.press.barmost` in
  // page.html is the layout this decides. A paper the wide way round (a folio, or the book
  // opened flat across two pages) has no spare width beside it and keeps the bar under it.
  // `--bar-below` says what a window *can* do; the aspect says whether this sheet is the
  // tall way round, where there is wood beside it to use; and `leverPays` says whether
  // that wood is worth taking. A window short enough to pin the lever to the bottom of the
  // screen is not asked: the pinned lever costs the paper no height either way, and it has
  // been the layout on a phone on its side since it was written.
  const style = getComputedStyle(els.press);
  const tallWay = box.h > box.w && style.getPropertyValue('--bar-below').trim() === '0';
  const barAside = tallWay && (window.innerHeight < 620 || leverPays(box));
  els.press.classList.toggle('barmost', barAside);
  // A tall window gives the sheet two thirds of itself. A short one -- a phone on its
  // side -- keeps the pull at the bottom of the screen, so when the bar is under the sheet
  // the paper gets the strip of window between the top of the bed and the top of that bar:
  // the bar itself, the 6 px it stands off the edge of the window, and 4 px of clear air.
  //
  // This is measured rather than taken from a ruler once, because the row above the bed
  // is not a fixed height. It grows a second line the moment the sheet offers a fold --
  // "forme 2 of 2 . pages 1, 4, 5, 8, 9, 12, 13, 16" is a long label -- and a constant
  // that was true of a leaf put a made-up sheet under the bar. A sheet you cannot finish
  // seeing beside a bar you cannot reach is neither.
  // What the bar costs the paper: its own height, plus the 6 px it stands off the edge of
  // the window and 4 px of air, when it lies under the sheet -- or, standing beside it,
  // nothing but the wood under the paper and 8 px of air to the bottom of the screen. Read
  // between two edges rather than written down, for the reason `belowPaper` gives.
  let scale;
  if (window.innerHeight < 620) {
    const pinned = barAside
      ? els.bed.getBoundingClientRect().bottom - els.sheetwrap.getBoundingClientRect().bottom + 8
      : els.pull.offsetHeight + 6 + 4;
    // The bar is pinned to the bottom of the window and does not move, so the paper is
    // the only thing that can. A floor here used to be 150 px, which quietly overruled
    // the bar: at 844 x 390 with a folio on the bed -- whose pager label is a second line
    // long -- the room left for paper was 127, and the floor drew the sheet 30 px under
    // the pull bar it was supposed to stay clear of. The number that survives is a guard
    // against a window nobody is printing in, not a promise about legibility.
    scale = Math.min(sheetMax(), Math.max(180, els.bed.clientWidth - 20) / box.w,
      Math.max(40, window.innerHeight - pinned - paperTop()) / box.h);
  } else {
    scale = tallScale(box);
  }
  return { cssW: Math.round(box.w * scale), cssH: Math.round(box.h * scale) };
}

/**
 * The scale a canvas is drawn at, and the scale a finished picture can be drawn at.
 *
 * Both used to be `min(2, devicePixelRatio)`. That cap was written for a laptop and it
 * is wrong on a phone: an Android at devicePixelRatio 3 was handed a canvas two thirds
 * the size of the pixels it is drawn into, and the browser then enlarged the sheet by
 * 1.5x to fill it -- the exact softness the cap exists to prevent, pushed into the
 * compositor where nothing measures it. Measured in the flake's Chromium at 412x915
 * and devicePixelRatio 3: the sheet's canvas held 682 backing pixels for 1023 of
 * screen, and every stroke edge in it was resampled.
 *
 * `deviceScale` is the answer for a canvas this code draws into itself -- a setting of
 * type, the plan of a forme -- where there is no source to run out of. `sampleScale`
 * is the answer for a blit: past the source's own resolution resampling is
 * unavoidable, so it belongs at the edge of the source rather than on top of it.
 */
const deviceScale = () => Math.min(3, window.devicePixelRatio || 1);
const sampleScale = (cssW, srcW) => Math.max(1, Math.min(deviceScale(), srcW / cssW));

/**
 * How much larger than its own print unit the bed may draw a sheet.
 *
 * This was `1` since the first version, and `1` is wrong in the one window that has the
 * room to notice: the press's raster is `PRINT_Q` samples per print unit, so a desktop at
 * devicePixelRatio 1 could be shown two print samples for every screen pixel and was shown
 * one. Measured at 1920 x 1080 with a proof leaf on the bed: the sheet stopped at exactly
 * its own unit -- 491 x 698 -- while the bench kept 193 px of bare wood beside it. The cap
 * was not hiding sampling there; it was refusing resolution the page already had.
 *
 * The bound is the same one `blit` keeps, read from the other side: it caps the canvas at
 * one sample per print sample (`sampleScale`), so the screen runs out of print samples when
 * cssW * deviceScale passes srcW, which is scale = PRINT_Q / deviceScale. Above that the
 * sheet would be drawn from pixels that do not exist, which is what the cap exists for.
 *
 * The floor of 1 is the phone's case rather than a convenience: at devicePixelRatio 3 the
 * compositor resamples whatever size the sheet is drawn at, so honouring 2/3 there would
 * buy no sharpness and cost a legible page.
 */
const sheetMax = () => Math.max(1, PRINT_Q / deviceScale());

let blitScratch = null;

/*
 * Shrinking a printed sheet to a screen, honestly.
 *
 * The press's raster and the bed's canvas are unrelated sizes, so a sheet is usually
 * resized by the browser, and `imageSmoothingQuality: 'high'` is then a promise the
 * rasteriser keeps only near 1:1 -- it is two-point bilinear, four samples out of the
 * sixty a 2.5x shrink steps over. The thing it loses is exactly the thin bright one, so a
 * word space of 8.5 print samples arrived at a desktop at devicePixelRatio 1 as 2 px of
 * paper where its own width is 3.5. Measured over one line of the proof, the gaps under
 * 3 px went from 6 of 12 to 5 of 12 when the resize was halved in two bilinear steps --
 * each step sampling ink, not the paper between words -- and to 2 of 12 by averaging every
 * sample a pixel covers. A page rather than a line of words run together.
 *
 * The average is a box, and a box is the only filter that cannot invent a feature that was
 * not on the sheet: see the paper's own entry in the README for what a hash finer than the
 * raster does when it is *not* averaged.
 */
const DOWNSAMPLE_FROM = 2;
let boxScratch = null;

/** The source's pixels, averaged to w x h. Reads through one scratch canvas. */
function boxAverage(source, srcW, srcH, w, h) {
  if (!boxScratch) boxScratch = document.createElement('canvas');
  const read = boxScratch;
  if (read.width !== srcW || read.height !== srcH) { read.width = srcW; read.height = srcH; }
  const rc = read.getContext('2d');
  rc.drawImage(source, 0, 0);
  const from = rc.getImageData(0, 0, srcW, srcH).data;
  const out = new ImageData(new Uint8ClampedArray(w * h * 4), w, h);
  const px = out.data;
  // Each output pixel sums the samples it covers, weighting the ones at the window's edge
  // by the part of them inside it. The vertical window is 2-3 input rows deep at the ratios
  // this runs at, and the rows are walked in order, so the reads stay in cache: measured
  // 33/33/34 ms for a repaint plus two frames at deviceScaleFactor 1/2/3, inside one frame.
  const rowSum = new Float64Array(w * 4);
  for (let y = 0; y < h; y++) {
    const y0 = (y * srcH) / h, y1 = ((y + 1) * srcH) / h;
    rowSum.fill(0);
    for (let nextIn = Math.floor(y0); nextIn < Math.ceil(y1) && nextIn < srcH; nextIn++) {
      const wy = Math.min(y1, nextIn + 1) - Math.max(y0, nextIn);
      const base = nextIn * srcW * 4;
      for (let x = 0; x < w; x++) {
        const x0 = (x * srcW) / w, x1 = ((x + 1) * srcW) / w;
        let xi = Math.floor(x0);
        for (; xi < Math.ceil(x1) && xi < srcW; xi++) {
          const wx = wy * (Math.min(x1, xi + 1) - Math.max(x0, xi));
          if (wx <= 0) continue;
          const o = (x * 4);
          const i = base + xi * 4;
          rowSum[o] += wx * from[i];
          rowSum[o + 1] += wx * from[i + 1];
          rowSum[o + 2] += wx * from[i + 2];
          rowSum[o + 3] += wx * from[i + 3];
        }
      }
    }
    const area = (y1 - y0);
    for (let x = 0; x < w; x++) {
      const ax = ((x + 1) * srcW) / w - (x * srcW) / w;
      const a = area * ax;
      const o = x * 4, t = y * w * 4;
      px[t + o] = rowSum[o] / a;
      px[t + o + 1] = rowSum[o + 1] / a;
      px[t + o + 2] = rowSum[o + 2] / a;
      px[t + o + 3] = rowSum[o + 3] / a;
    }
  }
  return out;
}
/**
 * Put a printed raster on the bed.
 *
 * The raster is the press's (forme.PRINT_Q) and the canvas is the screen's, so this
 * is a resize of a finished sheet, smoothed the way a sheet looks when you hold it
 * further off. Never the other way round: upscaling a small raster would show the
 * sampling rather than the printing.
 */
function blit(canvas, source, srcW, srcH, cssW, cssH) {
  const q = sampleScale(cssW, srcW);
  const w = Math.max(1, Math.round(cssW * q)), h = Math.max(1, Math.round(cssH * q));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  canvas.style.width = `${cssW}px`; canvas.style.height = `${cssH}px`;
  // A forme arrives as a canvas already; a proof leaf arrives as the ink model's own
  // pixels, which need a canvas to be scaled from. Both are then treated the same way.
  if (!(source instanceof HTMLCanvasElement)) {
    if (!blitScratch) blitScratch = document.createElement('canvas');
    if (blitScratch.width !== srcW || blitScratch.height !== srcH) { blitScratch.width = srcW; blitScratch.height = srcH; }
    blitScratch.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(source), srcW, srcH), 0, 0);
    source = blitScratch;
  }
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  // Average down rather than resample down, when the ratio takes the choice away.
  const ratio = Math.max(srcW / w, srcH / h);
  if (ratio > DOWNSAMPLE_FROM) {
    ctx.putImageData(boxAverage(source, srcW, srcH, w, h), 0, 0);
  } else {
    ctx.drawImage(source, 0, 0, srcW, srcH, 0, 0, w, h);
  }
  // The glass magnifies *this*: the same canvas, the same shrink. Recorded here rather than
  // printed again on demand, so what a reader sees through the glass cannot be a different
  // sheet from the one lying under it.
  view.bed = { source, srcW, srcH, cssW, cssH };
}

/*
 * The glass over the sheet. `glass.js` holds why one print sample per screen pixel is the
 * magnification and why there is only one; this is the holding of it.
 *
 * A mouse asks for the glass by hovering, which costs nothing and is found by accident. A
 * finger has to be told, and the telling is one sentence in the docket above the bed, which
 * stops being said the first time the glass is taken up. Two places were tried for it before
 * the docket: a glass lying ready in the middle of the paper hides the page it is meant to
 * invite you to, and a plate on the bed's wood -- which is where its readout still lives, and
 * where it is wanted only while the glass is up -- lay across the foot of the print: the last
 * two lines of type over half the leaf's width at 1280 x 800, and a fifth of the whole leaf
 * at 844 x 390, where a leaf is 157 px wide and the chip wrapped.
 *
 * And because a sweep across the bed used to be a tap that happened to move, the movement
 * that lifts the glass also stands the pull down: nobody should be charged a sheet of paper
 * for looking at one.
 */
// Short on purpose, and measured for it: 79 px of italic, plus the client's name, the ask
// and the three gaps, is 303 px of row -- the docket on the narrowest phone this is laid out
// for is 318. A longer sentence (drag on the sheet for the glass is 140 px) wrapped there,
// and a wrapped sentence is a line the leaf pays for and then takes back, which is paper
// moving under a reader's hands.
const GLASS_NOTE = 'drag for the glass';
const glass = { on: false, tried: false, at: null, quiet: false, block: 1, field: null };
/** How big a print sample is drawn when the glass was raised from the fault's ring. */
const RING_GLASS_BLOCK = 2;

function paintGlass() {
  const bed = view.bed;
  if (!bed || glass.at === null) return;
  const at = glassAt({
    x: glass.at.x, y: glass.at.y, cssW: bed.cssW, cssH: bed.cssH, srcW: bed.srcW, srcH: bed.srcH,
    block: glass.block,
  });
  els.glass.style.transform = `translate(${at.css.x}px, ${at.css.y}px)`;
  drawGlass(els.glassCanvas, bed.source, at, deviceScale());
  // The plate at the foot of the bed says what the glass is doing. It used to be the line
  // under the bed, which is in the flow: the readout is longer than a verdict, so it grew a
  // second line, which shortened the sheet's height budget, which resized the paper under
  // the glass as it was being dragged (found by a phone probe tapping at a sheet that had
  // quietly moved out from under the finger). Nothing the glass says may move the paper.
  glass.field = { x: at.src.x, y: at.src.y, side: at.src.side, block: at.block, mag: at.mag,
    cross: at.cross };
  els.bednote.textContent = `${at.mag.toFixed(1)}× · ${at.said}`;
  keepPlateClear(at);
}

/**
 * Keep the plate out from under the lens, or take it away.
 *
 * The chip stands on the wood at the foot of the bed, and a lens called from the foot of the
 * paper hangs over the same wood, so the gesture hides the one sentence that explains it.
 * Measured at 1280 x 800 with the pointer at the bottom of the leaf: 71 px of clear wood to
 * the lens's left, 71 to its right, against a chip 188 px wide. What the reader got was
 * `2.7× · 1 sample =` with the rest under brass. A caption cut in half is worse than no
 * caption -- it states half a claim, and it looks like the app's arithmetic ran out, which is
 * exactly what it had.
 *
 * So the plate has three answers, in order, and each is measured against the box the reader
 * would actually receive rather than against a width written down here:
 *
 * 1. its own sentence, wherever the lens is not;
 * 2. `saidShort` -- `2.7× · 1×1 px`, the same claim with the words taken out -- which clears a
 *    157 px band and so rescues a window like 1120 x 840, where the full sentence does not fit;
 * 3. nothing at all, which is what the plate's own opacity fade is for.
 *
 * The dodge is sideways and the chip is absolutely positioned, which is the whole reason it is
 * allowed here: it cannot move the paper, and `paintGlass` has already been told not to. Where
 * the stylesheet pins the chip between both edges (`press.barmost .bednote`) its width belongs
 * to the bed rather than to its sentence, so only the last two answers are available -- show it
 * at home, or withdraw it. Giving a pinned chip a new `left` would stretch it from there to the
 * old `right`, which is a wider bug than the one being fixed.
 */
function keepPlateClear(at) {
  const note = els.bednote;
  const wood = note.offsetParent;
  // `.bednote{left:14px}` is the only rule that puts the chip anywhere, so the wood it
  // stands on is the bed's own padding box less that offset twice. `getComputedStyle` is no
  // use for asking whether the stylesheet pinned the other edge too: for a positioned box it
  // reports the *used* length, so `right` reads `349px` on a chip that was never given one.
  // The width says it instead -- a chip stretched between both edges already has all the wood.
  const pad = 14;
  const gap = 8;
  // A chip pinned between both edges takes its width from the bed, not from its sentence, so
  // the two moves that remain are showing it at home and withdrawing it -- shortening it would
  // change nothing, and giving it a new `left` would stretch it from there to the old `right`.
  // That is the whole of the narrow layouts, where the lens is over the foot of the bed for
  // most of the leaf: 844 x 390 measures 33 px of clear wood on either side of it.
  const pinned = note.offsetWidth >= wood.clientWidth - 2 * pad;
  const bed = wood.getBoundingClientRect();
  const lens = els.glass.getBoundingClientRect();
  // Measured from where the chip stands when it has not been moved, not from where it is:
  // deciding from the moved box makes the next frame find it clear, puts it back, and the chip
  // flickers between two places along a boundary nobody asked for. Its bottom is the
  // stylesheet's, so the vertical pair does not depend on `left` either.
  const box = note.getBoundingClientRect();
  const home = bed.left + pad;
  const hits = (x, w) => lens.left < x + w && lens.right > x
    && lens.top < box.bottom && lens.bottom > box.top;
  // Home, then past the lens on either side, clamped to the wood. Where the bed has no clear
  // strip the clamped candidate is the home again, so "there is nowhere" and "there is a
  // place" are answered by the same test rather than by a second branch that can drift.
  const places = (w) => [home,
    Math.min(Math.max(lens.right + gap, home), bed.right - pad - w),
    Math.max(Math.min(lens.left - gap - w, bed.right - pad - w), home)];
  const spot = () => places(note.offsetWidth).find((x) => !hits(x, note.offsetWidth)) ?? null;
  // A pinned chip has no side to dodge to, so its home is the only place it can be shown.
  let x = pinned ? (hits(home, note.offsetWidth) ? null : home) : spot();
  if (x === null && !pinned) {
    note.textContent = `${at.mag.toFixed(1)}× · ${at.saidShort}`;
    x = spot();
  }
  note.classList.toggle('gone', x === null);
  note.style.left = x === null || Math.abs(x - home) < 0.5 ? '' : `${Math.round(x - bed.left)}px`;
}

function raiseGlass(x, y, type, block = 1) {
  glass.at = { x, y };
  // The step in is the ring's to ask for, and it is asked for every time the glass is
  // raised from there rather than remembered: a pointer sweeping the sheet after a ring is
  // somebody reading a page, not somebody still hunting for a fault.
  glass.block = block;
  els.glass.classList.add('on');
  els.bednote.classList.remove('gone');
  glass.on = true;
  // A mouse hovering is already the finished gesture. A finger is not: until it leaves the
  // paper the browser may still decide the movement was a scroll, and a gesture that got
  // taken away must not spend the invitation -- one accidental flick down the page would
  // otherwise teach a visitor that the paper does nothing.
  if (type !== 'touch') glassUsed();
  paintGlass();
}

function setGlassDown() {
  if (!glass.on) return;
  glass.on = false;
  glass.at = null;
  glass.field = null;
  els.glass.classList.remove('on');
  els.bednote.classList.add('gone');
  els.bednote.style.left = '';
  if (glass.quiet) {
    glass.quiet = false;
    paintSlip();
  }
}

/**
 * Records that somebody has looked through the glass, and hands the docket back.
 *
 * The invitation is said once. A mouse earns it by hovering and a finger by a drag the
 * browser let finish, and either way the sentence has done its work the first time; a
 * gesture the browser took away -- a flick down the page that grazed the paper -- never
 * calls this, because nobody ever made it. Said here rather than at each call site so a
 * pointer lift and a finger lift cannot drift apart.
 *
 * Taking the sentence out shortens the docket, and a shorter docket moves the paper. The
 * sentence is chosen short enough never to need a line of its own (see GLASS_NOTE), but that
 * is a measurement of three windows and not a law: where a client's name is long enough to
 * push it onto a second line, the removal waits for the glass to come down rather than
 * happening over the sheet somebody is looking through. The check
 * `the paper did not move under the glass` is what keeps this honest, and a two-line
 * invitation is what wrote it.
 */
function glassUsed() {
  if (glass.tried) return;
  // Asked before the flag moves: after it, nothing is ever inviting. And nothing is repainted
  // unless the docket was saying the sentence, which is at most once a sitting -- the glass
  // goes over a page a dozen times and the docket is not to be rewritten each time.
  const said = inviting();
  glass.tried = true;
  if (!said) return;
  if (glass.on) glass.quiet = true;
  else paintSlip();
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
  const q = deviceScale();
  const cssH = Math.min(300, Math.round(cssW / geom.pageW * geom.pageH));
  const r = paintSetting(els.galley, { geom, pageIndex: state.page, cssW, cssH, q });
  return r;
}


/** What the canvas on the bed is, for anybody who cannot see it. Both are needed, because
 *  with the paper lifted it is a different object and asks to be touched for a different
 *  reason -- though what a tap does is the same, and must stay the same. */
const READING_SHEET = 'The sheet on the press bed. Activate to pull an impression. The arrow keys move the glass over it; Escape lays the glass down.';
const READING_LIFTED = 'The inked forme, with the paper off the bed: the type reversed, as it stands in the chase. '
  + 'Activate to lay the paper down and pull an impression. The arrow keys move the glass over it; Escape lays the glass down.';

/* --------------------------------------------------- the fault, ringed on the sheet -- */

/**
 * What the ring means, in the two sentences the readout already makes.
 *
 * The press can say which *kind* of fault a sheet is and where the worst of it lies, and
 * it cannot say which letter: the type is a raster by the time the film is laid (see
 * `typeField` in forme.js), so there is no spelling to name and no honest sentence that
 * pretends otherwise. What there is, is a place -- which is what a loupe is for.
 */
const FAULT_WORDS = {
  short: 'the thin strokes of the type have dropped out, and are worst here',
  fouled: 'the whites inside the letters have closed, and are worst here',
};

/**
 * Which fault, if any, the sheet under the reader's eyes should be ringed for.
 *
 * `grade` decides that, and the marker follows its order and its bounds rather than
 * keeping a second opinion about what counts as bad: a ring drawn for a fault the press is
 * not complaining about would contradict the sentence underneath the sheet. A sheet whose
 * report predates the boxes -- one carried over from an older sitting -- has none, and gets
 * no ring rather than a guessed one.
 */
function faultFor(shown) {
  const report = shown?.report;
  const where = report?.where;
  if (where === null || where === undefined) return null;
  const g = grade({ report, ghostPeak: 0, ghostPaper: 0 });
  if (g === GRADE.SHORT && where.short !== null) return { kind: 'short', box: where.short };
  if (g === GRADE.FOUL && where.fouled !== null) return { kind: 'fouled', box: where.fouled };
  return null;
}

function hideFault() {
  els.faultMark.hidden = true;
}

/**
 * Ring the worst of it, in the samples the bed is showing.
 *
 * The box arrives in the same samples `blit` shrank the sheet from, so the conversion is
 * the same one the sheet got -- one ratio, read off `view.bed` rather than worked out
 * again here -- and the ring cannot drift away from the print it belongs to.
 *
 * A few samples of paper go between the fault and the ring, because a stroke drawn tight
 * against a letter hides the edge of it that failed. The 44 px floor is the touch target;
 * CSS does not tell the position when it grows the box, so the centring happens here or a
 * small fault would be ringed beside itself. Then the ring is kept on the paper: one that
 * hangs off the leaf into the wood is pointing at the bench.
 */
function markFault(kind, box) {
  const bed = view.bed;
  if (bed === null || bed === undefined || box === null) {
    hideFault();
    return;
  }
  const [x, y, w, h] = box;
  const k = bed.cssW / bed.srcW;
  // Ten samples of clear paper between the fault and the stroke. At seven, which is where
  // this started, the stroke ran through the serifs of the letter it was accusing.
  const pad = 10 * k;
  let left = (x * k) - pad;
  let top = (y * k) - pad;
  let width = (w * k) + (2 * pad);
  let height = (h * k) + (2 * pad);
  if (width < 44) {
    left -= (44 - width) / 2;
    width = 44;
  }
  if (height < 44) {
    top -= (44 - height) / 2;
    height = 44;
  }
  left = Math.max(0, Math.min(left, bed.cssW - width));
  top = Math.max(0, Math.min(top, bed.cssH - height));
  const ring = els.faultMark;
  ring.style.left = `${Math.round(left)}px`;
  ring.style.top = `${Math.round(top)}px`;
  ring.style.width = `${Math.round(width)}px`;
  ring.style.height = `${Math.round(height)}px`;
  const said = `The press says ${FAULT_WORDS[kind]}. Activate to bring the glass over this at ${RING_GLASS_BLOCK} × ${RING_GLASS_BLOCK} pixels a sample.`;
  ring.setAttribute('aria-label', said);
  ring.title = said;
  ring.hidden = false;
}

/**
 * Whether the bed is not allowed to change yet.
 *
 * The press commits the new sheet to `view` while it works, and `paintBed` renders whatever
 * `view` holds, so anything else that asks for the bed during a pull paints the finished
 * print onto the paper with the plate nowhere near it. That is not hypothetical: the resize
 * observer fires when the web fonts settle the copy and the leaf changes size, and on
 * arrival that lands in the frame after the cold raster lets go of the thread. Measured
 * 2026-12-05 in Chromium at 1280x800, witnessing every blit of the leaf: the print went on
 * the paper at 487 ms, with the plate at the top of its travel and none of the paper
 * covered -- and the press's own contact repaint followed it at 806 ms, which is why every
 * still of the finished page looks correct.
 *
 * The bed is therefore locked between the plate starting down and the contact that uncovers
 * it, which is the one window in which the sheet under it is still a secret. Nothing is
 * lost by a skipped repaint: contact always paints the bed, so a leaf that resized in the
 * meantime is measured and drawn a third of a second later, under the iron.
 */
let bedLocked = false;

function paintBed() {
  if (bedLocked) return;
  counters.bed++;
  // The sheet may have changed under the glass -- a new pull, a turned leaf, a resized
  // window -- so re-cut it from whatever the bed is now showing. Deferred one microtask so
  // it runs after every return path in here, all of which blit a sheet.
  queueMicrotask(() => { if (glass.on) paintGlass(); });
  // The line under the paper is written here rather than at the end of each branch, because
  // it is part of what the paper pays for in height: `belowPaper` reads the bar's bottom
  // against the sheet's, and the line is between them. Written after the metrics it sized
  // every sheet against the *previous* state's sentence, and a state that lengthens the line
  // pushed the bar off the screen -- measured at 390 x 844, lifting the paper took the bar
  // from 784 to 842 against a window 844 tall, with the leaf 435 px either way. Now the leaf
  // pays, which is what every other line above and below it does. The sentence wraps to the
  // column, not to the sheet, so writing it first cannot make itself wrong.
  hint(bedSummary());
  // Same reason, one storey up: the docket is *above* the paper, so the height of its note
  // is part of what the paper pays for -- and a pull writes that note ("a tinted sheet,
  // which the terms refuse" is a second line) after it has already computed the print. At
  // 390 x 844 that cost the leaf 23 px it had not budgeted and clipped 15 px off the bottom
  // of the pull bar. Called here so the chrome over the bed is always current when the bed
  // measures; the calls after the print stay, because the slip changes on states that do not
  // repaint the bed at all.
  paintSlip();
  const m = bedMetrics();
  view.metrics = m;
  const folded = reading();
  const leaf = folded ? readFace() : null;
  // A recto is bound at its left and a verso at its right, which is why the two edges of
  // an open book do not look alike. It follows the folio, not the forme: which side of the
  // paper the press printed first has nothing to do with which way the leaf turns. Both
  // sides get a class of their own -- toggling one and leaving the other to absence gave
  // every recto in the copy no gutter and no fore-edge at all, and no pixel statistic
  // noticed, because the shading is a shadow outside the canvas rather than ink inside it.
  const open = folded && spreading() ? readSpread() : null;
  const isVerso = folded && open === null && leaf !== null && leaf.face.number % 2 === 0;
  els.sheetwrap.classList.toggle('book', folded);
  els.sheetwrap.classList.toggle('spread', open !== null);
  els.sheetwrap.classList.toggle('verso', isVerso);
  els.sheetwrap.classList.toggle('recto', folded && !isVerso && open === null);
  // A leaf of the copy is not a wet sheet, and a bed with the paper lifted off it shows
  // iron rather than paper: the sheen belongs to the one case where there is fresh work
  // lying under the reader's hands.
  els.sheetwrap.classList.toggle('wet', sheetWet() && !folded && !state.lifted);
  // A ring left over from the last sheet would accuse this one, so every path out of here
  // begins with none and only the two that show ink this shop pulled put one back.
  hideFault();
  if (folded) {
    // The copy: the ink that is on the paper, seen at the size the leaf is and never
    // enlarged. Either an opening -- two leaves with the fold between them -- or one leaf,
    // cropped out of the forme that carries it and turned back upright. A face with no pull
    // behind it is the paper of a leaf that has not been printed yet, and the line under the
    // bed says which of the two.
    if (open !== null) {
      const src = spreadSource(open);
      blit(els.sheet, src.canvas, src.w, src.h, m.cssW, m.cssH);
    } else if (leaf?.forme !== null) {
      blit(els.sheet, cropLeaf(leaf.forme, leaf.face), leaf.forme.leaf.w, leaf.forme.leaf.h, m.cssW, m.cssH);
    } else {
      const rr = raster(geom);
      blit(els.sheet, blankSheet(rr.w, rr.h).recto, rr.w, rr.h, m.cssW, m.cssH);
    }
    return;
  }
  if (state.lifted) {
    // The paper is off the bed, so the bed is the chase: iron, type, and the film the
    // balls laid on both. The mirror is not a flourish -- it is what the metal is.
    const inked = inkedNow();
    blit(els.sheet, inked.canvas, inked.w, inked.h, m.cssW, m.cssH);
    els.sheet.setAttribute('aria-label', READING_LIFTED);
    return;
  }
  els.sheet.setAttribute('aria-label', READING_SHEET);
  if (madeUp()) {
    const shownForme = view.forms[state.forme] ?? blankForme();
    blit(els.sheet, shownForme.canvas, shownForme.w, shownForme.h, m.cssW, m.cssH);
    // Asked of the forme under the reader's eyes, not of the last pull: a sheet has two
    // formes and they are not equally good, and the ring must answer the side on the bed.
    const marked = faultFor({ report: shownForme.report });
    if (marked !== null) markFault(marked.kind, marked.box);
    return;
  }
  const r = raster(geom);
  const src = view.buffers ?? blankSheet(r.w, r.h);
  const side = state.side === 'verso' ? 'verso' : 'recto';
  blit(els.sheet, src[side], src.w ?? r.w, src.h ?? r.h, m.cssW, m.cssH);
  // The fault is on the face the press pulled. Turn the leaf over and what shows is the
  // bite and the show-through, mirrored -- so the ring stays with the face rather than
  // pointing at a back that has its own, different, story to tell.
  const marked = state.side === 'verso' ? null : faultFor(view.item);
  if (marked !== null) markFault(marked.kind, marked.box);
}

/*
 * Taking the sheet away.
 *
 * The page a visitor has just made is the one thing the shop cannot keep for them: there is
 * nowhere here to keep it, and a screenshot of a browser window is not a printed sheet -- it
 * carries the window, and it carries the sheet at the size the window could show. So the
 * export takes `view.bed.source`, which is the raster the press actually worked at and which
 * `blit` shrinks for the screen a line later. Measured on a proof leaf at 1280 x 800: the
 * bed is handed **982 x 1,395** samples and paints **347 px** of them, so the file is
 * sharper than the page -- the only honest reason for it to exist.
 *
 * One derivation, not two. `renderThumb` re-computes a sheet from its recipe because a card
 * has to outlive the pull and the resize; the export is about the sheet under the reader's
 * eyes, so it reads the pixels that are on the bed and cannot disagree with them.
 *
 * A phone with a share sheet gets a file it can put anywhere; everywhere else it is a
 * download. Neither outcome is observable from inside the page -- a sandboxed frame can
 * refuse both without saying so -- so the sentence says what was written rather than that it
 * arrived, and names the way out when the press is a guest in somebody else's window.
 */
const pngName = () => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  // The make-up is the one word that says what the paper is: a leaf, a folio, a quarto.
  return `handpress-${state.makeUp}-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.png`;
};

/**
 * The bed's own raster as a PNG, or null when nothing has been painted yet.
 *
 * Checks ask for this rather than for the button's outcome, because the file is the fact;
 * the click is the same call with a download attached to it.
 */
async function sheetPng() {
  const bed = view.bed;
  if (bed === undefined || bed === null) return null;
  const blob = await new Promise((done) => bed.source.toBlob(done, 'image/png'));
  if (blob === null || blob === undefined) return null;
  return { blob, name: pngName(), w: bed.srcW, h: bed.srcH };
}

/** Write the bed out and say so, through the share sheet where there is one. */
async function keepSheet() {
  const png = await sheetPng();
  if (png === null) {
    els.kept.textContent = 'Nothing on the bed to save yet.';
    return { ok: false, why: 'nothing on the bed' };
  }
  let how = 'download';
  const file = new File([png.blob], png.name, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] }) === true) {
    try {
      await navigator.share({ files: [file], title: 'A sheet off the hand press' });
      how = 'share';
    } catch (err) {
      // Taken up and put back is not a fault of the press's, and nothing was written.
      if (err?.name === 'AbortError') return { ok: false, why: 'put back' };
    }
  }
  if (how === 'download') {
    const url = URL.createObjectURL(png.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = png.name;
    document.body.append(a);
    a.click();
    a.remove();
    // The browser needs the object URL only until it has the bytes in hand.
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  els.kept.textContent = `wrote ${png.name} \u2014 ${png.w} by ${png.h} samples, the press\u2019s own and not the screen\u2019s`
    + (window.self !== window.top ? '. If nothing came, this frame will not let a file out: open the press in its own tab' : '');
  return { ok: true, how, name: png.name, bytes: png.blob.size, w: png.w, h: png.h };
}

/**
 * The line under the bed, for whichever sheet is on it.
 *
 * It used to be written only by the pull, which meant the sentence survived until the
 * window changed size and the bed repainted the sheet without it: an inked leaf with
 * nothing to say about itself. Deriving it from the sheet is the same information and
 * cannot go missing, because there is no path that paints a sheet without painting this.
 */
/*
 * The sentence the pager has just been asked to say, in full, whatever the row let it
 * show. Checks ask this for the facts -- which forme, which folios, which sheet -- because
 * those are facts about the press, and the row is a fact about the window.
 */
let pagerFull = '';
/** The same sentence cut to complete thoughts, short to long. See `fitPager`. */
let pagerTiers = [''];

/**
 * Show the longest of the pager's sentences that the row has room for.
 *
 * `pagerTiers` runs short to long and every entry is a complete thought, so what is left
 * when the room runs out is a shorter fact rather than a broken one. The alternative -- the
 * one this replaced -- was one long sentence and an ellipsis, which at 844 x 390 printed
 * "the copy · page 1 of 1..." over a work of nineteen pages: the cut was not merely ugly, it
 * asserted that the book had one page in it. A truncation cannot be made honest by cutting
 * carefully, because any prefix of a sentence is a claim about what the sentence said.
 *
 * Measured rather than chosen by width in advance: the room the label gets is whatever the
 * verbs and the arrows leave, which moves with the font that loaded and the words the copy
 * has. Falling back to the empty string is intentional -- no label beats a wrong one, and
 * the line under the bed still says the whole thing.
 *
 * It is re-runnable because the row is not final when the press asks for it: the verbs are
 * hidden by the same pass that paints this, and the panel is only as wide as the sheet the
 * bed is about to paint. Both of those moved the box after the measurement in the first
 * version, which is how a tier chosen as fitting came to be ellipsized on screen -- so
 * `relayout` measures again, once the paper has been sized.
 */
function fitPager() {
  const el = els.pageLabel;
  el.textContent = pagerFull;
  if (el.scrollWidth <= el.clientWidth) return;
  let shown = '';
  for (const tier of pagerTiers) {
    el.textContent = tier;
    if (el.scrollWidth > el.clientWidth) break;
    shown = tier;
  }
  el.textContent = shown;
}

/**
 * What the two arrows mean, which is one thing on this press: go on to the next thing
 * you are looking at. The next page of a proof; the other side of a made-up sheet, which
 * is what turning the sheet *is*; the next leaf of a folded one.
 */
function paintPager() {
  const p = plan();
  // The grid gives the book the middle when the copy is open. See `main.reading`.
  els.main.classList.toggle('reading', reading());
  let tiers = [];
  if (reading()) {
    const faces = copyFaces();
    const at = cursor();
    const face = faces[at];
    // The copy is the work, so the label counts the work: which folio, of how many, on
    // which sheet of paper -- and whether that sheet has had its ink yet. Open flat it
    // names both pages of the opening, because a reader is looking at two of them and the
    // arrows move both.
    const on = spreading() ? spreadFaces(readSpread()) : [face];
    const first = on[0];
    const last = on[on.length - 1];
    const which = on.length === 1 ? `page ${face.number}` : `pages ${first.number}\u2013${last.number}`;
    const blank = on.filter((f) => f.item === null);
    const long = `the copy \u00b7 ${which} of ${faces.length} \u00b7 sheet ${face.sheet + 1} of ${book().sheets}`;
    tiers = [
      on.length === 1 ? `${face.number} of ${faces.length}` : `${first.number}\u2013${last.number} of ${faces.length}`,
      `${which} of ${faces.length}`,
      `the copy \u00b7 ${which} of ${faces.length}`,
      long,
    ];
    // An opening of two cannot be called "not printed" when one page of it has had its
    // turn on the bed, so the count says how much of what you can see is still paper.
    if (blank.length !== 0) tiers.push(`${long} \u00b7 ${blank.length === on.length ? 'not printed' : 'one page blank'}`);
    els.prevPage.disabled = at === 0;
    els.nextPage.disabled = at >= faces.length - 1;
  } else if (madeUp()) {
    const folios = p.sides[state.forme].map((x) => x.number).sort((a, b) => a - b).join(', ');
    const forme = `forme ${state.forme + 1} of 2`;
    tiers = [`${state.forme + 1} of 2`, forme, `${forme} \u00b7 pages ${folios}`];
    // Tiers are dropped from the end, so the sheet clause is the first thing to go, and that
    // is the right order: which folios are locked up cannot be read off the metal by anybody
    // who is not a printer, while the sheet count is said twice over -- in the slip above the
    // bed and in the note under it ("which is 2 sheets: this one carries pages 9 to 14"). A
    // one-sheet job never says it at all: there is nothing to be one of.
    if (sheetCount() > 1) tiers.push(`sheet ${state.sheet + 1} of ${sheetCount()} \u00b7 ${forme} \u00b7 pages ${folios}`);
    els.prevPage.disabled = state.sheet === 0 && state.forme === 0;
    // At the last forme of the last sheet the arrows used to stop, which quietly meant that a
    // printer who set a book of one sheet could print exactly one copy of it. The chase is
    // still standing and the paper under it is finished, so the arrow's next stop is the
    // first forme again with fresh paper — the next sheet of the edition. It is offered only
    // once both sides exist, because otherwise the arrow would walk off a half-made sheet.
    els.nextPage.disabled = state.sheet === sheetCount() - 1 && state.forme === 1 && !chaseInked();
  } else {
    tiers = [`${state.page + 1} of ${geom.pages.length}`, `page ${state.page + 1} of ${geom.pages.length}`];
    els.prevPage.disabled = state.page === 0;
    els.nextPage.disabled = state.page >= geom.pages.length - 1;
  }
  // The back of a leaf and the second forme of a sheet are different ideas, and showing
  // both words for them in the same place would invite somebody to look for a difference
  // that is not there. One control per idea, and the sheet says which it is offering --
  // including on the arrows, which step a leaf of the book, a side of the sheet, or a
  // leaf of the copy depending on what is on the bed.
  const step = reading() ? 'leaf' : madeUp() ? 'forme' : 'page';
  els.prevPage.setAttribute('aria-label', `Previous ${step}`);
  els.nextPage.setAttribute('aria-label', `Next ${step}`);
  els.makeUpNote.textContent = fitNote();
  els.flip.hidden = madeUp();
  // A printer looks at the inked type before laying paper, so the verb belongs with the
  // sheet rather than with the ink. It goes when the sheet goes: folded into a book, the
  // paper has left the press and there is no forme standing under it to look at.
  els.lift.hidden = reading();
  els.lift.setAttribute('aria-pressed', String(state.lifted));
  els.lift.textContent = state.lifted ? 'lay the sheet' : 'lift the sheet';
  els.fold.hidden = !madeUp();
  els.fold.disabled = !foldable();
  els.fold.setAttribute('aria-pressed', String(reading()));
  els.fold.textContent = reading() ? 'open it flat' : 'fold it';
  pagerTiers = tiers;
  pagerFull = tiers[tiers.length - 1];
  // The whole sentence lives here, where a pointer can find it, because the words on the
  // row are now deliberately only part of it.
  els.pageLabel.title = pagerFull;
  fitPager();
}

async function stepPager(delta) {
  if (reading()) {
    const faces = copyFaces();
    // An opening turns two faces at once, which is what a hand does to a book. The cursor
    // stays on a recto so that the opening it lands in is the one the reader expects --
    // pages 2-3, then 4-5 -- rather than sliding one page sideways.
    const step = spreading() ? 2 * Math.sign(delta) : delta;
    state.leaf = Math.max(0, Math.min(faces.length - 1, state.leaf + step));
    const at = cursor();
    const open = spreading() ? readSpread() : null;
    const turned = open === null ? [faces[at]] : spreadFaces(open);
    // A gathering that is not on the bed has no forme in memory: the copy is re-printed
    // from the recipe of the pull that made it. That is a second of the press's own work,
    // so it is said before it is done rather than paid for in a silent screen. An opening
    // can owe two of them, since the pages that face each other were printed on opposite
    // sides of the paper.
    if (turned.some((f) => f.item !== null && !heldForme(f))) {
      hint([`re-printing sheet ${turned[0].sheet + 1} from the recipe it was pulled with`, '']);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }
    paintBed(); paintPager();
    // A leaf of a forme nobody has pulled has no measurement to make, and the dashes are
    // already the press's answer for that -- the same answer a fresh quire gets. Writing
    // the number of a page that does not exist would be the worse kindness.
    const seen = shown();
    if (seen === null) clearReadout(); else readout(seen);
  } else if (madeUp()) {
    // The formes go on the press one after another: both sides of one sheet, then the
    // next sheet and a different chase. Stepping across that boundary is not turning the
    // same paper over -- it is a new quire, with nothing printed on it yet -- so what was
    // printed is put away and the bed goes back to blank paper.
    const last = sheetCount() * 2 - 1;
    const wanted = state.sheet * 2 + state.forme + delta;
    // Wrapping is the edition, not a loop: it happens in one place only, off the end of the
    // last forme of the last sheet, and only when that paper is finished. Anywhere else the
    // arrows stop where the book stops.
    const wrapped = wanted > last && chaseInked();
    const at = wrapped ? 0 : Math.max(0, Math.min(last, wanted));
    const sheet = Math.floor(at / 2);
    if (sheet !== state.sheet) {
      state.sheet = sheet;
      state.folded = false; state.leaf = 0;
      view = { item: null, buffers: null, metrics: view.metrics, forms: [null, null], formIds: [null, null] };
      dropCopiedFormes();
    }
    state.forme = at % 2;
    paintBed(); paintPager();
    // The readout measures the sheet on the bed, so it has one rule here and no need for
    // two: a bed with nothing printed on it -- a fresh quire, or a forme nobody has pulled
    // -- is dashes, whether the last arrow changed the sheet or not.
    if (view.item === null) clearReadout(); else readout(shown());
  } else {
    state.page = Math.max(0, Math.min(geom.pages.length - 1, state.page + delta));
    relayout();
  }
  save();
}

/** Nothing on the bed, so nothing measured: the four numbers go back to dashes. */
function clearReadout() {
  for (const el of [els.rLanded, els.rDensity, els.rSilt, els.rSoil, els.rBite]) el.innerHTML = '\u2014';
  verdict('Nothing on the bed', 'Print a forme and these four numbers are measured off the ink that landed, not read back off the dials.');
}

/**
 * Whether the paper on the bed is wet enough to mark the next sheet laid on it.
 *
 * One number with the drying rack, which rings the same sheet: `wetUntil` is stamped when
 * the paper comes off the platen and nothing else puts it right, so the sheen on the leaf
 * under a reader's hands and the ring on its card cannot disagree -- including on arrival,
 * where the sheet is the shop's own proof and was printed seconds ago.
 *
 * The warning line's question is narrower, and deliberately so: it also asks whether the
 * next sheet lands on wet ink at all, which a plain wet sheet does not answer. So the two
 * are asserted one way round -- a sentence about a sheet still under the press always finds
 * a wet sheet -- and not the reverse.
 */
function sheetWet() {
  return run.length > 0 && run[0].wetUntil > Date.now();
}

/**
 * Would laying a sheet on the bed now take ink off the one that is still drying there?
 *
 * The conditions are the pull's own, minus the drawing: the same leaf size, inside the
 * drying time, and a sheet below holding enough film to matter. That last one is the
 * *sheet below's* `setOff`, not the dials now on the shop, because the ink comes off the
 * paper and not off the balls -- and the two come apart in both directions.
 * `observed` 2026-12-02, an 81-pair sweep of the sheet before and the sheet after over
 * ink 0.2 to 1.0 (`tools/sweep-setoff.mjs`): read off the dials, this line mispredicts 35
 * of 81 pulls -- 18 warnings over a thin sheet below that gives nothing back, 17 silences
 * over a heavy one that does. Read off the sheet below, it mispredicts one, the pair at
 * 0.4 below and 0.2 above where the coefficient says 0.118 and the paper takes 0.096,
 * which is the boundary itself rather than a claim about the mechanism.
 *
 * A warning is worth having only while it means what it says, since the cure it offers is
 * forty-five seconds of waiting; `grade.js` still has the last word, off pixels, after.
 */
function wouldSetOff() {
  if (madeUp() || lastPrint === null) return false;
  if (DRY_MS - (performance.now() - lastPrint.t) <= 0) return false;
  const r = raster(geom);
  if (lastPrint.w !== r.w || lastPrint.h !== r.h) return false;
  return lastPrint.setOff > FAULT.soiled;
}

/**
 * The seconds this line is counting down, or `null` when it is not counting anything.
 *
 * The warning quotes a duration, and a duration written on a screen goes wrong by itself:
 * the bed is repainted when the press does something, and waiting is the one thing a
 * visitor does without touching it. So the tick that puts the wet ring away on the cards
 * also repaints the bed -- line and leaf together, because the leaf is sized against the
 * line -- and the flag is how it knows the line is the kind that ages. Same shape as
 * `pagerFull`: a fact recorded while the sentence is being made.
 */
let wetCountdown = null;

function bedSummary() {
  // Cleared on every route out of here, and set by exactly one of them: a flag that says
  // "this line ages" has to mean that, or the tick repaints a bed that never said it.
  wetCountdown = null;
  // The one sentence the bed cannot do without while the paper is off it: this is not a
  // print, and the numbers under it are not measurements of this picture.
  if (state.lifted) {
    // The second half of the loop lives here. A grey sheet is the symptom, the lifted paper
    // is the diagnosis, and the diagnosis is only a diagnosis if the line says what the eye
    // is being asked to check: the iron *between* the letters, dirtier than the faces. The
    // threshold is the row's own, so the bed and the row cannot disagree about whether there
    // is dirt worth getting the cloth for.
    // Two states of one line, not a sentence and an appendage. Measured at 390 x 844 every
    // line here costs the pull bar 20 px and the bar is already at the fold -- a second
    // sentence took it from 784 to 901 against a window 844 tall -- so the diagnosis is told
    // *instead of* the standing lesson about the metal, and is the shorter of the two. The
    // row beside the bed still says how foul, and its button is the verb.
    return wantsWiping(shop.grime)
      ? ['the paper is off the bed \u2014 the forme, reversed, and the iron between the letters is '
        + 'dirtier than the faces, which is what greys the paper beside them. wipe the form.', 'warn']
      : ['the paper is off the bed \u2014 the forme, reversed, with the film the balls have laid on it. '
        + 'The metal looks inked long before the sheet prints black.', ''];
  }
  if (!printedSomething()) {
    return [madeUp()
      ? 'tap the sheet, or press the bar, to print this forme'
      : 'tap the sheet, or press the bar, to pull an impression', ''];
  }
  if (!view.item) return null;
  if (!sameSetting(view.item.recipe)) {
    // Naming only the first reason reads as an accusation when all the visitor did was press
    // the arrow. The leaf the paper carries is printed on it, in the head of the page, so the
    // sentence has one job left: say that the leaf the pager is on has not been pulled, and
    // that the bar is what changes that. Shorter than the sentence it stands in for, because
    // this line is bounded by the pull bar under it on a phone.
    return samePacking(view.item.recipe)
      ? [`page ${state.page + 1} is not on this paper \u2014 pull, and the next sheet takes it`, '']
      : ['this sheet was pulled with other settings \u2014 pull another to see them', ''];
  }
  if (reading()) return copySummary();
  // The fault line first, always. Everything below this point is the press talking about
  // its own routine -- turn the sheet, fold it, work the balls -- and none of it is
  // allowed to arrive over a sheet that came out bad, which is the mistake a friendly
  // interface makes continuously.
  const now = shown();
  const said = summary(now);
  if (grade(now) !== GRADE.CLEAN) {
    return madeUp() && now.report.worst !== null
      // A forme is not one page: judge the sheet as a sheet, and say which leaf to look at.
      ? [`${said[0]} \u2014 worst on page ${now.report.worst} of the ${now.report.pages} on this forme`, said[1]]
      : said;
  }
  // What nothing else says is the opposite of a fault: a sheet that came out well off a
  // press that is on its way down. That is the one warning a printer would want, and the
  // only place it can live is here, under the sheet, where the eye already is.
  // The other thing worth knowing before the pull rather than after it: a sheet laid on
  // one that is still wet takes its image off it, and nothing but time puts that right.
  // Brass, not rust -- the press is asking for a hand, not throwing a sheet away.
  //
  // It outranks the shop's drift below, and the ranking is the argument: both are advice
  // about the next sheet, but the wet one costs paper *and* expires, while a slate the
  // balls have not caught up with waits for you and is said by its own row the whole time.
  // A visitor who waits forty seconds then sees the drift line; the reverse order would
  // hide a spoilt sheet behind a thing that is merely worth mending.
  if (wouldSetOff()) {
    // In quarters of a minute, on purpose. The advice is "wait, or spend the sheet", and
    // nobody times that; a number precise to the second is noise that also goes stale
    // between repaints. Rounding *up* to 15 keeps the first seven seconds of a sheet's
    // life saying "about 45 s", which is what a figure of the printed bed needs to be able
    // to say the same thing twice.
    const left = DRY_MS - (performance.now() - lastPrint.t);
    wetCountdown = Math.max(15, 15 * Math.ceil(left / 15000));
    return [`${said[0]}; the sheet below is wet \u2014 about ${wetCountdown} s, or it marks this one`, 'warn'];
  }
  const shortBalls = state.ink - shop.charge > WORTH_A_WORD;
  const dryPile = state.damp - shop.wet > WORTH_A_WORD;
  if (shortBalls || dryPile) {
    // Both halves are true and the line now says both: the sheet came out well, *and* the
    // press that made it is on its way down. The nudge used to replace the grade outright,
    // which meant a visitor who pulled two sheets in a row was never told what their own
    // settings had done -- only that something was behind. Brass, not rust: this is the
    // press asking for a hand, not a sheet to be thrown away.
    const nudge = shortBalls
      ? `the balls are down to ${shop.charge.toFixed(2)} of the ${state.ink.toFixed(2)} on the slate \u2014 work them, or the next sheet will say so`
      : `the pile is at ${shop.wet.toFixed(2)} of the ${state.damp.toFixed(2)} you dressed it to \u2014 damp the paper`;
    return [`${said[0]}; ${nudge}`, 'warn'];
  }
  if (madeUp()) {
    // A made-up sheet is not finished until both sides have had their turn on the bed,
    // and that is worth saying: it is the one thing about a press a reader of the
    // finished book never has to think about.
    if (view.forms[state.forme] === null) {
      return ['this side of the sheet is still blank \u2014 pull, and it takes the ink', ''];
    }
    // What the press wants next is a question about the paper, not about the chase. Once a
    // forme is being worked the two come apart: the metal keeps both sides inked forever,
    // while the sheet under it is new on every pull. Asking the metal is what made the line
    // go straight to "both formes are printed" on a fresh sheet, which is the one state where
    // a printer most needs telling to turn it over.
    const onPaper = sidesOnPaper(lastPaper);
    if (!onPaper.has(state.forme)) {
      return ['a fresh sheet is on the chase \u2014 pull, and it takes this side', ''];
    }
    if (!onPaper.has(1 - state.forme)) {
      return ['this forme is printed \u2014 turn the sheet with the arrows, and pull again for its other side', ''];
    }
    // Both gestures are open from here, and the line names both, because the one that is
    // easy to miss — print it again — is the reason a forme exists at all.
    return ['both formes are printed \u2014 pull again for the next sheet, or fold it and this one is a book', ''];
  }
  return said;
}

/**
 * The line under the copy: where the reader is in the work, what the page is worth, and
 * -- the one thing a blank leaf cannot answer for itself -- whether the paper is blank
 * because the copy ran out or because a forme has never been pulled.
 */
function copySummary() {
  const faces = copyFaces();
  const face = faces[cursor()];
  const sheets = book().sheets;
  // Read as an opening, the line speaks for both pages: it names them, says whether they
  // lie on one sheet of paper or on the last leaf of one and the first of the next, and
  // counts every page of the opening that is still blank paper. Read as a leaf it speaks
  // for the one page under the eye. Same facts, one fewer place for them to disagree.
  const open = spreading() ? readSpread() : null;
  const on = open === null ? [face] : spreadFaces(open);
  const pair = open !== null && open.left !== null && open.right !== null;
  // A last verso with nothing facing it, and page one with the cover's waste facing it: both
  // are a single page of the work on a bed shaped for two, and both have a reason.
  const alone = open !== null && open.right === null;
  // One line, one place fact. Inside a gathering the sheet is the interesting number; at a
  // boundary the two sheet numbers only get in the way of the fold between them, which is
  // the whole reason that opening looks different from every other one.
  const where = pair
    ? `pages ${open.left.number} and ${open.right.number} of ${faces.length}, `
      + (open.left.sheet === open.right.sheet
        ? `sheet ${open.right.sheet + 1} of ${sheets}`
        : 'where one gathering ends and the next begins')
    // Page one opens a book on the right, and the paper facing it is not a page of the work
    // at all. Said once, here, because an empty left-hand page otherwise reads as a fault.
    : `page ${face.number} of ${faces.length}, sheet ${face.sheet + 1} of ${sheets}, `
      + (alone ? 'the back of the last leaf, with nothing left to turn to'
        : open !== null ? 'opened on the right, the leaf facing it blank cover waste'
        : face.number % 2 === 1 ? 'the front of a leaf' : 'the back of the same leaf');
  // The four numbers are measured off one page, so when two are on the bed the line says
  // which one they belong to rather than letting a pair stand for a measurement.
  const owner = open === null ? '' : `page ${face.number}: `;
  const waiting = on.filter((f) => f.item === null);
  if (waiting.length > 0) {
    const many = waiting.length > 1;
    const who = many ? `pages ${waiting.map((f) => f.number).join(' and ')}` : `page ${waiting[0].number}`;
    const formes = [...new Set(waiting.map((f) => `forme ${f.side + 1} of sheet ${f.sheet + 1}`))].join(' and ');
    return [`${who} ${many ? 'are' : 'is'} blank paper \u2014 ${formes} ${many ? 'have' : 'has'} never been pulled. `
      + 'Open it flat, and the arrows step the press on to that sheet.', 'warn'];
  }
  const item = face.item;
  const said = summary(item);
  if (grade(item) !== GRADE.CLEAN) return [`${owner}${said[0]} \u2014 ${where}`, said[1]];
  // An opening puts two pages under one verdict. When the page beside the one under the eye
  // came out worse, the line says so: a spread that shows a bad page and praises the good
  // one next to it would contradict its own picture.
  const beside = on.length > 1 && on[0].item !== null && on[0].number !== face.number
    && grade(on[0].item) !== GRADE.CLEAN ? on[0] : null;

  // A clean page in a copy that is not clean everywhere: the fault is elsewhere, and this
  // is the one view that runs the whole work, so it is the one place it can be said. Named
  // by the folio the reader would have to turn back to, and counted per forme -- the pull
  // is the thing that went wrong, and one pull puts its fault on eight pages at once.
  const seen = new Set();
  const faulty = [];
  for (const f of faces) {
    if (f.item === null || seen.has(f.item.id)) continue;
    seen.add(f.item.id);
    if (grade(f.item) !== GRADE.CLEAN) faulty.push(f.item.report.worst ?? f.number);
  }
  // Completeness is a fact about the shop and faults are a judgement about the ink, so
  // they are said separately: a copy that is all pulled and partly faulty is both of those
  // things, and a reader at the end of the work is entitled to know it printed to the last
  // folio even where some of it came out badly.
  const complete = face.number === faces.length && faces.every((f) => f.item !== null);
  const tail = (complete
    ? ` \u00b7 the copy is complete: ${collate(faces).length} sheet${sheets === 1 ? '' : 's'} of ${MAKE_UP[state.makeUp].short} paper, all pulled`
    : '')
    + (faulty.length
      ? ` \u00b7 ${faulty.length} of the ${seen.size} formes pulled came out faulty, worst on pages `
        + `${faulty.slice(0, 4).join(', ')}${faulty.length > 4 ? '\u2026' : ''}`
      : '');
  return [`${where} \u2014 ${owner}${said[0]}${beside === null ? '' : ` \u00b7 page ${beside.number}, the leaf beside it, came out ${grade(beside.item)}`}${tail}`, said[1]];
}

/** Takes a [text, kind] pair, or nothing at all when the sheet has nothing to say. */
function hint(what) {
  const [text = '', kind = ''] = what ?? [];
  els.bedHint.textContent = text;
  els.bedHint.className = `hint ${kind}`;
}

/* ------------------------------------------------------------------- pulling -- */

/*
 * How long one phase of the impression lasts.
 *
 * The stylesheet owns these three numbers because the stylesheet performs the motion (see
 * `--platen-*` in page.html), and app.js asks for them rather than keeping a copy: a pull
 * that waited on its own constants would repaint the sheet while the plate was still on
 * its way down, or hold it covered after the plate had gone, and nothing but a screenshot
 * mid-animation would show which.
 *
 * A name that cannot be read back yields nought, which makes the pull instant -- the press
 * still prints, and the browser check that asserts all three are non-zero is what notices
 * the animation has gone. A thrown error here would take the pull button down with it.
 */
function motionMs(name) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return 0;
  const n = parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name));
  return Number.isFinite(n) ? n : 0;
}

/** Move the plate and its shadow to another phase, restarting the animation cleanly. */
function setPlate(phase) {
  for (const el of [els.platen, els.pladim]) {
    el.classList.remove('down', 'up');
    if (phase === null) continue;
    void el.offsetWidth;
    el.classList.add(phase);
  }
}

/**
 * The next frame the browser presents, or nought when none comes.
 *
 * Nought is not a frame that failed; it is a tab that stopped asking for them. Waiting on
 * a frame is what makes the impression a picture rather than a schedule, and a press that
 * hangs with its lever disabled is worse than a pull whose plate was only mostly seen.
 */
const nextFrame = () => new Promise((resolve) => {
  let answered = false;
  const answer = (t) => { if (!answered) { answered = true; resolve(t); } };
  requestAnimationFrame(answer);
  setTimeout(() => answer(0), 600);
});

/**
 * How much of the paper the plate hides, as the browser is about to paint it.
 *
 * Read inside a frame callback, which is where the plate's own transform is current. This
 * is the same overlap the browser check measures, so the press and the check agree about
 * what "over the bed" means rather than each holding a private definition of it.
 */
function plateOver() {
  const p = els.platen.getBoundingClientRect();
  const s = els.sheet.getBoundingClientRect();
  if (s.width <= 0 || s.height <= 0) return 0;
  const across = Math.max(0, Math.min(p.right, s.right) - Math.max(p.left, s.left));
  const depth = Math.max(0, Math.min(p.bottom, s.bottom) - Math.max(p.top, s.top));
  return (across * depth) / (s.width * s.height);
}

/**
 * Wait for a presented frame in which `holds()` is true, giving up after `cap` ms.
 *
 * This replaced `until(started, ms)`, which counted wall clock from the moment the plate was
 * sent down. That was a second clock beside the animation's, and the press's own arithmetic
 * is what separated them: the plate's animation is created by a style change and given its
 * start time at the next frame, and the transfer and the audit block that frame. So the
 * animation starts *late* against the timer by exactly the time the press spent printing.
 *
 * Measured 2026-12-05 in Chromium at 1280x800, stamping every blit of the leaf with the
 * plate's position at the frame that presented it. On arrival, where the raster is cold: the
 * plate's animation still had `currentTime` nought at 474 ms -- 290 ms after the pull began
 * -- and the print had been presented at 457 ms, over paper none of which was covered. On
 * an ordinary click pull, warmer: the print was presented with the plate two thirds down its
 * travel, which is the print seeping in under a shadow still on its way. Both were green in
 * the suite, because the check that watches the descent multiplies the durations by eight,
 * and eight times a third of a second is more than enough room for the press to finish. A
 * still of the finished page looks the same either way, so the eight baselines moved not at
 * all.
 *
 * So the press asks for frames instead of for time. `cap` is only how long it is willing to
 * keep asking, and it is the stylesheet's number, so the length of a pull still has one
 * source. Nought means no motion at all -- a reduced-motion pull, or a phase whose name
 * cannot be read back -- and is answered at once.
 */
async function seenFrame(cap, holds) {
  if (cap <= 0) return;
  const stop = performance.now() + cap * 3 + 250;
  for (let t = await nextFrame(); t !== 0; t = await nextFrame()) {
    if (holds()) return;
    if (performance.now() > stop) return;
  }
}

/** Wait out `ms` of presented frames: a phase with no geometry of its own, still seen. */
async function shownFor(ms) {
  const start = await nextFrame();
  let t = start;
  while (t !== 0 && t - start < ms) t = await nextFrame();
}

/**
 * Whether the press is still asking for its first pull.
 *
 * The page pulls a proof before anybody touches it, so "has a sheet been printed" is not the
 * question: the opening proof would answer the ask before it was ever put. Everything after
 * that sheet is an answer, whoever pulled it -- a hand on the lever, a finger on the paper,
 * the keyboard, or a browser test. That is deliberately not a hand/machine distinction:
 * asking who pulled would let a figure of a worked press be photographed wearing the ring
 * that only a first visit has.
 *
 * It is said once per visit and then never again. The app's other standing invitation, the
 * one for the glass, is retired by using the glass; an ask that had to be repeated would be
 * a complaint about the first one. Nothing about it costs the paper a line: it is a ring on
 * the lever, painted by the compositor, and it moves no box on the page.
 */
let pullInvite = true;
const paintPullInvite = () => els.pull.classList.toggle('invite', pullInvite);
/** Set while the shop pulls its own opening proof, so that sheet does not retire the ask. */
let proofPull = false;

async function pullImpression(gestured = false) {
  // The ask goes before the plate moves, so the ring is gone by the time the press has
  // anything to say about the sheet.
  if (!proofPull && pullInvite) {
    pullInvite = false;
    paintPullInvite();
  }
  if (pulling) return;
  counters.pull++;
  const words = geom.lines.reduce((n, l) => n + l.words.length, 0);
  if (words === 0) {
    verdict('Nothing to print', 'The stick is empty. Write some copy, or take one of the set passages above.');
    return;
  }
  pulling = true;
  els.pull.disabled = true;
  // Where every row stands before this sheet. Read here, at the top, rather than at the
  // moment of printing: the shop is spent somewhere inside the arithmetic below, and the
  // price is only knowable as the distance across all of it.
  const was = { charge: shop.charge, wet: shop.wet, grime: shop.grime, wear: shop.wear };
  // Nobody pulls with the paper off the bed. If the forme is standing naked under the lamp
  // the sheet goes back down first, so that what a visitor watches is paper being printed
  // rather than a print arriving where iron was a moment ago.
  if (state.lifted) { state.lifted = false; paintBed(); paintPager(); }
  // The shop's note is about the sheet the shop pulled. The moment anybody asks for another
  // it has said its piece, and the bed belongs to that sheet. It stands down here, before
  // the plate moves, because the paper grows into the room it has just been given -- and a bed resizing
  // itself under a descending platen is a press doing two things at once.
  // The plate starts down before the press does any work. Everything between here and the
  // contact below -- the transfer, the audit, the price the shop pays -- is computed while
  // the plate travels, and the sheet is repainted only once the iron covers the bed. So
  // what a visitor watches is the light going out, the press working in the dark, and the
  // light coming back on a printed sheet. The order used to be the other way round: the
  // new print went on the bed at t=0 and a shadow was swept over it afterwards, which is
  // why there was nothing to see happen.
  const down = motionMs('--platen-down');
  const dwell = motionMs('--platen-dwell');
  const up = motionMs('--platen-up');
  setGlassDown();
  bedLocked = true;
  setPlate('down');

  const m = bedMetrics();
  const recipe = recipeNow();
  const model = printModel(recipe);
  const made = madeUp();
  const r = raster(geom);
  // A sheet laid on one that is still wet takes ink off it: a mirrored ghost of the
  // earlier image. Only when the leaf is the same size, which is the usual case.
  //
  // The transfer is drawn here and measured where it lands (`press.js` `ghostAudit`), and
  // asking whether it happened was never the question: the coefficient is never quite
  // nought, so every pull after the first has a ghost on it. What decides a fault is two
  // bars, not one -- legible as type, or grey across the white -- and the arithmetic lives
  // in `grade.js` `isSetOff` rather than anywhere near this loop.
  let ghost = null;
  // Set-off is left where it is modelled: leaf onto leaf. Between the two formes of a
  // made-up sheet the wet face meets the packing of the tympan rather than the next
  // sheet, and nothing here has a name for that cloth -- so a forme says nothing about
  // set-off rather than guessing at it. (See the head of src/sheet.js.)
  if (!made && lastPrint && performance.now() - lastPrint.t < DRY_MS && lastPrint.w === r.w && lastPrint.h === r.h) {
    ghost = new Float32Array(r.w * r.h);
    for (let y = 0; y < r.h; y++) {
      for (let x = 0; x < r.w; x++) ghost[y * r.w + x] = (lastPrint.a[y * r.w + (r.w - 1 - x)] / 255) * lastPrint.setOff;
    }
  }

  // Which piece of paper is on the bed. A forme is locked up and worked: a printer pulls a
  // sheet, takes it off, and lays another on the same chase — that is what a forme is *for*,
  // and it is how one composition ever becomes an edition. So a second impression is a
  // second piece of paper whenever the side about to be pulled is already inked on the one
  // under the chase. The bed is not the question: for a book of one sheet the chase never
  // comes off, so a press that asked the bed would put every impression of the day on one
  // leaf and go on paying the order for all of them. The day's account counts these papers,
  // and nothing else gives it a right to.
  const inked = made ? sidesOnPaper(lastPaper) : new Set();
  const pairs = made && !inked.has(state.forme) && inked.has(1 - state.forme);
  const paper = pairs ? lastPaper : ++lastPaper;
  const res = made
    ? printForme({ geom, makeUp: state.makeUp, placements: plan().sides[state.forme], recipe })
    : pull({ geom, pageIndex: state.page, recipe, ghost });
  const item = {
    id: Date.now() + Math.round(performance.now()), t: Date.now(), recipe,
    // Whether the shop pulled this sheet rather than anybody clicking. `pullProof` is the
    // only thing that sets it, and the line under the paper reads it: a first-time visitor
    // is looking at a judgement of work they did not do, and the page has to say whose work
    // it was where they are looking rather than a screen below.
    byShop: proofPull,
    report: res.report, bite: model.bite, setOff: model.setOff,
    w: res.w, h: res.h,
    // The ghost's own two numbers, taken where it was drawn (press.js `ghostAudit`): how
    // dark it ever gets, and how grey it leaves the paper it lay on. Whether either is a
    // fault is grade.js's question. What is left here is the *lower* bound, the one that
    // is not about fault at all: a ghost below it is nothing to send back, but it is on
    // the sheet, and the sheet is what the reader is looking at, so it gets said.
    ghostShows: res.ghostPeak > SEEABLE, ghostPeak: res.ghostPeak, ghostPaper: res.ghostPaper,
    wetUntil: Date.now() + DRY_MS,
    makeUp: state.makeUp, sheet: state.sheet, formSide: made ? state.forme : null, paper,
  };
  run.unshift(item);
  if (run.length > RUN_LIMIT) run.length = RUN_LIMIT;
  // The day keeps what the shelf has to drop.
  keepDay(item);

  // The sheet is printed, so now it pays. Ink is conserved -- what is on paper is off
  // the balls -- and the pile is one sheet thinner and a little drier. The order is the
  // order of the press: the sheet met the charge it found, which is the recipe above,
  // and the drain is what the *next* sheet will have to work with.
  //
  // How much the forme drank comes off the forme's own coverage field: a page of 8
  // point offers more metal to the balls than a heading at 24, and empties them sooner.
  // A forme offers the balls as much metal as it has pages, and drains accordingly:
  // sixteen pages of type is sixteen pages of film, and the ink is conserved across the
  // whole sheet rather than per leaf.
  // The form fouls at the same moment it drinks: film ground into the low metal by the
  // same rolling that laid the print, at the same rate, because it is the same film on
  // the same metal. Nothing the press does of itself takes it off again.
  const paid = afterPull(shop, made ? res.coverage : coverageOf(res.ink8));
  // The face wears too, and a worn face leaves less behind. It is the slowest thing in
  // the shop, deliberately: a day's work should be legible on the fount, not ruin it.
  shop = { ...paid, wear: Math.min(1, paid.wear + WEAR_PER_PULL + WEAR_PER_BITE * model.bite) };

  if (made) {
    lastPrint = null;
    view = { item, buffers: null, metrics: m, forms: [...view.forms], formIds: [...view.formIds] };
    view.forms[state.forme] = res;
    // The forme is the ink of this pull and of no other. The copy asks which pull a face
    // of the book was printed by, and this is what answers it: a forme already in hand is
    // only used for the copy that came from it, never for the sheet beside it.
    view.formIds[state.forme] = item.id;
    dropCopiedFormes();
  } else {
    const printed = performance.now();
    lastPrint = { a: Uint8Array.from(res.cover, (v) => Math.round(v * 255)), w: res.w, h: res.h, setOff: model.setOff, t: printed };
    // `formIds` is spelled out rather than left out, because the made-up branch below
    // spreads it: set a proof leaf, ask for a quarto, pull, and a missing field here
    // was a crash on the press's most ordinary gesture. Every construction of `view`
    // names both of its forme arrays for that reason.
    view = { item, buffers: { recto: res.recto, verso: res.verso, w: res.w, h: res.h }, metrics: m, forms: [null, null], formIds: [null, null] };
  }
  state.side = 'recto';
  els.flip.setAttribute('aria-pressed', 'false');

  // The commission. A made-up sheet is two pulls and one piece of paper, so nothing is owed
  // until both sides of *this* paper are on the bed, and the pair is judged by its fouler
  // side — the same rule the day's tally counts with. It used to ask `foldable()`, which
  // answers "are both sides printed somewhere on this chase" and so stayed true for every
  // impression after the first: the order was paid a fresh sheet for each pull, and a book of
  // sixty pulls served itself in forty-one. The pair now is the pair the paper was named by,
  // which is the only pairing that cannot disagree with the day's own tally.
  const completes = !made || pairs;
  const mate = completes && made
    ? run.find((i) => i !== item && i.paper === paper && (i.formSide ?? 0) === 1 - state.forme)
    : null;
  const sides = mate === undefined || mate === null ? [item] : [item, mate];
  // The shop's own proof is not the visitor's work: it was pulled off a press they had
  // not taken up, and giving it to them would hand out the first sheet of the first
  // commission before they had read what it asks. Nothing is owed and nothing is earned.
  const owed = opening ? { job, outcome: OUTCOME.WAITING } : credit(job, item, { completes, sides });
  const servedOrder = orderOf(job);
  job = owed.job;
  if (opening) {
    // The shop's proof leaves the slip's remark alone: whatever the page told a visitor to
    // do on arrival stays told until the visitor has done it.
  } else if (owed.outcome === OUTCOME.FILLED) {
    const onward = orderOf(nextJob(job));
    job = nextJob(job);
    slipNote = [`${servedOrder.client} takes all ${servedOrder.need} sheets.`,
      onward === null
        ? 'That is the book served: what comes off the press now is your own work, and the stick offers \u201cthis day, in type\u201d to account for it.'
        : `Next on the book: ${onward.ask} for ${onward.client.toLowerCase()}.`].join(' ');
    slipKind = 'good';
  } else {
    slipNote = owed.outcome === OUTCOME.COUNTED ? '' : reason(servedOrder, owed.outcome, item, sides);
    slipKind = owed.outcome === OUTCOME.SPOILT ? 'bad' : '';
  }

  // The loop closes here, under the sheet: what just happened, in a printer's words,
  // measured off the print rather than read back from the dials. paintBed asks the sheet
  // for that sentence, so this is where it appears and where a repaint keeps it.
  // The one gate that has to be looked for rather than counted: making the sheet may take
  // longer than the descent does, and then the plate waits at the bed for it rather than
  // rising off paper that is still in the air.
  await seenFrame(down, () => plateOver() >= 0.98);
  // Contact. The plate is over the bed, so this is where the sheet is allowed to change:
  // the print arrives with the light rather than under a shadow crossing it, and the shop
  // pays for it in the same instant, which is the only moment the two can be seen to
  // belong to one another.
  bedLocked = false;
  // The press makes this noise here, at the instant the plate reaches the bed, rather than
  // on a timer beside the animation: the gate above is the app's own notion of contact, and
  // a second clock next to the descent is how a thunk ends up ahead of the blow that makes
  // it. See knowledge/method.md, "A timer beside an animation is a second clock".
  if (!opening) voice.play('impression', { force: state.pressure, damp: shop.wet }, gestured);
  // The shop's proof is not the visitor's sheet: on arrival nobody has seen a row yet to
  // watch it move, and four unexplained marks over the first screen are a worse teacher
  // than the sentence the proof already prints under the paper.
  if (!opening) payFor(was);
  paintBed();
  paintPager();
  readout(shown() ?? item);
  addCard(item);
  paintShop();
  paintGauge();
  paintProof();
  paintDay();
  paintSlip();
  save();

  await shownFor(dwell);
  setPlate('up');
  await shownFor(up);
  setPlate(null);
  els.pull.disabled = false;
  pulling = false;
}

/**
 * The first sheet, pulled by the shop rather than by the visitor.
 *
 * Nothing about it is staged: this is `pullImpression` with no click, so the proof spends
 * the ink and the water a sheet really spends, and the four numbers under the bed are
 * measured off this raster like any other's. The day therefore opens one sheet short of
 * true on the ink row, which is the honest cost of showing a stranger what the press does
 * instead of telling them in a paragraph they have to scroll to.
 */
async function pullProof() {
  const charged = shop.charge;
  proofPull = true;
  try {
    await pullImpression();
  } finally {
    proofPull = false;
  }
  // A proof goes up on the rack; it does not stay under the next sheet. Set-off is what
  // happens between two sheets printed one onto the other, and the visitor's first sheet
  // is not that -- so the proof is laid aside to dry, which is exactly what the instructions
  // under the bed tell anybody handling a wet sheet to do.
  lastPrint = null;
  // Laying the proof aside has to reach the line under the bed as well: that line was
  // written while the sheet was still under the last one, and it is the one sentence on
  // the page that claims a wet sheet is there. Nothing else repaints it, because nothing
  // else happened.
  wetCountdown = null;
  // `paintBed` rather than `hint`: the bed sized the leaf against the sentence it had
  // just said, and a sentence that gets shorter has to give the room back. Measured --
  // the first frame recorded after the warning landed put the whole sheet two pixels
  // high and cost the `firstlook` baseline 18,000 pixels of glyph, none of it colour.
  paintBed();
  const item = view.item;
  if (item === null) return;
  const landed = Math.round(item.report.inked * 100);
  verdict('Printer\'s proof',
    `The first sheet off the forme, pulled before you touched anything. It landed ${landed}% of`
    + ` the inked surface, and it cost the shop doing it: the balls went from ${charged.toFixed(2)} to`
    + ` ${shop.charge.toFixed(2)}, and the pile gave up some of its water. Every sheet after this`
    + ` one is paid for the same way. The three buttons on the right are how you put the press`
    + ` back: work the balls, damp the paper, cast a new fount.`);
}

/* ------------------------------------------------------------------- reading -- */

const pct = (v) => `${Math.round(v * 100)}%`;

/**
 * What a sheet is, in one word, decided off the measured print.
 *
 * The word itself is made in `grade.js`, which the commissions read too; what is here is
 * only the sentence that says it. One place judges, several places describe.
 */

/** One line under the sheet, so the eye need not travel to learn anything. */
function summary(item) {
  const r = item.report;
  const kind = grade(item);
  // Both of these faults are also ringed on the sheet, where the ring's own words say
  // which of the two it is. `see the ring` is fifteen characters because this line is
  // measured for width at 390 px, where a wrap costs the leaf 17 px of its height; and it
  // is said only when the report carries a place to ring, which a sheet measured by an
  // older press does not.
  const ringed = (box) => (box === null || box === undefined ? '' : ' \u00b7 see the ring');
  if (kind === GRADE.SHORT) return [`short ink \u00b7 only ${pct(r.inked)} of the inked surface reached the sheet${ringed(r.where?.short)}`, 'bad'];
  if (kind === GRADE.FOUL) return [`foul work \u00b7 ${pct(r.fouled)} of the counters have closed${ringed(r.where?.fouled)}`, 'bad'];
  if (kind === GRADE.PALE) return [`pale \u00b7 the marks hold only ${r.contrast.toFixed(1)}:1 on the paper`, ''];
  // In the order `WORST` sets, which is the order the docket counts in too: a sheet can be
  // tinted and ghosted at once, and the line under it has to say the worse of the two, the
  // same word the order book and the verdict are using. Without this branch the docket said
  // "1 spoilt, a tinted sheet" above a line reading "clean pull, counters open", which is
  // the page arguing with itself where a visitor has to decide which half to believe.
  // Shorter than the other fault lines, deliberately: at 390 px this row is the whole
  // width of the screen and a second line here measures 15 px off the bottom of the pull
  // bar -- and the bar has no room to give, because the leaf has already paid for the line
  // (`the tint names itself in one line the lever can live under`). "Beside the type" is
  // the readout cell's business, and the verdict below says the whole thing.
  if (kind === GRADE.TINT) return [`tinted \u00b7 ${pct(r.soiled)} of the white has taken ink`, 'bad'];
  if (kind === GRADE.SETOFF) return ['set-off \u00b7 the sheet below was still wet and marked this one', 'bad'];
  // The pull itself was clean, and that is the headline. If the sheet below was still
  // wet it has left a ghost on this one, which is not this pull's doing and is still a
  // thing the eye has already found: naming it in brass keeps the line truthful about
  // both, instead of going green over ink the reader can see.
  const marked = item.ghostShows ? ' \u00b7 set-off from the wet sheet below' : '';
  // The shop's own sheet says so here as well as in the readout, because the readout is
  // below the fold on a phone and this line is the only prose about the paper on the screen
  // a stranger is looking at -- where "clean pull" reads as a judgement of a pull they never
  // made. The wording is the same length as the one it replaces rather than five characters
  // longer: measured at 390 x 844, an extra character here wraps the line and the leaf pays
  // for the wrap, 306 x 435 shrinking to 293 x 416. So the proof gives up its numbers, which
  // are in the four cells under this line, and keeps the fact that answers the question the
  // eye is actually asking. It becomes the graded line again on the first sheet they pull.
  if (item.byShop) return ["printer's proof \u00b7 pulled before you touched anything", ''];
  return [`clean pull \u00b7 ${pct(r.inked)} landed \u00b7 ${pct(r.body)} black \u00b7 counters open${marked}`,
    item.ghostShows ? 'warn' : 'good'];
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
  els.rDensity.innerHTML = `${pct(r.body)} <small>darkest quarter</small>`;
  els.rSilt.innerHTML = `${pct(r.fouled)} <small>of shut-in white</small>`;
  els.rSoil.innerHTML = `${pct(r.soiled)} <small>beside the type</small>`;
  els.rBite.innerHTML = item.bite > 0.7 ? 'biting through' : item.bite > 0.35 ? 'a ridge to read' : item.bite > 0.12 ? 'a faint ridge' : 'no ridge';
  const kind = grade(item);
  if (kind === GRADE.SHORT) {
    verdict('Short ink', `Only ${pct(r.inked)} of the surface the type carries reached the sheet, and the thinnest strokes went first.${shopBlame(item)} Or damp the paper: damp fibres take the film more readily.`, 'bad');
  } else if (kind === GRADE.FOUL) {
    verdict('Foul work', `${pct(r.fouled)} of the white the type shuts in has taken ink: the counters in letters like <b>e</b> and <b>o</b> are silting up. Ease off the ink, or let the paper dry -- a damp sheet lets the film run.`, 'bad');
  } else if (kind === GRADE.PALE) {
    const why = shopBlame(item)
      || ' The film is thin under a light platen on dry paper. Ink up, bring the screw down, or damp the sheet.';
    verdict('Pale', `The ink landed (${pct(r.inked)}) but it does not read black: the darkest part of the deposit holds <b>${r.contrast.toFixed(1)}:1</b> against the paper, and type wants 4.5:1 to be read without effort.${why}`, '');
  } else if (kind === GRADE.TINT) {
    verdict('Tinted', `The type has printed properly, but the paper round it has taken <b>${(100 * r.soiled).toFixed(1)}%</b> of the ink's own blackness off the low metal: a form that has not been wiped in a while, and an impression hard enough to press the sheet down onto the shoulders. Lift the sheet and look at the iron -- then wipe the form.`, 'bad');
  } else if (isSetOff(item)) {
    verdict('Set-off', `A good sheet -- but the one before it was still wet, so it has marked this one with a ghost of its own image. Let a sheet dry before pulling the next.`, 'bad');
  } else {
    const ghostNote = item.ghostShows
      ? ' The sheet below was still wet when this one was laid on it, so it has marked this one with a faint ghost of its own image: not a fault at that depth, but let a sheet dry before pulling the next.'
      : '';
    verdict('A clean pull', `${pct(r.inked)} of the inked surface printed at ${pct(r.body)} black at its darkest, and the whites stayed open. ${item.bite > 0.6 ? 'The type has bitten deep enough to read on the back.' : 'Turn the sheet over to see the back.'}${ghostNote}`, 'good');
  }
}

function verdict(title, body, kind) {
  els.verdict.className = `verdict ${kind ?? ''}`;
  els.verdict.innerHTML = `<b>${title}.</b> ${body}`;
}

const GAUGES = [
  // The two ends of the press, in the order the press meets them: what the balls lay on the
  // metal, then what the paper is willing to take off it. The first is what the bed shows
  // with the paper lifted (see `inkedForme`), so working the balls moves a bar and a sheet
  // of iron at the same moment.
  ['film', (m) => m.uptake, 'how much ink the balls leave standing on the type'],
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
 * Where each shop row stood before the last sheet, keyed by the row's own `data-state`.
 *
 * A pull spends ink and water and gains grime and wear in the same instant that it prints,
 * and the page has always said so -- in its own instructions, and in four numbers that
 * change while the plate is over the bed. The numbers were never enough: a row reading 0.44
 * when the light comes back carries no news for anybody who did not remember 0.49, and
 * remembering is not something a first visitor can be asked to do while watching a press.
 * So each row keeps the distance the last sheet moved it, drawn as a step on its own track.
 *
 * Deliberately not a timer. The step stands until that row moves for some other reason --
 * then it is a remark about a sheet nobody is looking at -- and a mark that faded on its own
 * would make every picture of this shop depend on the second it was taken in.
 */
let paid = {};
let paidAt = {};

/** Below about a pixel of track a step is invisible, and an invisible mark is just noise. */
const SPEND_MIN = 0.01;

/** Say what this sheet left behind, for as long as it stays the last thing that moved the rows. */
function payFor(was) {
  paid = was;
  paidAt = { charge: shop.charge, wet: shop.wet, grime: shop.grime, wear: shop.wear };
}

/** Drop any step whose row has since moved for a reason that is not the sheet it marks. */
function settleSpend() {
  for (const key of Object.keys(paid)) {
    if (shop[key] !== paidAt[key]) {
      delete paid[key];
      delete paidAt[key];
    }
  }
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
  settleSpend();
  shopRow(els.rowBalls, els.ballsBar, els.ballsLine, els.ballsWas, els.ballsN, shop.charge, 'ink', { at: state.ink, kind: 'aim' });
  shopRow(els.rowPile, els.pileBar, els.pileLine, els.pileWas, els.pileN, shop.wet, 'damp', { at: state.damp, kind: 'aim' });
  shopRow(els.rowForm, els.formBar, els.formLine, els.formWas, els.formN, shop.grime, 'grime', { at: SHOP.WIPE_AT, kind: 'worst' });
  shopRow(els.rowWear, els.wearBar, els.wearLine, els.wearWas, els.wearN, shop.wear, 'wear', { at: IN_TRUE, kind: 'worst' });
  els.beatInk.disabled = !needsWork(shop.charge, state.ink);
  els.wetPile.disabled = !needsWork(shop.wet, state.damp);
  // No aim to be out of true with, so the row asks its own question -- deep enough to
  // reach the next sheet -- rather than borrowing the one the other three rows use.
  els.wipeForm.disabled = !wantsWiping(shop.grime);
  els.recast.disabled = !needsWork(shop.wear, 0);
}

/**
 * One row of the shop: what it holds, what it is worth in words, and the line it is judged against.
 *
 * The notch and the colour are one fact. `aim` is the printer's own dial -- the balls want the
 * ink on the slate, the pile wants the dressing on the cloth -- and you can be short of it or
 * over it; `worst` is a line the shop decides for itself, fouled or worn far enough to be worth
 * getting up for, and you can only be past it. Having the row say which of the two it is, rather
 * than passing in a pre-decided boolean, is what keeps a notch from pointing at one line while
 * the colour lights up at another.
 */
function shopRow(row, bar, mark, was, num, have, kind, line) {
  bar.style.width = `${(Math.max(0, Math.min(1, have)) * 100).toFixed(0)}%`;
  // The step, as the distance between the two values it joins: the fill's own edge is one
  // end and this mark is the other, so the bar says what the sheet took without a number
  // having to be read. Clamped like the fill, because a row clamps and a step that did not
  // would be a line drawn past the end of the thing it measures.
  const from = paid[row.dataset.state];
  const moved = from !== undefined && Math.abs(from - have) >= SPEND_MIN;
  was.hidden = !moved;
  if (moved) {
    const near = Math.max(0, Math.min(1, Math.min(from, have)));
    const far = Math.max(0, Math.min(1, Math.max(from, have)));
    was.style.left = `${(near * 100).toFixed(2)}%`;
    was.style.width = `${((far - near) * 100).toFixed(2)}%`;
  }
  const lit = line.kind === 'aim' ? needsWork(have, line.at) : have > line.at;
  row.classList.toggle('want', lit);
  num.innerHTML = `${have.toFixed(2)} &middot; ${wordFor(kind, have)}`;
  mark.style.left = `${(Math.max(0, Math.min(1, line.at)) * 100).toFixed(2)}%`;
}

/**
 * The day's account, above the sheets it counts.
 *
 * The rack is a pile of pictures; this is the one sentence that says whether the day
 * was worth anything, graded off each sheet's own measurement rather than off the
 * settings that made it. It is an account, not a score: there is no prize, and the
 * fouled sheets stay on the rack because a real day's work has fouled sheets in it.
 */
/**
 * Whether the docket is saying the standing invitation to the glass.
 *
 * Three voices want that one slot and they are ranked: what the last pull did, then the
 * number of sheets owed -- which is the thing a pull actually changes, and a sentence that
 * cost a visitor their score is a bad trade -- and only then the invitation, which is worth
 * saying to somebody who has not pulled yet. Asked in two places, so it is said once.
 */
function inviting() {
  return slipNote === '' && glass.tried === false && job.done === 0;
}

/**
 * The slip on the bench: who is waiting, how many sheets are owed, and -- only when a
 * pull needs explaining -- what became of the last one.
 *
 * The terms are rewritten from the order every time rather than remembered, so a reload
 * cannot put a fresh commission's name above an old sheet's excuse. The note lives in the
 * page rather than in the ledger: it is a remark about the last pull, and a note that had
 * survived a reload would be a claim about a sheet the reader stopped looking at.
 */
function paintSlip() {
  const order = orderOf(job);
  if (order === null) {
    els.slipWho.textContent = 'The order book';
    els.slipAsk.textContent = '';
    els.slip.title = 'Every commission on the book has been served.';
    els.slipTally.textContent = `${COMMISSIONS.length} served`;
  } else {
    els.slipWho.textContent = order.client;
    els.slipAsk.textContent = order.ask;
    els.slip.title = order.terms;
    els.slipTally.innerHTML = `${job.done} of ${order.need}`
      + (job.spoilt > 0 ? ` &middot; <span class="spoilt">${job.spoilt} spoilt</span>` : '');
  }
  // The slot above the bed carries one thing at a time: a remark about the pull that just
  // happened, or -- while the glass has never been used -- the standing invitation to it. A
  // remark outranks the ask (see `.hasnote`) and the invitation borrows the tally's room
  // instead (see `.invites`), because what the bench is being asked for outranks both a
  // number that has not moved yet and a hint that will not be said twice.
  //
  // Anything that grows above the bed comes off the paper -- the sheet's height is measured
  // once, from the top of the bed -- so neither is allowed a line of its own where the row
  // can hold it. The client's full terms ride on `title` either way.
  const invites = inviting();
  const note = invites ? GLASS_NOTE : slipNote;
  els.slipNote.textContent = note;
  els.slipNote.className = note === '' ? 'slipnote' : `slipnote show ${slipKind}`;
  els.slip.classList.toggle('hasnote', slipNote !== '');
  els.slip.classList.toggle('invites', invites);
}

function paintDay() {
  if (run.length === 0) { els.dayline.hidden = true; return; }
  const day = dayTally();
  const parts = [...day.grades].map(([kind, n]) => `<b>${n}</b> ${kind}`);
  // A leaf is one pull, so the formes only need naming when there are more of them than
  // there was paper; on a day of single leaves this says exactly what it said before.
  const formes = day.formes > day.sheets ? `, ${day.formes} formes` : '';
  els.dayline.innerHTML = `Today: ${day.sheets} sheet${day.sheets === 1 ? '' : 's'}${formes} &mdash; ${parts.join(', ')}.`;
  els.dayline.hidden = false;
}

/**
 * The day as the shop counts it: paper, pulls, and the grade of each piece of paper.
 *
 * A printer's day is told in sheets of paper, not in pulls: a quarter sheet is two formes
 * and one leaf, and saying "4 sheets" over two of them is the kind of number a press
 * should be least able to invent. So the tally groups the day by the sheet each impression
 * was pulled on, and a sheet is only as good as its foulest forme.
 *
 * It reads the day's ledger rather than `run`, because `run` is the rack and the rack is a
 * window onto the last RUN_LIMIT formes. Counting the day off the rack was a quiet one: it
 * agreed with itself, it agreed with the pictures, and after the shelf filled it stopped
 * agreeing with the day -- sixty pulls reported as twelve sheets of paper.
 *
 * This is the one place that arithmetic lives. The docket says it every pull and the
 * colophon prints it once, and the two of them disagreeing about the paper would be the
 * worst kind of bug in a shop whose whole subject is counting paper.
 */
function dayTally() {
  const tally = new Map();
  for (const g of dayLedger.values()) tally.set(g, (tally.get(g) ?? 0) + 1);
  return { sheets: dayLedger.size, formes: dayPulls, grades: tally };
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
  // Dirt, in the order a printer finds it: the form always looks worse in the last third
  // of a day than the first, and the words have to arrive where the sheet begins to tell.
  // The rungs are set against the two numbers that matter rather than spread evenly --
  // `SHOP.WIPE_AT`, where the row wakes, and `FAULT.soiled`, which a firm platen crosses
  // inside the third word (see the sweep in `tests/shop.test.mjs`). The first rung has to
  // outlast the proof the shop pulls before you arrive -- a real sheet, and a second one if
  // the visitor pulls before reading anything: a page that opened by complaining about two
  // passes of dirt would be crying wolf. `browser-check` holds that first rung.
  grime: [[0.12, 'wiped clean'], [0.25, 'a little dirt'], [0.5, 'dirty'], [0.8, 'filthy'], [1.01, 'plastered']],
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

/*
 * The strip prints the opening of what you have actually set.
 *
 * A proof is not a specimen: it is your copy coming off this press. So the words on it
 * are the opening line of the setting, read off the composed geometry rather than off the
 * raw text -- which is what makes the measure, the body and the leading move the words on
 * the strip as well as the words in the galley. They are shown as large as the strip
 * allows, which is what a printer does with a proof and a glass: words come off the end
 * until the line can still be seen at MIN_MAG, and the note says how many are on it.
 */
const MIN_MAG = 1.5;
const MAX_MAG = 2.4;
const STRIP_H = 74;

/**
 * The opening line, shortened from the right until it still shows at MIN_MAG in `avail`.
 *
 * Widths come from the same factory the composing stick uses, at the body the setting is
 * laid out at, so this measures the type rather than an approximation of it -- and it
 * measures it with the shoulder `paintProof` leaves on either side, because that shoulder is
 * metal too and has to fit as well.
 */
function proofOpening(room, lineW) {
  const line = geom.pages[0].find((l) => l.words.length > 0);
  const all = line ? line.words : [];
  const words = all.slice();
  while (words.length > 1 && lineW(words) * MIN_MAG > room) words.pop();
  return { line: words, text: words.join(' '), words: words.length, of: all.length };
}

function paintProof() { counters.proof++;
  // The strip's pixels are the phone's own: a canvas capped at two to the CSS pixel meant
  // that on a device at ratio 3 the browser magnified the proof it had just printed, which
  // is the fault the bed had, for the reason written down beside that one. The cost is not
  // in the canvas but in the field underneath it, which the ink model runs over twice over,
  // so `Q` is what the magnification needs rather than what the screen could be given.
  const q = window.devicePixelRatio || 1;
  const cssW = Math.max(120, els.proof.parentElement.clientWidth - 26);
  els.proof.width = Math.round(cssW * q); els.proof.height = Math.round(STRIP_H * q);
  els.proof.style.width = `${cssW}px`; els.proof.style.height = `${STRIP_H}px`;

  const model = printModel(recipeNow());
  const sizePx = geom.sizePx;
  // The shoulder of metal either side of the words. It is part of what has to fit, and a
  // glyph with no shoulder is a glyph cut in half at the edge of the strip.
  const shoulder = sizePx * 0.3;
  const lineW = (words) => runWidth(words, { widthOf: geom.widthOf, sizePx }) + 2 * shoulder;
  const ctx = els.proof.getContext('2d');
  const toPaper = () => {
    ctx.fillStyle = PAPER_HEX;
    ctx.fillRect(0, 0, els.proof.width, els.proof.height);
  };

  const opening = proofOpening(cssW, lineW);
  if (opening.words === 0) {
    toPaper();
    els.proofNote.textContent = 'nothing is set \u00b7 blank paper';
    els.proof.setAttribute('aria-label', 'A blank proof: nothing has been set yet');
    return;
  }

  // Set the opening at true size into a field, print it, then enlarge that print: the
  // magnifier is over a finished sheet, so it shows this impression bigger rather
  // than showing a bigger fount. The factor is the largest at which the whole opening fits
  // the strip both ways -- a tall body needs more height than the strip has, and used to
  // print over its own bottom edge rather than give up magnification for it. MIN_MAG is what
  // the word count is chosen against, not a floor on this number: at 26 pt the strip is the
  // shorter constraint and the opening prints at 1.4.
  const textW = runWidth(opening.line, { widthOf: geom.widthOf, sizePx });
  const fieldW = textW + 2 * shoulder, fieldH = sizePx * 1.42;
  const mag = Math.min(MAX_MAG, cssW / fieldW, STRIP_H / fieldH);

  // Enough samples that magnifying shows the sheet, not the sampling.
  const Q = Math.max(2, Math.ceil(mag * q));
  const w = Math.max(24, Math.ceil(fieldW * Q)), h = Math.max(16, Math.ceil(fieldH * Q));
  const fc = document.createElement('canvas'); fc.width = w; fc.height = h;
  const fctx = fc.getContext('2d', { willReadFrequently: true });
  fctx.fillStyle = '#000'; fctx.fillRect(0, 0, w, h);
  fctx.fillStyle = '#fff'; fctx.font = `${sizePx * Q}px ${FACE}`; fctx.textBaseline = 'alphabetic';
  // Word by word, at the same positions the sheet is set at: the space is the metal mat,
  // not the fount's advance, so the proof cannot space its words differently from the
  // page it is a proof of.
  const proofLine = { words: opening.line, space: spaceOf(sizePx), stretch: 0, indent: 0 };
  for (const part of wordPositions(proofLine, { widthOf: geom.widthOf })) {
    fctx.fillText(part.word, (shoulder + part.x) * Q, h - sizePx * 0.42 * Q);
  }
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

  // One line wherever the strip is drawn -- 290 px on a laptop, 342 on a phone -- because a
  // caption that wraps is a second line of grey under the paper, and on a laptop the fold
  // falls across it. The strip itself already shows *which* words these are.
  const what = opening.words < opening.of ? `your first ${opening.words} words` : 'your opening line';
  els.proofNote.textContent = `\u00d7${mag.toFixed(1)} \u00b7 ${what}, not more type`;
  els.proof.setAttribute('aria-label',
    `A proof of “${opening.text}”, printed as the shop stands right now`);
  toPaper();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  // Centred, and in backing pixels: the canvas holds `q` of them to the CSS pixel and the
  // print is `mag` of the setting's CSS pixels, so the two have to be multiplied to agree.
  // Left to one scale or the other, a phone at ratio 2 drew the proof at half the
  // magnification its own note printed, with the right half of the strip left blank.
  const drawW = fieldW * mag * q, drawH = fieldH * mag * q;
  ctx.drawImage(pc, Math.round((els.proof.width - drawW) / 2),
    Math.round((els.proof.height - drawH) / 2), drawW, drawH);
}

/* ----------------------------------------------------------------------- rack - */

function addCard(item) {
  if (els.rackEmpty) els.rackEmpty.style.display = 'none';
  while (run.length > RUN_LIMIT && els.shelves.lastElementChild) els.shelves.lastElementChild.remove();
  const card = cardFor(item);
  els.shelves.prepend(card);
  // The film has to be *seen* wet before it can be seen to give the water up: a class set
  // before insertion would arrive with the card's first painted frame already dry, which is
  // the one reading of a drying sheet that is wrong. Reading a length once flushes the style,
  // so the transition has somewhere to start from.
  const film = card.querySelector('.film');
  if (film) { void film.offsetWidth; film.classList.add('dry'); }
  for (const c of els.shelves.children) c.removeAttribute('aria-current');
  els.shelves.firstElementChild.setAttribute('aria-current', 'true');
  refreshWet();
}

/**
 * The figure a card prints: the one measurement its grade is actually made of.
 *
 * The rack used to print the inked area for every sheet, which decides one fault out of
 * five and says nothing about the others -- measured on the rack itself, a clean sheet, a
 * sheet fouled at ink 0.95 and damp 0.9, and a sheet short of ink all read the same two
 * fields, and two of them read `100%`. A rack that is the record of when you did not has to
 * be able to show which sheets failed, so each card prints the measurement its own word is
 * counted from, in the unit the readout under the bed uses for it: a count of an area for
 * three faults, a ratio for `pale`, and for a ghost whichever of its two depths crossed its
 * bound -- `isSetOff` in grade.js tests both, and `observed` 2026-12-04, at the shop's own
 * defaults it is the one counted across the open paper. A clean sheet has no complaint to
 * measure, so it prints the number a clean sheet earns, which is the same one as before.
 */
function decider(item) {
  const r = item.report;
  const kind = grade(item);
  if (kind === GRADE.SHORT) return pct(r.inked);
  if (kind === GRADE.FOUL) return pct(r.fouled);
  if (kind === GRADE.PALE) return `${r.contrast.toFixed(1)}:1`;
  if (kind === GRADE.TINT) return pct(r.soiled);
  if (kind === GRADE.SETOFF) return pct(item.ghostPeak > READABLE ? item.ghostPeak : item.ghostPaper);
  return pct(r.inked);
}

/**
 * The colour of that word: the docket's three-way, not a second opinion about severity.
 *
 * Rust for anything the shop refuses; sage for a clean pull; brass for the sheet whose own
 * ink is sound but which took a ghost off the one below -- the same distinction `summary`
 * draws under the bed, where brass means precisely *not* a refusal, so a rack of amber
 * cards should not read as a rack of spoilt sheets, nor as a rack of good ones.
 */
function cardTone(item) {
  if (grade(item) !== GRADE.CLEAN) return 'bad';
  return item.ghostShows ? 'warn' : 'good';
}

function cardFor(item) {
  // A card is a control -- it puts a sheet back on the bed -- and a div with a click handler
  // is nothing to a keyboard. A button brings its own activation, so Enter and Space do what
  // a tap does with no second handler to keep in step with the first.
  const card = document.createElement('button');
  card.className = 'card';
  card.type = 'button';
  // A card is the shape of what was printed: a leaf for a proof, the whole sheet for a
  // forme, which is why an octavo card is a wide strip and a proof card is a page.
  const grid = item.makeUp && item.makeUp !== 'leaf' ? signature(item.makeUp) : { cols: 1, rows: 1 };
  const cssW = THUMB_W, cssH = Math.round(THUMB_W * (grid.rows * geom.pageH) / (grid.cols * geom.pageW));
  const cv = document.createElement('canvas');
  cv.style.width = `${cssW}px`; cv.style.height = `${cssH}px`;
  const thumb = document.createElement('div');
  thumb.className = 'thumb';
  thumb.append(cv);
  const holds = item.wetUntil - Date.now();
  if (holds > 0 && !(item.makeUp && item.makeUp !== 'leaf')) {
    const film = document.createElement('span');
    film.className = 'film';
    // The press's own window rather than a duration chosen here: `wetUntil` is stamped at
    // `Date.now() + DRY_MS` when the impression is made, and this is the same number the dot
    // and the line under the bed are counted from.
    film.style.setProperty('--dry', `${holds}ms`);
    thumb.append(film);
  }
  card.append(thumb);
  const number = run.length - run.indexOf(item);
  const kind = grade(item);
  const figure = decider(item);
  const meta = document.createElement('div');
  meta.className = 'meta';
  // Pinned to the width of the print it hangs under. Left to itself the caption sizes the
  // card, because a flex item will not shrink below its own text: measured at 1280 px, a
  // `12/14 \u00b7 100%` card came out 116 px wide and a `12/14 \u00b7 59%` card 109 px, which is a
  // rack whose sheets do not line up on the same peg. `JS owns THUMB_W`, so the width is
  // written here rather than copied into a stylesheet that would drift from it.
  meta.style.width = `${cssW}px`;
  const tag = document.createElement('div');
  tag.className = `tag ${cardTone(item)}`;
  tag.textContent = kind;
  const line = document.createElement('div');
  line.className = 'no';
  line.innerHTML = `<b>#${number}</b> \u00b7 ${figure}`;
  meta.append(tag, line);
  card.append(meta);
  const dot = document.createElement('span');
  dot.className = 'wet';
  card.append(dot);
  // The word and the figure are said out loud, because the caption is the whole of what a
  // card shows and a screen reader gets nothing from a thumbnail. The recipe stays in the
  // tooltip, which is where the numbers a borrowed sheet already puts back on the sliders
  // belong; the make-up is said too, since a forme's picture is a plan and not an ink.
  const madeUp = item.makeUp && item.makeUp !== 'leaf' ? `, a ${MAKE_UP[item.makeUp].short} forme` : '';
  card.setAttribute('aria-label',
    `Impression ${number}, graded ${kind} at ${figure}${madeUp}. Activate to put this sheet back on the bed.`);
  card.title = `${kind} \u00b7 ${figure} \u00b7 pulled ${new Date(item.t).toLocaleTimeString()} \u00b7 ink ${item.recipe.ink.toFixed(2)}, pressure ${item.recipe.pressure.toFixed(2)}, damp ${item.recipe.damp.toFixed(2)}${isSetOff(item) ? ' \u00b7 marked by set-off' : ''}`;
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
  if (item.makeUp && item.makeUp !== 'leaf') {
    // Not the print: the plan. A forme at thumbnail size is eight pages of grey, which
    // tells nobody anything, whereas the pages it carries is the one fact about a forme
    // a printer would ask for. The bed, at full size, is where the ink is judged.
    queue(() => renderPlanThumb(canvas, item, cssW, cssH));
    return;
  }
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
    const q = sampleScale(cssW, w);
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

/** A forme, drawn as what it is: a grid of leaves with the pages it carries in them. */
function renderPlanThumb(canvas, item, cssW, cssH) {
  const q = deviceScale();
  const dw = Math.round(cssW * q), dh = Math.round(cssH * q);
  canvas.width = dw; canvas.height = dh;
  canvas.style.width = `${cssW}px`; canvas.style.height = `${cssH}px`;
  const ctx = canvas.getContext('2d');
  const grid = signature(item.makeUp);
  const cw = dw / grid.cols, ch = dh / grid.rows;
  ctx.fillStyle = PAPER_HEX;
  ctx.fillRect(0, 0, dw, dh);
  ctx.strokeStyle = 'rgba(90,70,45,.45)';
  ctx.lineWidth = Math.max(1, dw / 220);
  for (let c = 1; c < grid.cols; c++) { ctx.beginPath(); ctx.moveTo(c * cw, 0); ctx.lineTo(c * cw, dh); ctx.stroke(); }
  for (let r = 1; r < grid.rows; r++) { ctx.beginPath(); ctx.moveTo(0, r * ch); ctx.lineTo(dw, r * ch); ctx.stroke(); }
  const places = impose({ makeUp: item.makeUp, pages: [], first: (item.sheet ?? 0) * signature(item.makeUp).pages + 1 })
    .sides[item.formSide ?? 0];
  ctx.fillStyle = '#4a3a26';
  ctx.font = `${Math.max(9, Math.round(ch / 3.4))}px ${FACE}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const p of places) {
    ctx.fillText(String(p.number), (p.col + 0.5) * cw, (p.row + 0.5) * ch);
  }
}

function inspect(item, card) {
  // Only reachable from a card's own click, which is the gesture the audio device waits for.
  voice.play('handling', { damp: heldWater(item) }, true);
  // Tapping a card puts that sheet back on the bed, and the controls come round to
  // match it: a forme card is a different sheet of paper from a proof, and pretending
  // the make-up was still whatever was chosen last would show one thing and call it
  // another.
  state.makeUp = item.makeUp ?? 'leaf';
  state.sheet = item.sheet ?? 0;
  state.folded = false;
  state.leaf = 0;
  const g = layout({
    text: item.recipe.text, sizePt: item.recipe.size, leadPt: item.recipe.lead, measurePica: item.recipe.measure,
  });
  const m = bedMetrics();
  if ((item.makeUp ?? 'leaf') !== 'leaf') {
    const side = item.formSide ?? 0;
    const p = impose({ makeUp: item.makeUp, pages: g.pages, first: (item.sheet ?? 0) * signature(item.makeUp).pages + 1 });
    const forme = printForme({ geom: g, makeUp: item.makeUp, placements: p.sides[side], recipe: item.recipe });
    view = { item, buffers: null, metrics: m, forms: [null, null], formIds: [null, null] };
    view.forms[side] = forme;
    view.formIds[side] = item.id;
    dropCopiedFormes();
    state.forme = side;
    syncControls();
    paintPager();
    paintBed();
    readout(item);
    for (const c of els.shelves.children) c.removeAttribute('aria-current');
    card.setAttribute('aria-current', 'true');
    return;
  }
  const f = typeField(g, Math.min(item.recipe.page, g.pages.length - 1));
  const sheet = printSheet({
    dist: f.dist, supply: f.supply, s: f.s, w: f.w, h: f.h, model: printModel(item.recipe),
  });
  view = {
    item, buffers: { recto: sheet.recto, verso: sheet.verso, w: f.w, h: f.h }, metrics: m,
    forms: [null, null], formIds: [null, null],
  };
  dropCopiedFormes();
  state.side = 'recto';
  els.flip.setAttribute('aria-pressed', 'false');
  syncControls();
  paintPager();
  paintBed();
  readout(item);
  for (const c of els.shelves.children) c.removeAttribute('aria-current');
  card.setAttribute('aria-current', 'true');
}

/*
 * The shop's voice, and the reason it is a module-level const rather than a bare `voice`:
 * `<button id="voice">` hands the world a global called `voice`, so a name that collides
 * with an element id resolves to the element and quietly answers with DOM properties.
 */
const voice = makeVoice();

/**
 * How much water a sheet is holding right now, as the same 0..1 the pile is measured in.
 *
 * A printer's test for dryness is the sheet's own body -- its weight, its sound -- and the
 * app's prose already says so. This is the number behind the sound: a sheet that has just
 * come off the platen holds all of it, and one that has hung an hour holds none.
 */
function heldWater(item) {
  if (item === undefined || item === null) return 0;
  return Math.max(0, Math.min(1, (item.wetUntil - Date.now()) / DRY_MS));
}

/*
 * One timer, owned here: the instant the next sheet is due to be dry.
 *
 * `wetUntil` is an instant, so a display that only looks at it on a poll lets a dry sheet
 * wear a wet mark for up to a whole poll interval -- and `observed` 2026-12-05, the poll
 * interval is also what a browser check ends up measuring instead of the press: CI read one
 * wet card 7.2 s after that sheet's `wetUntil`, because the five-second interval had not
 * been delivered yet and the check was reading at a pause chosen without the model. The
 * interval stays as a backstop for a state nobody scheduled; the expiry is the mechanism.
 */
let wetTimer = 0;

function refreshWet() {
  const now = Date.now();
  for (const [i, card] of [...els.shelves.children].entries()) {
    const item = run[i];
    if (item) card.classList.toggle('wet', item.wetUntil > now);
  }
  // The bed's sheen is the same fact told without words, and it needs this tick for the
  // same reason the sentence does: drying is the one thing that goes on while a visitor
  // touches nothing, and a sheen that outlived the water would be the same lie by inertia.
  els.sheetwrap.classList.toggle('wet', sheetWet() && !reading() && !state.lifted);
  // The set-off warning carries a countdown, so the tick restates it -- and when the
  // seconds run out this is what turns the line back into the plain grade, which is the
  // other half of the claim: a warning that outlives the wet sheet is a lie by inertia.
  if (wetCountdown !== null) {
    wetCountdown = null;
    paintBed();
  }
  // Arm the next one. The settle is why it is +120 ms and not 0: the callback has to run on
  // the far side of the instant, or it re-reads the same wetness and arms again forever.
  let due = Infinity;
  for (const item of run) if (item.wetUntil > now && item.wetUntil < due) due = item.wetUntil;
  clearTimeout(wetTimer);
  if (due !== Infinity) wetTimer = setTimeout(refreshWet, Math.max(0, due - Date.now()) + 120);
}

/* ------------------------------------------------------------------ plumbing -- */

/**
 * A colophon is a display text. Set at the copy's 12 point the account of a day is about
 * 3 px of type on a phone lying on its side, which is not a thing anybody could read off
 * the printed sheet either; at 18 it is a page with a few lines on it, which is what a
 * colophon is. The measure stays wherever the visitor left it, because that is theirs.
 */
const COLOPHON = { size: 18, lead: 3 };

/**
 * Which sides of the chase are already inked on one piece of paper.
 *
 * `run` is newest first and every entry carries the paper it was pulled on, so this reads
 * the day rather than keeping a second bookkeeping of it: a forme worked twice has two
 * entries sharing a number, and a paper waiting for its other side has one. Restricted to
 * the make-up and the sheet in hand, because a forme's paper belongs to that chase — change
 * the make-up and the new one is locked up over fresh paper.
 */
function sidesOnPaper(n) {
  const seen = new Set();
  for (const i of run) {
    if (i.paper === n && i.makeUp === state.makeUp && (i.sheet ?? 0) === state.sheet) {
      seen.add(i.formSide ?? 0);
    }
  }
  return seen;
}

/** Today, in the shop's words, out of the rack and the shop and the stick. See colophon.js. */
function dayColophon() {
  return colophon({
    ...dayTally(), wear: shop.wear, ink: shop.charge, aimInk: state.ink,
    damp: shop.wet, aimDamp: state.damp, size: COLOPHON.size, measure: state.measure,
    finished: servedAll(job), date: new Date(),
  });
}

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
      relayout(); paintProof(); save();
    });
    els.presets.append(b);
  }
  /* The shop's own text. Everything else in this row is a work somebody set two or five
   * hundred years ago; this one is the day the visitor is standing in, and it is the only
   * text here that cannot be got back once the rack has moved on. Taking it recomputes the
   * account as it goes, so pressing it twice in a day prints the day twice over rather than
   * the first hour of it twice over. */
  const day = document.createElement('button');
  day.type = 'button';
  day.id = 'dayPreset';
  day.textContent = 'This day, in type';
  day.title = 'Your own day in the shop\u2019s words, set at 18 point as a colophon';
  day.setAttribute('aria-pressed', String(state.preset === 'day'));
  day.addEventListener('click', () => {
    const words = dayColophon();
    state.text = words; state.preset = 'day'; state.page = 0;
    state.size = COLOPHON.size; state.lead = COLOPHON.lead;
    for (const c of els.presets.children) c.setAttribute('aria-pressed', 'false');
    day.setAttribute('aria-pressed', 'true');
    // The stick moved, so the stick's own sliders have to say so: they are the readout of
    // the setting the bed is about to be painted from.
    syncControls();
    relayout(); paintOutputs(); paintProof(); save();
  });
  els.presets.append(day);
}

/**
 * Paint a dial's track to the value it holds.
 *
 * The thumb alone left a bank of six dials reading as six unanswered questions: the track
 * was one grey line whatever the setting, so comparing two dials meant reading two numbers.
 * The fill is the same gradient the shop's state bars already use, and it ends at the
 * thumb's *centre* -- a range input's thumb travels between its own radii, not between the
 * track's ends, so a fill cut at `value %` would sit half a thumb short of the setting it
 * claims to show.
 *
 * Painted wherever a value is written: by the input itself, and by `syncControls`, which is
 * how a preset, a reset, or a saved session moves a dial without a drag. A fill lagging the
 * setting would be worse than no fill at all, because the fill is now the first thing read.
 */
function paintTrack(el) {
  const span = Number(el.max) - Number(el.min);
  const v = span > 0 ? (Number(el.value) - Number(el.min)) / span : 0;
  el.style.setProperty('--v', String(Math.min(1, Math.max(0, v))));
}

function bind(el, key, after) {
  el.addEventListener('input', () => {
    paintTrack(el);
    state[key] = Number(el.value);
    paintOutputs(); paintGauge(); paintShop();
    // The strip prints the setting, so it has to be painted after the setting is
    // recomputed: the measure, the body and the leading move which words are on it.
    if (after) after();
    paintProof();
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
  // The arrival frame writes its controls through the one function every later change uses
  // too. It used to copy three of that function's lines, which is how a dial arrived showing
  // its value in the markup while the track under it still said zero.
  syncControls();

  buildPresets();
  bind(els.measure, 'measure', () => { state.page = 0; relayout(); });
  bind(els.size, 'size', () => { state.page = 0; relayout(); });
  bind(els.lead, 'lead', () => { state.page = 0; relayout(); });
  bind(els.ink, 'ink'); bind(els.pressure, 'pressure'); bind(els.damp, 'damp');

  els.copy.addEventListener('input', () => {
    state.text = els.copy.value; state.preset = null; state.page = 0;
    for (const c of els.presets.children) c.setAttribute('aria-pressed', 'false');
    relayout(); paintProof(); save();
  });

  els.pull.addEventListener('click', pullImpression);
  // The ring is the press saying "here", and the loupe is the only way to see what it
  // means at the size the leaf is displayed: a closed counter is a few samples of paper.
  // So the ring is a button, and what it does is put the glass on itself. A click from a
  // finger is a finished gesture too, which is why the type is not 'touch' here.
  els.faultMark.addEventListener('click', () => {
    if (els.faultMark.hidden) return;
    raiseGlass(els.faultMark.offsetLeft + els.faultMark.offsetWidth / 2,
      els.faultMark.offsetTop + els.faultMark.offsetHeight / 2, 'click', RING_GLASS_BLOCK);
  });
  // The arrows sit at the head of the bed and the leaf is under your hand, so on a touch
  // screen a leaf also turns with a swipe across it. A swipe is not a tap: the click that
  // follows a finger lifted after a horizontal drag must not put another sheet on the
  // press, so the turn marks the moment and the tap stands down inside it.
  let swipeAt = 0;
  let drag = null;
  // The glass, and the bed's opinion of what a drag is. A hover raises it for a mouse; a
  // finger has to cross 16 px before the sweep counts. Both that rule and the one below --
  // a sweep is not a tap -- read the same object, so they cannot disagree about whether the
  // pointer moved. The swipe that turns a leaf keeps its own, larger, threshold.
  let sweep = null;
  els.sheet.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, y: e.clientY };
    sweep = { type: e.pointerType, x: e.clientX, y: e.clientY, moved: false };
  });
  els.sheet.addEventListener('pointermove', (e) => {
    if (sweep !== null && Math.hypot(e.clientX - sweep.x, e.clientY - sweep.y) > 16) sweep.moved = true;
    // A finger that has not committed to a sweep yet must not cover the sheet: it is still
    // plausibly heading for a scroll, and the glass would be a curtain over the page.
    if (e.pointerType !== 'mouse' && (sweep === null || !sweep.moved)) return;
    const box = els.sheet.getBoundingClientRect();
    raiseGlass(e.clientX - box.left, e.clientY - box.top, e.pointerType);
  });
  els.sheet.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') setGlassDown(); });
  // A lifted finger leaves the glass where it was put: the reading is what the gesture was
  // for. A gesture the browser takes away -- a scroll down the page -- puts it down, and
  // puts the invitation back with it, because nobody ever really made it.
  els.sheet.addEventListener('pointercancel', () => { drag = null; setGlassDown(); });
  els.sheet.addEventListener('pointerup', (e) => {
    // A finger only earns the glass when it leaves the paper: until then the browser may
    // still take the gesture away for a scroll, and a scroll is not somebody using it.
    if (glass.on) glassUsed();
    if (drag === null || !reading()) { drag = null; return; }
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag = null;
    if (Math.abs(dx) < 44 || Math.abs(dx) < Math.abs(dy) * 1.6) return;
    swipeAt = performance.now();
    stepPager(dx < 0 ? 1 : -1);
  });
  els.sheet.addEventListener('click', (e) => {
    if (performance.now() - swipeAt < 500) return;
    // Looking is not printing. A sweep big enough to raise the glass is not a tap, and a
    // sheet of paper is the most expensive thing on this page.
    if (sweep !== null && sweep.moved) return;
    // The bed means what it shows. While a sheet lies under the platen a tap on it pulls;
    // while the copy is open a leaf is what the bed *is*, so a tap turns it -- the near
    // half of the leaf forwards, the far half back, which is the way a hand does it.
    if (reading()) {
      const box = els.sheet.getBoundingClientRect();
      stepPager(e.clientX - box.left < box.width * 0.45 ? -1 : 1);
      return;
    }
    pullImpression(true);
  });
  els.sheet.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pullImpression(true); return; }
    // The glass is an instrument you point at a letter, and a pointer is not the only way
    // to do that: the arrows bring it up over the middle of the paper and walk it about,
    // and Escape lays it down. Without this the closest look at a fault is available to
    // exactly one kind of hand.
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (view.bed === null) return;
    if (step) {
      e.preventDefault();
      const here = glass.at ?? { x: view.bed.cssW / 2, y: view.bed.cssH / 2 };
      raiseGlass(here.x + step[0] * 24, here.y + step[1] * 24, 'key');
      return;
    }
    if (e.key === 'Escape') setGlassDown();
  });
  els.keep.addEventListener('click', () => {
    void keepSheet();
  });
  els.flip.addEventListener('click', () => {
    if (!view.buffers) return;
    state.side = state.side === 'recto' ? 'verso' : 'recto';
    els.flip.setAttribute('aria-pressed', String(state.side === 'verso'));
    paintBed();
  });
  // The voice is wanted from the start, but the audio device is not opened until a hand
  // pulls the press -- so the first sound a visitor hears is the first thing they asked for,
  // and a page sitting in somebody else's tab has opened nothing on its own. This row's
  // first job is therefore to take the sound away; the label and the figure say which way it
  // is, and the app keeps nothing, so it is wanted again next visit.
  els.voice.addEventListener('click', () => {
    const on = els.voice.getAttribute('aria-pressed') !== 'true';
    if (on) {
      if (!voice.enable(true)) {
        els.voice.disabled = true;
        els.voice.textContent = 'no audio here';
        els.voiceN.textContent = 'no audio here';
        return;
      }
    } else voice.disable();
    els.voice.setAttribute('aria-pressed', on ? 'true' : 'false');
    els.voice.textContent = on ? 'silence the press' : 'ring the press';
    els.voiceN.textContent = on ? 'sounding' : 'silent';
    paintFoot();
    // Say what was just changed, in the words the sound itself will bear out: the two things
    // a listener can check are the weight of the throw and the damp of the sheet.
    hint(on
      ? ['the press speaks again \u2014 pull harder and the thud lands heavier; damp paper dulls it', '']
      : ['the press is silent again \u2014 the platen still lands, without the sound', '']);
  });
  els.lift.addEventListener('click', async () => {
    if (reading()) return;
    state.lifted = !state.lifted;
    // Taking the sheet off the bed by one corner is the other half of the paper's voice,
    // and it is heard from the sheet's own water, not from the pile's.
    voice.play('handling', { damp: heldWater(shown()) }, true);
    if (state.lifted) {
      // The chase has to be printed to be looked at: every sample of the film is worked
      // out before it can be coloured, so this costs the press an impression's arithmetic
      // and says so first, exactly as the copy does when a leaf has to be re-printed.
      hint(['reading the ink off the metal \u2014', '']);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      if (!state.lifted) return;
    }
    paintBed(); paintPager(); save();
  });
  els.prevPage.addEventListener('click', () => stepPager(-1));
  els.nextPage.addEventListener('click', () => stepPager(1));
  els.fold.addEventListener('click', () => {
    if (!foldable()) return;
    state.folded = !state.folded;
    // The forme stays on the press when the sheet is folded; the copy is what a folded
    // sheet is *for*, and the metal under it is not what anybody came to read.
    state.lifted = false;
    // The copy opens where the press has been working: fold the second sheet of a work
    // and you are on page 9, not back at the beginning of a book you have not reached.
    state.leaf = Math.min(state.sheet * signature(state.makeUp).pages, book().faces.length - 1);
    const first = shown();
    paintBed(); paintPager();
    if (first === null) clearReadout(); else readout(first);
    if (state.folded) {
      const p = plan();
      const more = book().sheets > 1
        ? ` The work is ${book().sheets} sheets of this fold, stitched one to the next: the arrows read on past this quire into the rest of the copy, blank paper and all.`
        : '';
      verdict('Folded', `The sheet is ${p.short}: ${p.leaves} leaves, ${p.pages} pages, reading ${p.reading[0]} to ${p.reading[p.pages - 1]}. The pages came out of that order because the forme was set for it. The arrows turn a leaf, and the two pages you are looking at are the back of one leaf and the front of the next -- so the even folio is always on the left, and at the end of a gathering the facing pages belong to two different sheets of paper.${more}`);
    }
    save();
  });
  // Choosing the make-up changes the sheet of paper, not the type on it: the setting and
  // the pagination stay exactly as they were, and what changes is which pages share a
  // side and how the sheet will fold.
  els.makeUp.addEventListener('click', (e) => {
    const button = e.target.closest('button[data-makeup]');
    if (!button) return;
    const next = button.dataset.makeup;
    if (next === state.makeUp) return;
    state.makeUp = next;
    state.sheet = 0; state.forme = 0; state.folded = false; state.leaf = 0;
    view = { item: null, buffers: null, metrics: view.metrics, forms: [null, null], formIds: [null, null] };
    dropCopiedFormes();
    syncControls(); paintPager(); paintBed(); clearReadout(); save();
  });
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
  els.wipeForm.addEventListener('click', () => {
    shop = wipeForm(shop);
    // The bed is repainted here and not on the other two verbs because this is the one
    // verb the lifted forme is a diagnosis *of*: the loop is a grey sheet, a look at the
    // filthy shoulders, the cloth, and the shoulders clean again. A wipe that changed the
    // number and not the iron would be a number with a button on it.
    paintShop(); paintGauge(); paintProof(); paintBed(); save();
    verdict('Wiped', 'The cloth has taken the dirt off the low metal -- the shoulders of the sorts, the spacebands, the leads. The ink on the balls is untouched, so the next sheet can go on straight away; and rolling them lays a fresh film over those shoulders, which is why the tint creeps back over the next sheets rather than being cured once.');
  });
  els.recast.addEventListener('click', () => {
    shop = { ...shop, wear: 0 };
    paintShop(); paintGauge(); paintProof(); save();
    verdict('A new fount', 'The letters are clean metal again: no wear, full faces, the hairlines intact. What you print with it from here is on you.');
  });

  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); pullImpression(true); }
    const t = e.target;
    if (t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT')) return;
    if (e.key === 'ArrowLeft') els.prevPage.click();
    if (e.key === 'ArrowRight') els.nextPage.click();
  });

  window.addEventListener('resize', onResize);
  if ('ResizeObserver' in window) new ResizeObserver(onResize).observe(els.bed);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { relayout(); paintProof(); });

  els.bed.style.backgroundImage = `url("${bedSurface()}")`;
  paintOutputs(); paintGauge(); paintShop(); paintSlip(); paintPullInvite(); relayout(); paintProof();

  if (run.length > 0) {
    els.rackEmpty.style.display = 'none';
    els.shelves.innerHTML = '';
    for (const item of run) els.shelves.append(cardFor(item));
    refreshWet();
    readout(run[0]);
    paintDay();
    verdict('From the rack', `${run.length} sheet${run.length > 1 ? 's' : ''} from an earlier sitting. Tap one to put it back on the bed.`);
  } else {
    // An empty bench is what a press really looks like before anyone touches it, and it
    // used to be the first thing every visitor met: a sheet of blank paper, a brass bar,
    // and the explanation of what the bar does several screens below the fold. So the shop
    // pulls a proof before the visitor does -- the same code path as any other pull, plate
    // and price included -- and the first screen is a printed page with its measured
    // verdict under it. Waiting for the fonts is not courtesy: a proof set with fallback
    // metrics is a setting nobody would ever get, and the galley's whole claim is that the
    // breaks it shows are the ones a compositor would have had.
    opening = true;
    paintSlip();
    const ready = document.fonts === undefined ? Promise.resolve() : document.fonts.ready;
    void ready.then(async () => {
      await pullProof();
      opening = false;
    });
  }
  setInterval(refreshWet, 5000);

  // The last sentence names the control a reader is meant to go and find, so it has to name
  // the one that is on the page. The voice starts wanted, which means this row reads
  // "silence the press" until a hand takes the sound away, and a sentence that told a first
  // visitor to look for "ring the press" pointed at a label that does not exist yet.
  const footLine = (on) => 'The press can be heard as well as seen'
    + (on ? ', and it answers your hand: \u201csilence the press\u201d, at the foot of the ink column, takes it away.'
      : ', and it is quiet now: \u201cring the press\u201d, at the foot of the ink column, lets it back in.')
    + ' What you hear is the platen\u2019s own force and the sheet\u2019s damp, rendered from those two numbers rather than recorded from anything.';
  const paintFoot = () => {
    // Four sentences used to be one expression short here: without the `+`, automatic
    // semicolon insertion ends the assignment at "embedded." and the rest is a statement
    // that does nothing -- a footer that quietly loses a sentence nobody looks for.
    els.foot.textContent =
      'Type is set in Didot points (0.376065 mm), twelve to a pica, at true size on this screen. ' +
      'The ink is a craft-qualitative model -- threshold over a spread coverage field -- and the numbers under the bed are measured off the printed raster, not read back from the sliders. ' +
      'The sheet is set in EB Garamond (Georg Duffner, SIL Open Font License 1.1), subset and embedded. ' +
      'Nothing is fetched and nothing is uploaded: your copy stays in this tab. ' +
      footLine(voice.wanted());
  };
  paintFoot();

  // A hook for the browser tests: the state, the model it implies, and a way to pull
  // without a mouse.
  // A hook for the browser tests: the state, the model it implies, and a way to pull
  // without a mouse. `set` changes what the controls ask for and nothing else -- the
  // press stays exactly as untidy as it was -- while `setShop` puts the shop into some
  // other state directly. Keeping the two verbs apart is what lets a test ask whether
  // the page really prints the ink the balls carry rather than the ink the slider does.
  window.handpress = {
    voice: () => ({ active: voice.active(), state: voice.state(), on: voice.wanted() }),
    sound: { impression, handling },
    state, counters, geom: () => geom, run: () => run, shop: () => shop,
    // The two lines the shop judges its own rows against, for the checks that have to know
    // where a notch should sit without keeping a second copy of the numbers here.
    lines: () => ({ aim: IN_TRUE, wipeAt: SHOP.WIPE_AT }),
    // The least distance a row will mark. A check that decides whether a step *should* be
    // there has to ask the press where its own bar is, rather than keep a second copy.
    spendMin: () => SPEND_MIN,
    // How long a sheet stays wet enough to mark the next one laid on it. The check that
    // watches the sheen go away needs the press's number, not a copy that can drift.
    dryMs: () => DRY_MS,
    // The order book: which commission is up, and what it is owed. `order` is the terms the
    // ledger is being measured against, so a check that drives the whole book can ask which
    // make-up is wanted instead of restating the list and drifting from it.
    job: () => job,
    // The day's account, with the press's own numbering of its paper beside it. Two counts
    // of the same fact from different machinery: the ledger's keys are the papers it was
    // told about, and `paper` is the tally the bed keeps. They can only disagree by a bug.
    day: () => ({ ...dayTally(), paper: lastPaper }),
    order: () => orderOf(job),
    model: () => printModel(recipeNow()), recipe: recipeNow,
    // The picture on the bed at the press's own resolution: what `save the sheet` writes,
    // without the download attached to it. See `sheetPng`.
    png: () => sheetPng(),
    // The whole sentence the pager was asked to say, before the row cut it down to a tier.
    // The rendered label is a fact about the window; this is the fact about the press.
    pager: () => pagerFull,
    // The sheet: the plan it is made up to, what has been printed on each side, and what
    // the bed is currently showing. Checks ask this rather than reading pixels, because
    // "which pages are on this forme" is a fact about the press, not about the screen.
    sheet: () => ({
      makeUp: state.makeUp, sheet: state.sheet, sheets: sheetCount(), forme: state.forme,
      folded: state.folded, leaf: state.leaf, book: geom.pages.length,
      foldable: foldable(),
      plan: plan().sides.map((s) => s.map((x) => ({ number: x.number, col: x.col, row: x.row, turn: x.turn }))),
      printed: view.forms.map((f) => (f === null ? null : { pages: f.printed.map((x) => x.number), inked: f.report.inked, coverage: f.coverage })),
    }),
    // The book the pulled sheets make. Every face of the work, whether it has ink behind
    // it, and which sheet of paper it lies on -- asked rather than inferred from pixels,
    // because "page 9 has not been pulled yet" is a fact about the shop.
    copy: () => {
      const faces = copyFaces();
      const r = reading() ? readFace() : null;
      return {
        faces: faces.length, sheets: book().sheets, focus: state.leaf,
        // The folios the bed is actually showing -- two of them read as an opening, one read
        // as a leaf. A check that wants to know whether page 9 is on the bed asks this, and
        // does not have to know what the window decided.
        shown: reading() ? spreadFaces(readSpread()).map((f) => f.number) : [],
        printed: faces.reduce((n, f) => n + (f.item === null ? 0 : 1), 0),
        numbers: faces.map((f) => f.number),
        view: r === null ? null : {
          number: r.face.number, sheet: r.face.sheet, side: r.face.side,
          pulled: r.item !== null, inked: r.report === null ? null : r.report.inked,
        },
        // What the bed is showing right now: one leaf, or an opening of two. A check that
        // claims "the pages facing each other are the back of one leaf and the front of the
        // next" has to ask which layout the window is entitled to, because a phone on its
        // side is not showing two pages and never will be.
        opening: (() => {
          const open = reading() ? readSpread() : null;
          return open === null || !spreading() ? null
            : { left: open.left?.number ?? null, right: open.right?.number ?? null,
              leftSheet: open.left?.sheet ?? null, rightSheet: open.right?.sheet ?? null };
        })(),
      };
    },
    set(patch) {
      Object.assign(state, patch); syncControls();
      relayout(); paintOutputs(); paintGauge(); paintProof(); paintShop();
    },
    setShop(patch) { shop = { ...shop, ...patch }; paintShop(); paintGauge(); paintProof(); },
    // A page that pulls a proof on its own is a page a screenshot has to wait for. The
    // check asks rather than sleeps, because the pull is the slowest thing here and a
    // fixed pause would be either too long for a laptop or a race on a runner.
    busy: () => opening || pulling,
    // Whether the lever is still asking to be pulled. The shop's own opening proof is the
    // only sheet that does not answer it, so `pull()` answers -- and a figure posed after a
    // pull is photographed without the ring, as a person would see it. See `pullInvite`.
    invited: () => pullInvite,
    async pull() { await pullImpression(); },
    audit: () => view.item ? view.item.report : null,
    // The lifted sheet: whether the bed is showing the metal rather than a print. The
    // pixels are on the page for a check to measure; this answers which picture they are.
    lifted: () => state.lifted,
    // The glass: whether it is over the paper, whether anybody has ever used it, and what
    // it magnifies. A check that wants to know if the sheet's own pixels are reachable asks
    // this rather than reading a transform off an element.
    glass: () => ({
      shown: glass.on, used: glass.tried, plate: els.bednote.textContent,
      // Where the glass is looking, in the sheet's own samples, and how big a sample is
      // drawn there. A check that the ring aims the glass asks this rather than measuring
      // the picture, because "is the fault under the lens" is a fact about the press.
      field: glass.field ?? null,
      mag: view.bed === null ? null : view.bed.srcW / view.bed.cssW,
      source: view.bed === null ? null
        : { w: view.bed.srcW, h: view.bed.srcH, cssW: view.bed.cssW, cssH: view.bed.cssH },
    }),
  };
}

function syncControls() {
  els.copy.value = state.text;
  for (const b of els.makeUp.children) b.setAttribute('aria-pressed', String(b.dataset.makeup === state.makeUp));
  els.oMakeUp.textContent = MAKE_UP[state.makeUp].short;
  els.measure.value = state.measure; els.size.value = state.size; els.lead.value = state.lead;
  els.ink.value = state.ink; els.pressure.value = state.pressure; els.damp.value = state.damp;
  // Every dial in the document, not a list of them: a dial added to the stick must not be
  // able to arrive without a track that says where it sits.
  for (const r of document.querySelectorAll('input[type=range]')) paintTrack(r);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();

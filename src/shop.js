/*
 * What the shop carries from one pull to the next.
 *
 * WHY A SHOP, WHEN THE PRESS IS A FUNCTION
 * press.js is stateless on purpose: a recipe in, a sheet out, nothing remembered.
 * A shop is not a function. Ink is *spent* -- the balls give it to the type, the type
 * gives it to the sheet, and none of it comes back. A pile of paper wetted overnight
 * dries as the day goes on. Metal wears. So a working press does not have three
 * settings, it has three *states*, and the printer's part is to keep them where they
 * are wanted rather than to read them off a dial.
 *
 * That is the difference between this file and the one above it, and it is why the
 * interface asks you to do something rather than only to choose: the slate holds the
 * ink you have worked up, the balls carry what they carry, and a sheet prints with the
 * second, never the first.
 *
 * WHAT IS CLAIMED, AND HOW FAR
 * Nothing here is a published rate; there is not one to cite. What is claimed is the
 * *shape* of each law, and each shape is either bookkeeping about a quantity that is
 * conserved or a drift with only one direction available to it:
 *
 *   INK    Ink is conserved, so a pull takes ink off the balls in proportion to what
 *          they carry and to the surface of type that touches them. A page of 8 point
 *          covers more sheet than a heading at 24, so it drinks the balls dry faster.
 *          An empty forme cannot drink. Nothing can go negative.
 *
 *   DAMP   A wetted pile in a warm shop dries. It cannot dry upwards, and nothing here
 *          puts water back: only the printer does that, with the cloth.
 *
 *   WORK   One beating of the balls on the slate closes a fixed share of the gap
 *          between them and never overshoots, because the slate is a ceiling as well
 *          as a target: you cannot take up ink that is not lying on the table. Worked
 *          on a clean slate the same action takes ink off, which is why one action
 *          serves both directions and the model needs no second verb.
 *
 *   DIRT   The balls roll over the whole forme, so they lay film on the low metal round
 *          the faces as well as on the faces. Nothing takes it off again: the paper does
 *          not reach the shoulders until the packing has been compressed past them, and
 *          when it does the sheet is the thing that gets fouled, not the form. So dirt
 *          has one direction, like damp -- and the one way back is the printer's cloth.
 *          This is the only state in here that an action can put *right* rather than
 *          nearer to an aim, because it has no aim: a clean form is not a target the
 *          press drifts away from and returns to, it is the state before the day began.
 *
 *          One rolling of the ball dirties the form, and the film it grinds in is what
 *          the ball is carrying. The *extent* of low metal is deliberately not a term,
 *          even though the ink law two paragraphs above does have one: `coverage` is a
 *          share of a chase, and measured on the running page it is 0.0105 for an octavo
 *          locked up with the default copy and 0.27 for the same octavo filled out to a
 *          quire -- a factor of twenty-six that says how much paper is left blank, not how
 *          many shoulders the leather crosses. A form fouls by the pass, the way a printer
 *          counts it ("this form has run two hundred"), and the ink on the balls decides
 *          how much of it is laid each time.
 *
 * The constants therefore set how fast the day is told, not what a densitometer would
 * say, and tests/shop.test.mjs pins the shapes above rather than a number.
 */

export const SHOP = {
  // One good beating brings the balls nearly to the slate and never all the way to it.
  // The ceiling this leaves is not a tuning choice: a pull lifts film off the balls, so
  // a press tended before every sheet prints at (1 - drain) of the slate however hard
  // you beat -- measured here at five sixths, which is what the shop test pins.
  TAKE: 0.85,
  // A pile wrapped in a damp cloth overnight comes all but the last calliper back: the
  // cloth does in one go what the hand does in two.
  SOAK: 0.95,
  // The share of its charge a forme takes, per leaf of type laid on the balls. A page of
  // 12 point covers about a twelfth of a leaf, so a proof asks for roughly a seventh.
  PER_AREA: 1.5,
  // A forme cannot take the whole charge at once: the balls still carry film after the
  // hundredth sheet of an edition, which is what inking up feels like under the hand.
  // The ceiling is what a day of made-up work runs into -- four or eight leaves of type
  // ask for more than this at a single pull -- which is why a sheet is inked up between
  // two pulls and a proof leaf, which does not reach it, can be run down for a while.
  MAX_DRAIN: 0.3,
  // Millimetres of water, so to speak: a pile this damp is bone dry in fifty sheets.
  DRY_PER_SHEET: 0.012,
  // How much of a fouled form one inked pass lays. The shape is the claim -- film ground
  // into the shoulders, saturating because a shoulder holds no more than a shoulder can
  // hold -- and this number only says how long a day is: at the shop's own ink it takes
  // twelve passes before the wash on the paper reaches `FAULT.soiled`, which is the second
  // half of the longest commission on the book and past the end of every other one.
  GRIND: 0.075,
  // When the row wakes up: about five passes at the shop's own ink, against the twelve that
  // lose a sheet. The row is the warning and the verdict is the consequence, and the gap
  // between them is the time in which a printer can lift the sheet, look at the shoulders,
  // and reach for the cloth without having spoiled anything yet. Where each of them lands
  // against `FAULT.soiled`, measured off a rendered page, is asserted in press.test.
  WIPE_AT: 0.25,
};

/** Below this, the difference between the shop and the aim is not worth a sentence. */
export const IN_TRUE = 0.02;

/** Which way a state sits relative to the aim. Three cases, and no fourth. */
export const OUT = { SHORT: 'short', TRUE: 'true', OVER: 'over' };

/** A shop at the start of the day, newly brought into true with the aim. */
export const openShop = (aim, wear = 0) => ({
  charge: aim.ink, wet: aim.damp, wear, grime: 0, sheets: 0, drank: 0,
});

/** One beating of the balls on the slate. Never overshoots; works either way. */
export const workBalls = (shop, aimInk) => ({
  ...shop, charge: shop.charge + (aimInk - shop.charge) * SHOP.TAKE,
});

/** The cloth over the pile. */
export const dampPile = (shop, aimDamp) => ({
  ...shop, wet: shop.wet + (aimDamp - shop.wet) * SHOP.SOAK,
});

/** What one pull takes off the balls, given how much of the sheet the type covers. */
export function spentInk(charge, coverage) {
  const ask = SHOP.PER_AREA * Math.max(0, coverage);
  return Math.min(charge, charge * Math.min(SHOP.MAX_DRAIN, ask));
}

/** A sheet laid on the bed is taken off the pile, and the pile is a little drier. */
export const dried = (wet) => Math.max(0, wet - SHOP.DRY_PER_SHEET);

/**
 * The whole cost of one impression, taken after the sheet has been printed.
 *
 * The order matters and is the order of the press: the sheet is printed with the
 * charge it finds, and only then is that charge spent. Ink that has gone onto paper is
 * not available to the next sheet, so the drain cannot be applied before the pull
 * without every sheet printing lighter than the one you are looking at.
 */
export function afterPull(shop, coverage) {
  const taken = spentInk(shop.charge, coverage);
  // One rolling of inked leather over the chase grinds film into the shoulders, and the
  // dirt that can still arrive falls as the dirt already there -- a saturating drift, for
  // the same reason a sponge stops taking up. `charge` before the drain, because it is the
  // charge that was rolled.
  const ground = SHOP.GRIND * shop.charge * (1 - shop.grime);
  return {
    ...shop,
    charge: shop.charge - taken,
    wet: dried(shop.wet),
    grime: shop.grime + ground,
    sheets: shop.sheets + 1,
    drank: taken,
  };
}

/**
 * The cloth, over the whole forme. Dirt off, everything else as it stands.
 *
 * Not `aim`-directed and not partial: a form is wiped between formes and between jobs,
 * in one movement, and the ink on the faces comes off with the dirt off the shoulders.
 * A printer re-inks after wiping rather than wiping part of the way, so there is no
 * amount to set -- which is also why the row's button is enabled on any dirt at all
 * rather than on a gap to a number.
 */
export const wipeForm = (shop) => ({ ...shop, grime: 0 });

/** `short`, `true` or `over`: which way a state is out of true with the aim. */
export function outOfTrue(have, aim) {
  if (aim - have > IN_TRUE) return OUT.SHORT;
  if (have - aim > IN_TRUE) return OUT.OVER;
  return OUT.TRUE;
}

/** Is there anything for the printer to do to this state right now? */
export const needsWork = (have, aim) => outOfTrue(have, aim) !== OUT.TRUE;

/**
 * Is the form fouled far enough to be worth getting up for?
 *
 * Not `needsWork(grime, 0)`, which wakes on the first pull of a morning and would say
 * "wipe" for the rest of the day. Dirt has no aim to be out of true with, so the question
 * has to be asked of the dirt itself: deep enough to show on the next firm sheet.
 */
export const wantsWiping = (grime) => grime > SHOP.WIPE_AT;

/*
 * How far out a state has to be before the page says so out loud.
 *
 * Not the same number as `IN_TRUE`, and deliberately so: `IN_TRUE` decides whether an
 * action could do anything, which is a question about the press, while this decides
 * whether to interrupt somebody, which is a question about a tenth of a film of ink --
 * about four sheets of difference on a page of 12 point, which is roughly when a sheet
 * starts telling you. A sentence at 0.02 would be a sentence after every pull.
 */
export const WORTH_A_WORD = 0.15;

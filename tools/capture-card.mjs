/*
 * tools/capture-card.mjs -- paint the pictures this repo publishes.
 *
 *   node tools/capture-card.mjs            # docs/thumb.jpg, the 2:1 front-page card
 *   node tools/capture-card.mjs pale       # docs/shot-pale.jpg
 *   node tools/capture-card.mjs foul       # docs/shot-foul.jpg
 *   node tools/capture-card.mjs sheet      # docs/shot-sheet.jpg -- a made-up forme
 *   node tools/capture-card.mjs book       # docs/shot-book.jpg -- the same sheet folded
 *   node tools/capture-card.mjs quires     # docs/shot-quires.jpg -- the next sheet of the book
 *   node tools/capture-card.mjs copy       # docs/shot-copy.jpg -- the copy, read across a gathering
 *   node tools/capture-card.mjs wants      # docs/shot-wants.jpg -- a folio nobody has pulled
   node tools/capture-card.mjs spread     # docs/spread.jpg -- the folded sheet opened as a book
  node tools/capture-card.mjs glass      # docs/shot-glass.jpg -- the glass the press's own ring asked for
  node tools/capture-card.mjs forme      # docs/shot-forme.jpg -- the chase with the paper lifted
  node tools/capture-card.mjs tint       # docs/shot-tint.jpg -- a fouled form's tint on the paper
  node tools/capture-card.mjs iron       # docs/shot-iron.jpg -- the same form, lifted and filthy
  node tools/capture-card.mjs day        # docs/shot-day.jpg -- the shop's account of the day, printed
  node tools/capture-card.mjs rack       # docs/shot-rack.jpg -- the drying rack, one verdict per card
 *
 * Every state goes in through the app's own hook, in the same numbers the browser check
 * uses, so a picture is a fact about the code and not about when somebody pressed a
 * button. BROWSER=firefox works where Chromium cannot start; the figures are the page
 * either way, and the composition does not depend on which engine drew it.
 *
 * The card is the whole press at the ink it ships with: the leaf printed, the stick hidden,
 * the ink on the right. It is 2:1 because that is what the organisation's front page shows,
 * and 1600 px wide because the front page displays it at about 1160 -- at two device pixels
 * apiece, which is what a reader with a HiDPI panel is actually shown. `spread` is the same
 * press opened as a book, for the README, where the frame is not on a byte budget.
 *
 * The two figures are the ink story, one claim per picture, with the sentence the app
 * itself prints inside the frame so the reader can check the words against the paper:
 * short ink breaks the hairlines first, and over-ink siltss up the counters.
 */
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const POSES = {
  // Display size on purpose. A page of 12 pt book text is what the press is *for*, but at
  // the front page's 1162 px card it is texture nobody can read, and texture of that
  // density is what the byte budget is guarding against -- the first two cards, plain
  // and cropped, came out at 58 KB and 43 KB. Set at 20 pt the leaf says what a card
  // has to say: this is type, it is black, and the ink is doing something.
  // 1600 x 800 rather than 1500 x 750: the leaf grew with the commission slip, and at
  // 750 the line under the bed hung below the frame. The frame guard at the foot of this
  // file is what keeps that from happening again.
  card: { dry: true, out: 'docs/thumb.jpg', width: 1600, height: 800, strip: true, chip: 'Caxton', recipe: { ink: 0.55, pressure: 0.5, damp: 0.35, size: 22, lead: 6 }, bare: true },
  // The README's opening picture: the folded sheet opened at its first real opening, so
  // type faces type across the gutter. A leaf is taller than it is wide and the bench grows
  // around it -- measured, the printed paper is 480 px of a 1600 px frame -- which reads as
  // a dark panel at thumbnail size. Opened, the book is 760 px of the same frame and the
  // first thing a reader sees is a page of black type.
  //
  // It is not the front page card, and that is the front page's rule rather than a
  // preference here: the organisation's thumbnail budget was moved once, in November, for
  // exactly this app's dense printed page, and its own note says a second card over 40 KB
  // is re-cut rather than the budget moved again. The book encodes at 60 KB and the leaf at
  // 36, so the card stays the leaf and the README gets the book. Both come from this file.
  spread: { out: 'docs/spread.jpg', width: 1600, height: 800, chip: 'A printer', makeUp: 'quarto', formes: 2, fold: true, turn: 1, turnTo: 'nextPage', recipe: { ink: 0.6, pressure: 0.55, damp: 0.4, size: 22, lead: 6 }, bare: true },
  // Both of these quote the proof strip in the README -- it is the one place the pale and
  // fouled ink can be read as letters rather than as a grey wash -- so both are tall enough
  // to hold it whole, and `strip: true` makes the frame guard check that.
  pale: { dry: true, out: 'docs/shot-pale.jpg', width: 1280, height: 910, strip: true, recipe: { ink: 0.1, pressure: 0.45, damp: 0.2 } },
  foul: { dry: true, out: 'docs/shot-foul.jpg', width: 1280, height: 910, strip: true, recipe: { ink: 0.95, pressure: 0.9, damp: 0.9 } },
  // The third ink fault, and the one a visitor has to go looking for. Pale needs the
  // three causes together -- a thin film, a light screw, and paper too dry to take it --
  // and small type, because a page of broad stems holds its black whatever the balls
  // carry. Posed at the setting the sweep found, not at a setting chosen to photograph
  // well: the point of the figure is that the line under the bed says `pale`. The strip
  // is laid away here on purpose, because a mark one sample wide reads blacker when the
  // lens gives it three pixels, and a figure about a page that is not black should not
  // carry a band of it that looks black.
  weak: { dry: true, out: 'docs/shot-weak.jpg', width: 1280, height: 800, recipe: { ink: 0.24, pressure: 0, damp: 0.2, size: 9, lead: 2 } },
  // The two figures for making up a sheet. The first is the thing itself: eight pages of
  // type on one sheet, four of them set upside down because the fold will bring them up.
  // The second is the reason: the same sheet folded, one leaf of a book at a time.
  // The copy for both is the press's own notes, which is the one preset long enough to
  // fill a quarter sheet -- so the figure shows a full chase rather than a half-empty
  // one, and what the reader can see printed is the instruction sheet for doing it.
  sheet: { dry: true, out: 'docs/shot-sheet.jpg', width: 1280, height: 800, chip: 'A printer', makeUp: 'quarto', formes: 2, recipe: { ink: 0.55, pressure: 0.5, damp: 0.35, size: 12, lead: 2 } },
  book: { out: 'docs/shot-book.jpg', width: 1280, height: 800, chip: 'A printer', makeUp: 'quarto', formes: 2, fold: true, recipe: { ink: 0.55, pressure: 0.5, damp: 0.35, size: 12, lead: 2 } },
  // The second sheet. The copy runs past one quire, so the press is now printing a book
  // rather than a broadside, and the figure has to show the three things that say so: the
  // pager naming the sheet, and the note naming the eight folios this chase carries. The
  // rack is out of frame at this height: two formes of the first sheet are on it.
  // The back of a hammered leaf. This one is here because the ridge used to be a number
  // and a sentence; the picture is the same fact with the light in it.
  bite: { dry: true, out: 'docs/shot-bite.jpg', width: 880, height: 700, recipe: { ink: 0.62, pressure: 0.95, damp: 0.5, size: 24, lead: 6 }, flip: true, solo: true, glass: [0.3, 0.62] },
  // The copy, open at the first leaf of the work while the press stands on the second
  // sheet: the book read across a gathering, which is the thing the shop is for. The leaf
  // is drawn with its gutter shadow and the fore-edge of the sheets under it, and the line
  // under it is the copy's own -- folio, sheet of paper, and what the pull was worth.
  // Two gatherings meeting at one fold: the sheet the press finished and the one it went on
  // to, facing each other with the stitch between them. The pose folds with sheet 2 done, and
  // folding opens the book where the press was working, so the seam is where it lands.
  copy: { out: 'docs/shot-copy.jpg', width: 720, height: 900, chip: 'A printer', copy: 2, makeUp: 'quarto', formes: 2, step: 1, again: 2, fold: true, solo: true, recipe: { ink: 0.55, pressure: 0.5, damp: 0.35, size: 12, lead: 2 } },
  // The same work with only its first sheet pulled, open at the ninth folio. This is the
  // state the copy exists to make legible: a book that is a third finished, showing the
  // other two thirds as paper, and saying -- in the line under the leaf -- which forme
  // each blank is waiting for. Nothing here is padded to look complete.
  // The same opening as the frame above, with only the first gathering pulled: ink on the
  // left, paper on the right, and four turns instead of eight because an opening turns two
  // pages at a time.
  wants: { out: 'docs/shot-wants.jpg', width: 720, height: 900, chip: 'A printer', copy: 2, makeUp: 'quarto', formes: 2, fold: true, turn: 4, turnTo: 'nextPage', solo: true, recipe: { ink: 0.55, pressure: 0.5, damp: 0.35, size: 12, lead: 2 } },
  // The platen on its way down, held a little past half of a 340 ms descent. An animation
  // cannot be photographed by waiting for it -- the shutter lands wherever it likes, or
  // after the whole thing -- so the figure asks the stylesheet how long the phase is and
  // parks the animation there, which is the same frame every time.
  plate: { dry: true, out: 'docs/shot-plate.jpg', width: 1000, height: 760, plate: 0.34, recipe: { ink: 0.62, pressure: 0.7, damp: 0.4, size: 18, lead: 4 } },
  // The glass over the sheet it is for. The bed has to average 2.8 print samples into each
  // screen pixel at this size, so out there a page set short of ink looks merely faint;
  // under the lens, where one pixel is one sample, the thin strokes are visibly broken out
  // of the letters. This is the one place the app lets a reader check the words under the
  // paper against the paper, so it is the figure that belongs in the README. 840 px rather than
  // 780 because the shorter frame ran the crop through the middle of the film row at the foot of
  // the ink panel, and a figure that cuts a control in half publishes half a control.
  //
  // The glass is raised by tapping the ring, not by aiming at the middle of the leaf, for two
  // reasons. The caption under this figure ends `see the ring`, and a figure whose lens is
  // nowhere near the ring is a figure whose caption is a suggestion; and the ring is the only
  // door to the stepped glass, so this is the one picture that can show a reader what tapping
  // it does -- the plate inside the frame says `1 sample = 2x2 px`, which is the claim.
  // The same quarto as `sheet`, with the paper off the bed: the forme itself, the iron
  // between the letters, and the film the balls laid on both. The linen tester is over it
  // because that is the only way the reversal can be read in a picture -- at the size the
  // bed shows a chase, reversed type is texture -- and reading it backwards is the whole
  // reason to look.
  //
  // The chase is full: this preset runs to eight pages now, where it used to stop at seven and
  // leave the upper-left cell bare -- bright because nothing stood there to hold a film. A
  // figure that had outlived its copy kept saying so, which is what a re-run is for: the tool
  // prints the stick's note beside the frame so the sentence can be checked against the page.
  forme: { out: 'docs/shot-forme.jpg', width: 1280, height: 800, chip: 'A printer', makeUp: 'quarto', formes: 2, ball: true, lift: true, recipe: { ink: 0.55, pressure: 0.5, damp: 0.35, size: 12, lead: 2 }, glass: [0.62, 0.3] },
  glass: { dry: true, out: 'docs/shot-glass.jpg', width: 1120, height: 840, recipe: { ink: 0.12, pressure: 0.45, damp: 0.2, size: 14, lead: 3 }, ring: true },
  // The fourth fault, and the one that arrives by itself. The type has printed properly --
  // 100% landed, black -- and it is the paper all round it that has greyed, because the
  // balls roll film onto the shoulders of the sorts and the leads as readily as onto the
  // faces, and nothing prints that off again. The platen is hard (0.8) because the sheet
  // has to be pressed down onto the low metal for the tint to arrive at all: a soft pull
  // off the same fouled form prints clean paper, which is how a printer finds out late.
  tint: { dry: true, out: 'docs/shot-tint.jpg', width: 1280, height: 820, grime: 0.85, recipe: { ink: 0.62, pressure: 0.8, damp: 0.35, size: 16, lead: 5 } },
  // The cause, with the paper lifted: the same chase as `forme` above, with a day's dirt
  // rolled into it. Iron between the letters where that one was iron-and-film, and the
  // margins of the page still bright because nothing low stands out there to be touched.
  // Same chase, same ball, same linen tester as `forme`, so the two read as one pair.
  iron: { out: 'docs/shot-iron.jpg', width: 1280, height: 800, chip: 'A printer', makeUp: 'quarto', formes: 2, ball: true, lift: true, grime: 0.85, recipe: { ink: 0.55, pressure: 0.5, damp: 0.35, size: 12, lead: 2 }, glass: [0.62, 0.3] },
  // The shop's own words, printed. The account of the day is written by the chip and set at
  // 18 point, so this figure is a ledger a reader could hold: every number on the paper is a
  // fact about the run the command has just performed, and the tool prints the sentence so
  // the caption can be checked against it rather than copied off a screenshot. It waits a
  // sheet's drying time before *every* pull -- see the `settle` step below -- because the
  // first cut of this figure had the account lying on a wet sheet and came back with a
  // mirrored ghost over the lower two thirds of the page.
  day: { dry: true, out: 'docs/shot-day.jpg', width: 900, height: 1280, account: 3, settle: 45000, chip: 'This day', solo: true, recipe: { ink: 0.6, pressure: 0.55, damp: 0.2 } },
  quires: { dry: true, out: 'docs/shot-quires.jpg', width: 1280, height: 800, chip: 'A printer', copy: 2, makeUp: 'quarto', formes: 2, step: 1, again: 1, recipe: { ink: 0.55, pressure: 0.5, damp: 0.35, size: 12, lead: 2 } },
  // The rack, with a day on it. Every card here is a different verdict, and the word plus
  // the figure underneath it is the thing the panel exists to say, so this is the one figure
  // whose subject is the grade rather than the ink. The pulls are in the order the press
  // pulled them, which is the reverse of the order they hang.
  //
  // They are not arbitrary: each sheet is posed against the sheet that will be under it,
  // because a ghost comes off the wet one below and a sheet that has *taken* a ghost lays one
  // too -- left alone, the whole rack turns into set-off. So the pale, short and foul sheets
  // sit above gently set paper and the set-off sheet above the fouled one, and the amber card
  // waits at the end of a chain: a nearly dry spacer to break the cascade, then a 0.40 / 0.25
  // pull light enough to give back only 0.094 of black on its white (peak 0.103, so visible
  // under the lens and under the send-back line), then the sheet that catches it. That chain
  // is the only way the third tone of the docket can be photographed at all.
  rack: {
    out: 'docs/shot-rack.jpg', width: 1280, height: 800, focus: 'section.rack',
    recipe: { ink: 0.55, pressure: 0.5, damp: 0.35, size: 12, lead: 2 },
    // Oldest first -- the rack hangs them the other way round. See the chain above.
    day: [
      { q: { makeUp: 'leaf', size: 8, ink: 0.28, pressure: 0, damp: 0.1 }, s: { charge: 0.28, wet: 0.1, wear: 0 } },
      { q: { size: 12, ink: 0.12, pressure: 0.45, damp: 0.2 }, s: { charge: 0.12, wet: 0.2, wear: 0 } },
      { q: { size: 12, ink: 0.95, pressure: 0.9, damp: 0.9 }, s: { charge: 0.95, wet: 0.9, wear: 0 } },
      { q: { size: 12, ink: 0.9, pressure: 0.8, damp: 0.85 }, s: { charge: 0.9, wet: 0.85, wear: 0 } },
      { q: { size: 12, ink: 0.55, pressure: 0.5, damp: 0.1 }, s: { charge: 0.55, wet: 0.1, wear: 0 } },
      { q: { size: 12, ink: 0.15, pressure: 0.4, damp: 0 }, s: { charge: 0.15, wet: 0, wear: 0 } },
      { q: { size: 12, ink: 0.4, pressure: 0.5, damp: 0.25 }, s: { charge: 0.4, wet: 0.25, wear: 0 } },
      { q: { size: 12, ink: 0.55, pressure: 0.5, damp: 0.1 }, s: { charge: 0.55, wet: 0.1, wear: 0 } },
    ],
    expect: ['clean', 'short ink', 'pale', 'foul', 'set-off'],
    // Forty seconds after the last pull, not two: see the settle note on `pose.day`. The ten
    // pulls span about ten seconds, so this is the window where the sheet pulled first is dry
    // (fifty seconds old) and the one pulled last is not (forty): the figure then shows the
    // rack's own clock, oldest pale and newest still dark, which is what the blue dot in the
    // key and a card's own water are both there to say. The claim that survives a slow runner
    // is the ends, not how many cards fall on each side -- so the caption says only that.
    settle: 40000,
  },
};

/*
 * Every figure is drawn at two device pixels per CSS pixel.
 *
 * The press prints at a fixed raster (`forme.PRINT_Q`) and the bed shrinks it to whatever
 * the window offers, so a screenshot taken at `deviceScaleFactor: 1` throws away half the
 * sheet before a reader ever sees it: measured on the same leaf at 1280 px wide, the bed's
 * canvas held 365 backing pixels at dpr 1 against 982 at dpr 3, and the 365-pixel one is
 * the page set at eleven pixels to the em with every hairline averaged into the paper. A
 * reader on a phone or a laptop with a HiDPI panel sees the second picture; a figure taken
 * at dpr 1 showed them the first, and it is the picture the whole repo is judged by.
 * Downsampling is not the problem -- `high`, stepped halving and a 2x box average of the
 * same raster are indistinguishable -- so this buys the pixels rather than the filter.
 */
const DPR = 2;
// The figures are a photograph of a printed sheet, and paper grain is exactly what JPEG was
// made for: the same leaf at 2560 x 1820 is 2,391 KB as a PNG against 692 KB at quality 88,
// so the repo carries four times the pixels in fewer bytes than the PNGs it replaces. That
// margin is not nothing -- the front page of the README is nine of these -- and quality 88
// was chosen by looking, not by budget: at this contrast (black strokes on a cream sheet,
// flat dark chrome) the ringing that JPEG is famous for is not visible at 1:1.
const FIGURE_Q = 88;


const name = process.argv[2] ?? 'card';
const pose = POSES[name];
if (pose === undefined) {
  process.stderr.write(`unknown pose "${name}"; known: ${Object.keys(POSES).join(', ')}\n`);
  process.exit(1);
}

const entry = process.env.PLAYWRIGHT_ENTRY;
if (!entry) {
  process.stderr.write('PLAYWRIGHT_ENTRY is not set. Run it inside `nix develop`.\n');
  process.exit(1);
}
const engineName = process.env.BROWSER ?? 'chromium';
const pkg = await import(entry.startsWith('/') ? pathToFileURL(entry).href : entry);
const engine = pkg[engineName] ?? pkg.default?.[engineName];
if (engine === undefined) throw new Error(`${entry} exposes no ${engineName}`);

const browser = await engine.launch({
  executablePath: process.env.BROWSER_PATH || undefined,
  args: engineName === 'chromium' ? ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=swiftshader'] : [],
});
const ctx = await browser.newContext({ viewport: { width: pose.width, height: pose.height }, deviceScaleFactor: pose.dpr ?? DPR });
const page = await ctx.newPage();
const problems = [];
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
await page.goto(pathToFileURL(path.resolve(root, 'index.html')).href);
// The shop pulls a proof for a first visitor, and a pose that starts clicking while that is
// still happening would photograph the press mid-impression: the plate would be over the
// bed, and the shop would be spent by a sheet the pose did not ask for. So the figure waits
// for the press to stand down, which is the same thing a visitor's eye waits for.
await page.waitForFunction(() => window.handpress !== undefined && !window.handpress.busy());
await page.waitForTimeout(200);

if (pose.chip && pose.account === undefined) {
  // The setting comes from the app's own chip rather than from pasting text in, so the
  // card cannot disagree with what the button does.
  await page.evaluate((label) => {
    [...document.querySelectorAll('#presets button')].find((b) => b.textContent.includes(label)).click();
  }, pose.chip);
  await page.waitForTimeout(150);
}
await page.evaluate((recipe) => {
  window.handpress.set(recipe);
  // The pose is a claim about the whole press, not only about the controls: a picture
  // of a "pale" sheet has to be a sheet printed by balls that were actually short, so
  // the state of the shop is posed with the settings. Set the controls alone and the
  // sheet would print with whatever the balls were carrying when the page opened.
  window.handpress.setShop({ charge: recipe.ink, wet: recipe.damp });
}, pose.recipe);
// Dirt is a state of the iron rather than of any control, and it arrives one sheet at a
// time. A figure could get it by pulling a dozen times, and then it would be a different
// picture on every machine, so the number goes in through the same hook the browser check
// poses it with -- and the pull below is still the first sheet laid on that form.
if (pose.grime !== undefined) {
  await page.evaluate((g) => window.handpress.setShop({ grime: g }), pose.grime);
}
// A made-up sheet is a sequence, not a setting: the copy has to fill it, the chase has
// to be chosen, and both sides have to be pulled before the fold is offered. Every
// step goes in through the same button a visitor presses.
if (pose.copy) {
  // Joined with a blank line, because a run-on of two copies of the same text would set a
  // word that exists in neither the copy nor the language.
  await page.evaluate((n) => {
    const text = document.getElementById('copy').value;
    window.handpress.set({ text: Array.from({ length: n }, () => text).join('\n\n') });
  }, pose.copy);
  await page.waitForTimeout(300);
}
if (pose.makeUp) {
  await page.evaluate((k) => document.querySelector(`#makeUp button[data-makeup="${k}"]`).click(), pose.makeUp);
  await page.waitForTimeout(200);
}
for (let side = 0; side < (pose.formes ?? 1); side++) {
  if (side > 0) {
    await page.click('#nextPage');
    await page.waitForTimeout(250);
  }
  await page.evaluate(() => window.handpress.pull());
  await page.waitForTimeout(700);
}
// One quire done, the arrow goes on to the next: a different chase and the next eight
// folios, on paper that has nothing printed on it yet.
for (let i = 0; i < (pose.step ?? 0); i++) {
  await page.click('#nextPage');
  await page.waitForTimeout(250);
}
for (let side = 0; side < (pose.again ?? 0); side++) {
  if (side > 0) {
    await page.click('#nextPage');
    await page.waitForTimeout(250);
  }
  await page.evaluate(() => window.handpress.pull());
  await page.waitForTimeout(700);
}
// A day, and then its account. The account has to be about a day that happened, so the
// figure pulls somebody else's copy first -- an account of the shop's own proof is not a
// visitor's day -- and only then takes the chip, prints what it wrote, and photographs that.
if (pose.account !== undefined) {
  // Every sheet in this figure is pulled over a dry one, with the app's own drying time
  // between them. Pulling leaves back to back marks the next one across the white -- a
  // fault the grade counts from 2026-12-02 -- and the first attempt at this dodged the
  // wait by thinning the film, which sits within a few points of the send-back line on a
  // dense page and left the ledger reporting set-off. The settle below is the app's number
  // (`DRY_MS`) applied to the whole figure rather than to its last sheet, and it makes the
  // picture independent of the ink: three minutes of waiting buys a claim with no constant
  // in it. The wait goes *before* every pull, including the first, because every pose has
  // already put one sheet down above -- that is the pull that lays ink on the bed.
  for (let i = 0; i < pose.account; i++) {
    if (pose.settle !== undefined) await page.waitForTimeout(pose.settle);
    await page.evaluate(() => window.handpress.pull());
    await page.waitForTimeout(700);
  }
  await page.evaluate((label) => {
    [...document.querySelectorAll('#presets button')].find((b) => b.textContent.includes(label)).click();
  }, pose.chip);
  await page.waitForTimeout(250);
  // The sheet underneath has to be dry, or it gives ink back to the account and the figure
  // is a page of ghost instead of a ledger. The press tells its reader to let a sheet dry,
  // and `src/app.js` times that at `DRY_MS = 45_000`, so the figure waits the app's own
  // number rather than a new one invented here to make the picture clean.
  if (pose.settle !== undefined) await page.waitForTimeout(pose.settle);
  await page.evaluate(() => window.handpress.pull());
  await page.waitForTimeout(700);
  // The caption of this figure says the day was clean, and a caption can launder a defect:
  // an account that reports a fault is a different picture, and the tool should say so
  // rather than write the sentence and let somebody else notice.
  const dayLine = await page.evaluate(() => document.getElementById('dayline').textContent);
  const faults = dayLine.match(/\d+ (short ink|set-off|tinted|foul work|pale)/g) ?? [];
  if (faults.length > 0) {
    throw new Error(`the account figure was asked for a clean day and printed ${faults.join(', ')}: ${dayLine}`);
  }
}
if (pose.flip) {
  await page.click('#flip');
  await page.waitForTimeout(300);
}
if (pose.fold) {
  await page.click('#fold');
  await page.waitForTimeout(300);
}
// The order a printer works in: charge the balls, look at the metal, then lay the paper.
// Two pulls have already spent the ink by this point, so the figure re-charges first --
// and the picture is then the film the *next* sheet would take, which is what the view is.
if (pose.ball) {
  await page.click('#beatInk');
  await page.waitForTimeout(200);
}
if (pose.lift) {
  // The chase is printed sample by sample before it can be coloured, so the shutter waits
  // on the bed's own paint counter rather than on a pause a slow machine would lose.
  const before = await page.evaluate(() => window.handpress.counters.bed);
  await page.click('#lift');
  for (let w = 0; w < 60; w++) {
    await page.waitForTimeout(60);
    if (await page.evaluate(() => window.handpress.counters.bed) > before) break;
  }
}
// Turning into another gathering re-prints that forme from the recipe it was pulled with,
// which is the press's own work and takes longer than a frame: the bed's paint counter is
// the fact to wait for, so the picture is the leaf that was asked for.
const turn = async (n, id) => {
  for (let i = 0; i < n; i++) {
    const before = await page.evaluate(() => window.handpress.counters.bed);
    await page.click(`#${id}`);
    for (let w = 0; w < 50; w++) {
      await page.waitForTimeout(60);
      if (await page.evaluate(() => window.handpress.counters.bed) > before) break;
    }
  }
};
if (pose.turn) await turn(pose.turn, pose.turnTo ?? 'prevPage');
if (pose.solo) {
  // One subject in the frame: the sheet and the line under it. The stick and the ink are
  // the parts you set once and then stop looking at, and neither is what this picture is
  // about.
  await page.evaluate(() => {
    document.querySelector('.stick').style.display = 'none';
    document.querySelector('.ink').style.display = 'none';
    document.querySelector('main').style.gridTemplateColumns = 'minmax(0,1fr)';
    window.dispatchEvent(new Event('resize'));
  });
  await page.waitForTimeout(250);
}
// A day on the rack: each stop sets the press and the shop, then pulls, so the figure's
// cards are prints the app made rather than pictures of grades. The thumbnails are drawn
// across frames after the pull, hence the settle at the end.
if (pose.day !== undefined) {
  for (const stop of pose.day) {
    await page.evaluate((v) => {
      window.handpress.set(v.q);
      window.handpress.setShop(v.s);
    }, stop);
    await page.evaluate(() => window.handpress.pull());
    await page.waitForFunction(() => !window.handpress.busy());
    await page.waitForTimeout(300);
  }
  // Thumbnails are drawn across frames after a pull, so some settle is owed either way. The
  // rack pays a longer one: its sheets hold water for `DRY_MS` each, and shot immediately the
  // whole shelf is wet, which is the one thing the panel is not supposed to say. Wait past
  // `settle` and the rack shows its own clock -- the newest sheet still dark with it, the
  // oldest pale -- and the figure's gradient is the day's order made visible.
  await page.waitForTimeout(pose.settle ?? 2600);
}
if (pose.bare) {
  // The stick is what you set up once and then stop looking at, and its column is the
  // dense small text in the frame: a text area of reflowing type and a galley of the same
  // setting again. Both are mush at card scale and both cost the encoder dearly -- the
  // first card came out at 58 KB against the front page's card budget for exactly that
  // reason. The pull bar goes too: it is an affordance for a hand rather than information
  // about a print, and at card height it landed half out of the frame, which reads as a
  // mistake. What is left is the leaf and the ink -- the part a stranger is being invited
  // to look at.
  await page.evaluate(() => {
    document.querySelector('.stick').style.display = 'none';
    // `visibility`, not `display`: the leaf is sized from the room the column has, and the
    // row that takes the pull also takes the sentence under the bed. Removing it from the
    // flow gave that room to the paper, which ran the caption 151 px below a frame the guard
    // then refused -- and the published card, shot before that layout change, is why nobody
    // noticed until the command was run again. Invisible, still standing there.
    document.querySelector('.actions').style.visibility = 'hidden';
    // The sentence over the shop rows is the one piece of prose in the frame, and it
    // is four lines of grey small text: unreadable at card scale, and the most
    // expensive thing in it. The card went over the front page's card budget the day
    // the rows arrived, which is that sentence's whole contribution.
    document.querySelector('.shopnote').style.display = 'none';
    // The five gauges go with it: `travel 0.13` is five more lines of micro-text whose
    // numbers no reader can take in at card scale, and the encoder is counting them.
    // With both gone the card came in under budget at the same 1162 px on the wall.
    document.querySelector('.gauge').style.display = 'none';
    document.querySelector('main').style.gridTemplateColumns = 'minmax(0,1fr) minmax(0,340px)';
    document.querySelector('.press').style.gridColumn = '1';
    document.querySelector('.ink').style.gridColumn = '2';
    window.dispatchEvent(new Event('resize'));
  });
  await page.waitForTimeout(250);
}
// A figure shows the paper dry. The damp wash is paint over the print, it leaves on the
// press's own clock, and a picture taken a second after the pull both darkens the thing the
// caption is measuring -- "a page of grey that has to be read with an effort" is a claim
// about dry paper -- and puts "the sheet below is wet, about 45 s" into the line several
// captions quote verbatim. The wait is on the fact rather than on a number copied from
// `app.js`: the class going off is what a reader sees end, and the 1.4 s after it is the fade.
// The rack and the two lifted-chase figures are not asked to wait: the bed is not in their
// frames, and a folded leaf shows no wash at all.
if (pose.dry) {
  const windowMs = await page.evaluate(() => window.handpress.dryMs());
  await page.waitForFunction(() => !document.querySelector('.sheetwrap').classList.contains('wet'),
    null, { timeout: windowMs + 30_000 });
  await page.waitForTimeout(1600);
}
await page.waitForTimeout(800);
await page.evaluate(() => window.scrollTo(0, 0));
await page.waitForTimeout(150);

if (pose.plate !== undefined) {
  await page.evaluate((frac) => {
    const ms = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--platen-down')) * frac;
    for (const el of [document.getElementById('platen'), document.getElementById('pladim')]) {
      void el.offsetWidth;
      el.classList.add('down');
      for (const a of el.getAnimations()) { a.pause(); a.currentTime = ms; }
    }
  }, pose.plate);
  await page.waitForTimeout(120);
}
if (pose.ring) {
  // Tap the ring the press drew, which is the gesture the caption invites. Posed by
  // clicking the app's own mark rather than by aiming at a fraction of the leaf: where the
  // fault is worst is the press's answer, and a figure that guessed it would be a figure
  // about wherever somebody guessed. The click is also the only way this tool can reach
  // the stepped glass, because the step belongs to the ring and to nothing else.
  const where = await page.evaluate(() => {
    const ring = document.getElementById('faultMark');
    if (ring.hidden) return null;
    const b = ring.getBoundingClientRect();
    ring.click();
    return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width) };
  });
  if (where === null) throw new Error('the pose asks for the ring, and the sheet has none');
  await page.waitForTimeout(150);
  console.log(`  the ring at ${where.x},${where.y} (${where.w} px), tapped`);
}
if (pose.glass) {
  // A pointer instrument has to be posed with a pointer. Synthetic events rather than
  // `page.mouse`, for the reason given in `tools/browser-check.mjs`: the figure is about
  // what the app does with a pointer, and it has to come out the same on Firefox.
  await page.evaluate(([fx, fy]) => {
    const el = document.getElementById('sheet');
    const b = el.getBoundingClientRect();
    const fire = (type, gx, gy) => el.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', buttons: 1,
      clientX: b.left + b.width * gx, clientY: b.top + b.height * gy,
    }));
    fire('pointerdown', fx - 0.04, fy - 0.02);
    fire('pointermove', fx, fy);
  }, pose.glass);
  await page.waitForTimeout(150);
}

const saidLine = await page.evaluate(() => document.getElementById('bedHint').textContent);
const saidPlate = await page.evaluate(() => document.getElementById('bednote').textContent);
// The stick's note is printed beside the picture because the README quotes it. A caption
// that copies a sentence off a screenshot goes stale the week the copy changes length,
// which is the week the fount changes; this costs one line and makes the caption check.
const saidChase = await page.evaluate(() => document.getElementById('makeUpNote').textContent);
// The words on the paper, for a figure whose subject is a sentence the press wrote.
const saidPaper = pose.account === undefined ? ''
  : await page.evaluate(() => document.getElementById('copy').value.trim());
const out = path.join(root, pose.out);
mkdirSync(path.dirname(out), { recursive: true });
// A frame guard, because a published picture is a claim and nobody re-opens the app to
// check it. The line under the bed is the sentence the README quotes, so a card that
// clips it in half publishes a half-sentence: the leaf grew and did exactly that at
// 750 px, and the tool printed the words while the picture cut them off. Asking whether
// the line the tool just read out is inside the frame costs one evaluate and turns that
// into a failed command.
const straddle = await page.evaluate((h) => {
  const el = document.getElementById('bedHint');
  if (el === null || getComputedStyle(el).display === 'none' || el.textContent.trim() === '') return null;
  return Math.round(el.getBoundingClientRect().bottom - h);
}, pose.height);
if (straddle !== null && straddle > 0) {
  await browser.close();
  throw new Error(`${pose.out}: the line under the bed hangs ${straddle} px below the frame`);
}
// The same question about the second subject a press figure can carry: a band of paper cut
// across the middle of a word at the foot of the frame reads as a mistake rather than as a
// fold. So a figure either holds the proof strip whole or lays it away, and a pose published
// to *show* the strip (`strip: true`, because the README says it does) fails the command
// rather than silently dropping the thing its own caption points at.
const overhang = await page.evaluate((h) => {
  const note = document.getElementById('proofNote');
  if (note === null || getComputedStyle(note).display === 'none') return -1;
  return Math.round(note.getBoundingClientRect().bottom - h);
}, pose.height);
if (overhang > 0 && pose.strip === true) {
  await browser.close();
  throw new Error(`${pose.out}: the proof strip and its note hang ${overhang} px below the frame`);
}
if (overhang > 0) {
  await page.evaluate(() => {
    for (const sel of ['canvas.proof', '.proofnote']) document.querySelector(sel).style.display = 'none';
    window.dispatchEvent(new Event('resize'));
  });
  await page.waitForTimeout(200);
}
// A figure of a panel rather than of the press. The rack lives at the foot of the page, so
// the frame is taken after a scroll -- the window stays the size a visitor's window is, which
// matters because the leaf is sized by it, and shrinking it to the panel's height would
// photograph a different app. The clip is in viewport coordinates, taken after the scroll.
let focusBox = null;
if (pose.focus !== undefined) {
  focusBox = await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    el.scrollIntoView({ block: 'start' });
    const r = el.getBoundingClientRect();
    return {
      x: Math.max(0, r.x - 14), y: Math.max(0, r.y - 14),
      width: Math.min(r.width + 28, window.innerWidth), height: r.height + 28,
    };
  }, pose.focus);
  await page.waitForTimeout(200);
  // The same guard the bed line has, pointed at the thing this figure is made of: a card
  // whose caption is cut in half publishes half a verdict.
  const cut = await page.evaluate((box) => [...document.querySelectorAll('#shelves .card .meta, .legend')]
    .map((el) => Math.round(el.getBoundingClientRect().bottom - (box.y + box.height))).filter((n) => n > 0), focusBox);
  if (cut.length > 0) {
    await browser.close();
    throw new Error(`${pose.out}: ${cut.length} captions hang below the frame, worst by ${Math.max(...cut)} px`);
  }
}
// A caption can launder a defect, so the figure's own claim is checked against the rack:
// the words named here have to be printed on cards inside the frame.
const rackWords = pose.expect === undefined ? null
  : await page.evaluate(() => [...document.querySelectorAll('#shelves .card')].map((c) => ({
      word: c.querySelector('.tag').textContent,
      tone: c.querySelector('.tag').className.slice(4),
      figure: c.querySelector('.no').textContent.replace(/\s+/g, ' ').trim(),
      ringed: c.getAttribute('aria-current') === 'true',
      wet: c.classList.contains('wet'),
    })));
if (rackWords !== null) {
  const missing = pose.expect.filter((w) => !rackWords.some((c) => c.word === w));
  if (missing.length > 0) {
    await browser.close();
    throw new Error(`${pose.out}: the rack holds ${rackWords.join(', ')} -- no card says ${missing.join(' or ')}`);
  }
}
await page.screenshot({ path: out, type: 'jpeg', quality: FIGURE_Q, ...(focusBox === null ? {} : { clip: focusBox }) });
await browser.close();
if (problems.length > 0) throw new Error(`the page did not run clean: ${problems.join(' | ')}`);

console.log(`wrote ${pose.out} ${pose.width}x${pose.height} on ${engineName}: ${saidLine}`);
// Written out in full -- word, tone, figure, whether the card is ringed and whether it still
// holds water -- because this figure's caption is written from the run that made it, and a
// caption copied from the last one quotes numbers that have since moved.
if (rackWords !== null) {
  console.log(`  the rack says: ${rackWords.map((c) => `${c.word}${c.ringed ? ' (ringed)' : ''}`
    + `${c.wet ? ' (wet)' : ''} ${c.figure} [${c.tone}]`).join(' | ')}`);
}
if (pose.glass !== undefined || pose.ring) console.log(`  the plate says: ${saidPlate}`);
if (pose.makeUp !== undefined) console.log(`  the stick says: ${saidChase}`);
if (pose.account !== undefined) console.log(`  the paper says: ${saidPaper}`);

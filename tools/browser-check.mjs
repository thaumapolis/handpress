/*
 * Drive the built page in a real browser and assert what a visitor would notice.
 *
 * The claims on the screen are the test list: that the galley shows a setting and the
 * sheet shows paper until something is pulled; that pulling puts ink on the sheet and
 * says so in a printer's words; that the three numbers in the readout are measured off
 * the print rather than read back off the dials; that the shop spends ink as it prints
 * and says so where you can act on it; that cutting the ink back costs the sheet dearer
 * than a full charge; that turning the sheet over really shows the back;
 * that the copy paginates and the folio follows; and that on a phone none of the loop
 * is more than a flick from the sheet.
 *
 * The ink model itself is tested mechanism-by-mechanism in tests/press.test.mjs. What
 * is measured here is gross on purpose: pixels that changed, a count that grew, a
 * number that agrees with the array it was measured from. Exact colours are the
 * goldens' business, not this file's.
 *
 * UPDATE_GOLDEN=1 records frames instead of comparing them; look at every one before
 * accepting it. BROWSER=firefox|chromium picks the engine, and the engine is named in
 * every failure, because a frame painted by one engine is not a baseline for the other.
 */
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { comparePng, goldenDir, listGoldens, shouldUpdate, writeBaseline } from './golden.mjs';
import { FAULT } from '../src/grade.js';
import { GLASS_DIAMETER } from '../src/glass.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.resolve(root, process.argv[2] ?? '.tmp/shots');
const pagePath = path.resolve(root, process.env.HTML_OUT ?? 'index.html');
const engineName = process.env.BROWSER ?? 'chromium';
mkdirSync(outDir, { recursive: true });

const failures = [];
function check(name, ok, detail = '') {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `  ${detail}` : ''}`);
  if (!ok) failures.push(name);
}

const entry = process.env.PLAYWRIGHT_ENTRY;
const specifier = entry ? (entry.startsWith('/') ? pathToFileURL(entry).href : entry) : 'playwright';
const pkg = await import(specifier);
const engine = pkg[engineName] ?? pkg.default?.[engineName];
if (engine === undefined) throw new Error(`${specifier} exposes no ${engineName}`);
const browser = await engine.launch({
  executablePath: process.env.BROWSER_PATH || undefined,
  args: engineName === 'chromium' ? ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=swiftshader'] : [],
});

const VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 800, goldens: ['firstlook', 'printed', 'foul', 'copy', 'glass', 'forme', 'plate'], spread: true },
  /*
   * The narrow desktop, which neither end of this list could see.

   * A 1024 x 768 window is wide enough to match the desktop's column rules and too narrow
   * to afford them: the two side panels kept 340 + 318 px and the press took the remainder,
   * 259 px -- less paper than a 390 px phone is handed -- with nothing between the pager's
   * arrows at all. It keeps one baseline, the frame a visitor arrives to, because what
   * changed here is the layout rather than the ink.
   */
  { name: 'narrow-desktop', width: 1024, height: 768, goldens: ['firstlook', 'copy'], spread: true },
  { name: 'phone-portrait', width: 390, height: 844, isMobile: true, goldens: ['firstlook', 'printed', 'foul', 'copy', 'glass', 'forme', 'plate'], spread: false },
  { name: 'phone-landscape', width: 844, height: 390, isMobile: true, goldens: ['firstlook'], spread: false },
];

/**
 * The states a baseline records.
 *
 * Each is the exact recipe the sliders take, so a golden can be re-made from the
 * numbers in this file and nothing else. `pull` says whether the frame is an
 * impression or only the bed waiting for one, and `after` -- the last thing before the
 * shutter, because a pointer has to be put down *over* the sheet it is reading -- is for
 * the states that only exist while a pointer is held there.
 */
const STATES = {
  firstlook: { pull: false },
  /*
   * The glass standing on the printed sheet. Every other frame shows the leaf from far
   * enough off for a hairline to have no pixel of its own, so this is the one frame that
   * can see the lens itself -- its rim, its shadow on the paper, and the samples at one
   * screen pixel to a print sample. The rim has been invisible once (a canvas paints its
   * bitmap over its own inset shadow, `src/page.html`), and a state nobody frames is a
   * state nobody notices breaking.
   */
  glass: {
    pull: true,
    recipe: { ink: 0.55, pressure: 0.5, damp: 0.35 },
    after: async (page) => {
      const box = await page.locator('canvas.sheet').boundingBox();
      // Two moves, because the glass comes up on a sweep and not on an arrival: a single
      // warp there would test a code path no reader takes.
      await page.mouse.move(box.x + box.width * 0.46, box.y + box.height * 0.32);
      await page.mouse.move(box.x + box.width * 0.52, box.y + box.height * 0.36, { steps: 6 });
      await page.waitForTimeout(400);
    },
  },
  /*
   * The plate, caught coming down.
   *
   * Nothing in the run looked between the plate's phases until 2026-12-05, and what the
   * first look found was a grey sphere resting on a board where iron should bear on paper:
   * a specular blob, a body darkening away from it, and a drop shadow outside the circle --
   * the three things that make a ball, and none of them the shape. Every baseline in this
   * directory shows the press at rest, so a material that only ever appears for 340 ms was
   * the one material nobody reviewed. This frame is the review.
   *
   * The animation is paused rather than timed, so the frame is the same picture every run:
   * both phases are frozen at the same fraction of their own duration, whatever that
   * duration is set to.
   */
  plate: {
    pull: false,
    after: async (page) => {
      await page.evaluate(() => {
        for (const el of [document.getElementById('platen'), document.getElementById('pladim')]) {
          el.classList.remove('down', 'up');
          void el.offsetWidth;
          el.classList.add('down');
        }
        for (const a of document.getAnimations()) {
          if (a.animationName !== 'platen-down' && a.animationName !== 'dim-down') continue;
          a.pause();
          a.currentTime = a.effect.getTiming().duration * 0.55;
        }
      });
    },
  },
  /*
   * The chase with the paper lifted off it -- the only frame of the plate this file owns.
   *
   * It exists because of what shipped the day before it was written: the forme's palette
   * changed hue and all sixteen baselines stayed green at zero tolerance, because not one
   * of them had the plate in the picture. The mirror image of a golden that matches
   * without pinning the change is a golden that was never asked. This frame is the one the
   * line under the bed makes a promise about -- iron between the letters, dirtier than the
   * faces -- and the palette is exactly the thing that can move without any other frame
   * noticing, because the plate is drawn by its own cells.
   *
   * The wait is on the bed's own paint counter, as in `checkForme`, because the chase is
   * printed sample by sample before it can be coloured and a fixed pause is a baseline
   * that records half a plate on a slow machine.
   */
  forme: {
    pull: true,
    recipe: { ink: 0.55, pressure: 0.5, damp: 0.35 },
    after: async (page) => {
      const bed = () => page.evaluate(() => window.handpress.counters.bed);
      const before = await bed();
      await page.click('#lift');
      for (let w = 0; w < 60 && (await bed()) === before; w++) await page.waitForTimeout(60);
    },
  },
  printed: { pull: true, recipe: { ink: 0.55, pressure: 0.5, damp: 0.35 } },
  foul: { pull: true, recipe: { ink: 0.95, pressure: 0.9, damp: 0.9 } },
  // A leaf of the copy, read in the second gathering of a two-sheet work. The other
  // frames are a shop; this one is the thing the shop is for, and it is the only frame
  // where the spine shadow and the fore-edge of a gathered copy are on the screen at all.
  // It is also the frame that only exists if a forme can be re-printed from a recipe:
  // page 9 is four folios into a sheet the press stopped printing three pulls ago.
  copy: {
    pull: false,
    build: async (page) => {
      await page.evaluate(() => {
        [...document.querySelectorAll('#presets button')].find((b) => b.textContent.includes('A printer')).click();
      });
      await page.waitForTimeout(200);
      const notes = await page.evaluate(() => document.getElementById('copy').value);
      await page.evaluate((text) => window.handpress.set({ text: `${text}

${text}` }), notes);
      await page.waitForTimeout(300);
      await page.evaluate(() => document.querySelector('#makeUp button[data-makeup=\"quarto\"]').click());
      await page.waitForTimeout(200);
      // Four pulls, and the arrows only between them: stepping past the last forme of a
      // sheet starts the next one and wipes the bed, which would leave nothing to fold.
      for (let i = 0; i < 4; i++) {
        await page.evaluate(() => window.handpress.pull());
        await page.waitForTimeout(650);
        if (i < 3) {
          await page.click('#nextPage');
          await page.waitForTimeout(150);
        }
      }
      await page.click('#fold');
      await page.waitForTimeout(300);
      // Back to the first folio of the work, which the press did not print last: the bed
      // is on the second sheet, so reading page one has to print that forme again from the
      // recipe of the pull that made it. The frame is the book's first leaf, and the state
      // behind it is the claim.
      const painted = () => page.evaluate(() => window.handpress.counters.bed);
      for (let i = 0; i < 8; i++) {
        if (await page.evaluate(() => document.getElementById('prevPage').disabled)) break;
        const before = await painted();
        await page.click('#prevPage');
        for (let w = 0; w < 50; w++) {
          await page.waitForTimeout(60);
          if (await painted() > before) break;
        }
      }
    },
  },
};

/**
 * Ask for a recipe, and put the shop in the state that asking for it implies.
 *
 * `set` alone moves the controls and nothing else: a sheet still prints with the ink on
 * the balls, which is the whole mechanic, and it is also exactly what a test would get
 * silently wrong by setting the ink and expecting the ink. Every scenario that means
 * "print at this ink" comes through here instead. The clicks that carry ink from the
 * slate to the balls -- the way a visitor does it -- are checked in their own right by
 * checkShop, so nothing here stands in for a control that is not tested.
 */
async function rig(page, recipe) {
  await page.evaluate((r) => {
    window.handpress.set(r);
    window.handpress.setShop({ charge: r.ink, wet: r.damp });
  }, recipe);
}

/**
 * Throw one sheet nobody is measuring, so the sheet a check *is* measuring comes out clean.
 *
 * Set-off is a fault rather than a fact since 2026-12-02 (`grade.js` `isSetOff`): a leaf
 * laid on the one below it inside the drying time takes 0.157 of black onto its open paper
 * at the shop's own 0.55, against a send-back line of 0.10 (measured in the page, not the
 * model -- `handpress.run()[0].ghostPaper`). Checks about anything else therefore need a
 * bed that is not wet, and there are two ways to get one: forty-five seconds, or a thin
 * predecessor. `tools/sweep-setoff.mjs` measures the ghost off a 0.35 sheet at 0.084 --
 * under the line, and still over SEEABLE, so there is something to see -- and a sheet
 * pulled at 0.35 is clean on the other three counts. So the check pays one extra pull
 * rather than three quarters of a minute, and says out loud which claim it is protecting.
 */
const THIN = 0.35;
async function thinAhead(page) {
  await page.evaluate((ink) => {
    window.handpress.set({ ink });
    window.handpress.setShop({ charge: ink });
  }, THIN);
  await page.evaluate(() => window.handpress.pull());
  await page.waitForFunction(() => !window.handpress.busy());
  await page.waitForTimeout(60);
}

async function openPage(browser, viewport, watchArrival = false) {
  const ctx = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    hasTouch: !!viewport.isMobile,
    // One is the honest default and what every baseline here is painted at; a check
    // that wants to know what a phone does with the picture asks for its own.
    deviceScaleFactor: viewport.dsf ?? 1,
    // `isMobile` is left alone deliberately. It is honoured by Chromium and WebKit
    // and ignored by Firefox -- except that a Firefox context created with it never
    // answers setViewportSize again, which is a rotation, which is the third shape a
    // phone visitor really has (measured on playwright-core 1.64.1: a context without
    // it resizes in 180-600 ms, a context with it hangs). The layout being checked
    // depends on the viewport width, not on the emulation flag.
  });
  const page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') problems.push(`console: ${msg.text()}`);
  });
  // The shop remembers the last session, which is a kindness to a visitor and a
  // disaster for a baseline: the rack count and the copy would depend on whatever a
  // previous check left behind.
  await page.addInitScript(() => {
    try { localStorage.clear(); } catch { /* no storage: nothing to clear */ }
  });
  if (watchArrival) await page.addInitScript(ARRIVAL_WITNESS);
  await page.goto(pathToFileURL(pagePath).href);
  // A first visit is not settled when the load event fires. The shop pulls a proof, which
  // is the slowest thing on the page and the one that decides what the first look shows,
  // and it starts when the fonts are ready rather than when the HTML is. Waiting for the
  // press to stand down is also the only way to keep a baseline out of the plate's travel:
  // a fixed pause would be too long on a laptop and a race on a runner.
  await page.waitForFunction(() => window.handpress !== undefined && !window.handpress.busy());
  await awaitSheen(page);
  await page.waitForTimeout(200);
  return { ctx, page, problems };
}

/**
 * A witness for the shop's own first sheet, installed before the page has any scripts.
 *
 * The arrival proof is pulled during load, so every check that opens a page and then looks
 * finds it finished: the ordering of that pull was unobservable here until 2026-12-05, and
 * it was wrong (see `seenFrame` in src/app.js -- the print went on the leaf after the plate
 * had stood down, because the press's arithmetic blocked the thread that paints the plate
 * and expired every wall-clock gate). Nothing that runs after `goto` can catch it, and a
 * screenshot mid-animation cannot either: the states involved last one frame each.
 *
 * So the witness patches the two canvas calls that can put a print on the bed and stamps
 * each one with where the plate is *at presentation* -- read in the frame callback that
 * paints it, which is where the plate's own transform is current. Reading pixels on every
 * frame was tried first and cost so much that the frame rate it reported was its own.
 */
const ARRIVAL_WITNESS = () => {
  const rec = { paints: [], maxCover: 0, restingFrames: 0 };
  window.__arrival = rec;
  const els = () => [document.getElementById('platen'), document.getElementById('sheet')];
  const over = () => {
    const [pl, sh] = els();
    if (!pl || !sh) return 0;
    const p = pl.getBoundingClientRect(), s = sh.getBoundingClientRect();
    if (s.width <= 0 || s.height <= 0) return 0;
    const across = Math.max(0, Math.min(p.right, s.right) - Math.max(p.left, s.left));
    const depth = Math.max(0, Math.min(p.bottom, s.bottom) - Math.max(p.top, s.top));
    return (across * depth) / (s.width * s.height);
  };
  // Ink, on the house line (luma under 160), over every fourth pixel of the leaf. The leaf
  // starts as bare paper, so any ink here at all is the print arriving.
  const ink = () => {
    const [, sh] = els();
    if (!sh || sh.width < 8) return 0;
    const d = sh.getContext('2d').getImageData(0, 0, sh.width, sh.height).data;
    let deep = 0, n = 0;
    for (let i = 0; i < d.length; i += 16) {
      n++;
      if ((d[i] * 3 + d[i + 1] * 4 + d[i + 2]) / 7 < 160) deep++;
    }
    return n === 0 ? 0 : deep / n;
  };
  for (const name of ['putImageData', 'drawImage']) {
    const original = CanvasRenderingContext2D.prototype[name];
    CanvasRenderingContext2D.prototype[name] = function (...args) {
      if (this.canvas.id === 'sheet') rec.paints.push({ cover: over(), pending: true });
      return original.apply(this, args);
    };
  }
  const tick = () => {
    const cover = over();
    rec.maxCover = Math.max(rec.maxCover, cover);
    if (cover >= 0.98) rec.restingFrames++;
    for (const paint of rec.paints) {
      if (!paint.pending) continue;
      paint.pending = false;
      paint.presentedCover = cover;
      const [pl] = els();
      paint.opacity = pl === null ? 0 : Number(getComputedStyle(pl).opacity);
      paint.ink = ink();
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};

/**
 * The first sheet a visitor ever sees, and whether the plate was over the paper for it.
 *
 * Three claims, in the order a visitor would notice them broken: the plate is seen to
 * travel, it is seen to rest on the bed rather than pass through, and the ink arrives under
 * it. The first two were true of the broken ordering as well, which is the point: the
 * defect was one frame long and it hid from every still.
 */
async function checkArrival(browser, viewport) {
  const { ctx, page, problems } = await openPage(browser, viewport, true);
  const rec = await page.evaluate(() => window.__arrival);
  // Any ink at all: the leaf the page opens with is bare paper, so the first witnessed
  // paint that carries ink is the print, whoever painted it.
  const risen = rec.paints.filter((paint) => paint.ink > 0.002);
  const tag = viewport.name;
  check(`${tag}: the arrival is witnessed, not assumed`,
    rec.paints.length > 0 && risen.length > 0,
    `${rec.paints.length} sheet paints witnessed, ${risen.length} of them carrying ink`);
  check(`${tag}: the plate is seen over the paper on arrival`,
    rec.maxCover >= 0.98, `plate covered ${Math.round(rec.maxCover * 100)}% of the leaf at best`);
  check(`${tag}: and it rests there rather than flicking past`,
    rec.restingFrames >= 2, `${rec.restingFrames} frames with the plate over the paper`);
  if (risen.length > 0) {
    const first = risen[0];
    check(`${tag}: the print arrives under the plate, not after it`,
      first.presentedCover >= 0.98 && first.opacity > 0.9,
      `ink reached the screen with the plate over ${Math.round(first.presentedCover * 100)}%`
        + ` of the paper at opacity ${first.opacity}`);
  }
  check(`${tag}: the arrival left its page able to draw`, problems.length === 0, problems.join(' | '));
  await ctx.close();
}

/**
 * The sheet at the resolution a phone actually has.
 *
 * Every other viewport here is painted at devicePixelRatio 1, because a baseline drawn
 * at three scales is three baselines to keep. But a cap on the canvas scale only ever
 * bites on a device with more pixels than that, so the viewport checked at three times
 * is the whole point of the check: the canvas has to hold the screen's own pixels, or
 * the browser enlarges the sheet and the printing -- the subject of this page -- goes
 * soft before anybody can judge it. Measured in Chromium 153 at 412x915 and
 * devicePixelRatio 3, while the cap was still there: 682 backing pixels for 1023 of
 * screen, which is the browser magnifying every stroke by 1.5x.
 */
async function checkSharpness(browser) {
  const { ctx, page, problems } = await openPage(browser, { width: 412, height: 915, isMobile: true, dsf: 3 });
  const m = await page.evaluate(() => {
    const cv = document.getElementById('sheet');
    return { backing: cv.width, device: cv.getBoundingClientRect().width * window.devicePixelRatio, dpr: window.devicePixelRatio };
  });
  check(`phone-3x: the sheet is drawn at the phone's own resolution`,
    m.backing >= m.device * 0.9,
    `${m.backing} backing px for ${Math.round(m.device)} of screen at devicePixelRatio ${m.dpr}`);
  // The proof strip is the other canvas that prints, and unlike the bed it prints a number
  // that claims a magnification. At ratios two and three it drew half the picture it
  // advertised and left the rest of the strip blank, which no viewport painted at ratio 1
  // can see -- so the claim is made here, at the resolution that breaks it.
  const strip = await page.evaluate(proofStrip);
  const stripInk = await page.evaluate(canvasStats, 'proof');
  check('phone-3x: the proof strip draws the magnification it prints',
    stripInk.box !== null
      && stripInk.box.x1 - stripInk.box.x0 + 1 >= 0.8 * strip.advance * strip.mag * stripInk.w / strip.avail
      && stripInk.box.x1 <= stripInk.w - 2 && stripInk.box.y1 <= stripInk.h - 2,
    `ink spans ${stripInk.box === null ? '-' : stripInk.box.x1 - stripInk.box.x0 + 1} of`
      + ` ${stripInk.w} backing px, claiming \u00d7${strip.mag} for ${strip.advance.toFixed(0)} px of type`);
  check('phone-3x: the page runs clean at three times', problems.length === 0, problems.join(' | '));
  await ctx.close();
}

/**
 * What a tall desktop window spends on paper, and the resolution it may spend it at.
 *
 * Two ceilings meet on the sheet and either one can be the binding one by accident, so
 * both ends are asserted in the window where they are loosest -- and neither is visible
 * from the three viewports that carry a baseline, which are all bound by width.
 *
 * The lower end is the paper's share of the bench. A tall window has wood beside the
 * sheet, which the lever stands in; the leaf used to stop at its own print unit anyway,
 * and at 1920 x 1080 that left 491 px of paper between 195 px of bare board while the pull
 * ran 760 px wide underneath. The upper end is why there was a ceiling at all: the sheet is
 * a blit of the press's raster, and past the print's own samples the bed would be showing
 * pixels it interpolated and calling them a print.
 */
async function checkPaperRoom(browser) {
  const { ctx, page, problems } = await openPage(browser, { width: 1920, height: 1080 });
  const room = await page.evaluate(() => {
    const r2 = (sel) => document.querySelector(sel).getBoundingClientRect();
    const box = (sel) => {
      const r = r2(sel);
      return { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom, w: r.width, h: r.height };
    };
    return {
      leaf: box('.sheetwrap'), lever: box('.pull'),
      board: document.querySelector('.bed').clientWidth,
      // The two rooms the app prices the sheet against, measured the way it measures them:
      // between edges, so a stylesheet change moves the test along with the layout.
      paperTop: r2('.sheetwrap').top + scrollY,
      belowPaper: r2('.actions').bottom - r2('.sheetwrap').bottom,
      // The samples the blit actually read for this sheet, off the glass's own numbers.
      srcW: window.handpress.glass().source?.w ?? 0,
      dpr: window.devicePixelRatio,
      aside: document.querySelector('.press').classList.contains('barmost'),
      innerH: innerHeight,
    };
  });
  // The paper has two rooms -- the board beside it and the window under it -- and it is
  // sized by whichever is dearer. Either way it should be up against that room. A sheet
  // that fills neither is capped by a third ceiling nobody priced, which is what this
  // window did: 491 px of paper between 195 px of bare board, 698 tall of a 734 ceiling.
  const roomW = room.board - 20, roomH = room.innerH - room.paperTop - room.belowPaper - 8;
  check('desktop-wide: the paper is up against its room, in width or in height',
    room.leaf.w >= roomW - 2 || room.leaf.h >= roomH - 2,
    `leaf ${Math.round(room.leaf.w)} x ${Math.round(room.leaf.h)} of ${roomW} px board`
      + ` and ${Math.round(roomH)} px of height`);
  // And never past the print's own samples, which is the reason a ceiling was written: the
  // bed is a blit of the press's raster, and above this the page would show pixels it
  // interpolated and call them a print.
  check('desktop-wide: and never past the print\'s own samples',
    room.srcW >= room.leaf.w * room.dpr - 1,
    `${room.srcW} print samples for ${Math.round(room.leaf.w * room.dpr)} screen px`);
  check('desktop-wide: the lever stands in the wood beside the sheet', room.aside,
    `beside=${room.aside}, pull ${Math.round(room.lever.y0)}-${Math.round(room.lever.y1)} of ${room.innerH}`);
  // The paper's share of a tall window is unlimited only because the lever moved out of
  // the way; these two are what that trade has to keep paying for.
  check('desktop-wide: the whole sheet and the pull are on the first screen',
    room.leaf.y0 >= 0 && room.leaf.y1 <= room.innerH && room.lever.y0 >= 0 && room.lever.y1 <= room.innerH,
    `paper ${Math.round(room.leaf.y0)}-${Math.round(room.leaf.y1)}, pull to`
      + ` ${Math.round(room.lever.y1)} of ${room.innerH} px`);
  check('desktop-wide: the lever does not lie across the sheet', !overlaps(room.lever, room.leaf),
    `pull ${Math.round(room.lever.x0)}-${Math.round(room.lever.x1)} x`
      + ` ${Math.round(room.lever.y0)}-${Math.round(room.lever.y1)}, paper to`
      + ` ${Math.round(room.leaf.x1)} x ${Math.round(room.leaf.y1)}`);
  check('desktop-wide: the page runs clean at 1920', problems.length === 0, problems.join(' | '));
  await ctx.close();
}

/**
 * The lifted forme's own contrast, read inside the chase.
 *
 * "Metal, not paper" is a range, and a range cannot see a swap. The surface blend that
 * painted the packing's tan round every letter and the shoulder's grey out in the margins
 * left the plate's mean inside its band the whole time it was wrong, and the reversal was
 * unreadable for weeks. What a printer looks for when the paper comes off is the type
 * standing out of the metal it stands in, so this measures the plate within the bevel and
 * asks how far the dark of the type sits below the field around it -- an ordering, which a
 * swap cannot survive. Measured on the shipped plate in Chromium at 1280 x 800: 38 of 255
 * with the surfaces the way they are named, 16 with the blend reversed; the bound sits
 * between the two, nearer the failure so the margin is on the side that has to hold.
 */
const plateContrast = (page) => page.evaluate(() => {
  const cv = document.getElementById('sheet');
  const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
  const inset = Math.max(2, Math.round(0.03 * Math.min(cv.width, cv.height)));
  const lum = [];
  for (let y = inset; y < cv.height - inset; y += 2) {
    for (let x = inset; x < cv.width - inset; x += 2) {
      const o = (y * cv.width + x) * 4;
      lum.push(0.2126 * d[o] + 0.7152 * d[o + 1] + 0.0722 * d[o + 2]);
    }
  }
  lum.sort((a, b) => a - b);
  const q = (share) => Math.round(lum[Math.floor(share * (lum.length - 1))]);
  return { dark: q(0.1), median: q(0.5) };
});

/** Read one canvas back as ink statistics, the way a visitor reads it: dark or not. */
/**
 * The row above the bed, measured two ways, because one of the two is not enough.
 *
 * Its height says whether it has taken a second line off the paper. Its `spill` says whether
 * everything on it is still inside it: a row that is forbidden to wrap will instead push its
 * last button past the edge of the panel, and a 40 px row that has lost `lift the sheet`
 * outside the frame passes a height test and shows the user a page with a missing verb.
 */
const barRow = (page) => page.evaluate(() => {
  const el = document.querySelector('.pressbar');
  return { h: Math.round(el.getBoundingClientRect().height), spill: el.scrollWidth - el.clientWidth };
});

/**
 * A pointer gesture across the bed, in fractions of it.
 *
 * Synthetic events rather than `page.mouse`, for the reason given wherever it is used: the
 * claim is about what the app does with a pointer, and it has to come out the same on
 * Firefox, where a real mouse is a different instrument from a finger.
 */
const gesture = (page, steps) => page.evaluate((moves) => {
  const el = document.getElementById('sheet');
  const b = el.getBoundingClientRect();
  const fire = (type, fx, fy) => el.dispatchEvent(new PointerEvent(type, {
    bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', buttons: 1,
    clientX: b.left + b.width * fx, clientY: b.top + b.height * fy,
  }));
  for (const [type, fx, fy] of moves) fire(type, fx, fy);
  return true;
}, steps);

function canvasStats(arg) {
  // Either a canvas id, or {id, from, to} to take a slice of its width. An opening is two
  // pages of which one may be blank paper, and a statistic over both says nothing about
  // either.
  const opts = typeof arg === 'string' ? { id: arg } : arg;
  const el = document.getElementById(opts.id);
  const g = el.getContext('2d', { willReadFrequently: true });
  const x0 = Math.round(el.width * (opts.from ?? 0));
  const img = g.getImageData(x0, 0, Math.round(el.width * (opts.to ?? 1)) - x0, el.height).data;
  const luma = [];
  let dark = 0, mid = 0, deep = 0, sum = 0;
  // Where the dark samples are, in canvas pixels. A mean cannot tell you that a word has
  // run off the edge of a canvas; a bounding box can.
  const sliceW = Math.round(el.width * (opts.to ?? 1)) - x0;
  let box = null;
  for (let i = 0, px = 0; i < img.length; i += 4, px++) {
    const l = (img[i] * 3 + img[i + 1] * 4 + img[i + 2]) / 7;
    sum += l;
    luma.push(l);
    // Ink, rather than either of the two things that are not ink: bare paper, and the
    // ground a fouled form lays on it. That ground is capped at `SOIL.MAX` of the ink's
    // own blackness: three parts of the ink to seven of the paper at the very worst pixel
    // a bare patch of it can print, or about 190 of this scale. A stroke half covered with
    // ink sits near 145. So 160 is the line between the two that survives both a day's
    // dirt on the iron and a leaf shrunk to phone width, where a stroke is thinner than a
    // pixel and the 110 below finds almost nothing. It is not untouched by the wash -- a
    // fouled form moves this count by about two points on a page of type, because the film
    // lies over the shoulders of the strokes as well and drags their anti-aliasing under
    // the line -- but it can only ever move it *up*, which is the safe direction for every
    // claim made with it here: that one page carries less ink than another.
    if (l < 160) deep += 1;
    if (l < 110) {
      dark += 1;
      const x = px % sliceW + x0, y = Math.floor(px / sliceW);
      box = box === null ? { x0: x, y0: y, x1: x, y1: y }
        : { x0: Math.min(box.x0, x), y0: Math.min(box.y0, y), x1: Math.max(box.x1, x), y1: Math.max(box.y1, y) };
    } else if (l < 215) mid += 1;
  }
  const n = img.length / 4;
  // The quarter-dark point, because a wash over the whole sheet -- a ghost of the sheet
  // that lay on this one -- barely moves a mean, and a mean is what would otherwise have
  // to carry the claim.
  luma.sort((a, b) => a - b);
  return { w: el.width, h: el.height, dark: dark / n, mid: mid / n, deep: deep / n,
    mean: sum / n, p25: luma[Math.floor(n * 0.25)], box };
}

/**
 * What the proof strip says about itself, and the words it says it printed.
 *
 * Read in one go so the note, the setting behind it and the pixels under it cannot come
 * from three different repaints. `lineW` carries the shoulder of metal either side of the
 * words, which is the same 0.3 of a body that `paintProof` sets the type in from the edge of
 * its field: the shoulder is metal too, and it has to fit.
 */
function proofStrip() {
  const el = document.getElementById('proof');
  const g = window.handpress.geom();
  const line = g.pages[0].find((l) => l.words.length > 0);
  const words = line ? line.words : [];
  const note = document.getElementById('proofNote').textContent;
  const cut = note.match(/your first (\d+) words/);
  const kept = cut === null ? words.length : Number(cut[1]);
  // The run is the words plus the metal between them -- `compose.js` calls the mat a
  // quarter of the body -- read off the geometry rather than assumed, so that a change to
  // the space model moves this measurement with the page instead of against it.
  const run = (ws) => ws.reduce((w, word, i) => w + g.widthOf(word) + (i < ws.length - 1 ? g.spacePx : 0), 0);
  const lineW = (ws) => run(ws) + g.sizePx * 0.6;
  return {
    note, kept, mag: Number((note.match(/\u00d7([\d.]+)/) ?? [])[1]),
    avail: parseFloat(el.style.width),
    advance: kept === 0 ? 0 : run(words.slice(0, kept)),
    keptW: kept === 0 ? 0 : lineW(words.slice(0, kept)),
    nextW: kept >= words.length ? null : lineW(words.slice(0, kept + 1)),
  };
}

/** A cheap fingerprint of one canvas, for "did this picture change at all". */
function inkHash(el) {
  const d = el.getContext('2d', { willReadFrequently: true })
    .getImageData(0, 0, el.width, el.height).data;
  let h = 2166136261;
  for (let i = 0; i < d.length; i += 4) h = Math.imul(h ^ d[i + 1], 16777619);
  return h;
}

/** A cheap fingerprint of the proof strip, for "did this picture change at all". */
function proofHash() {
  const el = document.getElementById('proof');
  const d = el.getContext('2d', { willReadFrequently: true })
    .getImageData(0, 0, el.width, el.height).data;
  let h = 2166136261;
  for (let i = 0; i < d.length; i += 4) h = Math.imul(h ^ d[i + 1], 16777619);
  return { hash: h };
}

function layout() {
  const boxOf = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    // `key` is the question that was asked; `id` is what the element happens to be
    // called. They used to be the same field, and they are not: giving the three panels
    // an id -- so the lede could link to them -- silently re-addressed every lookup that
    // matched on `.stick`, and the phone checks died on an undefined panel. Measure by
    // the selector, and an element can be renamed without moving a check.
    return { key: sel, id: el.id || sel, x0: r.left, y0: r.top + scrollY, x1: r.right, y1: r.bottom + scrollY, w: r.width, h: r.height };
  };
  return {
    panels: ['.press', '.stick', '.ink'].map(boxOf),
    // The three links in the sentence above the bench are controls by any test that
    // matters -- they are the only route from the top of a phone to two of the three
    // stations, `#station-stick` being 777 px down an 844-tall window -- so they are
    // measured beside the buttons rather than exempted for being prose.
    targets: ['#pull', '#keep', '#flip', '#lift', '#prevPage', '#nextPage', '#presets button',
      '#beatInk', '#wetPile', '#wipeForm', '#recast', '#voice'].map((s) => {
      const el = document.querySelector(s);
      const r = el.getBoundingClientRect();
      return { s, w: Math.round(r.width), h: Math.round(r.height) };
    }).concat([...document.querySelectorAll('.lede a')].map((el) => {
      const r = el.getBoundingClientRect();
      return { s: `lede "${el.textContent}"`, w: Math.round(r.width), h: Math.round(r.height) };
    })),
    sheet: boxOf('#sheet'),
    pull: boxOf('#pull'), keep: boxOf('#keep'), proof: boxOf('#proof'), shopRow: boxOf('#rowBalls'),
    damp: boxOf('#damp'), beatInk: boxOf('#beatInk'), wetPile: boxOf('#wetPile'),
    gauge: boxOf('#gauge'),
    // Every section in the document, in the order a reader meets them. `main > section` is
    // only the three stations -- the rack and the essay sit outside `main`, which is why the
    // first version of this claim failed with a list of three.
    order: [...document.querySelectorAll('section')].map((el) => el.className.replace(/\bpanel\b/, '').trim()),
    scrollY,
    overflow: {
      x: document.documentElement.scrollWidth - window.innerWidth,
      y: document.documentElement.scrollHeight - window.innerHeight,
    },
    label: document.getElementById('pageLabel').textContent,
    // The pager shows the longest of several complete thoughts that the row has room for,
    // so the sentence the press was asked to say and the words on the paper differ on
    // purpose. `pager` is the sentence; `labelRoom` is how the words are checked.
    pager: window.handpress.pager(),
    labelRoom: (() => {
      const el = document.getElementById('pageLabel');
      return { box: el.clientWidth, want: el.scrollWidth };
    })(),
    verdict: document.getElementById('verdict').textContent,
    hint: document.getElementById('bedHint').textContent,
    cards: document.querySelectorAll('.card').length,
    day: document.getElementById('dayline').textContent,
    shop: {
      charge: window.handpress.shop().charge, wet: window.handpress.shop().wet,
      aim: window.handpress.state.ink, dressed: window.handpress.state.damp,
      ballsWant: document.getElementById('rowBalls').classList.contains('want'),
      pileWant: document.getElementById('rowPile').classList.contains('want'),
      beatable: !document.getElementById('beatInk').disabled,
      said: document.getElementById('ballsN').textContent.trim(),
      pileSaid: document.getElementById('pileN').textContent.trim(),
      grime: window.handpress.shop().grime, wear: window.handpress.shop().wear,
      // The step each row carries from the last sheet, as the browser has it: whether the
      // mark is up at all, how wide it is in screen pixels, and how wide the track is.
      steps: ['charge', 'wet', 'grime', 'wear'].map((k) => {
        const was = document.querySelector(`.row[data-state=${JSON.stringify(k)}] .was`);
        return { k, shown: !was.hidden, px: was.hidden ? 0 : was.getBoundingClientRect().width,
                 track: was.parentElement.getBoundingClientRect().width };
      }),
      formWant: document.getElementById('rowForm').classList.contains('want'),
      wipeReady: !document.getElementById('wipeForm').disabled,
      formSaid: document.getElementById('formN').textContent.trim(),
    },
    readout: {
      landed: document.getElementById('rLanded').textContent,
      density: document.getElementById('rDensity').textContent,
      silt: document.getElementById('rSilt').textContent,
      soil: document.getElementById('rSoil').textContent,
      bite: document.getElementById('rBite').textContent,
    },
  };
}

const percent = (text) => Number((text.match(/(\d+)%/) ?? [0, -1])[1]);
/**
 * The part of a canvas that is no longer paper.
 *
 * "Inked" is dark or middling rather than dark alone. How dark a printed line gets on
 * screen depends on how many samples the window gives it: a full page shown 320 px wide
 * has 4.7% of its pixels below 110 luma, the same page shown 155 px wide has 0.1%,
 * because the lines are anti-aliased into grey before they are ever black. The mean and
 * this fraction are claims about the print at any scale; a fixed blackness threshold is a
 * claim about the rasteriser.
 */
const inkedOf = (s) => s.dark + s.mid;
/** The counts in the day's account: everything after the dash, added up. */
const tallied = (text) => [...text.split('\u2014').slice(1).join('').matchAll(/\d+/g)]
  .reduce((n, m) => n + Number(m[0]), 0);
const overlaps = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/*
 * What the rack prints, newest first, with the two facts about its shape a visitor notices
 * before any of the words: whether a caption wrapped, and whether it ran off the mount it is
 * printed on. The tone is matched by colour against the key under the rack rather than by
 * class name, because the claim worth pinning is that a card and the key are the same colour.
 */
function rackCards() {
  const key = {};
  for (const cls of ['good', 'bad', 'warn']) {
    const el = document.querySelector(`.legend i.${cls}`);
    key[cls] = el === null ? null : getComputedStyle(el).color;
  }
  return [...document.querySelectorAll('#shelves .card')].map((c) => {
    const tag = c.querySelector('.tag');
    const colour = getComputedStyle(tag).color;
    return {
      word: tag.textContent,
      tone: Object.keys(key).find((cls) => key[cls] === colour) ?? 'unknown',
      figure: c.querySelector('.no').textContent,
      lines: c.querySelector('.meta').getClientRects().length,
      escapes: Math.round(c.querySelector('.meta').getBoundingClientRect().right - c.getBoundingClientRect().right),
    };
  });
}

async function checkFrame(page, viewport) {
  const l = await page.evaluate(layout);
  const g = await page.evaluate(canvasStats, 'galley');
  const s = await page.evaluate(canvasStats, 'sheet');
  const tag = viewport.name;

  check(`${tag}: the galley shows a setting, not a blank stick`, g.dark > 0.02,
    `${(g.dark * 100).toFixed(1)}% of it is type`);
  // The first screen used to be a sheet of blank paper, which is the press's own truth and
  // the worst possible way to meet a press: nothing printed, and the reason to pull several
  // screens below the fold. The shop now pulls a proof before you arrive, so the first look
  // is the thing this page is about -- type on paper, the press's verdict under it, and the
  // four numbers measured off that print rather than dashes.
  check(`${tag}: the bed holds a pulled sheet before you touch anything`,
    inkedOf(s) > 0.02 && /printer's proof/i.test(l.verdict) && /%/.test(l.readout.landed),
    `${(inkedOf(s) * 100).toFixed(1)}% of it is type, verdict opens "${l.verdict.slice(0, 20)}"`);
  // The shop pulls a proof before anybody arrives, and the readout has said so since. That
  // paragraph sits under the four numbers, which on a phone is below the fold -- measured
  // 2026-12-03 at 360 x 780, where the readout begins at y 731 of 780 -- so the only prose
  // about the sheet on the screen a stranger is looking at opened with "clean pull", which
  // reads as a judgement of a pull they never made. So: the word here, and on this screen.
  const arrival = await page.evaluate(() => {
    const el = document.getElementById('bedHint');
    const r = el.getBoundingClientRect();
    return { text: el.textContent.trim(), onScreen: r.top >= 0 && r.bottom <= window.innerHeight };
  });
  check(`${tag}: the first screen says the sheet is the shop's proof, not yours`,
    /^printer's proof/.test(arrival.text) && arrival.onScreen,
    `${arrival.onScreen ? 'on the first screen' : 'OFF the first screen'}: "${arrival.text.slice(0, 44)}"`);
  // The glass is the only place a fault can be seen rather than read about, and on a phone
  // nothing hovers, so somebody has to say it. That sentence used to be a plate standing on
  // the bed, where it lay across the printed leaf: the last two lines of type over 49% of its
  // width at 1280 x 800, and 19% of the whole leaf at 844 x 390. It lives in the docket now,
  // and both halves of the trade are asserted -- that it is on the first screen above the
  // paper, and that it is free.
  const plate = await page.evaluate(() => {
    const el = document.getElementById('bednote');
    return { text: el.textContent, opacity: getComputedStyle(el).opacity };
  });
  check(`${tag}: the plate keeps the paper to itself until the glass is over it`,
    plate.text === '' && plate.opacity === '0', JSON.stringify(plate));
  const invite = await page.evaluate(() => {
    const note = document.getElementById('slipNote');
    const slip = document.getElementById('slip');
    const r = note.getBoundingClientRect();
    const bed = document.querySelector('.bed').getBoundingClientRect();
    const tall = () => Math.round(slip.getBoundingClientRect().height);
    const withSentence = tall();
    note.style.display = 'none';
    const without = tall();
    note.style.removeProperty('display');
    return { text: note.textContent, h: Math.round(r.height),
      onScreen: r.top >= 0 && r.bottom <= window.innerHeight,
      aboveBed: r.bottom <= bed.top + 1,
      cost: withSentence - without, docket: without };
  });
  check(`${tag}: the docket invites the gesture that finds the glass`,
    /glass/.test(invite.text) && invite.h >= 12 && invite.onScreen && invite.aboveBed,
    `${JSON.stringify(invite)}`);
  // A line above the bed is a line off the leaf: 26 px more docket measured 26 px less
  // sheet at 1280 x 800, where the paper is bound by height. So the sentence is measured
  // against its own absence rather than against a ruler -- it is welcome here only while it
  // buys the gesture without buying a line.
  check(`${tag}: the invitation costs the bench no line`, invite.cost === 0,
    `+${invite.cost} px on a ${invite.docket} px docket`);
  // The docket invites a sweep, and on a phone a sweep is a finger: the glass carries a
  // 16 px threshold for a touch pointer precisely because the page owns the vertical axis,
  // and `touch-action: pan-y` is what keeps a scroll a scroll. Neither half of that had
  // ever been driven by a touch event -- every glass assertion in this file synthesises
  // `pointerType: 'mouse'` -- so the one gesture the app asks of a phone was only ever
  // proven with a mouse.
  //
  // CDP is Chromium's own input pipe. Where the engine is not Chromium this prints a note
  // instead of checking: a vacuous pass would be the exact failure this closes, and CI --
  // which is what gates the page -- drives Chromium.
  if (viewport.isMobile) {
    if (engineName !== 'chromium') {
      console.log(`  note ${tag}: a finger sweep needs CDP, so it is unmeasured on ${engineName}`);
    } else {
      const cdp = await page.context().newCDPSession(page);
      const at = await page.evaluate(() => {
        const r = document.getElementById('sheet').getBoundingClientRect();
        return { cx: Math.round(r.left + r.width / 2), cy: Math.round(r.top + r.height / 2) };
      });
      const drag = async (dx, dy, steps = 10) => {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: at.cx, y: at.cy }] });
        for (let i = 1; i <= steps; i += 1) {
          await cdp.send('Input.dispatchTouchEvent', {
            type: 'touchMove',
            touchPoints: [{ x: at.cx + (dx * i) / steps, y: at.cy + (dy * i) / steps }],
          });
          await page.waitForTimeout(14);
        }
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await page.waitForTimeout(220);
      };
      const seen = () => page.evaluate(() => ({
        shown: window.handpress.glass().shown,
        scrollY: Math.round(window.scrollY),
      }));
      await page.evaluate(() => window.scrollTo(0, 0));
      const start = await seen();
      await drag(90, 0);
      const swept = await seen();
      check(`${tag}: the invited sweep finds the glass with a finger`,
        swept.shown && swept.scrollY === start.scrollY, JSON.stringify({ start, swept }));
      // The same finger, going the other way, belongs to the page. This is the half that
      // `pan-y` is for, and the direction matters: at the top of the document a downward
      // drag has nowhere to scroll, which is not evidence of anything.
      await drag(0, -220);
      const panned = await seen();
      check(`${tag}: and a finger still scrolls the page over the sheet`,
        panned.scrollY > start.scrollY && !panned.shown, JSON.stringify(panned));
      await page.evaluate(() => window.scrollTo(0, 0));
      await cdp.detach();
    }
  }

  // The commission slip is where the first screen answers "what am I looking at, and what
  // do I do", and it is the only place above the paper that does: a second note used to sit
  // there too, and the two of them cost the leaf a fifth of its width at 1280 x 800.
  const slip = await page.evaluate(() => {
    const el = document.getElementById('slip');
    if (el === null || getComputedStyle(el).display === 'none') return null;
    const r = el.getBoundingClientRect();
    return {
      y0: r.top + scrollY, y1: r.bottom + scrollY, h: Math.round(r.height),
      text: el.textContent.replace(/\s+/g, ' ').trim(),
    };
  });
  // A phone lying on its side has no height, and everything above the bed comes off the
  // paper one for one, so there the slip keeps one line and gives the terms back. That is
  // asserted rather than assumed, because the two halves have to agree.
  const pinned = viewport.height <= 620 && viewport.width >= 700;
  check(pinned
    ? `${tag}: the slip keeps one line when the bar is pinned, and the paper keeps its room`
    : `${tag}: the first screen says what the sheet is and what to do about it`,
    slip !== null && slip.y0 >= 0 && slip.y1 <= l.scrollY + viewport.height && slip.y1 < l.sheet.y0
      && /parish clerk/i.test(slip.text) && /3 clean leaves/.test(slip.text) && slip.h <= 40,

    slip === null ? 'no slip on the bench' : `${slip.h} px tall, "${slip.text.slice(0, 40)}"`);
  /* The row above the bed is chrome, and chrome is paid for by the paper: every line it
   * grows is a line off the sheet. It used to grow a second one on a phone as soon as the
   * copy was open, because a wrapping flex row breaks lines on each item's *flex base
   * size* -- so a 210 px label put the verbs below the arrows whatever their min-width
   * said. Measured cost: 49 px, which is a third of the leaf on 844 x 390. */
  const row = await barRow(page);
  check(`${tag}: the row above the bed stays one line, so the paper pays for none of it`,
    row.h <= 46 && row.spill <= 1, `${row.h} px tall, ${row.spill} px of the row outside it`);
  /* The label is the part of that row allowed to give way, and it used to give way mid-word:
   * at 390 x 844 "page 1 of 2" wanted 74 px and was given 68, so the first sentence a
   * visitor read about the sheet was "page 1 o...". The row gap -- which a container query
   * had been trying to set all along, on the one element that can never be its own
   * container -- bought the last six back, and the label now drops to a shorter fact rather
   * than being cut. Either way the invariant is the same and it is asked of every viewport:
   * whatever is on the paper has room for all of itself. Nothing may be ellipsized, because
   * a prefix of a sentence claims something the sentence did not say. */
  // Room for what is shown is no test at all when nothing is shown: an empty label wants
  // 0 px and passes, which is exactly how a pager that had given up stayed green at
  // 1024 x 768. So the floor is a fact, not a width -- whatever the row has room for, it
  // still has to name a count, because every tier the pager owns says "n of m".
  check(`${tag}: the pager names a page count`, /\d+ of \d+/.test(l.label),
    `label "${l.label}" in ${l.labelRoom.box} px`);
  check(`${tag}: the page count is whole rather than cut`,
    l.labelRoom.box >= l.labelRoom.want, `"${l.label.trim()}" wants ${l.labelRoom.want} px of ${l.labelRoom.box}`);
  const boards = await page.evaluate(() => getComputedStyle(document.querySelector('.bed')).backgroundImage);
  check(`${tag}: the bed is a drawn board, not a flat panel`, boards.startsWith('url("data:image/png'),
    boards.slice(0, 22));
  // A dial whose track disagrees with its setting is a lie read before the number, and in
  // this app almost every change arrives through `syncControls` rather than a drag, so the
  // fill is asked of whatever the paint left behind -- for every dial in the document, not
  // for a list of them kept here. The count is asserted too: a query that silently matched
  // nothing would make this check green while saying nothing at all.
  const dials = await page.evaluate(() => [...document.querySelectorAll('input[type=range]')].map((el) => {
    const span = Number(el.max) - Number(el.min);
    return {
      id: el.id,
      want: span > 0 ? (Number(el.value) - Number(el.min)) / span : 0,
      painted: Number(el.style.getPropertyValue('--v')),
      fill: getComputedStyle(el).getPropertyValue('--fill').trim(),
    };
  }));
  const astray = dials.filter((d) => Math.abs(d.painted - d.want) > 0.002 || d.fill === '');
  check(`${tag}: every dial's track says where the dial is`, dials.length >= 5 && astray.length === 0,
    astray.length ? JSON.stringify(astray) : `${dials.length} dials, track cut at --fill`);
  // Each shop row carries a notch: the line that row is judged against. Two of them are the
  // dial above (read here off the control, not off a number kept in this file) and two are the
  // shop's own thresholds (asked of the press, for the same reason). So the check compares the
  // mark that was painted with the quantity that decides it -- and a row whose notch drifted,
  // or which lost its mark altogether, fails rather than quietly showing nothing.
  const gauges = await page.evaluate(() => {
    const lines = window.handpress.lines();
    const expect = {
      rowBalls: Number(document.getElementById('ink').value),
      rowPile: Number(document.getElementById('damp').value),
      rowForm: lines.wipeAt,
      rowWear: lines.aim,
    };
    return Object.entries(expect).map(([id, at]) => {
      const bar = document.querySelector(`#${id} .bar`);
      const mark = document.querySelector(`#${id} .bar b`);
      if (bar === null || mark === null) return { id, at, painted: null };
      const box = bar.getBoundingClientRect();
      // The mark is centred on its line by a half-width negative margin, so the centre is the
      // left edge plus a pixel and that is what has to land on the fraction.
      return { id, at, painted: (mark.getBoundingClientRect().left + 1 - box.left) / box.width };
    });
  });
  const strayGauges = gauges.filter((g) => g.painted === null || Math.abs(g.painted - g.at) > 0.01);
  check(`${tag}: every state row is notched at its own line`, strayGauges.length === 0,
    strayGauges.length ? JSON.stringify(strayGauges) : `${gauges.length} rows notched`);
  // The four state rows are read as one table, and a table is its columns. Each claim is
  // about what a reader compares: every reading ends on the row's own right edge (they
  // landed at 1120, 1107, 1240 and 1145 before the 2026-12-03 layout, in a panel 290 px
  // wide); every bar is the same length, because the bar is the only thing compared across
  // rows and two lengths for one 0-to-1 scale is a wrong claim rather than a ragged one;
  // every action is the same box; every row is the same height, so none of them wrapped;
  // and each action sits under its own reading, which is what keeps a button tied to the
  // thing it mends once it no longer shares the number's line.
  const columns = await page.evaluate(() => [...document.querySelectorAll('.shop .row')].map((row) => {
    // The voice row belongs to this table and has no scale to draw: it says sounding or
    // silent, and a bar on a two-state thing would advertise a continuum that does not
    // exist. So the bar is read where one exists, and every other column rule is asked of
    // all five rows -- the button box, the right edge, the height, the wrap.
    const box = (sel) => {
      const el = row.querySelector(sel);
      return el === null ? null : el.getBoundingClientRect();
    };
    const action = box('button');
    const value = box('.n');
    const bar = box('.bar');
    return {
      id: row.id,
      barred: bar !== null,
      flushRight: value !== null && Math.round(value.right) === Math.round(row.getBoundingClientRect().right),
      bar: bar === null ? null : Math.round(bar.width),
      action: Math.round(action.width),
      clipped: action.width < action.scrollWidth - 1,
      under: action.top >= value.bottom - 1,
      height: Math.round(row.getBoundingClientRect().height),
    };
  }));
  const distinct = (key, rows = columns) => new Set(rows.map((c) => c[key])).size;
  const barred = columns.filter((c) => c.barred);
  check(`${tag}: the state rows are one table`, columns.length === 5 && barred.length === 4
    && distinct('bar', barred) === 1 && distinct('action') === 1 && distinct('height') === 1
    && columns.every((c) => c.flushRight && c.under && !c.clipped),
    columns.length === 5 ? JSON.stringify(columns) : `${columns.length} rows found`);
  // The copy box is the one place the app shows a run of text it did not lay out
  // itself, so it can cut a line of type in half -- and a sliced line reads as a
  // broken frame rather than as more text above. Measured the way the slice happens:
  // the room inside the padding, divided by the box's own line height. A box that
  // is absent, or whose line height computes to nothing, fails here rather than
  // passing on an empty measurement.
  const copyBox = await page.evaluate(() => {
    const el = document.getElementById('copy');
    if (el === null) return null;
    const cs = getComputedStyle(el);
    const line = parseFloat(cs.lineHeight);
    // Overflow clips at the padding edge, so the window the type is seen through
    // runs from just inside the border to just inside the border: the top padding
    // is the only part of the box's own padding that a line can be cut inside.
    const room = el.clientHeight - parseFloat(cs.paddingTop);
    return { line, lines: room / line, room, rows: el.value.split('\n').length };
  });
  const copyBad =
    copyBox === null ||
    !(copyBox.line > 0) ||
    copyBox.rows < 3 ||
    Math.abs(copyBox.lines - Math.round(copyBox.lines)) > 0.05;
  check(`${tag}: the copy box ends on a whole line of type`, !copyBad,
    copyBox === null
      ? 'no #copy to measure'
      : `${copyBox.lines.toFixed(2)} of ${copyBox.line}px in ${copyBox.room}px, ${copyBox.rows} lines set`);
  // The make-up. A golden cannot see this: the first page of a setting looks right at
  // any length, and it is the *last* one that prints a stub -- four lines on a leaf that
  // holds twenty-eight, which is what the press drew until the copy and the pagination
  // were both changed. So the claim is about the lines the setting divides into, asked of
  // the press's own layout rather than of a picture of page one.
  const makeUp = await page.evaluate(() => {
    const counts = (g) => g.pages.map((page) => page.length);
    const before = { text: window.handpress.state.text, ...(() => {
      const g = window.handpress.geom();
      return { counts: counts(g), capacity: g.linesPerPage };
    })() };
    // Two lines of copy is one page of a book, not a page and a scrap of one. Read it
    // back through the same layout, then put the shop's own copy back.
    window.handpress.set({ text: 'Two lines only,\nand no more than two.' });
    const stub = counts(window.handpress.geom());
    window.handpress.set({ text: before.text });
    return { ...before, stub };
  });
  const thin = makeUp.counts.filter((n) => n * 2 < makeUp.capacity);
  check(`${tag}: every page of the setting carries its share of the leaf`,
    thin.length === 0 && makeUp.stub.length === 1,
    `${makeUp.counts.join('+')} lines against a ${makeUp.capacity}-line leaf; two lines of copy make ${makeUp.stub.length} page`);
  check(`${tag}: the sheet is the subject of the page`, s.w * s.h > 0.05 * viewport.width * viewport.height,
    `${Math.round(s.w)}x${Math.round(s.h)} raster px in ${viewport.width}x${viewport.height}`);
  check(`${tag}: nothing overflows sideways`, l.overflow.x <= 1, JSON.stringify(l.overflow));
  const offscreen = l.panels.filter((p) => p.x0 < -1 || p.y0 < -1 || p.x1 > viewport.width + 1);
  check(`${tag}: every panel is on the page`, offscreen.length === 0, JSON.stringify(offscreen));
  const small = l.targets.filter((b) => b.h < 38 || b.w < 38);
  check(`${tag}: every control is a touch target`, small.length === 0, JSON.stringify(small));
  // The bar is the loop, so it belongs on the same screen as the paper it prints. The
  // sheet used to be given two thirds of the window whatever hung underneath it, which put
  // the bar over the fold on the commonest laptop (measured at 1280 x 800: the paper ended
  // at 716 and the bar at 838) -- a stranger met a blank sheet with no visible way to
  // print on it, and had to scroll to find out whether a pull had done anything.
  const fold = l.scrollY + viewport.height;
  // What the bar may never do is lie across the paper, so the test is that it is on this
  // screen and clear of the sheet -- under it, which is where it has always been on a
  // desktop, or beside it, which is where a phone lying on its side puts it. The claim is
  // "you can see the lever from the paper", not "the lever is underneath".
  const clear = l.pull.y0 >= l.sheet.y1 - 1
    || l.pull.x1 <= l.sheet.x0 + 1 || l.pull.x0 >= l.sheet.x1 - 1;
  check(`${tag}: the pull is on the same screen as the paper`, l.pull.y1 <= fold + 1 && clear,
    `bar ${Math.round(l.pull.y0)}-${Math.round(l.pull.y1)} clear of the sheet ${clear}, fold at ${Math.round(fold)}`);
  /* The verb whose object leaves the page belongs on the row that never leaves the screen.
   * It was first built under the verdict, where every check stayed green and nobody saw it:
   * measured over eight windows, it sat 222 px below the fold at 1280 x 800 and 303 px at
   * 390 x 844, off the first screen in all eight. Read through defaults, because a build
   * without the verb has to report a failed check rather than throw on the way to one. */
  const kept = l.keep ?? { y0: -1, y1: -1 };
  check(`${tag}: and so is the verb that takes the sheet away`,
    l.keep !== null && kept.y0 >= 0 && kept.y1 <= fold + 1,
    `save ${Math.round(kept.y0)}-${Math.round(kept.y1)} in ${fold} px`);
  // The proof is what a fresh shop is measured by now. The claim used to be a still
  // life -- balls equal to slate, nothing wanting -- and the shop no longer stands still
  // before the first look. What replaces it is the claim that actually matters to a
  // stranger: a shop dressed to the sliders prints a clean sheet at those settings, and
  // the ink row then admits what the sheet cost. A press that opened spent, dry or
  // fouled would fail this on the first screen, in the first second.
  // A leaf at the default setting takes an eighth of the charge off the balls -- measured at
  // 0.47 from 0.55 -- so "in true" cannot mean "untouched" any more. A quarter of the slate
  // is the bound: enough for the one sheet the shop pulled, not enough to hide a press that
  // opened dry, which is the failure this is here to catch.
  // This claim used to be read off the line under the bed, which said `clean pull` there.
  // It no longer does -- the arrival sheet names itself as the shop's proof on that line,
  // because a stranger who reads "clean pull" takes it for a judgement of work they have not
  // done -- so the grade is asked of the print itself instead. That is the stronger version of
  // the same question: a shop that opened spent, dry or fouled now fails on the measured
  // sheet rather than on a word that a copy of the string could satisfy.
  const proof = await page.evaluate(() => {
    const it = window.handpress.run()[0];
    return it === undefined || null === it
      ? null
      : { byShop: it.byShop, inked: it.report.inked, body: it.report.body, fouled: it.report.fouled };
  });
  check(`${tag}: the day opens in true, and the proof is the evidence`,
    proof !== null && proof.byShop === true && proof.inked > 0.9 && proof.body > 0.7 && proof.fouled < 0.05
    && l.shop.charge > l.shop.aim * 0.75 && l.shop.wet > l.shop.dressed - 0.08,
    `balls ${l.shop.charge.toFixed(2)} against slate ${l.shop.aim.toFixed(2)}, pile`
    + ` ${l.shop.wet.toFixed(2)} against ${l.shop.dressed.toFixed(2)}; proof`
    + (proof === null ? ' missing' : ` landed ${(proof.inked * 100).toFixed(0)}% at ${(proof.body * 100).toFixed(0)}% black, ${(proof.fouled * 100).toFixed(1)}% fouled`));
  // The proof strip is the shop's own opinion of itself, so it sits directly under the three
  // states that produce it and directly above the four numbers read off it: what you asked
  // for, then what came off, then the arithmetic. A phone lying on its side drops the gauge
  // to give the sheet its height back, and where it is dropped there is no order to keep --
  // a hidden box reports the top of the page.
  check(`${tag}: the four numbers come after the print they are read from`,
    l.gauge.w === 0 || l.proof.y1 <= l.gauge.y0 + 1,
    l.gauge.w === 0 ? 'the gauge gives its height to the sheet here'
      : `proof bottom ${Math.round(l.proof.y1)}, gauge top ${Math.round(l.gauge.y0)}`);
  // The strip used to begin at 812 in a window 800 tall, so a visitor met the press without
  // ever seeing the print the shop was already making. Moving the gauge below it got the
  // strip's *top* over the line, and the claim was written to that top edge -- which is how
  // it stayed green for a month while 45 px of a 74 px strip, and the lower half of every
  // letter in it, hung below the fold at 1280 x 800. Two things are wanted, not one: the
  // whole of the strip above the line, and the strip where the dials that change it are.
  if (viewport.width >= 1000) {
    check(`${tag}: the whole proof is on the first screen`, l.proof.y1 <= fold + 1,
      `proof bottom ${Math.round(l.proof.y1)}, fold at ${Math.round(fold)}`);
    // Adjacency, not proximity: the strip answers the slider under the finger, and a strip
    // two screens away would be a different panel with the same name on it.
    check(`${tag}: the proof sits under the slider that moves it`,
      l.proof.y0 > l.damp.y1 && l.proof.y0 - l.damp.y1 <= 24,
      `${Math.round(l.proof.y0 - l.damp.y1)} px below the damp slider`);
    // The trade that bought the two above: the verbs a day actually uses stay on the screen
    // with the print they change, and the one that casts a new fount -- a reset, once a day
    // at most -- asks for a scroll. What this does not claim to fix is 1024 x 768, where a
    // 71 px row pitch and a 32 px difference between two laptop heights means the fold
    // falls inside a row for one of them whichever way the panel is ordered.
    check(`${tag}: working the balls is on the print's own screen`,
      l.beatInk.y1 <= fold + 1 && l.wetPile.y1 <= fold + 1,
      `balls ${Math.round(l.beatInk.y0)}-${Math.round(l.beatInk.y1)}, pile`
      + ` ${Math.round(l.wetPile.y0)}-${Math.round(l.wetPile.y1)}, fold ${Math.round(fold)}`);
  }
  // The claim the rack's move buys, in the one form that cannot be satisfied by scrolling:
  // the shelf of what you printed is read before the essay about the press. `observed`
  // 2026-12-05, after five pulls: the rack stood 2381 px down a 2874 px page at 1280 x 800
  // and 6439 px down a 7108 px page at 390 x 844, because 1048 px of prose sat in front of
  // it. No frame reaches it at any viewport, so this is the whole guard -- which is exactly
  // the shape of claim that a pixel baseline cannot make.
  check(`${tag}: the day's sheets come before the essay about them`,
    l.order.includes('rack') && l.order.indexOf('rack') < l.order.indexOf('how'),
    l.order.join(' > '));
  // The claim the reorder buys: on a phone the ink comes straight after the press.
  if (viewport.width < 1000) {
    const inkPanel = l.panels.find((p) => p.key === '.ink');
    const stick = l.panels.find((p) => p.key === '.stick');
    check(`${tag}: the ink is within reach of the sheet`, inkPanel.y0 < stick.y0,
      `ink at ${Math.round(inkPanel.y0)}, stick at ${Math.round(stick.y0)}`);
  }

  /*
   * The lede promises three stations, and the grid can put only two of them on the first
   * screen: at 1024 x 768 the stick panel begins 312 px below the fold, and at 1150 x 800
   * 249 px. A promise with no address is the failure being watched here -- the sentence
   * over the bench says "Set the type" as if it were standing on it -- so the sentence is
   * asked to be an index instead: one link per station, and each link asked to deliver the
   * panel it names, which is what a visitor believes when they tap it.
   *
   * The count comes before the behaviour for the reason this file has learned it six times:
   * a selector that silently matches nothing turns a removed feature into a passing test.
   */
  /*
   * Whether the index is shown decides what is promised, so it is asked first and asked
   * of the computed style. Reading the DOM instead -- the first version -- reported three
   * links on a window too short for the lede, because `querySelectorAll` answers for a
   * subtree `display:none` hides, and each hidden anchor's own box is a zero at the top of
   * the page. The count passed, and the click that followed timed out on an element no
   * visitor can see. A list of things that exist is not a list of things on screen.
   *
   * That window no longer exists: a short one now keeps the three verbs and drops the
   * description beside them, so the assertions run everywhere. What remains of the lesson
   * is the `painted` test on each link, and the decision not to write an excuse for an
   * absent index -- an excused check is how the route would vanish next time without a
   * single line of this file going red.
   */
  const index = await page.evaluate(() => {
    const lede = document.querySelector('.lede');
    const links = lede === null ? [] : [...lede.querySelectorAll('a')].map((a) => {
      const own = a.getBoundingClientRect();
      const panel = a.hash === '' ? null : document.querySelector(a.hash);
      const r = panel === null ? null : panel.getBoundingClientRect();
      // The verbs carry 8 px of padding above and below to give a thumb something to
      // hold, returned to the layout as negative margin. That is exactly how a link
      // becomes a thief, so every control the box now covers is collected here --
      // measured clear at 844 x 390 and 740 x 360, where the row sits 3 px from the top
      // of a window 390 tall and the press bar starts 12 px under it.
      const stolen = [...document.querySelectorAll('button, input, a')].filter((el) => {
        if (el === a || el.closest('.lede') !== null) return false;
        const b = el.getBoundingClientRect();
        return b.width > 0 && b.height > 0 && own.left < b.right && b.left < own.right
          && own.top < b.bottom && b.top < own.bottom;
      }).map((el) => el.id || el.tagName.toLowerCase());
      return {
        text: a.textContent,
        href: a.getAttribute('href'),
        // A link with no box is not on the page, whatever the DOM says.
        painted: own.width > 0 && own.height > 0,
        stolen,
        // Absolute, like every other box in `layout`, so `fold` is the same line.
        panelY0: r === null ? null : Math.round(r.top + scrollY),
      };
    });
    const about = lede === null ? null : lede.querySelector('.about');
    return { links, described: about !== null && getComputedStyle(about).display !== 'none' };
  });
  check(`${tag}: the lede names where all three stations are`,
    index.links.length === 3 && index.links.every((l) => l.painted && l.panelY0 !== null),
    index.links.map((l) => `"${l.text}" -> ${l.href}`).join('  ') || 'the lede links to nothing');
  // Asserted whatever the window: a short one hides the description and keeps the route,
  // and a check that excused itself wherever the lede was `display:none` used to let the
  // route vanish with the description and report `ok` while it did.
  check(`${tag}: the index covers no other control`,
    index.links.every((l) => l.stolen.length === 0),
    index.links.filter((l) => l.stolen.length > 0)
      .map((l) => `"${l.text}" covers ${l.stolen.join(', ')}`).join('; ')
    || `three verbs, ${index.described ? 'with the sentence around them' : 'alone beside the wordmark'}`);
  for (const station of index.links) {
    // On the first screen already, so the promise is kept without a journey.
    if (station.panelY0 === null || station.panelY0 <= fold) continue;
    await page.click(`.lede a[href="${station.href}"]`);
    // Viewport-relative from here: the jump moves the page, so the document coordinate
    // that named the off-screen distance is the one number that cannot show the arrival.
    const landed = await page.evaluate((sel) => Math.round(
      document.querySelector(sel).getBoundingClientRect().top), station.href);
    // The panel's own heading in view, not merely some pixel of a box 1,010 px tall:
    // landing flush with the bottom edge would put the top border on screen and the name
    // under it, which is the failure the `scroll-margin-top` is there to prevent.
    check(`${tag}: "${station.text}" reaches the station that is off the first screen`,
      landed >= 0 && landed <= viewport.height - 24,
      `panel top ${landed} px below the top of a ${viewport.height} px window`);
  }
  // Every check after this one reads the page from the top, as arrival left it.
  await page.evaluate(() => window.scrollTo(0, 0));
}

/**
 * The shop: what a pull costs, and what the printer can do back.
 *
 * This is the mechanic most likely to break quietly. If a sheet printed with the slider
 * instead of the ink on the balls, every other claim in this file would still pass --
 * the sheet would still darken, the numbers would still agree with the raster, the rack
 * would still fill. So the assertions are about the *gap* between what is asked for and
 * what the press has, and about which of the two the sheet answers to.
 */
async function checkShop(page, viewport) {
  const tag = viewport.name;
  // A press left too long between inkings. The checks before this one have already
  // pulled, and the shop is the one state on the page that a pull changes, so the
  // starting point is set rather than assumed: the balls at a little over a fifth of a
  // charge, everything else left where it is.
  await page.evaluate(() => {
    window.handpress.set({ ink: 0.55, pressure: 0.5, damp: 0.35 });
    window.handpress.setShop({ charge: 0.12, wet: 0.35 });
  });
  await page.waitForTimeout(150);
  const short = await page.evaluate(layout);
  check(`${tag}: a press short of ink admits it before you pull`,
    short.shop.ballsWant && short.shop.beatable,
    `balls ${short.shop.charge.toFixed(2)} against slate ${short.shop.aim.toFixed(2)}`);

  await page.evaluate(() => window.handpress.pull());
  await page.waitForTimeout(350);
  const spent = await page.evaluate(layout);
  const shortInk = (await page.evaluate(() => window.handpress.audit())).inked;
  // Which fault it is depends on the platen and the pile -- a starved forme under a
  // heavy screw on damp paper prints pale rather than breaking up -- so the claim is
  // that the press calls the sheet a fault, not which word it uses for it.
  check(`${tag}: and the sheet it prints is called a fault`, /short ink|pale/.test(spent.hint), spent.hint.slice(0, 58));
  check(`${tag}: the verdict says whose fault that is, in numbers`,
    /balls carried 0\.12 against the 0\.55/.test(spent.verdict), spent.verdict.slice(0, 96));
  check(`${tag}: the pull spends what ink there was, and the row shows it`,
    spent.shop.charge < 0.12 - 0.005 && spent.shop.said.includes(spent.shop.charge.toFixed(2)),
    `0.12 to ${spent.shop.charge.toFixed(3)}, read out as ·${spent.shop.said}·`);

  // The bill, on the row it was spent from. The four numbers do change while the plate is
  // over the bed, but a row reading 0.44 when the light comes back is no news to anybody
  // who did not remember 0.49, and the whole economy of the press is in that gap. So each
  // row keeps a step between the value the sheet left and the value it found. Two things
  // are worth pinning: that the step is there exactly when the row moved far enough to see
  // it, and that its width *is* the distance rather than a mark parked somewhere plausible.
  const spentRow = { charge: spent.shop.charge, wet: spent.shop.wet,
                     grime: spent.shop.grime, wear: spent.shop.wear };
  const shortRow = { charge: short.shop.charge, wet: short.shop.wet,
                     grime: short.shop.grime, wear: short.shop.wear };
  const min = await page.evaluate(() => window.handpress.spendMin());
  for (const k of ['charge', 'wet', 'grime', 'wear']) {
    const step = spent.shop.steps.find((s) => s.k === k);
    const moved = Math.abs(shortRow[k] - spentRow[k]);
    check(`${tag}: the ${k} row marks the step the sheet took, and only that far`,
      step.shown === (moved >= min)
      && (moved < min || Math.abs(step.px - moved * step.track) <= 1.5),
      `${k} ${shortRow[k].toFixed(3)} to ${spentRow[k].toFixed(3)}: step ${step.shown}`
      + ` at ${step.px.toFixed(1)} px of a ${step.track.toFixed(0)} px track, bar at ${min}`);
  }
  check(`${tag}: the rack keeps an account of the day, and it adds up`,
    spent.day.startsWith('Today:') && tallied(spent.day) === spent.cards,
    `${spent.day.trim()} against ${spent.cards} cards`);

  // The verb has to be a real one: most of the way back in one go, never past the
  // slate (you cannot lift more ink off a table than is lying on it), and worth doing.
  await page.click('#beatInk');
  const beat = await page.evaluate(layout);
  // A step is a remark about one sheet. The moment the row moves for another reason it is
  // a remark about a sheet nobody is looking at, so working the balls retires the mark the
  // last pull left -- and the rows that did *not* just move keep theirs.
  const othersKept = ['wet', 'grime', 'wear']
    .every((k) => beat.shop.steps.find((s) => s.k === k).shown === spent.shop.steps.find((s) => s.k === k).shown);
  check(`${tag}: and putting the press right retires that row's mark and no other`,
    beat.shop.steps.find((s) => s.k === 'charge').shown === false && othersKept,
    `standing after working: ${beat.shop.steps.filter((s) => s.shown).map((s) => s.k).join(', ') || 'none'}`);
  check(`${tag}: working the balls brings them most of the way to the slate, and never past it`,
    beat.shop.charge > 0.12 + (beat.shop.aim - 0.12) * 0.5 && beat.shop.charge <= beat.shop.aim + 1e-12,
    `0.12 to ${beat.shop.charge.toFixed(2)} of ${beat.shop.aim.toFixed(2)}`);
  await page.click('#beatInk');
  const charged = await page.evaluate(() => window.handpress.shop().charge);
  await page.evaluate(() => window.handpress.pull());
  await page.waitForTimeout(350);
  const worked = await page.evaluate(() => window.handpress.audit());
  const workedLayout = await page.evaluate(layout);
  check(`${tag}: and the same press, worked, puts the type on the sheet`,
    worked.inked > shortInk + 0.15,
    `${(shortInk * 100).toFixed(0)}% of the type landed short, ${(worked.inked * 100).toFixed(0)}% after working`);

  // The loop above lets a row off with drawing nothing when the row barely moved, which is
  // right and also a rule that could be satisfied by never drawing a step at all. On a press
  // that has just been worked the ink row moves by a twentieth of a charge or more, so here
  // the mark has to be on the screen -- and still the same length as the distance.
  const full = workedLayout.shop.steps.find((s) => s.k === 'charge');
  check(`${tag}: a worked press leaves a step a visitor can see`,
    full.shown && Math.abs(full.px - Math.abs(charged - workedLayout.shop.charge) * full.track) <= 1.5,
    `${charged.toFixed(3)} to ${workedLayout.shop.charge.toFixed(3)}: ${full.px.toFixed(1)} px of a `
    + `${full.track.toFixed(0)} px track, ${full.shown ? 'drawn' : 'not drawn'}`);

  // The honesty of the whole interface, in one assertion: a sheet prints with the ink
  // the press has, so moving the ink you *want* must change nothing until something
  // carries the ink across -- and the shop must say the two are out of true meanwhile.
  const carried = (await page.evaluate(layout)).shop.charge;
  await page.evaluate(() => window.handpress.set({ ink: 0.2 }));
  const asked = await page.evaluate(layout);
  check(`${tag}: the slate is not the ink -- asking for less changes no recipe`,
    Math.abs(asked.shop.charge - carried) < 1e-12, `recipe still prints ${asked.shop.charge.toFixed(2)}`);
  check(`${tag}: and the shop admits the two disagree`, asked.shop.ballsWant);
  await page.evaluate(() => window.handpress.set({ ink: 0.55 }));

  // The pile, the slowest thing in the shop, on the same terms.
  await page.evaluate(() => window.handpress.setShop({ wet: 0.05 }));
  await page.click('#wetPile');
  const wet = await page.evaluate(layout);
  // The warning a printer would actually want: a sheet that came out well off a press
  // that is on its way down, said before the next sheet rather than after it. The line
  // under the bed says one thing at a time -- a fault, then a wet sheet below, then the
  // shop's drift -- so this claim is only evidence when the first two are false: the
  // sheet rides at the thin film (THIN), which prints clean and leaves the next one
  // unmarked, on a slate of 0.85 it cannot reach. The earlier pull at 0.12 above is the
  // same claim the other way round.
  await thinAhead(page);
  await rig(page, { ink: 0.85, pressure: 0.5, damp: 0.35 });
  await page.evaluate((ink) => window.handpress.setShop({ charge: ink }), THIN);
  await page.evaluate(() => window.handpress.pull());
  await page.waitForTimeout(350);
  const warned = await page.evaluate(layout);
  // The row's own word has to agree with the line: an interface that says "work them"
  // above a row reading "full" is the app arguing with itself, and only the visitor is
  // left to decide which half to believe.
  check(`${tag}: a good sheet off a falling press says so before the next one`,
    /work them/.test(warned.hint) && /clean pull|set-off/.test(warned.verdict)
    && !/full|overloaded/.test(warned.shop.said),
    `${warned.hint.slice(0, 56)} | ${warned.shop.said}`);

  // The other way the shop drifts while you are not looking: the pile drying out under
  // the cloth you dressed it to. Same discipline: thin film, so the sheet is clean and
  // the only thing out of true is the water. The first cut of this check changed the body
  // size instead, on the belief that transfer only jumps between leaves of the same size;
  // that belief was wrong -- the raster belongs to the page and not to the fount, so a
  // sheet set at 20 point lands on a wet sheet all the same, and this check spent its
  // time reporting set-off instead of the pile.
  await rig(page, { ink: THIN, pressure: 0.55, damp: 0.35 });
  await page.evaluate(() => window.handpress.setShop({ wet: 0.05 }));
  await page.evaluate(() => window.handpress.pull());
  await page.waitForTimeout(350);
  const parched = await page.evaluate(layout);
  check(`${tag}: and a dry pile says so the same way, naming the water`,
    /damp the paper/.test(parched.hint) && /clean pull/.test(parched.verdict)
    && !/well wetted|sodden/.test(parched.shop.pileSaid),
    `${parched.hint.slice(0, 56)} | ${parched.shop.pileSaid}`);

  check(`${tag}: the cloth brings the pile back to what it was dressed to`,
    wet.shop.wet > 0.05 + (wet.shop.dressed - 0.05) * 0.8 && wet.shop.wet <= wet.shop.dressed + 1e-12,
    `0.05 to ${wet.shop.wet.toFixed(2)} of ${wet.shop.dressed.toFixed(2)}`);

  await rig(page, { ink: 0.55, pressure: 0.5, damp: 0.35 });
  // Clicking a control scrolls it into view. The cockpit checks are in document
  // coordinates, so a check that clicked something three screens down would report a
  // press bar below the fold that a visitor, who never scrolled, would never see.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(150);
}

/**
 * The prose a visitor reads before doing anything, measured the way type is measured.
 *
 * The five steps are the app's whole explanation of itself and they had been running the
 * width of the window -- 133 characters to a line at 1280, 152 at 1920 -- which is not a
 * style preference but a legibility fault an assertion can hold shut. A line's length in
 * characters is what `ch` means, so the measure is taken by setting ten `n`s in the
 * element's own font and dividing the content box by the result. Contrast is WCAG's own
 * ratio against the first opaque background behind the text, because the footer's small
 * print used to clear the AA floor by four hundredths of a point.
 */
/**
 * The form getting dirty, and the cloth that puts it right.
 *
 * The law is in `tests/shop.test.mjs` and the size of the tint on paper in
 * `tests/press.test.mjs`. What only a browser can say is that the page tells the story by
 * itself: a press inked before every sheet still fouls its own form, the row wakes while
 * the sheets are still good, the iron under the lifted paper shows why, and the button
 * takes it off.
 *
 * Three pages, because the before and the after cannot be photographed on one. A sheet
 * laid on a sheet that is still wet takes a ghost off it, and a ghost greys exactly the
 * open paper these numbers are about -- it would make the fouled frame look tinted for the
 * wrong reason. So the drift runs on its own page, and the pair are one pull each off a
 * page that has never pulled.
 */
async function checkDirt(browser, viewport) {
  const tag = viewport.name;
  const left = [];
  const fresh = async () => {
    const opened = await openPage(browser, viewport);
    left.push(...opened.problems);
    // A press that prints well: hard enough for the sheet to reach the shoulders at all,
    // and inked and damped to where every other number is comfortable. Anything short of
    // this and a tinted sheet is a pale sheet with an excuse.
    await rig(opened.page, { ink: 0.72, pressure: 0.8, damp: 0.4 });
    return opened;
  };

  const day = await fresh();
  const start = await day.page.evaluate(layout);
  // The page has already pulled its proof by now, which is a real sheet off a real form,
  // so this is not "zero dirt" but the thing a visitor can actually check: one pass in, the
  // row is still asleep and its word is still clean. Where the first rung ends is a
  // calibration of `WORDS.grime` against `SHOP.GRIND`, and it is asserted here because the
  // number that decides it is only ever read off a rendered page.
  check(`${tag}: a morning's first sheet does not make the form a complaint`,
    !start.shop.formWant && !start.shop.wipeReady && /wiped clean/.test(start.shop.formSaid),
    `${start.shop.grime.toFixed(2)} after the proof - ${start.shop.formSaid}`);
  // The iron before any of it, on the same page, so the after has something to be away
  // from that was not photographed under a different lamp.
  await day.page.click('#lift');
  await day.page.waitForTimeout(320);
  const openIron = await day.page.evaluate(canvasStats, 'sheet');
  await day.page.click('#lift');
  await day.page.waitForTimeout(320);

  // Eleven passes with the balls worked before every one: the way a press is actually
  // tended, and the one way it can still go wrong. Ink on the slate is not a defence
  // against dirt, which is the whole reason this row exists next to the other three. The
  // length is what carries the sheet past `FAULT.soiled` -- measured, the tint is crossed
  // a little after the tenth pass at this platen -- so it is a pull's work and not a
  // margin, which is why the two ends of it are asserted separately below.
  const seen = [];
  for (let i = 0; i < 11; i++) {
    await day.page.evaluate(() => {
      const b = document.getElementById('beatInk');
      if (!b.disabled) b.click();
    });
    await day.page.evaluate(() => window.handpress.pull());
    await day.page.waitForTimeout(400);
    const l = await day.page.evaluate(layout);
    const a = await day.page.evaluate(() => window.handpress.audit());
    seen.push({ grime: l.shop.grime, want: l.shop.formWant, charge: l.shop.charge,
      soiled: a.soiled, inked: a.inked, verdict: l.verdict });
  }
  check(`${tag}: every inked pass fouls the form, and the row wakes by itself`,
    seen.every((s, i) => i === 0 || s.grime > seen[i - 1].grime)
    && !seen[0].want && seen[seen.length - 1].want,
    seen.map((s) => s.grime.toFixed(2)).join(' '));
  const woke = seen.find((s) => s.want);
  check(`${tag}: it wakes while the sheet is still a good one, which is the only use a warning has`,
    woke !== undefined && woke.soiled <= FAULT.soiled && woke.inked > 0.9,
    woke === undefined ? 'the row never woke in eleven passes'
      : `woke at ${woke.grime.toFixed(2)} dirt, ${(woke.soiled * 100).toFixed(1)}% of the paper fouled`);
  const last = seen[seen.length - 1];
  check(`${tag}: and left alone the tint takes the sheet in the end, though the ink never fell`,
    last.soiled > FAULT.soiled && last.inked > 0.9 && /Tinted/.test(last.verdict),
    `${seen.length} passes: inked ${(last.inked * 100).toFixed(0)}%, soiled `
    + `${(last.soiled * 100).toFixed(1)}%, "${last.verdict.slice(0, 26)}"`);

  // The diagnosis and the cure, where a visitor does them: lift the paper, see the
  // shoulders blacker than the film on the faces accounts for, reach for the cloth.
  await day.page.click('#lift');
  await day.page.waitForTimeout(320);
  const foulIron = await day.page.evaluate(canvasStats, 'sheet');
  // And it costs the leaf rather than the lever. The line under the bed is three lines long
  // here and it sits between the paper and the bar, so if the bed did not pay for it the bar
  // is what moves -- and on a phone the bar has no room to move (measured at 390 x 844:
  // 784 to 842, with 844 of window). The leaf shrinking is the trade this page makes
  // everywhere else, and it is the one asserted here.
  const lifted = await day.page.evaluate(() => {
    const bar = document.getElementById('pull').getBoundingClientRect();
    return { bottom: Math.round(bar.bottom), vh: window.innerHeight };
  });
  check(`${tag}: lifting a fouled form takes the leaf down, not the lever off the screen`,
    lifted.bottom <= lifted.vh, JSON.stringify(lifted));
  await day.page.click('#wipeForm');
  await day.page.waitForTimeout(320);
  const tended = await day.page.evaluate(layout);
  const wipedIron = await day.page.evaluate(canvasStats, 'sheet');
  check(`${tag}: the cloth takes the dirt off and puts the row back to sleep`,
    tended.shop.grime === 0 && !tended.shop.formWant && !tended.shop.wipeReady
    && /wiped clean/.test(tended.shop.formSaid), `${tended.shop.formSaid}`);
  check(`${tag}: and the iron under your hands looks the change`,
    foulIron.dark > openIron.dark + 0.03 && Math.abs(wipedIron.dark - openIron.dark) < 0.02,
    `open ${(openIron.dark * 100).toFixed(1)}% black, fouled ${(foulIron.dark * 100).toFixed(1)}%, wiped ${(wipedIron.dark * 100).toFixed(1)}%`);
  await day.ctx.close();

  // The two states, one pull apiece.
  const printOnce = async (grime) => {
    const opened = await fresh();
    const page = opened.page;
    // Posed either way. The page has pulled its proof by now, which put a little dirt on
    // the form, and the whole point of the clean frame is that it is the state the cloth
    // leaves behind rather than the state a morning is in after one sheet.
    await page.evaluate((g) => window.handpress.setShop({ grime: g }), grime);
    await page.evaluate(() => window.handpress.pull());
    await page.waitForTimeout(700);
    const out = { stats: await opened.page.evaluate(canvasStats, 'sheet'),
      // The bar's own box, because a fault line is the one piece of text a sheet can grow
      // without anybody touching a control, and at 390 px the width of a sentence decides
      // whether the next sheet is still on the screen.
      bar: await opened.page.evaluate(() => Math.round(
        document.getElementById('pull').getBoundingClientRect().bottom)),
      vh: await opened.page.evaluate(() => window.innerHeight),
      ...(await opened.page.evaluate(layout)) };
    await opened.ctx.close();
    return out;
  };
  const clean = await printOnce(0);
  const foul = await printOnce(0.6);
  check(`${tag}: a form wiped this morning prints an open white and calls it one`,
    /A clean pull/.test(clean.verdict) && percent(clean.readout.soil) === 0,
    `"${clean.verdict.slice(0, 24)}" - ${clean.readout.soil}`);
  check(`${tag}: a fouled one names the symptom and the verb that cures it`,
    /Tinted/.test(foul.verdict) && /wipe the form/.test(foul.verdict) && percent(foul.readout.soil) > 10,
    `"${foul.verdict.slice(0, 30)}" - ${foul.readout.soil}`);
  // Two places describe the same sheet -- the verdict under it and the line beneath the
  // bed -- and they had better agree. A docket counting a tinted sheet over a line reading
  // "clean pull, counters open" is the app contradicting its own picture, which is what
  // the visitor trustingly reads first.
  check(`${tag}: and the line under the bed uses the same word as the verdict`,
    /tinted/.test(foul.hint) && !/clean pull/.test(foul.hint) && /clean pull/.test(clean.hint),
    foul.hint.slice(0, 72));
  // Grey, not black. The type itself is untouched by a wipe or a foul -- `press.test`
  // holds the byte-identity of the deposit -- so what a browser has to add is that the
  // samples this sheet adds to the frame are middling rather than dark: the paper has
  // taken a little of the ink's blackness, not more ink.
  //
  // The bound is an ordering with a floor, not a ratio. It was `grey > 2 x black`, on
  // grey 3.1% and black 1.1% at desktop; with the words standing a quarter-em apart they
  // measured grey 1.9% and black 0.9%, and 1.9 against 1.1 on the two laptop and phone
  // frames. The app's own figure for the same sheet -- "16% beside the type" -- did not
  // move, so this is the histogram's 215 boundary with fewer mixed pixels sitting near it,
  // not a weaker symptom. A floor of 1% of the frame keeps the ordering from passing on a
  // sheet where nothing happened at all.
  check(`${tag}: the tint is dirt in the paper rather than more ink on it`,
    foul.stats.p25 < clean.stats.p25 - 12
    && foul.stats.dark - clean.stats.dark < foul.stats.mid - clean.stats.mid
    && foul.stats.mid - clean.stats.mid > 0.01,
    `open white ${clean.stats.p25.toFixed(0)} to ${foul.stats.p25.toFixed(0)}, `
    + `grey ${(100 * (foul.stats.mid - clean.stats.mid)).toFixed(1)}% up, black only `
    + `${(100 * (foul.stats.dark - clean.stats.dark)).toFixed(1)}% up, ink below 160 `
    + `${(100 * (foul.stats.deep - clean.stats.deep)).toFixed(2)}% up`);
  // Both frames, but this one is the claim: a clean pull's line is long and was written to
  // fit, whereas the tint is a new sentence nobody sized, and a two-line version of it took
  // 15 px off the bottom of the bar.
  check(`${tag}: and the tint says it in a line the lever can live under`,
    foul.bar <= foul.vh && clean.bar <= clean.vh, `${foul.bar} against a window ${foul.vh} tall`);
  check(`${tag}: the dirty form left its pages able to draw`, left.length === 0, left.join(' | '));
}

async function checkReading(page, viewport) {
  const tag = viewport.name;
  const m = await page.evaluate(() => {
    const luma = (c) => {
      const [r, g, b] = c.match(/[\d.]+/g).map(Number).map((v) => {
        const u = v / 255;
        return u <= 0.03928 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const probe = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const cs = getComputedStyle(el);
      let bg = cs.backgroundColor, node = el;
      while (node && /rgba\(0, 0, 0, 0\)|transparent/.test(bg)) {
        node = node.parentElement;
        if (node === null) return null;
        bg = getComputedStyle(node).backgroundColor;
      }
      const box = el.getBoundingClientRect();
      const width = box.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const ruler = document.createElement('span');
      ruler.style.font = cs.font;
      ruler.textContent = 'n'.repeat(10);
      document.body.appendChild(ruler);
      const ch = ruler.getBoundingClientRect().width / 10;
      ruler.remove();
      const [x, y] = [luma(cs.color), luma(bg)].sort((p, q) => q - p);
      return { ch: width / ch, contrast: (x + 0.05) / (y + 0.05) };
    };
    return { step: probe('.how ol li span'), foot: probe('#foot'), hint: probe('#bedHint') };
  });
  check(`${tag}: the instructions are set in a column an eye can carry`,
    m.step !== null && m.step.ch <= 80 && m.step.ch >= 24,
    m.step === null ? 'no instructions found' : `${m.step.ch.toFixed(0)} characters to a line`);
  // The numbers are the only thing that makes reading down a column and back across safe,
  // and they are typed by hand, so a split that leaves two 4s or skips one is exactly the
  // defect a reader never sees: they start where they meant to and the list has simply lied.
  // The count is a floor, not a pin -- nine moves today is not a contract -- but an empty
  // selection would satisfy `every` vacuously, so a list that stopped existing must fail.
  const numbers = await page.evaluate(
    () => [...document.querySelectorAll('.how ol li > i')].map((el) => Number(el.textContent.trim())),
  );
  check(`${tag}: every move is numbered once, in order`,
    numbers.length >= 8 && numbers.every((n, i) => n === i + 1), numbers.join(', '));
  check(`${tag}: and the small print clears a legible margin`,
    m.foot !== null && m.foot.contrast >= 4.5 && m.foot.ch <= 90,
    m.foot === null ? 'no footer found' : `${m.foot.contrast.toFixed(2)}:1 at ${m.foot.ch.toFixed(0)} characters`);
  // The line under the bed is read on every single pull, and it was set in the same grey as
  // the footer -- the grey that measured 4.54:1, four hundredths of a point over the floor
  // and against a panel rather than the page.
  check(`${tag}: and the line under the sheet is legible too`,
    m.hint !== null && m.hint.contrast >= 4.5,
    m.hint === null ? 'no line under the bed' : `${m.hint.contrast.toFixed(2)}:1`);
}

/**
 * The impression as something a visitor watches.
 *
 * The plate is the only motion in the app and it is the moment the press exists for, so it
 * carries two claims that can be settled from outside. One is geometry: the plate really
 * covers the paper while the press works, because a plate you could see through would show
 * the swap happening and lose the argument. The other is ordering: the sheet on the bed is
 * still the last print until the plate is over it, which is what lets a print arrive with
 * the light rather than appear under a shadow that is on its way somewhere else. That
 * ordering is what the old sweep got wrong -- it painted the new sheet at t=0 and then
 * walked a bar across it, so there was nothing to see happen.
 *
 * The phases are *held* at a point in their own animation rather than waited for in wall
 * clock. A screenshot of a 340 ms animation is a race; a paused animation is a fact.
 *
 * This runs after checkPull, which needs blank paper to notice ink on.
 */
/**
 * The plate, in flight -- and the order the press promises while it is there.
 *
 * The code says: the plate starts down; the transfer, the audit and the shop's price are
 * computed while it travels; the sheet is repainted only once the iron covers the bed; then
 * the light comes back on a printed sheet. That order used to be reversed -- the new print
 * went on at t=0 and a shadow was swept over it -- and every still of the finished page
 * looks the same either way, which is exactly why the stills could not catch it. So the
 * claims here are about *when*, not about whether anything appears:
 *
 *   - the plate is part-way down and still descending, and the dark is rising with it;
 *   - the sheet has not changed yet, at a point where the plate has not covered it;
 *   - the plate has reached the bed when its own animation is nearly spent, which is the
 *     animation and the press's timer agreeing rather than two clocks drifting;
 *   - and only after contact does the sheet differ.
 *
 * The pull is played at eight times its length, from the same custom properties that both
 * the CSS animation and `until()` read -- one source, so they cannot separate -- because a
 * 340 ms phase cannot be sampled between its phases from outside the page.
 */
async function checkPlateDescent(page, viewport) {
  const t = await page.evaluate(() => {
    const slow = {};
    for (const name of ['--platen-down', '--platen-dwell', '--platen-up']) {
      const v = Math.round(parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name))) * 8;
      document.documentElement.style.setProperty(name, `${v}ms`);
      slow[name.slice(9)] = v;
    }
    return slow;
  });
  const read = () => page.evaluate(() => {
    const m = new DOMMatrixReadOnly(getComputedStyle(document.getElementById('platen')).transform);
    return {
      y: Math.round(m.m42),
      dim: Math.round(parseFloat(getComputedStyle(document.getElementById('pladim')).opacity) * 100) / 100,
    };
  });
  // The sheet's own pixels, which is the only witness that has to be convinced.
  const seen = () => page.evaluate(() => {
    const c = document.getElementById('sheet');
    const d = c.getContext('2d', { willReadFrequently: true })
      .getImageData(0, 0, c.width, c.height).data;
    let h = 2166136261;
    for (let i = 0; i < d.length; i += 4) h = Math.imul(h ^ d[i + 1], 16776119);
    return h;
  });

  const before = await seen();
  const at = async (ms) => {
    const wait = ms - (Date.now() - clicked);
    if (wait > 0) await page.waitForTimeout(wait);
    return { ...(await read()), sheet: await seen() };
  };
  // The baseline is the moment after the press takes the click, not the moment before the
  // driver sent it: the round trip is tens of milliseconds of a 2,700 ms phase.
  await page.click('#pull');
  const clicked = Date.now();
  const early = await at(t.down * 0.35);
  // Sampled at 0.72 rather than later: the descent's easing is fast then settling, so the
  // plate is 27-33 px off the bed here and about 130 ms of jitter from the driver would be
  // needed to land it early and fail the claim below. The claim itself is the sheet's, and
  // it is the one worth the margin.
  const late = await at(t.down * 0.72);
  const landed = await at(t.down * 0.97);
  const contact = await at(t.down + t.dwell * 0.6);

  check(`${viewport.name}: the plate is descending while the press works`,
    early.y < -40 && late.y > early.y + 20 && late.y < -8,
    `plate travelled ${early.y} to ${late.y} of a ${t.down} ms descent`);
  check(`${viewport.name}: and the light goes out with it`,
    late.dim > early.dim + 0.05 && landed.dim >= 0.8,
    `dim ${early.dim} at a third, ${late.dim} at four fifths, ${landed.dim} at the bed`);
  // The claim the reorder bought, and the only one of the four that cannot be satisfied by
  // an animation running on its own: at 80% of the descent the iron has not covered the
  // bed yet, so nothing on the paper may have changed.
  check(`${viewport.name}: and the print waits for the iron`,
    late.sheet === before && early.sheet === before,
    late.sheet === before ? `sheet unchanged at ${late.y} px above the bed` : 'the sheet had already been repainted under a plate still in the air');
  check(`${viewport.name}: plate and press keep one clock`,
    Math.abs(landed.y) <= 6,
    `plate ${landed.y} px from home at 0.97 of its own animation`);
  check(`${viewport.name}: and arrives on a printed sheet`,
    contact.sheet !== before && Math.abs(contact.y) <= 3,
    contact.sheet === before ? 'the sheet never changed' : `print repainted under the plate, which sits ${contact.y} px from home`);

  // Leave the press on the speed everybody else measures it at.
  await page.evaluate(() => {
    for (const name of ['--platen-down', '--platen-dwell', '--platen-up']) {
      document.documentElement.style.removeProperty(name);
    }
  });
}

async function checkPlaten(page, viewport) {
  const tag = viewport.name;
  const setPhase = (phase, ms) => page.evaluate(([ph, t]) => {
    for (const el of [document.getElementById('platen'), document.getElementById('pladim')]) {
      el.classList.remove('down', 'up');
      for (const a of el.getAnimations()) a.cancel();
      if (ph === null) continue;
      void el.offsetWidth;
      el.classList.add(ph);
      for (const a of el.getAnimations()) { a.pause(); a.currentTime = t; }
    }
  }, [phase, ms]);
  /** How much of the paper the plate covers, and how opaque the plate is there. */
  const cover = () => page.evaluate(() => {
    const p = document.getElementById('platen').getBoundingClientRect();
    const sheet = document.getElementById('sheet').getBoundingClientRect();
    const across = Math.max(0, Math.min(p.right, sheet.right) - Math.max(p.left, sheet.left));
    const down = Math.max(0, Math.min(p.bottom, sheet.bottom) - Math.max(p.top, sheet.top));
    return {
      over: (across * down) / (sheet.width * sheet.height),
      opacity: Number(getComputedStyle(document.getElementById('platen')).opacity),
    };
  });
  const timing = await page.evaluate(() => {
    const v = (n) => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(n));
    return { down: v('--platen-down'), dwell: v('--platen-dwell'), up: v('--platen-up') };
  });
  check(`${tag}: the plate has three phases to move in`,
    [timing.down, timing.dwell, timing.up].every((n) => Number.isFinite(n) && n > 0),
    `${timing.down}/${timing.dwell}/${timing.up} ms`);

  await page.evaluate(() => window.handpress.pull());
  await setPhase('down', 0);
  const start = await cover();
  check(`${tag}: the plate starts clear of the bed`, start.over < 0.02,
    `${Math.round(start.over * 100)}% of the paper covered at 0 ms`);
  await setPhase('down', timing.down);
  const home = await cover();
  check(`${tag}: and by the bottom of its travel it hides the paper outright`,
    home.over > 0.98 && home.opacity > 0.99,
    `${Math.round(home.over * 100)}% covered, at opacity ${home.opacity}`);
  await setPhase(null, 0);

  // Ordering. A starved charge is set first so that the next pull is unmistakably paler: if
  // any part of it reached the bed before the plate did, this would see it.
  //
  // The moment is found by watching frames in the page rather than by waiting out here. Two
  // reasons, both learned the hard way. `evaluate` does not answer until the press has
  // finished computing, so a timer started from Node silently absorbs the compute and the
  // sample lands after the paint -- measured failing on Chromium and passing on Firefox at a
  // *later* offset. And the sheet could legitimately change later than the bottom of the
  // travel, on a forme that takes a while to print, so the claim worth asserting is not "it
  // changed at the contact" but "it never changed before the plate was over the paper".
  //
  // The skim reads every thousandth pixel, which is enough to notice a whole sheet changing
  // and cheap enough to do on every frame; the full statistics below are what decide that a
  // real print actually happened.
  await page.evaluate(() => window.handpress.setShop({ charge: 0.03 }));
  const before = await page.evaluate(canvasStats, 'sheet');
  const watch = await page.evaluate(async ({ down, dwell }) => {
    const el = document.getElementById('sheet');
    const ctx = el.getContext('2d', { willReadFrequently: true });
    const skim = () => {
      const d = ctx.getImageData(0, 0, el.width, el.height).data;
      let sum = 0;
      for (let i = 0; i < d.length; i += 4000) sum += d[i];
      return sum;
    };
    const start = skim();
    const cards0 = document.querySelectorAll('#shelves > *').length;
    const t0 = performance.now();
    window.handpress.pull();
    const compute = performance.now() - t0;
    // A second demand for a sheet a third of the way down, the way a visitor taps twice.
    // The guard at the top of pullImpression is what makes that safe, and the rack is how
    // an outside eye can tell whether it worked: two impressions would leave two cards.
    setTimeout(() => { window.handpress.pull(); }, Math.max(10, down / 3));
    let changed = null;
    let frames = 0;
    let held = false;
    // Wall clock from the demand to the button coming back, which is the animated pull's
    // own length: what the reduced-motion pull below is measured against.
    let elapsed = null;
    await new Promise((resolve) => {
      const tick = () => {
        frames++;
        if (changed === null && skim() !== start) {
          changed = performance.now() - t0;
          held = document.getElementById('pull').disabled;
        }
        if (changed !== null && !document.getElementById('pull').disabled) {
          elapsed = performance.now() - t0;
          return resolve();
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    return { changed, compute, frames, held, elapsed,
      sheets: document.querySelectorAll('#shelves > *').length - cards0 };
  }, timing);
  check(`${tag}: the sheet is ready before the plate lifts`, watch.compute < timing.down + timing.dwell,
    `${Math.round(watch.compute)} ms to print, ${timing.down} + ${timing.dwell} ms of plate down, ${watch.frames} frames drawn while it travelled`);
  check(`${tag}: nothing reaches the bed before the plate is over it`,
    watch.changed !== null && watch.changed >= timing.down - 8,
    watch.changed === null ? 'the sheet never changed'
      : `the sheet changed ${Math.round(watch.changed)} ms in, against a ${timing.down} ms descent`);

  await page.waitForFunction(() => !document.getElementById('pull').disabled, null, { timeout: 8000 });
  const after = await page.evaluate(canvasStats, 'sheet');
  check(`${tag}: the press will not take a second sheet mid-impression`,
    watch.sheets === 1 && watch.held === true,
    watch.sheets === 1 ? 'the pull was held, one card for two asks' : `${watch.sheets} cards for two asks`);
  check(`${tag}: and a print did arrive behind the plate`, after.mean > before.mean + 3,
    `mean ${before.mean.toFixed(2)} before the pull, ${after.mean.toFixed(2)} after`);

  // Reduced motion: the same pull, with nothing to watch and nothing to wait for.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const quick = await page.evaluate(async () => {
    const t0 = performance.now();
    await window.handpress.pull();
    return { ms: performance.now() - t0, plate: getComputedStyle(document.getElementById('platen')).opacity };
  });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  check(`${tag}: reduced motion pulls with no plate to watch`, quick.plate === '0',
    `plate at opacity ${quick.plate}`);
  // What reduced motion owes is the absence of a wait, not a duration. The bound here
  // until 2026-12-02 was half the animation, which quietly made the check a measurement
  // of how fast the press computes: it went red when the audit got dearer (see press.js),
  // over a print that was still arriving under the plate. Subtracting the animated pull
  // from this one does not work either -- measured today, the plate's 830 ms swallows the
  // 190 ms of work, so the two wall clocks differ by about the work rather than by the
  // travel, and no fraction of the total that survives a slow machine survives a fast one.
  // So the bound is on this pull alone, and it says the one thing that is true of it: the
  // plate's travel is not in it. Three quarters of the travel is clear daylight over the
  // 182-192 ms measured on all three viewports, and a pull that really did wait comes in
  // at the whole of it. What this check cannot see is work that grows towards the travel;
  // `the sheet is ready before the plate lifts` is the one watching that, and it reports
  // the number every run.
  check(`${tag}: and it waits for none of the plate's travel`,
    quick.ms < (timing.down + timing.dwell + timing.up) * 0.75,
    `${Math.round(quick.ms)} ms with motion off against ${Math.round(watch.elapsed)} ms with it on, `
    + `of which ${timing.down + timing.dwell + timing.up} ms is the plate's own travel`);

  // Leave the press fit to work with: this check exists to starve it deliberately.
  await page.evaluate(() => window.handpress.setShop({ charge: 0.55, wet: 0.35 }));
}

/**
 * Blank paper on the bed, by the gesture the shop itself uses.
 *
 * The day opens with a proof on the bench, so a check that wants to watch ink arrive on
 * paper -- rather than on top of a print, where the mean barely moves -- has to take that
 * sheet off first. Changing the make-up is the press's own way of doing it: it puts a
 * different piece of paper on the bed and says so, leaving the setting alone. Out and back
 * leaves the leaf the rest of this file assumes, and the claim that paper is what comes
 * back with it is made here, where it is true.
 */
async function layFreshPaper(page, tag) {
  const pick = (make) => page.evaluate((m) => {
    [...document.querySelectorAll('.stick [data-makeup]')].find((b) => b.dataset.makeup === m).click();
  }, make);
  await pick('folio');
  await page.waitForTimeout(150);
  await pick('leaf');
  await page.waitForTimeout(250);
  await page.evaluate(() => window.scrollTo(0, 0));
  const s = await page.evaluate(canvasStats, 'sheet');
  check(`${tag}: and the proof comes off the bed to leave paper`, s.dark < 0.01 && s.mean > 190,
    `${(s.dark * 100).toFixed(2)}% dark, mean ${s.mean.toFixed(0)}`);
}

async function checkPull(page, viewport) {
  const tag = viewport.name;
  await layFreshPaper(page, tag);
  const before = await page.evaluate(canvasStats, 'sheet');
  const l0 = await page.evaluate(layout);
  await page.evaluate(() => window.handpress.pull());
  await page.waitForTimeout(400);
  const after = await page.evaluate(canvasStats, 'sheet');
  const l1 = await page.evaluate(layout);
  const a = await page.evaluate(() => window.handpress.audit());

  // "Inked" is dark or middling rather than dark alone. How dark a printed line gets on
  // screen depends on how many samples the window gives it: a full page shown 320 px wide
  // has 4.7% of its pixels below 110 luma, the same page shown 155 px wide has 0.1%,
  // because the lines are anti-aliased into grey before they are ever black. The mean and
  // the fraction of the sheet that is no longer paper are claims about the print at any
  // scale; a fixed blackness threshold is a claim about the rasteriser.
  //
  // The floor on the mean is deliberately low and deliberately not "what the last fount
  // did". A sheet of this paper moves under 1 luma between repaints, so any drop of a few
  // is ink; how large the drop is belongs to the face -- the even, screen-cut serif this
  // page was set in took the mean down 20, EB Garamond takes it down 15, because a
  // garalde puts down less black per page and is the better book for it. That number is a
  // fact about the fount and not a property of the press, so it is not what is asserted.
  // What is asserted is that ten per cent of the sheet stopped being paper, and the
  // checks after this one are the ones that ask whether the ink that landed is black.
  check(`${tag}: pulling puts ink on the sheet`,
    after.mean < before.mean - 8 && inkedOf(after) > inkedOf(before) + 0.02,
    `mean ${before.mean.toFixed(0)} to ${after.mean.toFixed(0)}, ${(inkedOf(after) * 100).toFixed(1)}% of it inked`);
  check(`${tag}: the sheet says what happened, in words`,
    l1.verdict !== l0.verdict && /clean pull|short ink|foul|pale|set-off/i.test(l1.verdict), l1.verdict.slice(0, 60));
  check(`${tag}: the line under the bed agrees with the verdict`, /clean pull|short ink|foul work|pale|set-off/.test(l1.hint),
    l1.hint.slice(0, 60));
  check(`${tag}: the readout is measured off the print, not off the dials`,
    percent(l1.readout.landed) === Math.round(a.inked * 100)
    && percent(l1.readout.density) === Math.round(a.body * 100)
    && percent(l1.readout.silt) === Math.round(a.fouled * 100),
    `${l1.readout.landed.match(/\d+%/)} vs ${Math.round(a.inked * 100)}% audited`);
  check(`${tag}: the impression goes up on the rack`, l1.cards === l0.cards + 1, `${l0.cards} to ${l1.cards}`);
  // A card is the day's record of the sheet, so it has to be able to say which sheets failed.
  // The rack used to print the inked area for every one of them, which is the number behind
  // one fault out of five: measured on a rack of seven, a clean sheet and a sheet fouled at
  // ink 0.95 and damp 0.9 both read `12/14 - 100%` while the line above counted spoilt sheets
  // the pictures could not show. Each card now says the shop's word, and the figure that word
  // is counted from. For a clean sheet -- which is what this pull was -- that figure is the
  // same share the readout under the bed is holding up.
  const first = (await page.evaluate(rackCards))[0];
  check(`${tag}: the card says what the sheet is, in the readout's own figure`,
    first.word === 'clean' && percent(first.figure) === percent(l1.readout.landed),
    `"${first.word}" at ${first.figure} against ${l1.readout.landed}`);
  // The terms are worth reading before the first sheet and not afterwards: once the order is
  // under way the slot belongs to what the last pull did. The standing invitation to the
  // glass may still be in it, so what this watches is the height -- a sentence that costs a
  // line is not welcome however useful it is -- and the message prints whichever is there.

  const termsAfter = await page.evaluate(() => ({
    note: document.getElementById('slipNote').textContent,
    tall: Math.round(document.getElementById('slip').getBoundingClientRect().height),
  }));
  check(`${tag}: and the slip gives its height back once the order is under way`,
    termsAfter.tall <= 34, `"${termsAfter.note.slice(0, 40)}" at ${termsAfter.tall} px`);


  // Before the next sheet goes down: the press knows the one under it is still wet, and
  // says how long it has left. This is the only place that claim can live -- by the time
  // the ghost is on the paper the sheet is already spoiled -- and it is the advice a
  // printer would give, which is to wait. The seconds are the press's own clock.
  check(`${tag}: the line warns that the sheet below is wet, in seconds it can count down`,
    /the sheet below is wet \u2014 about \d+ s, or it marks this one/.test(l1.hint), l1.hint.slice(-70));

  // A second sheet on top of a wet one takes ink off it, always has. Two bars answer two
  // different questions and either one sends the sheet back: READABLE, where the ghost
  // reads as type, and FAULT.soiled, where the white has simply stopped being white.
  // Counting only the first -- which is what the grade did until 2026-12-02 -- let the
  // shop's own settings mirror a whole page across the margin (0.157 of black on open
  // paper, peaking at 0.168 under READABLE), darken the sheet by about eleven points of
  // luma, and still call the pull clean while the line under the bed described the ghost.
  const ghostBefore = after;
  await page.evaluate(() => window.handpress.pull());
  await page.waitForTimeout(350);
  const twice = await page.evaluate(layout);
  const ghostAfter = await page.evaluate(canvasStats, 'sheet');
  check(`${tag}: a ghost across the white is a fault, and both places say so`,
    /^set-off \u00b7/.test(twice.hint) && /Set-off\./.test(twice.verdict),
    `${twice.hint.slice(0, 50)} | ${twice.verdict.slice(0, 24)}`);
  check(`${tag}: and the ghost the line names is on the sheet as well`,
    ghostAfter.p25 < ghostBefore.p25 - 3,
    `the quarter-dark point went from ${ghostBefore.p25.toFixed(1)} to ${ghostAfter.p25.toFixed(1)}`);
  // The rack's copy of the same judgement. Both of the bounds a ghost is tested against
  // (`READABLE` for a ghost that reads as type, `FAULT.soiled` for one that simply greys the
  // white) are at or above the send-back line for soiled paper, so whatever the card picked,
  // a sheet it calls set-off has a figure past this number.
  const ghosted = (await page.evaluate(rackCards))[0];
  check(`${tag}: and the card on the rack calls it the same fault, past the bound`,
    ghosted.word === 'set-off' && percent(ghosted.figure) >= Math.round(FAULT.soiled * 100),
    `"${ghosted.word}" at ${ghosted.figure}, where the send-back line is ${Math.round(FAULT.soiled * 100)}%`);
  // The way out, measured: a thin predecessor still leaves a ghost past SEEABLE, so the
  // eye finds something and the line says what it is in brass, but under the send-back
  // line, so the sheet goes into the order. A fault with no cure is a lecture.
  await thinAhead(page);
  await rig(page, { ink: 0.55, pressure: 0.5, damp: 0.35 });
  await page.evaluate(() => window.handpress.pull());
  await page.waitForTimeout(350);
  const cured = await page.evaluate(layout);
  check(`${tag}: a thin film leaves a ghost the line names without sending the sheet back`,
    /clean pull/.test(cured.hint) && /set-off from the wet sheet below/.test(cured.hint),
    cured.hint.slice(0, 100));
  // The third tone, and the only one of the three the key under the rack has to explain in
  // words rather than by the word on the card: brass says the pull was sound and something
  // else marked it. Same colour as the key's amber chip, or the key is lying.
  const amber = (await page.evaluate(rackCards))[0];
  check(`${tag}: a clean sheet with a ghost on it is keyed in the rack's own amber`,
    amber.word === 'clean' && amber.tone === 'warn', `"${amber.word}" in ${amber.tone}`);
  // Heavy ink, only lightly dressed paper, and a body big enough that the film has
  // nowhere near enough travel to shut the counters: otherwise the sheet is fouled, and
  // a fouled sheet is reported as fouled -- correctly, and ahead of set-off in the
  // order -- which is what the first attempt at this claim measured instead.
  await page.evaluate(() => window.handpress.set({ size: 20 }));
  await rig(page, { ink: 0.95, pressure: 0.5, damp: 0.15 });
  await page.evaluate(() => window.handpress.pull());
  await page.waitForTimeout(300);
  await page.evaluate(() => window.handpress.pull());
  await page.waitForTimeout(350);
  const marked = await page.evaluate(layout);
  check(`${tag}: a ghost you can see is`, /set-off/.test(marked.hint), marked.hint.slice(0, 66));
  await page.evaluate(() => window.handpress.set({ size: 12 }));
  await rig(page, { ink: 0.55, pressure: 0.5, damp: 0.35 });

  // Every caption on show, not just the newest. A card's width used to be set by its own
  // text, which is how a rack came out 116 px and 109 px wide for two different sheets; a
  // caption that wraps costs the panel a line at 390 px, where the strip is the width of the
  // screen already. One line, inside its own mount, on every card, in every window here.
  const all = await page.evaluate(rackCards);
  check(`${tag}: every card is one line inside its own mount`,
    all.length > 1 && all.every((c) => c.lines === 1 && c.escapes <= 0),
    `${all.length} cards, ${Math.max(...all.map((c) => c.lines))} lines, widest ${Math.max(...all.map((c) => c.escapes))} px past the edge`);

  // And the rack is a control rather than a wall of pictures. A tap has put a borrowed sheet
  // back on the bed since the first rack; a keyboard could not reach the rack at all, because
  // a card was a div with a listener on it. Enter two sheets down has to put *that* sheet on
  // the bed and have the bed say the word the card said -- the agreement above, read from the
  // other end, and through the key rather than the finger.
  await page.evaluate(() => document.activeElement?.blur());
  let hops = 0;
  let seen = 0;
  let picked = null;
  while (hops < 60 && picked === null) {
    await page.keyboard.press('Tab');
    hops++;
    const focused = await page.evaluate(() => {
      const a = document.activeElement;
      if (a === null || !a.classList.contains('card')) return null;
      return { word: a.querySelector('.tag').textContent, label: a.getAttribute('aria-label') };
    });
    if (focused === null) continue;
    seen++;
    // The second card the keyboard reaches, so that the bed cannot pass by merely still
    // showing whatever the last pull left there.
    if (seen === 2) picked = focused;
  }
  check(`${tag}: a keyboard can reach the drying rack`, seen >= 2, `${seen} cards in ${hops} tabs`);
  if (picked !== null) {
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    // The verdict rather than the line under the paper. The line has its own true thing to
    // say about a borrowed sheet -- that it came off other settings than the dials are now
    // showing, which it says instead of grading the sheet -- and the verdict is where the
    // press judges the paper itself, sheet by sheet, whoever pulled it.
    // Which sheet the press now judges, twice over: the rack marks the card it has put on
    // the bed, and the verdict -- not the line under the paper, which has its own true thing
    // to say about a borrowed sheet -- names the fault the card names.
    const shown = await page.evaluate(() => ({
      current: (document.querySelector('#shelves .card[aria-current=true]') ?? null) === null
        ? null : document.querySelector('#shelves .card[aria-current=true]').getAttribute('aria-label'),
      verdict: document.getElementById('verdict').textContent.toLowerCase(),
    }));
    check(`${tag}: Enter on a card puts that sheet on the bed, and the verdict says its word`,
      shown.current === picked.label && shown.verdict.includes(picked.word),
      `${shown.current === picked.label ? 'that sheet' : 'a different sheet'} on the bed; "${picked.word}" against "${shown.verdict.slice(0, 38)}"`);
  }
  return { after, a };
}

async function checkInk(page, viewport) {
  const tag = viewport.name;
  await rig(page, { ink: 0.55, pressure: 0.5, damp: 0.35 });
  await page.evaluate(() => window.handpress.pull());
  await page.waitForTimeout(300);
  const good = await page.evaluate(() => window.handpress.audit());
  await rig(page, { ink: 0.1, pressure: 0.45, damp: 0.2 });
  await page.evaluate(() => window.handpress.pull());
  await page.waitForTimeout(300);
  const short = await page.evaluate(() => window.handpress.audit());
  check(`${tag}: short ink leaves most of the type off the sheet`,
    short.inked < good.inked - 0.15, `${(good.inked * 100).toFixed(0)}% then ${(short.inked * 100).toFixed(0)}%`);
  check(`${tag}: and it is called short ink`, /short ink/i.test(await page.evaluate(() => document.getElementById('bedHint').textContent)));

  // How black the page is has to be a ratio against the paper, not a level, and this is
  // the failure that decided it. Measured on the shipped face on 2026-12-01: with the
  // balls at a third of their ink, a page set at 12 point fell under the fault's bar and
  // a page set at 14 did not, at the same charge and the same deposit, because a bigger
  // face covers more samples with the same film and a level does not notice. The number
  // the visitor watches was flattering the sheet as the type grew.
  const sizeOf = await page.evaluate(() => window.handpress.state.size);
  const blackAt = async (size) => {
    await rig(page, { ink: 0.04, pressure: 0.5, damp: 0.35, size });
    await page.evaluate(() => window.handpress.pull());
    await page.waitForTimeout(300);
    return (await page.evaluate(() => window.handpress.audit())).contrast;
  };
  const starved = { small: await blackAt(7), book: await blackAt(12), display: await blackAt(20) };
  check(`${tag}: a starving film prints grey however big the type is`,
    starved.small < 4.5 && starved.book < 4.5 && starved.display < 4.5,
    `7 pt ${starved.small.toFixed(1)}:1, 12 pt ${starved.book.toFixed(1)}:1, 20 pt ${starved.display.toFixed(1)}:1`);
  const chargedAt = async (size) => {
    await rig(page, { ink: 0.9, pressure: 0.5, damp: 0.35, size });
    await page.evaluate(() => window.handpress.pull());
    await page.waitForTimeout(300);
    return (await page.evaluate(() => window.handpress.audit())).contrast;
  };
  const charged = { book: await chargedAt(12), display: await chargedAt(20) };
  check(`${tag}: and a charged one prints black at both ends of the size range`,
    charged.book > 4.5 && charged.display > 4.5,
    `12 pt ${charged.book.toFixed(1)}:1, 20 pt ${charged.display.toFixed(1)}:1`);
  await rig(page, { ink: 0.55, pressure: 0.5, damp: 0.35, size: sizeOf });

  await rig(page, { ink: 0.95, pressure: 0.9, damp: 0.9 });
  await page.evaluate(() => window.handpress.pull());
  await page.waitForTimeout(300);
  const foul = await page.evaluate(() => window.handpress.audit());
  check(`${tag}: over-ink closes the whites the type shuts in`, foul.fouled > 0.3,
    `${(foul.fouled * 100).toFixed(0)}% of counters fouled`);
  await rig(page, { ink: 0.55, pressure: 0.5, damp: 0.35 });
}

/**
 * Making a sheet up, on the page rather than in the model.
 *
 * `tests/impose.test.mjs` proves the fold is right; these claims are about whether the
 * page *does* the fold: that the forme on the bed carries the pages it should, that
 * turning the sheet is a thing a visitor can do with the arrows they already know, that
 * folding only becomes possible once both sides have been printed, and that a bigger
 * forme costs more ink -- which is the one consequence of imposition a printer would
 * feel in the hand.
 */
/**
 * The shortest work that can carry every claim in `checkImpose`.
 *
 * Seventeen folios is two full quarto sheets and one page of a third -- so the copy runs
 * into a new gathering -- and it is also enough to fill an octavo's first forme, whose
 * eighth cell is folio 15.
 */
const BOOK_PAGES = 17;

async function checkImpose(page, viewport) {
  const tag = viewport.name;
  const sheetPlan = () => page.evaluate(() => window.handpress.sheet());
  const choose = (m) => page.evaluate((k) => {
    document.querySelector(`#makeUp button[data-makeup="${k}"]`).click();
  }, m);

  // A made-up chase holds more copy than the default excerpt, and a press given two pages
  // of an octavo's sixteen prints fourteen cells of blank paper. That is the press
  // behaving correctly -- but it would make every claim below about the *sheet* a claim
  // about emptiness. So these checks run on the press's own notes, repeated until the
  // work is a book: at least seventeen folios, which is the shortest copy that both
  // fills an octavo's chase and runs into a third gathering.
  //
  // How many pages a length of copy runs to is a property of the fount's metrics, which
  // are not this file's business -- so the copy is repeated until the count is true
  // rather than assumed to be one, and the count itself is checked below. A version of
  // this file that hardcoded "doubled notes run to seventeen" went red the week the
  // sheet changed face, which is a change-detector test saying nothing about the press.
  // The notes go in through the chip, because that is what a visitor presses, and the
  // original copy comes back at the end.
  const firstCopy = await page.evaluate(() => {
    const text = document.getElementById('copy').value;
    [...document.querySelectorAll('#presets button')].find((b) => b.textContent.includes('A printer')).click();
    return text;
  });
  await page.waitForTimeout(250);
  const notes = await page.evaluate(() => document.getElementById('copy').value);
  let bookPages = 0;
  let repeated = notes;
  for (let n = 0; n < 12 && bookPages < BOOK_PAGES; n++) {
    await page.evaluate((text) => window.handpress.set({ text }), repeated);
    await page.waitForTimeout(300);
    bookPages = await page.evaluate(() => window.handpress.sheet().book);
    repeated = `${repeated}\n\n${notes}`;
  }
  check(`${tag}: the copy these checks print on is long enough to be a book`,
    bookPages >= BOOK_PAGES, `${bookPages} pages, wanted ${BOOK_PAGES}`);

  /**
   * Turn leaves until the reader stands on face `to` (0-based), and wait for the bed to
   * have *painted* the leaf before answering.
   *
   * A fixed pause is not a wait here: stepping into a gathering that is not on the press
   * re-prints that forme from the recipe of the pull that made it, which is a second of the
   * press's own work. Sampled too early, the canvas still holds the leaf from before the
   * turn, and a claim about two pages of the copy compares one page with itself -- which is
   * exactly how this file first missed that the copy was not being drawn at all.
   */
  const stepTo = async (to) => {
    const painted = () => page.evaluate(() => window.handpress.counters.bed);
    for (let guard = 0; guard < 40; guard++) {
      const on = await reader();
      if (on.faces.includes(to)) return to;
      const id = to > on.faces[on.faces.length - 1] ? 'nextPage' : 'prevPage';
      if (await page.evaluate((x) => document.getElementById(x).disabled, id)) break;
      const before = await painted();
      await page.click(`#${id}`);
      for (let w = 0; w < 50; w++) {
        await page.waitForTimeout(60);
        if (await painted() > before) break;
      }
    }
    return (await reader()).faces.at(-1);
  };

  /**
   * What the bed is showing, in the reader's terms: which leaves of the work, and whether it
   * is showing them as an opening of two or as a single leaf.
   *
   * Every claim about the copy asks this instead of assuming a layout, because the layout is a
   * decision about the window. A phone is entitled to one page and a desktop to two, and the
   * facts they are asked about -- which page is under the eye, which leaf faces it -- hold in
   * both. The one claim that may not be conditional is the one about which layout won, and
   * that is made against the viewport directly below.
   */
  const reader = () => page.evaluate(() => {
    const c = window.handpress.copy();
    return {
      spread: c.opening !== null,
      opening: c.opening,
      faces: c.shown.map((n) => n - 1),
      pages: c.shown,
      view: c.view,
    };
  });

  const work = await sheetPlan();
  const pages = work.book;
  const quires = Math.ceil(pages / 8);
  const word = (n) => `${n} page${n === 1 ? '' : 's'}`;
  const lastFolio = (quires - 1) * 8 + 1;
  const lastBlanks = quires * 8 - pages;

  const chips = await page.evaluate(() => [...document.querySelectorAll('#makeUp button')]
    .map((b) => b.getBoundingClientRect().height));
  check(`${tag}: the make-up is four choices, each big enough for a thumb`,
    chips.length === 4 && chips.every((h) => h >= 40), chips.join('/'));

  await choose('quarto');
  await page.waitForTimeout(200);
  const q = await sheetPlan();
  const numbers = (i) => q.plan[i].map((x) => x.number).sort((a, b) => a - b).join(',');
  check(`${tag}: a quarter sheet's formes are the ones the trade uses`,
    numbers(0) === '2,3,6,7' && numbers(1) === '1,4,5,8', `${numbers(0)} | ${numbers(1)}`);
  check(`${tag}: and half of each forme is set half round, because the fold has to bring it up`,
    q.plan.every((side) => side.filter((x) => x.turn === 180).length === side.length / 2),
    q.plan.map((side) => side.filter((x) => x.turn === 180).length).join('/'));

  const label0 = (await page.evaluate(layout)).pager;
  check(`${tag}: the bed says which forme is on the press, and what is on it`,
    /forme 1 of 2 . pages 2, 3, 6, 7/.test(label0), label0);
  const fit0 = await page.evaluate(() => document.getElementById('makeUpNote').textContent);
  check(`${tag}: and the note counts the sheets the copy needs, naming this one's folios`,
    fit0.includes(`runs to ${word(pages)}, which is ${quires} sheets: this one carries pages 1 to 8`), fit0);

  // A folio stretches the bed sideways: two leaves of type side by side is a wider
  // sheet than a leaf, and the bed has to show that rather than pretend otherwise.
  await choose('folio');
  await page.waitForTimeout(200);
  const wide = await page.evaluate(() => {
    const r = document.getElementById('sheet').getBoundingClientRect();
    return { w: Math.round(r.width), h: Math.round(r.height) };
  });
  check(`${tag}: a folio sheet is wider on the bed than it is tall, because it is`,
    wide.w > wide.h, `${wide.w}x${wide.h}`);

  // The short wide screen pins the pull to the bottom of the window, and a made-up sheet
  // is a different shape from a leaf -- twice as wide, or twice as wide and twice as
  // tall -- so the pin is checked against each of them rather than assumed to hold.
  if (viewport.height < 500) {
    for (const m of ['folio', 'octavo']) {
      await choose(m);
      await page.waitForTimeout(200);
      const g = await page.evaluate(layout);
      check(`${tag}: a ${m} sheet keeps clear of the pinned pull bar`, !overlaps(g.pull, g.sheet),
        `bar ${Math.round(g.pull.y0)}-${Math.round(g.pull.y1)}, paper to ${Math.round(g.sheet.y1)}`);
    }
  }

  // One impression, from a charge both cases start with, and the shop left behind it.
  const pullOnce = async () => {
    await page.evaluate(() => window.handpress.setShop({ charge: 0.85 }));
    await page.evaluate(() => window.handpress.pull());
    await page.waitForTimeout(120);
    return page.evaluate(() => window.handpress.shop().charge);
  };
  const foldState = () => page.evaluate(() => ({
    disabled: document.getElementById('fold').disabled,
    foldable: window.handpress.sheet().foldable,
  }));

  // Ink is spent on the surface of type that meets the balls, so a bigger sheet empties
  // them faster -- until it meets the other law, which is that a single pull can only
  // lift so much film off the leather. Both are measured here from the same charge, one
  // pull each, and the two together are what the shape of a day at the press is made of.
  await choose('leaf');
  await page.waitForTimeout(150);
  const leafLeft = await pullOnce();
  await choose('folio');
  await page.waitForTimeout(150);
  const folioLeft = await pullOnce();
  await choose('quarto');
  await page.waitForTimeout(150);
  const quartoLeft = await pullOnce();
  await choose('octavo');
  await page.waitForTimeout(150);
  const octavoLeft = await pullOnce();
  const drops = [leafLeft, folioLeft, quartoLeft, octavoLeft];
  check(`${tag}: a made-up sheet drinks the balls drier than a single leaf, never shallower`,
    folioLeft < leafLeft - 0.02 && drops.every((v, i) => i === 0 || v <= drops[i - 1] + 1e-12),
    drops.map((v) => v.toFixed(3)).join(' > '));
  const octavoForme = (await sheetPlan()).printed[0];
  check(`${tag}: an octavo forme lays eight leaves of type on the balls at once`,
    octavoForme !== null && octavoForme.pages.length === 8, JSON.stringify(octavoForme && octavoForme.pages));
  check(`${tag}: and eight leaves cannot take more out of one pull than four can, because one pull has a ceiling`,
    Math.abs(octavoLeft - quartoLeft) < 1e-12 && octavoLeft > 0.85 * 0.6,
    `octavo ${octavoLeft.toFixed(3)} against quarto ${quartoLeft.toFixed(3)}, from 0.85`);

  // Choosing a make-up clears the sheet, so nothing printed above counts towards folding.
  await choose('quarto');
  await page.waitForTimeout(150);
  const before = await foldState();

  // One side, then the other: a quarter sheet is not a book until both have been pulled.
  await page.evaluate(() => window.handpress.pull());
  await page.waitForTimeout(400);
  await page.click('#nextPage');
  await page.waitForTimeout(120);
  await page.evaluate(() => window.handpress.pull());
  await page.waitForTimeout(400);
  const printed = (await sheetPlan()).printed;
  check(`${tag}: a forme prints every page that is on it, and both sides of the sheet get printed`,
    printed.length === 2 && printed[0] !== null && printed[1] !== null
    && printed[0].pages.length === 4 && printed[1].pages.length === 4,
    JSON.stringify(printed.map((f) => f && f.pages.length)));

  // The bed is a picture of the forme the pager names, not of whatever came off the press
  // last. Both sides are inked here, so looking at the first one again has to be a
  // different picture from the second: pooled scratch made every forme of a make-up one
  // canvas, and the press then showed a side of the sheet it had not printed.
  const sideB = await page.evaluate(canvasStats, 'sheet');
  await page.click('#prevPage');
  await page.waitForTimeout(250);
  const sideA = await page.evaluate(canvasStats, 'sheet');
  await page.click('#nextPage');
  await page.waitForTimeout(200);
  // The mean is the statistic that survives a small bed: on a phone in landscape the
  // sheet is not much wider than the page's own margins, and 12 pt type anti-aliases to
  // grey that never reaches the dark threshold at all. Two formes of one make-up differ by
  // about two points of mean here; a shared canvas made the difference exactly nought.
  check(`${tag}: the bed is the forme the pager names, not the last one pulled`,
    Math.abs(sideA.mean - sideB.mean) > 0.5,
    `forme 1 mean ${sideA.mean.toFixed(2)} against forme 2 mean ${sideB.mean.toFixed(2)}`);

  const after = await foldState();
  const foldBox = await page.evaluate(() => {
    const r = document.getElementById('fold').getBoundingClientRect();
    return { w: Math.round(r.width), h: Math.round(r.height) };
  });
  check(`${tag}: and folding is a control a thumb can hit`, foldBox.h >= 40, `${foldBox.w}x${foldBox.h}`);
  check(`${tag}: folding waits until both formes have been printed`,
    before.disabled === true && before.foldable === false && after.disabled === false
    && after.foldable === true, `${before.disabled} then ${after.disabled}`);

  await page.click('#fold');
  await page.waitForTimeout(250);
  const folded = await page.evaluate(layout);
  const book = await sheetPlan();
  const open0 = await reader();
  check(`${tag}: folded, the bed reads a book rather than a sheet`,
    book.folded === true && folded.pager === `the copy \u00b7 page 1 of ${book.book} \u00b7 sheet 1 of ${book.sheets}`
    && book.book > 8, folded.pager);
  // Two pages side by side is a decision about the window, so the window is what answers for
  // it: nothing else in this file would notice the opening silently switching itself off.
  // The expectation belongs to the window rather than to a formula here, because the press
  // decides it from the width the stylesheet gave the bench (two faces of 230 px, under a
  // 620 px height) and a second copy of that arithmetic in this file could not see the
  // stylesheet change -- which is what it needs to catch. So each window above states its
  // own answer, and a window added without one fails rather than drifting.
  //
  // Measured 2026-12-03, both ends agreeing: the book opens at 1280 x 800 and at 1024 x 768
  // -- the narrower one only because the `1000-1199` band gives the press the window instead
  // of the two panels -- and keeps a single leaf on a phone either way round.
  const spreadWindow = viewport.spread;
  check(`${tag}: ${spreadWindow === true ? 'a wide bed opens the copy on two facing pages' : 'a short or narrow bed keeps the copy to one leaf'}`,
    spreadWindow !== undefined && open0.spread === spreadWindow,
    `${open0.pages.join('+')} on ${viewport.width}x${viewport.height}, expectation ${String(spreadWindow)}`);
  await page.click('#nextPage');
  await page.waitForTimeout(200);
  const turned = await page.evaluate(layout);
  const open1 = await reader();
  check(`${tag}: an arrow brings on the next page of the work and leaves the one you were on`,
    open1.pages.includes(open0.pages.at(-1) + 1) && !open1.pages.includes(open0.pages.at(-1)),
    `${open0.pages.join('+')} \u2192 ${open1.pages.join('+')}`);
  check(`${tag}: and the line under the bed names every page it is speaking for`,
    open1.pages.every((n) => new RegExp(`(^|[^0-9])${n}([^0-9]|$)`).test(turned.hint)),
    `${open1.pages.join('+')} \u00b7 ${turned.hint.slice(0, 64)}`);
  const bookBox = await page.evaluate(() => {
    const r = document.getElementById('sheet').getBoundingClientRect();
    return { w: Math.round(r.width), h: Math.round(r.height) };
  });
  // The same row, in the state that used to break it: the copy's label is three times the
  // length of a leaf's, and the fold button is a second verb. The check above asks the press
  // for the whole sentence rather than reading the words off the row, which on a narrow
  // window is a shorter fact by design -- so the two together still say the row is one line
  // *and* the page still knows which sheet it is on.
  const rowBook = await barRow(page);
  check(`${tag}: and opening the book does not put that row on to a second line`,
    rowBook.h <= 46 && rowBook.spill <= 1,
    `${rowBook.h} px tall, ${rowBook.spill} px outside it, ${open1.spread ? 'two' : 'one'} pages open`);
  check(`${tag}: the copy is the size of ${open1.spread ? 'two leaves side by side' : 'a leaf'}, never of a sheet`,
    open1.spread ? bookBox.w > bookBox.h && bookBox.w < bookBox.h * 2.2 : bookBox.h > bookBox.w,
    `${bookBox.w}x${bookBox.h}`);

  // Which edge of a leaf is the spine follows the folio, and the picture has to say so:
  // the gutter darkens the bound edge and the fore-edge of the gathered sheets shows on
  // the other. It is a shadow outside the canvas rather than ink inside it, so it is read
  // off the element -- the only way a class that never got applied could be caught.
  const gutter = () => page.evaluate(() => {
    // One shadow per comma outside parentheses, and the gutter is the only inset one. The
    // keyword's place in the string is not portable -- Chromium writes it last, Firefox
    // first -- so the length is taken from the shadow rather than from the keyword.
    const list = getComputedStyle(document.getElementById('sheet')).boxShadow.split(/,(?![^(]*\))/);
    for (const shadow of list) {
      if (!shadow.includes('inset')) continue;
      const len = shadow.match(/(-?[\d.]+)px/);
      return len === null ? null : Number(len[1]);
    }
    return null;
  });
  if (open1.spread) {
    // An opening has no bound edge on either side of the leaf under the eye, because its
    // gutter is in the middle and it is painted into the paper: the two leaves are stitched
    // there, and each one's inner margin falls into the hollow. Measured as three vertical
    // strips -- the middle of the bed against the middle of each page, where the ink on the
    // pages is noise the fold dwarfs (a printed page averages 225 luma against the fold's
    // 80, so a factor of ten separates a painted gutter from a missing one).
    const shade = await page.evaluate(() => {
      const c = document.getElementById('sheet');
      const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data;
      const strip = (from, to) => {
        let sum = 0, n = 0;
        for (let y = 0; y < c.height; y++) {
          for (let x = Math.round(c.width * from); x < Math.round(c.width * to); x++) {
            const i = (y * c.width + x) * 4;
            sum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; n += 1;
          }
        }
        return sum / n;
      };
      return { left: strip(0.18, 0.3), mid: strip(0.485, 0.515), right: strip(0.7, 0.82) };
    });
    check(`${tag}: the fold between the two pages is painted into the paper, and darker than either page`,
      shade.mid < shade.left * 0.6 && shade.mid < shade.right * 0.6,
      `fold ${shade.mid.toFixed(0)} against ${shade.left.toFixed(0)} and ${shade.right.toFixed(0)} luma`);
    const slivers = await page.evaluate(() => getComputedStyle(document.getElementById('sheet')).boxShadow
      .split(/,(?![^(]*\))/)
      .map((sh) => Number((sh.match(/(-?[\d.]+)px/) ?? [0, '0'])[1])));
    check(`${tag}: and the rest of the copy shows under both fore-edges of an opening`,
      slivers.some((x) => x > 0) && slivers.some((x) => x < 0), slivers.join('/'));
  } else {
    const versoGutter = await gutter();
    await page.click('#prevPage');
    await page.waitForTimeout(250);
    const rectoGutter = await gutter();
    check(`${tag}: the gutter is on the bound side of the leaf, and it follows the folio`,
      rectoGutter !== null && rectoGutter > 0 && versoGutter !== null && versoGutter < 0
      && Math.abs(rectoGutter) === Math.abs(versoGutter),
      `inset ${rectoGutter}px on the front of the leaf, ${versoGutter}px on the back`);
    check(`${tag}: and a single leaf says which side of it you are on`,
      /front of a leaf|back of the same leaf/.test((await page.evaluate(layout)).hint),
      (await page.evaluate(layout)).hint.slice(0, 60));
    await page.click('#nextPage');
    await page.waitForTimeout(200);
  }

  // A quire is not a book. The reading used to stop at the eighth leaf, because that is
  // where the sheet under the platen stops, and the line beneath it had to explain where
  // the rest of the work was -- a wall in an app about books. The copy is the work, so the
  // arrow reads on into the second gathering, which has never been near the press, and
  // what it finds there is paper: the day's work measured against the work itself.
  await stepTo(pages - 1);
  const lastLeaf = await page.evaluate(layout);
  const lastOpen = await reader();
  check(`${tag}: the copy reads on past the quire, to the last folio the work runs to`,
    lastOpen.pages.includes(pages)
    && lastLeaf.pager.includes(`of ${pages} \u00b7 sheet ${quires} of ${quires}`), lastLeaf.pager);
  // A work that ends on an even folio ends on the back of a leaf, with nothing to face it.
  // Rounding the last opening down to a recto would hide that page, and only a copy with an
  // even folio can tell you.
  check(`${tag}: ${pages % 2 === 0 ? 'a work that ends on a verso ends on that verso, alone' : 'a work that ends on a recto ends facing the reader'}`,
    lastOpen.pages.includes(pages), `${pages} pages, bed on ${lastOpen.pages.join('+')}`);
  check(`${tag}: and the arrow stops where the copy ends, not where the quire does`,
    await page.evaluate(() => document.getElementById('nextPage').disabled), 'arrow still live');

  await stepTo(8);
  const blankFolio = await page.evaluate(layout);
  const blankOpen = await reader();
  // The paper of page 9, measured on its own side of the bed: an opening shares the canvas
  // with the printed leaf next to it, and a statistic over both would be about the opening.
  const half = blankOpen.pages.length > 1 ? { id: 'sheet', from: 0.55, to: 1 } : 'sheet';
  const blankPixels = await page.evaluate(canvasStats, half);
  check(`${tag}: a folio of a sheet nobody has pulled is paper in the copy, and names the forme it wants`,
    blankOpen.pages.includes(9)
    && blankFolio.pager.includes(`sheet 2 of ${quires} \u00b7 ${blankOpen.pages.length > 1 ? 'one page blank' : 'not printed'}`)
    && /forme 2 of sheet 2 has never been pulled/.test(blankFolio.hint)
    && blankPixels.dark < 0.01 && blankPixels.mean > 190,
    `${blankFolio.pager} | ${blankFolio.hint.slice(0, 58)} | ${(blankPixels.dark * 100).toFixed(2)}% dark`);
  check(`${tag}: and a blank folio has nothing to measure, so the four numbers are dashes`,
    blankFolio.readout.landed.trim() === '\u2014', blankFolio.readout.landed);

  // More than one sheet. Open the quire flat, step on, and the second sheet is the same
  // fold carrying the next eight folios: a press that has run out of copy and a press
  // that is halfway through a book are not the same situation, and the bed has to know
  // which one it is showing.
  await page.click('#fold');
  await page.waitForTimeout(200);
  await page.click('#nextPage');
  await page.waitForTimeout(250);
  const nextQuire = await page.evaluate(layout);
  const moved = await sheetPlan();
  // The forme pattern comes from the first sheet, which the press has already told us:
  // the second gathering is that same arrangement with a sheet's worth of folios added.
  const nextFolios = q.plan[0].map((x) => x.number + 8).sort((a, b) => a - b).join(', ');
  check(`${tag}: one more arrow starts the next quire, carrying the next eight folios`,
    new RegExp(`sheet 2 of ${quires} . forme 1 of 2 . pages ${nextFolios}`).test(nextQuire.pager), nextQuire.pager);
  const second = moved.plan.map((side) => side.map((x) => x.number).sort((a, b) => a - b).join(','));
  const movedOn = q.plan.map((side) => side.map((x) => x.number + 8).sort((a, b) => a - b).join(','));
  check(`${tag}: the second sheet is the first sheet's fold with every folio moved on by eight`,
    second.join(' | ') === movedOn.join(' | '), `${second.join(' | ')} against ${movedOn.join(' | ')}`);
  check(`${tag}: and a quire nobody has printed cannot be folded`,
    (await foldState()).disabled === true && moved.printed.every((f) => f === null),
    JSON.stringify(moved.printed));

  /*
   * The same row again, in the state that makes it the longest it ever gets: a label
   * naming the sheet, the forme and four folios, with `fold it` and `lift the sheet` both
   * standing on it. The two checks above read the row in a leaf's state and in the copy's,
   * and a second verb was added to this one without anybody measuring it -- the figure for
   * the next gathering came out of `tools/capture-card.mjs` with the row on two lines at
   * 1280, which is 40 px off the paper and inside the frame where a screenshot can be looked
   * at. Assertions had been measuring a state that did not have the problem.
   */
  const rowQuire = await barRow(page);
  check(`${tag}: and the longest label the press can print keeps that row on one line, with every verb on it`,
    rowQuire.h <= 46 && rowQuire.spill <= 1,
    `${rowQuire.h} px tall, ${rowQuire.spill} px outside it, "${nextQuire.pager}"`);

  // The rack keeps every forme, but the day is told in paper: two formes of one quarter
  // sheet are one sheet, and a line that counted the pulls would overstate what left the
  // shop. So the formes have to be named, and the two counts have to add up separately.
  const day = await page.evaluate(layout);
  const daySheets = Number(day.day.match(/Today: (\d+) sheets?/)[1]);
  const dayFormes = day.day.match(/, (\d+) formes/);
  check(`${tag}: the day counts sheets of paper, and names the formes they were pulled as`,
    daySheets < day.cards && dayFormes !== null && Number(dayFormes[1]) === day.cards
    && tallied(day.day) === daySheets, `${day.day.trim()} against ${day.cards} cards`);

  const freshQuire = await page.evaluate(canvasStats, 'sheet');
  check(`${tag}: a sheet nobody has printed is paper, not the last thing the press printed`,
    freshQuire.dark < 0.01 && freshQuire.mean > 190, `${(freshQuire.dark * 100).toFixed(2)}% dark`);

  // Step on to the other side of a sheet nobody has printed, then back. A fresh quire has
  // no measurement to make, and an arrow inside it must not strand the readout on one.
  await page.click('#nextPage');
  await page.waitForTimeout(150);
  const unprinted = await page.evaluate(() => ({
    pager: window.handpress.pager(),
    landed: document.getElementById('rLanded').textContent.trim(),
  }));
  await page.click('#prevPage');
  await page.waitForTimeout(150);
  check(`${tag}: an unprinted forme has nothing to measure, so the readout is dashes`,
    new RegExp(`sheet 2 of ${quires} . forme 2 of 2`).test(unprinted.pager) && unprinted.landed === '\u2014',
    `${unprinted.pager} | ${unprinted.landed}`);
  await page.evaluate(() => window.handpress.pull());
  await page.waitForTimeout(700);
  const quire2 = (await sheetPlan()).printed[0];
  check(`${tag}: the second sheet prints its own four pages, not the first four again`,
    quire2 !== null && [...quire2.pages].sort((a, b) => a - b).join(',') === '10,11,14,15',
    JSON.stringify(quire2 && quire2.pages));

  // The last pull left the press short of ink, which is the state a working shop is in
  // half the day. Pull this forme again with the balls nearly dry and the copy has to show
  // two different pages: the one that was pulled in true, and the one that was not. That
  // is only possible if a folio is re-printed from the recipe its own pull left behind,
  // which is the claim the copy exists to make -- and the reason the shop's drift is worth
  // tending rather than merely watched.
  const shopTrue = await page.evaluate(() => window.handpress.shop());
  await page.evaluate(() => window.handpress.setShop({ charge: 0.05 }));
  await page.evaluate(() => window.handpress.pull());
  await page.waitForTimeout(700);
  // The other side of the same sheet, also on the dry ink: a sheet has to be whole before
  // it can be folded, and this is the shop's own rule rather than a courtesy to the test.
  await page.click('#nextPage');
  await page.waitForTimeout(200);
  await page.evaluate(() => window.handpress.pull());
  await page.waitForTimeout(700);
  await page.click('#fold');
  await page.waitForTimeout(400);
  await stepTo(9);
  const dryPull = await page.evaluate(() => window.handpress.copy().view);
  const dryOpen = await reader();
  const dryLeaf = await page.evaluate(layout);
  const dryPixels = await page.evaluate(canvasStats, 'sheet');
  // The one fact an opening can show that a leaf never can: the two pages facing each other
  // at the end of a gathering were printed on two different sheets of paper, and stitched
  // there. Both sides of this seam have ink by now, so the line is free to say it.
  await stepTo(7);
  const seam = await reader();
  const seamHint = (await page.evaluate(layout)).hint;
  if (seam.spread) {
    check(`${tag}: an opening can straddle two gatherings, and says which two`,
      seam.opening.left % 2 === 0 && seam.opening.right === seam.opening.left + 1
      && seam.opening.leftSheet === seam.opening.rightSheet - 1
      && /where one gathering ends and the next begins/.test(seamHint),
      `${seam.opening.left} faces ${seam.opening.right}, sheets ${seam.opening.leftSheet + 1} and ${seam.opening.rightSheet + 1}`);
  }
  await stepTo(0);
  const wetPull = await page.evaluate(() => window.handpress.copy().view);
  const wetPixels = await page.evaluate(canvasStats, 'sheet');
  // Counted in ink, not in a mean and not in the darkest samples. The mean used to carry
  // this, and a form that has run a day without the cloth moves it the wrong way: the
  // short page now lies on a grey ground. Samples below 110 do not, but they are a claim
  // about the rasteriser -- a leaf shown 155 px wide has half a per cent of them, and the
  // gap between a good print and a third of one disappears into the anti-aliasing. Below
  // 160 is dark enough to be ink only, at every scale here, which is the same fact
  // `press.test.mjs` pins at the model end; and the bound is a ratio, because the two
  // pages are different pages with different amounts of type on them.
  check(`${tag}: the copy is not one print repeated -- each folio keeps the ink of its own pull`,
    dryPull !== null && wetPull !== null && dryPull.pulled && wetPull.pulled
    && dryPull.inked < wetPull.inked - 0.15 && dryPixels.deep < wetPixels.deep * 0.9,
    `page ${dryPull.number} landed ${dryPull.inked?.toFixed(3)} (${(dryPixels.deep * 100).toFixed(1)}% ink) against `
      + `page ${wetPull.number} at ${wetPull.inked?.toFixed(3)} (${(wetPixels.deep * 100).toFixed(1)}% ink)`);
  check(`${tag}: and the page that came off short says so in the copy, where the reader meets it`,
    /short ink/.test(dryLeaf.hint) && dryOpen.pages.every((n) => new RegExp(`(^|[^0-9])${n}([^0-9]|$)`).test(dryLeaf.hint)),
    `${dryOpen.pages.join('+')} \u00b7 ${dryLeaf.hint.slice(0, 62)}`);
  // The shop goes back as it was found: what a check leaves dirty is a fault that the next
  // check pays for, and the fault would be invisible in its own right.
  await page.evaluate((c) => window.handpress.setShop({ charge: c }), shopTrue.charge);
  await page.click('#fold');
  await page.waitForTimeout(250);

  // The last sheet of a work is the awkward one. No pulling needed, and the note has to
  // own up to the cells that will print nothing. Walk to the end rather than pressing a
  // number of arrows: how many are left depends on how far the copy ran, and the copy is
  // set in a fount whose metrics are its own.
  for (let guard = 0; guard < 12; guard++) {
    if (await page.evaluate(() => document.getElementById('nextPage').disabled)) break;
    await page.click('#nextPage');
    await page.waitForTimeout(180);
  }
  const tail = await page.evaluate(() => document.getElementById('makeUpNote').textContent);
  check(`${tag}: the last sheet names the folios it carries, and the blanks with it`,
    tail.includes(lastFolio === pages ? `carries page ${pages}, and the other ${word(lastBlanks)} of it print`
      : `carries pages ${lastFolio} to ${pages}, and the other ${word(lastBlanks)} of it print`), tail);

  // Back the way we found it, so the checks that follow see the press they expect.
  await choose('leaf');
  await page.waitForTimeout(150);
  await page.evaluate((text) => window.handpress.set({ text }), firstCopy);
  await page.waitForTimeout(150);
  // ...and with a sheet on the bed, because every check after this one starts from a
  // press that has printed something.
  await page.evaluate(() => window.handpress.pull());
  await page.waitForTimeout(650);
}


/*
 * The glass: the one place the sheet is shown at the size the press laid it.
 *
 * The claims worth making are not "a picture got bigger". They are that the pixels under the
 * glass are the sheet's own ink; that the magnification on the plate is the ratio the bed is
 * already shrinking by rather than a number somebody chose; that a gesture which exists to
 * look does not spend a sheet of paper, while a tap still does; and that none of it moves
 * the paper while a reader is looking at it -- a sheet that resizes under the glass is the
 * bug this file was made to keep, and it happened here once, through a longer line of text.
 *
 * The pointer is driven with synthetic events rather than a real mouse so that the same
 * assertions run on Firefox as on Chromium: what is under test is what the app does with a
 * pointer, not what each browser chooses to synthesise. The one property that *is* the
 * browser's -- that a horizontal drag stays ours while a vertical one belongs to the page --
 * is guarded where it is declared, on `touch-action`, because a `manipulation` there made
 * Chromium claim the sweep and cancel it (observed through CDP touch events, both aspects).
 *
 * It runs on a page of its own. Looking through a glass takes two sheets of paper to do,
 * and the sheets a press has spent are the input to the checks that come after it: set-off
 * in particular is ink off the sheet underneath, and two extra pulls between the shop and
 * that pair took the ghost below the point where the line under the bed was still naming it
 * -- which is the failure `and the ghost the line names is on the sheet as well` exists to
 * catch, raised against a fixture rather than against the press.
 */
/**
 * The ask on the lever, and what answers it.
 *
 * A first visit has one thing to notice, and the page says so with a brass ring on the pull
 * rather than with another sentence: the words are already on the button, and a line of
 * coaching above the bed is a line off the paper. These checks ask the compositor, not the
 * pixels, because a baseline of a breathing ring would be a baseline with a phase -- the
 * screenshotter paints an infinite animation's first frame, which is the invisible one.
 *
 * Its own page: it pulls, and the ask only exists on a day nobody has pulled on.
 */
async function checkInvitation(browser, viewport) {
  const tag = viewport.name;
  const { ctx, page, problems } = await openPage(browser, viewport);
  const ring = () => page.evaluate(() => {
    const b = document.getElementById('pull');
    const a = getComputedStyle(b, '::after');
    return { said: window.handpress.invited(), on: b.classList.contains('invite'),
      // `content` is the direct answer to "is there a ring at all": with no pseudo-element
      // matching, Chromium says `none` and every other property reads its default, which is
      // how an assertion on opacity alone would have been fooled into seeing one.
      content: a.content, animation: a.animationName, opacity: Number(a.opacity) };
  });
  const asked = await ring();
  check(`${tag}: the lever asks a first visitor to pull, with a ring rather than a new line`,
    asked.said === true && asked.on === true && asked.content !== 'none' && asked.opacity > 0.4
    && asked.animation === 'none',
    JSON.stringify(asked));
  // The ask is painted by the compositor, so it may not move the paper -- the one claim
  // about it that could otherwise be quietly untrue at some width nobody posed.
  const boxes = await page.evaluate(() => {
    const size = () => {
      const r = document.getElementById('sheet').getBoundingClientRect();
      return `${Math.round(r.width)}x${Math.round(r.height)}`;
    };
    const withRing = size();
    document.getElementById('pull').classList.remove('invite');
    const without = size();
    document.getElementById('pull').classList.add('invite');
    return { withRing, without };
  });
  check(`${tag}: and the ask costs the paper nothing`, boxes.withRing === boxes.without, JSON.stringify(boxes));
  // Nothing about the ask is allowed to lean on motion, so switching motion off must change
  // the picture not at all. This is the check that keeps it that way: a pulse would satisfy
  // every other line here and would put a phase into the baselines.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const still = await ring();
  check(`${tag}: and the ask is the same picture with motion off, because it never used any`,
    still.said === asked.said && still.opacity === asked.opacity && still.animation === asked.animation,
    `${JSON.stringify(still)} against ${JSON.stringify(asked)}`);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  // The sheet under the platen right now was pulled by the shop, before anybody arrived, and
  // it is not an answer -- the ask is still up. A second sheet is, whoever pulls it.
  await page.click('#pull');
  await page.waitForFunction(() => !window.handpress.busy());
  await page.waitForTimeout(450);
  const answered = await ring();
  check(`${tag}: and one pull by hand is the whole answer, given once`,
    answered.said === false && answered.on === false && answered.content === 'none', JSON.stringify(answered));
  await ctx.close();
  check(`${tag}: the invitation left its page able to draw`, problems.length === 0, problems.join(' | '));
}

async function checkGlass(page, viewport) {
  const tag = viewport.name;
  await page.evaluate(() => window.handpress.pull());
  await page.waitForFunction(() => !window.handpress.busy());
  await page.waitForTimeout(150);
  const boxBefore = await page.locator('#sheet').boundingBox();
  const pullsBefore = await page.evaluate(() => window.handpress.counters.pull);

  // A sweep: down at one letter, along to another, up, and the click that follows the up.
  await gesture(page, [['pointerdown', 0.42, 0.28], ['pointermove', 0.47, 0.31], ['pointermove', 0.52, 0.34], ['pointerup', 0.52, 0.34]]);
  await page.evaluate(() => document.getElementById('sheet').dispatchEvent(new MouseEvent('click', { bubbles: true })));
  await page.waitForTimeout(200);
  const g = await page.evaluate(() => window.handpress.glass());
  const pullsDuring = await page.evaluate(() => window.handpress.counters.pull);
  check(`${tag}: sweeping across the sheet raises the glass`, g.shown === true, JSON.stringify(g));
  check(`${tag}: a sweep looks and does not print`, pullsDuring === pullsBefore,
    `pulls ${pullsBefore} -> ${pullsDuring}`);
  check(`${tag}: the plate states the glass as the bed's own shrink`,
    g.plate.startsWith(`${g.mag.toFixed(1)}\u00d7`), g.plate);
  // The plate is a chip standing on the bed, so the bed is its boundary on every side that
  // matters: a plate that ran past the wood landed on the lever beside the paper on a phone
  // lying on its side, which reads as one control and is two.
  const plateBox = await page.evaluate(() => {
    const el = document.getElementById('bednote');
    const r = el.getBoundingClientRect();
    const bed = document.querySelector('.bed').getBoundingClientRect();
    return { shown: !el.classList.contains('gone'), h: Math.round(r.height),
      inBed: r.left >= bed.left - 1 && r.right <= bed.right + 1 && r.bottom <= bed.bottom + 1 };
  });
  check(`${tag}: and it stays on the bed's own wood while it says it`,
    plateBox.shown && plateBox.inBed && plateBox.h >= 12, JSON.stringify(plateBox));
  // One line, at every width the bed comes in. The chip used to fold in half on a phone lying
  // on its side -- 157 px of bed for a sentence twice that long -- and the lens then painted
  // over the top of it. `white-space:nowrap` moves that cost out of the picture and into this
  // number: a sentence too long for the bed now fails here instead of arriving bent.
  check(`${tag}: and it says it on one line`, plateBox.h <= 26,
    `${plateBox.h} px tall: ${g.plate}`);

  const ink = await page.evaluate(canvasStats, 'glassCanvas');
  // A page of twelve-point type seen at one sample to a pixel is mostly paper and about an
  // eighth ink: measured 11.5% of the field below 110 luma, over a mean of 249. So the
  // claim has to be two-sided -- a glass showing the wrong canvas, or the bed behind the
  // paper, fails one half or the other, and a threshold on the mean alone would call a
  // page of type too pale and a swatch of woodwork ink enough.
  check(`${tag}: the glass holds the sheet's own ink`, ink.dark > 0.02 && ink.mean > 180,
    `dark ${(ink.dark * 100).toFixed(1)}% of it, mean ${ink.mean.toFixed(0)}`);
  check(`${tag}: and it is drawn square`, ink.w === ink.h && ink.w >= 64, `${ink.w}x${ink.h}`);

  const boxAfter = await page.locator('#sheet').boundingBox();
  check(`${tag}: the paper did not move under the glass`,
    Math.abs(boxAfter.x - boxBefore.x) < 0.5 && Math.abs(boxAfter.y - boxBefore.y) < 0.5,
    `${boxBefore.x},${boxBefore.y} -> ${boxAfter.x},${boxAfter.y}`);
  const action = await page.evaluate(() => getComputedStyle(document.getElementById('sheet')).touchAction);
  check(`${tag}: a drag across the paper stays ours, and a flick down still scrolls`,
    action === 'pan-y', action);

  // A tap is a different gesture, and it still prints: the sweep's suppression must not
  // outlive the sweep that earned it. Thin film first -- the claim is that the pull
  // happens and the docket goes back to its standing lines, and a sheet the terms refuse
  // puts its own sentence in the docket instead, which is the other check's business.
  await thinAhead(page);
  await gesture(page, [['pointerdown', 0.5, 0.86], ['pointerup', 0.5, 0.86]]);
  await page.evaluate(() => document.getElementById('sheet').dispatchEvent(new MouseEvent('click', { bubbles: true })));
  await page.waitForFunction(() => !window.handpress.busy());
  await page.waitForTimeout(250);
  check(`${tag}: a tap after a sweep still pulls`, await page.evaluate(() => window.handpress.counters.pull) > pullsBefore);
  check(`${tag}: the plate keeps quiet once the glass has been used`,
    await page.evaluate(() => document.getElementById('bednote').classList.contains('gone')));
  // The invitation is said once. What takes its place is the number it was borrowing room
  // from, which is the one thing that has started to mean something by now.
  const after = await page.evaluate(() => {
    const t = (id) => document.getElementById(id);
    return { note: t('slipNote').textContent,
      tallyShown: getComputedStyle(t('slipTally')).display !== 'none',
      askShown: getComputedStyle(t('slipAsk')).display !== 'none' };
  });
  check(`${tag}: and the docket stops saying it, with the tally back in its room`,
    !/glass/.test(after.note) && after.tallyShown && after.askShown, JSON.stringify(after));

  // The same instrument, without a pointer. A look that only one kind of hand can take is
  // half a feature, and nothing else on this page works that way.
  const pullsBeforeKeys = await page.evaluate(() => window.handpress.counters.pull);
  await page.focus('#sheet');
  await page.keyboard.press('Escape');
  check(`${tag}: Escape lays the glass down`, await page.evaluate(() => window.handpress.glass().shown) === false);
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(150);
  const byKeys = await page.evaluate(() => window.handpress.glass());
  check(`${tag}: the arrow keys bring the glass up and walk it`, byKeys.shown === true, JSON.stringify(byKeys));
  const keysInk = await page.evaluate(canvasStats, 'glassCanvas');
  check(`${tag}: and what they carry is still the sheet`, keysInk.dark > 0.005 && keysInk.mean > 180,
    `dark ${(keysInk.dark * 100).toFixed(1)}% mean ${keysInk.mean.toFixed(0)}`);
  check(`${tag}: walking the glass spends no sheet`,
    await page.evaluate(() => window.handpress.counters.pull) === pullsBeforeKeys);
}

/*
 * The forme, with the paper lifted off the bed.
 *
 * This is the one picture in the app that is not a print, so every claim about it is a claim
 * about the print it stands in front of: that looking at it costs no paper; that the plate is
 * the *mirror* of the sheet the same press lays down, and not a copy of it; that the ink on
 * it follows the balls rather than the slider; that the linen tester over it is looking at
 * iron and not at the paper that was there a moment ago; and that asking for an impression
 * puts the paper back before the platen comes down.
 *
 * The two pictures are compared by correlation rather than by difference, because they share
 * nothing but where their ink is: between the letters a printed leaf sits near 235 of 255 and
 * an inked plate near 120, so a difference would measure the paper and the iron rather than
 * the type. A page's own canvas is held between the two readings -- test-only state, kept in
 * the one check that needs it, because no honest place in the app exists to remember a sheet
 * that has been lifted off the bed.
 */
/** How far one canvas's light agrees with the bed's, with the bed turned the other way. */
const AGREE = (held) => {
  const heldPlate = document[held];
  const b = document.getElementById('sheet');
  if (heldPlate === undefined) return null;
  // Drawn into the print's own box first. The bed sizes the paper to what the line under it
  // needs, and the line under a lifted forme is a three-line sentence, so the iron is
  // painted smaller than the leaf it explains -- and a correlation needs two pictures with
  // the same number of pixels. The claim is about where the ink lies, which survives the
  // resample; and both the direct and the mirrored pass go through it, so it cannot flatter
  // one of them.
  const a = document.createElement('canvas');
  a.width = b.width;
  a.height = b.height;
  const g = a.getContext('2d');
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(heldPlate, 0, 0, a.width, a.height);
  const pa = a.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, a.width, a.height).data;
  const pb = b.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, b.width, b.height).data;
  const sum = (flip) => {
    let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0, n = 0;
    for (let y = 0; y < a.height; y++) {
      for (let x = 0; x < a.width; x++, n++) {
        const ia = (y * a.width + (flip ? a.width - 1 - x : x)) * 4;
        const ib = (y * b.width + x) * 4;
        const la = (pa[ia] * 3 + pa[ia + 1] * 4 + pa[ia + 2]) / 7;
        const lb = (pb[ib] * 3 + pb[ib + 1] * 4 + pb[ib + 2]) / 7;
        sa += la; sb += lb; saa += la * la; sbb += lb * lb; sab += la * lb;
      }
    }
    const ma = sa / n, mb = sb / n;
    return (sab / n - ma * mb)
      / (Math.sqrt(saa / n - ma * ma) * Math.sqrt(sbb / n - mb * mb));
  };
  return { direct: sum(false), mirrored: sum(true) };
};

/**
 * Whether the glass is drawing whole samples, measured off its own pixels.
 *
 * Every pixel has to equal the top-left corner of the `block` x `block` square it lies in.
 * The corner, not the pixel one block away: comparing `at(x)` with `at(x - block)` walks
 * into the *neighbouring* sample, which on a print page differs almost everywhere, so that
 * metric reports 11% on a render measured to be exact blocks -- a plausible-looking number
 * from a test that had silently stopped testing anything.
 *
 * Asked of the ordinary one-pixel-per-sample glass at `block` 2, the same count comes out
 * below 1, because nothing forces a pixel to look like its neighbour. That contrast is the
 * claim: one glass repeats the sample it was given, the other does not, and only one of
 * them is inventing edges.
 */
const blocky = (block) => {
  const c = document.getElementById('glassCanvas');
  const d = c.width;
  const px = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, d, d).data;
  const at = (x, y) => {
    const i = (y * d + x) * 4;
    return `${px[i]},${px[i + 1]},${px[i + 2]}`;
  };
  let same = 0;
  let n = 0;
  for (let y = 0; y < d / 2 - 2; y++) {
    for (let x = 0; x < d / 2 - 2; x++) {
      n++;
      if (at(x, y) === at(x - (x % block), y - (y % block))) same++;
    }
  }
  return n === 0 ? null : same / n;
};

/**
 * The ring the press draws round its own complaint.
 *
 * A readout can say 61% of the counters have closed while the leaf sits at a fifth of the
 * window, and neither the number nor the sentence is something a visitor can act on: a
 * closed counter is a few samples of paper. The ring is the step from the number to the
 * letters, so what is asserted here is the chain rather than a frame of it --
 *
 *   a sheet with nothing wrong on it wears nothing;
 *   a faulted sheet wears a ring, in the words of the fault the press named;
 *   the ring is on the paper and wide enough for a thumb;
 *   the line under the bed sends the eye to it, and only when there is one;
 *   tapping it puts the glass over itself rather than over the middle of the leaf;
 *   and turning the sheet over takes it back, because the fault is on the face that took
 *   the ink and the back has its own, mirrored, story.
 *
 * Each is a failure mode a pretty frame would hide: a ring left over from the sheet
 * before, a box measured in the leaf's samples and laid out in the sheet's, a marker that
 * grew off the paper onto the bench, a loupe that opened under the finger instead of over
 * the fault.
 */
async function checkRing(page, viewport) {
  const tag = viewport.name;
  const ring = () => page.evaluate(() => {
    const el = document.getElementById('faultMark');
    const r = el.getBoundingClientRect();
    const s = document.getElementById('sheet').getBoundingClientRect();
    return {
      hidden: el.hidden, said: el.getAttribute('aria-label') ?? '',
      box: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
      onPaper: r.left >= s.left - 1 && r.right <= s.right + 1
        && r.top >= s.top - 1 && r.bottom <= s.bottom + 1,
      hint: document.getElementById('bedHint').textContent.trim(),
    };
  });
  const pullAt = async (recipe) => {
    await rig(page, recipe);
    await page.evaluate(() => window.handpress.pull());
    await page.waitForFunction(() => !window.handpress.busy());
    await page.waitForTimeout(150);
    return ring();
  };

  // Thin film first, so the sheet being judged is this one and not a wet neighbour
  // (see the note on `thinAhead`).
  await thinAhead(page);
  const clean = await pullAt({ ink: 0.55, pressure: 0.5, damp: 0.35 });
  check(`${tag}: a clean pull wears no ring`, clean.hidden === true, JSON.stringify(clean));
  check(`${tag}: and the line under the bed sends nobody to a ring that is not there`,
    !/see the ring/.test(clean.hint), clean.hint.slice(0, 60));

  const fouled = await page.evaluate(() => window.handpress.audit().fouled);
  const foul = await pullAt({ ink: 0.95, pressure: 0.9, damp: 0.9 });
  check(`${tag}: a fouled sheet is ringed where the counters closed`,
    foul.hidden === false && /whites inside the letters/.test(foul.said),
    `${(await page.evaluate(() => window.handpress.audit().fouled) * 100).toFixed(0)}% fouled (was ${(fouled * 100).toFixed(0)}%), ${JSON.stringify(foul.box)}`);
  check(`${tag}: the ring sits on the paper and is wide enough for a thumb`,
    foul.onPaper && foul.box.w >= 44 && foul.box.h >= 44, JSON.stringify(foul));
  check(`${tag}: the line under the bed points at it`, /see the ring/.test(foul.hint),
    foul.hint.slice(0, 70));

  // The gesture a visitor makes: the press said where, and the glass is the only distance
  // at which "where" means anything. Covering is the claim, not centring -- the glass is
  // clamped to the paper, so a fault near an edge sits under a glass that hangs off the
  // other way and still has the fault inside it.
  // The glass's own answer, with whether it is drawing whole samples. `blocky` runs in the
  // page -- it reads the glass canvas -- so it goes through `evaluate` rather than being
  // called from here.
  const glassNow = async () => {
    const g = await page.evaluate(() => window.handpress.glass());
    const blocks = g.field === null ? null : await page.evaluate(blocky, 2);
    return { ...g, blocky: blocks };
  };

  // What an ordinary sweep shows first, so the step the ring takes is measured against the
  // glass it stepped from rather than against a number written down here. A sweep, not a
  // tap: a tap would spend a sheet of paper to learn what the glass shows.
  // Raised with the arrows rather than by sweeping: the sweep's fractions are fractions of a
  // leaf, and at 844 x 390 a leaf is 157 px wide, so two of them land on one pixel and the
  // browser calls it a tap. The keys are the route that works on every viewport, which is
  // what `checkGlass` already asserts.
  await page.focus('#sheet');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(200);
  const swept = await glassNow();
  await page.focus('#sheet');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);

  await page.click('#faultMark');
  await page.waitForTimeout(250);
  const over = { ...(await glassNow()), ...(await page.evaluate(() => {
    const r = document.getElementById('faultMark').getBoundingClientRect();
    const g = document.getElementById('glass').getBoundingClientRect();
    return { covers: r.left >= g.left - 1 && r.right <= g.right + 1
      && r.top >= g.top - 1 && r.bottom <= g.bottom + 1,
      plateShown: !document.getElementById('bednote').classList.contains('gone') };
  })) };
  check(`${tag}: tapping the ring brings the glass over the ring`,
    over.shown === true && over.covers, JSON.stringify(over));
  // The caption has to survive the gesture it captions. A lens called from near the foot of
  // the paper hangs over the same wood the chip stands on, and the plate used to be graded
  // against what could fit rather than against what the reader receives: `clear || !fits` is
  // green when the chip is simply buried, and at 1280 x 800 the foot of the leaf is exactly
  // that case -- 71 px of clear wood on either side of a 216 px lens, against a chip 188 px
  // wide -- where the reader was handed `2.7x · 1 sample =` with the rest under brass. So the
  // claim is now about the screen: a plate that is shown is a plate that is clear, wherever the
  // pointer put the lens, and the app's answer where it cannot be is to withdraw the plate.
  // The ring is not enough to find this: its lens sits above the foot, and every viewport's
  // ring case was clean the whole time the foot was cutting sentences in half.
  // The reason the ring is allowed to step in: a silted counter is a handful of samples,
  // and at one pixel per sample the press's answer stays a handful of screen pixels.
  check(`${tag}: and it steps in to twice the scale, halving the field it looks at`,
    swept.field !== null && over.field !== null
      && over.field.block === 2 && swept.field.block === 1
      && over.field.side * over.field.block === swept.field.side * swept.field.block,
    `swept ${JSON.stringify(swept.field)} from a ${GLASS_DIAMETER} px glass, ring ${JSON.stringify(over.field)}`);
  // What the plate says, when it says it: the full sentence, or -- where the lens has taken
  // the room the sentence needs -- the same claim with the words out. Both state the block the
  // field reports; neither quotes the bed's shrink, which is the point of the plate.
  const block = over.field.block;
  check(`${tag}: the plate owns the step instead of quoting a shrink`,
    !over.plateShown
      || (new RegExp(`(=|·) ${block}×${block} px$`).test(over.plate)
        && over.plate.startsWith(`${over.field.mag.toFixed(1)}×`))
      && Math.abs(over.field.mag - over.field.block * over.mag) < 1e-9,
    `"${over.plate}" against a bed shrink of ${over.mag.toFixed(2)}`);
  check(`${tag}: the bigger glass repeats samples rather than inventing edges`,
    over.blocky === 1 && swept.blocky !== null && swept.blocky < 1,
    `blocks: ring ${(over.blocky * 100).toFixed(1)}%, swept ${(swept.blocky * 100).toFixed(1)}%`);
  // Aimed, not merely bigger: the box the press measured has to be inside the patch the
  // glass shows, and big enough inside it to be the subject of the picture.
  const aimed = await page.evaluate(() => {
    const f = window.handpress.glass().field;
    const box = window.handpress.audit().where?.fouled;
    if (!f || !box) return null;
    const [x, y, w, h] = box;
    return { inside: x + w / 2 >= f.x && x + w / 2 <= f.x + f.side && y + h / 2 >= f.y && y + h / 2 <= f.y + f.side,
      share: (w * h) / (f.side * f.side), box, field: f };
  });
  check(`${tag}: and it is the fault the glass is looking at`,
    aimed !== null && aimed.inside && aimed.share <= 0.25,
    JSON.stringify(aimed));
  // The hairline on the letter, not the middle of the lens. Where the paper's edge holds the
  // brass ring back the two are different places, and the field is taken from the ask rather
  // than from the ring -- which is the whole of what this claim distinguishes.
  const onFault = await page.evaluate(() => {
    const f = window.handpress.glass().field;
    const box = window.handpress.audit().where?.fouled;
    if (!f || !box) return null;
    const [x, y, w, h] = box;
    return { dx: Math.abs(f.x + f.cross.x - (x + w / 2)), dy: Math.abs(f.y + f.cross.y - (y + h / 2)),
      side: f.side, cross: f.cross, box };
  });
  // Two CSS pixels of slack, in samples: the ring's box is rounded to whole pixels and has a
  // 44 px floor, so its centre stands a couple of pixels from the middle of the fault it was
  // built round -- 28 samples on a leaf 157 px wide, 5 on a desktop one. Anything wider than
  // that is the lens aimed at the wrong place, which is what this caught before the field was
  // taken from the ask. Measured by replaying the previous `glassAt` on the geometry this
  // viewport reports (a 157 px leaf over the 982 x 1395 raster): its field was centred 89.5
  // samples below the fault and spanned y 413-570 of the raster, and the fault sat at y 392-412
  // -- outside the patch copied, on the ring's own route to the glass.
  const slack = await page.evaluate(() => {
    const s = window.handpress.glass().source;
    return { x: 1 + 2 * (s.w / s.cssW), y: 1 + 2 * (s.h / s.cssH) };
  });
  check(`${tag}: with the hairline on the fault rather than the middle of the lens`,
    onFault !== null && onFault.dx <= slack.x && onFault.dy <= slack.y,
    `${onFault === null ? 'null' : `${onFault.dx.toFixed(1)},${onFault.dy.toFixed(1)} samples`} against ${slack.x.toFixed(1)},${slack.y.toFixed(1)}`);
  const glassInk = await page.evaluate(canvasStats, 'glassCanvas');
  check(`${tag}: and what the glass holds is the print, not the bench`,
    glassInk.mean > 180 && glassInk.dark > 0.02,
    `mean ${glassInk.mean.toFixed(0)}, dark ${(glassInk.dark * 100).toFixed(1)}% ink`);

  // Then the plate's own contract, which needs the pointer to travel and so cannot run
  // while the checks above still want the lens on the fault.
  const foot = [];
  const leaf = await page.evaluate(() => {
    const r = document.getElementById('sheet').getBoundingClientRect();
    return { l: r.left, t: r.top, w: r.width, h: r.height };
  });
  for (let i = 1; i <= 9; i++) {
    await page.mouse.move(leaf.l + leaf.w * (i / 10), leaf.t + leaf.h * 0.985);
    await page.waitForTimeout(120);
    foot.push(await page.evaluate(() => {
      const el = document.getElementById('bednote');
      const n = el.getBoundingClientRect();
      const g = document.getElementById('glass');
      const r = g.getBoundingClientRect();
      return { raised: g.classList.contains('on'), shown: !el.classList.contains('gone'),
        clear: n.left >= r.right || n.right <= r.left || n.top >= r.bottom || n.bottom <= r.top };
    }));
  }
  const cut = foot.filter((f) => f.shown && !f.clear);
  check(`${tag}: no plate is ever shown cut in half by its own lens`,
    cut.length === 0, `${cut.length} of ${foot.length} cut: ${JSON.stringify(cut[0] ?? null)}`);
  // Vacuity guard, because a sweep that never raised the glass would pass the claim above by
  // measuring nothing: the plate only has a contract while the lens is up.
  check(`${tag}: and the sweep really looked through the glass at every one of them`,
    foot.every((f) => f.raised), JSON.stringify(foot.map((f) => f.raised)));

  // The other fault, in its own words. A starved film drops hairlines, and a ring that
  // complained about closed whites over holes in the strokes would teach the opposite cure.
  await thinAhead(page);
  const short = await pullAt({ ink: 0.1, pressure: 0.4, damp: 0.2 });
  const inked = await page.evaluate(() => window.handpress.audit().inked);
  check(`${tag}: a starved sheet is ringed for the strokes that dropped, not the whites`,
    inked < FAULT.inked && short.hidden === false && /thin strokes/.test(short.said)
      && !/whites inside/.test(short.said),
    `inked ${(inked * 100).toFixed(0)}%, "${short.said.slice(0, 46)}"`);

  // The face wears the fault, not the leaf: the back is the same paper mirrored, with its
  // own bite to show, and a ring carried across would accuse a side that never met the ink.
  await page.click('#flip');
  await page.waitForTimeout(250);
  const back = await ring();
  check(`${tag}: turning the leaf over takes the ring with the face`, back.hidden === true,
    JSON.stringify(back.box));
}

async function checkForme(page, viewport) {
  const tag = viewport.name;
  const bed = () => page.evaluate(() => window.handpress.counters.bed);
  const lifted = () => page.evaluate(() => window.handpress.lifted());
  const pressbarRow = () => barRow(page);
  // The chase is printed sample by sample before it can be coloured, so the wait is on the
  // bed's own paint counter and not on a pause a slow machine would lose.
  const raise = async () => {
    if (await lifted()) return;
    const before = await bed();
    await page.click('#lift');
    for (let w = 0; w < 60; w++) {
      await page.waitForTimeout(60);
      if (await bed() > before) break;
    }
  };
  const lower = async () => {
    if (!(await lifted())) return;
    await page.click('#lift');
    await page.waitForTimeout(150);
  };

  await rig(page, { ink: 0.6, pressure: 0.5, damp: 0.35 });
  await page.waitForTimeout(200);
  const sheets = await page.evaluate(() => window.handpress.run().length);
  const pulls = await page.evaluate(() => window.handpress.counters.pull);

  await raise();
  const plate = await page.evaluate(canvasStats, 'sheet');
  const said = await page.evaluate(() => ({
    hint: document.getElementById('bedHint').textContent,
    label: document.getElementById('lift').textContent,
    pressed: document.getElementById('lift').getAttribute('aria-pressed'),
    role: document.getElementById('sheet').getAttribute('aria-label'),
  }));
  check(`${tag}: lifting the sheet shows the forme and says so`,
    (await lifted()) && said.pressed === 'true' && /off the bed/.test(said.hint),
    `"${said.hint.slice(0, 44)}"`);
  check(`${tag}: the verb on the row says which way the paper is`,
    said.label === 'lay the sheet', said.label);
  check(`${tag}: looking at the ink costs no sheet and no pull`,
    await page.evaluate(() => window.handpress.run().length) === sheets
    && await page.evaluate(() => window.handpress.counters.pull) === pulls,
    `rack ${sheets} sheets, ${pulls} pulls`);
  check(`${tag}: the plate is metal, not paper`, plate.mean > 60 && plate.mean < 200,
    `mean ${plate.mean.toFixed(0)} of 255`);
  const relief = await plateContrast(page);
  check(`${tag}: the reversed type stands out of the metal it is locked in`,
    relief.median - relief.dark >= 28,
    `the plate's darkest tenth sits ${relief.median - relief.dark} of 255 below its own field`);
  check(`${tag}: and the bed tells a screen reader it is no longer showing a sheet`,
    /forme/.test(said.role), said.role.slice(0, 44));
  check(`${tag}: lifting costs the row above the bed no second line`,
    (await pressbarRow()).h <= 46 && (await pressbarRow()).spill <= 1,
    JSON.stringify(await pressbarRow()));

  await page.evaluate(() => {
    const src = document.getElementById('sheet');
    const hold = document.createElement('canvas');
    hold.width = src.width; hold.height = src.height;
    hold.getContext('2d').drawImage(src, 0, 0);
    document.__heldPlate = hold;
  });
  await page.evaluate(() => window.handpress.pull());
  await page.waitForFunction(() => !window.handpress.busy());
  await page.waitForTimeout(200);
  const print = await page.evaluate(canvasStats, 'sheet');
  check(`${tag}: asking for an impression lays the paper back down first`,
    !(await lifted()) && print.mean > plate.mean + 40,
    `plate ${plate.mean.toFixed(0)} to sheet ${print.mean.toFixed(0)}`);
  const r = await page.evaluate(AGREE, '__heldPlate');
  check(`${tag}: the forme is the print's mirror, and not its copy`,
    r !== null && r.mirrored > 0.4 && r.mirrored > r.direct + 0.12,
    `r = ${r === null ? 'n/a' : `${r.mirrored.toFixed(3)} mirrored against ${r.direct.toFixed(3)} square`}`);

  /*
   * Charging the ball has to be something the metal shows, or the whole view is scenery.
   *
   * The comparison is pixel against pixel on the same plate rather than two whole-plate
   * means, because a page of type covers so little iron that a mean hardly moves -- measured
   * at a fifth of a charge against a full one: 123 of 255 against 119. The metal that
   * actually carries the film drops by a third of its own light, and that is the claim.
   */
  await lower();
  await page.evaluate(() => window.handpress.setShop({ charge: 0.15 }));
  await raise();
  await page.evaluate(() => {
    const src = document.getElementById('sheet');
    const c = document.__leanPlate ?? document.createElement('canvas');
    c.width = src.width; c.height = src.height;
    c.getContext('2d').drawImage(src, 0, 0);
    document.__leanPlate = c;
  });
  await lower();
  await page.evaluate(() => window.handpress.setShop({ charge: 0.9 }));
  await raise();
  const film = await page.evaluate(() => {
    const a = document.__leanPlate;
    const b = document.getElementById('sheet');
    if (a === undefined || a.width !== b.width || a.height !== b.height) return null;
    const pa = a.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, a.width, a.height).data;
    const pb = b.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, b.width, b.height).data;
    let n = 0, darker = 0, sum = 0;
    for (let i = 0; i < pa.length; i += 4) {
      const la = (pa[i] * 3 + pa[i + 1] * 4 + pa[i + 2]) / 7;
      const lb = (pb[i] * 3 + pb[i + 1] * 4 + pb[i + 2]) / 7;
      n += 1;
      if (la - lb > 15) { darker += 1; sum += la - lb; }
    }
    return { share: darker / n, drop: darker === 0 ? 0 : sum / darker };
  });
  check(`${tag}: charging the ball darkens the metal the ink stands on`,
    film !== null && film.share > 0.05 && film.drop > 20,
    film === null ? 'the two plates are different sizes'
      : `${(film.share * 100).toFixed(1)}% of the plate fell by more than 15, by ${film.drop.toFixed(0)} on average`);

  // The lens is the way to read a plate this size, and it has to be reading the plate.
  await raise();
  await gesture(page, [['pointerdown', 0.4, 0.3], ['pointermove', 0.46, 0.33], ['pointermove', 0.52, 0.36]]);
  const overPlate = await page.evaluate(canvasStats, 'glassCanvas');
  const glass = await page.evaluate(() => window.handpress.glass());
  check(`${tag}: the glass goes over the iron as readily as over the paper`,
    glass.shown && glass.mag > 1, `${glass.plate}`);
  await lower();
  const overSheet = await page.evaluate(canvasStats, 'glassCanvas');
  check(`${tag}: and it shows whichever of the two is on the bed`,
    overSheet.mean > overPlate.mean + 50,
    `mean ${overPlate.mean.toFixed(0)} on the plate, ${overSheet.mean.toFixed(0)} on the sheet`);
  await page.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  await page.waitForTimeout(120);
}

/**
 * The order book, worked end to end on a press of its own.
 *
 * A commission is the only part of this page that keeps a score, so it is the part where
 * an off-by-one would be visible to a player as a lie: a sheet counted twice, or the
 * shop's own proof handed over as the visitor's work, or a counter that refuses to move
 * while the page says nothing. Each is asserted here against the real press rather than
 * against the module, because the module was already tested in Node and the wiring is
 * where the two can disagree.
 *
 * It spends five sheets, so it gets its own page: see the note on `checkGlass`.
 */
async function checkOrders(page, viewport) {
  const tag = viewport.name;
  // Every pull here has to be a sheet the terms accept, and the walk pulls leaves back to
  // back at the speed a player does it -- which is exactly when a leaf marks the next one.
  // The thin film is the shop's own answer (it is what the line under the bed amounts to),
  // and it keeps the whole order clean without asking the runner to wait forty-five seconds
  // between sheets. Nothing in this function is about the film; the claims are about the
  // ledger, and the ledger only counts clean sheets.
  await rig(page, { ink: THIN, pressure: 0.5, damp: 0.35 });
  const slip = () => page.evaluate(() => {
    const t = (id) => document.getElementById(id).textContent.replace(/\s+/g, ' ').trim();
    const s = document.getElementById('slip');
    return { who: t('slipWho'), ask: t('slipAsk'), note: t('slipNote'), tally: t('slipTally'),
      title: s.title, h: Math.round(s.getBoundingClientRect().height), job: window.handpress.job() };
  });
  const pull = async () => {
    await page.evaluate(() => window.handpress.pull());
    await page.waitForFunction(() => !window.handpress.busy());
    await page.waitForTimeout(60);
    return slip();
  };

  const atStart = await slip();
  check(`${tag}: the bench opens on a commission, and the shop's proof is not your work`,
    atStart.who === 'A parish clerk' && atStart.job.at === 0 && atStart.job.done === 0,
    `${atStart.who} &middot; ${JSON.stringify(atStart.job)}`);
  check(`${tag}: and carries the full terms for anybody who wants them`,
    /three clean sheets/i.test(atStart.title), atStart.title.slice(0, 54));

  const one = await pull();
  check(`${tag}: a clean sheet moves the tally by one and only one`,
    one.job.done === 1 && /^1 of 3$/.test(one.tally), `${one.tally} / ${JSON.stringify(one.job)}`);

  // A forme is not a sheet. The order buys paper, so the first side of a quarto owes the
  // second before anything is counted -- and the page has to say that rather than be quiet.
  await page.evaluate(() => window.handpress.set({ makeUp: 'quarto' }));
  const half = await pull();
  check(`${tag}: one side of a made-up sheet is half a sheet, and the slip says so`,
    half.job.done === 1 && /other side/i.test(half.note), half.note.slice(0, 60));

  // Turn to the other side of the paper, the way the how-to tells anybody to.
  await page.click('#nextPage');
  await page.waitForTimeout(80);
  const wrong = await pull();
  check(`${tag}: a finished sheet at the wrong make-up is good work for somebody else`,
    wrong.job.done === 1 && wrong.job.spoilt === 0 && /made up as a quarto/.test(wrong.note), wrong.note.slice(0, 70));

  await page.evaluate(() => window.handpress.set({ makeUp: 'leaf' }));
  // A beating, like a player would give it. Guarded on `disabled` rather than clicked
  // regardless: Playwright waits out its own actionability timeout on a disabled button,
  // and a suite that hangs for thirty seconds tells nobody anything.
  const beat = await page.evaluate(() => {
    const b = document.getElementById('beatInk');
    if (b.disabled) return false;
    b.click();
    return true;
  });
  await page.waitForTimeout(60);
  const two = await pull();
  check(`${tag}: back on the order, and the tally still counts sheets rather than pulls`,
    two.job.done === 2, `${two.tally} / ${JSON.stringify(two.job)} (beaten: ${beat})`);

  const filled = await pull();
  check(`${tag}: the third clean sheet serves the clerk and the next order arrives`,
    filled.job.at === 1 && filled.job.done === 0 && /takes all 3 sheets/i.test(filled.note)
      && /mercer/i.test(filled.note), `${filled.who}: ${filled.note.slice(0, 70)}`);
  check(`${tag}: and the new commission is written on the slip, not only in the remark`,
    filled.who === 'A mercer of the staple' && /^0 of 13$/.test(filled.tally), `${filled.who} &middot; ${filled.tally}`);
}

async function checkVerso(page, viewport) {
  const tag = viewport.name;
  // Dressed to a stated state first. Without this the check graded whatever ink the
  // preceding checks had left on the balls, and a sheet pulled near the end of a dry
  // run shows a back whose show-through is nearly as dark as its face -- which is true
  // of that sheet and is not what the claim is about. `checkBite` below has always set
  // its own state for the same reason.
  await page.evaluate(() => {
    window.handpress.set({ ink: 0.6, damp: 0.45, pressure: 0.5 });
    window.handpress.setShop({ charge: 0.6, wet: 0.45 });
  });
  await page.waitForTimeout(200);
  await page.evaluate(() => window.handpress.pull());
  await page.waitForTimeout(300);
  const front = await page.evaluate(canvasStats, 'sheet');
  await page.click('#flip');
  await page.waitForTimeout(200);
  const back = await page.evaluate(canvasStats, 'sheet');
  const pressed = await page.getAttribute('#flip', 'aria-pressed');
  // The back is the same sheet seen the other way: much lighter, and the ink in
  // different places, because the image is mirrored. A flip that repaints nothing
  // is the failure this catches.
  check(`${tag}: turning the sheet over shows the back`, back.dark < front.dark * 0.5 && back.mean > front.mean + 8,
    `front mean ${front.mean.toFixed(0)} to back mean ${back.mean.toFixed(0)}`);
  check(`${tag}: and the button knows it has been pressed`, pressed === 'true', String(pressed));
  await page.click('#flip');
  await page.waitForTimeout(150);
}

/*
 * The bite has to be something a visitor can see.
 *
 * The readout has always had a word for the ridge and the back of the sheet has always
 * had *a* rendering of it, which meant the rendering could show nothing at all and every
 * claim would still pass: the word comes off a scalar, and the drawing tinted the ridge
 * and the show-through the same grey, so a hammered sheet and a kissed one differed by a
 * shade nobody could find. The back is drawn as relief now -- one fixed light, the slope
 * shaded -- and these claims ask for a picture that deepens with the platen at the same
 * ink, which is the whole reason to draw it that way.
 */
async function checkBite(page, viewport) {
  const tag = viewport.name;
  const versoAt = async (pressure) => {
    await page.evaluate((p) => {
      window.handpress.set({ ink: 0.6, damp: 0.45, pressure: p, size: 20, lead: 6 });
      window.handpress.setShop({ charge: 0.6, wet: 0.45 });
    }, pressure);
    await page.waitForTimeout(250);
    await page.evaluate(() => window.handpress.pull());
    await page.waitForTimeout(700);
    await page.click('#flip');
    await page.waitForTimeout(300);
    const s = await page.evaluate(canvasStats, 'sheet');
    await page.click('#flip');
    await page.waitForTimeout(200);
    return s;
  };
  const kissed = await versoAt(0.05);
  const hammered = await versoAt(0.95);
  // The floor is a share of the *printed* area rather than of the canvas. It used to be
  // 0.5% of the canvas, which was a claim about the sheet's size on screen as much as about
  // the relief: the ridge is a couple of print samples wide, so the same rendering measured
  // 0.6% of one canvas and 0.4% of another, and the old floor sat between the two. Against
  // the ink it is between a tenth and a seventh both times, which is what the claim needs.
  const relief = (s) => s.mid / Math.max(s.dark, 1e-6);
  check(`${tag}: the back of the sheet shows the bite, and shows more of it under a heavier platen`,
    hammered.mid > kissed.mid * 1.5 && relief(hammered) > 0.02,
    `mid-grey ${(kissed.mid * 100).toFixed(1)}% kissed against ${(hammered.mid * 100).toFixed(1)}% hammered, `
    + `which is ${(relief(hammered) * 100).toFixed(1)}% of what is printed`);
}

async function checkPages(page, viewport) {
  const tag = viewport.name;
  const first = await page.evaluate(layout);
  const count = Number((first.pager.match(/of (\d+)/) ?? [0, 1])[1]);
  check(`${tag}: the copy runs to more than one leaf`, count > 1, first.pager);
  await page.click('#nextPage');
  await page.waitForTimeout(300);
  const second = await page.evaluate(layout);
  check(`${tag}: the folio follows the pager`, second.pager === `page ${2} of ${count}`, second.pager);
  const g = await page.evaluate(canvasStats, 'galley');
  check(`${tag}: the second leaf carries type too`, g.dark > 0.01, `${(g.dark * 100).toFixed(1)}%`);
  // What the press owes you when the arrow names a leaf the paper does not carry: not an
  // accusation about the settings, and not silence. The paper still shows the first leaf,
  // which is correct, and only a sentence can say so.
  const names = await page.evaluate(() => ({
    hint: document.getElementById('bedHint').textContent,
    page: window.handpress.state.page,
    // Newest first: the leaf the paper under the chase actually carries.
    printed: window.handpress.run()[0].recipe.page,
  }));
  const said = new RegExp(`^page ${names.page + 1} is not on this paper \u2014 pull, and the next sheet takes it$`);
  check(`${tag}: and the line under the sheet says which leaf the paper carries`,
    names.page === names.printed + 1 && said.test(names.hint),
    `pager on ${names.page + 1}, paper on ${names.printed + 1}: "${names.hint.slice(0, 58)}"`);
  await page.click('#prevPage');
  await page.waitForTimeout(250);
  const back = await page.evaluate(() => document.getElementById('bedHint').textContent);
  check(`${tag}: and the sentence is about the leaf, not about the arrow`,
    !/is not on the press/.test(back), back.slice(0, 62));
}

/**
 * The short wide screen is where the loop is easiest to lose.
 *
 * There is room beside the sheet, so the bench can be moved there; there is no room
 * under it, so the pull is pinned to the bottom of the screen instead. Both are asserted
 * rather than trusted, because a pinned control is exactly the kind of thing that looks
 * right in one screenshot and lies across the paper at another scroll position.
 */
async function checkCockpit(page, viewport) {
  const tag = viewport.name;
  const l = await page.evaluate(layout);
  const fold = viewport.height;
  check(`${tag}: the pull is on the first screen`, l.pull.y1 <= fold + 1 && l.pull.y0 >= 0,
    `bar ${Math.round(l.pull.y0)}-${Math.round(l.pull.y1)} in ${fold} px of height`);
  check(`${tag}: and it never lies across the sheet`, !overlaps(l.pull, l.sheet),
    `bar top ${Math.round(l.pull.y0)}, paper bottom ${Math.round(l.sheet.y1)}`);
  // The paper is what a reader came to look at, and every row of chrome in this column is
  // paid for out of its height -- including the lever that pulls, which in a window short
  // enough to pin it to the bottom of the screen is the dearest row of the lot. It nearly
  // went the other way too: the decision to stand the lever beside the sheet fired in a
  // window whose stylesheet had not moved it, the paper took the room the bar was still
  // sitting in, and it ran off the bottom of the screen.
  check(`${tag}: the whole sheet is on the first screen`, l.sheet.y0 >= 0 && l.sheet.y1 <= fold + 1,
    `paper ${Math.round(l.sheet.y0)}-${Math.round(l.sheet.y1)} in ${fold} px`);
  /* Where the lever stands is decided twice, and has to be one truth: the stylesheet says
   * whether a window is short and wide enough to have it beside the paper (`--bar-below`),
   * the app says whether this sheet leaves room beside it (`.barmost`). `bedMetrics` reads
   * the property instead of repeating the media query; this is the assertion that they
   * still agree, which is the thing that broke first. */
  const lever = await page.evaluate(() => {
    const press = document.querySelector('.press');
    const g = window.handpress.geom();
    return { aside: press.classList.contains('barmost'),
      allowed: getComputedStyle(press).getPropertyValue('--bar-below').trim() === '0',
      tall: g.pageH > g.pageW, madeUp: window.handpress.sheet().makeUp !== 'leaf' };
  });
  check(`${tag}: the lever beside the sheet is the layout the stylesheet offered`,
    lever.aside === (lever.allowed && lever.tall && !lever.madeUp),
    `beside=${lever.aside} stylesheet=${lever.allowed} tall=${lever.tall} madeUp=${lever.madeUp}`);
  const ink = l.panels.find((p) => p.key === '.ink');
  check(`${tag}: the bench sits beside the sheet, not under it`, ink.y0 < l.sheet.y1,
    `ink top ${Math.round(ink.y0)}, paper bottom ${Math.round(l.sheet.y1)}`);
  // What has to be on the screen is the state of the press: it is the thing that
  // changes while you work, and the only place that says the balls have run short.
  // The magnified word cannot also fit -- 390 px of height holds the sheet, three
  // sliders and three rows at 40 px a touch, or it holds the strip, and a control
  // smaller than a finger is not on offer -- so the strip sits below the rows instead.
  // Where it sits is then the contract, so it is asserted rather than left to the eye.
  check(`${tag}: the state of the press is on the first screen`, l.shopRow.y0 < fold && l.shopRow.y1 > 0,
    `balls row ${Math.round(l.shopRow.y0)}-${Math.round(l.shopRow.y1)} in ${fold} px`);
  check(`${tag}: the proof comes after the state, not before it`, l.proof.y0 > l.shopRow.y1,
    `proof top ${Math.round(l.proof.y0)}, state bottom ${Math.round(l.shopRow.y1)}`);
}

/**
 * The proof strip is a proof of the visitor's copy, not a specimen word.
 *
 * Three claims, each only observable from outside: it carries ink, so the shop really is
 * run through the model on every repaint; it carries *this* copy, which shows only when the
 * copy changes and the strip changes with it, and when an empty stick leaves blank paper;
 * and the magnification it prints is a fit rather than a crop -- the words it kept are
 * inside the strip at that magnification, one more word would not have been, and no glyph
 * touches the edge of the canvas. The magnification is read off the line under the strip
 * rather than from the code's own constants, so retuning them cannot make this pass or fail.
 *
 * Its own page, because it changes the copy on purpose.
 */
async function checkProof(page, viewport) {
  const tag = viewport.name;
  const read = async () => ({ ...(await page.evaluate(proofStrip)), ...(await page.evaluate(proofHash)) });

  const first = await read();
  const ink = await page.evaluate(canvasStats, 'proof');
  const q = ink.w / first.avail;
  check(`${tag}: the strip prints the setting, not a specimen word`,
    first.kept > 0 && inkedOf(ink) > 0.01, first.note);
  // The number under the strip is a claim about the picture, so it is checked against the
  // picture: the ink it drew spans the words it kept, times that factor, at the canvas's
  // own scale. Ink reaching only half way across was this passing for a phone at ratio 2
  // while the note went on printing 1.6.
  check(`${tag}: the magnification it prints is the magnification it drew`,
    ink.box !== null
      && ink.box.x1 - ink.box.x0 + 1 >= 0.8 * first.advance * first.mag * q
      && ink.box.x1 - ink.box.x0 + 1 <= first.advance * first.mag * q + 2,
    `ink spans ${ink.box === null ? '-' : ink.box.x1 - ink.box.x0 + 1} backing px for`
      + ` ${first.advance.toFixed(0)} px of type at ×${first.mag} on ${q.toFixed(1)} backing pixels each`);
  // The magnification is printed to one decimal, so the true factor lies within 0.05 of the
  // number read off the note. Each bound below takes the end of that interval that is
  // harder to satisfy, so the check still fails for the right reason: the words kept have
  // to fit at the factor used, and one more word would not have.
  const SLACK = 0.05;
  check(`${tag}: the words the strip kept fit at the magnification it prints`,
    first.keptW * (first.mag - SLACK) <= first.avail + 1,
    `${first.kept} words is ${first.keptW.toFixed(0)} px at ×${first.mag} in ${first.avail.toFixed(0)} px`);
  check(`${tag}: and it kept as many as it could, so the fit is a fit and not a crop`,
    first.nextW === null || first.nextW * (first.mag + SLACK) > first.avail,
    first.nextW === null ? 'the whole first line is on the strip'
      : `one more word would be ${first.nextW.toFixed(0)} px at ×${first.mag} in ${first.avail.toFixed(0)} px`);
  check(`${tag}: nothing printed touches the edge of the strip`,
    ink.box !== null && ink.box.x0 > 0 && ink.box.y0 > 0
      && ink.box.x1 < ink.w - 1 && ink.box.y1 < ink.h - 1,
    ink.box === null ? 'no ink at all' : JSON.stringify(ink.box));

  // A different setting has to come off looking different. Nothing here pulls a sheet, so
  // the strip is the whole of what the copy decides.
  await page.evaluate(() => {
    const buttons = [...document.querySelectorAll('#presets button')];
    buttons.find((b) => !b.textContent.includes('Genesis') && !b.textContent.includes('printer')).click();
  });
  await page.waitForTimeout(120);
  const second = await read();
  check(`${tag}: the strip is painted from the copy, so other copy prints other words`,
    second.hash !== first.hash && second.note !== first.note,
    `${first.note} → ${second.note}`);

  // The body is what decides how many words a strip holds, and the largest body the stick
  // will take is where the fit is tightest. Moving the slider rather than the hook is the
  // point: the strip has to be repainted after the setting is recomputed, not before.
  await page.locator('#size').fill('26');
  await page.waitForTimeout(120);
  const big = await read();
  const bigInk = await page.evaluate(canvasStats, 'proof');
  check(`${tag}: the widest body the stick takes still prints inside the strip`,
    big.mag > 0 && bigInk.box !== null && bigInk.box.x0 > 0 && bigInk.box.x1 < bigInk.w - 1,
    `${big.kept} words at ×${big.mag}, ink to x ${bigInk.box === null ? '-' : bigInk.box.x1} of ${bigInk.w}`);

  // An empty stick is not a reason to print a word nobody wrote.
  await page.fill('#copy', '');
  await page.waitForTimeout(120);
  const blank = await read();
  const blankInk = await page.evaluate(canvasStats, 'proof');
  check(`${tag}: an empty stick leaves blank paper on the strip`,
    /nothing is set/.test(blank.note) && inkedOf(blankInk) < 0.005,
    `${blank.note} · ink ${(inkedOf(blankInk) * 100).toFixed(1)}%`);
}

async function checkLeading(page, viewport) {
  // Leading is an addition in points, so more of it has to cost the work leaves.
  //
  // Two things here were wrong at once, and both are the same mistake: the claim was
  // made against a two-page excerpt, which can absorb nine points of lead inside its
  // second page and change nothing, and it was read off the label under the bed, which
  // counts the formes of the sheet rather than the folios of the work. So the copy is
  // the press's own notes -- long enough that leading cannot hide -- and the count is
  // the work's own page count. How long the notes run to is the fount's business, not
  // this file's: the claim is only that more lead cannot make the work shorter.
  const found = await page.evaluate(() => {
    const text = document.getElementById('copy').value;
    [...document.querySelectorAll('#presets button')].find((b) => b.textContent.includes('A printer')).click();
    return text;
  });
  await page.waitForTimeout(300);
  const before = await page.evaluate(() => window.handpress.sheet().book);
  await page.evaluate(() => window.handpress.set({ lead: 9 }));
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => window.handpress.sheet().book);
  check(`${viewport.name}: more leading means more leaves`, after > before,
    `${before} pages of the work -> ${after} on nine-point lead`);
  await page.evaluate((patch) => window.handpress.set(patch), { lead: 2, text: found });
  await page.waitForTimeout(250);
}

/**
 * A resize must settle, and settle at once.
 *
 * The bed is sized from the box it is in, so an app that resizes what it observes can
 * repaint forever. Comparing two late samples does not catch that: a feedback loop can
 * *converge* before the window opens and read as calm. Measuring the total repaints
 * since the resize catches it either way, and is deterministic about it.
 *
 * Four is the budget, from the triggers that legitimately exist: the `resize`
 * listener and the ResizeObserver on the bed, each coalesced to one frame, and one
 * more apiece for the frame in which the new box is actually readable. A loop costs
 * tens -- the one this check caught cost 20 for a single rotation.
 */
async function checkResize(ctx, page, viewport) {
  const read = () => page.evaluate(() => ({ ...window.handpress.counters }));
  const before = await read();
  await page.setViewportSize({ width: Math.round(viewport.width * 0.8), height: Math.round(viewport.height * 0.8) });
  await page.waitForTimeout(1200);
  const after = await read();
  const drift = Object.fromEntries(Object.keys(after).map((k) => [k, after[k] - before[k]]));
  const worst = Math.max(...Object.values(drift));
  check(`${viewport.name}: a resize settles instead of thrashing`, worst <= 4,
    `repainted ${JSON.stringify(drift)} for one resize (budget 4)`);
  const s = await page.evaluate(canvasStats, 'sheet');
  // A quarter of the window it is standing in, not a number of pixels: after the smaller
  // window opened, the paper has to share it with a pull bar pinned to the bottom edge,
  // and a made-up sheet has a wide box to fit. An absolute floor here quietly preferred the
  // bar being overlapped -- which is what a 150 px floor in the bed's budget used to buy,
  // and what the check further up this file exists to forbid.
  check(`${viewport.name}: and leaves a usable sheet`, s.h > 0.2 * Math.round(viewport.height * 0.8) && s.mean > 120,
    `${Math.round(s.w)}x${Math.round(s.h)} px, mean ${s.mean.toFixed(0)}`);
  // The line under the bed belongs to the sheet, not to the moment it was pulled. It used
  // to be written only by the pull, so a rotation -- or any resize, which is what a phone
  // does on a bus -- left an inked sheet with nothing under it.
  const said = await page.evaluate(() => document.getElementById('bedHint').textContent);
  check(`${viewport.name}: and the resize keeps the line under the sheet`,
    /printer's proof|clean pull|short ink|foul work|pale|set-off|other settings|is not on this paper|work them|damp the paper/.test(said),
    said.slice(0, 52) || '(blank)');
  await ctx.close();
}

async function captureGolden(page, viewport, name) {
  const state = STATES[name];
  if (state.build) await state.build(page);
  if (state.recipe) await rig(page, state.recipe);
  if (state.pull) {
    await page.evaluate(() => window.handpress.pull());
    await page.waitForTimeout(650);
  }
  if (state.after) await state.after(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(150);
  const file = `${viewport.name}-${name}.png`;
  const shot = path.join(outDir, file);
  await page.screenshot({ path: shot });
  const dir = goldenDir(root);
  if (shouldUpdate()) {
    // Recording a frame that has not moved leaves the committed bytes alone. Playwright's
    // encoder does not hand back the same file twice for the same picture -- the run that
    // recorded four baselines changed the pixels of one of them and the bytes of all four --
    // and "look at everything git says is modified" is only a review list if recording what
    // did not change keeps the tree clean.
    const against = path.join(dir, file);
    const moved = !existsSync(against)
      || (await comparePng(page, shot, against, { maxDiffFraction: 0 })) !== null;
    if (moved) writeBaseline(dir, file, readFileSync(shot));
    console.log(`  ${moved ? 'recorded' : 'unchanged'} ${file}`);
    return;
  }
  if (!listGoldens(dir).includes(file)) {
    check(`golden ${file}`, false, `no baseline committed in ${path.relative(root, dir)}`);
    return;
  }
  const diff = await comparePng(page, shot, path.join(dir, file));
  check(`golden ${file}`, diff === null, diff === null ? `matches on ${engineName}` : `${diff} (on ${engineName})`);
}

/**
 * The minute a sheet spends wet.
 *
 * The press says "the sheet below is wet" in words; the paper now says it too, with a sheen
 * (`src/page.html`). What is worth a check is that they are one fact and that the sheen goes
 * on its own: drying is the only thing in this shop that happens while a visitor touches
 * nothing, and a sheen that outlived the water would teach the opposite of what it means.
 *
 * Its own page, and the desktop only. The wait is the press's own window rather than a
 * timeout someone picked, and paying it in four aspects buys nothing a viewport could
 * disagree about -- the sheen is a class on one element and the window is one clock.
 */
async function checkWet(page, viewport) {
  const seen = () => page.evaluate(() => ({
    sheen: document.querySelector('.sheetwrap').classList.contains('wet'),
    said: document.getElementById('bedHint').textContent.toLowerCase(),
    // The cards, not the ring inside each card: a bare `.wet` sweep counts both.
    wetCards: document.querySelectorAll('#shelves > *.wet').length,
  }));
  const dryMs = await page.evaluate(() => window.handpress.dryMs());
  // Before anybody touches anything: the arrival sheet is the shop's own proof, printed
  // seconds ago, and the rack already says so. The bed used to be the one view that kept
  // quiet about it.
  const arrival = await seen();
  check(`${viewport.name}: the proof the shop pulls itself arrives wet`,
    arrival.sheen && arrival.wetCards > 0, `${arrival.wetCards} wet on the shelf`);
  await page.evaluate(() => window.handpress.pull());
  await page.waitForTimeout(700);
  const fresh = await seen();
  check(`${viewport.name}: a sheet fresh off the platen carries the wet sheen`, fresh.sheen,
    `the line under it reads "${fresh.said}"`);
  check(`${viewport.name}: and the rack agrees that a sheet is still wet`, fresh.wetCards > 0,
    `${fresh.wetCards} wet on the shelf`);
  // A second pull is when the warning is actually earned -- the paper below is wet and the
  // new sheet comes down on it. The implication runs one way only, because the line also
  // asks whether the next sheet lands on wet ink, which the sheen does not care about.
  await page.evaluate(() => window.handpress.pull());
  await page.waitForTimeout(700);
  const again = await seen();
  check(`${viewport.name}: a line that says a sheet is wet finds a wet sheet`,
    !/sheet below is wet/.test(again.said) || again.sheen, again.said);
  // The class is not the claim. A wash a reader cannot see teaches nothing whatever the DOM
  // says, and the first version of this one could not be seen: a veil of white at 14% over
  // paper at 244 of luma adds one and a half, inside the 3.4 the paper's texture already
  // moves. Damp paper scatters less, so the honest cue is a darker sheet with a gloss on it,
  // and that is measurable off the composited pixels -- with the direction pinned as well as
  // the size, because a regression back to a lighter wash has to be caught by something.
  await awaitSheen(page);
  const wetLeaf = await leafFrame(page);
  // The rack's card carries the same water, because the prose has always said the rack is
  // where the drift shows and the card said it with a 13 px dot. Three claims, none of which
  // the dot's class can carry: the film is *there*, it lies over the print and not over the
  // word under it, and it is promised the press's own window rather than a duration somebody
  // chose nearby -- `wetUntil` is the authority and the transition is a second reading of it.
  const filmNow = await page.evaluate(() => {
    const card = document.querySelector('#shelves > *');
    const film = card.querySelector('.film');
    if (!film) return null;
    const f = film.getBoundingClientRect();
    const cv = card.querySelector('canvas').getBoundingClientRect();
    const tag = card.querySelector('.tag').getBoundingClientRect();
    return { opacity: Number(getComputedStyle(film).opacity),
      dur: Number(getComputedStyle(film).transitionDuration.replace('s', '')) * 1000,
      off: [Math.abs(f.left - cv.left), Math.abs(f.top - cv.top),
        Math.abs(f.right - cv.right), Math.abs(f.bottom - cv.bottom)],
      overWord: f.bottom > tag.top };
  });
  const wetCard = await page.locator('#shelves > :first-child canvas').screenshot();
  check(`${viewport.name}: the wet sheet on the rack wears the leaf's water, not only a dot`,
    filmNow !== null && filmNow.opacity > 0.9 && !filmNow.overWord
      && filmNow.off.every((d) => d <= 1),
    JSON.stringify(filmNow));
  check(`${viewport.name}: and the card is given the press's own drying window, not a nearby one`,
    filmNow !== null && Math.abs(filmNow.dur - dryMs) <= 1000,
    `transition ${filmNow === null ? 'none' : `${filmNow.dur.toFixed(0)} ms`} against dryMs ${dryMs}`);
  // The part nothing else can reach: no click, no repaint, only the tick and the press's
  // own seconds. Six more than the window, because the tick that takes the sheen off runs
  // on five, and a claim about expiry has to wait for the machinery that expires it.
  // Wait for the shop to finish of its own accord, and do not read at a fixed instant.
  //
  // The marks are cleared by the press's own expiry; reading at `dryMs + 6 s` instead asks
  // whether the runner delivered a timer, which is a fact about GitHub's CPU and not about
  // drying. `observed` 2026-12-05: CI failed exactly that way -- one card still wet 7.2 s
  // after its `wetUntil`, the sheen already gone, nothing touched. So the wait is on the
  // observable, with a bound loose enough (a minute on a 45 s window) that only a mark which
  // really never leaves can fail it. Nothing is clicked or typed while waiting, which is the
  // claim the sentence makes.
  const bound = dryMs + 60000;
  const waitedAt = Date.now();
  let dry = null;
  for (let i = 0; i < 240 && dry === null; i++) {
    const s = await seen();
    if (!s.sheen && s.wetCards === 0) dry = { ...s, ms: Date.now() - waitedAt };
    else await page.waitForTimeout(500);
  }
  if (dry === null) dry = { ...(await seen()), ms: Date.now() - waitedAt };
  // How far past the last sheet's own `wetUntil` the marks actually went, which is the
  // tightness of the agreement. Reported rather than asserted: a contended runner can
  // deliver any timer late, and the sentence above is the claim that has to hold.
  const pastMs = await page.evaluate(() => {
    const r = window.handpress.run();
    return r.length === 0 ? null : Date.now() - Math.max(...r.map((i) => i.wetUntil));
  });
  await awaitSheen(page);
  const tones = await compareLeaves(page, wetLeaf, await leafFrame(page));
  if (tones.mismatch) {
    check(`${viewport.name}: the leaf can be photographed twice at one size`, false, tones.mismatch);
  } else {
    check(`${viewport.name}: and the paper itself reads wet, then reads dry again`,
      tones.wet < tones.dry - 10 && tones.darkerShare > 0.9,
      `wet ${tones.wet.toFixed(1)} against dry ${tones.dry.toFixed(1)} of luma, `
      + `${(100 * tones.darkerShare).toFixed(1)}% of the leaf darker while it was wet`);
  }
  // The same claim the leaf gets, on the card: the wash is a thing a reader sees, in the
  // pixels the browser composited, and it goes the right way -- wet darker, dry brighter --
  // with nobody touching anything between the two frames.
  const filmEnd = await page.evaluate(() => {
    const film = document.querySelector('#shelves > * .film');
    return film === null ? null : Number(getComputedStyle(film).opacity);
  });
  check(`${viewport.name}: and the card's water is gone by the time the sheet's is`,
    filmEnd === 0, `film opacity ${filmEnd}`);
  const tonesCard = await compareLeaves(page, wetCard.toString('base64'),
    (await page.locator('#shelves > :first-child canvas').screenshot()).toString('base64'));
  if (tonesCard.mismatch) {
    check(`${viewport.name}: the card can be photographed twice at one size`, false, tonesCard.mismatch);
  } else {
    check(`${viewport.name}: so a card on the rack reads wet, then reads dry`,
      tonesCard.wet < tonesCard.dry - 10,
      `wet ${tonesCard.wet.toFixed(1)} against dry ${tonesCard.dry.toFixed(1)} of luma`);
  }
  // The present-tense warning, not the word: a sheet that took a set-off says "the sheet
  // below was still wet and marked this one" for the rest of the day, and it is right to.
  check(`${viewport.name}: and the sheen goes when the water does, with nothing touched`,
    !dry.sheen && !/sheet below is wet/.test(dry.said) && dry.wetCards === 0,
    `after waiting ${Math.round(dry.ms / 1000)} s for a ${dryMs / 1000} s window (bound `
    + `${Math.round(bound / 1000)} s): sheen ${dry.sheen}, ${dry.wetCards} wet on the shelf, `
    + `line "${dry.said}"`);
  // The other direction, which is the half a fixed pause could never see: a mark that leaves
  // *early* teaches that the water went when it did not, and a rack that under-reports wet
  // paper is the one fault that costs a printer a ruined sheet.
  check(`${viewport.name}: and no mark leaves before its own water does`,
    pastMs !== null && pastMs >= 0,
    `${pastMs === null ? 'no sheets' : `${pastMs} ms`} since the last sheet's wetUntil, `
    + `${dry.wetCards} marks still on the shelf`);
}

/**
 * The press's voice, measured rather than heard.
 *
 * Nobody in this loop has ears, and a screenshot cannot see a sound, so the claim is made
 * the way every other claim here is made: off the numbers. `src/sound.js` exports the two
 * graph builders it uses, and the check renders them through an `OfflineAudioContext` --
 * which needs no sound device, no speaker and no audio policy, renders at a fixed sample
 * rate from a fixed noise bed, and therefore answers with the same figure every run. What
 * is asserted is what the README says the voice *is*: a rendering of the platen's force and
 * the paper's dampness, in the direction a body would get louder or duller.
 *
 * Its own page, because it is the only check that switches the sound on, and a page with a
 * live AudioContext is a state nothing else here should inherit.
 */
async function checkVoice(page, viewport) {
  const tag = viewport.name;
  const render = (kind, options) => page.evaluate(async ([k, o]) => {
    const sr = 44100;
    const oc = new OfflineAudioContext(1, Math.round(sr * 0.8), sr);
    window.handpress.sound[k](oc, { ...o, at: 0.02 });
    const d = (await oc.startRendering()).getChannelData(0);
    let peak = 0, energy = 0, last = 0, winPeak = 0, winStart = 0;
    for (let i = 0; i < d.length; i++) {
      const a = Math.abs(d[i]);
      if (a > peak) peak = a;
      energy += d[i] * d[i];
      if (a > 0.0005 * Math.max(1, peak)) last = i;
      if (a > winPeak) { winPeak = a; winStart = i; }
    }
    // Crossings inside the loudest 40 ms: a cheap proxy for "where did the ear put this".
    let sign = 0, crossings = 0;
    for (let i = winStart; i < Math.min(d.length, winStart + Math.round(sr * 0.04)); i++) {
      const s = d[i] >= 0 ? 1 : -1;
      if (sign !== 0 && s !== sign) crossings++;
      sign = s;
    }
    // And how much of the energy a 300 Hz one-pole keeps, which is the difference between a
    // thud and a hiss.
    const k2 = 1 - Math.exp(-2 * Math.PI * 300 / sr);
    let lp = 0, lpEnergy = 0;
    for (let i = 0; i < d.length; i++) { lp += k2 * (d[i] - lp); lpEnergy += lp * lp; }
    return {
      peak: Math.round(peak * 1000) / 1000,
      tailMs: Math.round((last / sr) * 1000),
      lowShare: Math.round((lpEnergy / Math.max(energy, 1e-12)) * 100) / 100,
      approxHz: Math.round(crossings / 2 / 0.04),
    };
  }, [kind, options]);

  // Before anything is clicked: the page must not own an audio context. A context created
  // without a gesture is either a policy violation or a silent tab, and both are the app's
  // problem, not the browser's.
  const quiet = await page.evaluate(() => window.handpress.voice());
  check(`${tag}: the press opens no audio device before a hand moves`,
    quiet.active === false && quiet.on === true, JSON.stringify(quiet));

  const soft = await render('impression', { force: 0.2, damp: 0.35 });
  const shop = await render('impression', { force: 0.5, damp: 0.35 });
  const hard = await render('impression', { force: 0.95, damp: 0.35 });
  check(`${tag}: a harder throw is a louder press`,
    hard.peak >= 2 * soft.peak && shop.peak > soft.peak && hard.peak > shop.peak,
    `peak ${soft.peak} at 0.2, ${shop.peak} at 0.5, ${hard.peak} at 0.95`);
  check(`${tag}: and what it makes is a thud, not a hiss`,
    shop.lowShare >= 0.6 && shop.approxHz > 60 && shop.approxHz < 500 && shop.tailMs < 400,
    `${(100 * shop.lowShare).toFixed(0)}% of the energy under 300 Hz, about ${shop.approxHz} Hz, `
    + `gone by ${shop.tailMs} ms`);

  const soggy = await render('impression', { force: 0.95, damp: 0.9 });
  const crispPull = await render('impression', { force: 0.95, damp: 0.05 });
  check(`${tag}: a damp sheet cushions the iron`,
    soggy.peak < crispPull.peak && soggy.approxHz < crispPull.approxHz,
    `damp ${soggy.peak} at about ${soggy.approxHz} Hz against dry `
    + `${crispPull.peak} at about ${crispPull.approxHz} Hz`);

  // The paper's own voice, which is the sound the app's copy has always promised: "the
  // sheets begin to sound different when you turn them over".
  const dryPaper = await render('handling', { damp: 0 });
  const wetPaper = await render('handling', { damp: 1 });
  check(`${tag}: a dry sheet crackles and a wet one flops`,
    dryPaper.approxHz > wetPaper.approxHz && dryPaper.tailMs < wetPaper.tailMs,
    `dry about ${dryPaper.approxHz} Hz over ${dryPaper.tailMs} ms against wet `
    + `about ${wetPaper.approxHz} Hz over ${wetPaper.tailMs} ms`);
  check(`${tag}: and the paper never drowns the press`,
    dryPaper.peak < shop.peak && wetPaper.peak < shop.peak,
    `handling peaks ${dryPaper.peak} and ${wetPaper.peak} against the pull's ${shop.peak}`);

  // The device opens on a *hand*, not on a call. The shop pulls its own proof before there
  // is anybody to hear it, and a page that opens an audio device before a visitor has decided
  // anything has got the ask wrong, however quiet its intentions. So this is clicked rather
  // than evaluated -- and every `handpress.pull()` in the rest of this file stays silent,
  // which is what makes the assertion below a fact about gestures rather than about pulls.
  await page.click('#pull');
  await page.waitForTimeout(900);
  const pulled = await page.evaluate(() => window.handpress.voice());
  check(`${tag}: a hand on the press opens its voice, and the shop's own proof does not`,
    pulled.active === true && pulled.state !== 'off' && pulled.on === true,
    JSON.stringify(pulled));

  // The sentence the code assembles is not automatically the sentence the page shows: an
  // expression short in a `+`-joined footer ends early by automatic semicolon insertion, and
  // the rest of the string becomes a statement that does nothing. This pin is the cheapest
  // thing that can see that, and it saw one the day it was written.
  const foot = await page.evaluate(() => document.getElementById('foot').textContent);
  check(`${tag}: and the footer says what happens to your copy and to your ears`,
    /Nothing is fetched/.test(foot) && /heard as well as seen/.test(foot), foot.slice(-150));

  // The footer quotes the row by name, in quotation marks, so it has to quote the words that
  // are on the button. `observed` the day the voice shipped: the sentence promised "ring the
  // press" on a page whose row said "silence the press", because the sound starts wanted and
  // nobody had looked at the two of them together. A page that describes its own control in
  // the wrong words teaches the reader that the copy is decoration.
  const namesRow = () => page.evaluate(() => {
    const label = document.getElementById('voice').textContent;
    return { label, quoted: document.getElementById('foot').textContent.includes(`\u201c${label}\u201d`) };
  });
  const sounding = await namesRow();
  check(`${tag}: and the footer names the row that is on the page`, sounding.quoted,
    `the row says "${sounding.label}", quoted in the footer: ${sounding.quoted}`);

  await page.click('#voice');
  const silenced = await namesRow();
  check(`${tag}: the row takes the sound away and both words say so`,
    (await page.evaluate(() => window.handpress.voice())).on === false
    && silenced.label === 'ring the press'
    && (await page.textContent('#voiceN')) === 'silent',
    `"${silenced.label}" / "${await page.textContent('#voiceN')}"`);
  check(`${tag}: and the footer follows the row down to silence`, silenced.quoted,
    `the row says "${silenced.label}", quoted in the footer: ${silenced.quoted}`);

  // Silenced has to mean silenced: the context stays open -- a browser does not hand the
  // device back -- so what can be watched is that the press is not wanted any more and that
  // a pull still does everything else it does.
  const pulls = await page.evaluate(() => window.handpress.counters.pull);
  await page.click('#pull');
  await page.waitForTimeout(900);
  check(`${tag}: and a silenced press still prints a sheet`,
    await page.evaluate(() => window.handpress.counters.pull) === pulls + 1
    && (await page.evaluate(() => window.handpress.voice())).on === false,
    `${pulls} pulls before, ${await page.evaluate(() => window.handpress.counters.pull)} after`);

  await page.click('#voice');
  check(`${tag}: ringing it back is the same door on the way round`,
    (await page.evaluate(() => window.handpress.voice())).on === true
    && (await page.textContent('#voiceN')) === 'sounding',
    await page.textContent('#voice'));
}

/**
 * Wait for the wet sheen to finish the fade it is in.
 *
 * The press raises the sheen as it paints a sheet and the fade takes 1.4 s, so a frame
 * taken at a fixed pause afterwards lands anywhere inside it. `observed` 2026-12-04: CI
 * caught `desktop-firstlook` at 1.45% of pixels while the same commit painted a green frame
 * here, and a probe of three loads found the overlay at 0.56, 0.43 and 0.55 of its opacity
 * at the moment the capture used to fire -- which means every arrival baseline had been
 * painted to whatever depth the clock happened to allow. The fade is worth keeping, because
 * the moment it leaves is the teaching, so what moves is the capture.
 *
 * The endpoint is taken from the page's own state rather than from a number: `>= 1` where
 * the sheet says it is wet, `<= 0` where it does not. Waiting for `opacity === 1` hangs on
 * a dry sheet; waiting only for "not mid-fade" screenshots a dry sheet before the class has
 * landed and calls that settled, which is an unanswered question wearing a green check.
 */
async function awaitSheen(page) {
  await page.waitForFunction(() => {
    const sheet = document.querySelector('.sheetwrap');
    const asked = sheet.classList.contains('wet');
    const painted = parseFloat(getComputedStyle(sheet, '::before').opacity);
    return asked ? painted >= 1 : painted <= 0;
  });
}

/**
 * The leaf as a reader's eye receives it, rather than as the raster holds it.
 *
 * The wet wash is paint over the print, so nothing that reads the canvas can see it -- that
 * is the design, and it is why the wash had to be caught by a screenshot and not by the
 * ink statistics. Returns base64 PNG of the sheet's own box.
 */
async function leafFrame(page) {
  return (await page.locator('.sheetwrap').screenshot()).toString('base64');
}

/**
 * Two frames of the same leaf, compared the way the claim about them is made: the first is
 * the paper while wet, the second after it has given its water up, and nothing else changes
 * between them -- no pull, no fold, no pointer. So the difference is the wash, and the two
 * numbers worth having are how much darker the sheet is overall and whether that darkness
 * is the leaf or a corner of it.
 */
async function compareLeaves(page, wet, dry) {
  return page.evaluate(async ([a, b]) => {
    const load = (data) => new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('could not decode a PNG'));
      img.src = `data:image/png;base64,${data}`;
    });
    const [ia, ib] = await Promise.all([load(a), load(b)]);
    if (ia.width !== ib.width || ia.height !== ib.height) {
      return { mismatch: `${ia.width}x${ia.height} vs ${ib.width}x${ib.height}` };
    }
    const grab = (img) => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const g = canvas.getContext('2d');
      g.drawImage(img, 0, 0);
      return g.getImageData(0, 0, canvas.width, canvas.height).data;
    };
    const da = grab(ia);
    const db = grab(ib);
    const luma = (d, i) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    let sumWet = 0;
    let sumDry = 0;
    let darker = 0;
    for (let i = 0; i < da.length; i += 4) {
      const la = luma(da, i);
      const lb = luma(db, i);
      sumWet += la;
      sumDry += lb;
      if (la < lb - 1) darker += 1;
    }
    const n = da.length / 4;
    return { wet: sumWet / n, dry: sumDry / n, darkerShare: darker / n };
  }, [wet, dry]);
}

for (const viewport of VIEWPORTS) {
  for (const name of viewport.goldens) {
    const { ctx, page, problems } = await openPage(browser, viewport);
    await captureGolden(page, viewport, name);
    check(`${viewport.name}-${name}: painted without console trouble`, problems.length === 0, problems.join(' | '));
    await ctx.close();
  }

  // Its own page, and it must be a fresh one: this is the pull the page makes before
  // anybody touches it, and it can only be witnessed from before the first script runs.
  await checkArrival(browser, viewport);

  // Its own page, because it spends two sheets. See the note on `checkGlass`.
  const glass = await openPage(browser, viewport);
  await checkGlass(glass.page, viewport);
  check(`${viewport.name}: the glass left its page able to draw`, glass.problems.length === 0, glass.problems.join(' | '));
  await glass.ctx.close();

  // Its own page, one aspect, and the only place the sound is switched on.
  if (viewport.name === 'desktop') {
    const sounding = await openPage(browser, viewport);
    await checkVoice(sounding.page, viewport);
    check(`${viewport.name}: the voice left its page able to draw`, sounding.problems.length === 0,
      sounding.problems.join(' | '));
    await sounding.ctx.close();
  }

  // Its own page, and one aspect: it waits out the press's drying window on purpose.
  if (viewport.name === 'desktop') {
    const wet = await openPage(browser, viewport);
    await checkWet(wet.page, viewport);
    check(`${viewport.name}: the wet sheet left its page able to draw`, wet.problems.length === 0,
      wet.problems.join(' | '));
    await wet.ctx.close();
  }

  // Its own page: it spends sheets at both ends of the ink, and a sheet pulled wrong on
  // purpose is a state none of the checks above should inherit.
  const ringed = await openPage(browser, viewport);
  await checkRing(ringed.page, viewport);
  check(`${viewport.name}: the ring left its page able to draw`, ringed.problems.length === 0,
    ringed.problems.join(' | '));
  await ringed.ctx.close();

  // Its own page: it puts the press on a slower clock and pulls on it, and the sheet that
  // comes off is pulled to a schedule no other check is written against.
  const plate = await openPage(browser, viewport);
  await checkPlateDescent(plate.page, viewport);
  check(`${viewport.name}: the slow plate left its page able to draw`, plate.problems.length === 0,
    plate.problems.join(' | '));
  await plate.ctx.close();

  // Its own page: it lifts the paper off the bed and re-charges the balls to do it, which is
  // a state none of the checks above expects to find underneath it.
  const forme = await openPage(browser, viewport);
  await checkForme(forme.page, viewport);
  check(`${viewport.name}: the lifted sheet left its page able to draw`, forme.problems.length === 0, forme.problems.join(' | '));
  await forme.ctx.close();

  // Its own pages, three of them: it runs a press into the dirt and photographs the same
  // pull off a clean form and a fouled one, which cannot be done on paper already used.
  await checkDirt(browser, viewport);

  // Its own page: it answers the lever, and the ask only lives on a day nobody has pulled on.
  await checkInvitation(browser, viewport);

  // Its own page too: it works a whole commission, and a press that has served an order is
  // a state no other check expects to find.
  const orders = await openPage(browser, viewport);
  await checkOrders(orders.page, viewport);
  check(`${viewport.name}: the order book left its page able to draw`, orders.problems.length === 0, orders.problems.join(' | '));
  await orders.ctx.close();

  // Its own page: this one changes the copy on purpose, and every other check expects the
  // copy the page opens with.
  const proof = await openPage(browser, viewport);
  await checkProof(proof.page, viewport);
  check(`${viewport.name}: the proof strip left its page able to draw`, proof.problems.length === 0, proof.problems.join(' | '));
  await proof.ctx.close();

  const { ctx, page, problems } = await openPage(browser, viewport);
  check(`${viewport.name}: the page runs clean`, problems.length === 0, problems.join(' | '));
  await checkFrame(page, viewport);
  await checkReading(page, viewport);
  await checkPull(page, viewport);
  await checkShop(page, viewport);
  await checkImpose(page, viewport);
  if (viewport.name === 'phone-landscape') {
    await checkCockpit(page, viewport);
  } else {
    await checkVerso(page, viewport);
    await checkPages(page, viewport);
    await checkLeading(page, viewport);
    await checkInk(page, viewport);
    await checkBite(page, viewport);
  }
  // Last, because it is the one check that leaves the press in a state nobody else wants:
  // it starves the balls on purpose to make the next print unmistakable, and the sheet it
  // pulls is therefore nearly inkless. Set-off is measured off the last print -- a ghost is
  // ink that came off the sheet underneath -- so a check that runs after this one and
  // assumes a printed sheet behind it would be reading a pale one. Nothing here does, and
  // this is where that is kept true.
  await checkPlaten(page, viewport);
  check(`${viewport.name}: every gesture left the page able to draw`, problems.length === 0, problems.join(' | '));
  await checkResize(ctx, page, viewport);
}

/*
 * Taking the sheet away.
 *
 * The one verb whose object leaves the page, so the check is about the file rather than the
 * button: that it is a PNG; that it is the bed's own raster rather than the canvas this
 * window shrank it to; and that the two are the same picture -- mean blackness counted
 * independently off each bitmap, after decoding the file the way a visitor's viewer would.
 * That last one is what stops the export being a second rendering of a press that merely
 * looks like the one on the bed.
 */

async function checkKept(browser) {
  const { ctx, page, problems } = await openPage(browser, { width: 1280, height: 800 });
  await page.evaluate(() => window.handpress.set({ ink: 0.6, pressure: 0.55, damp: 0.4 }));
  await page.evaluate(() => window.handpress.pull());
  await page.waitForFunction(() => !window.handpress.busy());
  const out = await page.evaluate(async () => {
    const luma = (cv) => {
      const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
      let t = 0;
      for (let i = 0; i < d.length; i += 4) t += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
      return t / (d.length / 4);
    };
    // Asked as a question rather than a call, so that a build without the verb reports a
    // failed check instead of throwing partway through the suite.
    if (typeof window.handpress.png !== 'function') return { missing: 'the press offers no png() to ask for' };
    const png = await window.handpress.png();
    if (png === null) return { missing: 'nothing on the bed to save' };
    const head = Array.from(new Uint8Array(await png.blob.slice(0, 8).arrayBuffer()));
    const img = new Image();
    img.src = URL.createObjectURL(png.blob);
    await new Promise((res, rej) => {
      img.onload = res;
      img.onerror = () => rej(new Error('the PNG would not decode'));
    });
    const file = document.createElement('canvas');
    file.width = img.width;
    file.height = img.height;
    file.getContext('2d').drawImage(img, 0, 0);
    const sheet = document.getElementById('sheet');
    document.getElementById('keep').click();
    return {
      head, bytes: png.blob.size, name: png.name,
      declared: [png.w, png.h], decoded: [img.width, img.height],
      bed: [sheet.width, sheet.height], bedCss: Math.round(sheet.getBoundingClientRect().width),
      fileLuma: luma(file), bedLuma: luma(sheet),
    };
  });
  await page.waitForTimeout(400);
  const said = await page.evaluate(() => document.getElementById('kept')?.textContent.trim() ?? '');
  // Every measurement is read out with the shape it would have had if nothing came back, so
  // that a build without the verb fails all five by name instead of throwing on the way to
  // the first one. An absent feature is a reportable result; a stack trace is not.
  const head = (out.head ?? []).join(',');
  const [fileW, fileH] = out.decoded ?? [0, 0];
  const [bedW, bedH] = out.bed ?? [0, 0];
  const [askedW] = out.declared ?? [0];
  const name = out.name ?? '';
  const lumaGap = Math.abs((out.fileLuma ?? 999) - (out.bedLuma ?? 0));
  check('the sheet saves as a PNG', head === '137,80,78,71,13,10,26,10',
    out.missing ?? `head ${head}`);
  // The file is the press's raster: as wide as the bed's source says, and wider than the
  // canvas the window drew, which is the whole point of taking it away.
  check('the saved sheet is the press\u2019s own raster, not the screen\u2019s',
    fileW === askedW && fileW > bedW,
    out.missing ?? `file ${fileW} x ${fileH}, bed canvas ${bedW} x ${bedH} at ${out.bedCss} css px`);
  check('the saved sheet is the sheet on the bed', lumaGap < 4,
    out.missing ?? `file ${out.fileLuma.toFixed(1)} of 255 against the bed\u2019s ${out.bedLuma.toFixed(1)}`);
  check('the file is named for the paper it is',
    /^handpress-leaf-\d{4}-\d{2}-\d{2}-\d{4}\.png$/.test(name), out.missing ?? name);
  check('the press says what it wrote', said.includes('samples') && said.includes(name),
    out.missing ?? said.slice(0, 90));
  check('taking the sheet leaves the page able to draw', problems.length === 0, problems.join(' | '));
  await ctx.close();
}


await checkSharpness(browser);
await checkPaperRoom(browser);
await checkKept(browser);
/*
 * The shop's own account, taken and printed.
 *
 * The colophon is the one text in this app that a visitor may carry out of the shop as a
 * printed page, and it is the one text the press writes about itself -- so the check is not
 * that the words are on the page but that they are the *right* words about the day. They are
 * read back twice, from the docket and from the copy, and compared, because the two are
 * separate consumers of one tally and the failure worth catching is one of them drifting.
 * The paper count comes from the rack itself, which is the fact behind both.
 */
async function checkColophon(browser) {
  const { ctx, page, problems } = await openPage(browser, { width: 1280, height: 800 });
  const chip = '#dayPreset';
  const present = await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    const row = document.getElementById('presets');
    return el !== null && row !== null && row.contains(el);
  }, chip);
  check('the stick offers the day itself as copy', present, '#dayPreset beside the period texts');

  // Two sheets first, because an account of nothing is an account of the shop's own proof,
  // and one sheet, because the plural is where a counted sentence goes wrong.
  await page.evaluate(() => window.handpress.set({ ink: 0.6, pressure: 0.55, damp: 0.4 }));
  await page.evaluate(() => window.handpress.pull());
  await page.waitForFunction(() => !window.handpress.busy());
  await page.evaluate(() => window.handpress.pull());
  await page.waitForFunction(() => !window.handpress.busy());

  await page.click(chip);
  await page.waitForTimeout(300);
  const taken = await page.evaluate(() => ({
    words: document.getElementById('copy').value,
    size: window.handpress.state.size,
    sizeSlider: Number(document.getElementById('size').value),
    dayline: document.getElementById('dayline').textContent,
    sheets: new Set(window.handpress.run().map((i) => i.paper ?? i.id)).size,
    pulls: window.handpress.run().length,
    pressed: document.getElementById('dayPreset').getAttribute('aria-pressed'),
  }));
  check('taking the day writes it into the stick, and says which chip is set',
    /This day.s work, set and pulled in this shop/.test(taken.words) && taken.pressed === 'true',
    `${taken.words.slice(0, 60)} | pressed ${taken.pressed}`);
  check('and the account is the day the rack holds',
    taken.words.includes(`${taken.sheets} sheets of paper`),
    `${taken.dayline} | ${taken.sheets} sheets in the rack`);
  // The two consumers of one tally: every figure the docket printed has to be in the
  // sentence too, or the shop is telling two stories about the same paper.
  const docket = [...taken.dayline.matchAll(/(\d+)\s+(sheet[s]?|formes|[^,.;]+)/g)]
    .map((m) => [Number(m[1]), m[2].replace(/\.$/, '')]);
  const drift = docket.filter(([n, kind]) => {
    const paper = kind.startsWith('sheet') ? `${n} sheet${n === 1 ? '' : 's'} of paper` : `${n} ${kind}`;
    return !taken.words.includes(paper);
  });
  check('the docket and the colophon tell one story about the same paper', drift.length === 0,
    `${taken.dayline} against ${taken.words.slice(0, 76)}`);
  check('a colophon is set as a display text, and the stick says so',
    taken.size === 18 && taken.sizeSlider === 18 && taken.words.includes('Set in 18 point'),
    `state ${taken.size}, slider ${taken.sizeSlider}`);
  check('and the book is not said to be ended until it is served',
    !/Here ends the book/.test(taken.words), taken.words.slice(0, 40));

  // Print the account. It is copy like any other, so the press owes it the same ink, the
  // same wear and the same reckoning -- and the next account has to include it.
  await page.evaluate(() => window.handpress.pull());
  await page.waitForFunction(() => !window.handpress.busy());
  const printed = await page.evaluate(async () => {
    const d = document.getElementById('sheet').getContext('2d').getImageData(0, 0,
      document.getElementById('sheet').width, document.getElementById('sheet').height).data;
    let dark = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] < 120) dark += 1;
    return { dark: dark / (d.length / 4), sheets: new Set(window.handpress.run().map((i) => i.paper ?? i.id)).size };
  });
  check('the account of the day comes off the press like any other sheet', printed.dark > 0.002,
    `${(printed.dark * 100).toFixed(2)}% of it is mark`);
  await page.click(chip);
  await page.waitForTimeout(200);
  const again = await page.evaluate(() => ({
    words: document.getElementById('copy').value,
    sheets: new Set(window.handpress.run().map((i) => i.paper ?? i.id)).size,
  }));
  check('and printing the account puts it in the account',
    again.words.includes(`${again.sheets} sheets of paper`) && again.sheets === printed.sheets,
    `${again.sheets} sheets | ${again.words.slice(0, 60)}`);
  check('the shop kept its own books while it wrote about itself', problems.length === 0, problems.join(' | '));
  await ctx.close();
}


await checkColophon(browser);

/*
 * A forme stays locked up; the paper does not.
 *
 * This is the arithmetic the order book is built on. A printer pulls a forme, takes the
 * sheet off, and lays another one on the same chase -- that is what a forme is *for*, and
 * it is why a commission that buys eight sheets costs sixteen pulls rather than eight. The
 * press used to answer "is this a new piece of paper" by asking whether the bed still held
 * a forme, which is a question whose answer never changes once a chase is standing: so the
 * second, third and eighth impression of a forme all landed on one paper, the ledger took
 * each of them as a whole sheet, and a book of sixty pulls finished in forty-one while the
 * day's own line claimed three sheets of paper for it.
 *
 * The rule these checks hold is the physical one: a fresh sheet begins when the side about
 * to be pulled is already inked on the paper under the chase. Part A says that about the
 * paper; part B says it about the money, and needs an order whose terms match the make-up,
 * which means serving the two leaf commissions first. That is sixteen pulls, and they are
 * the price of testing the thing the game actually rests on.
 */
async function checkImpressions(browser) {
  const { ctx, page } = await openPage(browser, { width: 1280, height: 800 });
  // Part B hands sixteen leaf sheets to the ledger, one after another, so it is the same
  // problem as the order walk: at the shop's own film the second sheet onwards are set-off
  // and nothing is owed for them, which is correct and not what is being claimed. Thin
  // film, and the paper keeps counting.
  await rig(page, { ink: THIN, pressure: 0.5, damp: 0.35 });

  const ledger = () => page.evaluate(() => ({
    papers: new Set(window.handpress.run().map((i) => i.paper ?? i.id)).size,
    forms: window.handpress.run().length,
    sides: window.handpress.run().slice(0, 6).map((i) => i.formSide),
    paper: [...new Set(window.handpress.run().slice(0, 6).map((i) => i.paper))],
    dayline: document.getElementById('dayline').textContent,
    job: window.handpress.job(),
  }));
  const pull = async () => {
    await page.evaluate(() => window.handpress.pull());
    await page.waitForFunction(() => !window.handpress.busy());
    await page.waitForTimeout(60);
    return ledger();
  };
  // The press says "turn the sheet with the arrows", plural, and which of the two is live
  // depends on which side you are standing on: at the last forme of a sheet the way on is
  // back to the first one. Take whichever arrow is offered, as a pair of hands would.
  const turn = async () => {
    const picked = await page.evaluate(() => {
      for (const id of ['nextPage', 'prevPage']) {
        const b = document.getElementById(id);
        if (!b.disabled) { b.click(); return id; }
      }
      return null;
    });
    await page.waitForTimeout(90);
    return picked;
  };
  const hint = () => page.evaluate(() => document.getElementById('bedHint').textContent);
  // The bench tended before every pull, so that nothing in part B can be blamed on the
  // shop drifting out of true rather than on the paper being miscounted.
  const tended = async () => {
    await page.evaluate(() => {
      const s = window.handpress.shop(); const st = window.handpress.state;
      const tap = (id) => {
        const b = document.getElementById(id);
        if (!b.disabled) b.click();
      };
      // The same policy tools/drive-book.mjs runs: beat, dress a pile that has fallen
      // short, and wipe once the form crosses the point its own row wakes at. Skipping the
      // cloth is how the first cut of this walk lost eight sheets to a tint.
      if (s.charge < st.ink * 0.9) tap('beatInk');
      if (s.wet < st.damp - 0.02) tap('wetPile');
      if (s.grime > 0.25) tap('wipeForm');
    });
    await page.waitForTimeout(40);
    return pull();
  };

  const proof = await ledger();
  check('the shop\u2019s own proof is one piece of paper on the day',
    proof.papers === 1 && proof.forms === 1, `${proof.papers} papers over ${proof.forms} pulls`);

  await page.evaluate(() => window.handpress.set({ makeUp: 'quarto' }));
  await page.waitForTimeout(150);
  const first = await pull();
  check('the first side of a quarto is half of a new paper',
    first.papers === 2 && first.sides[0] === 0 && first.job.done === 0,
    `${first.papers} papers, side ${first.sides[0]}, ${JSON.stringify(first.job)}`);

  await turn();
  const second = await pull();
  check('and turning it over finishes that same paper, not a second one',
    second.papers === 2 && second.sides[0] === 1 && second.paper[0] === first.paper[0],
    `${second.papers} papers; ${second.paper[0]} against ${first.paper[0]}`);

  // Here is the whole bug in one gesture: the chase is still standing, so the press has to
  // understand that a third pull is fresh paper rather than the same leaf printed twice.
  await turn();
  const third = await pull();
  check('a forme keeps its chase, but a second impression is a new piece of paper',
    third.papers === 3 && third.sides[0] === 0 && third.paper[0] !== second.paper[0],
    `${third.papers} papers over ${third.forms} pulls; ${JSON.stringify(third.paper)}`);

  // The sentence under the bed is the press telling anybody what it wants next, and once a
  // forme is being worked that is a question about the paper: the metal keeps both sides
  // inked for good, so a line keyed to the metal says "both formes are printed" above a sheet
  // nothing has been printed on at all. Both halves of the distinction are pinned here, on
  // the two pulls where the chase and the paper disagree.
  check('the line under the sheet speaks about the paper, not the metal, mid-impression',
    /this forme is printed/.test(await hint()), await hint());
  await turn();
  check('and it knows a fresh sheet on a worked chase from a finished one',
    /a fresh sheet is on the chase/.test(await hint()), await hint());
  const fourth = await pull();
  check('the day counts the paper the press made, not the pulls it did',
    fourth.papers === 3 && fourth.forms === 5 && /3 sheets/.test(fourth.dayline),
    `${fourth.dayline} | ${fourth.forms} pulls`);
  check('and the bed still reads as a folded sheet, chase and all',
    await page.evaluate(() => window.handpress.sheet().foldable), 'sheet().foldable false');

  // Part B: the ledger, against an order whose terms the make-up actually matches. That
  // means walking past the two commissions that buy leaves, which is what a player does
  // first anyway; the make-up goes back to leaf to do it, because every pull above is a
  // quarto and a quarto pays nothing toward either of them.
  await page.evaluate(() => window.handpress.set({ makeUp: 'leaf' }));
  await page.waitForTimeout(150);
  for (let i = 0; i < 16; i++) await tended();
  const toFolio = await page.evaluate(() => {
    // forme 0 because the walk above ended wherever the quarto left it, and the sequence
    // below is stated as first side, second side, third pull, fourth.
    window.handpress.set({ makeUp: 'folio', forme: 0 });
    return window.handpress.job();
  });
  await page.waitForTimeout(150);
  check('the two leaf commissions are served and a folio order is up',
    toFolio.at === 2, JSON.stringify(toFolio));

  const f1 = await pull();
  check('a folio\u2019s first side owes its second before the order is owed anything',
    f1.job.done === 0, `${f1.job.done} of ${JSON.stringify(f1.job)}`);
  await turn();
  const f2 = await pull();
  check('and the pair, together, is one sheet',
    f2.job.done === 1, `${f2.job.done} of ${JSON.stringify(f2.job)}`);
  // The failing case, stated as the order's own claim: impressions are paid for, sheets are
  // not. Three pulls on a standing chase have made one finished sheet and one half of
  // another, so nothing is owed for the third.
  await turn();
  const f3 = await pull();
  check('a third impression is not a second finished sheet',
    f3.job.done === 1, `${f3.job.done} of ${JSON.stringify(f3.job)}`);
  await turn();
  const f4 = await pull();
  check('and the fourth one is',
    f4.job.done === 2, `${f4.job.done} of ${JSON.stringify(f4.job)}`);

  await ctx.close();
}

await checkImpressions(browser);

await browser.close();

if (failures.length > 0) {
  console.log(`\n${failures.length} browser check(s) FAILED on ${engineName}`);
  process.exit(1);
}
console.log(`\nall browser checks passed on ${engineName}`);

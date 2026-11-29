/*
 * tools/capture-card.mjs -- paint the pictures this repo publishes.
 *
 *   node tools/capture-card.mjs            # docs/thumb.png, the 2:1 front-page card
 *   node tools/capture-card.mjs pale       # docs/shot-pale.png
 *   node tools/capture-card.mjs foul       # docs/shot-foul.png
 *
 * Every state goes in through the app's own hook, in the same numbers the browser check
 * uses, so a picture is a fact about the code and not about when somebody pressed a
 * button. BROWSER=firefox works where Chromium cannot start; the figures are the page
 * either way, and the composition does not depend on which engine drew it.
 *
 * The card is the whole press at the ink it ships with: the leaf printed, the stick on
 * the left, the ink on the right. It is 2:1 because that is what the organisation's front
 * page shows, and 2000 px wide because the front page displays it at about 1160.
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
  card: { out: 'docs/thumb.png', width: 1600, height: 800, recipe: { ink: 0.55, pressure: 0.5, damp: 0.35 }, bare: true },
  pale: { out: 'docs/shot-pale.png', width: 1280, height: 800, recipe: { ink: 0.1, pressure: 0.45, damp: 0.2 } },
  foul: { out: 'docs/shot-foul.png', width: 1280, height: 800, recipe: { ink: 0.95, pressure: 0.9, damp: 0.9 } },
};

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
const ctx = await browser.newContext({ viewport: { width: pose.width, height: pose.height }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const problems = [];
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
await page.goto(pathToFileURL(path.resolve(root, 'index.html')).href);
await page.waitForTimeout(400);

await page.evaluate((recipe) => {
  window.handpress.set(recipe);
  window.handpress.pull();
}, pose.recipe);
if (pose.bare) {
  // The stick is what you set up once and then stop looking at, and its column is the
  // dense small text in the frame: a text area of reflowing type and a galley of the same
  // setting again. Both are mush at card scale and both cost the encoder dearly -- the
  // first card came out at 58 KB against the front page's 40 KB budget for exactly that
  // reason. The pull bar goes too: it is an affordance for a hand rather than information
  // about a print, and at card height it landed half out of the frame, which reads as a
  // mistake. What is left is the leaf and the ink -- the part a stranger is being invited
  // to look at.
  await page.evaluate(() => {
    document.querySelector('.stick').style.display = 'none';
    document.querySelector('.actions').style.display = 'none';
    document.querySelector('main').style.gridTemplateColumns = 'minmax(0,1fr) minmax(0,340px)';
    document.querySelector('.press').style.gridColumn = '1';
    document.querySelector('.ink').style.gridColumn = '2';
    window.dispatchEvent(new Event('resize'));
  });
  await page.waitForTimeout(250);
}
await page.waitForTimeout(800);
await page.evaluate(() => window.scrollTo(0, 0));
await page.waitForTimeout(150);

const saidLine = await page.evaluate(() => document.getElementById('bedHint').textContent);
const out = path.join(root, pose.out);
mkdirSync(path.dirname(out), { recursive: true });
await page.screenshot({ path: out });
await browser.close();
if (problems.length > 0) throw new Error(`the page did not run clean: ${problems.join(' | ')}`);

console.log(`wrote ${pose.out} ${pose.width}x${pose.height} on ${engineName}: ${saidLine}`);

# Handpress

<!-- Front page image: docs/thumb.jpg -->

[![check](https://github.com/thaumapolis/handpress/actions/workflows/ci.yml/badge.svg)](https://github.com/thaumapolis/handpress/actions/workflows/ci.yml)

A hand press you can work: set type in a stick, lock it up, ink a leather ball, damp the sheet, pull an impression. The print is not a filter laid over text. It is computed from a field of ink, so the ways it fails are the ways a real sheet fails — **too little ink takes the hairlines off first**, and **too much fattens the letters until the counters silt up and close**.

**▶ [Work it](https://thaumapolis.github.io/handpress/)** — no install, no network, nothing to build. Opening [`index.html`](index.html) from disk behaves identically and asks for nothing at all. Your settings and the sheets you have pulled are kept in `localStorage` where the page has somewhere to keep them; the press works exactly the same where it does not.

![A quarter sheet folded and opened as a book -- pages 2 and 3 of one setting, type facing type across the gutter -- with the shop that printed them down the right](docs/spread.jpg)

![The first screen, which is the same press with the paper flat on the bed: the commission it is serving at the head (A parish clerk, 3 clean leaves, 1 of 3), the ink controls down the right, and the state of the shop under them -- 0.51 on the balls against the 0.55 on the slate, the pile at 0.34 against a dressing of 0.35. The line under the leaf is the app's own verdict on it: clean pull, 100% landed, 95% black, counters open](docs/thumb.jpg)

You arrive to a printed sheet. The shop pulls a proof before you touch anything, spending what any sheet spends, and the verdict under it counts what that proof cost: the balls went from 0.55 to 0.47. What sits above the bed is somebody else's business -- the commission you have come to serve.

## How a sheet is drawn

- **A shop with a state, not three dials.** The sliders say what you want; the four rows under them say what the shop **has**, and the sheet is printed from the second, never the first.
- **`threshold( blur( field ))`.** A glyph is a coverage field -- how much of each sample the face covers. Under the platen the film travels sideways, which is a blur of that field, and paper takes ink only where there is enough of it, which is a threshold. Everything about how a print fails here comes out of those two operations on the type's own face.
- **One light, from the upper left.** The bed, the sheet's shadow, the falloff across the paper and the bite on the back of a leaf are all shaded from that one place, because a page where each object is lit from wherever it suits is a stack of rectangles.
- **Glass, not a bigger picture.** At 1280x800 the press prints a leaf **982 samples wide** and the bed draws it **353 CSS px** wide, so every pixel on the screen is the average of **2.8 samples**. The glass is the way to look at a hairline; `save the sheet` hands you the samples themselves.
- **Two sounds, and only on your pull.** The platen landing and the paper being handled. No audio device exists until the first pull *you* make -- the shop pulls its own proof before there is anybody in the room to hear it -- and the row that takes the sound away sits in the shop column.

## What the press is made of

- **One arithmetic, no rule about hairlines.** `tools/measure-face.mjs` measures the fount off the built page: its hairline is **0.07 mm wide at every body size** against a stem of **0.40 mm at 12 pt** and **0.84 mm at 26 pt**, and at the two samples per layout pixel this press prints at a hairline is a single sample of film while a stem is four or five. So the same short ink takes the one and leaves the other. Set the slate to about `0.1`, work the balls until they carry it and print a forme that has been on the rack too long: the thin strokes of every letter go while the thick ones stay, and the app reports the cost it measured -- **only 53% of the inked surface reached the sheet**. Turn the same ink past `0.9` with a heavy platen and damp paper and the page goes grey and fat: **62% of the counters** closed. Three of the four readouts are checked in CI against an independent audit of the rendered pixels, not against the dials that produced them.
- **The ink table is a table, and a charge can be spent.** One beating closes about 85% of the gap between the balls and the slate, and you cannot lift more ink off a table than is lying on it. A press tended before every sheet settles at about **five sixths** of the slate, not at it, because every pull lifts film off the balls however careful you are; left alone for forty sheets, the shop falls below a tenth of the charge it started on.
- **The pile dries.** A dressed pile loses `0.012` of damp a sheet, so `0.35` is bone dry in thirty. Drier paper prints sharper, lighter and more mottled, which is why a day's rack drifts rather than repeating.
- **Dirt goes one way.** The balls roll over the whole chase, so they lay film on the low metal as readily as on the faces of the letters, and nothing lifts it: every inked pass adds `0.075 × the charge` and the fouling saturates. The paper only reaches it once the packing is squeezed past the shoulders, so a fouled form under a light platen prints clean paper and the printer finds out on the next firm pull. When it does tell, the sheet greys **over** rather than silting **up** -- the counters stay open, the type prints properly, and it is the white all round the letters that has taken up to **30%** of the ink's own blackness. Eleven passes with the balls worked before every one: **11.5%** tint on the paper beside the type while the type itself still lands **100%**.
- **Nothing puts anything right by itself.** The cloth and the balls are actions with buttons on them, and the state row turns the colour of a fault when the shop is out of true with what you asked for.
- **The proof strip prints your copy before you spend a sheet.** Under the three sliders a strip runs the same model as the bed, over the opening of the setting you are actually working on, carrying the ink on the balls, the damp in the pile and the wear on the face.

![The same leaf with almost no ink: the thin strokes have broken out of the letters and the words are holes](docs/shot-pale.jpg)

*Ink 0.1 on balls against 0.1 on the slate, pressure 0.45, damp 0.2, and the app's own line under the bed: `short ink · only 53% of the inked surface reached the sheet`. Every picture in this file comes out of `tools/capture-card.mjs` -- named shots by argument, the front-page card by no argument at all: the page photographed, not a drawing of it.*

## The job

- **Six commissions wait at the counter.** A clean sheet moves the tally by one and only one; half a made-up sheet is half a sheet; a finished sheet at the wrong make-up is refused, with the reason. Serving the third clean sheet to the clerk calls the next client, and the day ends at the colophon.
- **Make-up is real imposition.** A leaf, folio, quarto or octavo decides how many pages share one side of one sheet and therefore how it folds; a forme carries the pages the trade carries; both sides must print before the sheet folds; the copy then reads as a book, with the gutter shadow on the bound side and gatherings that run on past the first quire to the last folio the work runs to.
- **The type wears out.** Faces lose their hairlines as the day goes on, and `new fount` recasts them.
- **There are two ways out, and both are printed.** `this day, in type` writes the day you are standing in -- paper, which grades came clean, the state of face, ink and pile, the date -- as a colophon in the copy box, so every mechanism of the press applies to it without being asked again; `dayTally()` keys the rack by paper rather than by pull, and a Node check refuses any figure in the sentence that did not come out of the day it was handed. `save the sheet` writes the bed's own pixels out as a PNG at the resolution the press worked at (982 × 1395 for a proof leaf, against the 347 px a 1280 window paints it at), and on a phone it goes to the share sheet.

![The same leaf pulled off a form that has not been wiped in a while: the type has printed properly, and it is the white all round it that has gone grey](docs/shot-tint.jpg)

*The fault that arrives without being asked for: every other number says this sheet is a good one, and the docket refuses it for the tint -- `a tinted sheet, which the terms refuse`.*

## Controls

| Control | What it does |
| --- | --- |
| **Genesis, Chaucer, Caxton's colophon, All the letters** | Four settings to start from, in period spelling. Genesis at the default setting fills two leaves. The last is a set of pangrams spelled the old way (`i` for `j`, `u` for `v`) so every letter in the fount prints. |
| **A printer's notes** | Copy long enough to fill a quarter sheet, written for this page: the instruction sheet for the press, set as type. |
| **The copy box** | Set your own words. Everything else re-measures as you type. |
| **Measure** | 12–34 picas: the width of a line of type, the stick you set to. |
| **Body** | 7–26 pt: the height of the metal body the letters are cast on. |
| **Leading** | 0–14 pt of lead strip between the lines. Nought is "on solid", and it says so. |
| **Ink on the slate** | How much lamp black you have worked up on the table. It is what the balls can be charged from, not what the sheet gets. |
| **Pressure** | How hard the platen comes down. |
| **Damp of the pile** | How wet you dressed the paper. |
| **a leaf / folio / quarto / octavo** | What the sheet is made up as: how many pages share one side of one sheet, and therefore how it folds. |
| **work the balls** | Charge the balls from the slate: most of the way in one go, never past it. |
| **damp the paper** | The cloth over the pile. |
| **wipe the form** | The cloth over the whole chase: the dirt off the low metal and nothing else. |
| **new fount** | Recast the worn type. |
| **Pull the impression**, or tap the sheet | Down goes the platen. |
| **the glass** | Move a pointer over the sheet, drag a finger, or focus it and use the **arrow keys** (**Escape** lays it down): the same paper at the press's own resolution. |
| **the ring** | A box drawn on the failed sheet, in the press's own complaint colour, where the fault that refused it actually is. |
| **the slip** | Who is waiting at the counter: the client, the ask, the tally, and -- only when a pull needs explaining -- what became of the last sheet. |
| **its back** | Turn the leaf over: the bite, the set-off, the show-through of the forme on the other side. |
| **lift the sheet / lay the sheet** | Take the paper off the bed and look at the inked forme: the chase reversed, iron and wood and the film the balls laid on the low metal. |
| **fold it / open it flat** | Print both formes and the sheet can be folded: the bed becomes the copy, read an opening at a time across every sheet of the work. |
| **‹ ›**, or a swipe | Move through the setting, the side of the sheet, or the leaves of the copy. |
| **the rack** | Every impression you have pulled, newest first, each hung with the shop's word for it and the single figure that worst describes it. |
| **silence the press / ring the press** | The voice, in a row at the foot of the ink column because that is how the shop says "a condition of the press you can work". |
| **this day, in type** | The stick's last chip writes your own day as a colophon, at 18 point. Print it and the next account counts it. |
| **save the sheet** | The bed's own pixels, as a PNG at working resolution. Costs no paper, no ink, no pull. |

## On a phone

The loop is the whole interface, so on a small screen it is the whole first page: the commission on the slip, the sheet, the verdict under it, and the bar that pulls. On arrival that line names the sheet instead of grading it -- `printer's proof · pulled before you touched anything`. The slip stays on one line wherever it can: a remark about the last sheet *replaces* the ask rather than stacking under it. Everything on the bed is a touch target, the pull bar and its line are on the same screen as the paper at every viewport, and `save the sheet` hands the page to the share sheet.

## Building and testing

The committed `index.html` is generated; `src/` is the source. Nix pins the toolchain, and nothing here reaches the network.

```
nix develop                                # node, esbuild, playwright and its browsers
node tools/build.mjs                       # src/ -> index.html (single file, no requests)
bash tools/check.sh                        # syntax, the four model suites, page freshness
BROWSER=firefox bash tools/check.sh --browser   # the same, plus driving the built page in a
                                           # browser and serving the order book to its colophon
node tools/drive-book.mjs                  # the order book alone: sixty pulls, or why it stopped
nix flake check                            # everything above in a fresh build
```

`tools/check.sh` is what CI runs, and it has no skip path: the layer that proves the page paints must not shrug when a browser is missing, and every golden failure names the engine that painted it.

| Layer | What it holds down |
| --- | --- |
| `tests/compose.test.mjs` | 32 claims about setting type: measure is respected, justification spreads what the metal allows and calls a line loose when it would need more than the metal has. |
| `tests/impose.test.mjs` | 50 claims about the sheet and the fold: every page of a made-up sheet lies on exactly one forme and one side of the paper, pages `2n-1` and `2n` share a leaf, a folio/quarto/octavo carry the pages the trade carries, and `readQuire` reads the second quarter sheet as 9–16 rather than 1–8. |
| `tests/press.test.mjs` | 71 claims about the ink and the forme: monotonicity in pressure and ink, wear as a slow burn, a counter defined by flood-fill rather than by the threshold, set-off only where a wet sheet lay, and a tint that deepens monotonically with the fouling and with how hard the packing is pulled. |
| `tests/shop.test.mjs` | 48 claims about what a pull costs: ink conserved and never borrowed, a beating that never overshoots the slate, a pile that cannot dry upwards, and the run that says the shop is a state rather than decoration -- forty sheets left alone end below a tenth of the charge, a tended one never falls below four fifths. |
| `tests/book.test.mjs` | 28 claims about the copy: every face of the work appears once and in order across every gathering, no face is bound twice, a leaf never spans two gatherings, and a forme never pulled leaves its pages as paper. |
| `tools/browser-check.mjs` | The loop as a visitor performs it, at four viewports: the order book end to end, the words agreeing with the numbers and the numbers with an audit of the pixels, the slate not being the ink, the form fouling itself pass by pass, the pull bar reachable at every viewport, the imposition of every make-up, and the copy reading on past its quire. |
| `tools/drive-book.mjs` | That the game ends: sixty pulls serve all six commissions with a *careful* shop rather than an optimal one. A printer who cannot finish has found a design bug, so the driver fails loudly and names the commission and the pull where it stopped. |
| `tests/golden/*.png` | Eleven frames, painted in Chromium: first look, printed, fouled, and the copy open at a leaf; three of those on a phone; the short wide layout; and two on a narrow desktop window. |

Baselines are re-recorded with `UPDATE_GOLDEN=1 node tools/browser-check.mjs`, and every one of them is looked at before it is committed.

*This file was 18,000 words; the long version, including the derivation of every figure quoted above, is in `git log`.*

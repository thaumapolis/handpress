# Handpress

<!-- Front page image: docs/thumb.png -->

[![check](https://github.com/thaumapolis/handpress/actions/workflows/ci.yml/badge.svg)](https://github.com/thaumapolis/handpress/actions/workflows/ci.yml)

A hand press you can work: set type in a stick, lock it up, ink a leather ball, damp the sheet, pull an impression. The print is not a filter laid over text. It is computed from a field of ink, so the ways it fails are the ways a real sheet fails — **too little ink takes the hairlines off first**, and **too much fattens the letters until the counters silt up and close**.

**▶ [Work it](https://raw.githack.com/thaumapolis/handpress/main/index.html)** — no install, no network, nothing to build.

*About that link: it is served by [raw.githack.com](https://raw.githack.com), which fetches the committed `index.html` from this repo on GitHub. It needs the network to load; once loaded the page asks for nothing else. Opening [`index.html`](index.html) from disk behaves identically and needs no network at all. Your setting and the sheets you have pulled are kept in `localStorage` where the page has somewhere to keep them, and the press works exactly the same where it does not.*

![A printed leaf lying on the press bed, its verdict under it -- clean pull, 100% landed, 91% black, counters open -- and beside it the ink controls above the state of the shop: the balls at 0.48 against a slate of 0.55, that row lit the colour of a fault](docs/thumb.png)

**The claim worth checking.** Set the slate to about `0.1`, work the balls until they carry it, and print — a forme that has been on the rack too long — and the thin strokes of every letter go while the thick ones stay. That is not a rule about hairlines written anywhere in the code. It falls out of one arithmetic applied to the type's own face: measured at the print raster, this machine's hairline is **0.26 mm wide at every body size**, while the stem it belongs to is **0.63 mm at 12 pt** and **1.06 mm at 24 pt**. At that ink, about 6% of the hairline survives and about 28% of the stem does. Turn the same ink up past `0.9` with a heavy platen and damp paper and the page goes grey and fat, and the app tells you what closed: **46% of the counters** — the whites shut inside `e`, `o`, `a`. Both numbers are counted off the rendered sheet, and the check that CI runs compares three of the four readouts against an independent audit of the rendered pixels rather than against the dials that produced them.

![The same leaf with almost no ink: the thin strokes have broken out of the letters and the words are holes](docs/shot-pale.png)

*The short-ink sheet, photographed with the balls at 0.1 against the same 0.1 on the slate, pressure 0.45, damp 0.2 — the pose is of a press, not of three sliders.* The line under the bed is the app's own — `short ink · only 54% of the inked surface reached the sheet` — and the proof tile on the right is the same evidence closer: of the word "impression", the stems are left and the thin strokes are gone. That figure is `node tools/capture-card.mjs pale` and the card above is `node tools/capture-card.mjs`, so both are the page rather than a drawing of it -- the card puts the compositor's stick, the pull bar, the explanatory sentence and the four gauges away, because the first two are things a hand uses and the last two are lines of micro-text no reader takes in at card scale, and every one of them costs the encoder.*

![The same leaf fouled: the letters are swollen, the whites inside them closed, the page grey rather than black](docs/shot-foul.png)

*And the same leaf over-inked: ink 0.95, hammer 0.9, sodden 0.9. `foul work · 46% of the counters have closed`. The proof tile on the right is the same word magnified, and the white inside the `o` and the `e` has all but gone. `node tools/capture-card.mjs foul`.*

## The press keeps its own accounts

Three dials would make this a filter. A press is not three dials: it is a shop with a state, and the state is what prints. The sliders say what you want; the three rows under them say what the shop **has**, and the sheet is printed from the second, never the first.

| | What you set | What the press has | What puts it right |
| --- | --- | --- | --- |
| ink | **Ink on the slate** — the lamp black worked up on the table | **On the balls** — the film the type lifts off them | **work the balls** |
| paper | **Damp of the pile** — how you dressed the paper | **The pile** — what it holds now | **damp the paper** |
| type | — | **Face worn** — what the last hundred sheets did | **new fount** |

The laws are in `src/shop.js` and none of them is invented physics: they are bookkeeping about a quantity that is conserved, and drifts with only one direction available.

- **Ink is spent.** The balls give film to the type and the type gives it to the sheet, and none of it comes back. A pull takes what it takes in proportion to the surface of type that touches the balls — measured off the forme's own coverage field — so a page of 8 point drinks the balls dry three times faster than a heading at 24. The default setting covers **9%** of the leaf, which costs **13.5%** of the charge a sheet: five or six pulls and the press is visibly short.
- **A beating never overshoots.** The slate is a ceiling as well as a target — you cannot lift more ink off a table than is lying on it — so one beating closes 85% of the gap and the number under your finger is honest about the rest. A press tended before every sheet settles at about **five sixths** of the slate, not at it, because every pull lifts film off the balls however careful you are. That is not a flaw to tune out; it is what an inking table is.
- **The pile dries.** A dressed pile loses `0.012` of damp a sheet, so `0.35` is bone dry in thirty. Drier paper prints sharper, lighter and more mottled, which is why a day's rack drifts rather than repeating.
- **Nothing puts anything right by itself.** The cloth and the balls are actions with buttons on them, and the row turns the colour of a fault when the shop is out of true with what you asked for.

The claim, measured rather than asserted: at `0.12` on the balls against `0.55` on the slate the sheet lands **70%** of its ink at a mean of **53%** black, and says *the balls carried 0.12 against the 0.55 you have on the slate: work them*. Two beatings later the same forme prints **100%** landed. That pair of numbers is a browser check (`the verdict says whose fault that is, in numbers`), not a figure of speech.

## What the print is made of

A glyph is a **coverage field**: how much of each sample the face covers. Under the platen the film travels sideways, which is a blur of that field; and paper takes ink only where there is enough of it, which is a threshold. Printing here is exactly those two operations — **threshold( blur( field ))** — and everything on the sheet is meant to be a consequence of them rather than a separate effect painted on top.

- **Too little ink** and the film is no longer continuous, so the print breaks up, and it breaks first where the film is thinnest: the hairlines.
- **Too much** and the film spreads into the whites. Letters go fat, then the counters — the white shut inside a letter — silt up and close. Whether a white is a *counter* is decided by flood-filling it: white that reaches the edge of the forme is paper, white that does not is a counter, so the count does not move with the ink threshold.
- **Light pressure** leaves the paper's own texture standing through the image, and the film does not reach into the paper's hollows.
- **Heavy pressure** makes the type bite: you can see the ridge on the back of the sheet, along the outline the type actually has.
- **Damp paper** takes ink faster and lets the film run further, so it buys blackness and loses definition — a real trade, not a difficulty dial.
- A sheet still **wet** when the next is laid on it gives up ink to it, as a mirrored ghost. The verdict calls that **set-off** only where the ghost is dark enough to read (`READABLE = 0.35`, the same bar the audit uses to ask whether a pixel took ink): the transfer coefficient is never quite nought, so the honest question is *does it show*, not *did it happen* — at the shop's own settings the ghost peaks at about a fifth of a mark and nobody has ever seen one on a sheet.
- Two pieces of **furniture** are set into the same field as the text and so ink and bite with it: the **folio**, so a reader knows where they are, and the **catchword** -- the first word of the next page, alone at the foot, flush outside the measure, so a binder could tell the sheets were in order. Both are generated by the pagination, which makes them the most honest thing on the leaf: change the measure and both change.
- Every pull **wears** the face a little, and a worn face prints greyer and raises the threshold. Recast it when you have had enough.

**What it does not claim.** There is no published quantitative model of ink-film transfer on a hand press that I could implement, so this is a **craft-qualitative** model, and the exact percentages depend on the face your device supplies and on how its browser rasterises text -- every figure quoted here was measured on the Chromium this repository tests against: built to reproduce the behaviours every printer describes, and to be honest about which settings ruin a sheet, rather than to predict a densitometer reading. The print is computed at about **3.8 samples per millimetre**, which is the width of a fine hairline — this is a press seen from across the shop rather than through a loupe, and a hairline that survives here does so on about one sample. The same page shown smaller on your screen is the *same print*: the window decides how big the preview is and nothing else.

The type you set is measured in real units: a point is **0.376065 mm** (the Didot point, a little over six per cent bigger than the point your screen uses), twelve to a pica. The face is whatever serif your device has, and its widths are that face's real widths, so the line breaks are genuinely the ones this setting would give — which is why a loose line is called out rather than smoothed away.

## Controls

| Control | What it does |
| --- | --- |
| **Genesis, Chaucer, Caxton's colophon, All the letters** | Four settings to start from, in period spelling. The last is a set of pangrams spelled the old way -- `i` for `j`, `u` for `v` -- so every letter in the fount prints. |
| **The copy box** | Set your own words. Everything below re-measures as you type. |
| **Measure** | 12–34 picas: the width of a line of type. The stick you set to. |
| **Body** | 7–26 pt: the height of the metal body the letters are cast on. |
| **Leading** | 0–14 pt of lead strip between the lines. Nought is "on solid", and it says so. |
| **Ink on the slate** | How much lamp black you have worked up on the table. It is what the balls can be brought *to*, not what they carry -- which is the row underneath. |
| **Pressure** | How hard the platen comes down. Also how deep the bite on the back of the sheet. |
| **Damp of the pile** | How wet you dressed the paper. Wet paper takes ink faster and lets the film run further. |
| **Pull the impression**, or **tap the sheet** | Down goes the platen. You get a printed leaf, a verdict in words, four numbers measured off the print, and the sheet goes up on the rack. |
| **back of sheet** | Turn the leaf over. The verso is computed, not mirrored from the front: it shows the ridge the type bit, and the ghost of set-off. |
| **‹ page ›** | Move through the setting once it runs to more than one leaf. |
| **work the balls** | Charge the balls from the slate: most of the way in one go, never past it. Every pull spends the ink, so this is the button you come back to. |
| **damp the paper** | The cloth over the pile. The pile dries a little with every sheet you print. |
| **new fount** | Recast the worn type. Wear is not a punishment, it is a state of the face. |
| **the rack** | Every impression you have pulled, newest first. Tap one to lay it on the bed again. |

The line under the sheet has one more job: a fault already names the shop when the shop is to blame, so when a sheet comes out **clean off a press that is going down** — balls more than `WORTH_A_WORD = 0.15` under the slate, or a pile that far under the dressing — the line says so in brass instead of congratulating you. It is the only warning in the app that arrives before the damage, and it is a browser check (`a good sheet off a falling press says so before the next one`).

The four numbers in the readout — **Ink landed**, **Density**, **Whites fouled**, **Bite** — are measured off the sheet that was just printed. Turning a dial does not change them; the sheet does. And they are measured off *this forme's* film rather than off the sheet as it now looks: if the sheet below was still wet and has given ink back as a ghost, the picture shows the ghost and the numbers do not count it, because otherwise a starved press can be told it printed 100% by the last sheet's work.

## On a phone

The loop is the whole interface, so on a small screen it is the whole first page: the sheet, the verdict under it, and the bar that pulls. Below that comes the ink, because tuning ink is what you do after looking at a sheet, and below that the stick, which you set up once. Everything you tap is at least 40 px. On its side, a phone is 844 × 390 and a leaf is taller than it is wide, so the sheet cannot be more than a page-thumbnail — but the bench comes beside it and the pull pins to the bottom of the screen. On a screen 390 px tall the bench has to choose what to show: the three rows of **state** win, because they are the only thing that says the balls have run short while you are looking at a sheet, and the proof strip (the ink close enough to read) sits below them. Both are asserted, because that is exactly the kind of decision a screenshot at one size gets wrong.

## Building and testing

The committed `index.html` is generated; `src/` is the source. Nix pins the toolchain, and nothing here reaches the network.

```
nix develop                      # node, esbuild, playwright and its browsers
node tools/build.mjs             # src/ -> index.html (single file, no requests)
bash tools/check.sh              # syntax, the three model suites, page freshness
BROWSER=firefox bash tools/check.sh --browser
                                 # the same, plus driving the built page in a browser
nix flake check                  # everything above in a fresh build
```

`tools/check.sh` is what CI runs. There is no skip path in it: the layer that proves the page paints is the layer that must not shrug when a browser is missing, and every golden failure names the engine that painted it, because a frame from one engine is not a baseline for the other.

| Layer | What it holds down |
| --- | --- |
| `tests/compose.test.mjs` | 23 claims about setting type: measure is respected, an indent never lets a line carry more than a flush one would, justification spreads what the metal allows and calls a line loose when it would need more. |
| `tests/press.test.mjs` | 40 claims about the ink and the forme: monotonicity in pressure and ink, wear as a slow burn, a counter defined by flood-fill rather than by the threshold, set-off only where a wet sheet lay, and an empty forme that reports zero without dividing by it, plus the folio and the catchword being placed in page units and scaled like the type. |
| `tests/shop.test.mjs` | 34 claims about what a pull costs: ink conserved and never borrowed, an empty forme that cannot drink, a beating that never overshoots the slate, a pile that cannot dry upwards, and a forty-sheet run left alone ending below a tenth of the charge it started on -- which is the claim that the shop is a state at all rather than decoration. |
| `tools/browser-check.mjs` | The loop as a visitor performs it, at three viewports: the bed holds paper, pulling puts ink on it, the words agree with the numbers, the numbers agree with an audit of the pixels, the readout is not the dials restated, a press short of ink says so before you pull and names its own numbers afterwards, the slate is not the ink (moving it changes no recipe), the state of the press is on a phone's first screen, the ink is within reach of the sheet, everything is a touch target, a resize settles in four repaints rather than thrashing. |
| `tests/golden/*.png` | Six frames, painted in Chromium: first look, printed, fouled; the same pair on a phone; and the short wide layout. |

Baselines are re-recorded with `UPDATE_GOLDEN=1 node tools/browser-check.mjs`, and every one of them is looked at before it is committed.

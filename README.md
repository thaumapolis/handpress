# Handpress

<!-- Front page image: docs/thumb.png -->

[![check](https://github.com/thaumapolis/handpress/actions/workflows/ci.yml/badge.svg)](https://github.com/thaumapolis/handpress/actions/workflows/ci.yml)

A hand press you can work: set type in a stick, lock it up, ink a leather ball, damp the sheet, pull an impression. The print is not a filter laid over text. It is computed from a field of ink, so the ways it fails are the ways a real sheet fails — **too little ink takes the hairlines off first**, and **too much fattens the letters until the counters silt up and close**.

**▶ [Work it](https://raw.githack.com/thaumapolis/handpress/main/index.html)** — no install, no network, nothing to build.

*About that link: it is served by [raw.githack.com](https://raw.githack.com), which fetches the committed `index.html` from this repo on GitHub. It needs the network to load; once loaded the page asks for nothing else. Opening [`index.html`](index.html) from disk behaves identically and needs no network at all. Your setting and the sheets you have pulled are kept in `localStorage` where the page has somewhere to keep them, and the press works exactly the same where it does not.*

![A printed leaf lying on the press bed, its verdict under it -- clean pull, 100% landed, 91% black, counters open -- and beside it the ink controls above the state of the shop: the balls at 0.48 against a slate of 0.55, that row lit the colour of a fault](docs/thumb.png)

**You arrive to a printed sheet.** The shop pulls a proof before you touch anything: the light goes out, the platen comes down over the paper, and what it uncovers is a page computed sheet-wide from the ink, the screw and the damp that were on the bench at the time. It is not an animation with a picture behind it. The proof spends what any sheet spends -- the ink row on the right reads 0.47 against the 0.55 on the slate because of it -- and a note above the bed says so in one line, standing down the first time you pull your own.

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

## Making up a sheet

A press does not print a page. It prints a **sheet of paper**, and the book is what that sheet becomes when somebody folds it. Choose the fold at the top of the stick -- a leaf, a folio, a quarto, an octavo -- and the bed becomes a chase of type: one, two, four or eight pages on one side of one sheet, some of them set upside down.

![The second forme of a quarter sheet on the press bed: pages 1, 4, 5 and 8, the lower pair set half round, with folios in the head and catchwords at the foot](docs/shot-sheet.png)

*Print one forme, turn to the other with the arrows, print that, and the* ***fold it*** *button lights. These four pages are what a quarto's outer forme carries, and they are not in reading order: set 1, 2, 3, 4 in a row and every page comes off beautifully printed while the book reads 1, 4, 2, 3. It is the one mistake in the shop that nobody can catch by looking at the sheet.*

![The same sheet folded, shown as folded page 1 of 9 at the full size of a leaf, with the arrows turning one leaf at a time](docs/shot-book.png)

*Folded, the sheet is a book: page 1 of nine, one leaf at a time, and the line under the bed says which leaf and which face of it you are looking at. The two pages that face each other in the reading are the front and the back of the same leaf. **Open it flat** puts the chase back. And note what the stick says while you read it: **your copy runs to 9 pages, which is 2 sheets**.*

![Sheet 2 of a three-sheet book on the bed: the pager names the sheet and the forme, the note says this chase carries pages 9 to 16, and the forme holds folios 10, 11, 14 and 15](docs/shot-quires.png)

*The same press two quires in. This forme is a different eight pages -- folios 10, 11, 14 and 15 -- arrived at by folding the same sheet the same way.*

**A book is several sheets, and the press counts them.** Copy longer than one quire is the normal case, not an overflow: seventeen folios are three quarter sheets, and the second is made up exactly as the first was -- the same creases, the same cells, the same half-round pages, a different eight numbers. The bed says which sheet is on the press and which folios that sheet carries (*sheet 2 of 3 -- forme 1 of 2 -- pages 10, 11, 14, 15*, *this one carries pages 9 to 16*), and the last sheet of a work owns up to the cells it has run out of copy for: *this one carries page 17, and the other 7 pages of it print blank paper, as the last sheet of every work does*.

**An arrow across a quire is not an arrow across a sheet.** Both sides of one sheet, then the next sheet -- and the next sheet is new paper, so what was printed goes up on the rack, the bed goes back to blank, and the four numbers under it go to dashes until there is ink there to measure. Reading is the other direction of the same fact, and it does not stop at the quire: see `The copy` below.

**The day is told in sheets, not in pulls.** The rack keeps every forme, because every forme is a picture; the line above it counts paper. Two formes of a quarter sheet are one sheet of paper, and a sheet is only as good as its foulest forme, so *Today: 13 sheets, 14 formes -- 11 clean, 1 pale, 1 set-off* is a count of what left the shop and a grade of each piece of it, taken off the ink that landed rather than off the dials.

**The arrangement is derived, not looked up.** Imposition tables are easy to copy and easy to get wrong, and a copied table would only prove that somebody copied one. `src/impose.js` folds a blank sheet crease by crease and writes the folios into the faces as they end up: a crease running up the sheet leaves the type as it was set, a crease across it turns the type half round, and neither ever mirrors it -- the mirror that folding seems to involve lives in *which side of the paper carries the ink*, which a reader never sees. `readQuire` folds a printed sheet and reads it back, which is a second route to the same answer and the reason a test can assert that a quarto's outer forme is 1, 4, 5, 8 instead of remembering it.

**A bigger sheet is also a bigger drink.** Ink is spent on the surface of type that meets the balls, so the pull that takes 13.5% of the balls' charge for a proof leaf takes 28% for a folio -- and for anything bigger it meets the other law, that one impression cannot lift more than 30% of the film off the leather. On a made-up sheet you work the balls between pulls, or the third sheet tells you so. Both halves of that are browser checks (`a made-up sheet drinks the balls drier than a single leaf, never shallower`, `eight leaves cannot take more out of one pull than four can, because one pull has a ceiling`).

**Copy has to fill the chase.** A quarter sheet wants eight pages and the shortest preset here runs to one, so the press says what it is doing instead of printing blanks quietly: *"A quarter sheet: 4 leaves, 8 pages. Your copy runs to 2 pages, so 6 of its 8 pages print blank paper: a compositor sets a full forme, and this one has run out of copy."* The preset **A printer's notes** is here for exactly this -- some nineteen hundred words written for this page, which is why it is labelled as that rather than dressed up as a period text. It is also the press's own instruction sheet, so what a visitor prints when they try the fold is an account of the fold.

**What the sheet does not claim.** Creases run only along the two axes of the paper, so every page stands upright or upside down on the forme; a real octavo is often set **sideways**, which follows from paper grain and the size of the chase, and this is a plain press and says so. **Set-off** is worked out leaf onto leaf; between the two formes of a made-up sheet the wet face meets the packing of the tympan, and nothing here has a name for that cloth, so a forme says nothing about set-off rather than guessing at it. One pass of the balls is treated as laying an even film over the whole chase, so a made-up sheet costs more ink but prints no lighter across itself than a proof does, which a real forme would -- the trailing edge of a big inking needs the balls to have a *position*, and they do not have one here. And a book is **several sheets**, printed in order, but the press works one at a time and pulls both formes of a quire before the next goes on the bed; a real shop pulled the first forme of a whole edition and turned the pile days later, so the heap-order that governs a real shop's drying and set-off has no counterpart here.

## The copy: every folio keeps the ink of its own pull

Fold a sheet and the bed stops being the press and becomes the **book** -- the whole work, not the piece of paper under the platen. The arrow that used to stop at the eighth leaf reads on: page 8, page 9, the last folio the copy runs to. Tap a leaf, or swipe across it, and it turns.

![The copy open at its first leaf: the gutter shadow down the bound edge, the fore-edge of the sheets under it at the right, folio 1 in the head and the catchword at the foot, and the line under it naming folio, sheet and what the pull was worth](docs/shot-copy.png)

*Nothing is composed afresh for the reading. Every page is **re-printed from the recipe of the pull that made it** -- the same arithmetic that puts a card from the rack back on the bed -- so the copy keeps the shop's history in the order a reader meets it. This is the first leaf of a work whose second sheet has already been pulled: the press is standing on that second sheet, and reading page 1 means printing the first forme again.*

The claim is worth checking because it is the one that makes the shop matter rather than merely visible. Set the balls nearly dry and pull the second sheet, and the copy then holds two different pages of the same setting of the same type:

| | pulled with | measured off the leaf |
| --- | --- | --- |
| page 1, sheet 1 | the balls in true | `clean pull` -- **100%** of the inked surface landed, canvas mean 253 |
| page 10, sheet 2 | the balls at `0.05` | `short ink` -- **35%** landed, canvas mean 267 |

A copy is also the only place the day's work is measured against the work itself, because it shows what has *not* been printed:

![The copy of the same work with only its first sheet pulled, open at the ninth folio: a blank leaf, the label saying `not printed`, and the line under it naming the forme that is missing](docs/shot-wants.png)

*One sheet of three is a third of a book, and the other two thirds are real blanks rather than an error: a binder would fold them just the same. The press says which forme each one is waiting for, because the paper cannot.*

**Two things the copy refuses to pretend.** The first is that a forme that has never been pulled is paper, and it says so in the words above. The second is that **the press does not move while you read**: the label between the arrows names the folio of the book (*page 9 of 18 -- sheet 2 of 3*), and the label by the platen names the sheet locked up on the press (*sheet 1 of 3 -- forme 2 of 2*). Those are different questions, and neither is allowed to answer the other by silence. A copy is one setting of one text, too: a sheet pulled from other copy, or at another measure -- which repaginates the whole work -- is a different book and is not bound into this one.

## What the print is made of

A glyph is a **coverage field**: how much of each sample the face covers. Under the platen the film travels sideways, which is a blur of that field; and paper takes ink only where there is enough of it, which is a threshold. Printing here is exactly those two operations — **threshold( blur( field ))** — and everything on the sheet is meant to be a consequence of them rather than a separate effect painted on top.

- **Too little ink** and the film is no longer continuous, so the print breaks up, and it breaks first where the film is thinnest: the hairlines.
- **Too much** and the film spreads into the whites. Letters go fat, then the counters — the white shut inside a letter — silt up and close. Whether a white is a *counter* is decided by flood-filling it: white that reaches the edge of the forme is paper, white that does not is a counter, so the count does not move with the ink threshold.
- **Light pressure** leaves the paper's own texture standing through the image, and the film does not reach into the paper's hollows.
- **Heavy pressure** makes the type bite: you can see the ridge on the back of the sheet, along the outline the type actually has.
- **Damp paper** takes ink faster and lets the film run further, so it buys blackness and loses definition — a real trade, not a difficulty dial.
- A sheet still **wet** when the next is laid on it gives up ink to it, as a mirrored ghost. Two questions get asked about that ghost, on two bars. `READABLE = 0.35` asks whether it is legible **as type**, which is what makes the sheet a fault; `SEEABLE = 0.06` asks whether there is anything on the sheet the words have not mentioned, which is what the interface has to be honest about. Measured in Chromium against the same sheet printed clean, a ghost at `SEEABLE` darkens the paper by about **3 points of luma** — as deep as the paper's own texture, which measures 3.4 from median to its darkest twentieth — and a second pull laid straight on top of the first, at the shop's own settings, leaves one at **0.21**, about **11 points**: plainly on the leaf, which is why the line under the bed says *set-off from the wet sheet below* while still calling the pull itself clean. The transfer coefficient is never quite nought, so *did it happen* was never the question.
- Two pieces of **furniture** are set into the same field as the text and so ink and bite with it: the **folio**, so a reader knows where they are, and the **catchword** -- the first word of the next page, alone at the foot, flush outside the measure, so a binder could tell the sheets were in order. Both are generated by the pagination, which makes them the most honest thing on the leaf: change the measure and both change.
- Every pull **wears** the face a little, and a worn face prints greyer and raises the threshold. Recast it when you have had enough.

![The back of a leaf pulled at full pressure: the printed parts stand proud of the paper, bright on the edges turned to the light and shadowed on the ones turned away](docs/shot-bite.png)

**The bite is drawn, not only counted.** A ridge is not a mark: the type stretches the sheet around its edges, so from the back the printed parts stand proud and the only thing the eye can catch is the slope at the boundary. The back is therefore shaded as relief under one fixed light from the upper left, from the same slope the ridge is -- and a hammered sheet shows it and a kissed one does not. Measured as the disagreement between neighbouring pixels along the printed edge, the same leaf is **9.5 against 2.0** of grey at full pressure and at none; the front of the sheet is identical either way, because the bite belongs to the back.

It used to be a tint. The old drawing darkened the ridge and the show-through with the same grey, so the two were the same quantity on the screen and the ridge -- being weaker -- simply was not there, while every assertion about it stayed green because they were all made about the number, and the word in the readout comes from the number. A picture that is claimed but never looked at is the failure this project keeps hitting, and this one is now claimed in pixels.

**What it does not claim.** There is no published quantitative model of ink-film transfer on a hand press that I could implement, so this is a **craft-qualitative** model, and the exact percentages depend on the face your device supplies and on how its browser rasterises text -- every figure quoted here was measured on the Chromium this repository tests against: built to reproduce the behaviours every printer describes, and to be honest about which settings ruin a sheet, rather than to predict a densitometer reading. The print is computed at about **3.8 samples per millimetre**, which is the width of a fine hairline — this is a press seen from across the shop rather than through a loupe, and a hairline that survives here does so on about one sample. The same page shown smaller on your screen is the *same print*: the window decides how big the preview is and nothing else.  And the relief on the back is a drawing of a modelled quantity rather than an optical simulation: one light from a fixed direction that you cannot move, over a shoulder spreading **three samples** (about 0.4 mm) past the printed edge because the sheet is stretched over a zone and not a line, which is a craft judgement about damp paper rather than a measured profile. Its depth is what is measured -- the same `bite` the readout puts a word on.

The type you set is measured in real units: a point is **0.376065 mm** (the Didot point, a little over six per cent bigger than the point your screen uses), twelve to a pica. The face is whatever serif your device has, and its widths are that face's real widths, so the line breaks are genuinely the ones this setting would give — which is why a loose line is called out rather than smoothed away.

## The bench, the light and the paper

Everything shaded on this page is shaded from one place: the upper left. That is the light the bite on the back of a leaf is drawn under, and the bed, the sheet's shadow and the falloff across the paper agree with it, because a page where each object is lit from wherever it suits is a stack of rectangles and a page with one light is a room. The bed is a board, drawn once at start-up from sums of sines rather than shipped as a bitmap, and the panels are raked the same way.

**The sheet is laid paper.** Wires about a millimetre apart, tied by chain lines about twenty-five, which is what a mould makes and what a held-up old leaf shows. Its texture is also the reason this page cannot contain white noise: a browser shrinking a picture takes about one sample per output pixel rather than averaging the ones it steps over, so a fibre hashed per raster pixel -- finer than anything a reader could resolve -- arrives on the screen as a grid nobody could see in the paper and everybody could see on the bed. Measured at the shrink a desktop window applies (2.56 raster pixels to one screen pixel), the wires get **7.9 raster pixels to a period**, which is more than the two a sampling cannot go below, and the fibre's clumps are four tenths of a millimetre across. All of it is measured in `tests/press.test.mjs`, including the per-pixel hash that used to be there and fails the same claim.

**The board is not a measurement of one.** Its periods were chosen to read as wood at the size the bed is, and the first attempt came out as venetian blinds: a periodic grain whose phase is warped by another sine makes beats at periods neither term has, which is arithmetic and not a tuning failure. The test says so in the open -- one pixel step carries **2.4%** of the shipped surface's contrast, against **22.5%** for the warped grain it replaced.

**None of this touches the print.** The light, the wood and the shadow are paint over the picture of a sheet; the readout measures the printed raster, which does not know they exist. That is also why the sheet is drawn flat and top-down rather than in perspective: you are here to judge ink, and ink is judged on a page lying square to the eye.

**The plate is what the light goes behind.** Pull, and the sheet does not simply change. A plate wider than the paper comes down over the bed, its shadow falls across the sheet first, and the print is computed and painted while the iron covers it -- so the light comes back on a sheet that is already printed, and the two things a visitor has to believe (that the press worked, and that the press charged for it) land in one moment instead of two. The order matters more than the drawing here. The first version painted the new sheet at `t=0` and then swept a translucent bar across it, and that bar had never once been looked at mid-flight, because every screenshot lands after a 460 ms animation: looked at, the covered side was a tenth of a luma darker, which is less than the paper's own texture moves, and a hard vertical rule crossing the text is the one thing a plate must never look like. So the plate is opaque and the shadow is a separate layer under it, and only `transform` and `opacity` are animated -- the print is computed on the main thread while the plate travels, and those two properties run off it. Measured in the check: 77 ms to print a sheet, 46 frames drawn around it. `prefers-reduced-motion` gets the same pull with no plate and no wait.

![The platen a little past half-way down: the sheet has gone into its shadow and the type is out of sight under the iron](docs/shot-plate.png)

*Held, not waited for: `node tools/capture-card.mjs plate` asks the stylesheet how long the descent is and parks the animation there, which is the same frame every time. The browser check does the same thing to assert that the plate covers 100% of the paper at opacity 1 by the bottom of its travel, and that nothing has reached the bed before then.*

## Controls

| Control | What it does |
| --- | --- |
| **Genesis, Chaucer, Caxton's colophon, All the letters** | Four settings to start from, in period spelling. The last is a set of pangrams spelled the old way -- `i` for `j`, `u` for `v` -- so every letter in the fount prints. |
| **A printer's notes** | Copy long enough to fill a quarter sheet, written for this page and labelled as that. It is the instruction sheet for the press, set as type. |
| **The copy box** | Set your own words. Everything below re-measures as you type. |
| **Measure** | 12–34 picas: the width of a line of type. The stick you set to. |
| **Body** | 7–26 pt: the height of the metal body the letters are cast on. |
| **Leading** | 0–14 pt of lead strip between the lines. Nought is "on solid", and it says so. |
| **Ink on the slate** | How much lamp black you have worked up on the table. It is what the balls can be brought *to*, not what they carry -- which is the row underneath. |
| **Pressure** | How hard the platen comes down. Also how deep the bite on the back of the sheet. |
| **Damp of the pile** | How wet you dressed the paper. Wet paper takes ink faster and lets the film run further. |
| **Pull the impression**, or **tap the sheet** | Down goes the platen. You get a printed leaf, a verdict in words, four numbers measured off the print, and the sheet goes up on the rack. Tapping means *pull* while a sheet lies under the platen, and *turn* while the copy is open: the bed does what the thing it is showing would do. |
| **back of sheet** | Turn the leaf over. The verso is computed, not mirrored from the front: it shows the ridge the type bit, and the ghost of set-off. |
| **fold it** / **open it flat** | Print both formes and the sheet can be folded: the bed becomes the copy, read one leaf at a time across every sheet of the work. It is disabled until both sides have been pulled, because there is nothing to fold before then. |
| **a leaf / folio / quarto / octavo** | What the sheet is made up as: how many pages share one side of one sheet, and therefore how it folds. The note under the row says whether the copy actually fills it. |
| **‹ ›**, or a swipe | Move through the setting, the side of the sheet, or the leaves of the copy. The label between the arrows says which; the arrows say it to a screen reader too. While the copy is open a swipe turns a leaf and a tap turns it too -- near half backwards, far half forwards. |
| **work the balls** | Charge the balls from the slate: most of the way in one go, never past it. Every pull spends the ink, so this is the button you come back to. |
| **damp the paper** | The cloth over the pile. The pile dries a little with every sheet you print. |
| **new fount** | Recast the worn type. Wear is not a punishment, it is a state of the face. |
| **the rack** | Every impression you have pulled, newest first. Tap one to lay it on the bed again. |

The line under the sheet has one more job: a fault already names the shop when the shop is to blame, so when a sheet comes out **clean off a press that is going down** — balls more than `WORTH_A_WORD = 0.15` under the slate, or a pile that far under the dressing — the line says so in brass as well as grading the sheet: *clean pull · 100% landed · 90% black · counters open; the balls are down to 0.40 of the 0.55 on the slate — work them, or the next sheet will say so*. It used to say only the second half, which cost the visitor who pulled twice in a row the sight of what their own settings had done -- one proof and one sheet is enough to cross that line. Both halves are true, so the line now carries both; brass, not rust, because the press is asking for a hand rather than condemning a sheet. It is the only warning in the app that arrives before the damage, and it is a browser check (`a good sheet off a falling press says so before the next one`).

The four numbers in the readout — **Ink landed**, **Density**, **Whites fouled**, **Bite** — are measured off the sheet that was just printed. Turning a dial does not change them; the sheet does. And they are measured off *this forme's* film rather than off the sheet as it now looks: if the sheet below was still wet and has given ink back as a ghost, the picture shows the ghost and the numbers do not count it, because otherwise a starved press can be told it printed 100% by the last sheet's work.

## On a phone

The loop is the whole interface, so on a small screen it is the whole first page: the shop's note about the proof, the sheet, the verdict under it, and the bar that pulls. The note is two lines on a phone rather than three for exactly that reason, and it disappears altogether on a window short enough to pin the pull bar to its bottom, where a line above the paper would have taken 6 px of the sheet and put them under the bar (`the note stands down when the bar is pinned, and the paper keeps its room`). Below that comes the ink, because tuning ink is what you do after looking at a sheet, and below that the stick, which you set up once. Everything you tap is at least 40 px, and the sheet is drawn at the pixels the phone actually has: a canvas capped at two backing pixels per CSS pixel meant that a phone at `devicePixelRatio` 3 was handed 682 pixels for 1023 of screen at 412 × 915 and the browser magnified every stroke by 1.5× to fill the gap. It now holds 982 of them -- an enlargement of 1.04×, which is the print's own resolution rather than the compositor's opinion. Asserted as `the sheet is drawn at the phone's own resolution`. On its side, a phone is 844 × 390 and a leaf is taller than it is wide, so the sheet cannot be more than a page-thumbnail — but the bench comes beside it and the pull pins to the bottom of the screen. On a screen 390 px tall the bench has to choose what to show: the three rows of **state** win, because they are the only thing that says the balls have run short while you are looking at a sheet, and the proof strip (the ink close enough to read) sits below them. Both are asserted, because that is exactly the kind of decision a screenshot at one size gets wrong.

## Building and testing

The committed `index.html` is generated; `src/` is the source. Nix pins the toolchain, and nothing here reaches the network.

```
nix develop                      # node, esbuild, playwright and its browsers
node tools/build.mjs             # src/ -> index.html (single file, no requests)
bash tools/check.sh              # syntax, the four model suites, page freshness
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
| `tests/book.test.mjs` | 28 claims about the copy: every face of the work appears once and in order across every gathering, with the cell, side and turning the fold gives it; no face is bound twice; a leaf never spans two gatherings -- comparing the two formes in the sheet's own frame, because the second forme is printed with the paper turned sideways and its columns therefore mirror; a forme never pulled leaves its pages as paper; pulling a forme twice puts the *second* sheet in the book; and a sheet set from other copy belongs to another book. |
| `tests/impose.test.mjs` | 50 claims about the sheet and the fold: every page of a made-up sheet lies on exactly one forme and exactly one side of the paper, pages `2n-1` and `2n` share a leaf, the formes a folio, a quarto and an octavo actually carry are the ones the trade carries, half of each is set half round because the fold has to bring it up, and folding a printed sheet back reads 1 to N upright -- by a second route, through `readQuire`, rather than by unwinding the first. Several sheets too: the second quarter sheet of a work carries folios 9 to 16 in the same cells the first sheet used, `readQuire` reads it 9 to 16 rather than 1 to 8, and a work that ends on page 11 prints three pages on its last sheet and thirteen blanks with no page behind any of them. |
| `tools/browser-check.mjs` | The loop as a visitor performs it, at three viewports: the first screen holds a pulled sheet with a proof's note above the bed and the words to act on it, the note stands down once you pull your own, taking that sheet off leaves paper and pulling puts ink on it, the words agree with the numbers, the numbers agree with an audit of the pixels, the readout is not the dials restated, a press short of ink says so before you pull and names its own numbers afterwards, the slate is not the ink (moving it changes no recipe), the state of the press is on a phone's first screen, the pull bar and its line are on the same screen as the paper at every viewport, the ink is within reach of the sheet, everything is a touch target, a resize settles in four repaints rather than thrashing, and the sheet: a quarter sheet's formes are the ones the trade uses, a forme prints every page that is on it, folding waits for both sides, the arrows turn a leaf and say which face you are on, a made-up sheet drains the balls in the right order and up to the ceiling, several sheets of a book are the same fold carrying the next eight folios and crossing to one starts a bed of clean paper with a dashed readout, the bed always pictures the forme the pager names rather than the last one pulled, the day is tallied in sheets with the formes named, the bite is visible on the back of the sheet and deeper under a heavier platen, no make-up puts paper under the pinned pull bar, and the copy reads on past its quire to the last folio the work runs to: an unprinted folio is paper, names the forme it wants and sets the four numbers to dashes, the gutter shadow is on the bound side of the leaf and follows the folio, and two folios pulled at different inks measure different in the copy rather than one print repeated. |
| `tests/golden/*.png` | Eight frames, painted in Chromium: first look, printed, fouled, and the copy open at a leaf; the first and second again on a phone; and the short wide layout. |

Baselines are re-recorded with `UPDATE_GOLDEN=1 node tools/browser-check.mjs`, and every one of them is looked at before it is committed.

# Restart note

*Rewritten 2026-10-13, at the end of two days that took the app public, wrote
all three of the old Simile tutorials, and turned up the next big idea —
embedded-widget pages. Brought up to date 2026-11-16.

**STATE 2026-12-30: everything committed and pushed.** NEW WORK: finding your way
round a large diagram (Robert, from a prototype he made with Claude in chat;
**`NOTE-diagram-navigation.md`**, prototype in `prototypes/`). Aim: GENERIC, any complex
model shown without intimidating (nkometou is only the test case). Built in order, one
commit a step, each with editor tests:
- step 1 names all or none when readable (d85b643); step 2 influences only when both
  ends are named and one is in view, "all influences" toggle, ports go with them
  (f159c47); step 3 submodel colours by kind and depth, Simile's fill_colour kept but
  not drawn, app colour = `layout.colour`; ports a third the size (f0f7055).
- NEXT: step 4, links of the selected element (green in / red out, levels, badges,
  edge tags; spec in the note; nothing written yet). Robert ALSO asked (2026-12-30)
  for step 7 now: the OVERVIEW INSET, whole model in a corner with a draggable
  rectangle for the view. Then steps 5 (reduce) and 6 (trail).
- Headless checks used: editor.py, two-views.py, test-pages.py, bends.py,
  roundtrip.py; nkometou via ?open= from a temporary copy in the repo root (deleted).

**Earlier, 2026-12-19: everything committed and pushed in simile and models_from_others,
both trees clean; no release since 2026-11-23. Nothing new in either since 2026-12-18.**
The whole session of 2026-12-09 to 19 (GoMe_allin1, MIMES, Stella) as a PDF, outside the
repositories: `~/Documents/claude-sessions/simile-session-2026-12-09-to-19.pdf` (private).
- STELLA MODELS (Robert, 2026-12-18: David Wheat's MacroLab Lite, to persuade the CORE
  Econ course, core-econ.org, to include System Dynamics): new converter
  `tools/stella/stmx2json.py` (55b9d21; CLAUDE.md "Stella models"). Collection
  models_from_others `macroeconomics/` (24a66d7, README there).
  - Robert's file = the exchange's "MacroLab Lite SS": modules, bank module `B`
    connected to nothing (NaN), work in progress. Wheat's page has 143 items, only 3
    downloadable; MLL24 is an online sim only.
  - `LiteSDCsp` is THE ONE TO SHOW: one model, 9 stocks, no modules, 100 years,
    switch `equilibrium`. Passes check_models; with equilibrium = 1 every stock holds
    exactly (the policy rate falls 1/yr: the model's own, nothing uses it). Not
    compared with Stella (none here).
  - OPEN: permission/licence (ask Wheat; he may also send MLL24).

**Earlier, 2026-12-17:**
- MIMES STRUCTURE REORGANISED BY ENTITY (Robert, 2026-12-16, after looking at the
  diagram; models_from_others eb60437): no dimension of disaggregation duplicated.
  Each combination of dimensions is ONE fixed-membership submodel (one `Cells`, one
  `Groups` inside it, ...); the document's sections are single submodels inside each
  combination they have quantities over, the same name everywhere (a section is a
  slice across entities); each section's scalars in a box at the top level;
  `Neighbours` and `Pairs` defined once. The three thematic submodels are gone.
  - TWO VARIANTS for Robert to choose between (he was unsure): pairings of two
    independent kinds of thing (unit x cell, sector x sector, project x cell,
    closure x cell and x sector, I-O x I-O) nested (`MIMES_math_nested.json`;
    `Cells` then appears 4 times) or as associations (`MIMES_math_associations.json`;
    `Cells` once, longer role arrows). Both pass check_models.py. OPEN: his choice.
  - Robert: plug-and-play modularity works entity-first too: a module goes INTO the
    one `Cells` (written for one cell); one whose quantities have several dimensions
    goes in as several pieces. Modules still parked.
  - Robert's idea: one internal representation, alternative external ones (by entity
    / by concern), switchable. Feasible: every variable has an entity and a section.
- GoMe_allin1's SUBMODELS ONLY, for comparison (24e0589): `MIMES/GoMe_allin1-submodels.json`
  by `make_submodels_only.py` (submodels, roles, conditions made "true" with the
  original in the comment, Jasper's layout). Draws; does not compile (records
  submodels empty). Its way with cells is a THIRD one: `Marine_Locations` once at the
  top, and in each module a copy that is an association with it (`ML_for_Act`,
  `Identity_FG`, ...), apparently one-to-one (not checked).
- NEXT for MIMES: Robert picks a variant; then the variables, section by section, each
  with its concept in its comment.

**Earlier, 2026-12-16:** The session's discussion is written up
in **`NOTE-mimes-and-modules.md`** (292f922; GoMe_allin1, MIMES from its description,
optional modules, module interfaces, connecting modules). Robert may share that note
with the MIMES team: keep other material out of it.
- GPU for MIMES (Robert asked, 2026-12-16; answer only, nothing built): the grid and
  the other dense arrays are GPU-friendly, but at a regional size (hundreds to a few
  thousand cells) a single run is too small and too serial (RK4 stages, daily steps)
  to gain. Where it pays: ensembles and calibration, a "run" dimension on every array.
  Order agreed in principle: time a single run once the variables are in; then runs in
  parallel on the processor's cores; a GPU only for thousands of runs or a much finer
  grid (e.g. a generator writing JAX, fitting NOTE-jupyter's Python package).
- MIMES REBUILT FROM ITS MODEL DESCRIPTION (Robert, 2026-12-15): the document
  (`MIMES_model_description.pdf`, 117 pages) in models_from_others
  `MIMES/math_version/`, with `build_mimes.py`, which writes `MIMES_math.json`
  (00a56ac). NEVER look at GoMe_allin1 for it: the two are to be compared later.
  - Step 1 done, the submodel structure: a single submodel per dimension and section
    (comment = section number and the symbols that will live there), a
    fixed-membership submodel per set of indices (161), and associations for
    predator-prey pairs (`Pairs`) and cell to cell (`Neighbours`), 7, each with a
    condition `"true"` for now. Region-dependent sizes are placeholders; groups,
    sectors and channels are the document's examples. Passes check_models.py.
  - NEXT: the variables, section by section, each with its CONCEPT in its comment
    (`B_s,c`: biomass, of group s, in cell c, per cell), noting which values cross
    between sections.
- PARKED: optional modules (conditional submodels, or a model assembled from a
  subset of sections; Robert is not keen on switches inside equations). Decided so
  far: a module's interface is only what it REQUIRES, each with the value to use
  when no module that could provide it is present; no "provides" list. Matching
  across modules by shared names does not scale: mapping by the assembler and/or a
  shared ontology (ARIES-like), open.
- Kept as a memory too (`mimes-math-version`).

**STATE 2026-12-10: everything committed and pushed in simile and models_from_others,
both trees clean; no release since 2026-11-23.** JASPER'S GoMe_allin1 NOW COMPILES IN THE
PAGE (~30 s) AND RUNS (3 time units in 3.9 s, 451 values, no NaN), with all 69 values
of his `model.spf`. NOT YET CHECKED against his Simile's results.
- Done today, in order:
  - The association rule as Jasper writes it (15f9415, Robert: "change it now,
    revisit when he answers"): a fixed-size association (no condition, no
    population or records behind a role) is Simile's `purge_size_cross_refs`,
    found in Simile's own source (m_update.pl `get_unit_conversion`).
  - Simile's "all instances" names, `all_x` (up_hierarchy; `Diagram.ALL`,
    `Diagram.suppliedNames`); export as Simile 7.5 (version 11.5), since a 7.4
    header made Simile add a true condition to each fixed-size association
    (`adjust_to_11_5`), which the importer now does for older files (`adjustTo75`);
    seven export faults found building his model (tabs in atoms, bracket creep on
    passed-through terms, an arc crossing two associations, `useUnits`, `size()`
    renamed, `fragmentOf` for delayf, numeric enum members) (38438fe).
  - `use_sofar` kept (influence's `useSofar`): it was dropped as not load-bearing,
    but it is; without it Simile refused the model with circular_evaluation in
    `propagate`. Found by stripping attribute kinds from his file one at a time.
    BallBerry4aP (catalogue) now builds too. Units `mol` and `$` for every model
    (Robert's choice over units carried with the model):
    `tools/engine/generator/extra-units.pl`, copied by headless.pl into the
    preferences folder's Functions; vendor/simile-generator repacked (cbfd41d).
  - The model file reference lists the new optional fields, `allAlias`,
    `useUnits`, `useSofar`, a submodel's `fragmentOf`, and the two units
    (c5be3a6).
  - All checks as before at each step (run values of the catalogue, crossings,
    file-params, round trip, grammar, fixtures, editor, check_patterns 12/12).
- SAVED as model specs in models_from_others `MIMES/` (b8af013; its README):
  `GoMe_allin1.json`, his model as his file is (opens; var2 twice and var3 red, so it
  does not run), and `GoMe_allin1-trial.json`, with temporary values so that it runs
  (listed in its metadata: the three var2/var3 pass on their one input, as the
  top-level var2 does in Simile), each with a `.parameters.json` (model.spf's 69
  values + `Choose_Marine_zone` = 2, Shoal). The trial runs 10 time units with
  `check_models.py --parameters`, no NaN. Delete the trial copy once Jasper answers
  questions 8 and 12.
- check_models' summary of a value inside two or more submodels read "NaN to NaN"
  (Number() of an array); fixed (5496d93). Robert's recorded values with nested
  values will say CHANGED: expected, `--save` records them.
- OPEN, drawing faults from the import in both copies (do not stop the run): the
  delayf fragment submodel's contents drawn outside its box (`placeFragments`
  places the submodel, not its contents); two influences "must end at something
  that carries an equation": into the alarm `propagation_complete_p` (probably our
  grammar rule wrong, Simile builds it) and into the submodel `Choices_Name`.
- `MIMES/NOTE-for-Jasper.md` (34e2339, 0f8f560): question 10 answered from Simile's
  source, only confirmation needed; top-level `var2` is a relay (no equation, passes
  `Interface_Settings` on); new questions 11 (his results from 3 time units, to
  compare: some Biomass goes to -3.3 here), 12 (Choose Marine zone), 13 (units in a
  model file, and `mol` in Simile). Robert sends it.
- NEXT: wait for Jasper's answers. Then: compare values with his run; decide how
  the app handles an empty variable passing on its one input (a relay, var2); save
  his model as a model spec only once it runs without temporary values (his
  question 9).

**STATE 2026-12-09 (evening): everything committed and pushed in simile and
models_from_others, both trees clean; no release since 2026-11-23.** Today's work ran
in a session started in `~/Projects/models_from_others` (its transcript, not this
repo's). The laptop died afterwards with nothing lost.
- JASPER'S GoMe_allin1 (MIMES, Simile 7.5) INTO THE APP, the main thread now. His
  files and `MIMES/NOTE-for-Jasper.md` (questions 1-10) are in models_from_others.
  - Done: Simile 7.5's quoted-printable `.sml` imported (cee1364). The generator finds
    fragment functions such as delayf (686c11a). Equations the app cannot read are
    passed through to Simile unchanged (`simile: {field,text,term}`, drawn dashed;
    a2cbede, Robert's option C, first stage; 78 export problems down to 38).
    Parameter shapes from enumerated types, and true/false in Simile's XML (b90364b).
    "By record" (`records`) as a fourth kind of submodel, and wrap time for values
    over time (e5777c9). 60 of his 68 `.spf` arrays are read.
  - WAITING on Jasper's question 10: the value from an association with NO
    CONDITION (`Trophic_groups`, `Light_level_at_locns`). His equations write
    `[Biomass_in]`, one per location; the app's rule (`Diagram.valueAt`) expects
    `[[Biomass_in]]`. This covers 34 of the 38 remaining export problems and 8 of
    the 68 arrays. His `.spf` hints he is right (`Marine_location`: 242 instances).
    Fixing that rule should be the last step before his model builds and runs.
    Offered to Robert: change the rule now and revisit it after Jasper answers.
  - Also his: question 8 (`var2`, `var3` with no equation). Known fault 1 (README):
    delay1/3 and smth1/3 in models made in the app need the fragment submodel,
    which the exporter does not add (asked of Jasper).
- ENGINE now Simile 7.5.2 (82d06a8), PINNED TO JASPER'S RELEASES (MAINTAINING,
  "Updating Simile"); both run-time patches gone (his release has them).
- COMMAND-LINE CONVERTERS for Jasper (66138f5, 651af02): `tools/engine/json2pl.js`,
  `pl2json.js`, `NOTE-command-line-converters.md`.
- Earlier in December: structure patterns (114596e, `tools/check_patterns.py`);
  added display widgets cell map and polygon map (66e9f1f); the Vensim converter for
  Earth4All (fe83975; the model is in models_from_others, `earth4all/`); ESML (EPA's
  ecosystem services library) started in models_from_others (InVEST models sim11, sim84).
- MATRICES (2026-11-28, for the Owen-Smith matrix programs): Simile is row-first;
  `[[m]]*[v]` multiplies element by element; `transform3([[m]],[v])` = m·v, as all
  the textbook programs use. A general m·v needs no C: a macro, `transform3` with
  `count([v])` in place of 3 (README in the Owen-Smith folder). Not built yet.

**STATE 2026-11-28: everything committed and pushed, working tree clean; no release
since 2026-11-23.**
- AUTOMATIC LAYOUT (Robert asked, 2026-11-24; committed today, 7d5f6d6): Edit ▸
  Arrange diagram and the diagram's **arrange** button. ELK's stress layout
  (`src/arrange.js`, `vendor/elk/`, EPL-2.0, Robert's go-ahead), the selection held
  in place, one undo step. arrange.py 13/13. Tried on the 25 Owen-Smith models
  (rhino, the largest, under 2 s); weak spots: the rainfall/biomass hub stays dense,
  and influences crossing a submodel's edge cut across its contents. Not done: edge
  routing, ELK's layered method, inside hidden or selected submodels.
  `NOTE-graph-layout.md`. NEXT for it: try it on the next models that arrive with
  no layout (the matrix programs, once converted; Robert: leave those for now).
- RUN MODES decided (57245d4, `NOTE-run-modes.md` "Decided"): nothing built yet.
- Every `NOTE-*.md` names its own file under its title (CLAUDE.md, "Notes").
- Working across simile and simulistics agreed (69ba76a; CLAUDE.md, last section).
- ENGINE FAULT 9 committed (1dbd182; found 2026-11-23, NOT investigated): an array
  given more values than its declared size runs with no error and overwrites other
  values (`tools/engine/README.md` item 9, model `fault9-array-overrun.json`). For
  Jasper, like 5, 7 and 8; or caught by the generator, or by the completeness check
  comparing the declared size with `Diagram.valueAt`. simile_build.py now refuses a
  name found in more than one inner submodel (the cause of the wrong wiring).
- coral.ipynb committed (1f5c0a3: only the kernelspec JupyterLab added); its two
  identical backups deleted.
- "Update the restart note" (Robert) = edit RESTART.md, commit it alone, push to
  origin main, without asking again. Kept as a memory, and as an auto-mode allow rule
  in ~/.claude/settings.json (`autoMode.allow`; it worked on its first use).
- MODELS FROM OTHERS a repository (Robert, 2026-11-28): `~/Projects/models_from_others`,
  PRIVATE on GitHub (robert-mue/models_from_others; the originals are others' work).
  Its README lists each collection's source, permission, conversion and gallery status;
  commit there, not here (CLAUDE.md). System Zoo folder renamed
  `system_zoo_from_bossel_vensim` (no spaces). OPEN for Robert: no permission is
  recorded for Bossel's System Zoo (108 converted, none in the gallery).

**STATE 2026-11-23: RELEASED as 2026-11-23** (live, checked; tag and GitHub release):
a model's FAMILY in the Metadata panel (family.py 10/10; live: 13 listed, a click
opens another beside it), and 20 of Norman Owen-Smith's TrueBASIC wildlife models in
the gallery (gallery 0b296c6, 27 models; his permission by email to Robert,
2026-11-23). Conversion: `~/Projects/models_from_others/wildlife_models_from_owen_smith/`
(README; convert/make_models.py, make_gallery.py), built with tools/python/simile_build.py.
NEXT with these models (Robert): the 24 "matrix" programs, most likely as
fixed-membership submodels (as the AGEINTR family shows) — FIRST settle what
Simile's vector × matrix product does, and row- or column-first (Robert,
2026-11-28; their README, "Before converting them"); the 4 rainfall-driven
age-structured ones (KUDUDYN, KUDYNMRB, UNGULDYN, RHINODYN). LATER, once those are in:
a display widget for matrices, a square grid showing e.g. vegetation state
transitions (Robert: "not something I've done much work with"). WAITING: Jasper, on
how a population submodel orders births and deaths within a step (Robert emailed
him); the individual-based AGEINTR is held back from the gallery until then.

**2026-11-22 (just after midnight): everything committed and pushed; no release
since 21d** (all later work is examples, tools and notes; nothing for the app's users).
- JUPYTER (Robert: "That's amazing"; research is a MAIN audience, common ground with
  people who write Python to run experiments with models): `examples/papers/coral/
  coral.ipynb`, committed WITH its results (readable on GitHub): the model's diagram
  and equations (read from the model), one run against the authors', calibrating N
  (the paper's own N fits as well as a least-squares grid), projections (close to the
  paper's headline numbers), sensitivity (273 runs; `b` -25% missing: fault 8).
  `tools/python/simile_run.py` (PROTOTYPE: the app's engine in a hidden Chrome here):
  `Session(...).run(...)` -> DataFrame, `diagram()`, `equations()`. `NOTE-jupyter.md`:
  how to make a notebook for any model, and Robert's DECISION: a pip-installable
  package next (first a trial: the wasm engine under Node.js; licence with Jasper).
  Python: ~/Projects/simile-notebook-env (open with its bin/jupyter lab). Robert edited
  and re-ran cells himself: "very cool".
- CAREFUL: JupyterLab left open holds its copy of a notebook and SAVES IT BACK over a
  file rebuilt on disk (it did, 2026-11-21 23:43). Before rebuilding or re-running
  coral.ipynb, ask Robert to close its tab.
- ENGINE FAULT 8 (with Jasper, like 5 and 7): runs that never finish — 24 variable
  parameters with a series; and `b` x0.75, the symbionts sinking past 1e-63. Engine
  README has how to reproduce.

**2026-11-21 (evening): RELEASED as 2026-11-21d** (the reference's guidance on
reproducing published models; the app unchanged since 21c; tag and GitHub release),
gallery 0431a09 (live, checked). Robert tried Field in 3D in a real browser window:
"worked fine". Since 21c:
- GALLERY: two new models, live and checked from the live app — `agroforestry`
  ("Trees over pasture", opens in Field in 3D) and `coral` (opens with
  `coral.parameters.json`, the authors' GBR RCP 4.5 temperatures, cited; Robert
  agreed to publishing their data). The gallery's check/check.py now allows a
  start time and field3d; presentation.py takes a run's start time.
- A PUBLISHED MODEL REPRODUCED, as a precedent (Robert: will it be straightforward
  in a year?): `examples/papers/coral/` (model, generator from the authors' repo,
  safe reader of their results, README with agreement and differences); the
  reference's section 2 items 13-20 and section 13 (comparing);
  `check_models.py --parameters --csv --vars --time-limit`; `tools/compare_series.py`.
  CLAUDE.md points to it.
- FAULT 7 written up for Jasper (a Claude Docs doc, Robert saved it as PDF):
  smallest case in the engine README. Open until Jasper answers. Fault 5 (time()
  drift) also with Jasper (~/Projects/for_jasper/time-drift-discussion.md).
- CPU CARE: a page stuck in the engine spins a core until its Chrome is killed
  (Robert's fan, twice). Test with `timeout`, and kill only the test Chrome:
  `pkill -f "^/opt/google/chrome/chrome --headless=new --remote-debugging-port=9350"`
  (a pattern on `--user-data-dir=...` also matches, and kills, your own shell).
- WAITING ON ROBERT: the run-control modes (NOTE-run-modes.md; he will reply);
  Jasper on faults 5, 7 and 8; when to start the pip package (NOTE-jupyter.md).
**RELEASED as 2026-11-21c (live; tag and GitHub release): fault 6 fixed** (a true/false
variable as an `if` condition; engine README). Fault 7 diagnosed, NOT fixed (two tries
hung the engine; Robert's fan). The coral model (Raharinirina et al. 2022) in
~/Projects/simile_models/coral/: agrees with the authors' published runs.
**RELEASED as 2026-11-21b (live, checked; tag and GitHub release): Field in 3D** (`src/widgets/field3d.js`,
three.js r147 in `vendor/three/`) and the agroforestry model
(now in the gallery as `agroforestry`): trees over 1600 pasture
patches, vertical-sun shading by association. Robert: "Really impressive!"; tried
in a real browser window, "worked fine". Ideas: roots in the soil, felling
animation, planting in rows.
**STATE 2026-11-21: RELEASED as 2026-11-21** (ramp's help; live, checked; tag and GitHub release). Before it,
**2026-11-20: RELEASED as 2026-11-20** (Robert: "make a release"),
live and checked (`src/release.js` on the site says 2026-11-20); tag and GitHub
release 2026-11-20. Before it, 2026-11-18d:
simile `main` = `release` (760dc4c plus restart-note commits), tags and
GitHub releases 2026-11-18, 18b, 18c, 18d; sienna 76a1f80; gallery 3baeb91. All three
match origin; nothing is half-finished. 18c: Model properties (the model as
the top-level submodel), whole-model enumerated types, enumerated types
usable (type names as sizes, "oak" in equations), and the reference
covering enums and associations. RELEASED as 18d: a METADATA tab
first in Model properties (Robert asked; `Sienna.metadataForm` shared with
the Metadata panel; model-props.py 18/18, samples.py 44/44). Open with
Robert (he is unsure; leave as is for now): whether the Metadata panel is still wanted beside it (it also shows
default displays and what is read from the model); submodels as modules
(think first); the run-modes proposal (`NOTE-run-modes.md`).

**RELEASED as 2026-11-20 (live, checked; tag and GitHub release):** Robert's Vensim suite (System
Zoo, 114 `.mdl` in ~/Projects/vensim_models/ZOO MDL) for the gallery. Built:
`tools/vensim/mdl2json.py`; run START TIME; flow BENDS (+ Simile course);
long-name WRAPPING; names lower case, stocks capitalised (Robert). EZ302
Cglobal matches a direct Euler run of its equations to 12 figures. 111 of
114 convert cleanly; 3 are unfinished exercises (A FUNCTION OF): EZ115,
EZ603 Pensions supplement, EZ606. Checks: bends 10/10, model-props 18/18,
presentation 24/24 (its field found by label now: Start time came first),
editor 19/19, two-views 22/22, round trip 65/72 as before.
OVERNIGHT 2026-11-20 (committed after his review): the 108
converted models in ~/Projects/vensim_models/Simile JSON/, the diagrams PDF
there too (System Zoo diagrams.pdf, 18 pages). World3 builds (ACTIVE
INITIAL). An independent Vensim simulator (tools/vensim/vensim_sim.py) and
compare.py found drift the app's checks could not: logging between steps
(engine takes a short step), the engine's time()/dt() not exact (Z_ models'
INTEGER cells), now all fixed in the converter. Lorenz (EZ206) and EZ214
FluidFlow differ by rounding amplified (chaos; a near-singular DET): they
agree for the first 50 steps to 9 figures. TIME is written as
`(round(time()/0.1)*0.1)` in equations: NO helper variable (Robert,
2026-11-21: it would add to the diagram, unlike the published one). When
the engine's time() is fixed (tools/engine/README.md fault 5, with Jasper),
reconvert with plain time() and compare with Vensim again.
THEN (2026-11-20, day): a delay/smoothing x stays as the sketch draws it,
equal to a stock `<x> smoothed`/`<x> delayed` above it (x had BECOME the
stock, a valve too: EZ210's rate_of_turn); 18 models reconverted, all agree.
PDF redone without the Welcome / please-wait overlays. tools/check_models.py
for Robert: the gallery's five recorded (--save) in check-expected.json.
ENGINE FAULTS FOUND (recorded, NOT fixed; Robert): delay1/delay3/smth1/smth3
do not build at all, const_delay builds but does not delay — see
tools/engine/README.md, "Known faults". The converter makes delays of stocks;
the 3 DELAY FIXED models (EZ211, EZ501, EZ502) are LEFT OUT (Robert). Also
fixed on the way: the exporter wrote `x>-0.1` as Prolog's unknown `>-`
(a space now goes between an operator and a sign; EZ513 built after).

**RELEASED as 2026-11-16:** the "You already have a copy of this model"
question is no longer confirm(): its buttons say "Make new copy" and
"Open previous copy" (focused); Escape does neither (`askChoice` in
src/main.js, Robert). open-address.py presses them: 27/27 http, 24/24
file. Robert asked how it meets EVENT LOGGING AND REPLAY; the answer
(from the code, not run): replay never meets it. Replay re-applies
effects, never commands — `menu.select` has no replay handler, so a
logged File ▸ Sample models… re-performs only its nested `panel.add`;
the samples panel's Open button is not logged, and neither is the
dialog; what is logged is what the answer did (`documents.import` with
the whole fetched model in its changes, then `panel.add`s; or nothing
for Escape, or for Open previous copy of a copy already open). So the
fetch and the question never run in a replay, as with File ▸ Open model
file's picker. Not replayed: run settings and parameter values (kept in
their own storage slots, not userData), and the first run.

**RELEASED as 2026-11-15e** (after 15d Robert found the Metadata panel
empty on the released site after opening pangolin, and 17 s to open it
in a new browser):
- **"Please wait – this might take 30 secs"** (Robert's words), a note in
  the middle of the page while the model compiler's tools load — the
  first compile of a visit only (`pleaseWait` in src/model-compiler.js).
- **Empty Metadata panel:** seen ONCE on the live site (fresh profile,
  after Ready: script tag there, widget never registered, no error);
  three more fresh tries all filled, so the cause is not pinned down.
  Opened while the tools download, the widget's script waits behind
  them. Sienna 76a1f80: a panel says "Loading <widget>…" while its
  script comes (and "Still loading…" after 20 s), never an empty box —
  if Robert sees that note stick, that is the clue.
- A gallery model's preset run settings now show in its run control at
  once (`presetSettings` emits `settings`), not 100 until prepared.
- presentation.py observes the status classes (a kept compiled model
  prepares faster than a poll). Checks: presentation 24/24, samples
  44/44, added-widget all pass.

**RELEASED as 2026-11-15d** (Robert's "ready to roll": points 1-3 as
I proposed them, 4 my proposal, the colours his):
- **No Load.** A model's own run control has no model menu or Load: ▶
  prepares (compiles what is drawn) and runs; ■ prepares and goes to the
  start; its settings are its own before it is prepared. Unbound run
  control (Free layout) keeps load/unload and SimiLive's demos.
- **Status line a traffic light** (Robert): bold on green (can go), orange
  (in progress), red (cannot: a failure, or "N elements are incomplete",
  ▶ greyed).
- **Default displays**: `presentation` in the model spec (run settings;
  plots of element ids; sliders), src/presentation.js. A model OPENED with
  one (sienna's `documents` `opened` hook) gets its displays, prepared
  and run once: a gallery model opens with its graphs drawn. Set with
  Metadata's "Use the displays open now"; a plot keeps its variables over
  a reload (`plotter.state()`).
- **The gallery's defaults are MY PROPOSAL, still for Robert to correct**
  (he tried pangolin and liked it): bank account (account; run 10, step
  1); Lotka-Volterra (X and Y; 50, log 0.5); Trees (total, then tree
  sizes; 300); LAMOS (patch soil water, then patch fuel load, 225 lines
  each; 120 — the weak one: a grid would suit it); pangolin (pangolins +
  common_species, then effort, then sliders; 50, log 0.5, step 0.1).
  Gallery check.py checks `presentation`; its README says how to set it.
- **Metadata: a Web page field** (Robert, after trying pangolin):
  `metadata.page`, the model's page in the model gallery; the panel shows
  it and the paper's address as links (new tab). Each gallery model has
  its page (gallery check.py holds it to models/<name>/).
- **Bug fixed:** run settings and parameter values were in un-namespaced
  slots (`simile.runSettings.v1`, `simile.fileParameters.v1`), so
  ?newuser inherited the real store's. Now `sienna.simile.<slot>`; the
  real store adopts its old ones once.
- Tutorials: no "click load"; Bank account's Step 1 tells of the Welcome
  and Sample models; all pictures retaken (`quiet()` in lib.py puts the
  Welcome away).
- Checks, all passing: presentation.py 24/24 (new); samples 44/44;
  open-address 26/26, 23/23 (file); two-tabs 13/13; two-views 22/22;
  editor 19/19; added-widget; file-params 29/29; help-pages clean; both
  embedded-widget pages run.

Headless lessons from today: `shot(name)` writes to `$HEADLESS_OUT` or the
cwd PLUS the name, so an absolute name lands in a nested folder under
tools/headless/ (one was committed by mistake, then removed) — give a
relative name. A Chrome restarted on the same `--user-data-dir` restores
its last tab; if that tab was mid-run it can hang every script (no
answer even to Page.enable): stop it and start on a fresh profile
directory. Chrome's 600 s cap can expire mid-script: give it 900. Scratch
files in tools/headless/ go under `_*` names: .gitignore keeps them out
(two stray screenshots were committed today, then removed).

NEXT: Robert's findings on 15e (if a panel sticks on "Loading…", or is
blank with no note, that is the clue to the empty Metadata panel). Then
for Robert: correct the proposed default displays if he wants; a test
drive by trusted old-Simile users. Open for Robert: my draft keywords and
descriptions in the gallery's five specs; which further models go in the
gallery; a paper for LAMOS. Known limitation: in the areas layout, the
Sample models panel is a tile, not floating.

**RELEASED as 2026-11-15c (Robert's design): SAMPLE MODELS and METADATA.** File:
"Recent models" under Open, "Your models" (all, A-Z) lower down, "Sample
models…" at the bottom (sienna 3e0572e, `trailingItems`). The Sample
models panel (`src/widgets/samples.js`): the one panel about NO model,
floating, closed only by the user; a sortable table of the gallery's
models (title + description, keywords, size subs/stocks/flows/vars,
features, Gallery page / Paper links, Open). Metadata (title,
description, keywords, paper) lives IN THE MODEL SPEC, `metadata`
(Robert); size and features inferred from the structure, never stored.
Gallery 9433aa6: metadata in all five specs (keywords and short
descriptions are MY DRAFTS: Robert to look over), `models/index.json`,
check.py checks both. A first visit gets the panel and a Welcome
(tutorial links; gone at the first press or key). New users' models start
EMPTY: the built-in models seed only with `?demos` (the checks ask for
them). Checks: samples.py 43/43; open-address 26/26 and 23/23 (file),
two-tabs 13/13, two-views 22/22, editor 19/19, added-widget passes. METADATA panel (Widgets > Metadata, `src/widgets/metadata.js`, Robert
asked before the release): a model's metadata entered and shown, one
undoable edit per field, size and features below (`Sienna.modelSummary`,
src/model-summary.js, shared). Not done: in the layout "Model and
simulation areas" (View > Layout; the model's panels as tabs in two
tiled areas) the Sample models panel opens as a tile, not floating;
Robert told of it, said OK (a tester starts in the default layout,
where it floats).

RELEASED as 2026-11-15b: "panel" wording (below). Both
repos (simile, sienna) match origin. RELEASED as 2026-11-15 (checked
through the gallery's pangolin link in the live app): opened from an address (`?open=`,
the gallery's link), the app starts CLEAN, the last session's panels not
brought back, only the default layout and that model (`src/main.js`,
end); a plain start afterwards restores that session. Robert had "slight
reservations" (the model made before is not shown) but agreed; all models
stay in File > Open. open-address.py 26/26 (http), 23/23 (file://),
two-tabs 13/13. And the default layout is now labelled "Model and
simulation PANELS" (Robert: the project's word is panel, never window;
its id stays 'windows', which saved sessions name). RELEASED as
2026-11-15b (Robert asked): "panel" everywhere the user reads it — View >
Panels and Arrange panels, "(no panels open)", "Model panel" /
"Simulation panel" in the tutorials, help/widgets.html and both widget
briefs; sienna 300b249 (its DESIGN.md 19.2 vocabulary revised; API names
App.windows / windowItems / showWindow kept). Screenshots needed no
change. Left as "window": Simile desktop's own windows, the browser
window. Editor 19/19, two-views 22/22, open-address 26/26, added-widget
passes; the tutorial scripts (which rewrite screenshots) were not run,
their menu labels updated. The model
gallery (robert-mue/model_gallery) has bank-account, lotka-volterra,
trees, lamos, pangolin. Waiting on Robert: which models next in the
gallery, a paper for LAMOS, and the small things listed below.

**NOW: nkometou.pl** — a large old-Simile model (CamFlores lineage; forwarded by Jasper; 99 submodels, 5213
influences), Robert's test of whether the app covers the whole model
language (events apart). See "Now: nkometou.pl" below and
`NOTE-nkometou.md`. RELEASED as **2026-10-31b**: SATELLITE submodels and
TABLES read from data files. RELEASED as **2026-11-01**:
**PARAMETERS** — fixed and variable, the Parameters panel, values over
time, JSON parameter files (`NOTE-file-parameters.md`). RELEASED as
**2026-11-01b**: **CROSSING FORMS** — Simile's own rule
(`Diagram.valueAt`, any nesting; Robert: "you can't just check for
specified patterns"), checked against all 4783 `use` terms Simile wrote
(`tools/headless/scripts/crossings.py`: 4763 agree, the rest stale or
unfinished). Role arrows crossing boundaries, two associations on one
influence, `size('caption')`.
RELEASED as **2026-11-02** (Robert on nkometou: "fantastic improvement for loading and dragging"): **values of any
shape read** from a model running in the page (`sx_value`, recursive);
**Simile's own parameter files read** (XML and the old text format);
value-less variable parameters run at their range's MIDPOINT, booleans as
FALSE (AD HOC, to revisit); our parameter files saved as
`<model>.parameters.json`. **nkometou RUNS in the app with its real
parameter values** (100 time units in 74 s). Its files live OUTSIDE the
public repo: `~/Projects/reference_models/nkometou/`. Then (2026-11-02,
9f85009 … 20aa18a) **large diagrams made workable**, after Robert found
nkometou's diagram overlapping and "Page Unresponsive" on load and on
drag: GHOSTED drags (all five kinds), one redraw per model change, a
memoised drawing (redraw 33 s → 0.5 s), and **SCALED SUBMODELS** as in
Simile (77 of nkometou's 99) — which found that our EXPORTER wrote
submodel contents in the wrong frame (fixed; roundtrip now compares
layout). See "Done: large diagrams" below. Robert on the release:
"fantastic improvement for loading and dragging". RELEASED
as 2026-11-02. RELEASED as **2026-11-03**: a **SUBMODEL
PROPERTIES DIALOG** after Simile's, **nkometou's build halved** (~480 s ->
~240 s), double-click working on large models. See "Done: the submodel dialog and the build"
below. Left for an in-person session with Jasper (Robert, 2026-11-03):
checking nkometou's numbers, and the stop-gap parameter defaults. The
**Values table** display is PARKED (see below). NEXT: Robert's call.
Small things open, none chosen: an influence has no dialog of its own
(Simile opens one on a double-click; ours does nothing, or opens what is
under it); notes on NODES are still dropped on import (the dialog's tabs
could hold them); the submodel dialog's left-out features (image, external
code, threads, data-records and grid kinds). Release only when Robert says
so.

**RELEASED as 2026-11-11b (Robert asked): a drag in
one diagram is FOLLOWED by every other diagram of the same model while in
progress** (Robert: before, the other
updated only at the drop). Sienna d69902c: `userData.announce(ref,
message, from)` / `hear(prefix, fn)`, what is IN PROGRESS, never stored,
saved, logged or undone; widgetBase `_announce` / `_hearAnnouncements`
(own left out). Simile d20a167: each gesture (element and submodel move,
label, bend, resize, port) announces itself and `{gesture:'end'}` BEFORE
its commit; other views draw the same ghost (`_follow`, sets their own
`_drag`/`_portDrag`/`_bowDrag`/`_labelDrag` so they start no gesture
meanwhile) and on 'end' only `_renderSoon`, so the drop's write (same
task) gives one redraw. Shared helpers `_ghostBend`, `_ghostPort`,
`_labelTo`. nkometou (1091 elements dragged): follower ~105 ms at the
start, ~1 ms a frame; the drop redraws both views (~1.5 s), as before.
Check: `tools/headless/scripts/two-views.py` 22/22; editor 19/19, grammar
and fixtures, two-tabs 13/13, sample pages run. Live, checked.

**RELEASED as 2026-11-11**: Pangolin harvest
re-laid out at about half the spacing (Robert: "much better"; 760x590 ->
425x328; six flow labels moved above their valve, opportunistic_catch's
to the left: `layout.labels`, keyed by the VALVE node), fit in its Model
window 0.60 -> 1.04; and fit's margin 40 -> 16 px (`padding`, the
diagram widget's option; app-wide, pages too), 1.04 -> 1.18. Editor
tests 19/19. Existing copies keep the old layout (seeded only when
missing); the gallery has the new one and its picture. What still leaves
space at a fitted diagram's sides is the window's shape, not the margin.

**RELEASED as 2026-11-10**: the model gallery
(below), the import fix for the oldest files (lamos1a/b), Pangolin
harvest run for 50 years (Robert: 1000 too long; presetSettings applies
only when the model is first seeded, so existing users keep theirs).

**RELEASED as 2026-11-09**: what follows (one live
tab, `?open=`, pages taking a model's address), and since then: the
exporter REFUSES a name nothing supplies (an arrow missing, or the element
deleted), by name, instead of "the model would not compile" (c067b0b;
`Diagram.over(model)`); `size(<submodel>)` no longer drawn red (AntsWorld,
drainage1, lamos1a/b); "select" not "choose" everywhere, tutorials
included; ALL 49 TUTORIAL PICTURES RETAKEN (15bd9b1): Bank account has its
own script now (`bank-account.py`, checks the values the text quotes),
Predator-prey's stages 2 and 4 repaired, Trees' submodel step rewritten for
the tabbed dialog. How to retake them: tools/headless/README.md. Trap: a
dialog's equation box must be scrolled to the MIDDLE before it is clicked,
or the click misses and a Backspace deletes the selected element.

**LATEST (2026-11-10, after that release): the MODEL GALLERY is made and
live** (see its section below): github.com/robert-mue/model_gallery,
https://robert-mue.github.io/model_gallery/, three tutorial models in it,
static pages, `check/check.py`. Each page's real link followed into the
PUBLISHED app and checked: the model opens, complete. Nothing in the app
changed but comments and docs ("gallery", not "library"), so no release
is needed for it. LAMOS ADDED (Robert asked): lamos1a from the
catalogue, its one comma-for-"and" condition (`neighbours` in
patch_results; our grammar's known exclusion) rewritten with `and` so
nothing is red: same values over 120 months, checked. Adding it FOUND an
IMPORT BUG, fixed (1e6591f, released 2026-11-10): the oldest files (lamos1a/b,
2003) give elements a `bounding_box` and no `centre`, and we read only
`centre`, so 83 elements sat on 13 spots; now the box's middle.
Roundtrip unchanged (65 of 72), grammar and fixtures green. The gallery's
lamos.json was made with the fix, so it shows right in the released app
(checked through the published link). LAMOS has no paper link yet: ask
Robert. PANGOLIN HARVEST ADDED (Robert; src/demo-pangolin.js's model spec
as seeded, i.e. migrated): the paper (Almeida, Bonachela & Lockwood 2023,
J. Appl. Ecol. 60(5): 754-763, doi:10.1111/1365-2664.14376) and its Dryad
record (the R script, doi:10.5061/dryad.0p2ngf25b), both checked against
their DOIs. Opened from the gallery it runs for the app's default 100, not
the seeded run length (presetSettings is not in the spec), so the page
says 50 years at 0.1 (Robert, 2026-11-10: 1000 too long; seeded now 50
too). RELEASED with all this as 2026-11-10. NEXT: Robert's call: which models go in the gallery
(and their descriptions, papers, pictures). Headless trap seen again: a
`pgrep -f` pattern matches the shell running it; find Chrome by
`ps -eo pid,comm,args` with comm == chrome and no `--type=`.

**2026-11-10: the MODEL GALLERY** (Robert: "gallery", NEVER "library",
which sounds like a software library): its own repo,
github.com/robert-mue/model_gallery, published with GitHub Pages
(main, /) at https://robert-mue.github.io/model_gallery/. Local checkout:
`~/Projects/model_gallery`. Its README is the curator's guide. Each model
has its own directory, `models/<name>/`: `<name>.json` (the model spec, as
File > Save writes it: plain JSON, no Simile.model(...) wrapper),
`<name>.parameters.json` optional beside it, `index.html`, pictures as
needed. Curated = commit access. A page is STATIC (Robert, 2026-11-10: not
live yet, scaling etc. not worth the time now): at least a title, a short
description, a paper link if there is one, and the Open in Simile link
(`https://robert-mue.github.io/simile/index.html?open=<the .json on the
gallery site>`, new tab). Check: `python3 check/check.py` there (every
model directory, its spec, its page, its link exactly right, its
pictures' sizes, the index lists them all). Seeded with the tutorials'
three models, built by the headless scripts and saved as File > Save
does: Bank account (rate put back to 0.1), Lotka-Volterra (Predator-prey
stage 5), Trees; each opened by address and run in the app (checked).
WHICH models to add is Robert's. The model spec carries no run settings,
so a model opens with the app's default run settings; each page says
what to run it for.
Built for it in the app, KEPT for later: (1) sienna ONE LIVE TAB
(2d76737, 27716b5; app a676d02): the app open in two tabs used to lose
work; now the tab opened last writes, the other stands down with a
notice. `two-tabs.py`. (2) `index.html?open=<address of a .json>`
(cceaa5b): ANY address (Robert), the copy records `openedFrom`, the same
address again offers it, parameter file beside it or `&parameters=`.
`open-address.py`. (3) embedded-widget pages take a model BY ADDRESS
(e34f878): `Simile.model(name, '<model>.json', run)`; `src/remote.js`
shared by both. (3) is NOT used by the gallery's pages yet; the open
questions of a live page (diagram scaling: lamos fits a 340px box at
27%; which variables to plot) are shelved with it.

**RELEASED as 2026-11-05: an ENGINE MAINTENANCE GUIDE**,
`tools/engine/MAINTAINING.md`, at Robert's request: how a future session
fixes Simile's code, changes the generator or takes a newer Simile. Our
changes to Simile's code are patches (`tools/engine/patches/`) and
replacement predicates (`generator/headless.pl`, `struct_db.pl`), NEVER
edits to the checkout (Robert asked why; the guide says). The checks are
committed now: `tools/engine/check/generate-all.sh`,
`tools/headless/scripts/run-values.py`, `tools/engine/check/pages-current.sh`.
Found doing it: `export-pl.js` and `compiled-file.js` had been broken
since 2026-10-21 (no equation parser loaded), so `build-model.sh` failed and
BOTH sample pages' compiled models were STALE: every reader compiled the
model in the page. Fixed, rebuilt, checked (ccebd26). `build-model.sh` now
uses the headless generator: no display needed.

Before that: **widgets the user
adds** (by URL, file or toolkit; 2026-10-22) and **helping people write one**
(2026-10-24/25: instructions for an AI assistant, errors on the panel,
Reload, a data interface for displays, the author's guide) are built in
sienna and simile, RELEASED as **2026-10-25** (see "Done: widgets the user
adds" below). Robert tried the AI instructions with Claude
and his widget "worked first time"; it is now the second example,
`examples/widgets/submodel-contents.js`, with his one-sentence request quoted
in its header and in the guide ("What to ask for"); and the AI instructions
ask for a FILE TO DOWNLOAD rather than a code block to copy (sienna 7e8f674,
Robert's request). Those three are RELEASED as **2026-10-31**. Still parked: item 38 (the Simulation window), automatic layout,
node styling. 2026-10-21 was the day
Robert called **a milestone**: a two-party association model (farmers &
fields), built by hand in the editor as he built it in the old Simile, now
checks, compiles in the page, runs and plots — farmers, fields and the
pairings between them. "What could have been show-stoppers weren't."
All of it is RELEASED as **2026-10-21**; then **2026-10-21b**
added: submodels have a pastel background that deepens with nesting
(`_submodelFill` in `src/widgets/diagram.js`: hsl(205, 70%, 96% − 5% per
level, not below 80%), Robert's one exception to "styling later", for the
impression it makes. The editor regression net exists
(`test/editor.html`). Item 38 (what the Simulation window is for) is parked
to think through; the discussion is kept near verbatim in
`NOTE-run-control-loading-model.md` (written 2026-10-22).
If you are picking this up cold — a new session, a new machine, or a week
later — read this first. `STATUS.md` is the full record (items 46–47 are the
last two days it covers); this is the part you need to get moving.*

**When to rewrite this note.** By event, not by the calendar — a note that
restates the diff goes stale faster and gets trusted less. Rewrite it when:

1. **the queue changes** — a job finishes, a new one appears, or a decision is
   deliberately left open;
2. **before any deliberate stop** — end of session, end of day, before travel;
3. **when a trap is found**, while it is fresh and while the wrong version of it
   is still doing damage.

Not for code that merely accumulates: the commit messages here are long on
purpose and `git log` reconstructs the rest. This note carries only what the log
cannot — what is next, what is undecided, and what will bite you. Whoever is
working the keyboard should do this unprompted; it should not need asking for.

---

## Where things stand

**Everything is committed and pushed**, in both repositories, on `main`. Run
`git log --oneline -1` in each for where. Nothing is half-finished.

**The app is public, and released by date.** https://robert-mue.github.io/simile/
is GitHub Pages built from the **`release` branch**, not `main`: pushing to
`main` publishes nothing. A release (only when Robert says "release"):

1. append an entry at the END of `RELEASES.txt` (oldest first, **ASCII only** —
   a `.txt` opened over `file://` may mis-decode UTF-8);
2. set `window.SIMILE_RELEASE` in `src/release.js` to the same name — it is
   shown at the right of the menu bar, and Help ▸ Release notes opens the file;
3. commit and push `main`, then `git push origin main:release`;
4. an annotated tag of that name, pushed; `gh release create <name> --notes-file …`;
5. wait for `gh api repos/robert-mue/simile/pages/builds/latest` to say `built`,
   then check `…/src/release.js` on the live site.

Names are the date; a second release the same day takes a letter
(`2026-10-13`, `2026-10-13b`, `2026-10-13c` — the latest). No licence yet, the
catalogue stays public, and sienna is not to be made public yet (Robert).

**The tutorials are done.** Help ▸ Tutorials: Bank account, Predator-prey,
Trees (`help/tutorials/`, screenshots under `img/<name>/`). Written as the old
tutorials are; where the app differs, a "Not yet in the web version" note.
Each one was built step by step in the real app, headless, and its numbers
checked — the harness is now in `tools/headless/` (read its README), so
screenshots can be retaken after a UI change.

What the tutorials made us build, in one line each (STATUS 46–47 for detail):

- the **Graph tab** — sketched graphs, the file form measured on the engine;
- **lollipop display** (Widgets ▸ Lollipop diagram) and a **line per member**
  when plotting a population variable;
- the **population symbols export** (creation, immigration, loss, reproduction —
  palette shows Simile's names), and `{size}` for a list leaving a population;
- three exporter bugs that had stopped models running at all (`time()`,
  capitalised names unquoted twice over);
- running fixes: the time step applies from a reset, ▶ reloads an edited
  model, run settings remembered per model;
- File ▸ **Rename model**; renames carried into equations; the **name rule
  imposed** (underscores, no spaces — a red box and a suggestion);
- names shown **like file paths**: relative inside the viewer's own submodel
  (`a`, `S3/f`), absolute with a leading `/` outside it (`/c`, `/S1/a`);
- displays can take a variable **not yet loaded** ("from the next run"),
  filled in when ▶ next loads the model.

**Standing numbers.** Quote these only after re-running the checks below, since
they are exactly what a regression would change. All re-run 2026-10-21:

| | |
|---|---|
| catalogue round trip | **65 of 72 identical, 0 differ, 7 refused, 1 lossy import** (2026-11-01, after crossing forms) |
| fixtures | 8 of 8 reach a fixed point and audit clean |
| equation grammar | 1391 of 1412 parse, 21 known exclusions |
| editor (`test/editor.html`) | 14 of 14 gesture tests pass |

Every remaining refusal is an element left unfinished in its source file.
The 7 refused: 4 with elements unfinished in the file, and test02's three
(pre-9.0 implicit arrays: `Var1`, an array, used bare). Crossing terms:
`crossings.py`, 4763 of 4783 agree with Simile. Parameters: `tools/headless/scripts/file-params.py` (25 PASS).

**But note what "identical" does and does not mean** — see the traps below. It
is the strongest cheap check, not a complete one. The complete one is running a
model on SimiLive.

## Now: nkometou.pl — covering the whole language (Robert, 2026-10-31)

`~/Projects/simile_models/nkometou.pl` (1.75 MB, Simile v7.5, plain Prolog;
Jasper forwarded it at Robert's request — not his model; a second, larger one exists. Kept OUTSIDE the repo, `~/Projects/reference_models/nkometou/`: `nkometou.json` + `nkometou.parameters.json` (what to load), the originals `.pl` + `.spf` (never renamed), a README — one directory per model, Robert's rule; not to be published until its terms are settled). Robert:
not a good strategy to work through its whole error report; take one area
at a time, with a small test model for each (he made
`satellite_submodel.json` / `.pl` for the first). Full survey and order:
`NOTE-nkometou.md`.

- **Imports** in 0.3 s (1567 nodes, 2883 arcs, 99 submodels). Export is
  refused; compile not reached.
- **Done — satellites** (8e77c38): a submodel with ONE role arrow (Simile's
  "satellite") has one instance per base instance, so a name leaving it is a
  list (`use(none,in_hierarchy,{vol3},list(1))`). `Diagram.isMultiInstance`
  is now the one rule (population/fixed, a condition, or an association
  whose base is many-instanced) for the exporter AND the names the dialog
  inserts. Robert's model compiles and runs (sum_vol3 = 21).
- **Done — tables** (df363fd): `table_data` from a CSV kept as
  `props.table`, written back beside the `table(…)` equation; read-only
  **Table** tab in the property dialog. All 43 tables in use kept; the
  other 3 tables and 10 graphs are on orphan function nodes Simile never
  uses. A table model compiles and runs (v = [5,7,9], total 21).
- **Done — parameters** (2026-10-31/11-01, released 2026-11-01; design, findings
  in Simile's source and Robert's decisions: `NOTE-file-parameters.md`).
  Simile's "Data source": Derived / **Variable parameter** (read every step:
  a slider, or values over time) / **Fixed parameter** (`param_type=file`,
  read at reset); `props.paramKind`, `exportSimile.parameterKind`, explicit
  (Robert), imported by Simile's rule (no function node → a parameter).
  **Parameters panel** (Widgets ▸ Parameters, `src/widgets/parameters.js`):
  grouped by submodel; values never in the model spec — kept beside it and
  in JSON parameter files (`.spf`, Robert: JSON, as the dialogue's own entry
  is); values over time `{"0": 5, "10": 7}` with last/closest/interpolated.
  Engine: `sx_param_fill`, `sx_param_series`, `sx_param_unseries` (bridge,
  run-time library rebuilt). 17 of the 20 catalogue models with parameters
  now run in the page (the 3 others: unfinished elements), Thornthwaite
  included. nkometou: 31 variable, 15 fixed, no "has no value" left.
  Open: a population's parameters, wrap time, Simile's XML `.spf`,
  SimiLive, and WHEN/WHERE the panel appears (Robert: later; he dislikes
  Simile showing it only on Run). Robert also foresees a "project file"
  (model + alternative `.spf`s + more, as `.sml` is) — later.
- **Done — crossing forms** (2026-11-01, 6ee72cc; released 2026-11-01b). Robert:
  nesting is to any depth, "you can't just check for specified patterns".
  So: Simile's own rule from its source (m_update.pl
  `get_unit_conversion`/`add_brackets`, ame_gen.pl `get_all_dims`), as
  `Diagram.valueAt` — units wrapped per dimension of each submodel left,
  brackets read off. 4763 of 4783 Simile-written `use` terms agree
  (`crossings.py`). The nkometou "ten problems" were mostly ONE importer
  bug: role arrows whose base is nested in another submodel (segmented,
  like influences). Also two associations on one influence
  (`Diagram.associationCrossings`), one name in two forms (`ID1`/`[ID1]`),
  `size('caption')` renaming, pre-9.0 array variables, the ID1/ID2 swap.
  61 catalogue models run with values identical to before (fixed seed).
- **nkometou now exports, compiles and RUNS in the page** (0f288b8): build
  ~470 s (once per edit, then kept), reset 0.3 s, 3 steps 0.6 s, 1354
  components, placeholder parameter values. Details: `NOTE-nkometou.md`.
- **Done 2026-11-02 — reading nested values** (05e9ac3): `sx_value` in
  bridge.cpp walks the run-time library's shape (`translate_dims`)
  recursively — array per fixed size, object per variable level (keys the
  member's number / the pairing's indices), a conditional submodel's value
  or null. Every nkometou shape reads; in the catalogue 261 values that
  were null now read and none that read before changed (value by value).
- **Done 2026-11-02 — Simile's parameter files** (4d539e1): Parameters ▸
  Load… reads Simile's XML `.spf` (single_value, multi_value, byte_array
  incl. time series) and its first MIME text format; data-file references
  and per-record (population) values are reported, not read.
  `nkometou.spf`: all 15 values.
- **AD HOC, TO REVISIT** (Robert, 2026-11-02): a value-less variable
  parameter runs at the MIDPOINT of its range if it has one (Robert's
  rule), and a value-less BOOLEAN as FALSE (nkometou's 15 innovation
  switches, which have neither). Robert: revisit, "presumably by making it
  a formal requirement that a default value must be provided".
  `NOTE-file-parameters.md`.
- **File names** (Robert, 2026-11-02): our parameter files are
  `<model>.parameters.json` (an extension says what is inside); Simile's
  originals keep `.pl` / `.spf`, NEVER renamed or edited.
- **nkometou runs in the app with its real values** (492dfc8): import,
  Parameters ▸ Load… the `.spf`, ▶ — 493 s compile (once per edit), 100
  time units in 74 s; households leave, soil fertility changes. Not yet
  checked against a run in Simile itself.
- **Where nkometou lives: OUTSIDE the repo** (Robert, 2026-11-02; its
  terms of distribution are unsettled, incl. whether its data identify
  individuals): `~/Projects/reference_models/nkometou/` — `nkometou.json`
  and `nkometou.parameters.json` (what to LOAD: File ▸ Open model file…,
  Parameters ▸ Load…), the originals `.pl` and `.spf`, a README. Robert's
  rule: ONE DIRECTORY PER MODEL in `reference_models/`, model + parameters
  + notes together. It WAS pushed to the public repo for a few hours
  (e33a4fb, removed in 30105b3); Robert: do NOT rewrite the history.
  `crossings.py` reads it from there. Not Jasper's model — he forwarded it
  (FLORES → CamFlores lineage; Robert co-led FLORES).
- **PARKED — the Values table** (Robert, 2026-11-03): "It has so many
  layout options, and one can't anticipate what the user will want. The
  trick will be to provide what users want without overwhelming them with
  a whole suite of options." The proposal, for when it comes back: pick any
  component, rows = instances by path (`patch 12 · maize_crop`), an array's
  elements as columns, blank for null, updating as it runs; then plotter
  aggregates (sum / mean / count over instances) over time. Do not start it
  unprompted.
- Still open: checking nkometou's numbers against Simile (Robert, with
  Jasper in person, later).
- **How to probe nkometou** (scratch, not committed): import, export,
  `swipl generator/headless.pl` natively with `hl_setting(trace,true)` to
  see Simile's `Query` messages (`bad_parameter`, `failed_ref_in_dimensions`)
  — the in-page build only says it failed.
- **Checks added:** test-only fixtures `test/fixture-satellite.js` and
  `test/fixture-table.js` on `test/fixtures.html` (8/8);
  `tools/headless/scripts/file-params.py` (29 PASS);
  `tools/headless/scripts/crossings.py` (4763/4783).
- Found on the way (parameters), fixed: `if'Ta'>0` imported as `ifTa` (`plainNames`);
  `"false"` exported bare (now the atom `'"false"'`); units lost on a
  variable with no value and no function node.

## Done: the submodel dialog and the build (Robert, 2026-11-03; released 2026-11-03)

- **Submodel dialog** (16555b4). Robert: base it on what Simile provides,
  tabs like the node dialog, scaling under styling, a tab for descriptive
  text. From Simile's `Disaggregate` (Run/forms.tcl): tabs Instances, Styling,
  Notes, Advanced, declared in the schema (field `tab`, `firstTab`, `layout`,
  `explain`, `showWhen`; types `scale`, `colour`, `longtext`). Relative scale is
  Simile's `refatten` (`Diagram._setScale`): box and positions stay, only
  drawn size changes, a nested submodel keeps its contents' size up to scale
  1. Hide contents (arcs stop at the closed box). Comments, shades, enum types
  and Time step index (`step` <= 1 too) now survive import and export; they
  were dropped before, so nkometou now shows Simile's own shades. White means
  the standard pastel. LEFT OUT, nothing could act on them: background image,
  external code, threads, data-records and grid kinds (no catalogue model
  uses the last two). Same tabs could serve the node dialog (notes on nodes
  are still dropped on import).
- **The build** (dc691fb): see `NOTE-nkometou.md`. Generator 76 s -> 32 s
  natively, whole build ~240 s in the page, all checked byte-identical.
  Further gains mean rewriting Simile's dependency-list logic.
- `nkometou.json` regenerated again (notes and shades).
- **Double-click on a submodel failed on nkometou** (Robert; found after the
  dialog was built; a new small model was fine). Three causes: a click redrew
  everything, so the second press came outside the window (now
  `_showSelection`, and press time from `e.timeStamp`); arrows' invisible
  strips covered nearly half of submodels' insides (a double-click on a strip
  now opens what is under it, `_throughStrip`); and with no redraw the native
  `dblclick` began firing, wired to the label editor (now the dialog, with a
  guard in `_openDialog` as both routes can fire). 20 of 20 real double-clicks
  on nkometou open, from 0 of 12.

## Done: large diagrams — nkometou workable (Robert, 2026-11-02; released 2026-11-02)

Robert: nkometou's submodels overlapped even zoomed in, and the page went
"Unresponsive" on load and on any drag. Measured: a full redraw took 33 s
(completeness checks 17.5 s, arcs 15 s), redone on every pointer move.
Agreed order (Robert): ghosting, then speed, then scaled submodels.

- **Ghosting** (9f85009, 525bf80; Robert's design: the moving set found
  ONCE at the drag's start from reverse lookups built with the graph;
  several nodes and whole submodels; arcs at a moving flow's valve too —
  "no third-order arcs": influences have no midpoint attachments).
  `_ghostBegin` sorts rigid (one transform per layer) / cut arcs (redrawn
  alone) / sliding valves; `_ghostResize`, `_ghostStill` (port, bend);
  label drag moves only the label; `_render` is put off while a ghost
  lives; the drop redraws once. Editor tests: each ghost == what its drop
  draws (`t.ghostDrag`, `t.shown`, `t.sameAs`).
- **The hang was not the drag**: every userData WRITE notified the diagram,
  which redrew in full — a dropped submodel writes one position per element
  (1091 for nkometou's largest), and undo replays them all. Now
  `_renderSoon` (one redraw per change, a microtask later; an explicit
  `_render` cancels it). `descendantsOf` was O(n²) (3.3 s → 29 ms).
- **Speed** (4db8194): `Diagram.memo(fn)` — inside, whole-model facts
  (arcs at an element, roles of an association, conditions, a valve's
  flow, scales) are found by ONE scan; outside, as before. ONLY for passes
  that do not write. The drawing and `equationCheck.audit` use it. The
  widget keeps red/black per element until a NON-layout change
  (`_modelChanged`). Identical answers: all 4549 nkometou elements, all
  4812 in the catalogue. nkometou now: open 2.1 s (longest freeze 0.68 s),
  redraw 0.4–0.5 s, drag 1–4 ms a frame, drop/undo ~0.4 s.
- **Scaled submodels** (20aa18a): `layout/<sub>.scale`;
  `Diagram.scaleIn/scaleOf/contentScale`; `Diagram.box` scales node
  glyphs; styles.css multiplies widths and names by `--k` (`_scaled`);
  arc segments at the scale of the submodel they run through
  (`_segmentScales`), arrowheads per scale (`_markerFor`); clamp margins
  scale; zoom 0.05–60×. Import: frame = origin + scale (box / internal
  extent; x and y agree within 2.3% on nkometou, so one number), composed
  down the nesting. Export: the inverse (`frame`, `local`).
- **Found: the exporter wrote world coordinates** for submodel contents
  (Simile wants them relative to the submodel): every exported model with
  submodels was displaced in Simile. Fixed; `test/roundtrip.html` now
  compares positions, sizes and scales (`layoutDiff`): 41 of 72 fail it
  with the old exporter, none now.
- `~/Projects/reference_models/nkometou/nkometou.json` REGENERATED from the
  `.pl` (only `layout` differs; nodes, arcs, submodels identical). A copy
  imported before 2026-11-02 has no scales: re-open or re-import.
- **Open**: no control to change a scale (resizing changes the box, not the
  scale — a modifier-resize could scale contents with it); a submodel drawn
  by hand starts at 1.

## Done: widgets the user adds (Robert, 2026-10-22; released 2026-10-25)

A generic SIENNA feature, built in sienna (559756d, 85e3b3a, 3435cb7 —
pushed; simile's submodule follows, last d8d4a01). Design, trust reasoning
and Robert's answers: `NOTE-external-widgets.md`; API: `sienna/CLAUDE.md`
("Widgets the user adds"); examples: `sienna/examples/added/` (dice,
stopwatch, toolkit).

- A widget file is ONE call, `Sienna.widget({ name, label, …, notes,
  author, version, contract, widget: {…} })` (Robert chose a call over an
  assignment); a toolkit is `Sienna.toolkit({ …, widgets: [urls] })`,
  relative URLs against the toolkit's own file.
- Widgets ▸ Add a widget… / Add a toolkit… (URL, or select files) /
  Manage added widgets…, each warning before anything runs; a toolkit's list
  is shown before it loads. Remembered per app (own localStorage slot; a
  selected file's text is kept), registered at startup, loaded only on use.
  A name already taken is refused. A widget that cannot load leaves a
  placeholder panel (`workspace.addPanel`).
- **Robert's test found:** a toolkit SELECTED AS A FILE cannot find its
  widgets — a browser never says which folder a selected file came from. He
  expected full URLs, not realising file:// paths only work for the app run
  from disk. Fixed: the toolkit dialog names the missing files ("not
  selected yet") with a "Select the files you want…" button. **His wording
  rule:** "select" (each one), not "choose" (implies all at once).
- Not done: `integrity` pins untested (need a CORS server); a session from
  another machine shows the placeholder rather than offering to add the
  widget (would need the URL saved with the panel).
- Checked headless in the sienna demo and simile; simile's editor tests,
  grammar/fixture pages and both sample pages unchanged.

**Then: helping a user CREATE a widget (2026-10-24/25, released 2026-10-25).**
Robert: "I was thinking in terms of just 6. However, we might as well work on
supporting coders who are happy to build one themselves." He dropped
templates, no-code widgets and an in-app editor; his order was 6, then 4 and
3, then 5 and 1 (numbers from `NOTE-external-widgets.md`, which records it
all). Sienna eaf44e0 … 5ead855; simile fecc412 … b79c727.

- **6, instructions for an AI assistant:** Widgets ▸ Instructions for an AI
  assistant… (Copy / Save as file; linked from Add a widget…). Generic text
  `sienna/src/core/widget-brief.js` (`Sienna.widgetBrief`, `addSection`) +
  simile's `src/widget-brief-simile.js`. `examples/widgets/big-number.js`
  was written from it ALONE and works — keep them in step.
- **4, errors on the panel:** red bar (file, line, ×n, Reload) while running;
  placeholder with line and Reload if it fails at start. **Found:** Chrome
  hides details of errors from file:// or cross-site scripts ("Script
  error."), so they are caught in sienna's own code (wrapped widget methods,
  `$.event.dispatch`, userData listeners, and simile's simulation listeners
  via `addedWidgets.reportError`). A syntax error in a file added by PATH
  still has no line — said plainly; selecting the file gives it.
- **3, Reload:** Manage…, the bar, the placeholder; re-runs the file and
  re-makes open panels with their `state()` (`workspace.rebuildWidget`). A
  selected file must be selected again. Same URL added again = reload.
- **5, data interface:** `Simulation.forWidget(ref)`, `WIDGET_API` 1 — read
  the run, never drive it. Change only together with the brief, the guide and
  the example.
- **1, the guide:** `help/widgets.html` (Help ▸ Writing a widget), for coders.
- **After the release (released 2026-10-31):** Robert's Claude-written widget kept as
  `examples/widgets/submodel-contents.js` (reads the model spec, not the
  run; unchanged but for a header quoting his request: "I would like a
  widget that displays, for each submodel, the stocks, flows and variables
  in the submodel, grouped, listing their name and equation."). The guide
  quotes it under "What to ask for" and links both examples. The
  instructions ask the assistant for a downloadable file named after the
  widget, a code block only if it cannot make files.
- **Checks:** `tools/headless/scripts/added-widget.py` (6 PASS);
  `help-pages.py` now includes the guide. Editor 14/14, grammar, fixtures,
  sample pages unchanged.

## Now: association submodels and role arrows (Robert, 2026-10-20)

**Latest (2026-10-21, end of day): DONE.** His local rebuild
(`~/Projects/simile_models/farmers_and_fields_rm2.json`) compiled once its
rate summed the list, and now plots everything; see "Done" below for what it
took (a list where one number is needed; plotting fixed instances and
association pairings, with the run-time library rebuilt twice). Released
as 2026-10-21.

**Earlier (2026-10-21): Robert REPEATED the farmers & fields build in his
local copy** (not the release site), to try items 33–37 end to end before a
release. His first
attempt is `~/Projects/simile_models/farmers_and_fields_rm1.json` (roles
unnamed, `flow1` using a list as a value — see "Done" below). What follows
is the background as it was when he started it.

**(2026-10-20, evening) Robert is hand-building the farmers & fields
model** (`src/demo-farmers.js` is our reference copy, §9: FARMER a population,
FIELD fixed membership, OWNERSHIP an association between the two — the
two-party shape that question 0b was about). The seeded copy builds and runs
in the page as of 2026-10-20b, but it has NO influence across its association,
so it never exercised the role index; his, with values passing between farmer
and field through the association, will be the first real test of the 0b fix
in a model built in the editor. Expect `in_assoc` indices taken from each
base's own `references` list (each base lists one role, so 0 for both). If it
fails to build, trace the generator (scratch copy of
`tools/engine/generator/headless.pl` with `hl_setting(trace, true)` forced —
its `Query {…}` line names the fault, as it did for lamos1a).

Before that, he was building two minimal
demo models **himself** (deliberately, so as not to get lazy), in the release
app: one association joining two separate submodels, one with a single
submodel in both roles. The first is the `feeding1` case, which exports and
runs since the developer answered question 0b (2026-10-20, below); both
should run.

**When he hands them over** (File ▸ Export model as script → a `.js` with the
model spec and run settings): make each a `src/demo-<name>.js` like
`src/demo-pangolin.js` (header saying what it shows, the model spec, its run
settings via `Simulation.presetSettings`), add its `<script>` to `index.html`
and a seed line to `src/main.js` (~line 681). A seed runs only when no model
of that id exists, so existing users get it and an edited copy is never
overwritten — the id must not clash. The release site and a local copy keep
separate model stores.

**Term (Robert, 2026-10-20): the model JSON is the MODEL SPEC**, never "model
data" — "data" is kept for numeric data (parameter values, data files such as
soil parameters over a grid), which the app will handle one day.

## Done: Robert's farmers & fields, items 33–37 (2026-10-21, released 2026-10-21)

His hand-built model (`~/Projects/simile_models/farmers_and_fields_rm1.json`)
built but would not compile: `bad_parameter flow1 variable1_`. Fixed:

- **33** a flow drawn from a submodel's empty interior started at the
  submodel and failed: now a press or release there (any arrow but a role)
  is blank space INSIDE the submodel, and a flow grows a cloud there.
- **34** a role arrow's rubber band started at the submodel's centre: now at
  the press.
- **35** a name coming OUT of an association into a base is a LIST (one value
  per pairing) unless its role is EXCLUSIVE — Simile's `exclusive=1` on the
  relation arc (an ant is `at` one location; oom2's `lower`). Found because
  the first, stricter rule refused AntsWorld and oom2. `Diagram.roleNameIsList`
  / `roleAsWritten`: the dialog inserts `{name}`, the completeness check
  reports a bare use (red, kind `form`), the exporter refuses it with the fix
  in the message, and `assocRole` writes `list(…)` or not per role.
  `exclusive` and `can_lookup` are read and written (role `props`), and roles
  are imported in the association's `references` order — oom2 needs it
  (question 9 in the questions note). **No UI sets `exclusive` yet**: there is
  still no arc dialog (job 2). A new role is non-exclusive, so a list.
- **36** role arrows: 2.2 thick, own larger arrowhead (`slx-arrow-role`),
  curved by default (so bendable: only a curved arrow's strip takes the
  drag), a fanned pair bent evenly either way, label just outside the curve.
- **37** names ending in `_`: his role arrows had no names. A new role arrow
  is now named after its base (`farmer`; `farmer2` for a second role from the
  same base), and an unnamed one is drawn red and reported.

**His second build** (`farmers_and_fields_rm2.json`, a remake of a model he
made in the old Simile) was right except that `flow1`'s rate was the list
alone, `{variable1_submodel1}`: Simile's generator does not refuse a list
where one number is needed — it writes C++ that fails (`use of undeclared
identifier 'variable1'`). Now a field marked `scalar: true` in the schema
(stock initial, flow rate, condition, the population symbols — NOT a
variable, which may hold an array) refuses a whole-list value, red and at
export, suggesting `sum(…)`. With `sum({variable1_submodel1})` it runs.
Full type checking (a list used inside arithmetic, say) is not attempted.

**Then: nothing to plot.** Every variable in rm2 is in a fixed membership
(10 farmers, 30 fields) or the association, and the plotter offered only
single values and population members; `submodel3/variable1` was listed
"(from the next run)" because `variablesOf` took the association (kind
stored as `single`) for one instance. Now a fixed membership of ONE
dimension (`dims [n,0]`, `Simulation.isPerInstance`) is plotted as a line per
instance, like a population; association variables are left out. That needed
`sx_value` in `tools/engine/bridge.cpp` to send a 1-D array (it sent null),
so `vendor/simile-runtime/simile-runtime.js` was REBUILT (2026-10-21; the
sample pages' compiled models still run). Then (same day) an ASSOCIATION's
variables too: `sx_value` reads a sparse block with any number of indices
(a population has one, an association one per role) and keys it "i,j" —
farmer i with field j — so the plot draws a line per pairing for as long as
it exists, as for a tree; library rebuilt again. Not yet: 2-D grids on a
plot.

His model, with roles named and `sum({variable1_farmer})`, passes every check,
gets C++ from Simile's generator and runs. Generator on our exports: AntsWorld
now builds (it did not before); feeding1, lamos1a, life_input build.

**Still failing, both ALREADY before 2026-10-21, to chase:** `landuse1b` (the
landuse demo's source; Simile's own file builds, ours fails converting the
association condition `! (column==column_0 and row==row_0) and …`:
`no_such_function !`), and `oom2` (now past the lookup error, at
`circular_evaluation [my_level,hi_level]`). Also: an ARRAY-valued name out of
an association (AntsWorld's `[neighbours_at]`, `array(int,6)`) is written
bare, `1`. Trace with a scratch copy of `tools/engine/generator/headless.pl`,
`hl_setting(trace, true)` forced; the `Query {…}` line names the fault.

## Done: two-party associations and time bases (2026-10-20, released 2026-10-20b)

- **Question 0b answered** ("Waiting on the developer", below): an
  association role's index counts in the list of the submodel holding the
  link's destination. Exporter `refsOf` / `assocRole`, importer
  `resolvedRefs` / `roleAliasesFor`; `ancestor(k)` lists for submodels nested
  in a base. `feeding1` exports, round-trips and runs.
- **Time bases.** Simile's `step=N` on a submodel (it runs on time base N,
  `dt(N)`) was dropped on import, so `lamos1a` would not build. Now the
  submodel's "Time base" field (`timeBase`), read and written. The run's time
  step is padded to one value per base by repeating the last ("0.1 0.1") —
  `padSteps` in `src/simulation.js` — because nothing says what a further
  base's step should be. If Simile has a default for it, match it.
- **`lamos1b`'s GCC warning is the model's own error** (see the traps).

## Done: resizing a submodel (2026-10-20, released)

Robert found he could not resize a submodel: it had never been built (the
schema's `resizable` was read by nothing). Now `_resizeZones` /
`_beginResize` in `src/widgets/diagram.js`: invisible bands ~6 screen px wide
just inside every submodel's edges and corners, present without selecting
(dragging an edge is what people try first), resize cursors in
`src/styles.css`. One drag is one undo step (`commitDrag`), layout only. It
stops at the contents (+4), at 40×30, and — Robert's choices — **10 units**
(`_MARGIN`) inside the outer submodel and short of anything outside it; a
MOVE keeps the same margin (`_clampDrag`). A margin is never forced where the
gap is already smaller. Ports on the boundary stay on their side. Also: a
submodel's name sits just ABOVE its top-left corner; corner radius 8.

**Only submodels are resizable** (Robert): stocks are `resizable: false` like
every node. Node size belongs with node STYLING, to come — as model-level
settings and/or a styling tab in the node dialog. A stock size already stored
is still drawn.

Known: a corner drag meeting something diagonally stops both sides; two
presses on one submodel within 450 ms are a double-click (opens its dialog),
as for a move.

## Done: the Simile engine in the browser (Robert, 2026-10-15; released 2026-10-16)

Priorities changed then: job 7 below became THE job. Its purpose: responsiveness
first (sliders re-plotting at once, multi-run experiments); everything local
second. Stages of a run as Robert names them: A to Prolog (ours), B send,
C Prolog → C++ → binary, D execute, E results to client (the bottleneck),
F display. Choices: #1 wasm for the binary only, C++ still generated on a
server; #2 everything in wasm, no server (preferred). The source is on
GitHub, GPL v3: https://github.com/jal-frezie/simile (see
simulistics.com/source-code-on-github).

**Terms (Robert, 2026-10-16):** the ENGINE is what makes a runnable model;
one model's WebAssembly is the COMPILED MODEL, never "the engine"; `shank.cpp`
compiled is Simile's RUN-TIME LIBRARY (`vendor/simile-runtime/`). Older text
below keeps some old wording; file names are the new ones.

Plan (2026-10-15), each step a spike first: 1 build Simile from source with
SWI-Prolog and get a real `model.cpp` (**DONE**); 2 compile it with the fixed
engine (`shank.cpp`) by Emscripten and time it (**DONE**: unchanged source,
~1000x faster than SimiLive); **then, ahead of 3, the engine in the app and
the pages (DONE 2026-10-15)**: `src/engine-local.js` answers SimiLive's
requests from a model running in the page, for a model with a
`<name>.compiled.js` (both sample pages have one) and only while it is exactly
that model. Sliders run as they are dragged (37–140 ms a run, drawn), and a
starting value needs no rebuild. 3 run the generator in SWI-Prolog
WebAssembly, with the Tcl calls stubbed (**DONE 2026-10-15**: Simile's own
Prolog, unchanged, writes C++ with no Tcl, natively and in WebAssembly — in
Chrome over file:// in 1.3 s for predator-prey; the model database ported to
Prolog; identical C++ on the catalogue, README step 3); 4 compile the C++ in
the page — **clang spike DONE 2026-10-15** (`tools/engine/clang/`): npm
`@yowasp/clang` (LLVM 22 in WebAssembly) makes the side module, byte-identical
results to emcc's for predator-prey and Trees; ~1 s a compile once clang is
up, also from file:// (repacked as a 100 MB classic script, ~4 s to load);
download 22.6 MB gzipped. **Steps 3 + 4 in the app and the pages DONE
2026-10-15**: a model with no compiled file (edited, or any of the app's) is
generated and compiled in the page (`src/model-compiler.js`, tools in
`vendor/` from `tools/engine/build-browser-tools.sh`) and runs there; SimiLive
only if that fails. First build ~9 s, later ~3 s, undo at once; checked
identical to a slider run (README, "Steps 3 and 4 in the app"). Found and
patched a second run-time library bug on the way ("model values" crashed it: a
non-virtual destructor, `patches/fileparam-virtual-destructor.patch`).
The vendor/ tools are committed (Robert, 2026-10-16, option 1);
clang-data.js ships gzipped, 30 MB. **2026-10-16 (Robert):** embedded-widget
pages keep shipping their compiled model (`<name>.compiled.js`); the app
ships none and keeps what it compiles in IndexedDB between visits (first
visit ~7 s, then instant); names changed to the terms above (README, top).
Compiling now runs in a Web Worker, so the page stays live (README,
"Compiling in a worker"). Not yet: a smaller clang (prospects in README,
"Compiled models kept between visits").

Recipe, measurements and findings: **`tools/engine/README.md`**. Emscripten is
in `~/emsdk` (`source ~/emsdk/emsdk_env.sh`); Simile's source, built with
SWI-Prolog, is in `~/Projects/simile-src` (a separate clone; both build
scripts take it as their first argument; README step 1 rebuilds it). GPL v3 is acceptable for simile (Robert, 2026-10-15); no
LICENSE file added yet. The two run-time library bugs (README, "Slider values
lost at a reset" and "Model values crashed the run", each a one-line patch in
`tools/engine/patches/`) were reported 2026-10-19; the developer is taking
both patches.

**After an edit to a sample model, rebuild its compiled file**
(`tools/engine/build-model.sh`), or every reader's page compiles it (~10 s,
38 MB of tools) instead of running it at once.

**Parked, to come back to** (the queue on 2026-10-15, in no settled order;
Pangolin went out in release 2026-10-16): infer `units=boolean`; warn when a value is outside
min/max; a submodel's OWN background colour (Simile's `fill_colour`, still
dropped by the importer; the pastel nesting shade, done 2026-10-21b, is only
the default); the model file reference (job 6); MORE tests for the editor
regression net (job 1, started 2026-10-21); the arc dialog (a role's
"exclusive" needs it); automatic layout (below);
node sizing and styling (2026-10-20, with model-level settings).

## Parked: what the Simulation window is FOR (Robert's item 38, 2026-10-21) — think first, then build once

Robert: decide this definitively rather than rush in and change it again.
The discussion itself, near verbatim: `NOTE-run-control-loading-model.md`.
What is settled and what is open:

- **Settled (his view):** anyone who opens or starts a model expects its
  Simulation window to apply to it, with no explicit "load". Inside a model's
  Simulation collection the run control already belongs to that model
  (`_ref()`, `Simulation.viewFor`); its model menu, path box and load/unload
  are left over from when it was a general SimiLive client. Proposed then:
  ▶ loads (or reloads) and runs; reset loads and goes to the start.
- **Where SimiLive's own demos go** (fire spread, Game of Life, diffusion,
  three-body, branching plant — reachable today only through that menu): NOT a
  specific top-level menu (he dislikes it). Under File ▸ Models instead — but
  File ▸ Models should first become a rich, grouped collection (sub-menus),
  which we are not ready for.
- **Open: more than one model at once.** Today there is ONE session: ▶ on B
  ends A's run. Robert can see a user wanting several models loaded together
  and SHARING ONE Simulation window — the same variable in two
  similar-but-different models, plotted together. That changes the model:
  sessions per model (the in-page engine makes several cheap), and displays
  whose series name a model as well as a variable. Settle this before
  touching the run control, since it decides what the window is.

## Parked: automatic layout (Robert, 2026-10-19) — discussed, not started

Parked by Robert 2026-10-20 in favour of association submodels and role
arrows (he is building two demo models himself). Pangolin was laid out by hand (by Claude, on a grid of round
numbers); nothing in the repo computes a layout. Robert wants a layout tool
users can run, for: tidying a messy model; re-laying out after a big
deletion; laying out a model written as text (job 6: no coordinates to
write); and shrinking submodels whose contents are hidden, closing up the
diagram.

Proposed: **ELK** (`elkjs`, ~1.5 MB, EPL-2.0), loaded on first use like the
model compiler — the one library that does nested graphs (submodels, arcs
crossing their boundary). Its layered layout gives the same result for the
same model (no random repositioning), and can start from the current order.
Robert's question was **pinning**: per submodel, yes (ELK's `fixed`
setting leaves its contents alone); per element, only relative (layer /
position-in-layer constraints) in the layered layout, exact only in the
"stress" layout; and a cheap stand-in: shift the result so one chosen key
stock lands where it was. All from memory of ELK, NOT yet tried.

Constraints: a stock's flow chain (clouds, valves) stays straight and moves
as one; influences left to our own curve drawing; a layout changes `layout`
only, one undoable step. **Hiding a submodel's contents does not exist yet**
(only planned: `collapsed` in `DESIGN-diagram.md`) — it comes before the
layout can shrink one.

Suggested order: 1 a spike of ELK on Pangolin, the three reference models and
one with submodels, trying relative pinning and fixed submodels; 2 hiding a
submodel's contents; 3 a "Tidy layout" command combining them.

## Done: embedded-widget pages (Robert, 2026-10-13)

Finished 2026-10-14; kept for its findings. Robert's idea: the
widgets are self-contained, so they can sit in an **ordinary web page** — an
editable diagram, a graph of chosen variables further down, and a
**multiple-slider widget** (not yet built) so readers vary parameters and see
results live. "Not YAME (yet another modelling environment), but a simple way
of making dynamic web pages" — and "a way that anyone can document some, any,
dynamic system, not just for us to present some models." The whole model
catalogue could be built this way.

**Decided** (narrowed by Robert, 2026-10-14):

1. reader edits are **not kept** — fresh each visit, with a **reset** button;
2. the model **runs as soon as the page opens**, graphs already drawn;
3. the point is **independence**: documentation on how ANYONE can do it, kept
   in the simile repo. The guide is the product; the samples are its worked
   examples.
4. **One new command for now: File ▸ Export model as script** — a `.js` file
   loaded by `<script>` (which DOES work over `file://`; a page opened from disk
   cannot fetch a file beside it). Proposed form, a call rather than a bare
   assignment so two models on a page cannot collide:
   `Simile.model('predator-prey', {…})`. Export as a self-contained web page is
   **not** in the goal now.
5. the **multiple-slider widget is needed by the app itself**, not only by the
   pages — it is an ordinary widget first. It offers every variable that has a
   **value specified and a min/max**.

**Plan:**

1. **Predator-prey page**, using the **re-cast model of Stage 3, Step 3** of the
   tutorial (`help/tutorials/predator-prey.html#stage3`, picture
   `img/predator-prey/s3-diagram.png`: `eaten_per_fox` and `rfox` between the
   two populations). Mathematically the same as Stage 2's Lotka-Volterra form,
   but it does not hide important design aspects in an equation (Robert).
   Diagram, rabbit and fox plots, runs on open.
   **DONE 2026-10-14**: `pages/predator-prey/` (model in `predator-prey.js`,
   made by running the tutorial scripts P1–P3 headless; `src/page.js` is the
   runtime; `pages/pages.css` shared). Runs on open (final values 469.50 /
   79.75, as the tutorial's), an edit re-runs it after 1.2 s of quiet, **Run
   again** and **Reset model** work, nothing is kept. sienna gained
   `SIENNA_EPHEMERAL`, a widget `ref` option, `widgetRegistry.embed`/`setBase`
   (its demo: `examples/demo/embedded/`). On a page the diagram shows only
   the view commands (Robert chose this over hiding the palette entirely);
   elements still open by double-click.
   **Parameters (2026-10-14, Robert):** on the page, every constant in the
   rate equations is a parameter variable (nothing influences it) with a range
   of 0.5–2× its value: `rabbit_birth_rate` 0.5, `attack_rate` 0.01,
   `conversion_rate` 0.01, `fox_death_rate` 0.2. Results unchanged. The range
   is `props.min` / `props.max` on a variable (schema fields Minimum/Maximum,
   strings as the dialog writes them). The starting populations are
   parameters too, `initial_rabbits` 5000 and `initial_foxes` 45, each
   influencing its stock, whose initial value is the parameter's name.
2. **The multi-slider widget** — **DONE 2026-10-14**: `src/widgets/sliders.js`
   (Widgets ▸ Sliders in the app; `data-simile="sliders"` on a page, which the
   predator-prey page now has). Measured on the page: a rate slider re-runs in
   ~1.5 s, a starting population in ~3 s (the model is rebuilt), "model values"
   puts them back. Slider values never touch the stored model. How it works,
   and what was found getting there, is under "Sliders" below.
3. **File ▸ Export model as script** — **DONE 2026-10-14** (`exportScriptFile`
   in `src/main.js`): `<name>.js` holding `Simile.model(name, model, run)`,
   the name made from the model's (`Predator-prey` → `predator-prey`), the run
   settings those chosen for it. The sample page's `predator-prey.js` IS such
   an export, checked identical to the hand-made one.
   **The guide — DONE 2026-10-14**: `help/pages.html` (Help ▸ Live models in
   your own web pages). It rests on **`embed.js`** at the top of the repo: the
   ONE script tag a page needs, which loads the rest from wherever it came
   from, sets SIENNA_EPHEMERAL, and queues `Simile.model`/`Simile.page` calls
   until loaded. The guide's example page uses the PUBLIC address,
   `https://robert-mue.github.io/simile/embed.js`, which exists only from the
   next release. Checked: the example exactly as printed (pointed at the local
   copy), and an author's page in an unrelated folder. sienna's `styles.css`
   now keeps its whole-window rules off a page that is not the app's
   (`slx-embedding` on `<html>`). The lollipop's names (`tree/x` …) were
   checked with Trees: they are right, and the lollipop picks variables
   called x, y and size by itself, which the guide now says.
4. **One more sample only: Trees** — **DONE 2026-10-14**: `pages/trees/`
   ("A stand of trees"), the tutorial's Stage 4 model, built by
   `tools/headless/scripts/trees.py`, re-cast as for predator-prey: four
   top-level parameters with influences INTO the population — initial_trees
   (2.5–10), recruitment_rate (1–4), max_size (12.5–50), death_size
   (3.5–14, value 7, see below) — and `trees.js` is an actual export. Diagram, multi-line plot
   of tree/size, total, lollipop, sliders. Found on the way:
   - A parameter feeding a CREATION (`initialiser`) is a starting value too:
     `reachesStock` now counts it, so initial_trees rebuilds the model.
     Simile truncates a fractional count (7.5 → 7 trees).
   - The run was fetched in 60 chunks, not 20: `updateEach` was worked out
     from the model's default run length (100), and the page's 300 applied
     after. Now it follows the run length in force, on load and when
     runLength/logEach change (unless set by hand in Update each). Run again
     8 s → 4.3 s. The app had the same fault when a run was lengthened.
   - With death_size 17 and 300 years (the tutorial's), ~280 trees and ≈5 MB
     per run: a slider took 8–11 s. Robert: fewer trees tell the story as
     well, so death_size is now 7 (3.5–14) and the run 60 years — the stand
     settles by ~35 years at ~50–60 trees. Run again 1.2 s, a rate slider
     1.5 s, initial_trees (rebuild) 5–11 s.

**What is known already:**

- A widget finds its model through its host PANEL's `ref`
  (`widgetBase._ref`). Outside a workspace there is no panel, so the shell
  needs a way to give a widget its `ref` directly — a small sienna change.
  Everything else a widget needs is the shell scripts and a model in
  `userData`; one `Sienna.Simulation` session serves the page.
- **Sliders — what SimiLive does (measured 2026-10-14):**
  - Only a variable written in Simile's SINGLE-NODE form — value, `spec`,
    `min_val`, `max_val` on the `variable` node, no function node — is described
    as `eval: "INPUT"`. The same on a function node is just a `DERIVED` value's
    range, and `Parameterize` silently does nothing to it. Adding
    `param_type=variable` or `fixed` to either form stops the build
    ("Failed to build executable", or a Prolog stack overflow).
  - `Parameterize {captpath: "NOW v"}` sets a variable parameter at once; every
    Reset (any depth) puts it back to the model's value. So values are sent
    again after each reset (`Simulation.reset`).
  - A stock's starting value is fixed at reset from the parameter's DEFAULT,
    so `Parameterize` cannot move it (Simile's own equation dialog refuses
    variable parameters for initial values). `param_type=file` ("fixed
    parameter", `eval: "TABLE"`) does take a plain value at the next reset —
    but then the equation's value is ignored (an unset one started rabbits at
    6.9e-310), which would change the model's meaning in desktop Simile. So
    instead a parameter leading to a stock reloads the model with the value
    written in.
  - Simile 7.5's help and Tcl are installed locally:
    `/usr/share/doc/simile-7.5/run/sliders.htm`, `…/equations/dialogue.htm`,
    `/usr/share/simile-7.5/Run/equation.tcl`.
- The importer now keeps a variable's `min_val`/`max_val` (as `props.min`/
  `max`, from either form) and the exporter writes them back, so the catalogue
  round trip is unchanged: 60 of 72 identical, 0 differ, 12 refused.
- Ask the Simile developer whether SimiLive can bear public pages' load.

**After that:** a submodel's own background colour (`fill_colour`, still
dropped by the importer; the default nesting shade is done, 2026-10-21b), and the model's own **time units** (displays say
"unit") — **PARKED 2026-10-14 (Robert):** more than naming the unit; e.g.
different submodels can have different time units. Found trying "year" on
Trees (reverted, nothing committed):
  - In Simile the unit is a RUN setting (run control "Time unit", saved in
    the `.sts`), not in the `.pl`: no catalogue `properties(...)` has one.
  - SimiLive takes `timeUnit year` in the `.sts`, and we already scale
    times to days (`TIME_LIB`, step/runlength/log × 365) as desktop Simile
    does (`runmodel.tcl` unitLength, `exec.tcl`). But the compiled model's
    rates stay per DAY: predator-prey in years blew up to Inf/NaN in its
    first step (step 36.5), and Trees made ~155 trees/yr, not 2. So a
    unit is only meaningful with rates given time dimensions (`units=…`,
    e.g. `units=day` appears in indivpop1.pl) — the units system proper.
  - A display-only label (say "year" while the engine runs plain units)
    would be the cheap option if wanted before then. Two small TODOs from the tutorials: caret insertion in the equation
dialog tracks `keyup` only (on-screen keyboards).

## Pangolin harvest, converted from R (2026-10-14)

Robert brought an R model (Almeida et al. 2023, `AAE_OE`: pangolins, a
common species, harvest effort — three ODEs). Built as data, not step by
step: `src/demo-pangolin.js`, seeded as File ▸ Models ▸ Pangolin harvest
(1000 years preset). How it was converted and checked is in its header —
identical to the R Euler loop to ~1e-15 in three scenarios. Found:

- **The exporter wrote 1.0e12 as thirteen digits** (`String()`), and
  SimiLive's C++ then failed: "call of overloaded min(long int, …) is
  ambiguous" — a parameter's range is applied as
  `min(max_val, max(min_val, value))`. `prologNumber` now keeps an exponent
  (with a fraction) and makes a whole number past an int's range real.
  Round trip unchanged (60/72 identical, 12 refused).
- **A condition variable needs `units=boolean`**, or the model does not
  build (`mismatched_units`). Desktop Simile infers it; we do not — set by
  hand on `feasible`. TODO: infer `boolean` from an equation whose top is a
  comparison / and / or / not.
- **`if c then x else 0` does not build** when x is real: write `0.0`.
- **SimiLive clamps a parameter to its min/max**, silently. A value typed
  outside the range runs as the nearer limit — the dialog should say so.
- Not converted: the script's state noise `g` (0 in the paper's main runs)
  and its experiments (sweeps, 1000-run Monte Carlo) — no batch runs yet.

## Layouts (2026-10-09, merged)

The workspace is no longer one floating pile. sienna gained containers,
tiled/tabbed modes, placement by role, per-document collections and layouts
(sienna `DESIGN.md` Part III), and simile now uses them — `src/layouts.js`:

- **Model and simulation panels** (the default since 2026-10-12, Robert's
  choice for the novice): Simile's own arrangement — a model window and a
  simulation window, floating, each 56% of the workspace wide, both opened
  when a model is. A second model's pair arrives offset from the first.
  Closing the model window (or its diagram) closes its simulation window too.
  View ▸ **Windows** lists every window to bring one forward; View ▸ **Arrange
  windows** puts this model beside its simulation, two models side by side,
  or two simulations side by side. "Window" means a top-level collection,
  "panel" what holds one widget (sienna DESIGN.md §19.2).
- **Model and simulation areas**: Models | Simulations side by side,
  each tabbed by model. A model's first diagram makes its **Model collection**;
  its first run control or display makes its **Simulation collection** — a run
  control above a tabbed **Displays**. Each collection carries the model's
  `ref`, so its colour, and closes when its last panel does.
- **Free (floating)**: what simile had before. View ▸ Layout switches, and
  re-opens every panel into the new arrangement.
- Roles in `src/widgets/index.js`: `diagram`, `run-control`, `display`.

**One session at a time still.** `Sienna.Simulation` is a single SimiLive
session. A run control or display in a model's Simulation collection sees it
through `Simulation.viewFor(ref)`: only while its own model's run control
loaded it (or its model is what an unbound one loaded). Loading from another
model's run control replaces it, and the first model's displays go blank. A
session per model — two runs side by side — is the obvious next step and was
deliberately deferred.

Every collection has an **Arrange contents** button (its titlebar, or its tab
in a tabbed area) to switch it between floating, tiled and tabbed. Every panel
is titled `<model>: <widget>/<n>` from the moment it appears (a template's run
control included), and keeps its number across a refresh.

## Check nothing has rotted, in three minutes

No build, no npm, no server. Open each page and read the coloured bar.

1. **`test/fixtures.html`** — needs nothing. Green means the converters and the
   completeness check still agree with all six demo fixtures.
2. **`test/index.html`** — needs nothing. The equation grammar over the corpus.
3. **`test/roundtrip.html`** — press the button and select all 72 `.pl` files in
   **`reference/catalogue/`**. The slow one, and the one that matters most.

Then open `index.html` itself and check the devtools console is clean.

All three can be run without a hand: `tools/headless/scripts/test-pages.py`
and `roundtrip.py` (see `tools/headless/README.md`).

**Touched the engine** (Simile's code, the generator, the run-time library,
clang, the exporter's output)? Those pages do not cover it: follow
`tools/engine/MAINTAINING.md`, "The checks" — `generate-all.sh` and
`run-values.py` before and after, and `check/pages-current.sh` (the sample
pages' compiled models went stale unseen for two weeks).

**None of that exercises the editor.** Add a stock, drag it, name it, undo it.
Four of the day's five bugs lived in the half-second between a click and the
picture, and all four pages above were green throughout.

## What hand-use found (2026-08-29)

Recorded because the pattern matters more than the bugs, and because the same
blind spot will produce the next four.

- **A node placed by hand vanished.** `_put` wrote an element and its layout as
  two `userData.set` calls, and `set` notifies subscribers synchronously — so
  there was a render BETWEEN them in which the node existed with no position.
  An element with no layout draws at the origin, `_fit` framed the view on that
  phantom, and the real position then put the node off-screen. Layout is now
  written first, so the intermediate state renders as nothing at all.
- **The initial fit fired on content the user placed.** Fit is for content that
  ARRIVES — opened, imported, restored. `_placedByHand` rules it out ahead of
  the write.
- **Symbols drew at half size.** The view started at k=1, which is not what this
  app calls 100%: the view bar's "100%" restores `defaultScale` (1.8). It starts
  there now — and that exposed a third fault, that nothing applied the initial
  view to the root transform, so `_view` was believed by `_toWorld` and not by
  the picture.
- **Undo appeared dead**, from two unrelated causes at once. In the shell,
  `menu.select` wraps a menu item's effect in a transaction, so Edit ▸ Undo was
  captured into it and pushed back onto the undo stack — the menu alternated
  undo and redo forever while Ctrl-Z worked perfectly (`actions.detached`). In
  the app, committing an unchanged rename recorded a no-op transaction, so every
  element left with its default name laid a dead step on the stack.

The common thread: **the tests own the model layer, and every one of these lived
above it.** A regression net for the editor itself does not exist. That is the
most valuable thing this note can tell you.

## Naming, as of 2026-08-29

- A **`compartment` is a `stock`** throughout the code — schema, rules, messages,
  style, CSS, demos. `.pl` and `.sml` still say `compartment`, because that word
  belongs to Simile's format; both converters map through an explicit table.
- **Stored models are migrated, not aliased.** `Diagram.migrate` rewrites the old
  spelling, and it runs over the store at startup and over anything File ▸ Open
  reads. A file saved now is refused by an older build. `FORMAT` is now 3:
  node glyphs were shrunk to 70% (2026-10-13; text unchanged), and `migrate`
  scales a format-2 model's stored stock sizes to match.
- A new element is **named after its type** — `stock1`, `variable2`, not
  `node5`. Numbering restarts inside each parent (uniqueness is a sibling rule).
- A **valve is called `flow1`**: the node is a valve and holds the rate, but what
  a modeller names is the process. One `labelStem` in the schema. Confusing, and
  adopted knowing it — see DESIGN-diagram.md §22.

## The node properties dialog (2026-08-31 / 09-01)

Two days' work, all of it in `src/dialog.js`, the schema, and `src/styles.css`.
DESIGN-diagram.md §23 is the record; the short version:

- **It is a NODE PROPERTIES dialog that opens on its equation**, not an equation
  dialog. Tabbed, with `Equation` first; only tabs with content are built, so
  there is one today and Styling goes beside it later without rearranging.
- **OK checks before writing.** If anything is wrong it raises a modal listing
  every finding, each with the offending stretch of the equation marked, and two
  buttons: return to the equation (nothing written, dialog still open) or close
  anyway (commits verbatim, as §19.9 rules). Checking a DRAFT rather than the
  stored element is what makes "fix it now" possible and keeps Cancel honest.
- **Aids above, equation below** — Simile's own arrangement
  (`help/equations/dialogue.htm`), which was settled by looking at the
  screenshot rather than reasoning about it. Functions and Variables are in that
  row; the KEYPAD is the third panel and is not built (parked deliberately).
- **Functions** is a collapsible tree of Simile's five groups under a `Built-in`
  root, 87 entries, each inserting `name(arg1, arg2)` at the caret with the
  first placeholder selected, and each carrying a tooltip quoted from Simile's
  help.
- **Nothing in the aids may take the keyboard**: insert buttons and disclosure
  triangles both suppress `mousedown`, or the caret leaves the equation and
  typed characters vanish.

**Open, and recorded as open:**

- `Variables` vs `influence`. The panel says Variables (a "parameter" is a
  variable whose value is a number, so Simile's word was wrong); the checker
  says "influence"; one of our node types is already called `variable`. To be
  reconciled deliberately, not with a third hasty word.
- Eight functions we know — `firsttrue`, `graph`, `howmanytrue`, `pi`,
  `posgreatest`, `posleast`, `rand`, `table` — are in no group, because Simile's
  help does not group them. Legal to type, absent from the tree. A sixth group
  is Robert's call.
- `hypot` appears in two groups, as it does in the help.

## Jobs queued

The older queue, still true (embedded-widget pages and the engine, which went ahead of it, are done):

### 1. A regression net for the EDITOR — STARTED 2026-10-21

**`test/editor.html`** + `test/editor-tests.js`: 14 tests, all green, ~0.4 s.
Real diagram widget (through `embed.js`, so real store/actions/history and
nothing kept), real PointerEvents dispatched at `elementFromPoint`, positions
in diagram units at a fixed view `{0,0,1}`. Covers placing, drawing
submodels, Robert's items 33/34/37, resize + its margins and undo, move +
undo, the submodel label. Proved by breaking three fixes on purpose (item 33,
`_MARGIN`, the label's `text-anchor`): each turned exactly its test red.
**Next for it:** the property dialog (open by double-click, edit, OK — the
equation names offered, item 35's `{…}` insert), influences and their
bending, ports (drag along the boundary), delete + undo, band select,
copy/ungroup, and the panel-level things this page cannot reach (titles,
thumbnails — those need the whole app). Each gesture bug Robert finds:
add its test here first.

(The original case for it, kept:)


Everything above argues for it. What is missing is a page that drives the
*widget*: arm a tool, click, and assert where the element landed and what the
view did. Hard, because it needs a DOM and a real panel; worth it, because five
bugs in one afternoon all lived exactly there and the three existing pages
cannot see any of them.

**2026-09-09 made the case worse.** Eleven UI changes went in, and every one was
verified by probing the live DOM from the console — cursors, hit areas, menu
structure, panel titles, titlebar colours, the thumbnail threshold. All of it
correct, none of it repeatable: those probes exist nowhere but in a transcript.
Four items had to be reported twice. A page that opened a panel and asserted on
it would have caught at least the panel-title and thumbnail-toggle faults.

Note that a harness of this kind now has a hazard of its own, learned the hard
way — see the ResizeObserver trap below. Anything driven from an automated
browser may be running in a hidden tab, where `ResizeObserver` never fires and
`requestAnimationFrame` never resolves. A test that resizes a panel and waits
for a repaint will hang or silently assert on stale geometry.

### 2. Dialogs — well under way, see the section above

The node dialog is built and in use. What is left of it:

- **the numeric keypad**, the third panel in the aids row. Parked by Robert, and
  cheap when wanted: buttons carrying `data-insert`, since the caret machinery
  is already shared.
- **a second tab** — styling was the motivating example for making it tabbed.
- **the submodel dialog**, which shares the generated form but has had no
  attention of its own.

`Sienna.dialogs.register(key, renderer)` owns the presentation, so a custom
dialog is a script that registers itself; a renderer is handed the element, the
field model, the whole schema, the `Diagram`, and `ctx.field(name)` /
`ctx.fields()` / `ctx.influences()` / `ctx.functions()` — the standard blocks —
so it can replace one part without hand-writing the whole form. Item 45.

**Still untouched: there is no arc dialog at all.** An influence's alias
has never been editable, and `Diagram.setRoleAlias` (item 43) has nothing
calling it. Adding one finishes per-role aliases properly *and* fills a real gap
— `specFor` in `src/dialog.js` only looks at `schema.nodes` and the submodel, so
an arc currently falls through to an empty field list.

### 3. Event-based modelling

Deliberately set aside at the start; Robert has never used it. **Learned
2026-10-19 from the developer:** immigration, reproduction and loss can each
be a discrete EVENT instead of a rate, signified by an incoming event
influence, adding or removing members at once when the event occurs — so event
modelling needs at least an event influence besides `alarm`. `alarm` is
declared, drawn as a bell, read and written faithfully, and **disabled in the
palette** (greyed, dashed, titled "Not yet implemented", from a
`notImplemented` flag in the schema). One symbol is not enough to do event
modelling; what else it needs is unknown and unasked.

### 4. An inspector widget — noted, not started

A persistent, editable side panel following the selection. Genuinely wants to be
a widget, unlike a dialog. Robert is right that the dialog/inspector line is
blurred — an editable side panel does a dialog's job. The real difference is
**lifetime and modality**, and that is what an inspector has to answer for:
panels are persisted and restored, their `ref` is seen by
`documents.current` (and now decides a panel's title and titlebar colour, §25),
and `panel.add` goes into the replay log. Item 45 has
the detail.

### 5. Two things Robert has parked, and one he owes us

- **The numeric keypad** in the equation dialog (see job 2) — parked, cheap.
- **`Variables` vs `influence`** in the dialog's wording — deliberately left
  open, to be settled when the arc dialog exists.
- **Touchscreen (his item 24).** "Some UI operations do not work on a small
  touchscreen (my phone)." He is to send specifics; nothing has been done. The
  diagram is `pointerdown`/`pointermove` throughout, which should be
  touch-clean, but there is a double-click rule and a press-versus-drag
  distinction on labels that will not survive a finger, and the palette buttons
  are small. **Do not guess at this — wait for the details.**

His written list of UI refinements is otherwise **finished**; he ticked the last
of it off on 2026-09-09. There is no backlog of his sitting unaddressed, which
means the next session starts from the queue above rather than from his notes.

### 6. A model file reference — writing models without the app (2026-10-14)

**First draft written 2026-11-18** (Robert asked): `help/model-file-reference.md`,
its three worked examples in `examples/models/` (predator-prey, plants: fixed
membership, trees: population) copied in by `tools/reference-examples.py`
(`--check`: in step), and the checking route for developers,
`tools/headless/scripts/model-file.py` (read as File ▸ Open reads it,
completeness, grammar, export, compile, run). Found on the way: a TIME unit in
`units` (`m/year`) is converted to the engine's day and silently divides the
rate by 365 (the run's time unit is `unit` = 1 day, `TIME_LIB`); the reference
says to leave time out of units. And a hand-written file has no
`layout.ports`: now placed when a model is opened (`Diagram.portsMissing`,
main.js `opened`, page.js `fresh`). Still to do: field tables generated from
the schema; associations, enums; trying it on a real
paper with an assistant that has only the document (DONE 2026-11-18: Robert's
Claude wrote Pangolin from the paper; matches ours ~1e-15). Added 2026-11-18:
submodels described (4.2), CONDITIONAL submodels (a value out is a list,
`{x}`, empty while closed; flows stay outside: examples/models/fishery.json),
CURVES (4.3): `interpolate(x,[xs],[ys])` for a table (exact; engine checked)
or a sketched graph, `props.graph` + `graph(x)` (examples/models/reservoir.json;
truncate = nearest end, checked). A condition in a FIXED membership also
makes a list (checked). ENUMERATED TYPES (2026-11-18): a fixed membership
sized by a type builds (index(1) is the member: =="oak", as_number, first;
no arithmetic on it); fixed: the completeness check now accepts the type's
name, the grammar a double-quoted member ("oak"); WHOLE-MODEL types via
MODEL PROPERTIES (the model as the top-level submodel, Robert; see
CLAUDE.md), without which a value leaving to the top level does not build.
examples/models/species.json. ASSOCIATIONS (2026-11-18, reference 4.5,
5.4): a single submodel with two role arcs and a condition; in, `x_role`
(even with one role per base); out to a base, `{x_role}` (a list, even for
a fixed base); with NO condition every pairing exists and a value comes out
as `[[x]]` (arrays of the bases' sizes), so the reference says always give
one. Learnt from catalogue ranking1 (runs: ranks 1-10). Examples
farmers.json (two-party, incomes 15/35/55 checked) and ranking.json (self).
The reference now covers all but events. Open: a Metadata tab in Model properties? submodels as
modules (Robert: do not start, think first).

Robert's question: someone who wants a model built by describing it to Claude,
without using the app, needs a document to point Claude at. The full reasoning
is in `NOTE-model-file-reference.md`. Settled:

- **Its own document, not the Simile manual.** The manual never describes our
  JSON format, is written around the GUI, and differs from us in places
  (`compartment`/`stock`, the name rule, what is not implemented). Not
  "optimised for Claude" either — what serves Claude (precise, complete,
  example-heavy) serves a person writing a file by hand. One "Model file
  reference" in this repo, for both; also a chapter of the embedded-widget pages guide.
- **The format is STATED, in field tables** — every node type, every field,
  required or not, defaults, what is refused. Examples illustrate it; they do not
  define it (anything no example happens to use would otherwise be guessed).
  Concepts get a paragraph each, in the manual's words, so they can be looked up.
- **Complete worked examples**, each one a file known to load and run:
  predator-prey (Robert's), one with a submodel, one population model.
- **Checking is part of the procedure, written in the document** as a required
  step, not something the user has to ask for: import + completeness check, then
  build and run on SimiLive, fix, repeat, and report the result. It needs a
  route that takes a file and returns a list of problems — the pieces exist
  (importer, `Diagram` checks, `Simulation.loadOwn`, `tools/headless/`) but
  nothing yet accepts a file from outside. The document must also say what to do
  where Claude cannot run anything (claude.ai chat): hand over the file with the
  check spelled out for the user. Remember SimiLive is a shared host — `unload()`.
- **It must not rot.** The examples are checked with the fixtures; field lists
  generated from the schema where possible (the `test/corpus.js` lesson).
- Do not target `.pl`: harder to get right, and errors would come back through
  the importer instead of our own checks.

### 7. The Simile engine in the browser (Robert, 2026-10-14) — DONE, released 2026-10-16

See "Done: the Simile engine in the browser" above; kept for why it was
wanted. To CHANGE the engine now: `tools/engine/MAINTAINING.md`.

Run models on the client instead of SimiLive — the whole chain, Prolog
interpreter and C++ compiler included (WebAssembly, presumably) — for far
better responsiveness: a model re-run CONTINUOUSLY as a slider moves, rather
than ~1.5 s after it is let go (~3 s for a starting value, which rebuilds).
It would also remove the public-load question for embedded-widget pages. For
another day; a discussion first, not a job to start.

## Waiting on the developer

**The population-symbols email was sent and answered 2026-10-19**: creation is
the starting count (a fraction ignored); immigration a rate overall,
reproduction a rate per member; loss a probability per time unit, or a boolean
as 1/0. Recorded under A2 in `NOTE-questions-for-developer.md`; the dialog
labels follow it.

**Sent 2026-10-20: `NOTE-email-followup-questions.md`**, the questions
of `NOTE-questions-for-developer.md` still worth asking, numbered as there:

1. *(0b)* **ANSWERED 2026-10-20**: "N is the position of the role in the
   reference list of the submodel containing the destination node of the
   link." So `in_base` indexes the association's list (as we did) and
   `in_assoc` the BASE's own list (we used the association's) — the two
   differ only when an association joins two different bases. Both the
   exporter and importer now follow it, including the `ancestor(k)` lists of
   a submodel nested in a base. `feeding1` round-trips identically, its
   `use(…)` terms match Simile's own file, and it compiles and runs in the
   page. Recorded under 0b in `NOTE-questions-for-developer.md`.
2. Still awaited: *(4)* the dimensional rule for references across a boundary; *(5)* the
   submodel kinds `type=records` and `count=[size(…)]`; *(7)* whether arc
   `course` points are visual only; *(1)* `usr(…)`; *(2)* `use_sofar`,
   `enabled_roles`, `in_8_nbrs`.

Dropped: whether SimiLive can take the load of public embedded-widget pages —
pages now run their model in the reader's browser, and SimiLive is only the
fallback.

Six re-saves in Simile 7.4 already answered the population-symbol spellings, the
association-alias convention (there isn't one), `border` vs the legacy plain
`variable`, and what `alarm` is.

## Things that will bite you

- **A stylesheet beats an SVG presentation attribute.** `text-anchor`,
  `fill`, `stroke` set by the renderer as ATTRIBUTES lose to any CSS rule
  that names them: `.slx-label`'s `text-anchor: middle` silently centred
  every submodel name for months, despite `setAttribute('text-anchor',
  'start')`. Say it in `src/styles.css` with a more specific class.
- **Headless scripts and the diagram's timings and bands.** Two presses on
  the same element within 450 ms are a double-click (`_isDoubleClick`) — a
  script that drags twice in a row opens a dialog instead: pause 0.6 s. A
  press within ~6 px of a submodel's edge now RESIZES it rather than moving
  it, and a port sits on the edge where an arc crosses it.
- **`pkill -f <pattern>` kills its own shell** when the pattern appears in
  the command line running it. Anchor it: `pkill -f "^/opt/google/chrome/chrome --headless"`.
- **Headless Chrome runs on Robert's machine — CAP IT.** A stuck test page
  ran his fan for half an hour (2026-11-02). Start it as `timeout 300 nice
  -n 19 /opt/google/chrome/chrome --headless=new …` (run in background),
  and give every script a `timeout` too. A long `ev()` blocks cdp.py: for
  slow work, start it in `setTimeout` and poll a window variable.
- **The diagram redraws a microtask AFTER a write** (`_renderSoon`), not
  inside it. Code that writes and then reads the drawing at once must call
  `_render()` itself (gesture handlers do). And `Diagram.memo` must never
  wrap anything that writes: its index would be stale.
- **Round-tripping is not running.** A model can reach a perfect fixed point and
  still produce Prolog that Simile refuses to build — the comparison is our
  model against itself and never asks Simile anything. Sampled 14 of the 54: 12
  build; `lamos1a` and `embryo1` do not, *though their originals do*. Item 44.
  (2026-10-20: `lamos1a`'s failure FOUND — we dropped Simile's `step=2` on
  its submodels, so the `dt(2)` its equations use named a time base the
  model no longer had: `bad_index_number(2,dt,1)`. Now the submodel's "Time
  base"; it compiles and runs in the page. `lamos1b` compiles in the page
  too, original and ours. Robert's Simile reports a GCC warning compiling it,
  "iteration 225 invokes undefined behavior": the FILE is wrong — enlarging
  lamos1a's grid to 1600 changed `patch` and `fire_patch` but left
  `patch_results` at 225, so a loop over 1600 reads past its end. Our export
  copies it faithfully; clang does not warn. Not run.)
  `Sienna.Simulation.loadOwn('models/growth')` from the console is the short way
  to ask the engine; `unload()` afterwards, it is a shared public host.
- **The scratch directory is `/tmp` and does not survive a reboot.** It has been
  wiped twice, taking every analysis harness with it. That is why the regression
  net lives in `test/` as pages, and the headless harness in `tools/headless/`.
  Put anything you want to keep in the repo.
- **Changes to sienna must be copied into `simile/sienna` to be tried** —
  Robert tests the app, which loads the submodule. On "commit and push both":
  commit and push sienna, then in `simile/sienna` check out `origin/main`
  (after making sure the copied files match), then commit simile.
- **Offer Robert choices numbered #1, #2…** — he answers by number.
- **Chrome caches the app's scripts hard, and it lies convincingly.** Serve with
  **`python3 tools/serve.py`** rather than `python3 -m http.server`: the plain
  server sends only `Last-Modified`, so Chrome caches heuristically and can run
  a file that changed on disk minutes ago. On 2026-08-31 that produced
  `test/fixtures.html` reporting "4 of 6 failed — Unknown node type
  compartment" two days after that rename was committed, and a new dialog
  reported as doing nothing when the browser simply had the version from before
  it was written. Both looked exactly like real faults.
  **Ctrl+Shift+R is not enough**, because widgets and dialogs are injected at run
  time rather than listed in `index.html`. The escape hatch, if you are stuck on
  a plain server, is every script the page actually loaded:
  `for (const s of document.querySelectorAll('script[src]')) await fetch(s.getAttribute('src'),{cache:'reload'}); location.reload();`
  and the quickest test of whether you have the current code is to ask for
  something only it has, e.g. `typeof Sienna.dialogs.problems`.
- **`tools/serve.py` holds the terminal it is started in.** It runs in the
  foreground until Ctrl-C, so the shell that is serving cannot also run Claude,
  and Ctrl-C to get the prompt back takes the server with it — the browser tab
  stays open with nothing left to load from, which reads like the app broke.
  Give it a terminal of its own, or detach it before starting Claude:
  `nohup python3 tools/serve.py > /tmp/serve.log 2>&1 &` (stop it later with
  `pkill -f tools/serve.py`). An agent can start it detached too, but a server
  belonging to this session's process tree may not outlive a reboot or a hard
  kill, so after a power cut start it yourself first.
- **`file://` and `http://localhost` are different origins**, so they have
  separate stored models. A test on one cannot see the other's.
- **Chrome's automation extension refuses `file://` URLs outright**, so an agent
  driving the browser cannot open `index.html` the way you do. Serve the
  directory instead — `python3 tools/serve.py` from the repo root, then
  `http://localhost:8731/index.html` — and remember the origin trap above: that
  tab has its own stored models and cannot see the `file://` ones. Note also
  that a synthetic drag through the extension does NOT reliably draw an arc,
  though clicks and typing work; arc gestures have to be checked by hand, or
  driven through `Diagram.addArc` from the console.
- **A ResizeObserver does not fire in a tab that is not being painted**, and
  `requestAnimationFrame` never resolves there either. This cost time twice on
  2026-09-09: once as a real bug (opening a thumbnail left the diagram at
  thumbnail scale until a reload, because the widget was waiting on its own
  observer), and once as a phantom, when a rAF probe from the automation
  extension hung the renderer outright and made a working feature look broken.
  **When a browser-driven test behaves impossibly, check
  `document.visibilityState` first.** The rule the code now follows: whoever
  causes a change announces it (the panel triggers `slxpanelresize`, taken with
  `widgetBase._watchPanelResize`), and an observer is only for changes nobody
  announced, such as the window resizing.
- **The models are in NO repository.** They live in localStorage, on one
  machine, in one browser profile, on one origin — a dead disk takes them, and
  git will not help. `File ▸ Export all models…` writes every one of them to a
  single JSON bundle; it is the only backup there is, and it takes a few
  seconds. (There is deliberately no import for that bundle yet: reading one
  back has to answer what happens to an id that already exists, and the wrong
  answer destroys work silently.)
- **Never delete stored models** from `Sienna.userData` without asking — not on
  localhost, not "test clutter". `models/johad-test`, `models/prime-test` and
  `models/hexagon-test` are mine, on the localhost profile, and can go whenever.
- **`test/corpus.js` is generated and can go stale.** Adding an
  expression-bearing node type changes it; `alarm` was added on 2026-08-13 and
  its three equations were missing until the next regeneration. The generator
  now reads the types from the schema so it cannot happen silently again, but it
  is not run automatically.

## The catalogues are in the repo

`reference/catalogue/` (the 72 `.pl` files, all format 9.0 or older) and
`reference/catalogue-2026/` (six re-saved by Simile 7.4). Neither was in any git
repository before 2026-08-13, and the re-saves could only have been replaced by
redoing the work at the keyboard. `reference/README.md` records what they
settled. **Do not edit either** — their value is that they do not change.

## Environment

- **Run it:** open `index.html`. No build, no server, no npm.
- **First checkout:** `git clone --recurse-submodules`, or
  `git submodule update --init` — the `sienna/` shell is a submodule and the app
  will not start without it.
- **SimiLive:** `https://similive.simulistics.com`, authorised for dev and test.
  `Widgets ▸ Run control` loads and runs a model there. Uploading an exported
  model and building it is the only check that answers "does it actually run".
  `growth` and `drain` both built and ran correctly on 2026-08-29, `drain`
  confirming that flows still segment across a submodel boundary with the rate
  on the inside segment.
- **Current Simile is 7.4**, file format 11.4, `edition=free` — which is what
  our exporter's `source(…)` line now claims, measured rather than copied.

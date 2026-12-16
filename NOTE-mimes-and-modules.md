# MIMES from its model description, and modules with interfaces

*File: NOTE-mimes-and-modules.md*

A summary of a working session, 2026-12-09 to 2026-12-16 (Robert and Claude). It
covers three threads: Jasper Taylor's GoMe_allin1 brought into the app (the
first part of the session), MIMES rebuilt from its model description, and
what followed from the second: optional modules, module interfaces, and how
modules built by different people could be connected. Decisions are marked
**Decided**; what is still open is marked **Open**.

## 1. GoMe_allin1 in the app (2026-12-09/10)

Jasper's MIMES model for the Gulf of Maine (`GoMe_allin1.sml`, Simile 7.5)
had been imported, but would not build. Getting it to compile and run found
faults in the app and taught us things about Simile.

- **Associations with no condition** (Jasper's question 10). From Simile 7.5
  an association with no condition, no population and no records behind a
  role has a FIXED size: a value out of it into one instance of a submodel
  taking part is an array over the other roles' instances. Found in Simile's
  own source (`get_unit_conversion`, `purge_size_cross_refs`); the app follows
  it (simile 15f9415). Simile adds a true condition to each such association
  when it loads a file from before 7.5 (`adjust_to_11_5`), so the app now
  writes Simile 7.5 files and does the same to older ones (38438fe).
- **Simile's "all instances" names** (`all_x`, up_hierarchy): supported
  (38438fe).
- **Seven export faults** found and fixed (38438fe): tabs in names, brackets
  growing on each round trip, an influence crossing two associations, units a
  value is taken in (`useUnits`), `size()` renamed with a submodel, delay
  fragments (`fragmentOf`), numeric enumerated-type members.
- **`use_sofar`** ("use destination values made in the same time step"):
  thought cosmetic and dropped by the importer, it is load-bearing. Without it
  Simile found a circular evaluation in the model's propagation loop. Now kept
  as an influence's `useSofar` (cbfd41d).
- **Units `mol` and `$`.** Jasper's model needs them; Simile does not define
  them, and his own copy has them in `custom_units.pl` in its Functions folder,
  which the model file does not mention. **Decided** (Robert): add them to the
  app's built-in units for every model, rather than carry units with a model.
  `tools/engine/generator/extra-units.pl` (cbfd41d).
- **Result.** The model compiles in the page (about 30 s) and runs, with the 69
  values of Jasper's parameter file. Saved as model specs in models_from_others
  `MIMES/` (b8af013): `GoMe_allin1.json`, as his file is (opens, but `var2`
  twice and `var3` have no equation, so it does not run), and
  `GoMe_allin1-trial.json`, with temporary values (those three pass on their
  one input; `Choose_Marine_zone` = Shoal) so that it runs.
- `check_models.py`'s summary of a value inside two submodels read "NaN to
  NaN"; it was the summary, not the model (5496d93).
- **Open, with Jasper** (`MIMES/NOTE-for-Jasper.md`, questions 8 to 13): an
  empty variable passing on its one input (a relay); a short run of his to
  compare values with; how `Choose_Marine_zone` gets its value; how units like
  his are meant to travel with a model. Drawing faults left from the import
  (a fragment submodel's contents drawn outside it; two influences flagged as
  ending where no equation is).

## 2. MIMES from its model description (2026-12-15)

Robert provided `MIMES_model_description.pdf` (October 2026, human dimensions
revised November 2026; 117 pages): the processes, equations and assumptions
of MIMES, written for reviewers. The aim is to build MIMES from this document
alone, and later compare it with GoMe_allin1, so **GoMe_allin1 is not looked
at** while doing it.

Where: `~/Projects/models_from_others/MIMES/math_version/`. `build_mimes.py`
writes `MIMES_math.json`; the model spec is built, not drawn, so it can be
changed and rebuilt (00a56ac).

**Step 1, the submodel structure only** (no variables):

- The three dimensions of the document (3 physical environment, 4 ecosystem,
  5 human dimensions) are single submodels, and each subsection a single
  submodel inside them, in the document's order (43; the section number is in
  each comment, as a name may not start with a digit).
- Inside each subsection, a fixed-membership submodel for each set of indices
  its quantities are defined over: cell × group is `Cells` ▸ `Groups`, cell ×
  sector × channel `Cells` ▸ `Sectors` ▸ `Channels`. 161 of them. Each
  submodel's comment lists the document's symbols that will live in it.
- **Decided:** predator–prey pairs and cell-to-cell relations are
  ASSOCIATIONS, not index sets: `Pairs`, a self-association of `Groups` (roles
  prey, predator), and `Neighbours`, a self-association of `Cells` (roles
  from, to). 7 in all. Each has a condition, `"true"` for now, saying what it
  will be (the diet list; within the hop range). Simile writes true as
  `"true"`.
- **Decided:** the document defines some things twice (depth-zone fit in 3.1
  and 4.8, movement in 3.7 and 4.10, harvest in 4.14 and 5.6). Both stay,
  since a section might be used on its own.
- Sizes: enumerated types where the document names the members (layers,
  sediment classes, climate variables, months) or gives examples (groups,
  sectors, impact channels: to be replaced for a region); small placeholder
  numbers where the size depends on the region (20 cells, 4 units, ...).
  **Decided:** fine for now.
- Not submodels: time indices (run year, elapsed month, storm day) become
  values over time; subsets (gateway cells, fished groups) become flags; the
  18 governance qualities and 5 wellbeing domains each have their own
  equation, so become separate variables.
- It passes `tools/check_models.py`: loads, complete, exports, compiles, runs.

Next: the variables, section by section.

## 3. Optional modules

Many sections of the document, and parts of others, are marked optional: "off
unless switched on", and "when an optional module is off, its state variables
do not exist and the model behaves exactly as without it". Optionality comes
at three levels: whole sections (most of 5.6–5.17, 4.11–4.13), single state
variables in core sections (the climate ramp, the dynamic nitrate pool), and
alternative formulas (static or dynamic forms; eight functional responses).

Three ways to represent it in Simile:

1. **Conditional submodels**, a condition on a switch parameter. Matches "does
   not exist". But a value leaving a conditional submodel becomes a list of
   none or one value, so every equation using it needs `sum({x})` or a value
   for when it is absent, through the core of the model.
2. **A model assembled from a subset of the sections.** Fits sections that
   stand on their own. Needs, for each absent module, something to stand in
   for what the rest of the model reads from it.
3. **Switches inside equations** (`if hcr_on then ... else 1`), all sections
   always present. Values stay plain, and it alone covers alternative formulas.

Robert: not keen on 3, as it muddies equations, which should stand cleanly
regardless of an administrative matter such as whether another module is
present.

**Open (parked):** 1, 2 or a mix. It needs thought.

## 4. Module interfaces

From approach 2 came the need for modules to have standard interfaces.

- **Decided:** an interface is what a module REQUIRES: each value it uses from
  outside, with **the value to be used when no module that could provide it is
  present** (Robert's correction of "the value used when [the module] is
  absent"). The fallback belongs to the user of a value, not its provider: an
  absent module cannot declare anything, and the right fallback depends on use
  (1 where a value multiplies, as `χ^HCR` on harvest; 0 where it is added). It
  also covers a value several modules could provide (surface nitrate: static
  field, monthly series, dynamic pool).
- **Decided:** no "provides" side. Any variable in a module may be used by
  another part of the model, so what a module provides is, implicitly, all its
  variables.
- Where two modules present at once both provide a value, a rule is needed for
  which is used (the document gives an order of precedence for nitrate); the
  requiring side could state it with its fallback. Not settled.

## 5. Connecting modules built by different people

Matching a requirement to a provider by NAME needs names that mean the same
everywhere. Robert: that only works in a highly constrained context, such as
one group building one composite model whose subgroups can agree names. Two
alternatives, not mutually exclusive:

- **Mapping by the assembler:** the modeller putting the model together says
  that M1:a *is the same thing as* M2:b. Needs no prior agreement, is exact,
  and can be checked for units and shape (per cell, per group), but not for
  sense; it is manual work for every connection. It is what drawing an
  influence between two modules already does in Simile.
- **A shared ontology:** M1:a and M2:b are both annotated as being of one type,
  as in Ferdinando Villa's ARIES platform (its k.IM language) and in the
  semantic annotation of ecological datasets. Matches can then be proposed
  automatically, and a requirement stated as a concept, not a name ("requires:
  biomass of seagrass per cell, else 0"). The hard part is the level of detail:
  "biomass" alone matches too much, and it needs qualifiers (of what entity, per
  what, in what context), much as annotated observations are built from an
  entity, a characteristic and a context. An ontology also has to be kept.
- Combined: annotations propose, the assembler confirms or overrides, and the
  confirmed mapping is kept with the assembled model. Each module stays its
  equations, its variables' annotations, and its requirements with their
  fallbacks.

**Decided:** in MIMES, record each variable's CONCEPT in its comment as the
variables go in (for example `B_s,c`: biomass, of group s, in cell c, per cell),
the raw material for either route; and note which values cross from one
section to another, from which the requirements will be made.

**Open:** which route, or both; and what an assembled model looks like in the
app (the earlier note in CLAUDE.md: "submodels as modules", Robert: think first).

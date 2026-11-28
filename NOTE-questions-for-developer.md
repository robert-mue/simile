# Questions for the Simile developer — drafted as issues

*File: NOTE-questions-for-developer.md*

**2026-08-12.** A first batch, in priority order. Each is written to be answerable
in minutes rather than hours.

*Why so few.* An earlier draft of this note had eleven questions. Then the 72
`.pl` files of the model catalogue arrived on disk, and **four of them answered
themselves** — including most of the one we had called the blocker. They are kept
below with what the corpus says, because a derived rule wants confirming and
because the derivation is the evidence for it.

*The exception is A2, the population symbols, which is the one we would most like
answered.* Reading what those symbols HOLD rather than only what they are called
turned up a probable error in our own field model — so a census can settle a
spelling, but not a meaning.

This is the pattern worth noting: the hardest question in
`NOTE-export-to-simile.md` — §4's dimensional term, "the one thing we cannot
resolve ourselves" — was settled by reading two files. Segmentation (`links`,
`border` nodes, which segment carries the role) came the same way. Now
associations have too. **Models transfer this knowledge better than prose**, and
they double as regression fixtures we keep.

So where a belief is stated below, **it is offered to be broken.** "Is this
right?" is a thirty-second answer; "how do associations work?" is an essay nobody
writes.

*Context.* We have built a schema-driven diagram editor that converts its models
to Simile Prolog, uploads them to SimiLive and runs them, with results drawn in
our own panels. A flat model and a five-instance submodel both agree with Euler
to thirteen figures.

---

# Answered by the corpus — please confirm or correct

## A0 — The catalogue *(withdrawn)*

We have it: 72 `.pl` files. Nothing needed.

## A1 — Associations and `relation` arcs *(was the blocker)*

`ranking1.pl` is a complete minimal example and appears to settle it. What we
now believe:

- An association is an ordinary submodel that is the **target** of `relation`
  arcs — `arc(Id, BaseSubmodel, AssocSubmodel, relation, [complete=true,
  name=RoleName])`. In 49 of the corpus's 60 relation arcs the association end
  is `count=[]`; its membership comes from the relation and its `condition`.
- **`references(S, [local(arcId), …])` lists the relation arcs a submodel takes
  part in**, and appears on both ends.
- **The role index in `use(N, …)` is the position in that `references` list.**
  `landuse1b` proves it: its list is `[obsolete,obsolete,local(arc00018),local(arc00019)]`
  and the roles use indices **2 and 3**, not 0 and 1.
- `in_base` is a reference crossing from the base **into** the association — one
  `use(…)` per role, scalar per end:
  `role=[use(0,in_base,attribute_role1,1),use(1,in_base,attribute_role2,1)]`
  beside an equation `(attribute_role1>attribute_role2)`.
- `in_assoc` is the reference coming back **out** to the base — one per role, and
  a list, since many association instances meet one base instance:
  `role=[use(0,in_assoc,{one_role1},list(int)),use(1,in_assoc,{one_role2},list(int))]`
  beside `count({one_role2})+1`.
- Alias naming differs between versions (`attribute_role1` in a 2008 file,
  `crop_neighbour` / `crop_neighbour_0` in a 2003 one). We do not need to
  reproduce it — the alias is whatever our equation says — but it suggests we
  should not depend on any convention.

**Questions that remain.** (a) Is "index = position in `references`" right, and
is that position **stable**, or an allocation order we must not rely on? (b) What
are the `obsolete` and `ancestor(0)` entries we see in some `references` lists —
must we ever emit them? (c) Anything different about a self-association (both
relation arcs from the same base, as in `ranking1`) that we would not see there?

## A2 — The population symbols *(spellings ANSWERED 2026-08-13; meanings ANSWERED by the developer 2026-10-19)*

**Answer from the developer, 2026-10-19** (to `NOTE-email-population-symbols.md`,
forwarded by Robert), verbatim: "Creation, immigration and reproduction are
reals. Creation is dimensionless and is initial population (perhaps should be
integer as fractional part is ignored). Immigration and reproduction have
dimensions 1/time and are new individuals added per unit time, either overall
or for each existing instance. Loss can be real and dimensionless (probability
of dying per unit time) or boolean (equivalent to 1 or 0). All except creation
can be dimensionless discrete events, signified by presence of incoming event
influences, causing instantaneous addition/removal of members on event
occurrence."

So (b) is confirmed, (c) is a probability per time unit with the boolean as
1/0, and reproduction — which we had labelled "Number of offspring" — is a rate
per member. The dialog now says "Number created", "Arrivals per time unit",
"Probability of loss in one time unit" and "Offspring per member per time unit", each
with a line of help (`src/schema/simile-v1.js`). The event-influence form is
new to us and belongs to event-based modelling (`RESTART.md`, job 3).

**Update 2026-10-13: the Trees tutorial answers most of this.** It uses three
of the symbols by name, so their meanings no longer need asking: a `creation`
symbol of 5 "is used to specify the initial number of trees"; an `immigration`
symbol of 2 means "two new trees are created every year" — a RATE, confirming
(b): our "Migration condition" label was wrong, and is now "Arrivals per time
unit"; and a `loss` symbol `size>17` removes a tree when true. We now emit all
four, and the palette names three of them as Simile does (creation,
immigration, loss). What remains of (c) is only the probability reading of
`loss` (`0.6`): whether a number below 1 is a chance per time unit. We label
the field "Removal rate or condition" meanwhile.

**Answered by observation.** Simile 7.4, re-saving `ranking1`, `johadP` and
`prime`, writes `creation`, `loss`, `immigration` and `alarm` **unchanged**. The
three inferred spellings are current, not legacy, and we now emit all of them.
What remains is (b) and (c) below — what `migrator` and `loss` MEAN — which is
the half no file can answer. Those two are the whole of the email now.

**This is the one we would most like answered**, because looking at what the
symbols HOLD rather than only what they are called turned up a probable error of
ours.

A census across all 72 models gives five node types we do not emit. Ours on the
left:

| ours | we think | seen in the corpus as | what its function holds |
|---|---|---|---|
| initialiser | `creation` | "initial number", "initial pop size" | plain counts: `100`, `10`, `4` |
| exterminator | `loss` | "death", "tanks destroyed" | `0.6`, `(x<0)`, `if rand_var(0,1)<opposition/25/360 then 1 else 0` |
| migrator | `immigration` | "new tanks constructed" | `10`, `0.1`, `if effort<=0 then 0 else labour_input/effort` |
| reproduction | `reproduction` | "birth" | `rand(0,2*0.7)`, `if rand_var(0,1)<r then 1 else 0` |

**(a) Are the first three spellings right?** `reproduction` matches by name so we
are confident of it; the others we are inferring. We refuse to export any of them
until we know, because a wrong guess gives a model that loads and quietly means
something else.

**(b) We think OUR `migrator` is mis-labelled — please confirm.** Our dialog asks
for a "migration condition", i.e. a boolean. Every `immigration` node in the
corpus holds a **number**. That reads as "how many new instances arrive per time
unit", not a condition. If so it is our field model that is wrong, not our
spelling, and it would have produced a misleading dialog for every user of the
editor.

**(c) Is `loss` a probability or a condition?** The corpus shows both — a bare
`0.6`, a `(x<0)`, and an explicit `if … then 1 else 0`. Is it a per-instance
probability per time unit, with the boolean forms just people writing 1/0 by
hand?

**(d) What is `alarm`?** *(ANSWERED 2026-08-13, by reading `prime` rather than
asking.)* It is a **boolean-valued element whose name other equations reference**
— `done_checks` in `if done_checks then 0 else prev(0)+1`, `found_prime` in
`if found_prime then start_prime else prev(0)+2`. Not a membership condition:
`prime` contains no `condition` node at all. Its field model is `condition`'s.

It is part of **event-based modelling**, which was set aside at the start of this
exercise as an advanced feature. `alarm` is now declared in our schema and both
read and written faithfully, but its palette entry is **disabled and greyed**
with the title "Not yet implemented" — one symbol is not enough to do event
modelling, and a visible gap beats an invisible one. The question that remains is
what ELSE event modelling needs, and that is not urgent.

## A3 — `references(…)` *(answered — see A1)*

It lists relation arcs. The remaining part is `obsolete` / `ancestor(0)`, asked
in A1(b).

## A4 — `border` *(ANSWERED 2026-08-13 — confirmed, and it was costing us)*

448 in the corpus, so it is the current spelling for a boundary stub. Older files
use a plain `variable` in the same position, which we assumed was legacy.

**Confirmed by observation.** `lamos1a` (2003, format 7.1) has 142 variables and
no borders; re-saved by Simile 7.4 it has 60 variables and 82 borders — the 82
being exactly the difference. Simile converts them on load.

We had been reading the legacy spelling as real elements: 82 phantom variables in
`lamos1a`, 82 in `lamos1b`, **749 in `Molusc_june06`**, all with no equation, and
four models were being refused for "unfinished elements" that were never
elements. Fixed by identifying stubs from `links` rather than from the type.
Nothing needed from you — recorded because the guess was right and the cost of
not checking it was high.

---

# Still open

*2026-10-19: rather than this whole note, Robert is sending
`NOTE-email-followup-questions.md` — 0b, 4, 5, 7, 1 and 2, in that order,
numbered as here. 0 went with the population-symbols email; 3 matters only for
the SimiLive fallback now; 6 is half done (`spec`, `min_val`, `max_val` are
written for parameters); 8 we answered ourselves (the generator runs in the
browser, `tools/engine/README.md`).*

## 0 — A robustness report, not a question

`value=a>b` is not legal Prolog — `=` and `>` are both `xfx` priority 700, so the
right argument of `=` may not itself be a 700 operator. It needs
`value=(a>b)`, which is what Simile itself writes.

**When we emitted the unparenthesised form, Simile did not complain.** It
dropped the property, and the component disappeared from the model: a
membership condition stopped filtering, an association returned every pair, and
a ranking model answered 5,5,5,5 where it should have answered 4,3,2,1. It
compiled, ran, and produced confident wrong numbers.

Our bug, and fixed. But **a warning on a property that failed to parse would
have saved an afternoon**, and would presumably help anyone else generating
`.pl` files.

## 0b — What does the index in `use(N,in_assoc,…)` mean? *(ANSWERED 2026-10-20)*

**The developer, verbatim:** "N is the position of the role in the reference
list of the submodel containing the destination node of the link. feeding1
obeys this rule."

So for `in_base` (into the association) N indexes the association's list,
and for `in_assoc` (out into a base) the BASE's own list — `feeding1`'s bases
list one role each, hence 0 and 0. For a submodel nested inside a base, its
list is `ancestor(k)` entries pointing into its parent's (`lamos1a`). All 166
association uses in the catalogue agree with the rule once those are
resolved. The exporter (`refsOf`, `assocRole`) and importer (`resolvedRefs`,
`roleAliasesFor`) now follow it; `feeding1` is no longer refused, round-trips
identically, and compiles and runs in the page. The question as asked:


We had this down as "the position in the association's `references` list", and
that reads every model whose association has both roles from ONE base. It does
not read `feeding1`, whose association `eats` joins two DIFFERENT bases:

```prolog
arc(arc00001,node00002,node00003,relation,[complete=true,name=eater]).
arc(arc00002,node00004,node00003,relation,[complete=true,name=food]).
references(node00003,[local(arc00001),local(arc00002)]).
```

Both consumers — one in each base — are given **index 0**:

```prolog
role=[use(0,in_assoc,{eaten},list(1)),use(none,in_hierarchy,{eaten_0},list(1))]
role=[use(0,in_assoc,{pop_size},list(1)),use(none,in_hierarchy,{pop_size_0},list(1))]
```

By our reading the `food` consumer should say index 1. **We tried it**: Simile
refuses the model outright —

> The equation for component `eaten` refers to an input parameter called
> `{eaten}`. This is not a valid parameter in the context of that component.

So the index means something we have not understood, and it is load-bearing.
**What does N select for `in_assoc`?** We now refuse to export `feeding1` rather
than guess, which costs us one model and no wrong answers.

## 1 — `usr(…)` in a role term

Both forms appear in **the same file** (`fire_rect.sml`):

```prolog
role=[use(none,in_hierarchy,usr(nbr_lit),boolean)]
role=[use(none,in_hierarchy,fuel,1)]
```

We guess `usr(x)` marks an alias the modeller typed against one Simile
defaulted. We emit bare aliases throughout. **Decorative, or does the engine
treat the two differently?**

## 2 — `use_sofar` and `enabled_roles`

```prolog
arc(arc00013,…,role=[…],use_sofar=0],…)
arc(arc00010,…,enabled_roles=[-2],…,role=[use(-2,in_8_nbrs,{from_8_nbrs_lit},list(boolean)),…],use_sofar=0],…)
```

We omit both and our models run. **Optional in general, or only for the cases we
happen to have tested?** And is `in_8_nbrs` with its negative index one of a
fixed set of built-in spatial relations — if so, what is the set?

## 3 — Is our minimal `.sml` a supported input?

We depend on this and found it by experiment, which is an uncomfortable place to
be. Posting raw Prolog fails — the build dies in `file join $mimedir *.so`. A
`.sml` whose only part is the model fails identically. Adding a second part, 27
bytes of "Simile package description" (`modelRunning 1 running_c 1`), makes it
build and run. Everything else a real `.sml` carries — Tcl canvas, helper and
parameter XML, generated C++, a compiled ELF — appears optional.

**Is a two-part file legitimate and stable, or are we exploiting something
incidental?**

## 4 — The dimensional rule: confirm or break it

For a containment crossing we believe: **inward** references are scalars;
**outward** are lists whose alias carries brackets the consumer's equation uses
verbatim (`{volume}` beside `sum({volume})`); **curly** for variable membership,
**square** for fixed, one bracket level per dimension (`fire_rect` crosses a
200×300 grid and writes `any(any([[lit]]))`); and a **conditional** submodel
counts as multi-instance even at `count=[]`.

**Is "multi-instance or conditional ⇒ outward is a list" complete, or are there
cases where an outward reference stays scalar?**

## 5 — `multiplication_spec` kinds we do not have

The corpus shows `count=[N]`, `type=population`, and two we cannot make:

- **`type=records`** — data-specified membership.
- **`count=[size(Patch)]`** — a count that is an expression over another
  submodel.

Our editor offers single / fixed-membership / population. **Is that the complete
set of kinds, with records a variant of one of them, or a fourth thing?**

## 6 — `spec=`, and the values we do not hold

Function nodes carry the user's typed text as character codes beside the parsed
value (`spec=[114,97,…]` next to `value=rand_const(0,100)`). We emit `value` and
omit `spec`, `min_val`, `max_val`, `fill_colour`; models run. **Is anything there
load-bearing, or is it all round-tripping for the editor's benefit?**

## 7 — `course=[…]`: arcs have waypoints?

Arcs carry `course=[[22,…],[…]]` — a list of points. We have curvature but no
waypoints, and had them down as a possible future feature. **Are they purely
visual?** If Simile has had them all along, that settles a design question for us
rather than leaving it to taste (`DESIGN-diagram.md` §7.5).

## 8 — Which Prolog, and how separable is the C++ back end?

Architecture rather than a model; set out at length in
`NOTE-export-to-simile.md` §6. Since the generator is itself Prolog, a
**JavaScript back end** would put the whole pipeline in the browser with no
compiler and no server. Two things decide whether that is realistic: how
separable the emitter is from an internal representation, and **how large the
runtime library the generated code links against** is — we suspect the latter,
not the code emission, is the real work.

A cheap experiment settles the first half: load the generator into SWI-Prolog and
see how far it gets. Dialect distance is usually obvious within an hour.

---

## 9 — What does `can_lookup` on a relation arc do? *(new, 2026-10-21)*

Three catalogue models carry `can_lookup=0|1` and `exclusive=0|1` on their
relation arcs (`AntsWorld`, `oom2`, `life_input`). `exclusive` we now read as
"each base instance is in at most one pairing in this role", which makes a
value coming back out through it a single value rather than a list — every
`in_assoc` use in the catalogue agrees. `can_lookup` we do not understand: it
does not follow from `exclusive` (`life_input` has both 0), yet it matters —
written as read, `oom2`'s generator says `lookup_not_allowed hierarchy lower`
unless the association's `references` list puts `lower` (the role with
`can_lookup=0`) first, as Simile's own file does; and with neither property
written, `AntsWorld` fails with `lookup_not_allowed location has`. **What is
a lookup, and what decides whether a role allows one?** We now carry both
properties through unchanged and keep the association's role order.

## What we can offer back

Not a one-way ask:

- **An equation-grammar conformance corpus.** 1500 equations harvested from the
  reference models against our PEG of the Simile expression language; 1488
  parse, the exclusions being comma-as-`and` and a few similar spellings we chose
  to drop. Runnable as a page.
- **A completeness checker that found a real inconsistency in a shipped model** —
  `landuse`'s `check_spark` refers to `spark_` while the element is labelled
  `spark?`.
- **An independent test of Simile's own loader.** Our exporter produces Prolog
  from a different program; it has already been caught by your consistency check
  on a genuine modelling error, with a better message than we would have written.

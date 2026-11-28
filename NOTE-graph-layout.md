# Arranging a diagram automatically

*File: NOTE-graph-layout.md*

Robert, 2026-11-24. Models converted from programs and papers (the
Owen-Smith TrueBASIC models; the 24 matrix models to come; any paper) arrive
with no layout of their own, and placing each by hand costs more than a tool.
Asked for: **clean layout before Simile's conventions**; some elements held
where they are and the rest laid out round them; flows held tighter than
influences, so clouds stay beside their stocks.

## What there is

- **Edit ▸ Arrange diagram**, and **arrange** in the diagram's toolbar
  (edit group). What is selected stays where it is; everything else is
  placed round it. One undo step (`diagram.arrange`). The view is fitted
  afterwards.
- `src/arrange.js` (`Sienna.arrange.plan(diagram, {fixed})`) works out the
  positions; `Diagram.arrange(plan)` (src/diagram.js) writes them, clears
  the bends of a flow whose ends moved and places ports afresh. Label
  offsets and arcs' bows are kept.

## How

**ELK** (Eclipse Layout Kernel), its JavaScript build **elkjs 0.9.3**,
`vendor/elk/elk.bundled.js` (1.6 MB, one classic script, loaded on first
use) with its licence. ELK has many layout methods; this uses **stress**,
which places nodes so each edge is as near as it can be to a *desired
length*, given per edge, and keeps a node marked **fixed** where it is
(`org.eclipse.elk.stress.fixed`, `org.eclipse.elk.stress.desiredEdgeLength`,
both in ELK's reference). So:

- a flow is two short edges (source to valve, valve to end); an influence
  is longer, a role longer still (`LEN` in arrange.js);
- a node is a box with room for its glyph and its name, wrapped as the
  diagram wraps it, on both sides;
- stress lays out one level at a time: each submodel's inside is arranged
  first, innermost first, its box fitted round its contents; at the level
  above, it is one box, moved with its contents. An arc crossing a
  submodel's edge pulls on the submodel's box at the outer level;
- a level spread thin is drawn in towards its middle (`compact`): stress
  keeps apart boxes not connected at that level, and inside a submodel most
  connections lead out of it;
- each flow at a stock is given a side of its own (right, left, down, up:
  the nearest to its direction not already taken there) and made straight
  along it, its far end at least a set distance out (`straighten`), so two
  flows from one stock never lie on top of each other;
- stress does not stop boxes overlapping, so a simple pass pushes
  overlapping boxes apart afterwards (`separate`), never moving a fixed one;
  then the flows are straightened once more. A submodel's box has a margin
  so neighbours do not touch.

Tried on the 25 Owen-Smith models (2026-11-24): under 2 s for the largest
(the rhino, 46 classes, about 70 elements at the top level). Its rain and
biomass hub stays dense, since nearly every rate there uses the same few
values; influences that cross a submodel's edge still cross its contents.
- Stress starts from the positions there are, so arranging again changes
  little, and a rough placement by hand is a good start.

## Licence

ELK is **EPL-2.0**: a weak, file-level copyleft (like the Mozilla licence).
Shipped unchanged, with its licence, it asks nothing of the app; a change to
ELK's own files would have to be published under EPL. EPL-2.0 is
incompatible with the GPL unless its author names the GPL as a "secondary
licence", which ELK does not; here ELK and Simile's GPL run-time are separate
files the browser loads side by side, not one program (Robert's call,
2026-11-24: go ahead).

## The alternative: d3-force

**d3-force** (ISC licence, as permissive as MIT; about 30 kB) is a
force-directed simulation with both things asked for: a node is pinned by
giving it `fx`, `fy`, and each link has its own `distance` and `strength`.
It is small, simple to tune, and a collision force (`forceCollide`) keeps
boxes apart while it runs, which stress does not. Against it: force layouts
are usually less tidy than stress (more crossings, uneven spacing), they
settle slowly on large graphs, and nesting would be done by hand as here.
Worth trying if ELK's licence becomes a problem, or if stress's results on
the larger models disappoint; `plan` is the one function to replace.

## Not done

- Edge routing: influences stay curves between centres, as drawn.
- ELK's layered method (rows, fewest crossings) suits chains of flows; it
  has no fixed nodes. Possibly an option later, for a whole model.
- Hidden (closed) submodels are not arranged inside; nor is a selected one.

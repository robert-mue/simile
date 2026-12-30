# Finding your way round a large diagram

*File: NOTE-diagram-navigation.md*

Specification, 2026-12-27. Worked out by Robert with Claude in a prototype,
`diagram-navigation-prototype.html`, tried on nkometou (1567 nodes, 99
submodels, five levels deep, contents drawn at down to 1/50 scale). Nothing
here is built yet.

## The problem

Zoomed out, a big diagram is unreadable; zoomed in, you lose the context. And
the influence arrows put off people who are new to the software.

The answer is the one maps use: **what is drawn depends on the scale, and
nothing moves when you zoom.**

## Rules that hold throughout

1. **View only.** None of this changes the model or its layout, is exported, or
   is an undo step. The one stored thing is a submodel's own background colour,
   which exists already.
2. **Zooming and panning never move anything** relative to anything else. Only
   the reduce button does, and only when pressed.
3. **Everything is drawn in Simile's notation at true scale.** Symbols are never
   dropped, enlarged or replaced.
4. **The renderer stays SVG.** Changing it is a separate question.

## What to build, in this order

Each step is useful by itself. Commit each one separately, with its tests.

### 1. Names: all or none

- Element names in a submodel show together or not at all. The test is one
  number per submodel: `view.k × d.contentScale(sub) × 7.5 ≥ 8`, that is, a name
  would be at least 8 px tall on screen. The top level is a "submodel" of
  scale 1.
- Names keep their true size, place and wrapping (`_wrapLabel`). None is dropped
  because it overlaps another, and stocks get no special treatment. Robert: some
  of the same status named and others not is wrong, the more so if the choice
  changes as you zoom.
- Submodels at different scales reach 8 px at different zooms. That is intended.
- Role arc names follow the same rule, using the submodel the name is drawn in.
- **Submodel names** are the place names, so they stay readable longer: true
  size, but never below 11 px on screen (down to 8.5 px to fit), and hidden when
  they do not fit the box's width.
- 8 is a widget option (`namePixels`), not a constant in the code.

**Built 2026-12-29.** `_applyNames` / `_applyPlaceNames` in diagram.js,
called from `_applyView`; options `namePixels`, `placeNamePixels`,
`placeNameFit`. What was learnt:
- Each name carries the scale it is drawn at (`data-name-scale`), and the
  names of a scale are written only when that scale crosses the threshold.
  A stylesheet rule was tried first: changing it re-checks every element and
  cost 14 ms a zoom step on nkometou; this costs about 4 ms, against ~37 ms
  for the zoom itself (headless Chrome, no GPU).
- A held submodel name is a copy in the overlay (`slx-held-name`, not
  pressable: a press there is the submodel's); the name itself stays in its
  place, hidden, so Fit measures the same drawing at every zoom.
- Fit also drifted because hinted text changes size by a pixel or two between
  zooms: `text-rendering: geometricPrecision` on the diagram's text cured it.
- The editor tests draw at a true 1:1, where every name is below 8 px: the
  rule is off in their fixture, and the tests of it turn it on.
- Not yet: the name of an element just placed, at a zoom where its
  submodel's names are hidden, is hidden too. Step 4 shows a selected
  element's name.

### 2. Influences wait for the names

An influence is drawn only when:

- the names at **both** its ends are showing (step 1), and
- at least **one** end is in view, so arrows that only pass across the view are
  left out.

Flows and role arcs are always drawn. The influences of a selected element are
always drawn (step 4).

Add a toggle to the view bar, **influences: when readable / always**, starting
at "when readable".

**Built 2026-12-30.** `_applyInfluences` in diagram.js, run from
`_applyNames` (so on every zoom and pan), on a resize and when the selection
changes; option `influences` (`'readable'` / `'always'`).
- Each influence's scale (the smaller of its two ends') and its ends' boxes
  are noted when it is drawn; on each zoom or pan only those whose answer
  changed are written. nkometou: 2604 influences, none drawn at Fit.
- **Ports go with their influences**: a port that only hidden influences pass
  through is hidden too. Not in the spec, but without it rows of orphan
  ports were left along the boundaries.
- The toggle is one short button, **all influences**, pressed when on: a
  longer label wrapped the view bar onto a second row in a narrow panel.
- A hidden influence, and its port, cannot be pressed: zoom in, or turn on
  all influences, to drag a port or bend an arrow. `two-views.py` turns them
  on for its port drag.

### 3. Submodel background: hue for kind, lightness for depth

This replaces the pale blue in `_submodelFill`. Each level in is a step darker.

| Kind | How it is known | Hue | Chroma | Lightness at depth n |
|---|---|---|---|---|
| Simple | none of the below | 150 | 0.005 | 0.985 − 0.028n |
| Fixed membership, records | `kind` | 240 | 0.045 + 0.006n | 0.955 − 0.028n |
| Population | `kind` | 80 | 0.065 + 0.006n | 0.955 − 0.028n |
| Association, satellite | `Diagram.isAssociation` | 310 | 0.052 + 0.006n | 0.955 − 0.028n |

- Written as CSS `oklch(L C H)`; n is `ancestorsOf(id).length`, stopping at 5.
- An association takes violet whatever its stored `kind`. It is inferred, so it
  must change as the first role arc is attached or the last one deleted.
- **Hue is not inherited**: a simple submodel inside a population is grey.
- Put the hues in the schema's `style.submodel`, beside `byKind`, since what the
  kinds are is the notation's business.
- **Keep the boundary styles** (stack, open shadow). Colour supports them; it
  must not be the only sign, for colour-blind users and black-and-white printing.
- Green and red are avoided because step 4 uses them.
- A conditional submodel gets no colour: it can be an association as well, and
  the condition symbol already shows it.
- **Colours already in models are dropped** (Robert, 2026-12-29: their
  allocation was arbitrary anyway). Every model, existing and new, is drawn in
  the generated colours; there is no setting to choose between schemes.
  - `layout.fill` keeps what Simile's file gave (`fill_colour`, copied there
    by the importer: 45 of the catalogue's 72 models have some). It is never
    drawn, only written back on export, so the round trip to `.pl` still gives
    back every `fill_colour`.
  - A colour **chosen in the app** (the dialog's Styling tab) goes in a new
    key, `layout.colour`, overrides the generated one, and is exported as
    `fill_colour`. So nothing stored needs processing. A colour chosen in the
    app before this change sits in `fill` and stops showing: accepted.
  - Not worth more effort now: styling is likely to be separated from the model
    specification later (not yet addressed).

**Built 2026-12-30.** `_submodelFill` in diagram.js, the values in the
schema's `style.submodel.colours`. The dialog's Styling field is now
**Background colour** (`layout.colour`); the exporter writes `colour`, else
`fill`, as `fill_colour`. Checked: the catalogue's round trip is unchanged
(65 of 72 identical, as before), and nkometou has exactly the counts given
under Tests (1 amber, `household`; 65 grey; 25 blue; 8 violet). A colour
chosen in the app comes back from Simile's format as `fill`, so it is not
drawn after a round trip through a `.pl` file: accepted until styling is
separated from the model specification.

**Ports a third of the size** (Robert, 2026-12-30): a dot of radius 5/3
(`_PORT_R`) over an invisible circle of the old radius, 5 (`_PORT_HIT`), that
takes the press, so a port is as easy to grab as before. A port is now a
group (`.slx-port-handle`, carrying `data-port`) moved by a transform
(`_movePort`).

### 4. Links of the selected element

Selecting one element shows what influences it and what it influences.

- **Incoming green** (`#0b7a35`), symbol **filled**. **Outgoing red**
  (`#cc1f1f`), symbol **open**. The filling matters: red and green are the
  hardest pair for colour-blind people.
- Everything else fades to about a quarter strength.
- It starts at **one level** each way, for every new selection. A small box on
  the diagram names the element and has − and + for incoming and for outgoing
  separately, with the number of elements reached.
- **One branch at a time**: a highlighted element with more beyond it has a
  badge, such as `+3`. Clicking it follows only that branch; clicking again
  folds it back.
- **Flows count as links**: a flow influences the stock at each of its ends.
  Otherwise every chain stops at a stock.
- An element reached both ways is in a **feedback loop** with the selected one.
  It gets both colours, and the box counts them.
- Highlighted elements are always named, at 12.5 px or more, even where step 1
  would hide names. They show through a submodel that is too small to read.
- A direct neighbour outside the view has a **tag at the panel's edge** with its
  name and submodel. Clicking it moves the view there.
- **Clash with completeness**: red already means "not fully defined". While
  links are highlighted, draw completeness in the ordinary ink.
- Several elements selected, or a tool armed: no highlighting.

### 5. Reduce a submodel

- A small **−** in the top right corner of each submodel big enough to hold it
  (56 × 40 px or more on screen). It shrinks the submodel to a small box with its
  name; a **+** on the small box puts it back. Clicking the small box does too.
- Reduced size: a quarter of the width and height, but wide enough for the name,
  and never more than 0.7 of full size.
- **Neighbours close up.** Rows and columns that only the reduced submodel uses
  are compressed, so everything else keeps its size, order and alignment. This
  is worked out level by level, innermost first: a submodel whose contents close
  up is itself smaller at the level above. The method is `lay()` in the
  prototype.
- Putting it back must restore every position **exactly**, so always work from
  the stored layout, never from the last drawn one.
- About half a second of animation, holding the pressed submodel in place, and
  none under `prefers-reduced-motion`. If the view was fitted, fit it again.
- Arcs to anything inside end at the box's edge, as they do for a closed
  submodel now, and several from the same place are drawn as one.
- Going to or selecting an element inside a reduced submodel opens it first.
- It is **not** `layout.hide`, which is Simile's own `hide_contents`: that is
  stored, and leaves the box its full size.
- Where neighbours share its rows and columns little space is won. That is
  expected.

### 6. Trail

`Whole model › village › household`, top left of the diagram.

- It appears **only when the user clicks inside a submodel**, on its background
  or on an element in it. It lists the submodels round that point, outermost
  first.
- **That click never moves the view**, however small the submodel is on screen.
- Clicking a name in the trail frames that submodel and shortens the trail to it;
  the last name works too, and is how to zoom to the submodel just clicked.
  "Whole model" fits.
- It goes on Fit, on Escape, and on a click outside every submodel.
- It reads as a trail, not as a row of buttons.

### 7. Overview inset (last, and optional)

The whole model in a corner, with a rectangle for the view that can be dragged.
Hidden while the whole model is in view. Highlighted elements show on it as dots.

## Where it goes in the code

All in `src/widgets/diagram.js` unless said.

- **Do not redraw to show or hide.** A redraw of nkometou takes 0.4–0.5 s, and
  zooming must stay smooth. Draw everything once, then switch groups on and off
  from `_applyView`:
  - names: one `<g>` for each submodel in the labels layer;
  - influences: each has a fixed zoom at which it appears, the higher of the
    zooms at which its two ends are named. Set it in `_renderArc`. The "one end
    in view" test runs on pan and zoom, at most once a frame, writing to the DOM
    only where the answer changed.
- **Fit measures the drawing** with `getBBox`, which leaves out anything with
  `display: none`. Hiding names that way would make Fit depend on the zoom it
  started from. Use `visibility: hidden`, and test that Fit twice gives the same
  view.
- Hidden arcs must not be clickable: hide the `slx-arc-hit` strip with its arc.
- **Reducing** belongs behind `appearanceOf` / `box` (ruling 18), so that nodes,
  ports, arcs and ghosted drags all read the drawn position from one place. A
  port moves with its boundary. Dragging adds the pointer's movement to the
  stored position; it never writes a drawn position back.
- Step 4's red and green go in `styles.css` as variables.
- The view-only diagram in pages (`tools: 'view'`) gets all of this except the
  toggle and settings. Thumbnails get steps 1 to 3 only.
- A plain click must still select, and a double-click still open the dialog. The
  trail and the reduce button must not start a drag.

## Tests

In `test/editor-tests.js`:

1. Below the threshold no name in a submodel shows; above it all do.
2. An influence between submodels of different scales appears only when both ends
   are named, and not when both ends are out of view.
3. Fit twice gives the same view.
4. Attaching a role arc turns a submodel violet; deleting it turns it back.
5. Selecting highlights level one; + adds level two; a badge adds one branch;
   selecting something else starts again at level one.
6. Reduce then restore: every drawn position is identical and the stored layout
   is untouched. Again with two nested submodels reduced, restored in the other
   order.
7. Drag an element beside a reduced submodel, then restore: it has moved by the
   distance dragged.
8. The trail is absent at the start, appears on a click inside without the view
   moving (try a very small submodel too), and goes on Fit.

`test/roundtrip.html` must still pass on the catalogue.

By eye, on nkometou: at Fit no influences show; `household` is the only amber
submodel; 65 are grey, 25 blue, and 8 violet (7 associations and the satellite
`my_household_tenures`); reducing `land_patches` makes the diagram about a
quarter narrower; zooming stays smooth.

## Settled

The defaults Claude proposed, as Robert ruled on them (2026-12-29). The aim is
generic: displaying any complex model in a way that does not intimidate;
nkometou is only the test case.

1. **Satellites share the association's violet.** A satellite is an
   association to the user.
2. **Every model uses the new colours**; colours already in models are not
   drawn (step 3).
3. **Completeness red is suspended** while links are highlighted: two
   meanings of red at once would be worse.
4. **Where submodel names go.** They sit above the box (Robert, 2026-10-20); the
   prototype puts them inside, top left, because above they run into the
   neighbours when held at a readable size. So: above the box while their
   true size is readable, inside when they are being held at the minimum. To
   be checked by eye before it is final.
5. **Reduced submodels are forgotten** when the panel closes, for now.

Points 1 and 3–5 were taken as proposed, Robert not saying otherwise.

The prototype is kept in `prototypes/diagram-navigation-prototype.html`.

## Tried and left out

- **Fisheye**: keeps the context, but distorts the diagram and makes elements
  harder to hit.
- **Naming only the most important elements**: see step 1.
- **Closing a small submodel to a named box**: a large one leaves a large blank.

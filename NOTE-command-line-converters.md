# Note for Jasper: converting between model specs and Simile Prolog

*File: NOTE-command-line-converters.md*

*Robert, 2026-12-08. For Jasper, who is adding import and export of model
specs to original Simile.*

Two small command-line scripts in this repository convert between the new
app's model specs (`.json`) and Simile's own files (`.pl` and `.sml`), in
both directions.

## The scripts

| Script | Converts | Uses |
| --- | --- | --- |
| `tools/engine/json2pl.js` | model spec (`.json`) → Simile Prolog (`.pl`) or `.sml` | `src/export-simile.js` |
| `tools/engine/pl2json.js` | `.pl` or `.sml` → model spec (`.json`) | `src/import-simile.js` |
| `tools/engine/load-converters.js` | (helper for both) loads the app's converter files into Node | — |

The scripts contain no conversion logic of their own: they run exactly the
code behind the app's File ▸ Import Simile model and File ▸ Export current
model as .pl. The opening comments of `src/export-simile.js` and
`src/import-simile.js` set out how the two formats correspond, such as each
stock or variable becoming a visible node plus a `function` node. The model
spec format is described in `help/model-file-reference.md`.

Repository: [github.com/robert-mue/simile](https://github.com/robert-mue/simile)
(public), folder
[`tools/engine`](https://github.com/robert-mue/simile/tree/main/tools/engine).

## Running them

From the top of a simile checkout:

```
node tools/engine/json2pl.js model.json model.pl
node tools/engine/json2pl.js model.json model.sml
node tools/engine/pl2json.js model.pl model.json
node tools/engine/pl2json.js model.sml model.json
```

- **`json2pl.js`** writes a `.sml` when the output's name ends `.sml`: the
  model plus the two other parts SimiLive needs to build it (the package
  description and the run settings: run length, logging interval and time
  step, taken from the model spec). A model the exporter cannot convert
  faithfully is refused, with a message naming the elements to fix.
- **`pl2json.js`** finds a `.sml` file's model part by its content (the part
  starting `source(program=`). Anything it could not carry across exactly
  (names it changed, things it inferred or ignored) is listed, as the app's
  import report lists it. The model spec's id is the input's file name.
- **Either script** takes `-` as the output name to write to standard
  output. Messages go to standard error. The exit status is 0 on success, 1
  for a file that cannot be converted or is not a model, and 2 for wrong
  arguments.

## What they need

- **Node.js.** They were run with Node 24; no other version has been tried.
  They read and write files only: no network, no browser.
- **A simile checkout.** The scripts load the app's own files by their paths
  in the repository (the two converters, the diagram model, the schema and
  the equation grammar), so they must stay inside one. From elsewhere, give
  the full path: `node <simile>/tools/engine/json2pl.js in.json out.pl`.

To add import and export to original Simile, there are two ways:

1. **Call the scripts from Simile** as external commands. This is the
   quickest way, and it keeps in step with the app's converters as they
   improve.
2. **Rewrite the conversion in Prolog or Tcl**, using the opening comments
   of the two converter files as the specification, and the scripts to
   check the results against. This is more work, but needs no Node.

## How they were checked

The 72 reference models in `reference/catalogue/` were taken from `.pl` to
model spec, back to `.pl`, and to a model spec again. 65 came back as the
same model. In 21 of those, diagram positions moved by at most 0.001,
because the exporter rounds them.

The other 7 are refused by the exporter, as they are by the app's own
round-trip test (`test/roundtrip.html`): `johadP`, `prime`,
`test02_1submodel_1`, `test02_1submodel_2`, `test02_1submodel_3`,
`Molusc_june06` and `TestJarvisStomataModel_V4_P`. Its messages name the
elements it cannot convert faithfully, such as a value arriving as an array
where the equation expects a single value.

The example models in `examples/models/` and three larger ones (up to
Earth4All, with 1,074 nodes) also converted to Prolog and back with the same
numbers of nodes and arcs. On the trees page model, `json2pl.js` and the
older `export-pl.js` give identical Prolog. More detail is in
`tools/engine/README.md`.

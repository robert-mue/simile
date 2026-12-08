#!/usr/bin/env node
// Simile Prolog (.pl, or a .sml, whose model part is found by content) to a
// model spec (.json, help/model-file-reference.md), with the app's own importer
// (src/import-simile.js): the same as File > Import Simile model, then saving
// the model. For original Simile's import/export, or anything else that wants
// the conversion without the browser. Needs Node.js; reads and writes files only.
//
//   node tools/engine/pl2json.js model.pl model.json
//   node tools/engine/pl2json.js model.sml model.json
//   node tools/engine/pl2json.js model.pl -              (JSON to standard output)
//
// The model spec's id is the input's file name (as the app names an import).
// What the importer could not carry across is listed on standard error, as the
// app's import report lists it; a file it cannot read at all is exit status 1.
'use strict';
const fs = require('fs'), path = require('path');
const [inFile, outFile] = process.argv.slice(2);
if (!inFile || !outFile) {
  console.error('usage: pl2json.js <in .pl | in .sml> <out .json | ->');
  process.exit(2);
}
const Sienna = require('./load-converters')();

let r, input;
try {
  input = fs.readFileSync(inFile, 'utf8');
  r = Sienna.importSimile.read(input);
} catch (e) {
  console.error('could not read ' + inFile + ': ' + (e && e.message ? e.message : e));
  process.exit(1);
}
// The importer makes an empty model of any text at all; a file with nothing in
// it and no `source(program=…)` clause, which every Simile file starts with, is
// not a Simile model, and saying so beats writing an empty one.
if (!r.stats.nodes && !/source\(program=/.test(input)) {
  console.error(inFile + ' is not a Simile model (no source(program=...) clause, no nodes)');
  process.exit(1);
}
const model = r.model;
// The id as the app gives an import one (main.js, idFromFilename).
model.id = path.basename(inFile).replace(/\.(pl|sml)$/i, '').replace(/[^A-Za-z0-9_-]+/g, '-')
  .replace(/^-+|-+$/g, '').toLowerCase() || 'imported';

const text = JSON.stringify(model, null, 1) + '\n';
if (outFile === '-') process.stdout.write(text);
else {
  fs.writeFileSync(outFile, text);
  const s = r.stats;
  console.error(inFile + ' -> ' + outFile + ': ' + s.nodes + ' nodes, ' + s.arcs + ' arcs, '
    + s.submodels + ' submodels');
}
(r.notes || []).forEach(function (n) {
  console.error('  ' + n.kind + ': ' + n.text);
});

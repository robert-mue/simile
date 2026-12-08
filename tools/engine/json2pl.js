#!/usr/bin/env node
// A model spec (.json, help/model-file-reference.md) to Simile Prolog, with the
// app's own exporter (src/export-simile.js): .pl, or for an output named .sml
// the MIME-wrapped form the app uploads to SimiLive, with the model spec's run
// settings. For original Simile's import/export, or anything else that wants
// the conversion without the browser. Needs Node.js; reads and writes files only.
//
//   node tools/engine/json2pl.js model.json model.pl
//   node tools/engine/json2pl.js model.json model.sml
//   node tools/engine/json2pl.js model.json -            (Prolog to standard output)
//
// A model the exporter cannot convert faithfully is refused, with its message
// (it names the elements to fix), and exit status 1.
'use strict';
const fs = require('fs');
const [inFile, outFile] = process.argv.slice(2);
if (!inFile || !outFile) {
  console.error('usage: json2pl.js <model spec .json> <out .pl | out .sml | ->');
  process.exit(2);
}
const Sienna = require('./load-converters')();

let model;
try {
  model = JSON.parse(fs.readFileSync(inFile, 'utf8'));
} catch (e) {
  console.error('could not read ' + inFile + ' as JSON: ' + e.message);
  process.exit(1);
}
if (!model || typeof model !== 'object' || !model.nodes) {
  console.error(inFile + ' is not a model spec (no "nodes")');
  process.exit(1);
}
Sienna.Diagram.migrate(model);           // an older format, as the app does on opening

// .sml run settings from the model spec's presentation.run, as the app's run
// control would send them (help/model-file-reference.md section 9).
function runSettings(m) {
  const r = (m.presentation && m.presentation.run) || {};
  const s = {};
  if (r.runLength != null) s.execTime = r.runLength;
  if (r.logEach != null) s.displayInt = r.logEach;
  if (r.timeStep != null) s.phaseList = r.timeStep;
  return s;
}

let text;
try {
  text = /\.sml$/i.test(outFile) ? Sienna.exportSimile.sml(model, runSettings(model))
    : Sienna.exportSimile.prolog(model);
} catch (e) {
  console.error('not converted: ' + (e && e.message ? e.message : e));
  process.exit(1);
}
if (outFile === '-') process.stdout.write(text);
else {
  fs.writeFileSync(outFile, text);
  console.error((model.name || model.id || inFile) + ' -> ' + outFile);
}

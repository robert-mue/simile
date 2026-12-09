// Load the app's Simile converters into Node, outside the browser: the files
// src/export-simile.js and src/import-simile.js need, in dependency order.
// Shared by json2pl.js and pl2json.js. Returns the app's `Sienna` object, with
// Sienna.exportSimile, Sienna.importSimile and Sienna.Diagram on it.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');

const ROOT = path.resolve(__dirname, '../..');
const FILES = ['vendor/peggy.min.js', 'src/schema/simile-v1.js', 'src/diagram.js',
  'src/equation-grammar.js', 'src/equation.js', 'src/equation-check.js',
  'src/export-simile.js', 'src/import-simile.js'];

module.exports = function loadConverters() {
  const ctx = { console: console, TextEncoder: TextEncoder, TextDecoder: TextDecoder, btoa: btoa, atob: atob };
  ctx.window = ctx;
  ctx.Sienna = {};
  vm.createContext(ctx);
  for (const f of FILES) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  }
  return ctx.Sienna;
};

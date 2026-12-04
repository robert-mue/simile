/**
 * Cell map: an ADDED display widget for simile (Widgets ▸ Add a widget…).
 *
 * Shows one variable of a fixed-membership submodel whose instances are the
 * cells of a grid, each instance carrying its own `row` and `col` attributes
 * (variables of the submodel). Each cell is drawn at (row, col) in a shade of
 * colour for its value; row 1 is the top. Values are kept for every logged
 * time, so after a run the slider scrubs back through it.
 *
 * Written 2026-12-03 by Claude, from simile's widget guide (help/widgets.html)
 * and the instructions for an AI assistant (src/widget-brief-simile.js),
 * for the InVEST Coastal Blue Carbon model (sim84_coastal_blue_carbon.json),
 * whose `cell` submodel has 1350 instances with `row` and `col`. That model is
 * not in this repo; to try the widget, open examples/patterns/grid-of-cells.
 *
 * Uses only Simulation.forWidget (WIDGET_API 1): reads the run, never drives it.
 */
Sienna.widget({
  name: 'cellMap',
  label: 'Cell map (row × col)',
  title: 'Cell map',
  notes: 'Draws a variable of a grid of cells — a fixed-membership submodel whose instances have row and col variables — as a map of colour shades, updated as the model runs, with a slider to scrub back through the run.',
  author: 'Claude, for Robert Muetzelfeldt',
  version: '1.0',
  contract: 1,
  role: 'display',
  options: { submodel: '', variable: '', row: '', col: '', scheme: 'greens', range: 'run', min: '', max: '' },
  widget: {
    options: { submodel: '', variable: '', row: '', col: '', scheme: 'greens', range: 'run', min: '', max: '' },

    _SCHEMES: {
      greens: ['#f7fcf5', '#c7e9c0', '#74c476', '#238b45', '#00441b'],
      blues: ['#f7fbff', '#c6dbef', '#6baed6', '#2171b5', '#08306b'],
      viridis: ['#440154', '#3b528b', '#21918c', '#5ec962', '#fde725'],
      heat: ['#ffffcc', '#fed976', '#fd8d3c', '#e31a1c', '#800026'],
      diverging: ['#b2182b', '#ef8a62', '#f7f7f7', '#67a9cf', '#2166ac'],
    },
    _CATEGORIES: ['#9bbf6a', '#2e6b3a', '#5fa3a0', '#d8cfa6', '#c9e3f2', '#c98f5a', '#8a8a8a',
      '#e377c2', '#bcbd22', '#17becf', '#ff7f0e', '#9467bd'],

    _create: function () {
      var self = this;
      this._sim = Sienna.Simulation.forWidget(this._ref());
      this._owner = (this._panelId() || 'w' + Math.random().toString(36).slice(2)) + ':cellMap:';
      this._frames = [];          // [{ time, values: Float64Array }]
      this._rows = null; this._cols = null;
      this._runMin = Infinity; this._runMax = -Infinity;
      this._shown = -1;           // index in _frames, -1 = follow the latest
      this._addStyle();
      this.element.addClass('cellMap-root');

      var bar = $('<div class="slx-chrome cellMap-bar">').appendTo(this.element);
      this._pickSub = $('<select title="Submodel (the grid of cells)">').appendTo(bar);
      this._pickVar = $('<select title="Variable to show">').appendTo(bar);
      this._pickScheme = $('<select title="Colours">').appendTo(bar);
      Object.keys(this._SCHEMES).forEach(function (k) { $('<option>').val(k).text(k).appendTo(self._pickScheme); });
      $('<option>').val('categories').text('categories').appendTo(this._pickScheme);
      this._pickRange = $('<select title="Colour range">').appendTo(bar);
      [['run', 'range: whole run'], ['frame', 'range: this time'], ['fixed', 'range: fixed']].forEach(function (o) {
        $('<option>').val(o[0]).text(o[1]).appendTo(self._pickRange);
      });
      this._minBox = $('<input type="number" step="any" placeholder="min" class="cellMap-num">').appendTo(bar);
      this._maxBox = $('<input type="number" step="any" placeholder="max" class="cellMap-num">').appendTo(bar);
      var bar2 = $('<div class="slx-chrome cellMap-bar">').appendTo(this.element);
      $('<span class="cellMap-small">row</span>').appendTo(bar2);
      this._pickRow = $('<select title="Variable holding each cell\'s row">').appendTo(bar2);
      $('<span class="cellMap-small">col</span>').appendTo(bar2);
      this._pickCol = $('<select title="Variable holding each cell\'s column">').appendTo(bar2);
      this._slider = $('<input type="range" min="0" max="0" value="0" class="cellMap-slider" title="Scrub through the run">').appendTo(bar2);
      this._timeLabel = $('<span class="cellMap-time">').appendTo(bar2);

      this._body = $('<div class="cellMap-body">').appendTo(this.element);
      this._canvas = $('<canvas class="cellMap-canvas">').appendTo(this._body)[0];
      this._legend = $('<div class="cellMap-legend">').appendTo(this._body);
      this._msg = $('<div class="cellMap-msg">').appendTo(this._body);
      this._tip = $('<div class="cellMap-tip">').appendTo(this._body).hide();
      this._off2 = document.createElement('canvas');

      this._pickScheme.val(this.options.scheme);
      this._pickRange.val(this.options.range);
      this._minBox.val(this.options.min); this._maxBox.val(this.options.max);

      this._pickSub.on('change', function () { self.options.submodel = this.value; self.options.variable = ''; self.options.row = ''; self.options.col = ''; self._fillPickers(); self._bind(); });
      this._pickVar.on('change', function () { self.options.variable = self._labelOf(this.value); self._clearHistory(); self._bind(); });
      this._pickRow.on('change', function () { self.options.row = self._labelOf(this.value); self._bind(); });
      this._pickCol.on('change', function () { self.options.col = self._labelOf(this.value); self._bind(); });
      this._pickScheme.on('change', function () { self.options.scheme = this.value; self._draw(); });
      this._pickRange.on('change', function () { self.options.range = this.value; self._showRangeBoxes(); self._draw(); });
      this._minBox.on('input', function () { self.options.min = this.value; self._draw(); });
      this._maxBox.on('input', function () { self.options.max = this.value; self._draw(); });
      this._slider.on('input', function () {
        var i = +this.value;
        self._shown = (i >= self._frames.length - 1) ? -1 : i;
        self._draw();
      });
      $(this._canvas).on('mousemove', function (ev) { self._hover(ev); }).on('mouseleave', function () { self._tip.hide(); });

      this._off = this._sim.subscribe(function (e) { self._onEvent(e); });
      this._watchPanelResize(function () { self._draw(); });
      this._showRangeBoxes();
      this._sync();
    },

    _destroy: function () {
      this._off();
      ['value', 'row', 'col'].forEach(function (k) { this._sim.removeTarget(this._owner + k); }, this);
      this.element.removeClass('cellMap-root').empty();
    },

    state: function () {
      var o = this.options;
      return { submodel: o.submodel, variable: o.variable, row: o.row, col: o.col, scheme: o.scheme, range: o.range, min: o.min, max: o.max };
    },

    // ------------------------------------------------------------ choosing what to show

    _subOf: function (label) { var i = label.lastIndexOf('/'); return i < 0 ? '' : label.slice(0, i); },
    _nameOf: function (label) { return label.slice(label.lastIndexOf('/') + 1); },
    _labelOf: function (id) { var c = (this._list || []).find(function (x) { return x.id === id; }); return c ? c.label : ''; },
    _idOf: function (label) { var c = (this._list || []).find(function (x) { return x.label === label; }); return c ? c.id : null; },

    _sync: function () {
      this._list = this._sim.base ? this._sim.memberComponents() : [];
      var subs = {};
      var self = this;
      this._list.forEach(function (c) { subs[self._subOf(c.label)] = true; });
      this._subs = Object.keys(subs).sort();
      // default: a submodel that has both row and col
      if (!this.options.submodel || !subs[this.options.submodel]) {
        var withGrid = this._subs.filter(function (s) {
          return self._idOf(s + '/row') && (self._idOf(s + '/col') || self._idOf(s + '/column'));
        });
        this.options.submodel = withGrid[0] || this._subs[0] || '';
      }
      this._pickSub.empty();
      if (!this._subs.length) $('<option>').val('').text('(no model loaded)').appendTo(this._pickSub);
      this._subs.forEach(function (s) { $('<option>').val(s).text(s).appendTo(self._pickSub); });
      this._pickSub.val(this.options.submodel);
      this._fillPickers();
      this._bind();
    },

    _fillPickers: function () {
      var self = this, sub = this.options.submodel;
      var inSub = this._list.filter(function (c) { return self._subOf(c.label) === sub; })
        .sort(function (a, b) { return a.label.localeCompare(b.label); });
      var fill = function ($s, chosen, guess, blank) {
        $s.empty();
        $('<option>').val('').text(blank).appendTo($s);
        inSub.forEach(function (c) { $('<option>').val(c.id).text(self._nameOf(c.label)).appendTo($s); });
        var pick = inSub.find(function (c) { return c.label === chosen; });
        for (var gi = 0; !pick && gi < guess.length; gi++) {
          pick = inSub.find(function (c) { return self._nameOf(c.label).toLowerCase() === guess[gi]; });
        }
        $s.val(pick ? pick.id : '');
        return pick ? pick.label : '';
      };
      this.options.row = fill(this._pickRow, this.options.row, ['row'], 'choose…');
      this.options.col = fill(this._pickCol, this.options.col, ['col', 'column'], 'choose…');
      var others = inSub.filter(function (c) { return c.label !== self.options.row && c.label !== self.options.col; });
      this.options.variable = fill(this._pickVar, this.options.variable, this._preferred(others), 'variable…');
    },

    /** Names to try first for the shown variable: one starting "total", then
     *  the stocks of the submodel (read from the model spec), then the first. */
    _preferred: function (others) {
      var self = this, names = others.map(function (c) { return self._nameOf(c.label).toLowerCase(); });
      var out = names.filter(function (n) { return n.indexOf('total') === 0; });
      var spec = this._model && this._model();
      if (spec && spec.nodes) {
        var subLabel = this._nameOf(this.options.submodel || '');
        Object.keys(spec.nodes).forEach(function (id) {
          var n = spec.nodes[id], sub = n.parent && spec.submodels && spec.submodels[n.parent];
          if (n.type === 'stock' && sub && sub.label === subLabel) out.push(String(n.label).toLowerCase());
        });
      }
      return out.concat(names.slice(0, 1));
    },

    _bind: function () {
      var self = this;
      var ids = { value: this._idOf(this.options.variable), row: this._idOf(this.options.row), col: this._idOf(this.options.col) };
      this._ids = ids;
      Object.keys(ids).forEach(function (k) {
        if (ids[k]) self._sim.addTarget(self._owner + k, ids[k]);
        else self._sim.removeTarget(self._owner + k);
      });
      var want = Object.keys(ids).map(function (k) { return ids[k]; }).filter(Boolean);
      if (want.length) {
        this._sim.query(want).then(function (v) { self._take(v, self._sim.time(), false); }, function () {});
      }
      this._draw();
    },

    // ------------------------------------------------------------ values

    _onEvent: function (e) {
      if (e.type === 'describe') { this._clearHistory(); this._sync(); }
      else if (e.type === 'data') this._take(e.values, e.time, e.reset);
      else if (e.type === 'status' && !this._sim.base) this._sync();
    },

    _clearHistory: function () {
      this._frames = []; this._shown = -1;
      this._runMin = Infinity; this._runMax = -Infinity;
    },

    _take: function (values, time, reset) {
      var ids = this._ids || {};
      if (reset) this._clearHistory();
      if (ids.row && Array.isArray(values[ids.row])) this._rows = values[ids.row].slice();
      if (ids.col && Array.isArray(values[ids.col])) this._cols = values[ids.col].slice();
      var v = ids.value ? values[ids.value] : null;
      if (Array.isArray(v)) {
        var a = Float64Array.from(v, function (x) { return (typeof x === 'number') ? x : NaN; });
        for (var i = 0; i < a.length; i++) {
          if (isFinite(a[i])) { if (a[i] < this._runMin) this._runMin = a[i]; if (a[i] > this._runMax) this._runMax = a[i]; }
        }
        var last = this._frames[this._frames.length - 1];
        if (last && last.time === time) last.values = a;
        else this._frames.push({ time: time, values: a });
      }
      this._draw();
    },

    // ------------------------------------------------------------ drawing

    _showRangeBoxes: function () {
      var fixed = this.options.range === 'fixed';
      this._minBox.toggle(fixed); this._maxBox.toggle(fixed);
    },

    _fit: function () {
      // The space is the panel's, measured with the canvas emptied, so a large
      // drawing never makes the panel's content taller than the panel.
      this._canvas.width = 0; this._canvas.height = 0;
      var used = 0;
      this.element.children('.cellMap-bar').each(function () { if ($(this).is(':visible')) used += $(this).outerHeight(true); });
      var avail = this.element.parent().height() || this.element.height();
      this._body.css('height', Math.max(0, avail - used) + 'px');
    },

    _ramp: function (stops, f) {
      f = Math.max(0, Math.min(1, f));
      var x = f * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(x)), t = x - i;
      var a = this._rgb(stops[i]), b = this._rgb(stops[i + 1]);
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    },
    _rgb: function (h) { return [parseInt(h.substr(1, 2), 16), parseInt(h.substr(3, 2), 16), parseInt(h.substr(5, 2), 16)]; },

    _range: function (vals) {
      var o = this.options, lo, hi;
      if (o.range === 'fixed' && o.min !== '' && o.max !== '') { lo = +o.min; hi = +o.max; }
      else if (o.range === 'frame') {
        lo = Infinity; hi = -Infinity;
        for (var i = 0; i < vals.length; i++) if (isFinite(vals[i])) { if (vals[i] < lo) lo = vals[i]; if (vals[i] > hi) hi = vals[i]; }
      } else { lo = this._runMin; hi = this._runMax; }
      if (!isFinite(lo) || !isFinite(hi)) { lo = 0; hi = 1; }
      if (o.scheme === 'diverging') { var m = Math.max(Math.abs(lo), Math.abs(hi)) || 1; lo = -m; hi = m; }
      if (hi === lo) hi = lo + 1;
      return [lo, hi];
    },

    /** Category k's colour: 1 takes the first, 2 the second … (0 the last). */
    _catIndex: function (k) { return (((k - 1) % 12) + 12) % 12; },

    _categorical: function (vals) {
      if (this.options.scheme === 'categories') return true;
      return false;
    },

    _draw: function () {
      this._fit();
      var c = this._canvas, ctx = c.getContext('2d');
      var W = Math.max(50, this._body.width() - 10), H = Math.max(50, this._body.height() - 46);
      var n = this._frames.length;
      this._slider.attr('max', Math.max(0, n - 1));
      var idx = this._shown < 0 ? n - 1 : Math.min(this._shown, n - 1);
      if (this._shown < 0) this._slider.val(Math.max(0, n - 1));
      var frame = n ? this._frames[idx] : null;
      var unit = this._sim.unitName && this._sim.unitName !== 'unit' ? ' ' + this._sim.unitName : '';
      this._timeLabel.text(frame ? 't = ' + frame.time + unit : '');

      var problem = !this._sim.base ? 'Run the model to see its cells.'
        : !this._ids || !this._ids.row || !this._ids.col ? 'Choose the variables holding each cell\'s row and col.'
        : !this._ids.value ? 'Choose a variable to show.'
        : !frame || !this._rows || !this._cols ? 'Run the model to see its cells.' : '';
      this._msg.text(problem).toggle(!!problem);
      if (problem) { c.width = 0; c.height = 0; this._legend.empty(); return; }

      var rows = this._rows, cols = this._cols, vals = frame.values;
      var r0 = Infinity, r1 = -Infinity, c0 = Infinity, c1 = -Infinity, i;
      for (i = 0; i < rows.length; i++) {
        if (rows[i] < r0) r0 = rows[i]; if (rows[i] > r1) r1 = rows[i];
        if (cols[i] < c0) c0 = cols[i]; if (cols[i] > c1) c1 = cols[i];
      }
      var nR = Math.round(r1 - r0) + 1, nC = Math.round(c1 - c0) + 1;
      var size = Math.max(1, Math.floor(Math.min(W / nC, H / nR)));
      this._geom = { r0: r0, c0: c0, nR: nR, nC: nC, size: size };

      var off = this._off2; off.width = nC; off.height = nR;
      var octx = off.getContext('2d'), img = octx.createImageData(nC, nR), d = img.data;
      for (i = 0; i < d.length; i += 4) { d[i] = 235; d[i + 1] = 235; d[i + 2] = 235; d[i + 3] = 255; }
      var cat = this._categorical(vals), rng = this._range(vals), stops = this._SCHEMES[this.options.scheme] || this._SCHEMES.greens;
      var catKeys = {};
      for (i = 0; i < vals.length && i < rows.length; i++) {
        var v = vals[i];
        if (!isFinite(v)) continue;
        var rgb;
        if (cat) { var k = Math.round(v); catKeys[k] = true; rgb = this._rgb(this._CATEGORIES[this._catIndex(k)]); }
        else rgb = this._ramp(stops, (v - rng[0]) / (rng[1] - rng[0]));
        var p = ((Math.round(rows[i] - r0)) * nC + Math.round(cols[i] - c0)) * 4;
        d[p] = rgb[0]; d[p + 1] = rgb[1]; d[p + 2] = rgb[2];
      }
      octx.putImageData(img, 0, 0);
      c.width = nC * size; c.height = nR * size;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(off, 0, 0, c.width, c.height);
      this._drawLegend(cat, rng, stops, Object.keys(catKeys).map(Number).sort(function (a, b) { return a - b; }));
    },

    _fmt: function (x) { return Math.abs(x) >= 1e7 || (Math.abs(x) < 1e-2 && x !== 0) ? x.toExponential(2) : (+x.toPrecision(4)).toLocaleString(); },

    _drawLegend: function (cat, rng, stops, keys) {
      var L = this._legend.empty(), self = this;
      if (cat) {
        keys.slice(0, 24).forEach(function (k) {
          $('<span class="cellMap-swatch">').css('background', self._CATEGORIES[self._catIndex(k)]).appendTo(L);
          $('<span class="cellMap-small">').text(k + '  ').appendTo(L);
        });
        return;
      }
      $('<span class="cellMap-small">').text(this._fmt(rng[0])).appendTo(L);
      var bar = $('<canvas class="cellMap-bar-legend" width="160" height="10">').appendTo(L)[0];
      var g = bar.getContext('2d');
      for (var x = 0; x < 160; x++) { var c = this._ramp(stops, x / 159); g.fillStyle = 'rgb(' + c.map(Math.round).join(',') + ')'; g.fillRect(x, 0, 1, 10); }
      $('<span class="cellMap-small">').text(this._fmt(rng[1])).appendTo(L);
      $('<span class="cellMap-small cellMap-varname">').text(this._nameOf(this.options.variable || '')).appendTo(L);
    },

    _hover: function (ev) {
      var g = this._geom, n = this._frames.length;
      if (!g || !n || !this._rows) return;
      var rect = this._canvas.getBoundingClientRect();
      var cc = Math.floor((ev.clientX - rect.left) / g.size) + g.c0, rr = Math.floor((ev.clientY - rect.top) / g.size) + g.r0;
      var frame = this._frames[this._shown < 0 ? n - 1 : this._shown];
      for (var i = 0; i < this._rows.length; i++) {
        if (Math.round(this._rows[i]) === rr && Math.round(this._cols[i]) === cc) {
          var bodyRect = this._body[0].getBoundingClientRect();
          this._tip.text('row ' + rr + ', col ' + cc + ' (instance ' + (i + 1) + '): ' + this._fmt(frame.values[i]))
            .css({ left: (ev.clientX - bodyRect.left + 12) + 'px', top: (ev.clientY - bodyRect.top + 12) + 'px' }).show();
          return;
        }
      }
      this._tip.hide();
    },

    _addStyle: function () {
      if (document.getElementById('cellMap-style')) return;
      $('<style id="cellMap-style">').text([
        '.cellMap-root { box-sizing: border-box; font-size: 12px; display: flex; flex-direction: column; height: 100%; overflow: hidden; }',
        '.cellMap-bar { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; padding: 3px 5px; border-bottom: 1px solid rgba(128,128,128,0.3); }',
        '.cellMap-bar select, .cellMap-bar input { font: inherit; }',
        '.cellMap-num { width: 70px; }',
        '.cellMap-slider { flex: 1; min-width: 80px; }',
        '.cellMap-time { min-width: 70px; text-align: right; font-variant-numeric: tabular-nums; }',
        '.cellMap-small { font-size: 11px; opacity: 0.8; }',
        '.cellMap-body { position: relative; overflow: hidden; padding: 5px; box-sizing: border-box; flex: 1 1 auto; min-height: 0; }',
        '.cellMap-canvas { display: block; image-rendering: pixelated; }',
        '.cellMap-legend { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; margin-top: 6px; }',
        '.cellMap-bar-legend { border: 1px solid rgba(128,128,128,0.5); }',
        '.cellMap-swatch { display: inline-block; width: 12px; height: 12px; border: 1px solid rgba(0,0,0,0.25); }',
        '.cellMap-varname { margin-left: 8px; font-weight: 600; opacity: 1; }',
        '.cellMap-msg { padding: 12px; opacity: 0.7; }',
        '.cellMap-tip { position: absolute; pointer-events: none; background: rgba(255,255,255,0.95); border: 1px solid #999; padding: 2px 6px; border-radius: 3px; white-space: nowrap; }',
      ].join('\n')).appendTo(document.head);
    },
  },
});

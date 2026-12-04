/**
 * Polygon map: an ADDED display widget for simile (Widgets ▸ Add a widget…).
 *
 * Shows one variable of a fixed-membership submodel of REGIONS (one instance
 * per region) as a map of polygons, each filled with a shade of colour for its
 * value. The polygons come from the model itself: a second fixed-membership
 * submodel of VERTICES, each instance with `x`, `y` and the number of the
 * region it belongs to (a variable whose name contains "region"); a region's
 * vertices are taken in instance order round its boundary. If the regions'
 * submodel is sized by an enumerated type, polygons are labelled with its
 * members' names. Values are kept for every logged time; the slider scrubs.
 *
 * Written 2026-12-03 by Claude, from simile's widget guide (help/widgets.html)
 * and the instructions for an AI assistant, for the InVEST Fisheries model
 * (sim11_invest_fisheries.json: submodels `subregion` and `boundary`). That
 * model is not in this repo; to try the widget, open
 * examples/patterns/polygon-geometry (submodels `region` and `vertex`).
 *
 * Uses only Simulation.forWidget (WIDGET_API 1) and reads the model spec for
 * enumerated-type names: reads the run, never drives it.
 */
Sienna.widget({
  name: 'polygonMap',
  label: 'Polygon map (regions)',
  title: 'Polygon map',
  notes: 'Draws a variable of a submodel of regions as coloured polygons. The polygons are read from a submodel of vertices (x, y and the region each belongs to) in the same model. Updated as the model runs, with a slider to scrub back through the run.',
  author: 'Claude, for Robert Muetzelfeldt',
  version: '1.0',
  contract: 1,
  role: 'display',
  options: { regions: '', variable: '', vertices: '', x: '', y: '', owner: '', scheme: 'blues', range: 'run', min: '', max: '', labels: true },
  widget: {
    options: { regions: '', variable: '', vertices: '', x: '', y: '', owner: '', scheme: 'blues', range: 'run', min: '', max: '', labels: true },

    _SCHEMES: {
      blues: ['#f7fbff', '#c6dbef', '#6baed6', '#2171b5', '#08306b'],
      greens: ['#f7fcf5', '#c7e9c0', '#74c476', '#238b45', '#00441b'],
      viridis: ['#440154', '#3b528b', '#21918c', '#5ec962', '#fde725'],
      heat: ['#ffffcc', '#fed976', '#fd8d3c', '#e31a1c', '#800026'],
      diverging: ['#b2182b', '#ef8a62', '#f7f7f7', '#67a9cf', '#2166ac'],
    },

    _create: function () {
      var self = this;
      this._sim = Sienna.Simulation.forWidget(this._ref());
      this._owner = (this._panelId() || 'w' + Math.random().toString(36).slice(2)) + ':polygonMap:';
      this._frames = []; this._shown = -1;
      this._runMin = Infinity; this._runMax = -Infinity;
      this._geo = { x: null, y: null, owner: null };
      this._addStyle();
      this.element.addClass('polygonMap-root');

      var bar = $('<div class="slx-chrome polygonMap-bar">').appendTo(this.element);
      this._pickRegions = $('<select title="Submodel of regions">').appendTo(bar);
      this._pickVar = $('<select title="Variable to show">').appendTo(bar);
      this._pickScheme = $('<select title="Colours">').appendTo(bar);
      Object.keys(this._SCHEMES).forEach(function (k) { $('<option>').val(k).text(k).appendTo(self._pickScheme); });
      this._pickRange = $('<select title="Colour range">').appendTo(bar);
      [['run', 'range: whole run'], ['frame', 'range: this time'], ['fixed', 'range: fixed']].forEach(function (o) {
        $('<option>').val(o[0]).text(o[1]).appendTo(self._pickRange);
      });
      this._minBox = $('<input type="number" step="any" placeholder="min" class="polygonMap-num">').appendTo(bar);
      this._maxBox = $('<input type="number" step="any" placeholder="max" class="polygonMap-num">').appendTo(bar);
      this._labelBox = $('<label class="polygonMap-small"><input type="checkbox"> labels</label>').appendTo(bar);

      var bar2 = $('<div class="slx-chrome polygonMap-bar">').appendTo(this.element);
      $('<span class="polygonMap-small">polygons from</span>').appendTo(bar2);
      this._pickVerts = $('<select title="Submodel of polygon vertices">').appendTo(bar2);
      this._slider = $('<input type="range" min="0" max="0" value="0" class="polygonMap-slider" title="Scrub through the run">').appendTo(bar2);
      this._timeLabel = $('<span class="polygonMap-time">').appendTo(bar2);

      this._body = $('<div class="polygonMap-body">').appendTo(this.element);
      this._legend = $('<div class="polygonMap-legend">').appendTo(this._body);
      this._svgWrap = $('<div class="polygonMap-svg">').appendTo(this._body);
      this._msg = $('<div class="polygonMap-msg">').appendTo(this._body);
      this._tip = $('<div class="polygonMap-tip">').appendTo(this._body).hide();

      this._pickScheme.val(this.options.scheme);
      this._pickRange.val(this.options.range);
      this._minBox.val(this.options.min); this._maxBox.val(this.options.max);
      this._labelBox.find('input').prop('checked', this.options.labels !== false);

      this._pickRegions.on('change', function () { self.options.regions = this.value; self.options.variable = ''; self._fillVar(); self._clearHistory(); self._bind(); });
      this._pickVar.on('change', function () { self.options.variable = self._labelOf(this.value); self._clearHistory(); self._bind(); });
      this._pickVerts.on('change', function () { self.options.vertices = this.value; self.options.x = self.options.y = self.options.owner = ''; self._fillGeo(); self._bind(); });
      this._pickScheme.on('change', function () { self.options.scheme = this.value; self._draw(); });
      this._pickRange.on('change', function () { self.options.range = this.value; self._showRangeBoxes(); self._draw(); });
      this._minBox.on('input', function () { self.options.min = this.value; self._draw(); });
      this._maxBox.on('input', function () { self.options.max = this.value; self._draw(); });
      this._labelBox.find('input').on('change', function () { self.options.labels = this.checked; self._draw(); });
      this._slider.on('input', function () {
        var i = +this.value;
        self._shown = (i >= self._frames.length - 1) ? -1 : i;
        self._draw();
      });

      this._off = this._sim.subscribe(function (e) { self._onEvent(e); });
      this._watchPanelResize(function () { self._draw(); });
      this._showRangeBoxes();
      this._sync();
    },

    _destroy: function () {
      this._off();
      ['value', 'x', 'y', 'owner'].forEach(function (k) { this._sim.removeTarget(this._owner + k); }, this);
      this.element.removeClass('polygonMap-root').empty();
    },

    state: function () {
      var o = this.options;
      return { regions: o.regions, variable: o.variable, vertices: o.vertices, x: o.x, y: o.y, owner: o.owner,
        scheme: o.scheme, range: o.range, min: o.min, max: o.max, labels: o.labels };
    },

    // ------------------------------------------------------------ choosing

    _subOf: function (label) { var i = label.lastIndexOf('/'); return i < 0 ? '' : label.slice(0, i); },
    _nameOf: function (label) { return label.slice(label.lastIndexOf('/') + 1); },
    _labelOf: function (id) { var c = (this._list || []).find(function (x) { return x.id === id; }); return c ? c.label : ''; },
    _idOf: function (label) { var c = (this._list || []).find(function (x) { return x.label === label; }); return c ? c.id : null; },
    _inSub: function (sub) {
      var self = this;
      return (this._list || []).filter(function (c) { return self._subOf(c.label) === sub; })
        .sort(function (a, b) { return a.label.localeCompare(b.label); });
    },
    _find: function (sub, test) {
      var self = this;
      return this._inSub(sub).find(function (c) { return test(self._nameOf(c.label).toLowerCase()); });
    },
    _isVertexSub: function (sub) {
      return !!(this._find(sub, function (n) { return n === 'x'; }) && this._find(sub, function (n) { return n === 'y'; }) &&
        this._find(sub, function (n) { return n.indexOf('region') >= 0 || n.indexOf('polygon') >= 0; }));
    },

    _sync: function () {
      var self = this;
      this._list = this._sim.base ? this._sim.memberComponents() : [];
      var subs = {};
      this._list.forEach(function (c) { subs[self._subOf(c.label)] = true; });
      this._subs = Object.keys(subs).sort();
      var vertexSubs = this._subs.filter(function (s) { return self._isVertexSub(s); });
      if (!subs[this.options.vertices]) this.options.vertices = vertexSubs[0] || '';
      if (!subs[this.options.regions]) {
        // regions: a submodel whose size is an enumerated type, else the first that is not the vertices
        var enumSub = this._subs.find(function (s) { return self._enumMembers(s) && s !== self.options.vertices; });
        this.options.regions = enumSub || this._subs.find(function (s) { return vertexSubs.indexOf(s) < 0; }) || '';
      }
      var fill = function ($s, list, chosen) {
        $s.empty();
        if (!list.length) $('<option>').val('').text('(no model loaded)').appendTo($s);
        list.forEach(function (s) { $('<option>').val(s).text(s).appendTo($s); });
        $s.val(chosen);
      };
      fill(this._pickRegions, this._subs, this.options.regions);
      fill(this._pickVerts, this._subs, this.options.vertices);
      this._fillVar(); this._fillGeo();
      this._bind();
    },

    _fillVar: function () {
      var self = this, list = this._inSub(this.options.regions);
      this._pickVar.empty();
      $('<option>').val('').text('variable…').appendTo(this._pickVar);
      list.forEach(function (c) { $('<option>').val(c.id).text(self._nameOf(c.label)).appendTo(self._pickVar); });
      var pick = list.find(function (c) { return c.label === self.options.variable; }) ||
                 list.find(function (c) { return self._nameOf(c.label).toLowerCase() === 'harvest'; }) ||
                 list.find(function (c) { return !/(^|_)id$/.test(self._nameOf(c.label).toLowerCase()); }) || list[0];
      this._pickVar.val(pick ? pick.id : '');
      this.options.variable = pick ? pick.label : '';
    },

    _fillGeo: function () {
      var s = this.options.vertices;
      var x = this._find(s, function (n) { return n === 'x'; }), y = this._find(s, function (n) { return n === 'y'; });
      var o = this._find(s, function (n) { return n.indexOf('region') >= 0 || n.indexOf('polygon') >= 0; });
      this.options.x = x ? x.label : ''; this.options.y = y ? y.label : ''; this.options.owner = o ? o.label : '';
    },

    /** Member names if the submodel's size is an enumerated type (read from the model spec). */
    _enumMembers: function (subPath) {
      var spec = this._model && this._model();
      if (!spec || !spec.submodels) return null;
      var label = this._nameOf(subPath || '');
      var sid = Object.keys(spec.submodels).find(function (k) { return spec.submodels[k].label === label; });
      var dims = sid && spec.submodels[sid].props ? String(spec.submodels[sid].props.dimensions || '').trim() : '';
      if (!dims || /^[0-9,\s]+$/.test(dims)) return null;
      var text = [(spec.props || {}).enumTypes, (spec.submodels[sid].props || {}).enumTypes].filter(Boolean).join('\n');
      var line = text.split('\n').find(function (l) { return l.split(':')[0].trim() === dims; });
      return line ? line.split(':')[1].split(',').map(function (t) { return t.trim(); }) : null;
    },

    _bind: function () {
      var self = this;
      var ids = { value: this._idOf(this.options.variable), x: this._idOf(this.options.x),
                  y: this._idOf(this.options.y), owner: this._idOf(this.options.owner) };
      this._ids = ids;
      Object.keys(ids).forEach(function (k) {
        if (ids[k]) self._sim.addTarget(self._owner + k, ids[k]); else self._sim.removeTarget(self._owner + k);
      });
      var want = Object.keys(ids).map(function (k) { return ids[k]; }).filter(Boolean);
      if (want.length) this._sim.query(want).then(function (v) { self._take(v, self._sim.time(), false); }, function () {});
      this._names = this._enumMembers(this.options.regions);
      this._draw();
    },

    // ------------------------------------------------------------ values

    _onEvent: function (e) {
      if (e.type === 'describe') { this._clearHistory(); this._sync(); }
      else if (e.type === 'data') this._take(e.values, e.time, e.reset);
      else if (e.type === 'status' && !this._sim.base) this._sync();
    },

    _clearHistory: function () { this._frames = []; this._shown = -1; this._runMin = Infinity; this._runMax = -Infinity; },

    _take: function (values, time, reset) {
      var ids = this._ids || {};
      if (reset) this._clearHistory();
      ['x', 'y', 'owner'].forEach(function (k) {
        if (ids[k] && Array.isArray(values[ids[k]])) this._geo[k] = values[ids[k]].slice();
      }, this);
      var v = ids.value ? values[ids.value] : null;
      if (Array.isArray(v)) {
        var a = v.map(function (x) { return (typeof x === 'number') ? x : NaN; });
        a.forEach(function (x) { if (isFinite(x)) { if (x < this._runMin) this._runMin = x; if (x > this._runMax) this._runMax = x; } }, this);
        var last = this._frames[this._frames.length - 1];
        if (last && last.time === time) last.values = a; else this._frames.push({ time: time, values: a });
      }
      this._draw();
    },

    // ------------------------------------------------------------ drawing

    _showRangeBoxes: function () { var f = this.options.range === 'fixed'; this._minBox.toggle(f); this._maxBox.toggle(f); },

    _fit: function () {
      this._svgWrap.empty();
      var used = 0;
      this.element.children('.polygonMap-bar').each(function () { if ($(this).is(':visible')) used += $(this).outerHeight(true); });
      var avail = this.element.parent().height() || this.element.height();
      this._body.css('height', Math.max(0, avail - used) + 'px');
    },

    _rgb: function (h) { return [parseInt(h.substr(1, 2), 16), parseInt(h.substr(3, 2), 16), parseInt(h.substr(5, 2), 16)]; },
    _ramp: function (stops, f) {
      f = Math.max(0, Math.min(1, f));
      var x = f * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(x)), t = x - i;
      var a = this._rgb(stops[i]), b = this._rgb(stops[i + 1]);
      return 'rgb(' + [0, 1, 2].map(function (k) { return Math.round(a[k] + (b[k] - a[k]) * t); }).join(',') + ')';
    },
    _dark: function (stops, f) { var c = this._ramp(stops, f).match(/\d+/g).map(Number); return 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2] < 128; },
    _range: function (vals) {
      var o = this.options, lo, hi;
      if (o.range === 'fixed' && o.min !== '' && o.max !== '') { lo = +o.min; hi = +o.max; }
      else if (o.range === 'frame') { var f = vals.filter(isFinite); lo = Math.min.apply(null, f); hi = Math.max.apply(null, f); }
      else { lo = this._runMin; hi = this._runMax; }
      if (!isFinite(lo) || !isFinite(hi)) { lo = 0; hi = 1; }
      if (o.scheme === 'diverging') { var m = Math.max(Math.abs(lo), Math.abs(hi)) || 1; lo = -m; hi = m; }
      if (hi === lo) hi = lo + 1;
      return [lo, hi];
    },
    _fmt: function (x) { return !isFinite(x) ? '–' : Math.abs(x) >= 1e7 || (Math.abs(x) < 1e-2 && x !== 0) ? x.toExponential(2) : (+x.toPrecision(4)).toLocaleString(); },

    _polygons: function () {
      var g = this._geo, polys = {};
      if (!g.x || !g.y || !g.owner) return null;
      for (var i = 0; i < g.x.length; i++) {
        var r = Math.round(g.owner[i]);
        (polys[r] = polys[r] || []).push([g.x[i], g.y[i]]);
      }
      return polys;
    },

    _centroid: function (pts) {
      var a = 0, cx = 0, cy = 0;
      for (var i = 0; i < pts.length; i++) {
        var p = pts[i], q = pts[(i + 1) % pts.length], k = p[0] * q[1] - q[0] * p[1];
        a += k; cx += (p[0] + q[0]) * k; cy += (p[1] + q[1]) * k;
      }
      if (Math.abs(a) < 1e-12) return pts[0];
      return [cx / (3 * a), cy / (3 * a)];
    },

    _draw: function () {
      var self = this;
      this._fit();
      var n = this._frames.length;
      this._slider.attr('max', Math.max(0, n - 1));
      var idx = this._shown < 0 ? n - 1 : Math.min(this._shown, n - 1);
      if (this._shown < 0) this._slider.val(Math.max(0, n - 1));
      var frame = n ? this._frames[idx] : null;
      var unit = this._sim.unitName && this._sim.unitName !== 'unit' ? ' ' + this._sim.unitName : '';
      this._timeLabel.text(frame ? 't = ' + frame.time + unit : '');
      var polys = this._polygons();
      var problem = !this._sim.base ? 'Run the model to see its regions.'
        : !polys ? 'Choose the submodel holding the polygons\' vertices (x, y and a region number).'
        : !this._ids.value ? 'Choose a variable to show.'
        : !frame ? 'Run the model to see its regions.' : '';
      this._msg.text(problem).toggle(!!problem);
      if (problem) { this._legend.empty(); return; }

      if (!this._legend.children().length) this._legend.html('<span class="polygonMap-small">&nbsp;</span>');
      var W = Math.max(60, this._body.width() - 10), H = Math.max(60, this._body.height() - this._legend.outerHeight(true) - 34);
      var x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      Object.keys(polys).forEach(function (r) { polys[r].forEach(function (p) {
        x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }); });
      var s = Math.min(W / ((x1 - x0) || 1), H / ((y1 - y0) || 1));
      var sx = function (x) { return (x - x0) * s + 1; }, sy = function (y) { return (y1 - y) * s + 1; };   // y up
      var NS = 'http://www.w3.org/2000/svg';
      var svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('width', Math.ceil((x1 - x0) * s + 2)); svg.setAttribute('height', Math.ceil((y1 - y0) * s + 2));
      var vals = frame.values, rng = this._range(vals), stops = this._SCHEMES[this.options.scheme] || this._SCHEMES.blues;
      var labels = [];
      Object.keys(polys).map(Number).sort(function (a, b) { return a - b; }).forEach(function (r) {
        var pts = polys[r], v = vals[r - 1], f = (v - rng[0]) / (rng[1] - rng[0]);
        var el = document.createElementNS(NS, 'polygon');
        el.setAttribute('points', pts.map(function (p) { return sx(p[0]).toFixed(1) + ',' + sy(p[1]).toFixed(1); }).join(' '));
        el.setAttribute('fill', isFinite(v) ? self._ramp(stops, f) : '#e6e6e6');
        el.setAttribute('stroke', '#ffffff'); el.setAttribute('stroke-width', '1.5');
        var name = self._names && self._names[r - 1] ? self._names[r - 1] : 'region ' + r;
        el.addEventListener('mousemove', function (ev) {
          var b = self._body[0].getBoundingClientRect();
          self._tip.text(name + ': ' + self._fmt(v)).css({ left: (ev.clientX - b.left + 12) + 'px', top: (ev.clientY - b.top + 12) + 'px' }).show();
        });
        el.addEventListener('mouseleave', function () { self._tip.hide(); });
        svg.appendChild(el);
        var c = self._centroid(pts);
        labels.push({ x: sx(c[0]), y: sy(c[1]), name: name, v: v, dark: isFinite(v) && self._dark(stops, f) });
      });
      if (this.options.labels !== false) labels.forEach(function (L) {
        [[L.name, -3, 600], [self._fmt(L.v), 11, 400]].forEach(function (t) {
          var e = document.createElementNS(NS, 'text');
          e.setAttribute('x', L.x); e.setAttribute('y', L.y + t[1]); e.setAttribute('text-anchor', 'middle');
          e.setAttribute('font-size', '11'); e.setAttribute('font-weight', t[2]);
          e.setAttribute('fill', L.dark ? '#ffffff' : '#222'); e.setAttribute('pointer-events', 'none');
          e.textContent = t[0]; svg.appendChild(e);
        });
      });
      this._svgWrap.empty().append(svg);
      this._drawLegend(rng, stops);
    },

    _drawLegend: function (rng, stops) {
      var L = this._legend.empty();
      $('<span class="polygonMap-small">').text(this._fmt(rng[0])).appendTo(L);
      var bar = $('<canvas class="polygonMap-legend-bar" width="160" height="10">').appendTo(L)[0], g = bar.getContext('2d');
      for (var x = 0; x < 160; x++) { g.fillStyle = this._ramp(stops, x / 159); g.fillRect(x, 0, 1, 10); }
      $('<span class="polygonMap-small">').text(this._fmt(rng[1])).appendTo(L);
      $('<span class="polygonMap-small polygonMap-varname">').text(this._nameOf(this.options.variable || '')).appendTo(L);
    },

    _addStyle: function () {
      if (document.getElementById('polygonMap-style')) return;
      $('<style id="polygonMap-style">').text([
        '.polygonMap-root { box-sizing: border-box; font-size: 12px; display: flex; flex-direction: column; height: 100%; overflow: hidden; }',
        '.polygonMap-bar { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; padding: 3px 5px; border-bottom: 1px solid rgba(128,128,128,0.3); }',
        '.polygonMap-bar select, .polygonMap-bar input { font: inherit; }',
        '.polygonMap-num { width: 70px; }',
        '.polygonMap-slider { flex: 1; min-width: 80px; }',
        '.polygonMap-time { min-width: 60px; text-align: right; font-variant-numeric: tabular-nums; }',
        '.polygonMap-small { font-size: 11px; opacity: 0.8; }',
        '.polygonMap-body { position: relative; overflow: hidden; padding: 5px; box-sizing: border-box; flex: 1 1 auto; min-height: 0; }',
        '.polygonMap-legend { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; margin-bottom: 6px; min-height: 16px; }',
        '.polygonMap-legend-bar { border: 1px solid rgba(128,128,128,0.5); }',
        '.polygonMap-varname { margin-left: 8px; font-weight: 600; opacity: 1; }',
        '.polygonMap-msg { padding: 12px; opacity: 0.7; }',
        '.polygonMap-tip { position: absolute; pointer-events: none; background: rgba(255,255,255,0.95); border: 1px solid #999; padding: 2px 6px; border-radius: 3px; white-space: nowrap; }',
      ].join('\n')).appendTo(document.head);
    },
  },
});

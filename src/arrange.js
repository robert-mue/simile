/**
 * Arrange a diagram automatically (Robert, 2026-11-24: "clean layout trumps
 * Simile's conventions"). `Sienna.arrange.plan(diagram, {fixed})` works out
 * new positions; `diagram.arrange(plan)` writes them, ONE undo step. Design,
 * and why ELK (d3-force the alternative): NOTE-graph-layout.md.
 *
 * ELK's STRESS method (vendor/elk/, elkjs 0.9.3, EPL-2.0; loaded on first
 * use) places a graph so that each edge is as near as it can be to its
 * desired length, and keeps any node marked fixed where it is. So:
 *
 *   - a flow is two short edges, source to valve and valve to end, and an
 *     influence (or role) a longer one: a cloud keeps beside its stock and a
 *     valve between its ends, and what an equation uses gathers round it;
 *   - what is selected is fixed, and everything else is placed round it (a
 *     selected submodel keeps its contents as they are);
 *   - stress lays out one level at a time, so the inside of each submodel is
 *     arranged first, innermost first, its box fitted round its contents,
 *     and it is then one box at the level above, moved with its contents. An
 *     arc into or out of a submodel pulls on the submodel at that level;
 *   - a node is a box big enough for its glyph and its name (wrapped as the
 *     diagram wraps it) on both sides, so names do not overlap;
 *   - stress does not stop boxes overlapping: a pass pushes overlapping
 *     ones apart afterwards (`separate`).
 *
 * Nothing here draws; positions are layout only and change no equation.
 */
(function () {
  'use strict';

  var me = document.currentScript;
  var BASE = me && me.src ? me.src.replace(/src\/[^/]*$/, '') : '';
  var loading = null;

  function load() {
    if (window.ELK) return Promise.resolve(new window.ELK());
    if (!loading) {
      loading = new Promise(function (res, rej) {
        var s = document.createElement('script');
        s.src = BASE + 'vendor/elk/elk.bundled.js';
        s.onload = function () { res(); };
        s.onerror = function () { loading = null; rej(new Error('Could not load ' + s.src)); };
        document.head.appendChild(s);
      });
    }
    return loading.then(function () { return new window.ELK(); });
  }

  // Lengths, in world units at full scale (a stock is 25 wide). Edge lengths
  // are between centres. Tuned on the Owen-Smith models and the gallery.
  var LEN = { flow: 44, influence: 80, role: 110 };
  var CHAR = 4.3, LINE = 9;       // the diagram's names: 7.5px system-ui
  var PAD = 18;                    // round a submodel's contents
  var GAP = 6;                     // between boxes, after separating
  var WRAP = 16;                   // as the diagram's _wrapLabel

  function nameLines(text) {
    text = String(text || '');
    if (text.length <= WRAP || text.indexOf('_') < 0) return [text];
    var words = text.split('_'), lines = [], line = '';
    words.forEach(function (w, i) {
      var piece = w + (i < words.length - 1 ? '_' : '');
      if (line && (line + piece).length > WRAP - 2) { lines.push(line); line = piece; } else line += piece;
    });
    if (line) lines.push(line);
    return lines;
  }

  /** The room a node needs, centred on its glyph: name above or below, so room both sides. */
  function nodeSize(d, id) {
    var b = d.box(id);
    var k = d.scaleOf(id);
    var el = d.get(id);
    if (el.type === 'cloud') return { w: b.w + 4 * k, h: b.h + 4 * k };
    var lines = nameLines(el.label);
    var lw = Math.max.apply(null, lines.map(function (l) { return l.length; })) * CHAR * k;
    var lh = lines.length * LINE * k + 4 * k;
    return { w: Math.max(b.w, lw) + 4 * k, h: b.h + 2 * lh };
  }

  /** Push overlapping boxes apart, fixed ones never moved. A few sweeps suffice. */
  function separate(items, gap) {
    for (var sweep = 0; sweep < 60; sweep++) {
      var moved = false;
      for (var i = 0; i < items.length; i++) {
        for (var j = i + 1; j < items.length; j++) {
          var a = items[i], b = items[j];
          var ox = (a.w + b.w) / 2 + gap - Math.abs(a.x - b.x);
          var oy = (a.h + b.h) / 2 + gap - Math.abs(a.y - b.y);
          if (ox <= 0 || oy <= 0) continue;
          if (a.fixed && b.fixed) continue;
          moved = true;
          // Apart along the axis needing less movement.
          var share = a.fixed ? [0, 1] : b.fixed ? [1, 0] : [0.5, 0.5];
          if (ox < oy) {
            var sx = (a.x < b.x || (a.x === b.x && i < j)) ? -1 : 1;
            a.x += sx * ox * share[0]; b.x -= sx * ox * share[1];
          } else {
            var sy = (a.y < b.y || (a.y === b.y && i < j)) ? -1 : 1;
            a.y += sy * oy * share[0]; b.y -= sy * oy * share[1];
          }
        }
      }
      if (!moved) break;
    }
  }

  var SIDES = { right: [1, 0], left: [-1, 0], down: [0, 1], up: [0, -1] };
  var OPPOSITE = { right: 'left', left: 'right', down: 'up', up: 'down' };

  /**
   * Straighten flows: each flow between two boxes at this level is made
   * horizontal or vertical, its ends meeting in line (a fixed end holds the
   * line, a cloud gives way to a stock). A diagonal flow runs through names
   * and looks unfinished. Each flow at a box first gets a SIDE of its own
   * (right, left, down, up), the one nearest its direction not already
   * taken there, so two flows from one stock do not lie on top of each
   * other; the other end is then kept at least `minLen` out on that side.
   */
  function straighten(items, flows, minLen) {
    var at = {};
    items.forEach(function (it) { at[it.id] = it; });
    flows = flows.filter(function (f) { return at[f.a] && at[f.b] && f.a !== f.b; });
    var byNode = {};
    flows.forEach(function (f, i) {
      (byNode[f.a] = byNode[f.a] || []).push(i);
      (byNode[f.b] = byNode[f.b] || []).push(i);
    });
    var side = {};                          // flow index -> side, seen from its `a` end
    var taken = {};                         // node -> {side: true}
    function take(n, sd) { (taken[n] = taken[n] || {})[sd] = true; }
    // Busiest boxes first: theirs is the hardest choice.
    Object.keys(byNode).sort(function (p, q) { return byNode[q].length - byNode[p].length; }).forEach(function (n) {
      byNode[n].forEach(function (i) {
        var f = flows[i];
        if (side[i]) return;
        var me = at[n], other = at[f.a === n ? f.b : f.a];
        var dx = other.x - me.x, dy = other.y - me.y;
        var len = Math.hypot(dx, dy) || 1;
        var best = null, bestScore = -Infinity;
        Object.keys(SIDES).forEach(function (sd) {
          var score = (SIDES[sd][0] * dx + SIDES[sd][1] * dy) / len;
          var far = f.a === n ? f.b : f.a;
          var back = OPPOSITE[sd];
          if ((taken[n] || {})[sd]) score -= 3;
          if ((taken[far] || {})[back]) score -= 3;
          if (score > bestScore) { bestScore = score; best = sd; }
        });
        var fromA = f.a === n ? best : OPPOSITE[best];
        side[i] = fromA;
        take(f.a, fromA); take(f.b, OPPOSITE[fromA]);
      });
    });
    function weight(it) { return it.fixed ? 1e6 : it.cloud ? 0.01 : 1; }
    for (var round = 0; round < 16; round++) {
      flows.forEach(function (f, i) {
        var a = at[f.a], b = at[f.b];
        if (a.fixed && b.fixed) return;
        var v = SIDES[side[i]];
        var across = v[0] ? 'y' : 'x', along = v[0] ? 'x' : 'y', sign = v[0] || v[1];
        var wa = weight(a), wb = weight(b);
        var m = (a[across] * wa + b[across] * wb) / (wa + wb);
        if (!a.fixed) a[across] = m;
        if (!b.fixed) b[across] = m;
        var gap = (b[along] - a[along]) * sign;
        if (gap < minLen) {                 // out to its side, the lighter end moving most
          var need = (minLen - gap) * sign;
          var share = wa / (wa + wb);
          if (!a.fixed) a[along] -= need * (1 - share);
          if (!b.fixed) b[along] += need * share;
        }
      });
    }
  }

  /**
   * Draw a level's boxes in towards their middle when they are spread thin:
   * stress keeps boxes that are not connected AT THIS LEVEL far apart, and
   * inside a submodel most connections lead out of it. Overlaps it makes
   * are undone by `separate`.
   */
  function compact(items, room) {
    var loose = items.filter(function (it) { return !it.fixed; });
    if (loose.length < 2 || loose.length < items.length) return;   // none fixed: else it would move round them
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, area = 0;
    items.forEach(function (it) {
      x0 = Math.min(x0, it.x - it.w / 2); x1 = Math.max(x1, it.x + it.w / 2);
      y0 = Math.min(y0, it.y - it.h / 2); y1 = Math.max(y1, it.y + it.h / 2);
      area += it.w * it.h;
    });
    var f = Math.sqrt(room * area / ((x1 - x0) * (y1 - y0)));
    if (!(f < 1)) return;
    f = Math.max(f, 0.4);
    var cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    items.forEach(function (it) { it.x = cx + (it.x - cx) * f; it.y = cy + (it.y - cy) * f; });
  }

  /**
   * New positions for the whole model: `{ moves: {id: {x, y[, w, h]}} }`,
   * only what changed. `opts.fixed`: ids kept where they are.
   */
  function plan(d, opts) {
    opts = opts || {};
    return load().then(function (elk) {
      return Sienna.Diagram.memo(function () { return planWith(elk, d, opts); });
    });
  }

  function planWith(elk, d, opts) {
    var subs = d.ids('submodels');
    var fixed = {};
    (opts.fixed || []).forEach(function (id) {
      fixed[id] = true;
      if (subs.indexOf(id) >= 0) d.descendantsOf(id).forEach(function (k) { fixed[k] = true; });
    });
    var pos = {}, size = {};
    d.ids('nodes').concat(subs).forEach(function (id) {
      var b = d.box(id);
      pos[id] = { x: b.cx, y: b.cy };
      if (subs.indexOf(id) >= 0) size[id] = { w: b.w, h: b.h };
    });
    var valveOf = {};
    d.ids('arcs').forEach(function (a) { var arc = d.get(a); if (arc.valve) valveOf[arc.valve] = a; });

    // Innermost first, the top level last.
    var depth = function (s) { return d.ancestorsOf(s).length; };
    var levels = subs.slice().sort(function (a, b) { return depth(b) - depth(a); }).concat([null]);

    function rep(id, level) {             // what stands for `id` at `level`
      var cur = id;
      while (cur != null) {
        var p = d.parentOf(cur);
        if (p === level) return cur;
        cur = p;
      }
      return null;
    }
    function shift(sub, dx, dy) {
      d.descendantsOf(sub).forEach(function (k) { pos[k].x += dx; pos[k].y += dy; });
    }
    function boxOf(id) {
      if (size[id]) {
        var k = d.scaleOf(id);
        // its name above, and a margin, so neighbouring boxes do not touch
        return { w: size[id].w + 30 * k, h: size[id].h + 2 * (LINE + 4) * k + 30 * k };
      }
      return nodeSize(d, id);
    }

    var chain = Promise.resolve();
    levels.forEach(function (level) {
      chain = chain.then(function () {
        if (level != null && (fixed[level] || d.isHidden(level) || (d.layout(level) || {}).hide)) return;
        var members = d.childrenOf(level);
        if (!members.length) return;
        var k = d.contentScale(level);
        var inLevel = {};
        members.forEach(function (m) { inLevel[m] = true; });
        var children = members.map(function (m) {
          var b = boxOf(m);
          var n = { id: m, width: b.w, height: b.h, x: pos[m].x - b.w / 2, y: pos[m].y - b.h / 2 };
          if (fixed[m]) n.layoutOptions = { 'org.eclipse.elk.stress.fixed': 'true' };
          return n;
        });
        var edges = {};
        function edge(a, b, len) {
          var ra = rep(a, level), rb = rep(b, level);
          if (ra == null || rb == null || ra === rb) return;
          var key = ra < rb ? ra + ' ' + rb : rb + ' ' + ra;
          if (!edges[key] || edges[key].len > len) edges[key] = { a: ra, b: rb, len: len };
        }
        d.ids('arcs').forEach(function (a) {
          var arc = d.get(a);
          if (arc.type === 'flow' && arc.valve) {
            edge(arc.from, arc.valve, LEN.flow * k);
            edge(arc.valve, arc.to, LEN.flow * k);
          } else if (arc.from && arc.to) {
            edge(arc.from, arc.to, (LEN[arc.type] || LEN.influence) * k);
          }
        });
        var list = Object.keys(edges).map(function (key, i) {
          var e = edges[key];
          // Between boxes' centres: add half of each box, so a big one is not crowded.
          var ba = boxOf(e.a), bb = boxOf(e.b);
          var len = e.len + (Math.max(ba.w, ba.h) + Math.max(bb.w, bb.h)) / 4;
          return { id: 'e' + i, sources: [e.a], targets: [e.b],
            layoutOptions: { 'org.eclipse.elk.stress.desiredEdgeLength': String(len) } };
        });
        var graph = {
          id: 'root',
          layoutOptions: { 'org.eclipse.elk.algorithm': 'org.eclipse.elk.stress',
            'org.eclipse.elk.stress.desiredEdgeLength': String(LEN.influence * k),
            'org.eclipse.elk.stress.iterationLimit': '400' },
          children: children, edges: list,
        };
        return elk.layout(graph).then(function (out) {
          var items = out.children.map(function (n) {
            var el = d.get(n.id);
            return { id: n.id, x: n.x + n.width / 2, y: n.y + n.height / 2, w: n.width, h: n.height,
              fixed: !!fixed[n.id], cloud: !!el && el.type === 'cloud' };
          });
          var at = {};
          items.forEach(function (it) { at[it.id] = it; });
          var flows = [], valves = [];
          d.ids('arcs').forEach(function (a) {
            var arc = d.get(a);
            if (arc.type !== 'flow') return;
            var ra = rep(arc.from, level), rb = rep(arc.to, level);
            if (ra == null || rb == null || ra === rb) return;
            flows.push({ a: ra, b: rb });
            if (arc.valve && at[arc.valve]) valves.push({ v: at[arc.valve], a: at[ra], b: at[rb] });
          });
          compact(items, level == null ? 4 : 2.5);
          straighten(items, flows, LEN.flow * k * 2.2);
          // A valve rides halfway along its flow: put it there, and let the
          // others make room for it and its name.
          valves.forEach(function (f) {
            f.v.x = (f.a.x + f.b.x) / 2; f.v.y = (f.a.y + f.b.y) / 2;
            f.v.held = f.v.fixed; f.v.fixed = true;
          });
          separate(items, GAP * k);
          valves.forEach(function (f) { f.v.fixed = f.v.held; });
          // Pushing boxes apart can knock a flow off line: once more.
          straighten(items, flows, LEN.flow * k * 2.2);
          items.forEach(function (it) {
            if (it.fixed) return;
            var dx = it.x - pos[it.id].x, dy = it.y - pos[it.id].y;
            pos[it.id] = { x: it.x, y: it.y };
            if (size[it.id]) shift(it.id, dx, dy);
          });
          if (level != null) {               // the box fitted round its contents
            var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
            items.forEach(function (it) {
              var cx = pos[it.id].x, cy = pos[it.id].y;
              x0 = Math.min(x0, cx - it.w / 2); x1 = Math.max(x1, cx + it.w / 2);
              y0 = Math.min(y0, cy - it.h / 2); y1 = Math.max(y1, cy + it.h / 2);
            });
            // A scaled submodel draws its box at its own scale: its contents
            // are in world units, so the box is fitted round them as they are.
            var pad = PAD * k;
            size[level] = { w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad };
            pos[level] = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
          }
        });
      });
    });

    return chain.then(function () {
      var moves = {};
      Object.keys(pos).forEach(function (id) {
        if (valveOf[id]) return;            // a valve rides on its flow
        var was = d.layout(id) || {};
        var now = { x: round(pos[id].x), y: round(pos[id].y) };
        if (size[id]) { now.w = round(size[id].w); now.h = round(size[id].h); }
        var same = was.x === now.x && was.y === now.y && (!size[id] || (was.w === now.w && was.h === now.h));
        if (!same) moves[id] = Object.assign({}, was, now);
      });
      return { moves: moves };
    });
  }

  function round(v) { return Math.round(v * 10) / 10; }

  Sienna.arrange = { load: load, plan: plan, _separate: separate, _nameLines: nameLines };
})();

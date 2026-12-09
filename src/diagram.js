/**
 * `Sienna.Diagram` — the app's model layer for one diagram, over `userData`.
 *
 * This is a **thin wrapper**, not a model object: it stores no diagram state of
 * its own. Every read is a `Sienna.userData.get`, every write a
 * `Sienna.userData.set` through `Sienna.actions.dispatch`. Throw a Diagram away
 * and build a new one on the same path and nothing is lost. (The same shape as
 * the shell's own `Sienna.models` — see sienna/CLAUDE.md.) The reason is that
 * undo rewinds `userData` directly, so any private copy of the model would
 * silently drift out of step; see DESIGN-diagram.md §10.2, §11.2.
 *
 * One call = one **user action** = one undo step. `addFlow` writes up to three
 * elements (two clouds and a valve can come with it), and undo takes them all
 * back together, because that is one gesture in the GUI.
 *
 * Shape written (DESIGN-diagram.md §4): flat id-keyed maps `submodels`/`nodes`/
 * `arcs`, plus a separate `layout` map. Arcs carry `from`/`to` and **no**
 * `parent` (§13). Ids are sequential and family-prefixed, minted by scanning
 * existing keys — the counter is derived, never stored.
 *
 * NOT here yet: deletion, re-parenting, the grammar engine, rendering.
 *
 * Classic script; no imports/exports. Load after the shell core.
 */
(function (Sienna) {
  'use strict';

  // --- helpers ----------------------------------------------------------

  // Which map an id lives in, from its family prefix (§4: the prefix names it).
  function mapOf(id) {
    var m = /^([a-z]+)\d+$/.exec(String(id || ''));
    if (!m) return null;
    return m[1] === 'submodel' ? 'submodels' : m[1] + 's';
  }

  // --- memo scope ---------------------------------------------------------
  //
  // Facts derived by scanning the whole model — the arcs at an element, the
  // role arcs of an association, whether a submodel holds a condition — are
  // asked for over and over in one pass: a drawing checks every element's
  // equations, and each check asks them again. On nkometou (2,883 arcs) that
  // was nine million arc lookups and most of a 13-second redraw. Inside
  // `Diagram.memo(fn)` they are found ONCE per model, by one scan, and looked
  // up. Only for the length of `fn`, because nothing here hears the model
  // change: a pass that does not write can be memoised, nothing longer.
  // Outside one, every answer is derived afresh, exactly as before.

  var scope = null;                   // model -> its index, while memo runs

  function derived(model) {
    if (!scope || !model) return null;
    var x = scope.get(model);
    if (!x) { x = indexModel(model); scope.set(model, x); }
    return x;
  }

  function indexModel(model) {
    var at = {};
    var roles = {};
    var cond = {};
    var host = {};
    var arcs = model.arcs || {};
    Object.keys(arcs).forEach(function (a) {
      var arc = arcs[a];
      if (!arc) return;
      var ends = [];
      [arc.from, arc.to, arc.valve].forEach(function (e) {
        if (e != null && ends.indexOf(e) < 0) ends.push(e);
      });
      ends.forEach(function (e) { (at[e] = at[e] || []).push(a); });
      if (arc.type === 'role') (roles[arc.to] = roles[arc.to] || []).push(a);
      if (arc.valve != null && host[arc.valve] == null) host[arc.valve] = a;
    });
    var nodes = model.nodes || {};
    Object.keys(nodes).forEach(function (n) {
      if (nodes[n] && nodes[n].type === 'condition') cond[nodes[n].parent] = true;
    });
    return { at: at, roles: roles, cond: cond, host: host, scale: {} };
  }

  /**
   * `text` with every reference to the name `was` made `now`, found by the
   * equation parser so that only identifiers change — not `accounts`, not a
   * quoted string. Text that does not parse, or an expression list (several
   * comma-separated expressions), is done one comma-separated part at a time;
   * a part that still does not parse is left exactly as it was.
   */
  function renameIn(text, was, now) {
    var whole = renameParsed(text, was, now);
    if (whole != null) return whole;
    if (text.indexOf(',') < 0) return text;
    return text.split(',').map(function (part) {
      var r = renameParsed(part, was, now);
      return r == null ? part : r;
    }).join(',');
  }

  function renameParsed(text, was, now) {
    var r = Sienna.equation.parse(text);
    if (!r.ok) return null;
    var at = Sienna.equation.references(r.ast)
      .filter(function (x) { return x.name === was && text.substr(x.at, was.length) === was; })
      .map(function (x) { return x.at; })
      .sort(function (a, b) { return b - a; });
    at.forEach(function (i) { text = text.slice(0, i) + now + text.slice(i + was.length); });
    return text;
  }

  /** The point halfway along a polyline, by length. */
  function halfway(pts) {
    var len = 0, i;
    for (i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    var left = len / 2;
    for (i = 1; i < pts.length; i++) {
      var l = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
      if (l >= left && l > 0) {
        var t = left / l;
        return { x: pts[i - 1].x + t * (pts[i].x - pts[i - 1].x), y: pts[i - 1].y + t * (pts[i].y - pts[i - 1].y) };
      }
      left -= l;
    }
    return { x: pts[0].x, y: pts[0].y };
  }

  /**
   * Where the segment p→q crosses the boundary of `rect` (centre cx/cy, w/h),
   * or null if it does not. Used to seed a port's position on the boundary it
   * pierces.
   */
  function crossRect(p, q, rect) {
    var x1 = rect.cx - rect.w / 2, x2 = rect.cx + rect.w / 2;
    var y1 = rect.cy - rect.h / 2, y2 = rect.cy + rect.h / 2;
    var dx = q.x - p.x, dy = q.y - p.y;
    var best = null;
    function consider(t, x, y) {
      if (t <= 0 || t >= 1) return;
      if (x < x1 - 0.01 || x > x2 + 0.01 || y < y1 - 0.01 || y > y2 + 0.01) return;
      if (!best || t < best.t) best = { t: t, x: x, y: y };
    }
    if (dx) {
      consider((x1 - p.x) / dx, x1, p.y + dy * ((x1 - p.x) / dx));
      consider((x2 - p.x) / dx, x2, p.y + dy * ((x2 - p.x) / dx));
    }
    if (dy) {
      consider((y1 - p.y) / dy, p.x + dx * ((y1 - p.y) / dy), y1);
      consider((y2 - p.y) / dy, p.x + dx * ((y2 - p.y) / dy), y2);
    }
    return best ? { x: best.x, y: best.y } : null;
  }

  /**
   * A new element is born named after its TYPE and a number — `stock1`,
   * `variable2`, `flow1` — not nameless, and no longer after its own id.
   *
   * A nameless element is invisible in equations and awkward to point at, so a
   * default is worth having; the question is only what it should say. Naming it
   * after its id ('node5') was the first answer and the wrong one: it tells the
   * modeller what the editor calls the thing internally, which is the one fact
   * about it they have no use for. The type is what they can see on the diagram
   * anyway, so the name at least agrees with the picture.
   *
   * The stem is `labelStem` where the schema gives one, else the type — see the
   * valve, whose default name is `flow1`. Numbering restarts inside each parent
   * because uniqueness is a SIBLING rule (`checkSiblingName`): two submodels may
   * each hold a `stock1`, exactly as they may each hold a `growth`.
   *
   * Types the notation marks as optionally-labelled (has_label:'optional', the
   * clouds) are left blank.
   */
  function defaultLabel(diagram, spec, type, parent, given) {
    if (given) return given;
    if (!spec || spec.has_label !== true) return '';
    var stem = spec.labelStem || type;
    for (var n = 1; ; n++) {
      if (!diagram.siblingNamed(parent, stem + n, null)) return stem + n;
    }
  }

  function Diagram(path) {
    if (!(this instanceof Diagram)) return new Diagram(path);
    this.path = String(path);
  }

  /**
   * The on-disk shape of a model. Stamped into every new model and checked on
   * import (see `validateModel` in src/main.js), so a file written by a later
   * version is refused with a sentence rather than half-loaded. Bump it when
   * the stored shape changes in a way older code cannot read; files written
   * before it existed have no `format` key and are read as 1.
   *
   * It exists from the start because it cannot be added retrospectively: a file
   * already saved without a version can never be told apart from a future one.
   */
  Diagram.FORMAT = 3;

  /**
   * Node types this app has RENAMED, old spelling to new. Nothing to do with
   * Simile's file format, which is untouched — the converters map to and from
   * `compartment` exactly as before, because that word belongs to Simile.
   */
  var LEGACY_NODE_TYPE = { compartment: 'stock' };

  /** How much format 3 shrank the node glyphs by (see `migrate`). */
  var GLYPH_SHRINK = 0.7;

  /**
   * Bring a stored or imported model up to the current format, in place.
   *
   * Renaming `compartment` to `stock` renamed a value that is WRITTEN DOWN — in
   * every model in localStorage and every `.simile` file already saved. Leaving
   * both spellings alive in the schema would have avoided this, at the price of
   * the notation permanently having two words for one thing, which is the exact
   * hurdle the rename was meant to remove. So the data moves instead.
   *
   * Idempotent, and safe on a model that needs nothing: it reports whether it
   * changed anything so a caller can avoid a pointless write.
   *
   * @returns {boolean} whether anything was rewritten
   */
  Diagram.migrate = function (model) {
    if (!model || typeof model !== 'object') return false;
    var changed = false;
    Object.keys(model.nodes || {}).forEach(function (id) {
      var node = model.nodes[id];
      var to = node && LEGACY_NODE_TYPE[node.type];
      if (to) { node.type = to; changed = true; }
    });
    var from = model.format == null ? 1 : model.format;
    // Format 3 drew the node glyphs at 70% of their old size (the schema's
    // `style`). A stock's size is STORED — it is resizable — so a stored one
    // shrinks with them, or every existing model would keep its old, large
    // stocks beside new, small variables. Submodels are containers sized to
    // what they hold, not glyphs, and keep theirs.
    if (from < 3) {
      Object.keys(model.nodes || {}).forEach(function (id) {
        var g = model.layout && model.layout[id];
        if (!g || typeof g !== 'object') return;
        if (typeof g.w === 'number') g.w = Math.round(g.w * GLYPH_SHRINK * 10) / 10;
        if (typeof g.h === 'number') g.h = Math.round(g.h * GLYPH_SHRINK * 10) / 10;
      });
    }
    if (changed || from < Diagram.FORMAT) {
      model.format = Diagram.FORMAT;
      changed = true;
    }
    return changed;
  };

  /**
   * What an empty model looks like — the one statement of it. Both `create`
   * below and the shell's document factory (src/main.js) go through here, so
   * the shape cannot drift between "new model from the File menu" and "new
   * model from code".
   *
   * @param {string} id
   * @param {{name?:string, schema?:string}} [props]
   */
  Diagram.emptyModel = function (id, props) {
    var p = props || {};
    return {
      id: id,
      name: p.name || id,
      format: Diagram.FORMAT,
      schema: p.schema || 'simile-v1',
      enums: {},
      submodels: {},
      nodes: {},
      arcs: {},
      layout: {},
    };
  };

  /**
   * Create an empty model at `path` and return a Diagram on it.
   * @param {string} path e.g. 'models/growth'
   * @param {{name?:string, schema?:string}} [props]
   */
  Diagram.create = function (path, props) {
    var p = props || {};
    var id = String(path).split('/').pop();
    Sienna.actions.dispatch(
      { type: 'diagram.create', target: path, payload: { name: p.name || id } },
      function () { Sienna.userData.set(path, Diagram.emptyModel(id, p)); }
    );
    return new Diagram(path);
  };

  // =====================================================================
  // WHAT NAMES AN INFLUENCE SUPPLIES (§14.1, §4)
  // =====================================================================
  //
  // An influence carries a value into the target's equation under a NAME, and
  // two different consumers need to know which name: the completeness check
  // (`src/equation-check.js`, to colour an element red) and the Simile exporter
  // (`src/export-simile.js`, to refuse a model whose equation names an end that
  // will not exist). They must not answer it differently, so it is answered
  // once, here.
  //
  // These are STATICS taking a plain model object rather than instance methods,
  // because the exporter works on a detached model and has no Diagram to ask.
  //
  // Two things make it more than "read the alias":
  //
  //   1. **Brackets are not part of the name.** An outward crossing of a
  //      multi-instance submodel stores its alias bracketed — `[biomass]`,
  //      `{stored_water}` — because that is what the equation must WRITE. But
  //      the equation parser reports the reference inside as `biomass`, so a
  //      comparison against the stored alias fails in both directions at once:
  //      the name looks unsupplied and the arrow looks unused. Our own `stand`
  //      fixture — which runs correctly on the Simile engine — was reported red
  //      on both counts.
  //   2. **An association renames, once per role.** A crossing into or out of
  //      an association supplies ONE NAME PER ROLE ARC joining that base to
  //      that association. `attribute` crossing into a self-association arrives
  //      as two names, and an equation using neither is a real error.
  //
  //      Those names are stored per role in `arc.roleAliases`, keyed by role
  //      arc id, because **Simile imposes no convention on them**. That was
  //      measured, not assumed: re-saving three catalogue models in Simile 7.4
  //      returned their `use(…)` terms byte-identical after eighteen years, and
  //      the catalogue uses at least three spellings — the role name
  //      (`class_this`), an ordinal (`var12_0`), and plain unrelated names
  //      (`pop_size` / `biomass`) — all three inside 2008 v9.0 files.
  //
  //      `Diagram.roleAlias` derives `<alias>_<role>` and remains the DEFAULT
  //      for a role we have no stored name for, which is every arc drawn in
  //      this editor. It is a reasonable default; it was never a rule, and
  //      treating it as one is what refused ten catalogue models.

  function modelParent(model, id) {
    var el = (model.nodes || {})[id] || (model.submodels || {})[id];
    return el && el.parent != null ? el.parent : null;
  }

  /** [innermost, …, outermost] — the submodels containing an element. */
  function modelChain(model, id) {
    var out = [];
    var p = modelParent(model, id);
    while (p != null && out.indexOf(p) < 0) {
      out.push(p);
      p = modelParent(model, p);
    }
    return out;
  }

  /**
   * The boundaries an arc crosses: which submodels it leaves, then which it
   * enters, in the order it does so.
   */
  Diagram.crossings = function (model, from, to) {
    var a = modelChain(model, from);
    var b = modelChain(model, to);
    var common = null;
    for (var i = 0; i < a.length; i++) {
      if (b.indexOf(a[i]) >= 0) { common = a[i]; break; }
    }
    var cutA = common ? a.indexOf(common) : a.length;
    var cutB = common ? b.indexOf(common) : b.length;
    return {
      out: a.slice(0, cutA),                 // leaving, innermost first
      into: b.slice(0, cutB).reverse(),      // entering, outermost first
      common: common,                        // holding both ends (null: the top level)
    };
  };

  /**
   * The role arcs pointing AT this submodel, in a stable order — which is what
   * makes it an association (§4: inferred from role arcs, never stored).
   */
  Diagram.rolesOf = function (model, subId) {
    var x = derived(model);
    if (x) return (x.roles[subId] || []).slice();
    var arcs = model.arcs || {};
    return Object.keys(arcs).filter(function (id) {
      return arcs[id].type === 'role' && arcs[id].to === subId;
    });
  };

  /**
   * Run `fn` with the model's whole-model facts found once and looked up (see
   * the memo scope, above). For a pass that reads and does not write — a
   * drawing, a check. Nested calls share the outer scope.
   */
  Diagram.memo = function (fn) {
    if (scope) return fn();
    scope = new WeakMap();
    try { return fn(); } finally { scope = null; }
  };

  Diagram.isAssociation = function (model, subId) {
    return Diagram.rolesOf(model, subId).length > 0;
  };

  /**
   * Every association an influence crosses, and which way (Simile's
   * `get_unit_conversion`): `in_base` where it leaves a submodel that is a
   * BASE of an association it enters — the value going into each pairing —
   * and `in_assoc` where it leaves an association and enters one of its
   * bases — the pairings' values coming back. Wherever along the path they
   * lie: a base may be nested in what is left (a role arrow can start inside
   * a submodel), an association in what is entered. And possibly both at
   * once: nkometou's `village` is a base of `land allocation` AND its
   * satellite, so a value from `land allocation` into `village` crosses
   * both ways, a name for each role. Each: `{dir, assoc, base, roles}`.
   */
  Diagram.associationCrossings = function (model, cross) {
    var out = [];
    var arcs = model.arcs || {};
    function add(dir, assoc, inner) {
      Diagram.rolesOf(model, assoc).forEach(function (r) {
        var base = arcs[r].from;
        if (inner.indexOf(base) < 0) return;
        var p = out.filter(function (x) { return x.dir === dir && x.assoc === assoc && x.base === base; })[0];
        if (!p) out.push(p = { dir: dir, assoc: assoc, base: base, roles: [] });
        p.roles.push(r);
      });
    }
    (cross.into || []).forEach(function (assoc) { add('in_base', assoc, cross.out || []); });
    (cross.out || []).forEach(function (assoc) { add('in_assoc', assoc, cross.into || []); });
    return out;
  };

  /** The first of `associationCrossings`, or null: an ordinary containment crossing. */
  Diagram.associationCrossing = function (model, cross) {
    return Diagram.associationCrossings(model, cross)[0] || null;
  };

  /** `<alias>_<role label>`, made safe to be an identifier. */
  Diagram.roleAlias = function (alias, roleLabel) {
    return alias + '_' + String(roleLabel == null ? 'role' : roleLabel)
      .trim().replace(/\W+/g, '_');
  };

  /**
   * The arc's own alias, without the brackets that mark it as a list — which is
   * the form the equation parser reports a reference in, and so the form
   * everything here compares against.
   */
  Diagram.bareAlias = function (model, arc) {
    var source = (model.nodes || {})[arc.from] || (model.submodels || {})[arc.from] || {};
    var alias = String(arc.alias != null ? arc.alias : (source.label || '')).trim();
    return alias.replace(/^[{[]+|[}\]]+$/g, '').trim();
  };

  /**
   * The role arcs an influence supplies a name for — empty unless it crosses an
   * association boundary. Exposed because the property dialog needs to ask
   * "how many names does this arc carry, and for which roles?" and must not
   * answer it with its own copy of the rule.
   */
  Diagram.rolesCrossedBy = function (model, arcId) {
    var arc = (model.arcs || {})[arcId];
    if (!arc || arc.type !== 'influence') return [];
    var out = [];
    Diagram.associationCrossings(model, Diagram.crossings(model, arc.from, arc.to)).forEach(function (p) {
      p.roles.forEach(function (r) { if (out.indexOf(r) < 0) out.push(r); });
    });
    return out;
  };

  /** Which of an influence's association crossings a role belongs to. */
  Diagram.crossingOfRole = function (model, arc, roleId) {
    if (typeof arc === 'string') arc = (model.arcs || {})[arc];
    arc = arc || {};
    return Diagram.associationCrossings(model, Diagram.crossings(model, arc.from, arc.to))
      .filter(function (p) { return p.roles.indexOf(roleId) >= 0; })[0] || null;
  };

  /**
   * The name this influence supplies for one role: the stored one, or the
   * derived default where there is none. See the note above on why stored wins.
   */
  Diagram.roleAliasFor = function (model, arcId, roleArcId) {
    var arc = (model.arcs || {})[arcId] || {};
    var stored = (arc.roleAliases || {})[roleArcId];
    if (stored != null && String(stored).trim() !== '') return String(stored).trim();
    return Diagram.roleAlias(
      Diagram.bareAlias(model, arc), ((model.arcs || {})[roleArcId] || {}).label
    );
  };

  /**
   * Every name an influence supplies to its target's equation — bare, as the
   * equation parser reports a reference. Usually one; one per role across an
   * association.
   */
  // ---- what a value IS where an influence delivers it ---------------------
  //
  // Simile's own rule, from its source (Prolog/m_update.pl,
  // `get_unit_conversion` and `add_brackets`; Prolog/ame_gen.pl,
  // `get_all_dims`): the value an influence delivers has the source's units
  // wrapped once for every dimension added by each submodel it LEAVES,
  // outermost first — a list, `list(U)`, for one whose instances come and go,
  // an array, `array(U,N)`, for each size of one whose number is fixed. To
  // any depth: nothing here matches patterns. The name's brackets are then
  // read off that term, one per level, `{` for a list and `[` for an array
  // (`{[x]}` is `list(array(1,N))`). The source's own array units sit
  // innermost, so an array variable is `[x]` without crossing anything.
  // Checked against every `use` term in the catalogue and nkometou
  // (tools/headless/scripts/crossings.py).

  function hasCondition(model, subId) {
    var x = derived(model);
    if (x) return !!x.cond[subId];
    var nodes = model.nodes || {};
    return Object.keys(nodes).some(function (id) {
      return nodes[id].type === 'condition' && nodes[id].parent === subId;
    });
  }

  /** A role arc's base and the submodels left on its way to the association. */
  function roleExits(model, roleId) {
    var r = (model.arcs || {})[roleId] || {};
    return [r.from].concat(Diagram.crossings(model, r.from, r.to).out);
  }

  /**
   * Is the number of this submodel's instances not fixed — Simile's
   * `variable_size`: a population; one holding a condition; an association
   * one of whose roles comes out of such a submodel, or out of a membership
   * by record (ame_gen.pl's `by_record`).
   */
  Diagram.isVariableSize = function (model, subId, seen) {
    var s = (model.submodels || {})[subId];
    if (!s) return false;
    if (s.kind === 'population' || hasCondition(model, subId)) return true;
    seen = seen || {};
    if (seen[subId]) return false;
    seen[subId] = true;
    return Diagram.rolesOf(model, subId).some(function (r) {
      return roleExits(model, r).some(function (x) {
        return x !== subId && (Diagram.isVariableSize(model, x, seen)
          || ((model.submodels || {})[x] || {}).kind === 'records');
      });
    });
  };

  /** A fixed membership's sizes as written, one per dimension: "4,44" → ['4','44']. */
  function sizesOf(sub) {
    var t = String((sub.props || {}).dimensions || '').trim();
    if (!t) return [];
    var out = [], depth = 0, cur = '';
    for (var i = 0; i < t.length; i++) {
      var c = t.charAt(i);
      if (c === '(' || c === '[' || c === '{') depth++;
      if (c === ')' || c === ']' || c === '}') depth--;
      if (c === ',' && !depth) { out.push(cur.trim()); cur = ''; } else cur += c;
    }
    out.push(cur.trim());
    return out;
  }

  /**
   * The dimensions a submodel's instances span, outermost first (Simile's
   * `list_local_index_meanings`): an association's roles' first — each
   * role, in order, its base and the submodels it leaves on the way,
   * outermost first, recursively — then its own: a fixed membership's
   * sizes. 'var' for a population's; 'records' for a membership by record
   * (an array whose size is the data's number of records: Simile's
   * get_all_dims, `[records]`, units `array(…,records)`).
   */
  function indexDims(model, subId, seen) {
    var s = (model.submodels || {})[subId];
    if (!s) return [];
    seen = seen || {};
    if (seen[subId]) return [];
    seen[subId] = true;
    var dims = [];
    Diagram.rolesOf(model, subId).forEach(function (r) {
      roleExits(model, r).reverse().forEach(function (x) {
        if (x !== subId) dims = dims.concat(indexDims(model, x, Object.assign({}, seen)));
      });
    });
    if (s.kind === 'population') return dims.concat(['var']);
    if (s.kind === 'fixed-membership') return dims.concat(sizesOf(s));
    if (s.kind === 'records') return dims.concat(['records']);
    return dims;
  }

  /**
   * A fixed-size association's dimensions without those one role brings
   * (`indexDims`, every role but `roleId`, then its own): what a value from it
   * spans inside one instance of that role's base.
   */
  function assocDimsWithout(model, subId, roleId) {
    var s = (model.submodels || {})[subId] || {};
    var dims = [];
    Diagram.rolesOf(model, subId).forEach(function (r) {
      if (r === roleId) return;
      roleExits(model, r).reverse().forEach(function (x) {
        if (x !== subId) dims = dims.concat(indexDims(model, x, { [subId]: true }));
      });
    });
    if (s.kind === 'fixed-membership') return dims.concat(sizesOf(s));
    return dims;
  }

  /**
   * What a value leaving this submodel gains, outermost first (Simile's
   * `get_all_dims`): ['var'] — a list — when its instances come and go,
   * otherwise the dimensions its instances span (none for a single one).
   */
  Diagram.dimsOf = function (model, subId) {
    if (!(model.submodels || {})[subId]) return [];
    if (Diagram.isVariableSize(model, subId)) return ['var'];
    return indexDims(model, subId);
  };

  var REL_OPS = { '==': 1, '!=': 1, '<': 1, '<=': 1, '>': 1, '>=': 1, is: 1 };
  var LOGIC_OPS = { and: 1, or: 1, xor: 1 };

  /**
   * Does an equation give TRUE OR FALSE? A comparison; and, or, xor, not;
   * any(…), all(…); "true" or "false"; an `if` whose every branch does; a
   * plain name for which `nameIs(name)` says so. Simile must be told: it
   * writes such a value's units as `boolean`, and one written `1` is a number
   * to the generator, so `if flag then …` does not build (Robert's coral
   * model, 2026-11-21; tools/engine/README.md fault 6).
   */
  Diagram.isBooleanExpression = function (text, nameIs) {
    var parsed = Sienna.equation && String(text || '').trim() ? Sienna.equation.parse(text) : null;
    if (!parsed || !parsed.ok) return false;
    var bool = function (a) {
      if (!a) return false;
      switch (a.t) {
        case 'binary': return !!(REL_OPS[String(a.op).toLowerCase()] || LOGIC_OPS[String(a.op).toLowerCase()]);
        case 'not': return true;
        case 'if': return a.otherwise != null && bool(a.otherwise)
          && a.clauses.every(function (c) { return bool(c.value); });
        case 'let': return bool(a.body);
        case 'call': return a.name === 'any' || a.name === 'all';
        case 'str': return a.v === '"true"' || a.v === '"false"';
        case 'name': return !!(nameIs && nameIs(a.name));
        default: return false;
      }
    };
    return bool(parsed.ast);
  };

  /**
   * Is a variable's value true or false: its units say `boolean`, or, with
   * none given, its equation gives one (`isBooleanExpression`, following a
   * plain name back along the influence that supplies it).
   */
  Diagram.isBooleanValued = function (model, id, seen) {
    var n = (model.nodes || {})[id];
    if (!n) return false;
    var units = String((n.props || {}).units || '').trim();
    if (units) return units === 'boolean';
    if (n.type !== 'variable') return false;
    seen = seen || {};
    if (seen[id]) return false;
    seen[id] = true;
    var arcs = model.arcs || {};
    return Diagram.isBooleanExpression((n.props || {}).value, function (name) {
      var from = null;
      Object.keys(arcs).some(function (k) {
        var a = arcs[k];
        if (a.type !== 'influence' || a.to !== id) return false;
        var src = (model.nodes || {})[a.from] || {};
        if ((a.alias || src.label) !== name) return false;
        from = a.from;
        return true;
      });
      if (!from) return name === 'true' || name === 'false';
      return Diagram.isBooleanValued(model, from, seen);
    });
  };

  /** `array(1,5)` → {base: '1', dims: ['5']}; `kg` → {base: '1', dims: []}. */
  function ownArray(units) {
    var dims = [];
    var t = String(units || '').trim();
    var m;
    while ((m = /^array\s*\((.*),\s*([^,()]+|size\(.*\))\s*\)$/.exec(t))) {
      dims.push(m[2].trim());
      t = m[1].trim();
    }
    return { base: dims.length ? t : '1', dims: dims };
  }

  /**
   * The value an influence delivers to its consumer: `dims` (outermost
   * first, 'var' for a list), the Simile units `term` (`list(array(1,4))`)
   * and the brackets the name is written in, `open`/`close` (`{[`, `]}`).
   * `roleId`: across an association, the role whose name this is.
   *
   * Through an association (Simile's `in_base`, `in_assoc`) only the
   * submodels left INSIDE the one crossed count — inside the base going in,
   * inside the association coming out — and coming out the association
   * itself adds its own dimensions unless the role is EXCLUSIVE (each base
   * instance in at most one pairing). A creation or immigration counts as
   * outside its population, as Simile's `counts_as_outside` has it.
   */
  Diagram.valueAt = function (model, arc, roleId) {
    if (typeof arc === 'string') arc = (model.arcs || {})[arc];
    arc = arc || {};
    var to = arc.to;
    var target = (model.nodes || {})[to];
    if (target && (target.type === 'initialiser' || target.type === 'migrator') && target.parent) {
      to = target.parent;
    }
    var cross = Diagram.crossings(model, arc.from, to);
    var left = cross.out.slice().reverse();          // biggest first
    var pair = roleId ? Diagram.associationCrossings(model, cross).filter(function (p) {
      return p.roles.indexOf(roleId) >= 0;
    })[0] || null : null;
    var counted;
    if (roleId === Diagram.ALL) {
      // Simile's up_hierarchy, `all_x`: the value in EVERY instance of the
      // submodel holding both ends, around what an ordinary name gets.
      counted = [{ dims: Diagram.dimsOf(model, cross.common) }].concat(left);
    } else if (!pair) {
      counted = left;
    } else if (!Diagram.isVariableSize(model, pair.assoc)) {
      // A FIXED-SIZE association (no condition, no population or record
      // behind a role): Simile's `purge_size_cross_refs`, not its in_base /
      // in_assoc. Every submodel left counts, as with no association, except
      // the dimensions the role shares with the association: those are the
      // instance being worked on. Coming out (in_assoc), the association
      // keeps its OTHER roles' dimensions: inside one trophic group of
      // Jasper's Trophic_groups, [Biomass_in] is over the 242 locations, and
      // a satellite (one role) gives each base instance a single value. Going
      // in (in_base), the role's base and what it leaves on its way drop out.
      var shared = roleExits(model, roleId);
      counted = [];
      left.forEach(function (sub) {
        if (pair.dir === 'in_assoc' && sub === pair.assoc) {
          counted.push({ dims: assocDimsWithout(model, sub, roleId) });
        } else if (!(pair.dir === 'in_base' && shared.indexOf(sub) >= 0)) {
          counted.push(sub);
        }
      });
    } else if (pair.dir === 'in_base') {
      counted = left.slice(left.indexOf(pair.base) + 1);
    } else {
      counted = left.slice(left.indexOf(pair.assoc) + 1);
      var exclusive = roleId && (((model.arcs || {})[roleId] || {}).props || {}).exclusive;
      if (!exclusive) counted = [pair.assoc].concat(counted);
    }
    var dims = [];
    counted.forEach(function (sub) {
      dims = dims.concat(typeof sub === 'object' ? sub.dims : Diagram.dimsOf(model, sub));
    });
    var source = (model.nodes || {})[arc.from] || {};
    var own = ownArray((source.props || {}).units);
    dims = dims.concat(own.dims);
    var term = own.base;
    var open = '', close = '';
    for (var i = dims.length - 1; i >= 0; i--) {
      term = dims[i] === 'var' ? 'list(' + term + ')' : 'array(' + term + ',' + dims[i] + ')';
    }
    dims.forEach(function (d) {
      open += d === 'var' ? '{' : '[';
      close = (d === 'var' ? '}' : ']') + close;
    });
    return { dims: dims, term: term, open: open, close: close };
  };

  /**
   * `name` as the consumer's equation has to write it: in the brackets the
   * delivered value has (`valueAt`) — `{size}` out of a population,
   * `[size]` out of a fixed membership, `{[x]}`, `[[x]]`, … The exporter
   * writes the alias the same way, so a name inserted from the property
   * dialog is the one that exports.
   */
  Diagram.asWritten = function (model, arc, name, roleId) {
    var v = Diagram.valueAt(model, arc, roleId);
    return v.open + name + v.close;
  };

  /**
   * Does this submodel have (or may it have) more than one instance — so that
   * a name coming OUT of it, other than into one of its own bases, is a list?
   *
   *   - a population or a fixed membership: yes;
   *   - one holding a condition: yes, since it may or may not exist for a
   *     given instance (`landuse1b`'s `Forest`, `count=[]`, exports
   *     `{volume}` as `list(1)`);
   *   - an ASSOCIATION: one instance per pairing, so yes when any of its roles
   *     comes from a submodel that has more than one. That includes Simile's
   *     SATELLITE submodel, an association with ONE role: one instance per
   *     instance of its base (a tree's Subtrees), and what leaves it for the
   *     top level is a list — `use(none,in_hierarchy,{sum_volume},list(int))`
   *     in Robert's `satellite_submodel.pl`, 2026-10-31.
   *
   * The one rule for the exporter (`isMulti`) and for the names the property
   * dialog inserts (`asWritten`), so the two cannot disagree.
   */
  Diagram.isMultiInstance = function (model, subId, seen) {
    var s = (model.submodels || {})[subId];
    if (!s) return false;
    if (s.kind && s.kind !== 'single') return true;
    var nodes = model.nodes || {};
    var hasCondition = Object.keys(nodes).some(function (id) {
      return nodes[id].type === 'condition' && nodes[id].parent === subId;
    });
    if (hasCondition) return true;
    seen = seen || {};
    if (seen[subId]) return false;
    seen[subId] = true;
    return Diagram.rolesOf(model, subId).some(function (r) {
      var base = ((model.arcs || {})[r] || {}).from;
      return Diagram.isMultiInstance(model, base, seen);
    });
  };

  /**
   * Does the name this influence supplies for one role arrive as a LIST? It
   * does when it comes OUT of an association into a base (`in_assoc`) through
   * a role that is not EXCLUSIVE: each base instance then gets one value per
   * pairing it takes part in — a farmer, one per field owned — and the
   * equation must write it `{id_farmer}` (Simile's `use(N,in_assoc,{…},list(1))`,
   * `feeding1`'s `sum({eaten})`). An exclusive role (Simile's `exclusive=1`)
   * says each base instance is in at most one pairing in that role — an ant
   * is `at` one location, a node in `oom2`'s hierarchy is `lower` once — so
   * the name is a single value there (`use(0,in_assoc,x_at,1)`). Going INTO
   * an association (`in_base`) each pairing has one of each: a single value.
   */
  Diagram.roleNameIsList = function (model, arcId, roleArcId) {
    return Diagram.valueAt(model, arcId, roleArcId).dims.length > 0;
  };

  /** A role name as an equation must write it: see `asWritten`. */
  Diagram.roleAsWritten = function (model, arcId, roleArcId, name) {
    return Diagram.asWritten(model, arcId, name, roleArcId);
  };

  Diagram.namesSuppliedBy = function (model, arcId) {
    return Diagram.suppliedNames(model, arcId).map(function (x) { return x.name; });
  };

  /**
   * The pseudo-role of Simile's "all instances" name (its `up_hierarchy`,
   * `use(-1,up_hierarchy,…)`): `all_x`, the value in every instance of the
   * submodel holding both ends of the influence — Jasper's GoMe_allin1,
   * `element([[all_step_count]],nbr_id)` in a neighbour submodel inside the
   * satellite `shape` (242 instances). Offered beside the ordinary name
   * wherever that submodel has more than one instance and no association is
   * crossed; `valueAt(model, arc, Diagram.ALL)` is what it delivers.
   */
  Diagram.ALL = '#all';

  /** The "all instances" name of an influence, or '' where it has none. */
  Diagram.allAliasFor = function (model, arcId) {
    var arc = (model.arcs || {})[arcId];
    if (!arc || arc.type !== 'influence') return '';
    var to = arc.to;
    var target = (model.nodes || {})[to];
    if (target && (target.type === 'initialiser' || target.type === 'migrator') && target.parent) {
      to = target.parent;
    }
    var cross = Diagram.crossings(model, arc.from, to);
    if (!cross.common || Diagram.associationCrossings(model, cross).length) return '';
    if (!Diagram.dimsOf(model, cross.common).length) return '';
    var stored = String(arc.allAlias || '').trim();
    if (stored) return stored;
    var bare = Diagram.bareAlias(model, arc);
    return bare ? 'all_' + bare : '';
  };

  /**
   * Every name an influence supplies, each with the role it is for (a role
   * arc id, `Diagram.ALL`, or null) and what it delivers (`valueAt`): one per
   * role across an association, else the ordinary name and, where there is
   * one, the "all instances" name. The one list for the checker, the
   * exporter and the dialog.
   */
  Diagram.suppliedNames = function (model, arcId) {
    var arc = (model.arcs || {})[arcId];
    if (!arc || arc.type !== 'influence') return [];
    var roles = Diagram.rolesCrossedBy(model, arcId);
    if (roles.length) {
      return roles.map(function (r) {
        return { name: Diagram.roleAliasFor(model, arcId, r), role: r, value: Diagram.valueAt(model, arcId, r) };
      }).filter(function (x) { return x.name !== ''; });
    }
    var out = [];
    var bare = Diagram.bareAlias(model, arc);
    if (bare) out.push({ name: bare, role: null, value: Diagram.valueAt(model, arcId) });
    var all = Diagram.allAliasFor(model, arcId);
    if (all && all !== bare) out.push({ name: all, role: Diagram.ALL, value: Diagram.valueAt(model, arcId, Diagram.ALL) });
    return out;
  };

  Diagram.prototype = {
    constructor: Diagram,

    /** Every name an influence supplies to its target's equation. */
    namesSuppliedBy: function (arcId) {
      return Diagram.namesSuppliedBy(this.model(), arcId);
    },

    // ---- the schema (the notation; nothing about it is hard-wired here) ----

    /** The schema this model declares, from `Sienna.schemas`. */
    schema: function () {
      var m = this.model();
      return Sienna.schemas.get((m && m.schema) || 'simile-v1');
    },

    /** Vocabulary entry for a node type, e.g. `nodeType('valve')`. */
    nodeType: function (type) {
      var t = this.schema().nodes[type];
      if (!t) throw new Error('Unknown node type "' + type + '" in schema ' + this.schema().name + '.');
      return t;
    },

    /** Vocabulary entry for an arc type, e.g. `arcType('flow').attachmentNode`. */
    arcType: function (type) {
      var t = this.schema().arcs[type];
      if (!t) throw new Error('Unknown arc type "' + type + '" in schema ' + this.schema().name + '.');
      return t;
    },

    /**
     * §14: a label is also the equation name, so it must be a legal variable
     * name. The rule belongs to the notation, so it comes from the schema.
     */
    checkLabel: function (label) {
      if (label == null || label === '') return label; // optional (e.g. clouds)
      var naming = this.schema().naming || {};
      if (naming.forbidPattern && new RegExp(naming.forbidPattern).test(String(label))) {
        throw new Error('Invalid label "' + label + '": ' + (naming.message || 'not a legal name.'));
      }
      return label;
    },

    /**
     * Is any SIBLING of `id` already called `label`?
     *
     * Uniqueness is scoped to the containing submodel, not to the model — the
     * same name may, and often will, appear in several submodels (confirmed
     * 2026-08-06 from the reference models: 493 names repeat across submodels,
     * 3 within one). So the question is only ever about siblings.
     */
    siblingNamed: function (parent, label, exceptId) {
      if (!label) return null;
      var self = this;
      var found = null;
      ['nodes', 'submodels'].forEach(function (fam) {
        self.ids(fam).forEach(function (el) {
          if (found || el === exceptId) return;
          if (self.parentOf(el) !== (parent == null ? null : parent)) return;
          if ((self.get(el) || {}).label === label) found = el;
        });
      });
      return found;
    },

    /**
     * Refuse a rename that collides with a sibling.
     *
     * PREVENTIVE here, where the same clash arising from a MOVE is silently
     * resolved (see `commitDrag`) — and the difference is the user's intent.
     * Typing a name is asserting that name, so being told it is taken is the
     * answer they need. Dragging an element into a submodel is asserting
     * containment; the name clash is incidental, and stopping the drag to
     * argue about it would be obstructive.
     */
    checkSiblingName: function (id, label) {
      var clash = this.siblingNamed(this.parentOf(id), label, id);
      if (clash) {
        throw new Error('There is already something called "' + label + '" here.');
      }
      return label;
    },

    /**
     * `label`, or the first free `label_1`, `label_2`, … among `parent`'s
     * children. Used when a move creates a clash the user did not ask for and
     * cannot be asked about mid-gesture (see `commitDrag`).
     */
    freeSiblingName: function (parent, label, exceptId) {
      if (!label || !this.siblingNamed(parent, label, exceptId)) return label;
      var n = 1;
      while (this.siblingNamed(parent, label + '_' + n, exceptId)) n++;
      return label + '_' + n;
    },

    // ---- reads (straight through to userData) ----

    /** The whole model object. */
    model: function () {
      return Sienna.userData.get(this.path);
    },

    /** One element by id, whichever family it belongs to. */
    get: function (id) {
      var map = mapOf(id);
      return map ? Sienna.userData.get(this.path + '/' + map + '/' + id) : undefined;
    },

    /**
     * The whole model's own settings — the submodel fields marked `atTop` in
     * the schema (enumerated types, comments…): the model as the top-level
     * submodel. `{}` when none are set.
     */
    modelProps: function () {
      var m = this.model();
      return (m && m.props) || {};
    },

    /**
     * Set the whole model's settings, merged, as ONE action (one visit to
     * Model properties = one undo step). An empty value is removed, so a
     * model that never used one stays as it was. With `metadata`, the
     * model's metadata too, in the same action.
     */
    setModelProperties: function (changes, metadata) {
      var self = this;
      var merged = Object.assign({}, this.modelProps());
      Object.keys(changes || {}).forEach(function (k) {
        var v = changes[k];
        if (v == null || String(v).trim() === '') delete merged[k];
        else merged[k] = v;
      });
      Sienna.actions.dispatch(
        { type: 'diagram.setModelProperties', target: this.path,
          payload: { fields: Object.keys(changes || {}).concat(metadata !== undefined ? ['metadata'] : []) } },
        function () {
          if (Object.keys(merged).length) Sienna.userData.set(self.path + '/props', merged);
          else if (self.model() && self.model().props) Sienna.userData.remove(self.path + '/props');
          // `metadata` given: the model's metadata, replaced (empty = none).
          if (metadata !== undefined) {
            if (metadata && Object.keys(metadata).length) Sienna.userData.set(self.path + '/metadata', metadata);
            else if (self.model() && self.model().metadata) Sienna.userData.remove(self.path + '/metadata');
          }
        }
      );
    },

    /** An element's label, or '' — used to default influence aliases (§14.1). */
    label: function (id) {
      var el = this.get(id);
      return (el && el.label) || '';
    },

    /** All ids in a family: 'nodes' | 'arcs' | 'submodels'. */
    ids: function (family) {
      return Sienna.userData.keys(this.path + '/' + family);
    },

    /** Layout record for an element (see appearanceOf below). */
    layout: function (id) {
      return Sienna.userData.get(this.path + '/layout/' + id);
    },

    /**
     * The single door through which rendering reads layout (§15, ruling 18).
     * Today an element has exactly one appearance; ghosts would make this a
     * lookup rather than an identity, and this accessor is where that change
     * would land. Renderer code must never index `layout[id]` directly.
     */
    appearanceOf: function (id) {
      return this.layout(id);
    },

    /** Deep copy, handy for inspection in the console. */
    toJSON: function () {
      return Sienna.userData.toJSON(this.path);
    },

    // ---- containment (§10.2: the model stores only child->parent) ----

    /** The submodel an element sits in, or null at top level. */
    parentOf: function (id) {
      var el = this.get(id);
      return el && el.parent != null ? el.parent : null;
    },

    /** Containment path upward: [immediate parent, …, outermost]. */
    ancestorsOf: function (id) {
      var out = [];
      var p = this.parentOf(id);
      while (p != null && out.indexOf(p) < 0) {
        out.push(p);
        p = this.parentOf(p);
      }
      return out;
    },

    /**
     * Elements whose parent is `id` (null = top level). Derived by scanning —
     * the model stores only child->parent (§10.2); a cached child-index is the
     * documented optimisation, not needed at this size.
     */
    childrenOf: function (id) {
      var self = this;
      var out = [];
      ['nodes', 'submodels'].forEach(function (fam) {
        self.ids(fam).forEach(function (k) {
          if (self.parentOf(k) === (id == null ? null : id)) out.push(k);
        });
      });
      return out;
    },

    /**
     * Everything inside `id`, at any depth. The model is scanned ONCE, into
     * parent -> children: asking `childrenOf` for each element found scanned
     * it again per element, two million lookups for nkometou's largest
     * submodel, and three seconds before a press on it could start a drag.
     */
    descendantsOf: function (id) {
      var self = this;
      var kids = {};
      ['nodes', 'submodels'].forEach(function (fam) {
        self.ids(fam).forEach(function (k) {
          var p = self.parentOf(k);
          if (p == null) p = '';                       // the top level
          (kids[p] = kids[p] || []).push(k);
        });
      });
      var out = [];
      var seen = {};
      var stack = (kids[id == null ? '' : id] || []).slice();
      while (stack.length) {
        var k = stack.pop();
        if (seen[k]) continue;
        seen[k] = true;
        out.push(k);
        if (kids[k]) stack = stack.concat(kids[k]);
      }
      return out;
    },

    /** Arcs with `id` at either end (the reverse index of §10.2, derived). */
    arcsAt: function (id) {
      var x = derived(this.model());
      if (x) return (x.at[id] || []).slice();
      var self = this;
      return this.ids('arcs').filter(function (a) {
        var arc = self.get(a);
        return arc && (arc.from === id || arc.to === id || arc.valve === id);
      });
    },

    /** Port layout keys sitting on a given submodel's boundary. */
    portsOn: function (boundary) {
      var base = this.path + '/layout/ports/' + boundary;
      return Sienna.userData.keys(base).map(function (owner) {
        return 'ports/' + boundary + '/' + owner;
      });
    },

    /**
     * Set the name an influence supplies for ONE role of the association it
     * crosses (§14.1, and the note by `Diagram.roleAliasFor`).
     *
     * Setting it to the empty string REMOVES it, falling back to the derived
     * `<alias>_<role>`. That is deliberate: an editor should be able to say "I
     * have no opinion, use the default" without storing a name that merely
     * happens to equal the default and then silently diverging from it if the
     * role is renamed.
     */
    setRoleAlias: function (arcId, roleArcId, name) {
      var arc = this.get(arcId);
      if (!arc || arc.type !== 'influence') throw new Error('not an influence');
      var clean = name == null ? '' : String(name).trim();
      if (clean) this.checkLabel(clean);       // it is an equation name, like any other

      var self = this;
      var base = this.path + '/arcs/' + arcId + '/roleAliases';
      Sienna.actions.dispatch(
        {
          type: 'diagram.setRoleAlias',
          target: this.path,
          payload: { id: arcId, role: roleArcId, alias: clean },
        },
        function () {
          var map = Object.assign({}, self.get(arcId).roleAliases || {});
          if (clean) map[roleArcId] = clean; else delete map[roleArcId];
          if (Object.keys(map).length) Sienna.userData.set(base, map);
          else Sienna.userData.remove(base);
        }
      );
    },

    /**
     * How `source` is named as seen from `target` — like a file path, relative
     * or absolute:
     *   - **inside** the target's own submodel (beside it, or further in):
     *     relative, `a` or `S3/f`. Nothing else can be meant: the path starts
     *     where the target stands.
     *   - **outside** it: absolute, from the top of the model, with a leading
     *     slash — `/c` for a top-level `c`, `/S1/a` for an `a` in S1.
     * A path relative to anything but the target's own submodel would be
     * ambiguous (Robert, 2026-10-13): S2 may hold a `c` of its own, or a
     * submodel of its own called S1, so `c` or `S1/a` seen from S2 could name
     * either. At the top level everything is inside, so a flat model never
     * shows a slash.
     */
    relativeName: function (source, target) {
      var home = this.parentOf(target);
      var up = this.ancestorsOf(source);
      var inside = home == null || up.indexOf(home) >= 0;
      var path = [];
      for (var i = 0; i < up.length && (!inside || up[i] !== home); i++) {
        var sub = this.get(up[i]) || {};
        path.unshift(sub.label || up[i]);
      }
      var el = this.get(source) || {};
      path.push(el.label || source);
      return (inside ? '' : '/') + path.join('/');
    },

    /**
     * Deepest submodel containing both, or null for "the diagram itself".
     * This is the turning point of an arc's path (§13.2).
     */
    nearestCommonAncestor: function (a, b) {
      var up = this.ancestorsOf(a);
      var down = this.ancestorsOf(b);
      for (var i = 0; i < up.length; i++) {
        if (down.indexOf(up[i]) >= 0) return up[i];
      }
      return null;
    },

    // ---- geometry (shared by the renderer; no DOM involved) ----

    /**
     * An element's box in world coordinates: its layout position, with the size
     * its *type* gets from the schema unless layout overrides it (§6 — whether
     * a type is resizable is a style fact).
     */
    box: function (id, override) {
      var el = this.get(id);
      var geom = (override && override[id]) || this.appearanceOf(id) || { x: 0, y: 0 };

      // Some types are positioned BY something else rather than in their own
      // right — a valve rides at the midpoint of its flow, so dragging either
      // end node carries it. Derived, hence never stored (§10.2).
      if (el && mapOf(id) === 'nodes' && (this.schema().nodes[el.type] || {}).positionedBy === 'arc') {
        var host = this.hostArcOf(id);
        if (host) {
          var a = this.box(host.from, override);
          var z = this.box(host.to, override);
          geom = { x: (a.cx + z.cx) / 2, y: (a.cy + z.cy) / 2 };
          // On a bent flow, halfway along its path.
          var hostId = this._hostArcId(id);
          var bends = hostId ? this.flowBends(hostId) : [];
          if (bends.length) geom = halfway([{ x: a.cx, y: a.cy }].concat(bends, [{ x: z.cx, y: z.cy }]));
        }
      }
      var style = (this.schema().style || {})[el ? el.type : 'submodel'] || {};
      var sub = el && mapOf(id) === 'submodels';
      if (sub) style = (this.schema().style || {}).submodel || style;
      // A submodel's box is held at the size it is drawn; a node's glyph is
      // the notation's size, drawn at the scale of the submodels it is in.
      var k = sub ? 1 : this.scaleOf(id);
      return {
        cx: geom.x || 0,
        cy: geom.y || 0,
        w: (geom.w != null ? geom.w : style.w || 30) * k,
        h: (geom.h != null ? geom.h : style.h || 30) * k,
        shape: style.shape,
      };
    },

    // ---- scale (a submodel drawn smaller than its contents, as in Simile) ----
    //
    // A submodel may show its contents scaled down, `layout/<id>.scale` (1, or
    // absent, is full size): Simile draws one wherever its box is smaller
    // than what it holds, and a large model relies on it — 71 of nkometou's
    // 99 submodels. Positions stay in the one world space (§11.4); what
    // scales is how big things are drawn — glyphs, lines, arrowheads, names —
    // so an element is drawn at the product of the scales of every submodel
    // it is in. Layout, not model: it changes no equation.

    /** A submodel's own scale: how big its contents are drawn, relative to it. */
    scaleIn: function (subId) {
      var g = subId == null ? null : this.layout(subId);
      return g && g.scale > 0 ? g.scale : 1;
    },

    /** How big an element (or a submodel's box and name) is drawn: 1 at the top level. */
    scaleOf: function (id) {
      var x = derived(this.model());
      if (x && x.scale[id] != null) return x.scale[id];
      var self = this;
      var k = 1;
      this.ancestorsOf(id).forEach(function (s) { k *= self.scaleIn(s); });
      if (x) x.scale[id] = k;
      return k;
    },

    /** Is this element inside a submodel showing a closed box (`layout.hide`)? */
    isHidden: function (id) {
      var self = this;
      return this.ancestorsOf(id).some(function (s) { return !!(self.layout(s) || {}).hide; });
    },

    /** The scale things INSIDE a submodel are drawn at (null: the top level, 1). */
    contentScale: function (subId) {
      return subId == null ? 1 : this.scaleOf(subId) * this.scaleIn(subId);
    },

    // ---- ports and segments (§13) ----

    /** The arc an attachment node (e.g. a valve) belongs to, or null. */
    hostArcOf: function (nodeId) {
      var x = derived(this.model());
      if (x) return x.host[nodeId] != null ? this.get(x.host[nodeId]) : null;
      var self = this;
      var found = null;
      this.ids('arcs').some(function (a) {
        var arc = self.get(a);
        if (arc && arc.valve === nodeId) { found = arc; return true; }
        return false;
      });
      return found;
    },

    /** The id of the flow a valve rides on, or null. */
    _hostArcId: function (nodeId) {
      var x = derived(this.model());
      if (x) return x.host[nodeId] != null ? x.host[nodeId] : null;
      var self = this;
      return this.ids('arcs').filter(function (a) {
        var arc = self.get(a);
        return arc && arc.valve === nodeId;
      })[0] || null;
    },

    /**
     * A label's offset from its element's default anchor, in world units.
     * Absent means "wherever the notation puts it".
     */
    labelOffset: function (id) {
      return this.layout('labels/' + id) || null;
    },

    /**
     * A flow's bends, in order from its source: `[{x, y}]`, `[]` for a
     * straight one. Held in layout (`arcs/<id>.points`): they change no
     * equation.
     */
    flowBends: function (id) {
      var arc = this.get(id);
      if (!arc || arc.type !== 'flow') return [];
      var rec = this.layout('arcs/' + id);
      return rec && Array.isArray(rec.points) ? rec.points : [];
    },

    /**
     * An arc's curvature: signed sagitta as a fraction of its chord. Negative
     * bends the other way. Absent means the notation's default.
     */
    arcBow: function (id) {
      var rec = this.layout('arcs/' + id);
      return rec && typeof rec.bow === 'number' ? rec.bow : null;
    },

    /** Set an arc's curvature — one action per drag. */
    setArcBow: function (id, bow) {
      var self = this;
      Sienna.actions.dispatch(
        { type: 'diagram.setArcBow', target: this.path, payload: { id: id, bow: bow } },
        function () {
          Sienna.userData.set(self.path + '/layout/arcs/' + id, { bow: bow });
        }
      );
    },

    /** Move a label relative to its element — one action, one undo step. */
    moveLabel: function (id, dx, dy) {
      var self = this;
      Sienna.actions.dispatch(
        { type: 'diagram.moveLabel', target: this.path, payload: { id: id, dx: dx, dy: dy } },
        function () {
          Sienna.userData.set(self.path + '/layout/labels/' + id, { dx: dx, dy: dy });
        }
      );
    },

    /**
     * A port is named by **(boundary submodel, the element it serves)** — no
     * invented ids (§13.3). On the ascent out of the source's containers the
     * owner is the *source element*, so every arc leaving it shares that port;
     * on the descent into the target's containers the owner is the *arc*,
     * because there is no fan-in (ruling 14).
     *
     * The pair becomes a path under `layout/ports/` rather than a single
     * compound key, because `/` is userData's path separator: nesting keeps
     * ports out of the element-id namespace in `layout`, and lets a subscriber
     * watch one boundary's ports.
     */
    portKey: function (boundary, owner) {
      return 'ports/' + boundary + '/' + owner;
    },

    /**
     * The ports an arc passes through, source-side first. Empty when both ends
     * live in the same submodel — then the arc is a single segment.
     */
    portsFor: function (arcId) {
      var arc = this.get(arcId);
      if (!arc) return [];
      var nca = this.nearestCommonAncestor(arc.from, arc.to);
      var self = this;

      function upTo(id) {                     // containers crossed, innermost first
        var path = self.ancestorsOf(id);
        var stop = nca == null ? path.length : path.indexOf(nca);
        return path.slice(0, stop < 0 ? path.length : stop);
      }

      var ascent = upTo(arc.from).map(function (b) {
        return { boundary: b, owner: arc.from, key: self.portKey(b, arc.from), shared: true };
      });
      // Descent is walked outermost-first: that is the order they are crossed.
      var descent = upTo(arc.to).reverse().map(function (b) {
        return { boundary: b, owner: arcId, key: self.portKey(b, arcId), shared: false };
      });
      return ascent.concat(descent);
    },

    /**
     * The polyline an arc is drawn along: source centre, each port, target
     * centre. One entry per point, so `points.length - 1` segments — the count
     * is derived, never stored (§13.2).
     */
    arcPoints: function (arcId, override) {
      var arc = this.get(arcId);
      if (!arc) return [];
      var a = this.box(arc.from, override);
      var z = this.box(arc.to, override);
      var pts = [{ x: a.cx, y: a.cy }];
      var self = this;
      // A flow's BENDS (Robert, 2026-11-20): where it turns between its ends,
      // as Simile's `course` and Vensim's pipes have them. A flow stays
      // inside one submodel, so it has no ports to pass as well.
      this.flowBends(arcId).forEach(function (b) { pts.push({ x: b.x, y: b.y, bend: true }); });
      this.portsFor(arcId).forEach(function (p) {
        // `override` lets a drag preview a new position without writing to the
        // store: mid-drag values are not model changes, only the drop is.
        var pos = (override && override[p.key]) || self.layout(p.key);
        if (pos) pts.push({ x: pos.x, y: pos.y, port: p.key });
      });
      pts.push({ x: z.cx, y: z.cy });
      return pts;
    },

    /**
     * Every port currently in the diagram, derived by asking each arc which it
     * passes through. Ports have no existence of their own to enumerate (§13.4)
     * — this IS the derivation.
     */
    allPorts: function () {
      var seen = {};
      var out = [];
      var self = this;
      this.ids('arcs').forEach(function (arcId) {
        self.portsFor(arcId).forEach(function (p) {
          if (seen[p.key]) { seen[p.key].arcs.push(arcId); return; }
          seen[p.key] = { key: p.key, boundary: p.boundary, owner: p.owner, shared: p.shared, arcs: [arcId] };
          out.push(seen[p.key]);
        });
      });
      return out.map(function (p) {
        var pos = self.layout(p.key) || { x: 0, y: 0 };
        p.x = pos.x; p.y = pos.y;
        return p;
      });
    },

    /**
     * Does any port lack a position? The editor and the importer place one
     * when its arc is made; a model spec written OUTSIDE the app (by hand, or
     * by an AI assistant from help/model-file-reference.md) has none, and an
     * unplaced port is drawn at the origin. `_seedAllPorts` places them.
     */
    portsMissing: function () {
      var self = this;
      return Diagram.memo(function () {
        return self.allPorts().some(function (p) { return !self.layout(p.key); });
      });
    },

    /**
     * Rename an element. The label IS the equation name (§14), so this is a
     * model change, validated against the notation's naming rule.
     *
     * The rename is carried through, as Simile carries it: an influence out
     * of the element that still uses its old name (the alias it was given by
     * default, §14.1) takes the new one, and so does every equation of the
     * influenced element where that name appears. Before 2026-10-13 neither
     * happened — the alias was copied once and left — so renaming a variable
     * after drawing its arrows left the dialog offering `variable1 ←
     * interest_rate`, and an equation written with the new name did not match
     * its influence. An alias the modeller chose (anything but the old name)
     * is theirs and is left alone, and so is everything it is used in.
     * Identifiers are found by the equation parser, never by text search, so
     * `account` is renamed and `accounts` and `"account"` are not.
     */
    setLabel: function (id, label) {
      this.checkLabel(label);
      this.checkSiblingName(id, label);
      var self = this;
      var map = mapOf(id);
      if (!map) return;
      // A rename to the name it already has is not an edit, and must not become
      // an undo step. Placing a node opens its rename box on a default name, so
      // every element placed and left alone recorded one — and undo then spent
      // a press restoring "node2" over "node2", visibly doing nothing. Every
      // other press appeared dead.
      var cur = Sienna.userData.get(this.path + '/' + map + '/' + id + '/label');
      if ((cur || '') === (label || '')) return;
      var follow = cur && label ? this._followRename(id, cur, label) : [];
      Sienna.actions.dispatch(
        { type: 'diagram.setLabel', target: this.path, payload: { id: id, label: label } },
        function () {
          Sienna.userData.batch(function () {
            Sienna.userData.set(self.path + '/' + map + '/' + id + '/label', label || '');
            follow.forEach(function (w) { Sienna.userData.set(w.ref, w.value); });
          });
        }
      );
    },

    /**
     * The writes that carry a rename of `id` from `was` to `now` through its
     * influences and the equations they feed (see `setLabel`): `[{ref, value}]`.
     */
    _followRename: function (id, was, now) {
      var model = Sienna.userData.get(this.path) || {};
      var arcs = model.arcs || {};
      var nodes = model.nodes || {};
      var schema = this.schema();
      var self = this;
      var out = [];
      var rewritten = {};   // target id + field -> text so far (two arrows, one target)
      Object.keys(arcs).forEach(function (arcId) {
        var arc = arcs[arcId];
        if (arc.from !== id || arc.type !== 'influence') return;
        if (Diagram.bareAlias(model, arc) !== was) return;   // a name the modeller chose
        if (arc.alias != null) {
          out.push({
            ref: self.path + '/arcs/' + arcId + '/alias',
            value: String(arc.alias).replace(was, now),
          });
        }
        var target = nodes[arc.to] || (model.submodels || {})[arc.to];
        if (!target || !Sienna.equation) return;
        var spec = String(arc.to).indexOf('submodel') === 0
          ? schema.submodel : (schema.nodes || {})[target.type];
        ((spec && spec.fields) || []).forEach(function (f) {
          if (!/^expression/.test(f.type)) return;
          var key = arc.to + '/' + f.name;
          var text = key in rewritten ? rewritten[key] : (target.props || {})[f.name];
          if (typeof text !== 'string' || !text) return;
          var next = renameIn(text, was, now);
          if (next === text) return;
          rewritten[key] = next;
        });
      });
      Object.keys(rewritten).forEach(function (key) {
        var parts = key.split('/');
        var to = parts[0];
        out.push({
          ref: self.path + '/' + mapOf(to) + '/' + to + '/props/' + parts[1],
          value: rewritten[key],
        });
      });
      return out;
    },

    /**
     * Write an element's settings — label, props, and any fields that address
     * the element itself (a submodel's `kind`) — as ONE action, so a visit to
     * its dialog is a single undo step.
     *
     * Props are MERGED, not replaced: a dialog shows the fields its type
     * declares, and must not silently drop anything it did not show.
     *
     * The label is validated (it is the equation name, §14); values and
     * equations are not, because they are stored verbatim and never evaluated,
     * and content rules report rather than block (§12.3).
     */
    setProperties: function (id, changes) {
      var self = this;
      var map = mapOf(id);
      if (!map) return;
      var c = changes || {};
      if (c.label !== undefined) {
        this.checkLabel(c.label);
        this.checkSiblingName(id, c.label);   // the dialog renames through here too
      }
      var base = this.path + '/' + map + '/' + id;
      var was = Sienna.userData.get(base + '/label');
      var follow = c.label && was && c.label !== was ? this._followRename(id, was, c.label) : [];

      Sienna.actions.dispatch(
        { type: 'diagram.setProperties', target: this.path, payload: { id: id, fields: Object.keys(c.props || {}) } },
        function () {
          if (c.label !== undefined) Sienna.userData.set(base + '/label', c.label || '');
          follow.forEach(function (w) { Sienna.userData.set(w.ref, w.value); });
          Object.keys(c.direct || {}).forEach(function (k) {
            Sienna.userData.set(base + '/' + k, c.direct[k]);
          });
          if (c.props) {
            var merged = Object.assign({}, self.get(id).props || {}, c.props);
            Sienna.userData.set(base + '/props', merged);
          }
          Object.keys(c.layout || {}).forEach(function (k) {
            if (k === 'scale') self._setScale(id, c.layout[k]);
            else self._setLayoutField(id, k, c.layout[k]);
          });
        }
      );
    },

    /** One field of an element's layout: an empty value removes it. */
    _setLayoutField: function (id, key, value) {
      var ref = this.path + '/layout/' + id + '/' + key;
      if (value === '' || value === false || value == null) {
        if (Sienna.userData.has(ref)) Sienna.userData.remove(ref);
      } else {
        Sienna.userData.set(ref, value);
      }
    },

    /**
     * Change a submodel's scale, as Simile's Relative scale does (`refatten`,
     * Prolog/menu.pl): the box and the positions in it stay; only how big its
     * contents are drawn changes. A submodel inside it takes the opposite
     * change, so ITS contents keep their size — unless that would draw them
     * larger than the submodel they are in, when it stops at 1 and passes the
     * rest down.
     */
    _setScale: function (id, value) {
      var self = this;
      var was = this.scaleIn(id);
      var now = +value;
      if (!(now > 0) || Math.abs(now - was) <= 0.005) return;
      function write(sub, s) {
        self._setLayoutField(sub, 'scale', Math.abs(s - 1) <= 0.005 ? '' : s);
      }
      function carry(parent, factor) {
        self.childrenOf(parent).forEach(function (k) {
          if (mapOf(k) !== 'submodels') return;
          var s = self.scaleIn(k) * factor;
          if (s > 1.005) { write(k, 1); carry(k, s); } else write(k, s);
        });
      }
      write(id, now);
      carry(id, was / now);
    },

    /**
     * Everything that must go when `ids` go — the closure of a deletion.
     *
     * The lifecycle rules were settled in §4, and they differ per type:
     *   - a **submodel** takes its contents with it, at any depth. (Dissolving
     *     the box but KEEPING its contents is the separate `ungroup` command
     *     below, which promotes them first and then asks for this closure —
     *     which by then covers the box and its arcs, but not the contents.)
     *   - any element takes the **arcs** attached to it, since an arc with one
     *     missing end is not a thing;
     *   - a **flow** takes its valve, which is one-to-one with it;
     *   - a **valve** takes its flow, for the same reason, from the other side;
     *   - a **cloud** is REFCOUNTED: it goes only when the last flow touching
     *     it goes, because a cloud may serve several (§4).
     *
     * Computed to a fixpoint, since removing one element can orphan another.
     */
    deletionClosure: function (ids) {
      var self = this;
      var set = {};
      (ids || []).forEach(function (i) { if (self.get(i)) set[i] = true; });

      var grew = true;
      while (grew) {
        grew = false;
        var mark = function (id) {
          if (id && !set[id] && self.get(id)) { set[id] = true; grew = true; }
        };

        Object.keys(set).forEach(function (id) {
          if (mapOf(id) === 'submodels') self.descendantsOf(id).forEach(mark);
        });

        this.ids('arcs').forEach(function (a) {
          var arc = self.get(a);
          if (!arc) return;
          if (set[a]) { mark(arc.valve); return; }              // a flow takes its valve
          if (set[arc.from] || set[arc.to] || (arc.valve && set[arc.valve])) mark(a);
        });

        // Clouds last: a cloud goes only if every arc that touches it is going.
        this.ids('nodes').forEach(function (n) {
          var el = self.get(n);
          if (!el || set[n]) return;
          var spec = (self.schema().nodes[el.type] || {});
          if (!spec.autoCreated || spec.positionedBy) return;   // clouds, not valves
          var incident = self.arcsAt(n);
          if (incident.length && incident.every(function (a) { return set[a]; })) mark(n);
        });
      }
      return Object.keys(set);
    },

    /**
     * Delete elements and everything that must go with them — ONE action, so a
     * whole cascade is a single undo step. Layout owned by the removed elements
     * goes too: their geometry, label offsets, arc curvature, and any ports
     * they owned or hosted, since a port's existence is derived from the arcs
     * and containment that no longer exist (§13.4).
     */
    remove: function (ids) {
      var self = this;
      var doomed = this.deletionClosure(Array.isArray(ids) ? ids : [ids]);
      if (!doomed.length) return [];

      Sienna.actions.dispatch(
        { type: 'diagram.remove', target: this.path, payload: { ids: doomed } },
        function () { self._purge(doomed); }
      );
      return doomed;
    },

    /**
     * The writes of a removal, with no action of their own — so that a command
     * which deletes as PART of a larger gesture (ungroup) stays one undo step.
     * Must be called inside a dispatched action.
     */
    _purge: function (doomed) {
      var self = this;
      doomed.forEach(function (id) {
        Sienna.userData.remove(self.path + '/' + mapOf(id) + '/' + id);
        Sienna.userData.remove(self.path + '/layout/' + id);
        Sienna.userData.remove(self.path + '/layout/labels/' + id);
        Sienna.userData.remove(self.path + '/layout/arcs/' + id);
        // Ports hosted BY a removed submodel.
        Sienna.userData.remove(self.path + '/layout/ports/' + id);
      });
      // Ports OWNED by a removed element, on boundaries that survive.
      Sienna.userData.keys(self.path + '/layout/ports').forEach(function (b) {
        Sienna.userData.keys(self.path + '/layout/ports/' + b).forEach(function (owner) {
          if (doomed.indexOf(owner) >= 0) {
            Sienna.userData.remove(self.path + '/layout/ports/' + b + '/' + owner);
          }
        });
      });
    },

    /**
     * Dissolve a submodel but KEEP its contents, promoting them to the
     * submodel's own parent. The opposite intention to deleting it, which takes
     * the contents with it (§17) — hence a separate command rather than a
     * modifier on delete.
     *
     * Only the IMMEDIATE children move: anything deeper stays inside its own
     * submodel, which is itself promoted intact. The box's own layout goes, and
     * so do the ports hosted on the boundary being dissolved, a port's existence
     * being derived from a boundary that no longer exists (§13.4).
     *
     * Arcs attached to the BOX ITSELF cannot survive it — a role arc to a
     * submodel has no end once the submodel is gone — so those go, with the
     * usual valve/cloud consequences. That is what `deletionClosure` computes,
     * and by the time it is asked the contents have already been promoted out,
     * so the closure covers the box and its arcs but not the contents. The
     * caller is told what went, since it is more than the box.
     *
     * One dispatched action however many submodels are dissolved, so a gesture
     * is one undo step. Ports are re-seeded afterwards for every arc touching
     * what moved: port existence is derived from containment, which has changed.
     *
     * Legality is REPORTED, not refused, exactly as submodel capture is (§12.5):
     * promoting a child to its grandparent can break a containment rule, and
     * refusing here would trap the contents inside the box for good.
     *
     * @param {string|string[]} ids  submodels to dissolve; anything else ignored
     * @returns {{promoted: string[], removed: string[]}}
     */
    ungroup: function (ids) {
      var self = this;
      var list = (Array.isArray(ids) ? ids : [ids]).filter(function (id) {
        return mapOf(id) === 'submodels' && self.get(id);
      });
      if (!list.length) return { promoted: [], removed: [] };

      var promoted = [];
      var removed = [];
      Sienna.actions.dispatch(
        { type: 'diagram.ungroup', target: this.path, payload: { ids: list } },
        function () {
          list.forEach(function (id) {
            if (!self.get(id)) return;              // an earlier step took it
            var up = self.parentOf(id);
            var kids = self.childrenOf(id);
            kids.forEach(function (k) {
              Sienna.userData.set(self.path + '/' + mapOf(k) + '/' + k + '/parent', up);
              // Same reasoning as a drop: promotion is asserting containment,
              // and a name that was unique inside the box may not be unique
              // outside it.
              self._renameIfClashing(k, up);
              promoted.push(k);
            });
            // Read AFTER the promotion, so the closure no longer sees contents.
            var doomed = self.deletionClosure([id]);
            self._purge(doomed);
            removed = removed.concat(doomed);
          });

          var seen = {};
          promoted.forEach(function (el) {
            if (!self.get(el)) return;              // promoted, then deleted with an arc
            [el].concat(self.descendantsOf(el)).forEach(function (sub) {
              self.arcsAt(sub).forEach(function (a) {
                if (!seen[a] && self.get(a)) { seen[a] = true; self._seedPorts(a); }
              });
            });
          });
        }
      );
      return { promoted: promoted, removed: removed };
    },

    /**
     * Commit a drag: a map of layout keys to new positions, and optionally a
     * change of containment. ONE action, so however many elements moved — a
     * submodel carries its contents and its boundary's ports — the whole
     * gesture is a single undo step.
     *
     * Re-parenting is a MODEL change (it is `parent`, not geometry), so it is
     * written alongside the layout in the same transaction. Afterwards the
     * affected arcs may cross different boundaries than before, so their ports
     * are re-seeded: port existence is derived from containment (§13.4), and
     * containment has just changed.
     *
     * NOTE: drop legality is NOT checked — the grammar engine does not exist
     * yet, so an illegal containment can currently be created (§12.3 would make
     * this preventive).
     */
    commitDrag: function (moves, reparent) {
      var self = this;
      var ids = Object.keys(moves || {});
      if (!ids.length && !reparent) return;
      Sienna.actions.dispatch(
        {
          type: 'diagram.drag',
          target: this.path,
          payload: { moved: ids.length, reparent: reparent || null },
        },
        function () {
          if (reparent) {
            var map = mapOf(reparent.id);
            Sienna.userData.set(self.path + '/' + map + '/' + reparent.id + '/parent', reparent.parent);
            // Landing next to a sibling of the same name: rename rather than
            // refuse. The user asserted CONTAINMENT by dropping here, not a
            // name, so the clash is incidental and the drop should not fail
            // over it (ruled 2026-08-06). Renaming the incomer is safe because
            // an influence's alias is copied at arc creation and never
            // re-synced (§14.1): every equation downstream refers to its own
            // alias, not to this label, so nothing breaks.
            self._renameIfClashing(reparent.id, reparent.parent);
          }
          // A flow both of whose ends move by the same amount — the two
          // dragged together, or inside a submodel dragged — takes its bends
          // with it, as the drag's ghost showed (it moved such arcs whole).
          var shift = {};
          ids.forEach(function (k) {
            var was = self.layout(k);
            if (was && moves[k] && typeof was.x === 'number') {
              shift[k] = { dx: moves[k].x - was.x, dy: moves[k].y - was.y };
            }
          });
          var bent = self.ids('arcs').filter(function (a) { return self.flowBends(a).length; });
          var carried = {};
          bent.forEach(function (a) {
            var arc = self.get(a);
            var s1 = shift[arc.from], s2 = shift[arc.to];
            if (s1 && s2 && Math.abs(s1.dx - s2.dx) < 1e-6 && Math.abs(s1.dy - s2.dy) < 1e-6
                && (s1.dx || s1.dy)) {
              carried[a] = self.flowBends(a).map(function (b) { return { x: b.x + s1.dx, y: b.y + s1.dy }; });
            }
          });
          ids.forEach(function (k) {
            Sienna.userData.set(self.path + '/layout/' + k, moves[k]);
          });
          Object.keys(carried).forEach(function (a) {
            Sienna.userData.set(self.path + '/layout/arcs/' + a + '/points', carried[a]);
          });
          if (reparent) {
            var touched = [reparent.id].concat(self.descendantsOf(reparent.id));
            var seen = {};
            touched.forEach(function (el) {
              self.arcsAt(el).forEach(function (a) {
                if (!seen[a]) { seen[a] = true; self._seedPorts(a); }
              });
            });
          }
        }
      );
    },

    /**
     * Write an automatic arrangement (`Sienna.arrange.plan`, src/arrange.js):
     * `plan.moves` maps layout keys to whole new layout entries. ONE action.
     * A flow with an end moved loses its bends (they were drawn for where its
     * ends were), and every arc at a moved element has its ports placed
     * afresh, as a new arc's are. Label offsets and arcs' bows are kept.
     */
    arrange: function (plan) {
      var self = this;
      var moves = (plan && plan.moves) || {};
      var ids = Object.keys(moves);
      if (!ids.length) return false;
      Sienna.actions.dispatch(
        { type: 'diagram.arrange', target: this.path, payload: { moved: ids.length } },
        function () {
          var moved = {};
          ids.forEach(function (k) { moved[k] = true; });
          var touched = {};
          ids.forEach(function (k) {
            self.arcsAt(k).forEach(function (a) { touched[a] = true; });
            if (mapOf(k) === 'submodels') {
              self.descendantsOf(k).forEach(function (c) {
                self.arcsAt(c).forEach(function (a) { touched[a] = true; });
              });
            }
          });
          ids.forEach(function (k) {
            Sienna.userData.set(self.path + '/layout/' + k, moves[k]);
          });
          Object.keys(touched).forEach(function (a) {
            var arc = self.get(a);
            if (arc && arc.type === 'flow' && self.flowBends(a).length && (moved[arc.from] || moved[arc.to])) {
              var rec = Object.assign({}, self.layout('arcs/' + a));
              delete rec.points;
              Sienna.userData.set(self.path + '/layout/arcs/' + a, rec);
            }
            self.portsFor(a).forEach(function (p) {
              if (self.layout(p.key)) Sienna.userData.remove(self.path + '/layout/' + p.key);
            });
          });
          Object.keys(touched).forEach(function (a) { self._seedPorts(a); });
        }
      );
      return true;
    },

    /**
     * Move a port — one user action, hence one undo step, however many
     * pointermove events the drag took. Because the position is keyed on
     * (boundary, owner), moving a shared port moves it for every arc that uses
     * it at once (§13.3): that is the keying doing the work, not bookkeeping.
     */
    movePort: function (key, x, y) {
      var self = this;
      Sienna.actions.dispatch(
        { type: 'diagram.movePort', target: this.path, payload: { port: key, x: x, y: y } },
        function () {
          Sienna.userData.set(self.path + '/layout/' + key, { x: x, y: y });
        }
      );
    },

    /**
     * Seed any missing port positions for an arc. Auto-placement is a ONE-TIME
     * SEED, not a standing derivation (ruling 15): a later arc from the same
     * source attaches to the port where the first one put it, and the user may
     * drag it afterwards — so the position is persisted from the moment the
     * port exists. Existence itself stays derived from arcs + containment.
     *
     * Called inside the action that creates an arc, so it is part of that one
     * undo step.
     */
    _seedPorts: function (arcId) {
      var arc = this.get(arcId);
      if (!arc) return;
      var ports = this.portsFor(arcId);
      if (!ports.length) return;

      var from = this.box(arc.from);
      var to = this.box(arc.to);
      var cur = { x: from.cx, y: from.cy };
      var self = this;

      ports.forEach(function (p) {
        var existing = self.layout(p.key);
        if (existing) { cur = existing; return; }   // an earlier arc placed it
        var rect = self.box(p.boundary);
        var hit = crossRect(cur, { x: to.cx, y: to.cy }, rect);
        var pos = hit || { x: rect.cx, y: rect.cy };
        Sienna.userData.set(self.path + '/layout/' + p.key, { x: pos.x, y: pos.y });
        cur = pos;
      });
    },

    // ---- id minting (derived, never stored) ----

    /** Highest number currently used in a family (0 if empty). */
    _maxId: function (prefix) {
      var family = prefix === 'submodel' ? 'submodels' : prefix + 's';
      var max = 0;
      this.ids(family).forEach(function (k) {
        var m = new RegExp('^' + prefix + '(\\d+)$').exec(k);
        if (m) max = Math.max(max, parseInt(m[1], 10));
      });
      return max;
    },

    /** Next free id in a family, by scanning existing keys (§4). */
    _mintId: function (prefix) {
      return prefix + (this._maxId(prefix) + 1);
    },

    /**
     * Mint several ids in one family at once. Needed when one gesture creates
     * several elements (a flow with its valve and clouds): they are all written
     * in a single action, so nothing is in `userData` to scan between mints.
     */
    _mintIds: function (prefix, count) {
      var next = this._maxId(prefix) + 1;
      var out = [];
      for (var i = 0; i < count; i++) out.push(prefix + (next + i));
      return out;
    },

    // ---- writes (each is one dispatched action = one undo step) ----

    /**
     * Write one element + optional layout. Caller supplies the action wrapper.
     *
     * **Layout first, then the element.** `userData.set` notifies subscribers
     * synchronously, so these two writes are two renders, and a watcher sees
     * the store between them. Writing the element first makes that intermediate
     * state "exists, but has no position" — and an element with no layout draws
     * at the origin, which is a lie the renderer then has to act on. It cost a
     * real bug: the first node placed in an empty model was framed by `_fit` on
     * that phantom origin position and left off-screen, looking as though the
     * click had done nothing. Layout first makes the intermediate state
     * "position for an element that does not exist yet", which renders as
     * nothing at all, because every renderer walks the families and not the
     * layout.
     */
    _put: function (family, id, el, geom) {
      if (geom) Sienna.userData.set(this.path + '/layout/' + id, geom);
      Sienna.userData.set(this.path + '/' + family + '/' + id, el);
    },

    _geom: function (o) {
      if (!o || (o.x == null && o.y == null)) return null;
      var g = { x: o.x || 0, y: o.y || 0 };
      if (o.w != null) g.w = o.w;
      if (o.h != null) g.h = o.h;
      return g;
    },

    /**
     * Add a node.
     * @param {string} type 'stock' | 'variable' | 'cloud' | 'valve' | …
     * @param {{label?:string, parent?:string, props?:object, x?:number, y?:number}} [o]
     * @returns {string} the new node id
     */
    addNode: function (type, o) {
      var opt = o || {};
      var spec = this.nodeType(type);   // the schema decides what types exist
      this.checkLabel(opt.label);
      var self = this;
      var id = this._mintId('node');
      var label = defaultLabel(this, spec, type, opt.parent != null ? opt.parent : null, opt.label);
      Sienna.actions.dispatch(
        { type: 'diagram.addNode', target: this.path, payload: { id: id, nodeType: type, label: label } },
        function () {
          self._put('nodes', id, {
            type: type,
            parent: opt.parent != null ? opt.parent : null,
            label: label,
            props: opt.props || {},
          }, self._geom(opt));
        }
      );
      return id;
    },

    /**
     * Add a submodel — which **captures whatever it encloses**.
     *
     * This is how structure gets imposed on a model that already exists: draw a
     * box round part of a flat model and those parts become its contents; draw
     * one round the whole thing and declare it a population, and you have many
     * copies of what you drew. So:
     *
     *   - enclosed **nodes** (and enclosed submodels) take the new submodel as
     *     their parent;
     *   - **arcs** that now cross the new boundary are treated exactly as if
     *     they had been drawn that way — their ports are seeded, so they split
     *     into segments (§13) with no special case.
     *
     * Capture is part of the same action, so the whole thing is one undo step.
     *
     * Only **siblings** are captured — elements whose parent is the same as the
     * new submodel's. Something already inside another submodel is not stolen
     * merely because the boxes overlap on screen. Enclosure means FULLY inside:
     * an element straddling the new edge is left alone, since it is ambiguous
     * whether the user meant to include it.
     */
    addSubmodel: function (o) {
      var opt = o || {};
      this.checkLabel(opt.label);
      var self = this;
      var id = this._mintId('submodel');
      var label = opt.label || id;
      var parent = opt.parent != null ? opt.parent : null;
      var rect = this._geom(opt);
      var captured = rect ? this.enclosedBy(rect, parent) : [];

      Sienna.actions.dispatch(
        {
          type: 'diagram.addSubmodel',
          target: this.path,
          payload: { id: id, label: label, captured: captured.length },
        },
        function () {
          self._put('submodels', id, {
            kind: opt.kind || 'single',
            parent: parent,
            label: label,
            props: opt.props || {},
          }, rect);

          captured.forEach(function (el) {
            Sienna.userData.set(self.path + '/' + mapOf(el) + '/' + el + '/parent', id);
          });

          // Every arc may now cross a boundary it did not before. Re-seeding is
          // idempotent — it only fills in ports that are missing.
          if (captured.length) self._seedAllPorts();
        }
      );
      return id;
    },

    /**
     * Ids of elements lying wholly within `rect` whose parent is `parent`.
     * Used by submodel capture AND by the widget's rubber-band selection, so
     * that "encloses" means one thing in the editor and not two. The geometry
     * test is on the element's box, so it matches what the user can see.
     */
    enclosedBy: function (rect, parent) {
      var self = this;
      var x1 = rect.x - (rect.w || 0) / 2;
      var x2 = rect.x + (rect.w || 0) / 2;
      var y1 = rect.y - (rect.h || 0) / 2;
      var y2 = rect.y + (rect.h || 0) / 2;
      var out = [];
      ['nodes', 'submodels'].forEach(function (fam) {
        self.ids(fam).forEach(function (el) {
          if (self.parentOf(el) !== parent) return;      // siblings only
          var b = self.box(el);
          if (b.cx - b.w / 2 < x1 || b.cx + b.w / 2 > x2) return;
          if (b.cy - b.h / 2 < y1 || b.cy + b.h / 2 > y2) return;
          out.push(el);
        });
      });
      return out;
    },

    /**
     * Give `id` a free name among its new siblings, if the one it has is
     * taken. Must be called INSIDE the action that re-parented it, so the
     * rename is part of the same undo step as the move that caused it.
     */
    _renameIfClashing: function (id, parent) {
      var el = this.get(id);
      if (!el || !el.label) return;
      var free = this.freeSiblingName(parent, el.label, id);
      if (free !== el.label) {
        Sienna.userData.set(this.path + '/' + mapOf(id) + '/' + id + '/label', free);
      }
    },

    /** Seed ports for every arc (idempotent; used after containment changes). */
    _seedAllPorts: function () {
      var self = this;
      this.ids('arcs').forEach(function (a) { self._seedPorts(a); });
    },

    /**
     * Draw an arc of any type the notation declares — the general form, of
     * which `addFlow`, `addInfluence` and `addRole` are named shorthands.
     *
     * Everything those three used to differ on is DECLARED in the schema's arc
     * entry, so this is one path and not a switch:
     *
     *   - `blankEnd`       — what a blank end auto-creates (a flow's cloud);
     *   - `attachmentNode` — a node the arc brings with it, which then carries
     *                        the label and its equation (a flow's valve);
     *   - `has_label`      — the arc itself carries a label (a role);
     *   - `alias`          — the arc carries the local name the target's
     *                        equation uses for the imported value (§14.1).
     *
     * So a notation with a fourth kind of arc needs a schema entry and no code
     * here. That is the point of it: `addNode` has always taken its type from
     * the schema, while arcs had three hard-wired methods, which made the claim
     * that the vocabulary lives in the schema only two-thirds true.
     *
     * @param {string} type an arc type the schema declares
     * @param {?string} from source id, or null for a blank end
     * @param {?string} to target id, or null for a blank end
     * @param {{label?:string, alias?:string, props?:object, parent?:string,
     *          fromXY?:object, toXY?:object}} [o]
     * @returns {{arc:string, from:string, to:string, attachment:?string}}
     */
    addArc: function (type, from, to, o) {
      var opt = o || {};
      var self = this;
      var spec = this.arcType(type);   // the notation decides what this arc brings
      var parent = opt.parent != null ? opt.parent : null;

      // A blank end auto-creates a node, but only where the notation says what
      // to create. Anywhere else a missing end is a mistake, not a gesture.
      var blank = { from: from == null, to: to == null };
      if ((blank.from || blank.to) && !spec.blankEnd) {
        throw new Error('a ' + type + ' arc needs both ends');
      }

      this.checkLabel(opt.label);
      var alias;
      if (spec.alias) {
        alias = opt.alias != null ? opt.alias : this.label(from);
        this.checkLabel(alias);
      }

      // Ids are minted up-front, all at once, so the action's payload can name
      // them: nothing reaches userData until the dispatch below runs.
      var want = (blank.from ? 1 : 0) + (blank.to ? 1 : 0) + (spec.attachmentNode ? 1 : 0);
      var ids = want ? this._mintIds('node', want) : [];
      var made = [];
      var fromId = from;
      var toId = to;
      if (blank.from) { fromId = ids.shift(); made.push({ id: fromId, xy: opt.fromXY }); }
      if (blank.to) { toId = ids.shift(); made.push({ id: toId, xy: opt.toXY }); }
      var attachId = spec.attachmentNode ? ids.shift() : null;
      var arcId = this._mintId('arc');

      // The action type stays `diagram.addFlow` / `addInfluence` / `addRole`,
      // so existing session logs keep reading as they did.
      var payload = { id: arcId, from: fromId, to: toId };
      if (attachId) payload[spec.attachmentNode] = attachId;
      if (spec.has_label || spec.attachmentNode) payload.label = opt.label || '';
      if (alias !== undefined) payload.alias = alias;

      Sienna.actions.dispatch(
        {
          type: 'diagram.add' + type.charAt(0).toUpperCase() + type.slice(1),
          target: this.path,
          payload: payload,
        },
        function () {
          // Auto-created nodes at blank ends.
          made.forEach(function (m) {
            self._put('nodes', m.id, {
              type: spec.blankEnd, parent: parent, label: '', props: {},
            }, self._geom(m.xy));
          });
          // The attachment node is a real node, and the element that carries
          // the name. No layout is written — it rides at its arc's midpoint
          // (see box()).
          if (attachId) {
            self._put('nodes', attachId, {
              type: spec.attachmentNode,
              parent: parent,
              label: defaultLabel(self, self.nodeType(spec.attachmentNode),
                                  spec.attachmentNode, parent, opt.label),
              props: opt.props || {},
            }, null);
          }
          // The arc itself. Where there is an attachment node it holds the
          // label and the properties, so the arc carries neither (§4).
          var el = { type: type, from: fromId, to: toId };
          if (attachId) el[spec.attachmentNode] = attachId;
          if (spec.has_label) el.label = opt.label || '';
          el.props = attachId ? {} : (opt.props || {});
          if (alias !== undefined) el.alias = alias;
          self._put('arcs', arcId, el, null);
          self._seedPorts(arcId);   // §13: ports are placed when the arc is drawn
        }
      );
      return { arc: arcId, from: fromId, to: toId, attachment: attachId };
    },

    /**
     * Draw a flow. Mimics the GUI gesture: a blank end auto-creates a cloud,
     * and the flow's **valve** is auto-created as a real node carrying the
     * flow's label and rate equation (§4). All of it is one undo step.
     *
     * @param {{from?:string, to?:string, label?:string, props?:object,
     *          parent?:string, fromXY?:object, toXY?:object}} o
     *   `from`/`to` omitted or null => a cloud is created at that end.
     *   `fromXY`/`toXY` position the auto-created clouds.
     * @returns {{arc:string, valve:string, from:string, to:string}}
     */
    addFlow: function (o) {
      var opt = o || {};
      var r = this.addArc('flow', opt.from == null ? null : opt.from,
                          opt.to == null ? null : opt.to, opt);
      return { arc: r.arc, valve: r.attachment, from: r.from, to: r.to };
    },

    /**
     * Draw an influence. The `alias` is the name the target's equation uses for
     * the imported value: it defaults to the source's label and is **copied,
     * not linked**, so renaming the source later cannot break stored equations
     * (§14.1). Influences have no label.
     *
     * @param {string} from source element id
     * @param {string} to target element id (a valve, for an influence into a flow)
     * @param {{alias?:string, props?:object}} [o]
     * @returns {string} the new arc id
     */
    addInfluence: function (from, to, o) {
      return this.addArc('influence', from, to, o).arc;
    },

    /**
     * Draw a role arc, from a submodel to the submodel that thereby becomes an
     * association (§4: S1->S3 and S2->S3, never S1->S2). Roles are the one arc
     * type that carries a label.
     *
     * @returns {string} the new arc id
     */
    addRole: function (from, to, o) {
      return this.addArc('role', from, to, o).arc;
    },
  };

  /**
   * A Diagram over a model OBJECT rather than a path in the store: read only,
   * for a pass that is handed a model (the exporter's check, which asks the
   * completeness check about each element). What reads goes to the object;
   * nothing may be written through it.
   */
  Diagram.over = function (model) {
    var d = Object.create(Diagram.prototype);
    d.path = '(a model being exported)';
    d.model = function () { return model; };
    d.get = function (id) {
      var map = mapOf(id);
      return map ? (model[map] || {})[id] : undefined;
    };
    d.ids = function (family) { return Object.keys(model[family] || {}); };
    d.layout = function (id) { return (model.layout || {})[id]; };
    return d;
  };

  Sienna.Diagram = Diagram;
})(window.Sienna);

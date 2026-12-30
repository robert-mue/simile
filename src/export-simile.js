/**
 * `Sienna.exportSimile` — turn one of our models into something Simile will run.
 *
 * Two outputs, one on top of the other:
 *
 *   - `prolog(model)` — the model as **Simile Prolog**, the `.pl` form.
 *   - `sml(model)` — that wrapped in the **MIME container** Simile calls `.sml`.
 *
 * ## Why the wrapper is not optional
 *
 * The obvious plan was to POST raw Prolog: Simile loads it, and SimiLive's
 * upload form advertises `.pl`. Measured, it does not work — the build dies in
 * `file join $mimedir *.so`, a Tcl variable that is never set for a bare file.
 * A `.sml` with the model as its ONLY part fails the same way. What makes it
 * build is a second part, 27 bytes of "Simile package description"
 * (`modelRunning 1 running_c 1`), which is evidently what sets `mimedir`.
 *
 * Everything else a real `.sml` carries — the Tcl canvas description, the
 * helper and parameter XML, the generated C++, a compiled ELF of the model — is
 * optional. Verified by uploading a two-part file built here and running it.
 *
 * ## The representation gap, and what this file does about it
 *
 * Three differences between our model and Simile's, all handled here:
 *
 *   1. **A valued element is TWO nodes in Simile.** A `variable` holds the name
 *      and the graphics; a second `function` node holds the units and the
 *      equation, and an influence arc runs function → variable. So each of our
 *      stocks and variables emits a pair.
 *   2. **Influences terminate on the function, not on the visible node.** An
 *      influence into `biomass` actually arrives at `biomass`'s function node —
 *      which makes sense, since it is the equation that uses the value.
 *   3. **A flow has no valve node.** Our valve carries the flow's name and its
 *      rate equation; Simile puts the name on the flow ARC and the rate in a
 *      function node listed in the arc's `attached=[…]`. So a valve emits no
 *      visible node at all — but it does get an id, because a rate can be an
 *      INPUT to something else and Simile draws that influence from the flow
 *      ARC (`edinburgh1`). The flow's id is therefore the valve's.
 *
 * The alias each of our influences carries maps exactly onto Simile's
 * `role=[use(none,in_hierarchy,ALIAS,DIM)]` — both are "the local name the
 * consumer's equation uses", and in both systems the equation references the
 * alias rather than the source's label. That correspondence is the reason this
 * conversion is as short as it is.
 *
 * ## Coordinates
 *
 * We hold every position in one world space; Simile holds a child's `centre`
 * in its submodel's own frame, and a submodel's `bounding_box` in its
 * parent's. A submodel drawn smaller than its contents (`layout.scale`) has an
 * `internal_extent` larger than its box by that scale, which is how Simile
 * says so. `frame` is each submodel's frame (its box's top-left, and the
 * scale one of its units is drawn at); `local` puts a point in it. Until
 * 2026-11-02 positions were written as world ones, which left the contents of
 * every submodel displaced in Simile; `test/roundtrip.html` compares layout
 * now (41 of the catalogue's 72 failed it with the old code).
 *
 * ## Submodels: one arc of ours becomes a chain of Simile's
 *
 * We store a cross-boundary influence as ONE arc end to end and derive the
 * visual segments (DESIGN-diagram §13). Simile stores the segments. So export
 * walks the containment tree from the source's scope up to the common ancestor
 * and down to the target's, and emits one arc per level:
 *
 *   - **Leaving** a submodel S: the current segment ends at a `border` node
 *     INSIDE S, and the next starts at S's own node (which lives in S's parent).
 *   - **Entering** a submodel S: the current segment ends at S's own node, and
 *     the next starts at a `border` node inside S.
 *   - Consecutive segments are paired in `links(S, [Upstream-Downstream, …])`,
 *     recorded against the submodel whose boundary they cross. The pair is
 *     ordered along the direction of influence.
 *   - Only the LAST segment — the one landing on the consumer's function —
 *     carries the `role`.
 *
 * Read off `landuse1b.pl` and `forest.pl` rather than guessed, including the
 * three-segment case (`Next to` → `Patch`) which pins the ordering and shows
 * the pairs recorded under two different submodels.
 *
 * **Flows segment the same way**, which was missed until the importer read
 * `johadP.pl` back: one `overflow` leaves a population, crosses the root and
 * enters another submodel as three flow arcs, every one repeating the flow's
 * name, paired by `links` under the two boundaries. Only the rate differs — it
 * sits on the segment in the valve's own scope. See `emitFlow`.
 *
 * A happy correspondence: Simile shares the inner segment of an outward
 * crossing between several consumers (`arc00022` appears in two `links` pairs)
 * and gives each consumer its own inner segment on the way in. That is exactly
 * our ports rule — shared on the source side, per-arc on the target side — so
 * our port map and Simile's segments describe the same thing.
 *
 * ## What the consumer receives: the units term and the brackets
 *
 * `use(…,ALIAS,UNITS)`: UNITS is what the value IS where it arrives, and
 * the alias's brackets are read off it — Simile's own rule, from its source
 * (Prolog/m_update.pl `get_unit_conversion`, `add_brackets`; ame_gen.pl
 * `get_all_dims`), in the model layer as `Diagram.valueAt`. The source's
 * units are wrapped once per dimension added by each submodel LEFT,
 * outermost first: `list(U)` where instances come and go (a population, a
 * conditional submodel, an association of such), `array(U,N)` for each size
 * of a fixed membership (an association's roles' dimensions, then its own).
 * Brackets follow, `{` per list and `[` per array, to any depth:
 * `{[x]}` with `list(array(1,N))`, `[[x]]` with `array(array(1,4),4)`. The
 * source's own array units sit innermost, so an array variable is `[x]`
 * without crossing anything. Entering a submodel adds nothing.
 *
 * Checked against every `use` term Simile wrote in the catalogue and
 * nkometou (tools/headless/scripts/crossings.py): 4763 of 4783 agree; the
 * rest are terms Simile left stale after an edit, or from unfinished
 * elements. The base of the units (1, int, boolean) is ours: `1`, or the
 * source's array units' own.
 *
 * ## Associations
 *
 * A role arc is Simile's **`relation`**, its label the role name. An association
 * is not a stored kind in either system — it is a submodel that relation arcs
 * point AT, inferred (our §4, and Simile's too). `references(S,[local(arc),…])`
 * lists the relation arcs a submodel takes part in: all of them on the
 * association, its own on each base, and `ancestor(k)` (entry k of its
 * parent's list) on a submodel nested inside either. The index in
 * `use(N,in_base|in_assoc,…)` is a position in the list of the submodel
 * holding the link's DESTINATION (the developer, 2026-10-20): the
 * association's for `in_base`, the base's for `in_assoc`. They differ only
 * when an association joins two different bases — `feeding1`, where each base
 * lists its one role and both consumers say 0 — and `landuse1b` shows an index
 * is not simply 0,1 (its association's list starts with two `obsolete`
 * placeholders, and its roles use 2 and 3).
 *
 * The segment machinery above needs no change for an association: base and
 * association are ordinary scopes, so the walk already produces the right
 * chain — even when the influence ALSO climbs the containment tree first. Only
 * the role on the last segment differs.
 *
 * An association RENAMES: one name per role, so `attribute` crossing in arrives
 * under two. Those names come from the arc's `roleAliases` where the model has
 * them, and are derived as `<alias>_<role>` where it does not — see
 * `Diagram.roleAliasFor`. The derivation is a DEFAULT, not a rule: Simile
 * imposes no convention, and treating it as one refused ten catalogue models
 * whose modellers had typed something else. Either way the consumer's equation
 * must use the names, which `check` verifies — the alternative being a model
 * that compiles and means something else.
 *
 * Verified end to end: the `rank` fixture with both roles renamed to `topdog`
 * and `underdog`, which no derivation would produce, compiles and returns
 * [4,3,2,1] from the live engine.
 *
 * Through an association the units and brackets follow the same rule
 * (`Diagram.valueAt`): going in (`in_base`) only submodels left inside the
 * base count; coming out (`in_assoc`) those inside the association, and the
 * association itself unless the role is exclusive. One influence may cross
 * two associations at once — nkometou's `village` is a base of `land
 * allocation` and its satellite — and then carries a `use` for each role of
 * each (`Diagram.associationCrossings`). A role arrow may itself cross
 * boundaries (a base nested inside another submodel): it is segmented as an
 * influence is, and each submodel's `references` names its own segment.
 *
 * Classic script; no imports/exports.
 */
(function (Sienna) {
  'use strict';

  // Measured, not copied. Simile 7.4 re-saving a 2008 model writes
  // `program='Simile v7.4',version= 11.4,edition=free` — so this now matches
  // what the current program emits, and `edition=free` is the honest value
  // rather than the `enterprise` we had inherited from an old demo file. That
  // field is the one a licence check would read, which is why it was worth
  // getting right rather than leaving as whatever we found.
  //
  // Since 2026-12-09, 7.5: the app's engine is Simile 7.5.2, and a 7.4 file
  // means something else there — Simile 7.5 gives every association with no
  // condition one that is always true (`adjust_to_11_5`), so an association
  // the app holds as fixed in size would be built as variable. The importer
  // does the same for an older file (`adjustTo75`), so nothing changes
  // meaning.
  var SOURCE_LINE = "source(program='Simile v7.5',version=11.5,edition=free,date=";

  // The part that makes the build work. See the header.
  var PACKAGE_DESC = 'modelRunning 1 running_c 1\n';

  // ---- Prolog term helpers ---------------------------------------------

  /** A coordinate as written: to three decimals, an integer where it is one. */
  function coord(v) {
    return Math.round(v * 1000) / 1000;
  }

  /**
   * A Prolog atom: bare when it can be, quoted when it must be. Simile's own
   * files quote anything that is not `[a-z][a-zA-Z0-9_]*`, and double an
   * internal quote to escape it.
   */
  /**
   * A delivered value's units term (`Diagram.valueAt`), with the units the
   * consumer takes it in where the arc says (`useUnits`, by name: Simile
   * converts to them).
   */
  function inUnits(v, arc, name) {
    var base = ((arc || {}).useUnits || {})[name];
    if (!base) return v.term;
    var term = base;
    for (var i = v.dims.length - 1; i >= 0; i--) {
      term = v.dims[i] === 'var' ? 'list(' + term + ')' : 'array(' + term + ',' + v.dims[i] + ')';
    }
    return term;
  }

  function atom(s) {
    var t = String(s == null ? '' : s);
    if (/^[a-z][a-zA-Z0-9_]*$/.test(t)) return t;
    // A line break is written `\n`, a tab `\t`: a quoted atom may hold
    // neither (Jasper's GoMe_allin1 has tabs in its comments).
    return "'" + t.replace(/\\/g, '\\\\').replace(/'/g, "''").replace(/\n/g, '\\n')
      .replace(/\t/g, '\\t').replace(/\r/g, '\\r') + "'";
  }

  /**
   * An alias as a Prolog term: quoted where it must be, with any `[…]`/`{…}`
   * that marks it as a list or array kept outside the quotes. A bare `X` in
   * `use(none,in_hierarchy,X,1)` is a Prolog VARIABLE, not a name — the file
   * loads, the equation's `X` is bound to nothing, and the server fell over
   * drawing the diagram ("expr $l-50" on "image-50"), so any model whose
   * capitalised element fed an equation could not be run (found 2026-10-13
   * by the Predator-prey tutorial's X and Y). Simile writes `'X'`.
   */
  function aliasTerm(alias) {
    // Every layer of brackets is peeled — `[[c]]` is a list of lists of `c` —
    // and only the name at the centre is quoted.
    var t = String(alias == null ? '' : alias).trim();
    var open = '';
    var close = '';
    var m;
    while ((m = /^([[{])\s*([\s\S]*?)\s*([\]}])$/.exec(t))) {
      open += m[1];
      close = m[3] + close;
      t = m[2];
    }
    return open + atom(t) + close;
  }

  /** A Simile element id: `node00007`, `arc00012`. */
  function simId(prefix, n) {
    var s = String(n);
    while (s.length < 5) s = '0' + s;
    return prefix + s;
  }

  function list(items) {
    return '[' + items.join(',') + ']';
  }

  var NUMBER = /^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/;

  /**
   * A number as Prolog reads one, or null if `text` is not a number. JS
   * spellings Prolog refuses are mended — `1e-7` needs a fraction (`1.0e-7`),
   * `.5` a leading digit — and a negative one gets a space before it, since
   * `min_val=-1` would read as the operator `=-`.
   */
  function prologNumber(text) {
    var t = String(text == null ? '' : text).trim();
    if (!NUMBER.test(t)) return null;
    var n = Number(t);
    if (!isFinite(n)) return null;
    // As written, where Prolog reads it as written: `2.0` stays `2.0`, so a
    // round trip gives back the modeller's spelling.
    // Otherwise a number keeps its kind. One written with an exponent keeps the
    // exponent, with a fraction: `String()` would spell 1.0e12 out as thirteen
    // digits, which SimiLive's generated C++ reads as a long int that no
    // overload of min/max takes (a parameter's range is applied as
    // min(max_val, max(min_val, value))), and the model fails to build. For
    // the same reason a whole number past an int's range is made real.
    var body = t.replace(/^[+-]/, '');
    var out;
    if (/^\d+(\.\d+)?$/.test(body)) {
      out = body;
    } else if (/e/i.test(body)) {
      var parts = Math.abs(n).toExponential().split('e');
      out = (parts[0].indexOf('.') < 0 ? parts[0] + '.0' : parts[0]) + 'e' + Number(parts[1]);
    } else {
      out = String(Math.abs(n));                 // `.5`, `5.`
      if (out.indexOf('.') < 0) out += '.0';
    }
    if (/^\d+$/.test(out) && Math.abs(n) > 2147483647) out += '.0';
    return (n < 0 ? ' -' : '') + out;
  }

  /**
   * What kind of value a variable has — Simile's equation dialogue's "Data
   * source" (Run/equation.tcl; `paramness_setup`, Prolog/library.pl):
   *
   *   ''          DERIVED: an equation, on a function node of its own;
   *   'variable'  a VARIABLE PARAMETER: no function node, no `param_type`.
   *               Its value is given while the model runs — a slider, or
   *               values over time from the Parameters panel or a
   *               parameter file — and read again every time step;
   *   'fixed'     a FIXED PARAMETER: no function node, `param_type=file`.
   *               Given when the model runs, read once, at reset.
   *
   * For both parameter kinds an equation is optional: it is the default,
   * used when no value is given. Simile writes both as ONE node carrying
   * value, range and units itself. Measured against SimiLive (2026-10-14):
   * the variable form is described as `eval: "INPUT"`, and `Parameterize`
   * moves it; a range on a function node is only a range.
   *
   * Held as `props.paramKind`. A variable made before that (2026-10-31) has
   * none, and is read by the rule then in force: a number, a range, nothing
   * influencing it — a slider's parameter — or `fileParam`.
   */
  function parameterKind(model, id) {
    var n = model.nodes[id];
    if (!n || n.type !== 'variable') return '';
    var p = n.props || {};
    if (p.paramKind != null) return p.paramKind === 'variable' || p.paramKind === 'fixed' ? p.paramKind : '';
    if (p.fileParam) return 'fixed';
    if (prologNumber(p.value) == null || prologNumber(p.min) == null || prologNumber(p.max) == null) return '';
    return Object.keys(model.arcs || {}).some(function (a) {
      return model.arcs[a].type === 'influence' && model.arcs[a].to === id;
    }) ? '' : 'variable';
  }

  /**
   * Can a slider move it? A variable parameter whose value is a plain number,
   * with both ends of its range given.
   */
  function isParameter(model, id) {
    if (parameterKind(model, id) !== 'variable') return false;
    var p = model.nodes[id].props || {};
    return prologNumber(p.value) != null && prologNumber(p.min) != null && prologNumber(p.max) != null;
  }

  /** A fixed parameter (`param_type=file`): see `parameterKind`. */
  function isFileParameter(model, id) {
    return parameterKind(model, id) === 'fixed';
  }

  // ---- the conversion ---------------------------------------------------

  /**
   * How our node types map onto Simile's. A `valve` is deliberately absent: it
   * becomes an attached function plus the flow arc's name, never a node.
   *
   * The population symbols were left out until their meaning was confirmed,
   * because guessing which of ours was Simile's `loss` and which `immigration`
   * would have produced a model that loads and means something else. The
   * spellings were settled by the 2026 re-save, and the meaning by the Trees
   * tutorial (2026-10-13), which uses three of them by name: a `creation`
   * symbol "used to specify the initial number of trees", an `immigration`
   * symbol of 2 meaning "two new trees are created every year", and a `loss`
   * symbol `size>17` that removes a tree. That is our initialiser, migrator
   * and exterminator, as the importer had inferred. All four carry `units=1`
   * in every catalogue file, `loss` included (`0.6`, `m`).
   */
  var NODE_TYPE = {
    // OUR type on the left, SIMILE's on the right, and they differ for the one
    // we renamed: `stock` is what a modeller is shown, `compartment` is what
    // the file format has said for thirty years and is not ours to change.
    stock: 'compartment',
    variable: 'variable',
    cloud: 'cloud',
    condition: 'condition',
    // `alarm` cannot be DRAWN — event-based modelling is not implemented and
    // the palette entry is disabled — but it is read and written faithfully,
    // because the only way one exists in our model is that it came out of a
    // Simile file, and dropping it would make the round trip quietly lossy.
    // The spelling is confirmed: Simile 7.4 re-saving `prime.pl` writes
    // `alarm` unchanged (2026-08-13).
    alarm: 'alarm',
    initialiser: 'creation',
    migrator: 'immigration',
    exterminator: 'loss',
    reproduction: 'reproduction',
  };

  /**
   * Types whose function carries `units=boolean` rather than `units=1`.
   *
   * Not decoration: a condition whose function says `units=1` compiles and then
   * never filters, which is how a ranking model came back 5,5,5,5 (item 31).
   * Every condition in the corpus carries `boolean` or `cond_spec`, and both of
   * `prime`'s alarms carry `boolean` too.
   */
  var BOOLEAN_TYPE = { condition: true, alarm: true };

  function Emitter(model) {
    this.m = model;
    this.schema = Sienna.schemas.get(model.schema || 'simile-v1');
    this.nodeN = 0;
    this.arcN = 0;
    this.fnN = 0;
    this.infN = 0;
    this.cloudN = 0;
    this.borderN = 0;
    this.vis = {};      // our id -> Simile id of the VISIBLE node
    this.fn = {};       // our id -> Simile id of the FUNCTION node
    this.relArc = {};   // our role arc id -> Simile relation arc id (its LAST segment)
    this.relArcFirst = {};  // … and its FIRST, which the base's `references` names
    this.flowArc = {};  // our flow arc id -> Simile flow arc id (= its valve's id)
    this.borders = {};  // key -> {id, sub} for boundary stubs
    this.extra = {};    // our submodel id -> [Simile ids of borders inside it]
    this.links = {};    // our submodel id -> ['arcA-arcB', …]
    this.arcLines = [];
  }

  Emitter.prototype = {
    /** The schema's first expression field for a type — what holds its equation. */
    exprField: function (type) {
      var spec = (this.schema.nodes || {})[type] || {};
      var f = (spec.fields || []).filter(function (x) { return x.type === 'expression'; })[0];
      return f ? f.name : null;
    },

    /** Does the equation of node `to` name `name` (as a whole word)? */
    usesName: function (to, name) {
      var n = (this.m.nodes || {})[to] || {};
      var eq = String((n.props || {})[this.exprField(n.type)] || '');
      return new RegExp('(^|[^A-Za-z0-9_])' + name.replace(/[^A-Za-z0-9_]/g, '\\$&') + '($|[^A-Za-z0-9_])').test(eq);
    },

    /**
     * Refuse early and by name. A model that exports to something Simile loads
     * but misreads is far worse than one that will not export: the first is
     * found by a modeller wondering why the numbers are wrong.
     */
    check: function () {
      var m = this.m;
      var self = this;
      var problems = [];

      Object.keys(m.nodes).forEach(function (id) {
        var n = m.nodes[id];
        var name = n.label || id;
        if (n.type !== 'valve' && !NODE_TYPE[n.type] && n.type !== 'valve') {
          problems.push('"' + name + '" is a ' + n.type + ', which has no confirmed Simile spelling');
          return;
        }
        var field = self.exprField(n.type);
        // A Simile equation passed through unread (equation-check.js,
        // passedThrough): Simile wrote it and Simile will read it back.
        if (passed(n)) return;
        // A file parameter needs no equation. An influence into one is
        // allowed — Simile has them (SolarRadiationDNDCP's `r`) — and lands
        // on its one node.
        if (parameterKind(m, id) && !String((n.props || {})[field] || '').trim()) return;
        if (field && !String((n.props || {})[field] || '').trim()) {
          problems.push('"' + name + '" has no ' + field);
          return;
        }
        // A whole list (never allowed) or a whole array where one number is
        // needed: Simile's generator would write C++ that does not compile
        // (see `Sienna.equation.wholeForm` and the schema's `scalar`).
        var spec = (((Sienna.schemas.get(m.schema || 'simile-v1').nodes || {})[n.type] || {}).fields || [])
          .filter(function (f) { return f.name === field; })[0] || {};
        var text = field ? String((n.props || {})[field] || '') : '';
        var parsed = text ? Sienna.equation.parse(text) : null;
        var whole = parsed && parsed.ok ? Sienna.equation.wholeForm(parsed.ast) : null;
        if (whole === 'list' || (whole === 'array' && spec.scalar)) {
          problems.push('"' + name + '": ' + Sienna.equation.collectionMessage(whole, text));
        }
        // A name nothing supplies — no arrow brings it, or it names nothing
        // in the model at all (an element deleted after the equation was
        // written). The completeness check's own finding, the one that draws
        // the element red. Simile's generator refuses the model ("not a
        // valid parameter"), so the run would fail with no useful message.
        if (Sienna.equationCheck && parsed && parsed.ok) {
          Sienna.equationCheck.element(Sienna.Diagram.over(m), id).forEach(function (r) {
            if (r.kind === 'undeclared') problems.push('"' + name + '": ' + r.message);
          });
        }
      });

      Object.keys(m.arcs).forEach(function (id) {
        var a = m.arcs[id];
        if (a.type === 'role') {
          if (!(m.submodels || {})[a.from] || !(m.submodels || {})[a.to]) {
            problems.push('a role arc joins something that is not a submodel');
          }
          return;
        }
        if (a.type !== 'influence') return;

        // What each name the influence supplies IS where it arrives — one
        // per role across an association — and the brackets the consumer's
        // equation must write it in (`Diagram.valueAt`: Simile's own rule, to
        // any depth). Written otherwise, the model would not compile, or
        // would compile into something else.
        var D = Sienna.Diagram;
        var target = m.nodes[a.to] || {};
        var tname = target.label || a.to;
        if (passed(target)) return;          // passed through: Simile's to check
        var eq = String((target.props || {})[self.exprField(target.type)] || '');
        var refs = eq ? Sienna.equation.references(eq) : [];
        var roles = D.rolesCrossedBy(m, id);
        var supplied = D.suppliedNames(m, id).map(function (x) { return { name: x.name, v: x.value }; });
        var written = function (x) { return x.v.open + x.name + x.v.close; };
        if (roles.length && refs.length && !supplied.some(function (x) {
          return refs.some(function (r) { return r.name === x.name; });
        })) {
          var pr0 = D.crossingOfRole(m, id, roles[0]) || {};
          problems.push('across the association "' + ((m.submodels || {})[pr0.assoc] || {}).label
            + '", "' + D.bareAlias(m, a) + '" arrives once per role, under '
            + supplied.map(written).join(' and ') + ' — but the equation for "' + tname
            + '" uses none of those');
          return;
        }
        var intoTarget = self.suppliedTo(a.to);
        supplied.forEach(function (x) {
          var bad = refs.filter(function (r) {
            return r.name === x.name && !intoTarget.some(function (y) {
              return y.name === x.name && y.open === (r.open || '');
            });
          })[0];
          if (!bad) return;
          var words = !x.v.dims.length ? 'a single value'
            : x.v.dims.map(function (d, i) {
              return d === 'var' ? (i ? 'lists' : 'a list')
                : d === 'records' ? (i ? 'arrays, one per record' : 'an array, one per record')
                : (i ? 'arrays of ' : 'an array of ') + d;
            }).join(' of ');
          problems.push('"' + x.name + '" arrives in "' + tname + '" as ' + words
            + ': write it ' + written(x) + ', in the equation and wherever it is named');
        });
      });

      if (problems.length) {
        // A long model produces a long list — LAMOS gives forty lines — and a
        // wall of text is read as a crash rather than as a to-do list. Show
        // enough to act on and count the rest.
        var SHOWN = 8;
        var shown = problems.slice(0, SHOWN);
        if (problems.length > SHOWN) {
          shown.push('…and ' + (problems.length - SHOWN) + ' more');
        }
        throw new Error('This model cannot be exported yet:\n  • ' + shown.join('\n  • '));
      }
    },

    /**
     * Assign every Simile id up front. `roots(…)` has to be written before the
     * nodes it names, so nothing can be emitted until all the numbering exists.
     */
    allocate: function () {
      var m = this.m;
      var self = this;

      Object.keys(m.submodels || {}).forEach(function (id) {
        self.vis[id] = simId('node', ++self.nodeN);
      });
      Object.keys(m.nodes).forEach(function (id) {
        var n = m.nodes[id];
        // A valve has no visible node — it IS its equation, which the flow arc
        // will carry as `attached`.
        if (n.type !== 'valve') self.vis[id] = simId('node', ++self.nodeN);
        if (self.exprField(n.type) && !parameterKind(m, id)) self.fn[id] = simId('node', ++self.nodeN);
      });

      // Flow arc ids up front, because a valve can be the SOURCE of an
      // influence — a rate feeding some other equation — and Simile draws that
      // from the flow ARC (`arc(arc00047,arc00045,node00027,influence,…)` in
      // `edinburgh1`). So the flow's id is the valve's "visible" id, and it has
      // to exist before any influence is emitted.
      //
      // Found by the round trip, not by a fixture: none of the four has a rate
      // used elsewhere, and this wrote `arc(…,undefined,…)` for six catalogue
      // models before that.
      Object.keys(m.arcs).forEach(function (id) {
        var a = m.arcs[id];
        if (a.type !== 'flow') return;
        self.flowArc[id] = simId('arc', ++self.arcN);
        if (a.valve) self.vis[a.valve] = self.flowArc[id];
      });
    },

    // ---- containment ----------------------------------------------------

    /** The submodel an element sits in, or null for the top level. */
    parentOf: function (id) {
      var el = this.m.nodes[id] || (this.m.submodels || {})[id];
      return (el && el.parent) || null;
    },

    /**
     * A valve lives wherever its flow does. It has no visible node, so its
     * scope has to be read off the element itself.
     */
    scopeOf: function (id) {
      return this.parentOf(id);
    },

    /** [innermost, …, outermost] — the submodels containing an element. */
    chain: function (id) {
      var out = [];
      var p = this.scopeOf(id);
      var guard = 0;
      while (p && guard++ < 100) { out.push(p); p = this.parentOf(p); }
      return out;
    },

    /**
     * The boundaries an influence crosses: which submodels it leaves, then
     * which it enters, in the order it does so.
     */
    crossings: function (from, to) {
      var a = this.chain(from);
      var b = this.chain(to);
      var common = null;
      for (var i = 0; i < a.length; i++) {
        if (b.indexOf(a[i]) >= 0) { common = a[i]; break; }
      }
      var cutA = common ? a.indexOf(common) : a.length;
      var cutB = common ? b.indexOf(common) : b.length;
      return {
        out: a.slice(0, cutA),                 // leaving, innermost first
        into: b.slice(0, cutB).reverse(),      // entering, outermost first
      };
    },

    /**
     * The stub inside a submodel where a segment starts or ends. Shared per
     * source on the way out, per arc on the way in — which is our own ports
     * rule, and Simile's too (`arc00022` serves two consumers in `landuse1b`).
     */
    border: function (subId, key) {
      var k = subId + '|' + key;
      if (this.borders[k]) return this.borders[k];
      var id = simId('node', ++this.nodeN);
      this.borders[k] = id;
      (this.extra[subId] = this.extra[subId] || []).push({
        id: id,
        name: 'brd' + (++this.borderN),
        sub: subId,
        owner: key,
      });
      return id;
    },

    link: function (subId, upstream, downstream) {
      (this.links[subId] = this.links[subId] || []).push(upstream + '-' + downstream);
    },

    // ---- associations ----------------------------------------------------
    //
    // An association is not a stored kind — it is INFERRED from role arcs, in
    // our model (§4) and in Simile's alike, where it is simply a submodel that
    // `relation` arcs point at. Two systems, one inference.

    // These four now DELEGATE to the model layer (`Sienna.Diagram`'s statics),
    // because the completeness check needs the same answers — which names an
    // influence supplies — to decide whether to colour an element red. Two
    // copies of "an association renames once per role" would drift, and the
    // first symptom would be a model that draws black and refuses to export.
    // The statics take a plain model rather than a Diagram precisely so this
    // file, which works on a detached one, can use them.
    rolesOf: function (subId) {
      return Sienna.Diagram.rolesOf(this.m, subId);
    },

    /**
     * What a submodel's `references(…)` lists, as our ids — as Simile writes
     * them (`lamos1a`, nkometou). An index is a position in one of these, so
     * they are made in one place.
     */
    refsOf: function (subId) {
      var m = this.m;
      // The roles ending at it (an association, in `rolesOf` order), then
      // those starting at it (a base) — nkometou's `land allocation` lists
      // both — then an `ancestor(k)` for each entry of its parent's list.
      var asAssoc = this.rolesOf(subId);
      var asBase = Object.keys(m.arcs).filter(function (r) {
        return m.arcs[r].type === 'role' && m.arcs[r].from === subId && asAssoc.indexOf(r) < 0;
      });
      var parent = (m.submodels[subId] || {}).parent;
      var up = parent == null ? [] : this.refsOf(parent).map(function (r, k) { return { ancestor: k }; });
      return asAssoc.concat(asBase).concat(up);
    },

    /** Every name the influences into `to` supply, with its brackets. */
    suppliedTo: function (to) {
      var m = this.m;
      var D = Sienna.Diagram;
      if (!this._supplied) this._supplied = {};
      if (this._supplied[to]) return this._supplied[to];
      var out = [];
      Object.keys(m.arcs).forEach(function (id) {
        var a = m.arcs[id];
        if (a.type !== 'influence' || a.to !== to) return;
        D.suppliedNames(m, id).forEach(function (x) { out.push({ name: x.name, open: x.value.open }); });
      });
      return (this._supplied[to] = out);
    },

    /**
     * Where a role is in the `references` list of the submodel holding a
     * link's destination — the index its `use(N,…)` gives — following
     * `ancestor(k)` entries up. -1 if it is not there.
     */
    refIndex: function (subId, roleId) {
      var list = subId == null ? [] : this.refsOf(subId);
      for (var k = 0; k < list.length; k++) {
        var e = list[k];
        if (e === roleId) return k;
      }
      for (k = 0; k < list.length; k++) {
        var x = list[k];
        var at = subId;
        while (x && typeof x === 'object') {
          at = (this.m.submodels[at] || {}).parent;
          x = this.refsOf(at)[x.ancestor];
        }
        if (x === roleId) return k;
      }
      return -1;
    },

    /**
     * A relation arc's properties, in Simile's (alphabetical) order:
     * `can_lookup` only as read from a file, `exclusive` where the role is.
     */
    relationProps: function (a) {
      var p = a.props || {};
      var out = [];
      if (p.canLookup != null) out.push('can_lookup=' + p.canLookup);
      out.push('complete=true');
      if (p.exclusive || p.canLookup != null) out.push('exclusive=' + (p.exclusive ? 1 : 0));
      out.push('name=' + atom(a.label || 'role'));
      return out;
    },

    /** `<alias>_<role label>`, made safe to be a Prolog atom and an identifier. */
    roleAlias: function (alias, roleArcId) {
      return Sienna.Diagram.roleAlias(alias, (this.m.arcs[roleArcId] || {}).label);
    },

    /**
     * `centre=[x,y]`, in its submodel's frame: Simile holds a child's position
     * relative to the submodel it is in, at that submodel's scale (see
     * `frame`); we hold it in the one world space.
     */
    centre: function (id) {
      var g = (this.m.layout || {})[id] || {};
      var c = this.local(this.parentOf(id), g.x || 0, g.y || 0);
      return 'centre=[' + c[0] + ',' + c[1] + ']';
    },

    /**
     * A submodel's internal frame as Simile will read it back: its internal
     * (0,0) at the top-left of its box, one of its units drawn `k` big — its
     * own `scale` times its parent's. `emitSubmodel` writes the extent that
     * makes it so; the importer's `origin` is the inverse.
     */
    frame: function (subId) {
      if (subId == null) return { x: 0, y: 0, k: 1 };
      this._frames = this._frames || {};
      if (this._frames[subId]) return this._frames[subId];
      var g = (this.m.layout || {})[subId] || {};
      var w = g.w || 200;
      var h = g.h || 130;
      var p = this.frame(this.parentOf(subId));
      var f = { x: (g.x || 0) - w / 2, y: (g.y || 0) - h / 2, k: p.k * (g.scale > 0 ? g.scale : 1) };
      this._frames[subId] = f;
      return f;
    },

    /** A world point in a submodel's frame, to three decimals. */
    local: function (subId, x, y) {
      var f = this.frame(subId);
      return [coord((x - f.x) / f.k), coord((y - f.y) / f.k)];
    },

    /** The visible half of one element. */
    emitNode: function (id, out) {
      var n = this.m.nodes[id];
      if (n.type === 'valve') return;

      var props = ['complete=true'];
      // A cloud has no user-visible name, but Simile still wants one.
      props.push('name=' + atom(n.label || (n.type === 'cloud' ? 'cd' + (++this.cloudN) : id)));
      // A parameter is one node, holding what a function node would (see
      // `isParameter`). `spec` is the text as typed, as Simile keeps it.
      // A parameter, of either kind, is one node holding what a function
      // node would (see `parameterKind`): its range, units and default. A
      // number keeps `spec`, the text as typed, as Simile keeps it. Never
      // `spec=[]`: the catalogue models carrying that fail in Simile's own
      // window too.
      var kind = parameterKind(this.m, id);
      if (kind) {
        var p = n.props || {};
        var lo = prologNumber(p.min), hi = prologNumber(p.max), num = prologNumber(p.value);
        if (hi != null) props.push('max_val=' + hi);
        if (lo != null) props.push('min_val=' + lo);
        if (kind === 'fixed') props.push('param_type=file');
        props.push('units=' + (String(p.units || '').trim()
          || (Sienna.Diagram.isBooleanValued(this.m, id) ? 'boolean' : '1')));
        if (num != null) props.push('spec=' + atom(String(p.value).trim()), 'value=' + num);
        else if (String(p.value || '').trim()) props.push('value=(' + prologExpr(p.value) + ')');
      }

      out.push('node(' + this.vis[id] + ',' + NODE_TYPE[n.type] + ',[],'
        + list(props.sort()) + ',' + list([this.centre(id), 'caption_offset=[0,0]']) + ').');
    },

    /**
     * The equation half. Its `value` is our expression text emitted verbatim —
     * our PEG parses the Simile expression language, so what we hold is already
     * in the target syntax and needs no translation.
     */
    emitFunction: function (id, out) {
      var n = this.m.nodes[id];
      var fnId = this.fn[id];
      if (!fnId) return;

      var field = this.exprField(n.type);
      // `units` is not decoration: it is how Simile knows what KIND of value the
      // equation yields. A condition whose function says `units=1` compiles and
      // then never filters — every association pair exists, and a ranking model
      // returns 5,5,5,5 where it should return 4,3,2,1. Every condition in the
      // 72-model corpus carries `boolean` (28) or `cond_spec` (9); none carries 1.
      // Likewise a VARIABLE whose equation gives true or false: Simile writes
      // it `boolean`, and one written `1` cannot be the condition of an `if`
      // elsewhere — "Simile could not make C++" (engine README fault 6).
      var units = String((n.props || {}).units || '').trim()
        || (BOOLEAN_TYPE[n.type] || (n.type === 'variable' && Sienna.Diagram.isBooleanValued(this.m, id))
          ? 'boolean' : '1');
      // The equation is ALWAYS parenthesised, and that is not cosmetic.
      // `value=…` is a Prolog `=`, an xfx operator of priority 700, so neither
      // argument may itself be a 700 operator — and every comparison is one.
      // `value=a>b` therefore does not parse, and Simile drops the property
      // rather than complaining: the component vanishes from the model, a
      // membership condition silently stops filtering, and an association
      // returns every pair. That cost an afternoon. Parentheses are harmless
      // around anything, so they go on unconditionally.
      var props = [
        'complete=true',
        'name=' + atom('fn' + (++this.fnN)),
        'units=' + units,
        passed(n) ? 'value=(' + passed(n).term + ')'
          : 'value=(' + prologExpr((n.props || {})[field]) + ')',
      ];
      var td = tableData((n.props || {}).graph) || tableFromFile((n.props || {}).table);
      if (td) props.splice(3, 0, td);
      // A range on a variable that is not a parameter (it has an equation, or
      // something influences it) is only a range — but it is kept, as Simile
      // keeps it, or a round trip would lose it.
      var lo = prologNumber((n.props || {}).min);
      var hi = prologNumber((n.props || {}).max);
      if (n.type === 'variable' && lo != null) props.splice(1, 0, 'min_val=' + lo);
      if (n.type === 'variable' && hi != null) props.splice(1, 0, 'max_val=' + hi);

      // A valve's function rides on its flow; `along` is where along the arc.
      var layout = n.type === 'valve' ? ['along=500'] : [];
      // A fragment function's submodel (`delayf`'s, Simile's Functions/
      // Fragments) is a part of the function node itself, where Simile's
      // editor put it, not of any submodel (`fragmentOf`, from the importer).
      var frags = [];
      var self = this;
      Object.keys(this.m.submodels || {}).forEach(function (s) {
        if (self.m.submodels[s].fragmentOf === id && self.vis[s]) frags.push(self.vis[s]);
      });
      out.push('node(' + fnId + ',function,' + list(frags) + ',' + list(props) + ',' + list(layout) + ').');
    },

    /** function → its own visible node: the pairing arc, which carries no role. */
    emitPairing: function (id) {
      var n = this.m.nodes[id];
      if (n.type === 'valve' || !this.fn[id]) return;
      this.arcLines.push('arc(' + simId('arc', ++this.arcN) + ',' + this.fn[id] + ',' + this.vis[id]
        + ',influence,' + list(['attached=[]', 'name=' + atom('i' + (++this.infN))]) + ',[]).');
    },

    /**
     * Where an influence really lands: on the target's equation, never on the
     * target's visible node.
     */
    targetOf: function (ourId) {
      return this.fn[ourId] || this.vis[ourId];
    },

    /**
     * The scope each segment of a crossing arc lies in, source-side first.
     *
     * Walked without emitting anything, because a flow has to know WHICH of its
     * segments will carry the rate before it starts writing them — that segment
     * keeps the id the valve was allocated (see `allocate`).
     */
    segScopes: function (from, to) {
      var cross = this.crossings(from, to);
      var scope = this.scopeOf(from);
      var out = [];
      var self = this;
      cross.out.forEach(function (sub) { out.push(scope); scope = self.parentOf(sub); });
      cross.into.forEach(function (sub) { out.push(scope); scope = sub; });
      out.push(scope);
      return out;
    },

    /**
     * A flow, which may cross boundaries exactly as an influence does.
     *
     * `johadP.pl` runs one `overflow` out of a population `Johad`, across the
     * root and into `River` as THREE flow arcs paired by `links` under two
     * submodels — the same shape as an influence chain, and read off the file
     * rather than guessed. Every segment repeats the flow's `name`.
     *
     * The RATE sits on one segment only: the one lying in the valve's own
     * scope. Simile's other segments carry an empty function apiece
     * (`node(node00100,function,[],[name=fn3_1],[])`); we write `attached=[]`
     * instead, on the grounds that an empty function is a placeholder for the
     * editor rather than something the engine reads — and if that turns out to
     * be wrong it is one line here.
     *
     * That segment also keeps the arc id the valve was given, so an influence
     * whose SOURCE is this rate still starts from the right place.
     */
    emitFlow: function (id, a) {
      var self = this;
      var valve = this.m.nodes[a.valve] || {};
      var name = atom(valve.label || 'flow');
      var scopes = this.segScopes(a.from, a.to);
      var at = scopes.indexOf(this.parentOf(a.valve));
      if (at < 0) at = 0;          // a valve out of its flow's scopes: use the first

      var cross = this.crossings(a.from, a.to);
      var cursor = this.vis[a.from];
      var segs = [];
      var bounds = [];
      var k = 0;

      // A bent flow in one scope: its path as Simile's `course`, ends
      // included, in the scope's frame (the importer reads it back).
      var bends = (((this.m.layout || {}).arcs || {})[id] || {}).points || [];
      var course = null;
      if (bends.length && !this.crossings(a.from, a.to).out.length && !this.crossings(a.from, a.to).into.length) {
        var scope = this.parentOf(a.from);
        var ends = [this.m.layout[a.from] || {}, this.m.layout[a.to] || {}];
        var pts = [ends[0]].concat(bends, [ends[1]]).map(function (q) {
          return '[' + self.local(scope, q.x || 0, q.y || 0).join(',') + ']';
        });
        course = 'course=[' + pts.join(',') + ']';
      }

      function seg(from, to) {
        var sid = k === at ? self.flowArc[id] : simId('arc', ++self.arcN);
        self.arcLines.push('arc(' + sid + ',' + from + ',' + to + ',flow,' + list([
          'attached=' + list(k === at && self.fn[a.valve] ? [self.fn[a.valve]] : []),
          'complete=true',
          'name=' + name,
        ]) + ',' + list(['caption_offset=[0,0]'].concat(course ? [course] : [])) + ').');
        k++;
        return sid;
      }

      cross.out.forEach(function (sub) {
        segs.push(seg(cursor, self.border(sub, a.from)));
        bounds.push(sub);
        cursor = self.vis[sub];
      });
      cross.into.forEach(function (sub) {
        segs.push(seg(cursor, self.vis[sub]));
        bounds.push(sub);
        cursor = self.border(sub, id);
      });
      segs.push(seg(cursor, this.vis[a.to]));

      for (var j = 0; j < bounds.length; j++) this.link(bounds[j], segs[j], segs[j + 1]);
    },

    emitArc: function (id) {
      var a = this.m.arcs[id];

      // A role arc is Simile's `relation`, and its label is the role name — the
      // name the consumer's equation will end up using as a suffix.
      // A role arrow from a base nested inside another submodel, or to an
      // association nested in one, crosses those boundaries as an influence
      // does: one segment per level, through border stubs, paired by
      // `links` (nkometou's `land patches` → `land allocation`).
      if (a.type === 'role') {
        var rc = this.crossings(a.from, a.to);
        var rcur = this.vis[a.from];
        var rsegs = [];
        var rbounds = [];
        var rprops = list(this.relationProps(a));
        var rseg = (from, to) => {
          var sid = simId('arc', ++this.arcN);
          this.arcLines.push('arc(' + sid + ',' + from + ',' + to + ',relation,' + rprops
            + ',' + list(['caption_offset=[0,0]']) + ').');
          rsegs.push(sid);
          return sid;
        };
        rc.out.forEach((sub) => {
          rseg(rcur, this.border(sub, 'role:' + id));
          rbounds.push(sub);
          rcur = this.vis[sub];
        });
        rc.into.forEach((sub) => {
          rseg(rcur, this.vis[sub]);
          rbounds.push(sub);
          rcur = this.border(sub, 'role:' + id);
        });
        rseg(rcur, this.vis[a.to]);
        this.relArcFirst[id] = rsegs[0];
        this.relArc[id] = rsegs[rsegs.length - 1];
        for (var rj = 0; rj < rbounds.length; rj++) this.link(rbounds[rj], rsegs[rj], rsegs[rj + 1]);
        return;
      }

      if (a.type === 'flow') { this.emitFlow(id, a); return; }

      // An influence, possibly crossing boundaries — see the header. One arc of
      // ours becomes one Simile arc per level, with the role on the last.
      var cross = this.crossings(a.from, a.to);
      var cursor = this.vis[a.from];
      var segs = [];
      var bounds = [];

      cross.out.forEach((sub) => {
        segs.push(this.plainSeg(cursor, this.border(sub, a.from)));
        bounds.push(sub);
        cursor = this.vis[sub];
      });
      cross.into.forEach((sub) => {
        segs.push(this.plainSeg(cursor, this.vis[sub]));
        bounds.push(sub);
        cursor = this.border(sub, id);
      });

      // The final segment lands on the consumer's equation and carries the
      // role: the alias exactly as the model holds it (the equation uses it
      // verbatim) and one `list(…)` wrapper per list-making boundary left.
      // What the consumer receives (`Diagram.valueAt`): its units term and
      // the brackets its name is written in, as Simile derives them — one
      // `use` per role across each association crossed, else one in the
      // hierarchy.
      var D = Sienna.Diagram;
      var roles = D.rolesCrossedBy(this.m, id);
      var destSub = this.parentOf(a.to);
      var role;
      var enabled = null;            // Simile's enabled_roles: the up_hierarchy name switched on
      if (roles.length) {
        role = roles.map((r) => {
          var pr = D.crossingOfRole(this.m, id, r);
          var v = D.valueAt(this.m, id, r);
          var idx = this.refIndex(destSub, r);
          var name = D.roleAliasFor(this.m, id, r);
          return 'use(' + (idx < 0 ? 0 : idx) + ',' + pr.dir + ',' + v.open
            + atom(name) + v.close + ',' + inUnits(v, a, name) + ')';
        }).join(',');
      } else {
        var v = D.valueAt(this.m, id);
        var bareName = D.bareAlias(this.m, a);
        role = 'use(none,in_hierarchy,' + v.open + atom(bareName) + v.close + ',' + inUnits(v, a, bareName) + ')';
        // Simile's "all instances" name, written first as Simile writes it,
        // and only where the consumer's equation uses it (no catalogue model
        // does, so their files stay as they were).
        var all = D.allAliasFor(this.m, id);
        if (all && this.usesName(a.to, all)) {
          var va = D.valueAt(this.m, id, D.ALL);
          role = 'use(-1,up_hierarchy,' + va.open + atom(all) + va.close + ',' + inUnits(va, a, all) + '),' + role;
          enabled = 'enabled_roles=[-1]';   // without it: bad_parameter
        }
      }

      var last = simId('arc', ++this.arcN);
      this.arcLines.push('arc(' + last + ',' + cursor + ',' + this.targetOf(a.to)
        + ',influence,' + list([
          'attached=[]', 'complete=true',
        ].concat(enabled ? [enabled] : [], [
          'name=' + atom('i' + (++this.infN)), 'role=[' + role + ']',
        ], a.useSofar ? ['use_sofar=1'] : [])) + ',[]).');
      segs.push(last);

      // Pair each segment with the next, under the boundary between them.
      for (var j = 0; j < bounds.length; j++) this.link(bounds[j], segs[j], segs[j + 1]);
    },

    /** A segment with no role — everything but the last one in a chain. */
    plainSeg: function (from, to) {
      var id = simId('arc', ++this.arcN);
      this.arcLines.push('arc(' + id + ',' + from + ',' + to + ',influence,'
        + list(['attached=[]', 'complete=true', 'name=' + atom('i' + (++this.infN))]) + ',[]).');
      return id;
    },

    /** What a submodel's `multiplication_spec` says about its instances. */
    spec: function (subId) {
      var s = (this.m.submodels || {})[subId] || {};
      if (s.kind === 'population') return '[type=population]';
      if (s.kind === 'records') return '[type=records]';
      if (s.kind === 'fixed-membership') {
        var n = String((s.props || {}).dimensions || '').trim();
        return '[count=[' + n + ']]';
      }
      return '[count=[]]';
    },

    /** Everything Simile should list as living inside this submodel. */
    childrenOf: function (subId) {
      var m = this.m;
      var self = this;
      var kids = [];

      Object.keys(m.submodels || {}).forEach(function (id) {
        if (m.submodels[id].fragmentOf) return;      // its function's part
        if (m.submodels[id].parent === subId) kids.push(self.vis[id]);
      });
      Object.keys(m.nodes).forEach(function (id) {
        if (self.parentOf(id) !== subId) return;
        // A valve is not a node at all, and its function belongs to its arc.
        if (m.nodes[id].type === 'valve') return;
        if (self.vis[id]) kids.push(self.vis[id]);
        if (self.fn[id]) kids.push(self.fn[id]);
      });
      (this.extra[subId] || []).forEach(function (b) { kids.push(b.id); });
      return kids;
    },

    emitSubmodel: function (id, out) {
      var s = this.m.submodels[id];
      var g = (this.m.layout || {})[id] || {};
      // The box in its PARENT's frame; the extent its contents' own frame
      // spans, larger by its scale where it is drawn smaller than them.
      var p = this.frame(this.parentOf(id));
      var f = this.frame(id);
      var tl = this.local(this.parentOf(id), f.x, f.y);
      var x = tl[0];
      var y = tl[1];
      var w = coord((g.w || 200) / p.k);
      var h = coord((g.h || 130) / p.k);
      var sc = g.scale > 0 ? g.scale : 1;

      out.push('node(' + this.vis[id] + ',submodel,' + list(this.childrenOf(id)) + ','
        + list([
          'complete=true',
          'multiplication_spec=' + this.spec(id),
          'name=' + atom(s.label || id),
          'separate=0',
        ].concat(this.timeBase(id), this.submodelNotes(id))) + ',' + list([
          'bounding_box=[' + x + ',' + y + ',' + coord(x + w) + ',' + coord(y + h) + ']',
          'caption_offset=[0,-8]',
          'internal_extent=[0,0,' + coord(w / sc) + ',' + coord(h / sc) + ']',
        ].concat(g.hide ? ['hide_contents=1'] : [])) + ').');
    },

    /**
     * `step=N`, the time base a submodel runs on, where it is not the model's
     * own (the schema's `timeBase`, "Time base"). Absent means base 1.
     */
    timeBase: function (id) {
      var v = ((this.m.submodels[id] || {}).props || {}).timeBase;
      var n = parseInt(String(v == null ? '' : v), 10);
      // The space matters: `=-` would be one Prolog token.
      return isNaN(n) ? [] : ['step=' + (n < 0 ? ' ' : '') + n];
    },

    /**
     * What the submodel dialog holds besides its kind and time base (the
     * importer's `notesOf`): written only where set, so a model that never
     * used them exports as it did.
     */
    submodelNotes: function (id) {
      var props = (this.m.submodels[id] || {}).props || {};
      var g = (this.m.layout || {})[id] || {};
      return notes(props, g, '=');
    },

    /**
     * A boundary stub. `along` is where it sits on the submodel's edge — purely
     * cosmetic, and we hold the port as a point rather than a perimeter
     * distance, so it is approximated from the port's position and nothing
     * depends on it being right.
     */
    emitBorder: function (b, out) {
      var ports = ((this.m.layout || {}).ports || {})[b.sub] || {};
      var p = ports[b.owner];
      var g = (this.m.layout || {})[b.sub] || {};
      var along = 500;
      if (p && g.w && g.h) {
        var dx = (p.x - ((g.x || 0) - g.w / 2)) / g.w;
        along = Math.max(0, Math.min(999, Math.round(dx * 1000)));
      }
      out.push('node(' + b.id + ',border,[],'
        + list(['complete=true', 'name=' + atom(b.name)]) + ',[along=' + along + ']).');
    },

    run: function () {
      var m = this.m;
      var self = this;
      this.check();
      this.allocate();

      // Arcs FIRST: walking them is what creates the boundary stubs, and a
      // submodel cannot list its children until they all exist.
      Object.keys(m.nodes).forEach(function (id) { self.emitPairing(id); });
      Object.keys(m.arcs).forEach(function (id) { self.emitArc(id); });

      var out = [];
      out.push(SOURCE_LINE + atom(new Date().toString()) + ').');
      out.push('');

      // Everything at the top level, both halves of each pair. An attached
      // function is NOT a root — it belongs to its arc.
      var roots = [];
      Object.keys(m.submodels || {}).forEach(function (id) {
        if (!m.submodels[id].parent && !m.submodels[id].fragmentOf) roots.push(self.vis[id]);
      });
      Object.keys(m.nodes).forEach(function (id) {
        if (self.parentOf(id)) return;
        if (m.nodes[id].type === 'valve') return;
        if (self.vis[id]) roots.push(self.vis[id]);
        if (self.fn[id]) roots.push(self.fn[id]);
      });
      (self.extra[null] || []).forEach(function (b) { roots.push(b.id); });
      out.push('roots(' + list(roots) + ').');
      out.push('');

      out.push('properties(' + list([
        'complete-true',
        'fix_math_args-0',
        'multiplication_spec-[count=[]]',
        'name-' + atom(m.name || m.id || 'Desktop'),
        'separate-0',
      ].concat(notes(m.props || {}, null, '-'))) + ').');
      out.push('');

      Object.keys(m.submodels || {}).forEach(function (id) {
        self.emitSubmodel(id, out);
        // `links` sits with the submodel whose boundary the segments cross.
        if (self.links[id]) out.push('links(' + self.vis[id] + ',' + list(self.links[id]) + ').');

        // `references`: what `refsOf` says, the lists the role indices point
        // into — so written from the same place `refIndex` reads.
        var refs = self.refsOf(id);
        if (refs.length) {
          out.push('references(' + self.vis[id] + ',' + list(refs.map(function (r) {
            if (typeof r === 'object') return 'ancestor(' + r.ancestor + ')';
            // Each submodel names its own segment of a role: the association
            // the last, the base the first (one and the same unless it crosses).
            return 'local(' + (m.arcs[r].to === id ? self.relArc[r] : self.relArcFirst[r]) + ')';
          })) + ').');
        }
      });
      Object.keys(m.nodes).forEach(function (id) {
        self.emitNode(id, out);
        self.emitFunction(id, out);
      });
      Object.keys(self.extra).forEach(function (sub) {
        self.extra[sub].forEach(function (b) { self.emitBorder(b, out); });
      });

      out.push('');
      return out.concat(this.arcLines).join('\n') + '\n';
    },
  };

  // ---- MIME ------------------------------------------------------------

  /** UTF-8 → base64, wrapped at 76 columns as every Simile file is. */
  function base64(text) {
    var bytes = new TextEncoder().encode(text);
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    var b64 = window.btoa(bin);
    var lines = [];
    for (var j = 0; j < b64.length; j += 76) lines.push(b64.substr(j, 76));
    return lines.join('\n');
  }

  function part(boundary, filename, description, body) {
    return ['--' + boundary,
      'MIME-Version: 1.0',
      'Content-Disposition: inline; filename="' + filename + '"',
      'Content-Description: ' + description,
      'Content-Transfer-Encoding: base64',
      'Content-Type: application/x-simile',
      '',
      base64(body),
      ''].join('\n');
  }

  /**
   * A submodel's Notes and Advanced settings, and its shade, as Simile writes
   * them — `key=value` on a submodel, `key-value` in the file-level
   * `properties(…)`, where the WHOLE model's own (`model.props`, the schema's
   * `atTop` fields) go. Written only where set.
   */
  function notes(props, g, sep) {
    var out = [];
    if (props.description) out.push('description' + sep + atom(props.description));
    if (props.comment) out.push('comment' + sep + atom(props.comment));
    if (props.eqnUnits) out.push('eqn_units' + sep + atom(props.eqnUnits));
    if (props.index0) out.push('index0' + sep + atom(props.index0));
    // A colour chosen in the app, else the one Simile's file gave (kept, never drawn).
    if (g && (g.colour || g.fill)) out.push('fill_colour' + sep + atom(g.colour || g.fill));
    var types = String(props.enumTypes || '').split('\n').map(function (line) {
      var at = line.indexOf(':');
      if (at < 1) return '';
      var members = line.slice(at + 1).split(',').map(function (m) { return m.trim(); }).filter(Boolean);
      // A member that is a number is written as one (Jasper's Marine
      // Environments, [3000,0,-43,…]): quoted, "3000" is not a member.
      return atom(line.slice(0, at).trim()) + '-[' + members.map(function (x) {
        return /^-?\d+(\.\d+)?$/.test(x) ? x : atom(x);
      }).join(',') + ']';
    }).filter(Boolean);
    if (types.length) out.push('enum_types' + sep + '[' + types.join(',') + ']');
    return out;
  }

  /**
   * A sketched graph (`props.graph`, see the schema's SKETCH) as Simile's
   * `table_data`, decoded from the catalogue and confirmed against the engine
   * on 2026-10-13 by running one curve under every setting:
   *
   *   table_data=[file='/graph/', data=[Ymax,Ymin,400],
   *               indices=[Xmin,Xmax,400,M], current=[…], units=1, bounds=1, dims=N]
   *
   * `current` holds each point's height as a pixel row on a 400-high pad,
   * counted DOWN from the top — 0 is Ymax, 400 is Ymin. `M` is two settings in
   * one number: 0 truncate, 1 extrapolate, 2 wraparound, plus 4 to round to the
   * nearest point rather than interpolate. (The 400 in `indices` is the pad's
   * width; we write what Simile writes.) Heights are whole pixels in the file,
   * so a curve keeps 1/400 of its range of precision there — the same as a
   * graph drawn in Simile itself.
   */
  function tableData(g) {
    if (!g || !Array.isArray(g.points) || g.points.length < 2) return null;
    var mode = ({ truncate: 0, extrapolate: 1, wraparound: 2 })[g.outside] || 0;
    if (g.between === 'round') mode += 4;
    var rows = g.points.map(function (f) {
      return Math.round((1 - Math.max(0, Math.min(1, Number(f) || 0))) * 400);
    });
    return 'table_data=[' + [
      "file='/graph/'",
      'data=[' + [plNum(g.ymax), plNum(g.ymin), 400].join(',') + ']',
      'indices=[' + [plNum(g.xmin), plNum(g.xmax), 400, mode].join(',') + ']',
      'current=[' + rows.join(',') + ']',
      'units=1', 'bounds=1', 'dims=' + rows.length,
    ].join(',') + ']';
  }

  /**
   * A table read from a data file (`props.table`, see `readTable` in
   * import-simile.js) as Simile's `table_data`, in Simile's order. It goes on
   * the node holding the equation that says `table(…)`, which is where the
   * generator looks for it.
   */
  function tableFromFile(t) {
    if (!t || t.values == null) return null;
    function values(v) {
      return Array.isArray(v) ? '[' + v.map(values).join(',') + ']'
        : (typeof v === 'number' ? plNum(v) : atom(String(v)));
    }
    return 'table_data=[' + [
      'current=' + values(t.values),
      'file=' + atom(String(t.file || '')),
      'data=' + atom(String(t.column || '')),
      'indices=[' + (t.indices || []).map(function (i) { return atom(String(i)); }).join(',') + ']',
      'units=' + (t.units || '1'),
      'bounds=' + (t.bounds || '[int]'),
      'dims=' + (t.dims || '[' + (Array.isArray(t.values) ? t.values.length : 1) + ']'),
    ].join(',') + ']';
  }

  /** A number Prolog will read: no exponent (`1e-7` is not a Prolog number). */
  function plNum(v) {
    var n = Number(v);
    if (!isFinite(n)) return '0';
    var t = String(n);
    if (!/e/i.test(t)) return t;
    return n.toFixed(20).replace(/0+$/, '').replace(/\.$/, '');
  }

  /**
   * Our expression text in the form Simile's file wants. Verbatim but for one
   * thing: a call with no arguments. We write `time()`, as Simile's equation
   * box does; its FILE writes `time('')`, because `time()` is not a Prolog term
   * — the whole line fails to parse and the model will not load ("expression
   * expected"). Every model using `time()` was unrunnable until 2026-10-13.
   * And a name starting with a capital letter is quoted, as Simile quotes it.
   */
  /** Simile's own term for an equation passed through, or null (equation-check.js). */
  function passed(n) {
    return Sienna.equationCheck ? Sienna.equationCheck.passedThrough(n) : null;
  }

  function prologExpr(text) {
    var t = String(text == null ? '' : text).trim();
    var out = '';
    var i = 0;
    while (i < t.length) {
      var c = t.charAt(i);
      var m;
      if (c === "'") {                                   // already a quoted name
        var j = i + 1;
        while (j < t.length && !(t.charAt(j) === "'" && t.charAt(j + 1) !== "'")) j += t.charAt(j) === "'" ? 2 : 1;
        out += t.slice(i, j + 1);
        i = j + 1;
      } else if (c === '"' && (m = /^"[^"]*"/.exec(t.slice(i)))) {
        // A literal such as `"false"` (a boolean or enumerated value), which
        // Simile writes as the ATOM '"false"'; bare, Prolog reads a string,
        // and the generator fails (life_input).
        out += "'" + m[0] + "'";
        i += m[0].length;
      } else if ((m = /^\d+(\.\d+)?([eE][+-]?\d+)?/.exec(t.slice(i)))) {
        out += m[0];                                     // a number, `1E5` included
        i += m[0].length;
      } else if ((m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(t.slice(i)))) {
        var name = m[0];
        i += name.length;
        // `f()` → `f('')`: see above.
        var call = /^\(\s*\)/.exec(t.slice(i));
        if (call) { out += name + "('')"; i += call[0].length; continue; }
        // A name starting with a capital or `_` is a Prolog VARIABLE unless
        // quoted — `0.5*X` binds X to nothing, and the engine then compiled
        // `dXdt = 0.5*dXdt…`, the flow in terms of itself. Simile writes 'X'.
        out += /^[A-Z_]/.test(name) ? "'" + name + "'" : name;
      } else {
        // A sign straight after an operator — `x>-0.1`, `a*-b`, `2^-1` — is
        // written apart from it: Prolog reads neighbouring symbol characters
        // as ONE operator (`>-`, unknown), and the generator then fails
        // without a word (System Zoo's EZ513, 2026-11-20).
        if ((c === '-' || c === '+') && /[<>=*\/^+\-]$/.test(out)) out += ' ';
        out += c;
        i++;
      }
    }
    return out;
  }

  Sienna.exportSimile = {
    isParameter: isParameter,
    isFileParameter: isFileParameter,
    parameterKind: parameterKind,
    /** @returns {string} the model as Simile Prolog */
    prolog: function (model) {
      // Only reads, so memoised: on a large model the same questions are asked
      // of it thousands of times (nkometou: 10 s, and a run's check that the
      // model has not changed exports it too).
      return Sienna.Diagram.memo(function () { return new Emitter(model).run(); });
    },

    /**
     * @returns {string} the model as a `.sml` — the two parts that are load
     * bearing, plus the run settings so the run control opens on sensible
     * numbers rather than the server's defaults.
     */
    sml: function (model, run) {
      var r = run || {};
      var boundary = '----- =_SIENNA' + Date.now().toString(36).toUpperCase();
      var status = 'execTime ' + (r.execTime || 100)
        + ' timeUnit ' + (r.timeUnit || 'unit')
        + ' displayInt ' + (r.displayInt || 1)
        + ' intMethod ' + (r.intMethod || 'Euler')
        + ' phaseList ' + (r.phaseList || 0.1) + '\n';

      return ['MIME-Version: 1.0',
        'Content-Type: multipart/mixed;',
        '              boundary="' + boundary + '"',
        '',
        part(boundary, '/model.pl', 'Simile model', this.prolog(model)),
        part(boundary, '/model.spj', 'Simile package description', PACKAGE_DESC),
        part(boundary, '/model.sts', 'Run Status', status),
        '--' + boundary + '--',
        ''].join('\n');
    },
  };
})(window.Sienna);

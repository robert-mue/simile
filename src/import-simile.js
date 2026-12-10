/**
 * `Sienna.importSimile` — read a Simile model and give back one of ours.
 *
 * The mirror of `src/export-simile.js`, and that file is the specification:
 * every correspondence documented in its header is read here in the opposite
 * direction. Where the two disagree, the exporter is right — it has been run
 * against a live engine and this has not.
 *
 * ## Why this exists
 *
 * Not to open other people's models, though it does that. The exporter has four
 * fixtures and produces models that compile and run, and item 31 still shipped
 * a bug — `value=a>b` — that compiled, ran, and was wrong. What catches that
 * class of thing is a ROUND TRIP: `.pl` → our JSON → `.pl`, over the 72 models
 * of the catalogue, comparing structure at both ends. This is the missing half.
 *
 * ## What it reads
 *
 *   - `.pl` — Simile Prolog, the form the catalogue is in.
 *   - `.sml` — the MIME container, whose model part is found BY CONTENT (the
 *     part whose body starts `source(program=`), never by position: real files
 *     order their parts differently and carry up to six of them.
 *
 * ## The surface reader is deliberately not a Prolog parser
 *
 * A clause is `functor(arg,arg,…).`, an argument is text balanced across
 * `()[]''`, and that is the whole grammar we need. In particular `value=…` is
 * NOT parsed: the right-hand side is kept as raw text, because it is already an
 * expression in the language our own PEG accepts, and re-printing a parsed term
 * would introduce exactly the spacing and parenthesisation differences a round
 * trip is trying to detect. What we store is what the file said.
 *
 * ## The four things that have to be undone
 *
 *   1. **A valued element is two nodes.** A `function` node is not an element
 *      here; it is where a `variable`'s equation and units live. Each is paired
 *      to its visible node by an influence FROM the function — and to a flow by
 *      the flow's `attached=[…]`, or (older files) by an influence from the
 *      function to the ARC id. Both spellings appear in the catalogue.
 *   2. **Influences terminate on functions.** So a segment landing on a
 *      function node is really an influence into that function's owner.
 *   3. **A flow has no valve.** The arc's `name` and its attached function's
 *      `value` are our valve's label and rate.
 *   4. **A cross-boundary influence is a chain.** `links(S,[Up-Down,…])` pairs
 *      consecutive segments; walking `prev` back from the segment that carries
 *      the `role` recovers the single arc we store. The `border` nodes the
 *      chain passes through are not elements and are dropped — we derive ports
 *      from containment (DESIGN-diagram §13), so they come back on export.
 *
 * ## Coordinates
 *
 * Simile stores a child's `centre` relative to its submodel's frame; we store
 * absolute positions. A submodel's box is in its parent's frame, and its own
 * frame maps `internal_extent` onto that box — scaled, where the box is the
 * smaller (Simile draws the contents shrunk; nkometou does it to 71 of 99).
 * So a frame is an origin and a scale, composed down the containment tree
 * (`origin`), and the scale is kept as the submodel's `scale` so its contents
 * are DRAWN that size too. Read off the files rather than assumed —
 * `test02_1submodel_1.pl` has a 252-wide box and a `[0,0,252,206]` extent.
 *
 * ## Names
 *
 * A label is an equation name (§14), so ours may hold only `[A-Za-z0-9_]` and
 * may not start with a digit. Simile's may hold anything — `Next to`, `spark?`
 * — but its OWN equations already refer to the substituted form (`spark_`), as
 * `src/schema/simile-v1.js` records. So we make the same substitution rather
 * than inventing one: the equations that arrive with the model keep working.
 * Every substitution is reported.
 *
 * ## What is dropped, and said out loud
 *
 * `spec` (the user's typed text beside the parsed value), `min_val` and
 * `max_val` on anything but a variable (a variable keeps them as its range),
 * `fill_colour`, `comment`, `course`, `curve`, `caption_offset`, `enum_types`,
 * `enabled_roles`. (`use_sofar` was dropped too, until Jasper's GoMe_allin1
 * showed it load-bearing: kept as an influence's `useSofar`.) None is load-bearing for a run — question 6 of
 * `NOTE-questions-for-developer.md` asks the developer to confirm that, and
 * until he does, dropping them silently would be the wrong shape of wrong. The
 * report lists what went.
 *
 * ## Usage
 *
 *     var r = Sienna.importSimile.read(text);   // {model, notes, stats}
 *     Sienna.importSimile.install('models/x', r.model);
 *
 * Classic script; no imports/exports.
 */
(function (Sienna) {
  'use strict';

  // Simile spellings we map onto our own node types. The population symbols are
  // the four whose spellings are INFERRED, not confirmed — §A2 of the questions
  // note. They are imported (a diagram you can look at and correct beats a
  // refusal) and every one of them is reported, so a round trip fails loudly at
  // the export end rather than quietly here.
  var NODE_TYPE = {
    // SIMILE's spelling on the left, ours on the right. `compartment` is the
    // format's word and stays; `stock` is ours (see the exporter's table).
    compartment: 'stock',
    variable: 'variable',
    cloud: 'cloud',
    condition: 'condition',
    // Read and drawn, though the editor cannot create one — see the schema.
    // Until 2026-08-13 this was dropped as unsupported, which made
    // `BallBerry4aP` round-trip "identical" having silently lost an alarm and
    // its three influences.
    alarm: 'alarm',
  };
  var INFERRED_TYPE = {
    creation: 'initialiser',
    loss: 'exterminator',
    immigration: 'migrator',
    reproduction: 'reproduction',
  };

  // Where each type keeps the equation its function node holds.
  var EXPR_FIELD = {
    stock: 'initial', variable: 'value', condition: 'expr', valve: 'rate',
    initialiser: 'expr', exterminator: 'expr', migrator: 'expr', reproduction: 'expr',
    alarm: 'expr',
  };

  /** Types whose function carries `units=boolean` rather than `units=1`. */
  var BOOLEAN_TYPE = { condition: true, alarm: true };

  var DROPPED = ['spec', 'min_val', 'max_val', 'fill_colour', 'comment', 'course',
    'curve', 'caption_offset', 'enum_types', 'enabled_roles',
    'separate', 'complete', 'bounding_box', 'internal_extent', 'centre', 'along',
    'attached', 'name', 'role', 'multiplication_spec', 'units', 'value'];

  // ---- the surface reader ------------------------------------------------

  /**
   * Walk `text` from `i`, returning the index just past the balanced region.
   * Quoted atoms are opaque, and `''` inside one is an escaped quote — which is
   * why this cannot be a regexp.
   */
  function skip(text, i) {
    var depth = 0;
    while (i < text.length) {
      var c = text.charAt(i);
      if (c === "'") {
        i++;
        while (i < text.length) {
          if (text.charAt(i) === "'") {
            if (text.charAt(i + 1) === "'") { i += 2; continue; }
            i++; break;
          }
          i++;
        }
        continue;
      }
      // Braces too: Simile 7.5 writes an array indexed by names as a Prolog
      // curly term, `value={'"Silt"':0.005,'"Fine Sand"':0.1}`, whose commas
      // are not the property list's (GoMe_allin1, 2026-12-09).
      if (c === '(' || c === '[' || c === '{') depth++;
      else if (c === ')' || c === ']' || c === '}') { depth--; if (depth === 0) return i + 1; }
      i++;
    }
    return i;
  }

  /** Split at top-level occurrences of a single-character separator. */
  function splitTop(text, sep) {
    var out = [];
    var start = 0;
    var i = 0;
    while (i < text.length) {
      var c = text.charAt(i);
      if (c === "'" || c === '(' || c === '[' || c === '{') {
        var j = c === "'" ? i : i;
        i = c === "'" ? quoteEnd(text, i) : skip(text, j);
        continue;
      }
      if (c === sep) { out.push(text.slice(start, i)); start = i + 1; }
      i++;
    }
    out.push(text.slice(start));
    return out;
  }

  function quoteEnd(text, i) {
    i++;
    while (i < text.length) {
      if (text.charAt(i) === "'") {
        if (text.charAt(i + 1) === "'") { i += 2; continue; }
        return i + 1;
      }
      i++;
    }
    return i;
  }

  /** `'[a,b(c),d]'` → `['a','b(c)','d']`; anything else → `[]`. */
  function items(raw) {
    var t = String(raw == null ? '' : raw).trim();
    if (t.charAt(0) !== '[' || t.charAt(t.length - 1) !== ']') return [];
    var inner = t.slice(1, -1).trim();
    if (!inner) return [];
    return splitTop(inner, ',').map(function (s) { return s.trim(); });
  }

  var ESCAPE = { n: '\n', t: '\t', r: '\r', a: '\x07', b: '\b', f: '\f', v: '\v' };

  /**
   * Strip one layer of `'…'`, undoubling internal quotes and decoding the
   * backslash escapes.
   *
   * `\n` is not decoration. A third of `johadP`'s labels contain one —
   * `name='water\ndepth'` is Simile wrapping a two-word label onto two lines —
   * and leaving the escape undecoded turned every one of them into a name with
   * a spurious letter in it (`water_ndepth`), which is a corrupted equation
   * identifier, not a cosmetic blemish. Decoded, the newline becomes `_` by the
   * ordinary naming rule and the label reads `water_depth`, which is what
   * Simile's own equations already call it.
   *
   * Found by looking at an imported model on screen. No count of nodes and arcs
   * would have shown it.
   */
  function unquote(raw) {
    var t = String(raw == null ? '' : raw).trim();
    if (t.charAt(0) !== "'" || t.length < 2) return t;
    // The opening quote must close at the very END, or this is not one atom.
    // `'A_Q'*'Gs'` starts and ends with a quote and is an EXPRESSION; testing
    // only the two end characters stripped them and left `A_Q'*'Gs`, which
    // corrupted 111 of the catalogue's equations and looked from the outside
    // like a hole in our grammar.
    if (quoteEnd(t, 0) !== t.length) return t;
    return t.slice(1, -1).replace(/''/g, "'").replace(/\\(.)/g, function (m, c) {
      return Object.prototype.hasOwnProperty.call(ESCAPE, c) ? ESCAPE[c] : c;
    });
  }

  /**
   * A property list — `[complete=true,name=level,value=(a>b)]` — as an object,
   * the value kept as raw text. The separator is `=` in node and arc terms and
   * `-` in the file-level `properties(…)`.
   *
   * The split is at the FIRST top-level separator that is not part of a
   * comparison: `value=a==b` must not be read as key `value`, value `=b`.
   */
  function pairs(raw, sep) {
    var out = {};
    items(raw).forEach(function (entry) {
      var i = firstSep(entry, sep);
      if (i < 0) { out[entry.trim()] = ''; return; }
      out[entry.slice(0, i).trim()] = entry.slice(i + 1).trim();
    });
    return out;
  }

  function firstSep(entry, sep) {
    var depth = 0;
    var i = 0;
    while (i < entry.length) {
      var c = entry.charAt(i);
      if (c === "'") { i = quoteEnd(entry, i); continue; }
      if (c === '(' || c === '[') depth++;
      else if (c === ')' || c === ']') depth--;
      else if (c === sep && depth === 0) {
        // `==`, `>=`, `=<`, `=:=`, `\=` are one token, not a separator.
        var before = entry.charAt(i - 1);
        var after = entry.charAt(i + 1);
        if ('=<>\\:'.indexOf(before) < 0 && '=<>:'.indexOf(after) < 0) return i;
      }
      i++;
    }
    return -1;
  }

  /**
   * The clauses of a file: `functor(arg,…).` with the arguments unparsed.
   * A clause ends at a `.` that is at top level and followed by whitespace —
   * the same rule Prolog itself uses, and the reason `3.5` does not end one.
   */
  function clauses(text) {
    var out = [];
    var i = 0;
    while (i < text.length) {
      var c = text.charAt(i);
      if (c === '%') { while (i < text.length && text.charAt(i) !== '\n') i++; continue; }
      if (/\s/.test(c)) { i++; continue; }

      var m = /^[a-z][A-Za-z0-9_]*/.exec(text.slice(i));
      if (!m) { i++; continue; }
      var functor = m[0];
      var open = i + functor.length;
      if (text.charAt(open) !== '(') { i = open; continue; }
      var close = skip(text, open);
      out.push({ functor: functor, args: splitTop(text.slice(open + 1, close - 1), ',') });
      i = close;
      while (i < text.length && text.charAt(i) !== '.') i++;   // past the full stop
      i++;
    }
    return out;
  }

  /**
   * The model part of a `.sml`. Found by content — the part whose decoded body
   * starts `source(program=` — because real files put their six parts in no
   * fixed order. A `.pl` is passed through unchanged.
   */
  function unwrap(text) {
    if (/^\s*source\s*\(\s*program/.test(text)) return text;
    var bound = /boundary="([^"]+)"/.exec(text);
    if (!bound) return text;
    var parts = text.split('--' + bound[1]);
    for (var i = 0; i < parts.length; i++) {
      var blank = parts[i].indexOf('\n\n');
      if (blank < 0) continue;
      var body = parts[i].slice(blank + 2);
      var head = parts[i].slice(0, blank);
      var decoded = /base64/i.test(head) ? debase64(body)
        : /quoted-printable/i.test(head) ? deqp(body) : body;
      if (/^\s*source\s*\(\s*program/.test(decoded)) return decoded;
    }
    throw new Error('No Simile model part in this .sml — no part begins "source(program=".');
  }

  function debase64(body) {
    var bin = window.atob(body.replace(/\s+/g, ''));
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  /**
   * Quoted-printable (RFC 2045 6.7), which Simile 7.5 uses for the model part
   * (Jasper's GoMe_allin1.sml, 2026-12-08: `name=3D'…'`, long lines broken
   * with a trailing `=`). Soft line breaks go, `=XX` becomes the byte XX, and
   * the bytes are read as UTF-8, as debase64's are.
   */
  function deqp(body) {
    var s = body.replace(/=\r?\n/g, '');
    var bytes = [];
    for (var i = 0; i < s.length; i++) {
      var c = s.charAt(i);
      if (c === '=' && /^[0-9A-Fa-f]{2}$/.test(s.substr(i + 1, 2))) {
        bytes.push(parseInt(s.substr(i + 1, 2), 16));
        i += 2;
      } else {
        var code = s.charCodeAt(i);
        if (code < 128) bytes.push(code);
        else new TextEncoder().encode(c).forEach(function (b) { bytes.push(b); });
      }
    }
    return new TextDecoder().decode(new Uint8Array(bytes));
  }

  // ---- the conversion ----------------------------------------------------

  function Importer(text) {
    this.text = unwrap(text);
    this.N = {};          // simile node id -> {type, kids, p, g}
    this.A = {};          // simile arc id  -> {from, to, type, p, g}
    this.nodeIds = [];
    this.arcIds = [];
    this.links = {};      // simile submodel id -> [[upstream, downstream], …]
    this.refs = {};       // simile submodel id -> [relation arc ids]
    this.roots = [];
    this.title = '';
    this.notes = [];
  }

  Importer.prototype = {
    note: function (kind, text) {
      this.notes.push({ kind: kind, text: text });
    },

    read: function () {
      var self = this;
      clauses(this.text).forEach(function (c) {
        var a = c.args;
        if (c.functor === 'node' && a.length >= 5) {
          self.N[a[0].trim()] = {
            type: a[1].trim(), kids: items(a[2]),
            p: pairs(a[3], '='), g: pairs(a[4], '='),
          };
          self.nodeIds.push(a[0].trim());
        } else if (c.functor === 'arc' && a.length >= 5) {
          self.A[a[0].trim()] = {
            from: a[1].trim(), to: a[2].trim(), type: a[3].trim(),
            p: pairs(a[4], '='), g: pairs(a[5] || '[]', '='),
          };
          self.arcIds.push(a[0].trim());
        } else if (c.functor === 'links' && a.length >= 2) {
          self.links[a[0].trim()] = items(a[1]).map(function (pair) {
            var half = splitTop(pair, '-').map(function (s) { return s.trim(); });
            return [half[0], half[1]];
          });
        } else if (c.functor === 'references' && a.length >= 2) {
          self.refs[a[0].trim()] = items(a[1]).map(function (r) {
            var m = /^local\((.+)\)$/.exec(r.trim());
            return m ? m[1].trim() : r.trim();   // `obsolete`, `ancestor(0)` kept in place
          });
        } else if (c.functor === 'roots') {
          self.roots = items(a[0]);
        } else if (c.functor === 'properties') {
          var top = pairs(a[0], '-');
          self.title = unquote(top.name || '');
          self.top = top;
        }
      });
      return this;
    },

    // ---- containment -----------------------------------------------------

    /** simile id → its containing submodel's simile id, or null at the top. */
    buildParents: function () {
      var self = this;
      this.parent = {};
      this.roots.forEach(function (id) { self.parent[id] = null; });
      this.nodeIds.forEach(function (id) {
        if (self.N[id].type !== 'submodel') return;
        self.N[id].kids.forEach(function (k) { self.parent[k] = id; });
      });
      // Anything named by nothing is treated as top-level rather than dropped:
      // losing an element silently is the one outcome worse than a stray one.
      this.nodeIds.forEach(function (id) {
        if (!(id in self.parent)) self.parent[id] = null;
      });
    },

    /**
     * A submodel's scale: its box over its internal extent — how much smaller
     * Simile draws its contents than they are. One number: Simile's are the
     * same across and down to within its rounding (2% on nkometou), and a
     * scale within half a percent of 1 is 1.
     */
    scaleIn: function (subId) {
      var g = this.N[subId] ? this.N[subId].g : {};
      var bb = nums(g.bounding_box);
      var ie = nums(g.internal_extent);
      var iw = (ie[2] || 0) - (ie[0] || 0);
      var ih = (ie[3] || 0) - (ie[1] || 0);
      if (!(iw > 0) || !(ih > 0) || bb.length < 4) return 1;
      var s = (((bb[2] - bb[0]) / iw) + ((bb[3] - bb[1]) / ih)) / 2;
      return s > 0 && Math.abs(s - 1) > 0.005 ? s : 1;
    },

    /**
     * A submodel's internal coordinate frame, absolute: where its internal
     * (0,0) lands, `x`/`y`, and how big one of its units is drawn, `k`.
     * Simile places the internal extent's corner at the box's, scaled by
     * `scaleIn`; frames compose down the containment tree.
     */
    origin: function (subId) {
      if (subId == null) return { x: 0, y: 0, k: 1 };
      this._org = this._org || {};
      if (this._org[subId]) return this._org[subId];
      var base = this.origin(this.parent[subId] == null ? null : this.parent[subId]);
      var g = this.N[subId] ? this.N[subId].g : {};
      var bb = nums(g.bounding_box);
      var ie = nums(g.internal_extent);
      var s = this.scaleIn(subId);
      var o = {
        x: base.x + base.k * ((bb[0] || 0) - (ie[0] || 0) * s),
        y: base.y + base.k * ((bb[1] || 0) - (ie[1] || 0) * s),
        k: base.k * s,
      };
      this._org[subId] = o;
      return o;
    },

    /**
     * A node's absolute centre. The oldest files (lamos1a, 2003) give a node
     * no `centre`, only a `bounding_box`; no file gives both. Its middle, then.
     */
    centre: function (id) {
      var g = (this.N[id] || {}).g || {};
      var c = nums(g.centre);
      var bb = nums(g.bounding_box);
      if (c.length < 2 && bb.length >= 4) c = [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2];
      var o = this.origin(this.parent[id] == null ? null : this.parent[id]);
      return { x: o.x + o.k * (c[0] || 0), y: o.y + o.k * (c[1] || 0) };
    },

    // ---- names -----------------------------------------------------------

    /**
     * Simile's name made legal as one of ours — the substitution Simile itself
     * already makes inside equations, so nothing that arrives stops resolving.
     */
    name: function (raw) {
      var t = unquote(raw).trim();
      if (!t) return '';
      var safe = t.replace(/[^A-Za-z0-9_]/g, '_');
      if (/^[0-9]/.test(safe)) safe = '_' + safe;
      if (safe !== t) this.note('renamed', '"' + t + '" → "' + safe + '"');
      return safe;
    },

    // ---- the build -------------------------------------------------------

    build: function () {
      var self = this;
      this.buildParents();

      var m = Sienna.Diagram.emptyModel('imported', { name: this.title || 'Imported' });
      this.m = m;
      // The model as the top-level submodel: what Simile's file-level
      // `properties(…)` holds that a submodel's dialog holds too (the
      // schema's `atTop` fields), into the model's own props.
      var top = this.top || {};
      var topProps = {};
      var comment = top.comment == null ? '' : unquote(top.comment);
      if (comment) topProps.comment = comment;
      if (top.eqn_units != null && unquote(top.eqn_units)) topProps.eqnUnits = unquote(top.eqn_units);
      if (top.index0 != null && unquote(top.index0)) topProps.index0 = unquote(top.index0);
      var topTypes = enumTypes(top.enum_types);
      if (topTypes) topProps.enumTypes = topTypes;
      if (Object.keys(topProps).length) m.props = topProps;
      this.ours = {};     // simile id -> our id
      this.n = { node: 0, submodel: 0, arc: 0 };

      this.useLog = [];
      this.pairFunctions();
      this.buildChains();
      this.makeSubmodels();
      this.makeNodes();
      this.makeFlows();
      this.placeFragments();
      this.makeRelations();
      this.makeInfluences();
      this.plainSizes();
      this.plainKinds();
      this.reportDropped();

      return m;
    },

    /**
     * `size('decision\nadoption')` — a submodel's number of instances, as a
     * dimension in units or in another submodel's size — names the submodel
     * by its Simile caption, which we renamed (`name`): so the reference is
     * renamed with it, or the generator cannot resolve it
     * (`failed_ref_in_dimensions`, nkometou).
     */
    plainSizes: function () {
      var m = this.m;
      var fix = function (text) {
        return String(text).replace(/size\(\s*('(?:[^']|'')*')\s*\)/g, function (all, q) {
          var safe = unquote(q).trim().replace(/[^A-Za-z0-9_]/g, '_');
          return 'size(' + (/^[0-9]/.test(safe) ? '_' + safe : safe) + ')';
        });
      };
      var self = this;
      Object.keys(m.nodes).forEach(function (id) {
        var p = m.nodes[id].props;
        if (p && p.units) p.units = fix(p.units);
        // In equations too (Jasper's `size('Marine Locations')`), and in
        // Simile's own term where one is kept to be passed through.
        var f = EXPR_FIELD[m.nodes[id].type];
        if (p && f && p[f]) p[f] = fix(p[f]);
        if (self.terms && self.terms[id] != null) self.terms[id] = fix(self.terms[id]);
      });
      Object.keys(m.submodels || {}).forEach(function (id) {
        var p = m.submodels[id].props;
        if (p && p.dimensions) p.dimensions = fix(p.dimensions);
      });
    },

    /**
     * A variable's kind is kept only where it says something: where the rule
     * for a variable that has none (`parameterKind` in export-simile.js — a
     * number, a range, nothing influencing it) would read it otherwise. So
     * a derived variable carries none, nor a slider's parameter, and a model
     * written before kinds were held comes back as it went.
     */
    plainKinds: function () {
      var m = this.m;
      var kindOf = Sienna.exportSimile && Sienna.exportSimile.parameterKind;
      if (!kindOf) return;
      Object.keys(m.nodes).forEach(function (id) {
        var props = m.nodes[id].props;
        if (!props || props.paramKind == null) return;
        var kind = props.paramKind;
        delete props.paramKind;
        if (kindOf(m, id) !== kind) props.paramKind = kind;
      });
    },

    mint: function (fam) {
      return fam + (++this.n[fam]);
    },

    put: function (fam, el, geom) {
      var id = this.mint(fam);
      if (el.props && el.props.__term != null) {
        this.terms = this.terms || {};
        this.terms[id] = el.props.__term;
      }
      this.m[fam === 'submodel' ? 'submodels' : fam + 's'][id] = el;
      if (geom) this.m.layout[id] = geom;
      return id;
    },

    /**
     * Which visible element each `function` node belongs to.
     *
     * An influence FROM a function is normally the pairing that joins an
     * equation to the variable it belongs to — but not when that function is a
     * flow's RATE. A rate can feed another equation, and where Simile draws
     * that influence changed between file formats:
     *
     *   - **9.0** drew it from the flow ARC (`edinburgh1`'s
     *     `arc(arc00047,arc00045,node00027,influence,…)`).
     *   - **11.4** draws it from the rate FUNCTION.
     *
     * Reading the newer spelling as a pairing cost `johadP` twelve arcs — every
     * influence into or out of a flow rate — and set `ownerOf` to nonsense
     * besides. So the rate functions are collected FIRST, and pass three skips
     * them. Found by diffing a 2008 model against its 2026 re-save, which is
     * the one thing that could have found it.
     */
    pairFunctions: function () {
      var self = this;
      this.ownerOf = {};      // function node -> visible node id
      this.rateOf = {};       // flow arc id   -> function node
      this.pairing = {};      // arcs that are only a pairing, not an influence
      this.isRate = {};       // function node -> true, if it is some flow's rate

      // 1. `attached=[fn]` on the flow arc. 11.4 writes it on every segment.
      this.arcIds.forEach(function (id) {
        var a = self.A[id];
        if (a.type !== 'flow') return;
        var att = items(a.p.attached)[0];
        if (att) { self.rateOf[id] = att; self.isRate[att] = true; }
      });

      // 2. The older spelling: an influence from the function to the flow ARC.
      this.arcIds.forEach(function (id) {
        var a = self.A[id];
        if (a.type !== 'influence') return;
        var src = self.N[a.from];
        if (!src || src.type !== 'function') return;
        if (!self.A[a.to] || self.A[a.to].type !== 'flow') return;
        self.pairing[id] = true;
        self.rateOf[a.to] = a.from;
        self.isRate[a.from] = true;
      });

      // 3. Everything else out of a function is the pairing to its own visible
      //    node — unless the function is a rate, in which case it is a real
      //    influence carrying that rate somewhere else.
      this.arcIds.forEach(function (id) {
        var a = self.A[id];
        if (a.type !== 'influence' || self.pairing[id]) return;
        var src = self.N[a.from];
        if (!src || src.type !== 'function' || self.isRate[a.from]) return;
        self.pairing[id] = true;
        self.ownerOf[a.from] = a.to;
      });
    },

    /**
     * `links(S,[Up-Down,…])`, read as "what comes before what".
     *
     * FLOWS are segmented too, which the exporter does not yet know: `johadP`
     * runs `overflow` out of a population `Johad`, across the root, and into
     * `River` as three arcs paired under two submodels. So the walk is shared,
     * and a chain is identified by its LAST segment — the one that is nobody's
     * upstream. Source-side segments are shared between consumers, so `prev` is
     * many-to-one in that direction and only the backwards walk is unambiguous.
     */
    buildChains: function () {
      var self = this;
      this.prev = {};
      this.isUpstream = {};
      this.stub = {};
      Object.keys(this.links).forEach(function (sub) {
        self.links[sub].forEach(function (pair) {
          self.prev[pair[1]] = pair[0];
          self.isUpstream[pair[0]] = true;

          // A boundary stub, whatever the file calls it. 9.0 and later declare
          // it `border`; PRE-9.0 FILES WRITE A PLAIN `variable` in the same
          // position, which §A4 of the questions note guessed was legacy and
          // Simile 7.4 confirms by converting them on load — `lamos1a` has 142
          // variables and no borders in 2003, and 60 variables and 82 borders
          // after a re-save, the 82 being exactly the difference.
          //
          // They are identifiable without trusting the type: a `links` pair
          // names the segments either side of one boundary, and of the two
          // inner ends one is the submodel's own node and the other is the
          // stub. Reading them as real variables gave `lamos1a` 82 phantom
          // elements with no equation — which is also why it was refused for
          // "element left unfinished".
          var up = self.A[pair[0]];
          var down = self.A[pair[1]];
          if (!up || !down) return;
          if (down.from === sub) self.stub[up.to] = true;        // leaving
          else if (up.to === sub) self.stub[down.from] = true;   // entering
        });
      });
    },

    /** Every segment of the chain ending at `id`, source-side first. */
    chain: function (id) {
      var out = [id];
      var guard = 0;
      while (this.prev[out[0]] && guard++ < 200) out.unshift(this.prev[out[0]]);
      return out;
    },

    /**
     * The equation and units for an element — from its function node, or from
     * the element itself.
     *
     * A `variable` may carry `value` and `units` DIRECTLY, with no function node
     * at all: `chao.pl` writes `node(node00060,variable,…,[…,name=gain,units=1,
     * value= 1.5],…)`. Every model in the catalogue that our exporter refused
     * for "has no value" was one of these, so it is not a rare spelling — it is
     * what Simile does for a constant, and the function node is what it does for
     * an expression. The function wins where both exist.
     */
    fnProps: function (fnId, type, ownId) {
      var out = {};
      var field = EXPR_FIELD[type];
      var f = this.N[fnId];
      var own = this.N[ownId];
      // No function node and no value — a file parameter — still has units, and
      // they are its shape (`array(1,5)`).
      var src = (f && f.p.value != null) ? f.p : (own && own.p.value != null ? own.p : (f || own || {}).p);
      if (!src) return out;
      if (field && src.value != null) {
        out[field] = strip(src.value);
        // Simile's own term, kept until build() decides whether the app can
        // read the equation (passThrough); never stored under this name.
        // Outer brackets off: the exporter writes `value=(term)`, and kept
        // they grew by one pair every round trip.
        var term = String(src.value).trim();
        while (term.charAt(0) === '(' && skip(term, 0) === term.length && term.slice(1, -1).trim()) {
          term = term.slice(1, -1).trim();
        }
        Object.defineProperty(out, '__term', { value: term, enumerable: false });
      }

      // `units` is dropped when it is exactly what the exporter would have
      // supplied anyway — `1` for a valued element, `boolean` for a condition.
      // Keeping it would put a `units` field on every element of every imported
      // model and make the round trip differ from itself: our four fixtures
      // hold no units and came back holding `1`. A real unit (`kg/ha`, `Kl`)
      // is kept, which is the whole distinction worth drawing.
      // A variable's range — a slider's ends, if it is a parameter (see
      // `isParameter` in export-simile.js). Elsewhere Simile also writes one
      // on rates and initial values; we have nowhere to keep those, and they
      // are reported with the rest of what is dropped.
      if (type === 'variable') {
        var lo = src.min_val != null ? src.min_val : (own && own.p.min_val);
        var hi = src.max_val != null ? src.max_val : (own && own.p.max_val);
        if (lo != null && String(lo).trim() !== '') out.min = strip(lo);
        if (hi != null && String(hi).trim() !== '') out.max = strip(hi);
        this.ranged = this.ranged || {};          // kept, so not reported dropped
        if (fnId) this.ranged[fnId] = true;
        if (ownId) this.ranged[ownId] = true;
      }

      var units = src.units != null ? src.units : ((own && own.p.units) || null);
      // A pre-9.0 array variable: `multiplication_spec=[count=[4]]` on the
      // variable itself, where later files write `units=array(1,4)` (Simile
      // converts it on load; test02_1submodel). It is that variable's shape.
      var oldCount = own && type === 'variable' && /count=\[([^\]]+)\]/.exec(String(own.p.multiplication_spec || ''));
      if (oldCount && !/^\s*array\s*\(/.test(String(units || ''))) {
        units = oldCount[1].split(',').reverse().reduce(function (u, n) {
          return 'array(' + u + ',' + n.trim() + ')';
        }, String(units || '1'));
      }
      if (units != null && units !== '') {
        var u = unquote(units);
        // A variable whose equation itself gives true or false is written
        // `boolean` by the exporter (Diagram.isBooleanValued), so it is
        // dropped there too; one that is boolean only through a name keeps it.
        var supplied = BOOLEAN_TYPE[type]
          || (type === 'variable' && out.value != null && Sienna.Diagram.isBooleanExpression(out.value))
          ? 'boolean' : '1';
        if (u !== supplied) out.units = u;
      }

      // `table_data` is one of two things. A sketched graph (`file='/graph/'`;
      // the format is documented beside its writer, `tableData` in
      // export-simile.js). Or a TABLE read from a data file
      // (`file='C:/…/x.csv'`, a column of it, `table(…)` in the equation),
      // whose values as last read are in the model — see `readTable`.
      var tdRaw = (f && f.p.table_data) || (own && own.p.table_data);
      if (tdRaw != null) {
        var g = readGraph(tdRaw);
        var tab = g ? null : readTable(tdRaw);
        if (g) out.graph = g;
        else if (tab) out.table = tab;
        else this.note('ignored', '`table_data` on ' + (own ? unquote(own.p.name || ownId) : fnId)
          + ' — in a form not understood');
      }
      return out;
    },

    /**
     * What Simile's submodel dialog holds besides its kind: its Notes and
     * Advanced fields, into `props`, and its shade and Hide contents, into
     * layout. All kept for the dialog, and written back.
     */
    notesOf: function (id, props, geom) {
      var p = this.N[id].p;
      ['description', 'comment'].forEach(function (k) {
        var t = p[k] == null ? '' : unquote(p[k]);
        if (t) props[k] = t;
      });
      if (p.eqn_units != null && unquote(p.eqn_units)) props.eqnUnits = unquote(p.eqn_units);
      if (p.index0 != null && unquote(p.index0)) props.index0 = unquote(p.index0);
      var types = enumTypes(p.enum_types);
      if (types) props.enumTypes = types;
      var fill = p.fill_colour == null ? '' : unquote(p.fill_colour);
      if (fill) geom.fill = fill;
      if (parseInt(String(this.N[id].g.hide_contents || '0'), 10) === 1) geom.hide = true;
    },

    makeSubmodels: function () {
      var self = this;
      this.nodeIds.forEach(function (id) {
        if (self.N[id].type !== 'submodel') return;
        var g = self.N[id].g;
        var bb = nums(g.bounding_box);
        var o = self.origin(self.parent[id] == null ? null : self.parent[id]);
        // The box as drawn: in its parent's frame, so at its parent's scale.
        // A box with no size gets a usable one.
        var w = bb.length < 4 || bb[2] <= bb[0] ? 40 : o.k * (bb[2] - bb[0]);
        var h = bb.length < 4 || bb[3] <= bb[1] ? 30 : o.k * (bb[3] - bb[1]);
        var geom = { x: o.x + o.k * (bb[0] || 0) + w / 2, y: o.y + o.k * (bb[1] || 0) + h / 2, w: w, h: h };
        var s = self.scaleIn(id);
        if (s !== 1) geom.scale = s;
        var kind = self.kindOf(id);
        // The time base it runs on (`step=2`); none means its parent's.
        var step = parseInt(String(self.N[id].p.step == null ? '' : self.N[id].p.step), 10);
        if (!isNaN(step)) kind.props.timeBase = String(step);
        self.notesOf(id, kind.props, geom);
        self.ours[id] = self.put('submodel', {
          kind: kind.kind,
          parent: null,                    // filled in once every id exists
          label: self.name(self.N[id].p.name || id),
          props: kind.props,
        }, geom);
      });
      // Parents second: a submodel may be listed before the one containing it.
      this.nodeIds.forEach(function (id) {
        if (self.N[id].type !== 'submodel') return;
        var p = self.parent[id];
        self.m.submodels[self.ours[id]].parent = p == null ? null : (self.ours[p] || null);
      });
    },

    /**
     * A fragment function's submodel (`delayf`'s, from Simile's Functions/
     * Fragments: Jasper's "Depreciation rate.frag1") is listed as a PART of
     * the function node using it, not of a submodel. It is kept beside the
     * element that function belongs to (same parent), marked `fragmentOf`
     * that element, so the exporter can put it back under the function.
     */
    placeFragments: function () {
      var self = this;
      this.nodeIds.forEach(function (fn) {
        var F = self.N[fn];
        if (!F || F.type !== 'function' || !F.kids.length) return;
        var owner = self.valveFor && self.valveFor[fn];
        if (!owner) {
          var sim = self.nodeIds.filter(function (x) {
            return x !== fn && self.N[x].type !== 'function' && self.ownerOf2(x) === fn;
          })[0];
          owner = sim && self.ours[sim];
        }
        if (!owner || !self.m.nodes[owner]) return;
        F.kids.forEach(function (k) {
          var sub = self.ours[k] && self.m.submodels[self.ours[k]];
          if (!sub) return;
          sub.fragmentOf = owner;
          sub.parent = self.m.nodes[owner].parent || null;
        });
      });
    },

    /** `multiplication_spec` → our membership kind. */
    kindOf: function (id) {
      var spec = pairs(this.N[id].p.multiplication_spec || '[]', '=');
      var label = unquote(this.N[id].p.name || id);
      if ('type' in spec) {
        if (spec.type === 'population') return { kind: 'population', props: {} };
        if (spec.type === 'records') return { kind: 'records', props: {} };
        this.note('unsupported',
          'submodel "' + label + '" is `type=' + spec.type
          + '`, which our editor has no kind for — imported as a single instance');
        return { kind: 'single', props: {} };
      }
      var count = items(spec.count == null ? '[]' : spec.count);
      if (!count.length) return { kind: 'single', props: {} };
      // Multi-dimensional membership is a comma-separated list in one field,
      // which is how our `dimensions` field already reads it.
      return { kind: 'fixed-membership', props: { dimensions: count.join(',') } };
    },

    makeNodes: function () {
      var self = this;
      this.nodeIds.forEach(function (id) {
        var n = self.N[id];
        if (n.type === 'submodel' || n.type === 'function') return;
        // A border is a segment stub, not an element: we derive ports from
        // containment instead (§13), so they are rebuilt on the way out. The
        // `stub` test catches the pre-9.0 spelling, where the same thing is
        // written as a plain `variable` — guarded on carrying no equation, so
        // a real element can never be mistaken for one.
        if (n.type === 'border') return;
        if (self.stub[id] && !self.ownerOf2(id)) return;

        var type = NODE_TYPE[n.type] || INFERRED_TYPE[n.type];
        if (!type) {
          self.note('unsupported', 'node type `' + n.type + '` ("'
            + unquote(n.p.name || id) + '") has no equivalent — dropped');
          return;
        }
        if (INFERRED_TYPE[n.type]) {
          self.note('inferred', '`' + n.type + '` read as our "' + type
            + '" — a spelling we have not had confirmed (§A2)');
        }

        var fnOf = self.ownerOf2(id);
        var props = self.fnProps(fnOf, type, id);
        // A variable's kind, by Simile's own rule (`parameterKind` in
        // export-simile.js): a function node makes it DERIVED; none makes it
        // a parameter — FIXED with `param_type=file`, VARIABLE without — and
        // a value on the node is only its default. Except: a table read from
        // a data file, which Simile marks `param_type=file` too but which
        // runs on the values last read (`props.table`), as a constant; and a
        // node never finished (`[name=var3]`, no `complete=true`).
        if (type === 'variable') {
          var finished = String(n.p.complete || '') === 'true';
          props.paramKind = fnOf || props.table || !finished ? ''
            : unquote(n.p.param_type || '') === 'file' ? 'fixed' : 'variable';
        }
        // `node(node00016,variable,[],[name=var5],[])` — no equation, no units,
        // no position, no `complete=true`. Simile lets an element sit unfinished
        // and so do we: it arrives, and our completeness colouring shows it red
        // (`src/equation-check.js`) rather than the import failing. What it will
        // NOT do is export, which is correct — it would not run either.
        var field = EXPR_FIELD[type];
        if (field && !String(props[field] || '').trim() && !props.paramKind) {
          self.note('incomplete', '"' + unquote(n.p.name || id) + '" has no '
            + field + ' in the file — imported unfinished');
        }
        var p = self.parent[id];
        self.ours[id] = self.put('node', {
          type: type,
          parent: p == null ? null : (self.ours[p] || null),
          // A cloud carries no user-visible name in our notation.
          label: type === 'cloud' ? '' : self.name(n.p.name || id),
          props: props,
        }, self.centre(id));
      });
    },

    /** A simile node's name, for a message — its own, or its type as a fallback. */
    labelOf: function (simId) {
      var n = this.N[simId];
      if (!n) return simId;
      return unquote(n.p.name || '') || ('a ' + n.type);
    },

    /** The function node belonging to a visible node, or null. */
    ownerOf2: function (visId) {
      if (!this._byOwner) {
        var self = this;
        this._byOwner = {};
        Object.keys(this.ownerOf).forEach(function (fn) {
          self._byOwner[self.ownerOf[fn]] = fn;
        });
      }
      return this._byOwner[visId];
    },

    makeFlows: function () {
      var self = this;
      this.valveFor = {};        // any segment's function node -> our valve id
      this.arcIds.forEach(function (id) {
        var a = self.A[id];
        if (a.type !== 'flow') return;
        if (self.isUpstream[id]) return;      // an inner segment; the chain ends later

        var segs = self.chain(id);
        var head = self.A[segs[0]];
        var from = self.ours[head.from];
        var to = self.ours[a.to];
        if (!from || !to) {
          self.note('dropped', 'the flow "' + unquote(a.p.name || '')
            + '" — one of its ends did not survive the import');
          return;
        }

        // The rate lives on ONE segment; the others carry an empty function
        // apiece (`node(node00100,function,[],[name=fn3_1],[])`), which is a
        // placeholder rather than a second equation. Take the first that has a
        // value, and say so if two disagree.
        var fns = segs.map(function (s) { return self.rateOf[s]; }).filter(Boolean);
        var valued = fns.filter(function (f) {
          return self.N[f] && String(self.N[f].p.value || '').trim();
        });
        if (valued.length > 1) {
          self.note('ambiguous', 'the flow "' + unquote(a.p.name || '')
            + '" has an equation on ' + valued.length + ' of its segments; kept the first');
        }

        // The valve belongs in the scope of the segment that holds the rate,
        // not necessarily the first — and a segment's scope is the parent of
        // either of its ends, which for every chain in the corpus agree
        // (`node00156` and `node00033` are both inside `River`).
        var rateSeg = segs.filter(function (s) {
          return self.rateOf[s] && self.N[self.rateOf[s]]
            && String(self.N[self.rateOf[s]].p.value || '').trim();
        })[0] || segs[0];
        var p = self.parent[self.A[rateSeg].from];
        var valve = self.put('node', {
          type: 'valve',
          parent: p == null ? null : (self.ours[p] || null),
          label: self.name(a.p.name || 'flow'),
          props: self.fnProps(valued[0] || fns[0], 'valve'),
        }, null);   // a valve rides at its arc's midpoint; it stores no position
        var ours = self.put('arc', {
          type: 'flow', from: from, to: to, valve: valve, props: {},
        }, null);
        // Its bends: the inner points of Simile's `course` (the path, ends
        // included), for a flow of one segment, placed as node centres are.
        if (segs.length === 1 && a.g.course) {
          var o = self.origin(self.parent[a.from] == null ? null : self.parent[a.from]);
          var pts = items(a.g.course).map(nums).filter(function (q) { return q.length >= 2; })
            .map(function (q) { return { x: o.x + o.k * q[0], y: o.y + o.k * q[1] }; });
          var inner = pts.slice(1, -1).filter(function (q, i) {
            var p0 = pts[i], p2 = pts[i + 2];              // its neighbours in pts
            var span = Math.hypot(p2.x - p0.x, p2.y - p0.y) || 1;
            return Math.abs((q.x - p0.x) * (p2.y - p0.y) - (q.y - p0.y) * (p2.x - p0.x)) / span > 1;
          });
          if (inner.length) {
            self.m.layout.arcs = self.m.layout.arcs || {};
            self.m.layout.arcs[ours] = { points: inner };
          }
        }
        segs.forEach(function (s) { self.ours[s] = ours; });
        // An influence into ANY segment's rate is an influence into the valve.
        fns.forEach(function (f) { self.valveFor[f] = valve; });
      });
    },

    makeRelations: function () {
      var self = this;
      // In the order the ASSOCIATION lists them (its `references`), not the
      // file's arc order: our association's list is made in role order
      // (`Diagram.rolesOf`), and Simile minds it — `oom2` lists `lower`, the
      // role with `can_lookup=0`, first, and the other way round its
      // generator refuses the model (`lookup_not_allowed hierarchy lower`).
      var order = function (id) {
        var i = (self.refs[self.A[id].to] || []).indexOf(id);
        return i < 0 ? Infinity : i;
      };
      var rel = this.arcIds.filter(function (id) { return self.A[id].type === 'relation'; });
      rel.map(function (id, k) { return { id: id, k: k }; })
        .sort(function (x, y) { return (order(x.id) - order(y.id)) || (x.k - y.k); })
        .forEach(function (x) {
        var id = x.id;
        var a = self.A[id];
        // A role arrow crosses boundaries as an influence does: segments
        // paired by `links`, through border stubs (nkometou: `land patches`,
        // inside `land`, is the base of `land allocation`'s role `owned`).
        // The chain is made once, from its LAST segment — the one ending at
        // the association, carrying the role's name — and its base is where
        // the FIRST segment starts. Every segment maps to the one role, since
        // each submodel's `references` names its own segment.
        if (self.isUpstream[id]) return;
        var segs = self.chain(id);
        // The role's own properties (name, `exclusive`) are on the segment at
        // the level where base and association meet: past every boundary
        // LEFT (a segment starting at the submodel's own node follows one),
        // before any entered. `owned` is on the last of `land patches`'s
        // two; `link_to_satellite`, entering three submodels, on the first.
        var k = 0;
        while (k < segs.length - 1 && self.N[self.A[segs[k + 1]].from]
               && self.N[self.A[segs[k + 1]].from].type === 'submodel') k++;
        a = self.A[segs[k]];
        var from = self.ours[self.A[segs[0]].from];
        var to = self.ours[self.A[id].to];
        if (!from || !to) { self.note('dropped', 'a relation arc with a missing end'); return; }
        // `exclusive=1`: each base instance is in at most one pairing in this
        // role, so a name coming back out through it is a single value, not a
        // list (`Diagram.roleNameIsList`). `can_lookup` is kept as read: what
        // it does is not known (asked of the developer), only that it does not
        // follow from `exclusive` (`life_input` has both 0).
        var props = {};
        if (String(a.p.exclusive) === '1') props.exclusive = true;
        if (a.p.can_lookup != null) props.canLookup = String(a.p.can_lookup);
        var ourRole = self.put('arc', {
          type: 'role', from: from, to: to, label: self.name(a.p.name || 'role'), props: props,
        }, null);
        segs.forEach(function (sid) { self.ours[sid] = ourRole; });
        });
    },

    /**
     * Segments back into arcs. `links(S,[Up-Down])` gives each segment its
     * predecessor; a chain is identified by its LAST segment — the one carrying
     * the role — and walked backwards to the source. Source-side segments are
     * shared between consumers, so `prev` is many-to-one in that direction and
     * walking forwards would have to branch; backwards it does not.
     */
    makeInfluences: function () {
      var self = this;
      this.arcIds.forEach(function (id) {
        var a = self.A[id];
        if (a.type !== 'influence') return;
        if (self.pairing[id]) return;          // a function joined to its owner
        if (self.isUpstream[id]) return;       // an inner segment; its chain ends later

        var head = self.chain(id)[0];
        var srcSim = self.A[head].from;
        var from = self.ours[srcSim];
        // A flow's own rate can be an input to something else. We draw that
        // from the valve, which is where the rate lives; Simile draws it from
        // the flow ARC (9.0) or from the rate FUNCTION (11.4). Both arrive here.
        if (self.A[srcSim] && self.A[srcSim].type === 'flow') {
          from = (self.m.arcs[self.ours[srcSim]] || {}).valve;
        } else if (self.isRate[srcSim]) {
          from = self.valveOfFn(srcSim);
        }

        // The far end lands on a function (so: on that function's owner), on a
        // flow's rate function (so: on that flow's valve), or straight on the
        // flow ARC — `ageclass5` writes all its rate influences that way, and
        // it means the same thing.
        var toSim = a.to;
        var to = null;
        if (self.ownerOf[toSim]) to = self.ours[self.ownerOf[toSim]];
        else if (self.valveOfFn(toSim)) to = self.valveOfFn(toSim);
        else if (self.A[toSim] && self.A[toSim].type === 'flow') {
          to = (self.m.arcs[self.ours[toSim]] || {}).valve;
        } else to = self.ours[toSim];

        if (!from || !to) {
          // Naming the source is what makes this actionable. `biomewater2` has
          // two influences that run into a border and stop — no `links` pair
          // continues them, so they are half-drawn arcs in the file itself,
          // not something we failed to follow.
          var why = (self.N[toSim] || {}).type === 'border'
            ? 'it ends at a border stub that no `links` pair continues'
            : 'one of its ends did not survive the import';
          self.note('dropped', 'the influence from "'
            + self.labelOf(srcSim) + '" — ' + why);
          return;
        }

        var el = {
          type: 'influence', from: from, to: to,
          alias: self.aliasOf(a, from), props: {},
        };
        // Simile's "all instances" name (`use(-1,up_hierarchy,…)`, Jasper's
        // `all_step_count`): kept only where it is not `all_<alias>`, the
        // default `Diagram.allAliasFor` derives.
        var up = items(a.p.role).map(parseUse).filter(function (u) {
          return u && u.dir === 'up_hierarchy';
        })[0];
        if (up && up.name && up.name !== 'all_' + String(el.alias).replace(/^[{[]+|[}\]]+$/g, '')) {
          el.allAlias = up.name;
        }
        // Per-role names where this crosses an association. The single `alias`
        // above is still stored — it is the common stem, and what the editor
        // shows and derives a default from — but these are what gets written
        // back, so a name we did not invent survives the round trip.
        var roleAliases = self.roleAliasesFor(
          items(a.p.role).map(parseUse).filter(Boolean), from, to
        );
        if (roleAliases) {
          // Store only what DIFFERS from the derived default. A name equal to
          // `<alias>_<role>` is what an arc drawn in this editor would produce
          // anyway, so storing it adds nothing and costs the round trip its
          // fixed point — our own `rank` and `mixed` fixtures came back
          // carrying names they had never had. Same rule as `units=1`.
          var bare = String(el.alias || '').replace(/^[{[]+|[}\]]+$/g, '').trim();
          var kept = {};
          Object.keys(roleAliases).forEach(function (r) {
            var label = (self.m.arcs[r] || {}).label;
            if (roleAliases[r] !== Sienna.Diagram.roleAlias(bare, label)) {
              kept[r] = roleAliases[r];
            }
          });
          if (Object.keys(kept).length) el.roleAliases = kept;
        }
        // The units each name arrives in, where the file gives other units
        // than the source's own: Simile converts to them (Jasper's
        // referring_Latitude, deg at the source, rad for cos). By name.
        var srcUnits = unitBase(((self.m.nodes[from] || {}).props || {}).units || '1');
        var useUnits = {};
        items(a.p.role).map(parseUse).filter(Boolean).forEach(function (u) {
          if (!u.name || (u.index == null && /^every_/.test(u.name))) return;
          var g = unitBase(u.dim);
          var flat = g.replace(/\s+/g, '');
          // Nothing new: none (`1`, `1/1`, `1*(1*1)`), or true/false, which
          // the exporter derives.
          if (/^[1*/()]+$/.test(flat) || flat === 'boolean') return;
          if (flat !== srcUnits.replace(/\s+/g, '')) useUnits[u.name] = g;
        });
        if (Object.keys(useUnits).length) el.useUnits = useUnits;
        // Simile's "Use destination values made in same time step": the
        // value as made so far this step (sofar(...)), which is what lets an
        // iteration's alarm read the value its loop builds (GoMe_allin1's
        // propagation_complete_p; without it, circular_evaluation).
        if (String(a.p.use_sofar) === '1') el.useSofar = true;
        self.ours[id] = self.put('arc', el, null);
        // What the file says the consumer receives — kept for the check that
        // our rule (`Diagram.valueAt`) gives what Simile wrote
        // (tools/headless/scripts/crossings.py); not part of the model.
        self.useLog.push({ arc: self.ours[id], uses: items(a.p.role).map(parseUse).filter(Boolean) });
      });
    },

    /** Our valve id for a function node that is some flow's rate. */
    valveOfFn: function (fnId) {
      return this.valveFor[fnId];
    },

    /**
     * The name the consumer's equation uses for this value.
     *
     * `use(none,in_hierarchy,ALIAS,DIM)` gives it directly, brackets and all —
     * and the brackets matter, since our exporter reads them back to decide
     * whether an outward crossing is a list.
     *
     * `usr(x)` is stripped. Question 1 of the questions note asks whether it is
     * more than a marker for "the modeller typed this name rather than Simile
     * defaulting it"; we emit bare aliases throughout, so reading it as
     * decoration is at least consistent in both directions.
     *
     * ## Associations, and a convention we do not share
     *
     * An association crossing gives one `use(…)` per role. We hold one alias per
     * arc, so the role suffix has to come off — and the corpus shows Simile has
     * used **two** conventions for putting it on:
     *
     *   - the role NAME: `class_this` / `class_next` (`ageclass6`, 2008). This
     *     is what our exporter derives, so it comes off cleanly.
     *   - an ORDINAL: `var12` / `var12_0`, `biomass` / `biomass_0` (`hexagon`,
     *     2003) — the first end unadorned, later ends numbered.
     *
     * Both are undone here. What cannot be undone is that **the consumer's
     * equation uses whichever names the file had**, and our exporter will write
     * the other convention — so an imported association model re-exports with
     * equations naming ends that no longer exist, and the exporter's own check
     * says so and refuses. That is a limitation of holding one alias per arc,
     * not of this file, and it is the first thing the round trip found that the
     * fixtures could not.
     */
    /**
     * The names an association crossing supplies, one per role, exactly as the
     * file spells them — keyed by OUR role arc id.
     *
     * This is what makes the ten association models round-trip. Simile imposes
     * no convention on these names (proved by re-saving: 7.4 returns them
     * byte-identical, and the catalogue holds at least three spellings), so
     * reconstructing them from a single stem was always going to lose. Now the
     * file's own names are stored and written back untouched.
     *
     * Each `use(N,…)`'s N is a position in the `references` list of the
     * submodel holding the link's DESTINATION (the developer, 2026-10-20): the
     * association's for `in_base`, the base's own for `in_assoc`, and for a
     * submodel nested inside a base its `ancestor(k)` list, which points up
     * (`resolvedRefs`). So the walk is index → that list → a Simile relation
     * arc → our role arc. `feeding1` is the model that tells them apart: its
     * two bases list one role each, so both its consumers say 0.
     * The association is found through the shared model-layer rule rather than
     * by guessing, which is possible here only because `makeRelations` has
     * already run: the role arcs are in the model before any influence is.
     *
     * Falls back to pairing by ORDER when `references` cannot be followed —
     * the `use` terms and the roles are both in the association's order — and
     * returns null if even that is unavailable, leaving the derived default.
     */
    roleAliasesFor: function (allUses, ourFrom, ourTo) {
      var self = this;
      // ONLY the association uses. A role term may carry an `in_hierarchy` use
      // alongside them — `feeding1` writes
      // `[use(0,in_assoc,{eaten},…),use(none,in_hierarchy,{eaten_0},…)]` — and
      // mapping that one positionally assigns a containment name to a role.
      // Nor Simile 7.5's "every" name, `use(none,in_base,[every_x],…)`, which
      // is not a role's.
      var uses = allUses.filter(function (u) {
        return (u.dir === 'in_base' || u.dir === 'in_assoc')
          && !(u.index == null && /^every_/.test(u.name || ''));
      });
      if (!uses.length) return null;

      // The roles of EVERY association crossed: Jasper's
      // needs_of_all_predators enters Food_Web_Interactions (role Eater) and
      // Prey_lookup (role Eaten), and the second name was lost.
      var mine = [];
      Sienna.Diagram.associationCrossings(
        this.m, Sienna.Diagram.crossings(this.m, ourFrom, ourTo)
      ).forEach(function (p) {
        p.roles.forEach(function (r) { if (mine.indexOf(r) < 0) mine.push(r); });
      });
      if (!mine.length) return null;

      // Our submodel id back to Simile's, so the file's `references` list can
      // be indexed. Built once; `ours` is Simile -> ours.
      if (!this._sim) {
        this._sim = {};
        Object.keys(this.ours).forEach(function (k) { self._sim[self.ours[k]] = k; });
      }
      var simTo = this._sim[ourTo];
      var refs = simTo != null && this.parent[simTo] != null
        ? this.resolvedRefs(this.parent[simTo]) : null;

      // Candidate names per role. Usually one each — but Simile SHARES a final
      // segment between several consumers, and the role term then accumulates
      // every consumer's names on the one arc. `lamos1a` writes four uses
      // across two roles:
      //     use(0,…,{interflow}), use(0,…,{interflow_0}),
      //     use(1,…,{interflow_1}), use(1,…,{interflow_2})
      // We split that segment per consumer, so this arc must take the PAIR
      // belonging to its own consumer and leave the other pair to the sibling
      // arc. Item 32 identified this sharing; it did not matter until names
      // stopped being derivable.
      var byRole = {};
      uses.forEach(function (u, i) {
        var ourRole = null;
        if (refs && u.index != null) {
          var simRole = refs[u.index];
          if (simRole && self.A[simRole] && self.A[simRole].type === 'relation') {
            ourRole = self.ours[simRole];
          }
        }
        // The index must land on a role THIS crossing supplies. Where there is
        // no `references` list to follow, pair by order — the uses and the
        // roles are both in the association's order, and that is sound.
        //
        // But where the index WAS followed and landed outside `mine`, do not
        // invent a placement: that is the file telling us our role model
        // disagrees with it. Leaving the name unplaced makes the exporter
        // refuse, which is the honest outcome. (It is how `feeding1` was
        // refused while we read every index in the association's list.)
        if (ourRole && mine.indexOf(ourRole) < 0) return;
        if (!ourRole) ourRole = mine[i];
        if (!ourRole || !u.name) return;
        (byRole[ourRole] = byRole[ourRole] || []).push(u.name);
      });

      // Where a role offers several names, the consumer's own EQUATION says
      // which is his: it is the one he writes. That is the only ground truth
      // available, and it is a good one — a name no equation mentions is a name
      // for somebody else.
      var target = this.m.nodes[ourTo] || {};
      var field = EXPR_FIELD[target.type];
      var equation = String((target.props || {})[field] || '');
      var out = {};
      var used = false;
      Object.keys(byRole).forEach(function (r) {
        var names = byRole[r];
        var pick = names.filter(function (n) {
          return new RegExp('\\b' + n.replace(/[^A-Za-z0-9_]/g, '.') + '\\b').test(equation);
        })[0];
        out[r] = pick || names[0];
        used = true;
      });
      return used ? out : null;
    },

    aliasOf: function (a, ourFrom) {
      var uses = items(a.p.role).map(parseUse).filter(Boolean);
      if (!uses.length) {
        var el = this.m.nodes[ourFrom] || this.m.submodels[ourFrom] || {};
        return el.label || '';
      }
      // Across an association, the stem comes from the first ROLE (lowest
      // index), not the first term: Simile writes them in any order
      // (assoc_from_data1 has index 1 first), and taking the first made a
      // round trip swap ID1 for ID2.
      // The ordinary name, not Simile's "all instances" one (up_hierarchy),
      // which Simile writes first.
      var hier = uses.filter(function (x) { return x.dir === 'in_hierarchy'; })[0];
      var u = uses[0];
      if (u.dir === 'up_hierarchy' && hier) return hier.alias;
      if (u.dir === 'up_hierarchy') return u.name.replace(/^all_/, '');
      if (u.dir === 'in_hierarchy') return u.alias;
      uses.forEach(function (x) {
        if (x.dir !== 'in_hierarchy' && x.dir !== 'up_hierarchy' && x.index != null
          && (u.index == null || x.index < u.index)) u = x;
      });

      // Brackets say "this is a list" and belong to the containment case; an
      // association role carries them on the `use` term, not in our alias.
      var bare = u.name;
      var role = this.roleNameFor(u);
      if (role) {
        var suffix = '_' + String(role).replace(/[^A-Za-z0-9_]/g, '_');
        if (bare.length > suffix.length && bare.slice(-suffix.length) === suffix) {
          return bare.slice(0, -suffix.length);
        }
      }
      // The ORDINAL convention — `var12` / `var12_0` in `hexagon` (2003), where
      // the first end is unadorned and later ones numbered. Only reached when no
      // role name was stripped, and that guard matters: `Molusc`'s
      // `remaining_surplus_4_link` is `remaining_surplus_4` under role `link`,
      // and stripping the `_4` as well renamed a variable that exists.
      return bare.replace(/_\d+$/, '');
    },

    /**
     * A submodel's `references` list with each `ancestor(k)` replaced by
     * entry k of its parent's list, resolved in turn. Simile writes these for
     * a submodel nested inside a base (`lamos1a`: soil_water inside patch has
     * `[ancestor(0),ancestor(1)]`), so an index read against it lands on the
     * base's roles.
     */
    resolvedRefs: function (simSub) {
      var self = this;
      return (this.refs[simSub] || []).map(function (r) {
        var m = /^ancestor\((\d+)\)$/.exec(r);
        if (!m || self.parent[simSub] == null) return r;
        return self.resolvedRefs(self.parent[simSub])[+m[1]] || r;
      });
    },

    /**
     * The role name whose suffix this alias carries.
     *
     * The obvious route is the `use(…)` INDEX — a position in the association's
     * `references` list, which `landuse1b` proves is not simply 0,1 (its list
     * starts with two `obsolete` placeholders). But finding the association from
     * the arc alone is guesswork when the crossing also climbs the containment
     * tree, and `Molusc_june06` has five relations named `link`, `Link`,
     * `link2`, `link 3`, `link 4` — pick the wrong list and `countryID_link`
     * keeps its suffix and then gets another one appended.
     *
     * So the SUFFIX MATCH goes first, because it is self-validating: a name is
     * only stripped when the alias actually ends with it. The index is the
     * fallback, for the case where a modeller's alias happens not to follow the
     * convention. Longest match wins, so `link2` beats nothing and `link` does
     * not eat the tail of `link2`.
     */
    roleNameFor: function (u) {
      var self = this;
      var best = null;
      this.arcIds.forEach(function (id) {
        if (self.A[id].type !== 'relation') return;
        var n = unquote(self.A[id].p.name || '').replace(/[^A-Za-z0-9_]/g, '_');
        if (!n) return;
        if (u.name.length > n.length + 1 && u.name.slice(-(n.length + 1)) === '_' + n) {
          if (!best || n.length > best.length) best = n;
        }
      });
      if (best) return best;

      if (u.index == null) return null;
      var found = null;
      Object.keys(this.refs).forEach(function (sub) {
        if (found) return;
        var arcId = self.refs[sub][u.index];
        if (arcId && self.A[arcId] && self.A[arcId].type === 'relation') {
          found = unquote(self.A[arcId].p.name || '');
        }
      });
      return found;
    },

    /** Everything present in the file that we did not carry across. */
    reportDropped: function () {
      var self = this;
      var seen = {};
      var ranged = this.ranged || {};
      var look = function (bag, id) {
        Object.keys(bag).forEach(function (k) {
          if ((k === 'min_val' || k === 'max_val') && ranged[id]) return;
          // A submodel keeps these (`notesOf`); elsewhere they still go.
          if (id && self.N[id].type === 'submodel'
              && (k === 'comment' || k === 'fill_colour' || k === 'enum_types')) return;
          if (DROPPED.indexOf(k) >= 0 && k !== 'name' && k !== 'value' && k !== 'units'
              && k !== 'role' && k !== 'attached' && k !== 'multiplication_spec'
              && k !== 'centre' && k !== 'bounding_box' && k !== 'internal_extent'
              && k !== 'complete' && k !== 'along') {
            seen[k] = (seen[k] || 0) + 1;
          }
        });
      };
      this.nodeIds.forEach(function (id) { look(self.N[id].p, id); look(self.N[id].g); });
      this.arcIds.forEach(function (id) { look(self.A[id].p); look(self.A[id].g); });
      Object.keys(seen).sort().forEach(function (k) {
        self.note('ignored', '`' + k + '` (' + seen[k] + ') — not part of our model');
      });
    },
  };

  /**
   * `[fruit-[apple,orange],tester-[foo]]` as the dialog holds it, a line per
   * type: `fruit: apple, orange`. A type with no name is nothing (Simile writes
   * `''-[]` for an empty list).
   */
  function enumTypes(raw) {
    if (raw == null) return '';
    return items(raw).map(function (t) {
      var at = t.indexOf('-[');
      if (at < 0) return '';
      var name = unquote(t.slice(0, at)).trim();
      return name ? name + ': ' + items(t.slice(at + 1)).map(unquote).join(', ') : '';
    }).filter(Boolean).join('\n');
  }

  /** A units term without its `array(…,N)` and `list(…)` wrappers: `array(kg,5)` → `kg`. */
  function unitBase(t) {
    t = String(t == null ? '' : t).trim();
    for (;;) {
      var m = /^list\s*\((.*)\)$/.exec(t);
      if (m) { t = m[1].trim(); continue; }
      m = /^array\s*\((.*)\)$/.exec(t);
      if (!m) break;
      var inner = m[1], depth = 0, cut = -1;
      for (var i = 0; i < inner.length; i++) {
        var c = inner.charAt(i);
        if (c === '(' || c === '[' || c === '{') depth++;
        else if (c === ')' || c === ']' || c === '}') depth--;
        else if (c === ',' && !depth) cut = i;
      }
      if (cut < 0) break;
      t = inner.slice(0, cut).trim();
    }
    return t || '1';
  }

  /** `use(0,in_base,attribute_higher,list(1))` → its four fields. */
  function parseUse(raw) {
    var m = /^use\s*\((.*)\)$/.exec(String(raw).trim());
    if (!m) return null;
    var f = splitTop(m[1], ',').map(function (s) { return s.trim(); });
    if (f.length < 4) return null;
    var parts = aliasParts(f[2]);
    return {
      index: f[0] === 'none' ? null : parseInt(f[0], 10),
      dir: f[1],
      alias: parts.open + parts.name + parts.close,   // brackets kept: they mean "list"
      name: parts.name,                               // the identifier alone
      dim: f[3],
    };
  }

  /**
   * Pull a `use(…)` alias apart into its brackets and the identifier inside.
   *
   * Three wrappers, in this order, and the order is the point:
   *
   *   `usr(…)`  the modeller typed this name rather than Simile defaulting it
   *             (question 1 of the questions note). Decoration; we emit bare
   *             aliases in both directions.
   *   `{…}` `[…]`  the value arrives as a LIST. Kept — our model stores them and
   *             the equation writes them.
   *   `'…'`    a quoted atom, because the name has a space or a capital in it.
   *
   * Unquoting BEFORE unbracketing is what a first version did, and it silently
   * did nothing: `{'Pheromone_has'}` does not start with a quote, so the quotes
   * survived into the stored alias and every comparison against the equation
   * failed. Then the identifier is legalised the same way a label is — Simile's
   * own equations already use the substituted form.
   */
  function aliasParts(raw) {
    var t = String(raw == null ? '' : raw).trim();
    var usr = /^usr\s*\((.*)\)$/.exec(t);
    if (usr) t = usr[1].trim();

    var open = (/^[{[]+/.exec(t) || [''])[0];
    var close = (/[}\]]+$/.exec(t) || [''])[0];
    var inner = unquote(t.slice(open.length, t.length - close.length).trim());

    var name = inner.replace(/[^A-Za-z0-9_]/g, '_');
    if (/^[0-9]/.test(name)) name = '_' + name;
    return { open: open, close: close, name: name };
  }

  /**
   * `table_data=[…]` for a table read from a data file, as ours (`props.table`):
   *
   *   table_data=[current=[0,950,…], file='C:/…/nkmtouprices.csv',
   *               data='PRICE', indices=['PD_ID'], units=const_int,
   *               bounds=[int], dims=[20]]
   *
   * `current` is the column's values as last read — the data itself, which
   * Simile's generator compiles into the model as a constant array (inters.pl,
   * `table_const`), reading `dims`, `bounds` and `units` with it. `file`,
   * `data` (the column) and `indices` (the key columns) say where Simile
   * re-reads it from. The first three are kept readable; `units`, `bounds`
   * and `dims` as the file has them, since only the generator reads them.
   * Null if it is not one (a sketched graph is `readGraph`'s).
   */
  function readTable(raw) {
    var p = pairs(raw, '=');
    if (p.current == null || p.file == null) return null;
    if (unquote(p.file) === '/graph/') return null;
    function values(t) {
      t = String(t).trim();
      if (t.charAt(0) === '[') return items(t).map(values);
      var n = Number(unquote(t));
      return isFinite(n) ? n : unquote(t);
    }
    return {
      file: unquote(p.file),
      column: unquote(p.data || ''),
      indices: items(p.indices).map(unquote),
      values: values(p.current),
      units: String(p.units || '1').trim(),
      bounds: String(p.bounds || '[int]').trim(),
      dims: String(p.dims || '[' + items(p.current).length + ']').trim(),
    };
  }

  /** `'[203,54,455,260]'` → `[203,54,455,260]`. */
  function nums(raw) {
    return items(raw).map(function (s) { return parseFloat(s); });
  }

  /** `table_data=[…]` as our sketched graph, or null if it is not one. */
  function readGraph(raw) {
    var p = pairs(raw, '=');
    if (unquote(p.file || '') !== '/graph/') return null;
    var data = items(p.data).map(function (v) { return Number(unquote(v)); });
    var idx = items(p.indices).map(function (v) { return Number(unquote(v)); });
    var cur = items(p.current).map(function (v) { return Number(unquote(v)); });
    if (data.length < 2 || idx.length < 2 || cur.length < 2) return null;
    var rows = data[2] || 400;
    var mode = idx[3] || 0;
    return {
      xmin: idx[0], xmax: idx[1], ymin: data[1], ymax: data[0],
      points: cur.map(function (v) { return Math.max(0, Math.min(1, 1 - v / rows)); }),
      outside: ['truncate', 'extrapolate', 'wraparound'][mode & 3] || 'truncate',
      between: mode & 4 ? 'round' : 'interpolate',
    };
  }

  /**
   * An equation as we should store it. Simile writes `value=(…)` and our
   * exporter puts those parentheses on unconditionally (item 31), so one
   * redundant enclosing pair is removed — otherwise every round trip would add
   * a layer. Only when it wraps the WHOLE expression: `(a)+(b)` keeps both.
   */
  function strip(raw) {
    var t = unquote(raw).trim();
    while (t.charAt(0) === '(' && skip(t, 0) === t.length) {
      var inner = t.slice(1, -1).trim();
      if (!inner) break;
      t = inner;
    }
    return plainNames(t);
  }

  /**
   * Quoted NAMES made plain: `graph('Q')` → `graph(Q)`. In the file the quotes
   * are Prolog's — a name starting with a capital must be quoted or it is a
   * variable — and the exporter puts them back (`prologExpr`), so they are
   * file syntax, not part of the equation. Kept, they showed in the equation
   * box, and a round trip turned `A` into `'A'`. Only identifiers are touched;
   * `''` (in `time('')`) and anything with a space in it are left as written.
   *
   * Simile writes `if'Ta'>0`: the quotes alone part `if` from the name, so
   * without them a space must, or the equation reads `ifTa>0` — a name the
   * generator does not know (Thornthwaite, SolarRadiationDNDCP).
   */
  function plainNames(t) {
    // A literal, `'"false"'`, is `"false"` in an equation: the exporter puts
    // the atom's quotes back (`prologExpr`).
    t = t.replace(/'("[^"']*")'/g, '$1');
    return t.replace(/'([A-Za-z_][A-Za-z0-9_]*)'/g, function (all, name, at) {
      var before = at > 0 && /[A-Za-z0-9_]/.test(t.charAt(at - 1)) ? ' ' : '';
      var after = /[A-Za-z0-9_]/.test(t.charAt(at + all.length)) ? ' ' : '';
      return before + name + after;
    });
  }

  /**
   * Equations the app cannot read or check, passed through to Simile as they
   * were (equation-check.js, `passedThrough`; Robert 2026-12-09, option C).
   * Asked of the app's own checker, on the model as built: an equation with a
   * syntax error, an unknown function, a name nothing supplies (Simile 7.5's
   * local variables) or a form we do not allow. Simile saved and ran these,
   * so they are Simile's to judge. Each element keeps `simile: {field, text,
   * term}`, and the import report counts them.
   */
  var PASS_KINDS = { syntax: 1, 'function': 1, undeclared: 1, form: 1 };
  function passThrough(imp, model) {
    if (!Sienna.equationCheck || !imp.terms) return;
    var d = Sienna.Diagram.over(model);
    var passed = [];
    Object.keys(imp.terms).forEach(function (id) {
      var n = model.nodes[id];
      if (!n) return;
      var field = EXPR_FIELD[n.type];
      if (!field || !String((n.props || {})[field] || '').trim()) return;
      var found = Sienna.equationCheck.element(d, id).filter(function (r) {
        // Not a name written in the wrong brackets (`form` with a `name`):
        // that is ours to get right (records submodels, stage b), not new syntax.
        return PASS_KINDS[r.kind] && !(r.kind === 'form' && r.name)
          && (!r.field || r.field === field);
      });
      if (!found.length) return;
      n.simile = { field: field, text: n.props[field], term: imp.terms[id] };
      passed.push(n.label || id);
    });
    if (passed.length) {
      imp.note('passed-through', passed.length + ' equation' + (passed.length > 1 ? 's' : '')
        + ' the app cannot check yet, kept as Simile wrote them and passed to Simile unchanged: '
        + passed.slice(0, 12).join(', ') + (passed.length > 12 ? ', …' : ''));
    }
  }

  /**
   * A file from before Simile 7.5 keeps its meaning: until 7.5 every
   * association had instances that come and go; from 7.5 one with no
   * condition has a fixed number (one per combination of its roles'
   * instances). Simile, loading an older file, gives each such association
   * a condition that is always true (Prolog/library.pl, `adjust_to_11_5`),
   * one at a time, since one added can make another variable. So do we:
   * the model then says what Simile will build, and exports as 7.5.
   */
  function adjustTo75(imp, model) {
    var m = /source\s*\(\s*program\s*=\s*'Simile v(\d+(?:\.\d+)?)/.exec(imp.text);
    if (m && parseFloat(m[1]) >= 7.5) return;
    var D = Sienna.Diagram;
    var n = 0;
    Object.keys(model.nodes).forEach(function (k) {
      var x = /^node(\d+)$/.exec(k);
      if (x) n = Math.max(n, Number(x[1]));
    });
    var added = [];
    for (;;) {
      var sub = Object.keys(model.submodels).filter(function (s) {
        return D.isAssociation(model, s) && !D.isVariableSize(model, s);
      })[0];
      if (!sub) break;
      var id = 'node' + (++n);
      model.nodes[id] = {
        type: 'condition', parent: sub, label: 'kept_variable',
        props: {
          expr: '"true"',
          comment: 'Added automatically to preserve variable-membership status of submodel '
            + 'in Simile v7.5 or later. Removing this component will cause values from the '
            + 'submodel to appear outside it as an array rather than a list.',
        },
      };
      var box = (model.layout || {})[sub] || {};
      if (model.layout) model.layout[id] = { x: (box.x || 0) + 20, y: (box.y || 0) + 20 };
      added.push(model.submodels[sub].label || sub);
    }
    if (added.length) {
      imp.note('added', 'a condition that is always true in ' + added.join(', ')
        + ', as Simile 7.5 adds one to an association from an older file, so that its '
        + 'number of instances may still change');
    }
  }

  Sienna.importSimile = {
    /**
     * Read a `.pl` or `.sml`.
     * @returns {{model:object, notes:Array, stats:object}}
     */
    read: function (text) {
      var imp = new Importer(String(text)).read();
      var model = imp.build();
      adjustTo75(imp, model);
      passThrough(imp, model);
      return {
        model: model,
        notes: imp.notes,
        stats: {
          nodes: Object.keys(model.nodes).length,
          arcs: Object.keys(model.arcs).length,
          submodels: Object.keys(model.submodels).length,
        },
        uses: imp.useLog,     // what each influence's consumer receives, as the file says
      };
    },

    /**
     * Put an imported model in the store at `path`, as one undoable action, and
     * seed the ports every crossing arc needs — those are derived from
     * containment, so they exist the moment the arcs do and only their
     * positions have to be placed.
     * @returns {Sienna.Diagram}
     */
    install: function (path, model) {
      var id = String(path).split('/').pop();
      var m = JSON.parse(JSON.stringify(model));
      m.id = id;
      var d = new Sienna.Diagram(path);
      Sienna.actions.dispatch(
        { type: 'diagram.import', target: path, payload: { name: m.name } },
        function () {
          Sienna.userData.set(path, m);
          // Inside the same transaction, so an import is ONE undo step and the
          // seeded port positions go with it. Ports exist the moment the arcs
          // do (they are derived from containment, §13); only their positions
          // are written, and only where the model does not already have one.
          d._seedAllPorts();
        }
      );
      return d;
    },

    // Exposed for the round-trip harness and for anyone debugging a file.
    _clauses: clauses,
    _unwrap: unwrap,
    _pairs: pairs,
    _items: items,
  };
})(window.Sienna);

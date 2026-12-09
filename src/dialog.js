/**
 * `Sienna.propertyDialog` — the **node properties dialog**, which opens on the
 * element's equation — and `Sienna.dialogs`, the registry that makes its BODY
 * replaceable.
 *
 * It is deliberately not "the equation dialog", though that is all it holds
 * today (ruled 2026-08-31). A node has properties that have nothing to do with
 * its equation — styling first among them — and naming the dialog after its
 * first tab would have meant renaming it, or worse keeping the name, the moment
 * the second arrived. So the tab strip exists before there is a second tab to
 * put in it: `Equation` is the first and the default, and what comes next goes
 * beside it without rearranging anything.
 *
 * DESIGN-diagram.md §3 splits this face of the schema in two:
 *
 *   - a **field model**, which is mandatory and is the source of truth: what
 *     properties this type has, what each is called, and what kind of value it
 *     holds (expression / text / number / boolean / choice);
 *   - a **presentation**, which is optional: a per-type renderer. Without one,
 *     a form is generated from the field model.
 *
 * The binding between the two is one rule: **any control carrying
 * `data-field="<name>"` is bound to that field**. A renderer therefore needs no
 * code of its own to save anything — it is layout and wording — and the
 * generated form uses exactly the same mechanism, so there is one code path.
 *
 * ## Why a registry rather than a field on the schema
 *
 * The presentation used to be `spec.dialog`, a FUNCTION hung on the schema's
 * type entry. That contradicted the schema's own first claim — "everything
 * below is plain data… so it stays exportable to other tools" — because a
 * function is exactly what cannot be exported. `Sienna.dialogs.register()`
 * moves the code out, leaving the schema data again, and gives a custom dialog
 * somewhere to live that is neither the schema nor this file: a script that
 * registers itself, in the manner of a widget.
 *
 * That was the whole benefit of "dialogs as widgets" (2026-08-13) without the
 * costs — panel persistence, `ref` colliding with `documents.current`,
 * replay recreating dialogs, and the loss of one-visit-one-undo-step. An
 * INSPECTOR — a persistent, editable side panel following the selection — is a
 * different thing and genuinely does want to be a widget; the line between it
 * and a dialog is lifetime and modality, not inspect-versus-edit.
 *
 * ## What a renderer gets
 *
 * `renderer(ctx)` returns an HTML string, or an element. `ctx` carries the
 * element, its id and type, the field model, **the whole schema** (so a
 * renderer can build something from `schema.functions`, which is what Simile's
 * own equation dialog does with its function list), the `Diagram`, and:
 *
 *   - `ctx.value(name)`  — the current value of one field;
 *   - `ctx.field(name)`  — the STANDARD row for one field, so a custom layout
 *     can reuse the ordinary control for the parts it does not want to
 *     reinvent and hand-write only the part it does;
 *   - `ctx.fields()`     — every standard row, the generated form entire;
 *   - `ctx.influences()` — the panel of names this element's equation may use,
 *     each inserting itself at the caret. Offered, not imposed: a renderer owns
 *     the body, so it places this where it wants it or leaves it out.
 *
 * `field` and `fields` are the point of the registry: before them, a custom
 * dialog had to hand-write every control, which made "change one field's
 * presentation" cost the whole form.
 *
 * ## Writing into the equation
 *
 * Simile puts three aids beside an equation — a numeric keypad, a hierarchical
 * list of the built-in functions, and the influencing variables — and all three
 * insert AT THE CARET. The influences are built (they are the ones that cannot
 * be got from a static table, since they depend on the arrows drawn); the other
 * two are the next things to go in the same column. What that costs is one
 * mechanism, kept here rather than in each aid: the caret is remembered from
 * whichever expression field was last touched, and `mousedown` on anything that
 * inserts is prevented, so the click never moves focus and the caret is still
 * where the modeller left it.
 *
 * ## Everything else
 *
 * Values live where the model already keeps them: `props[name]`, except for
 * fields marked `target`, which address the element itself (a submodel's
 * `kind`), and `layout`, kept with its layout (a submodel's scale). A field
 * with a `tab` goes on a tab of that name, in the order they first appear; a
 * type's `firstTab` names the first, and makes it a plain form, with no
 * equation aids. The element's **label** is always offered first — it is also the
 * equation name (§14), so it belongs at the top of its own dialog.
 *
 * OK writes everything in ONE action, so a visit to the dialog is one undo
 * step. Cancel and Escape discard. Nothing here validates equations or values:
 * they are stored verbatim and never evaluated (§1, §4), and content rules are
 * deferred and reported, never blocking (§12.3). The label IS validated,
 * because a bad name is a structural problem.
 *
 * Classic script; no imports/exports.
 */
(function (Sienna, $) {
  'use strict';

  // ---- the presentation registry ---------------------------------------

  var renderers = {};

  Sienna.dialogs = {
    /**
     * Claim the dialog body for a type.
     * @param {string} key  `'variable'`, or `'simile-v1:variable'` to bind it
     *   to one notation — a qualified entry wins over a bare one, so a schema
     *   can specialise a type another schema also has.
     * @param {function} renderer  `ctx => html | element`
     */
    register: function (key, renderer) {
      if (typeof renderer !== 'function') throw new Error('a dialog renderer must be a function');
      renderers[key] = renderer;
      return renderer;
    },

    /** The renderer for a type in a notation, or null for the generated form. */
    rendererFor: function (schemaName, type) {
      return renderers[schemaName + ':' + type] || renderers[type] || null;
    },

    list: function () { return Object.keys(renderers); },

    /**
     * Report what is wrong with the element being edited, and offer a way out
     * in each direction.
     *
     * Raised by OK **before anything is written**, so the modeller has a real
     * choice: go back and fix it, or keep it as it stands. Two buttons, and the
     * distinction between them is the whole point —
     *
     *   - *Return to the equation* — nothing is saved, the property dialog is
     *     still open behind this with their text in it, and they carry on. This
     *     is the reason the check runs on a DRAFT rather than on the stored
     *     element (see `equationCheck.completeness`): reporting after the commit
     *     would mean the only route back was to re-open the dialog and find the
     *     mistake again.
     *   - *Close anyway* — commits verbatim and closes, exactly as §19.9 rules.
     *     A wrong equation is never refused; the arrows usually arrive after the
     *     equation, so "I will finish this in a minute" has to stay possible.
     *
     * So this is not a gate: every door leads somewhere, and no work is ever
     * lost through it. Modal, at Robert's call and matching what Simile does
     * here — Simile blocks on OK, which we still decline to. A popup earns
     * attention; a caption next to a field does not, and the whole problem being
     * fixed is that a signal existed and nobody saw it.
     *
     * Each finding shows its message and, where it has a position, the offending
     * stretch of the equation marked in place. `unused` never has one: it is a
     * name the equation does NOT contain, and there is no position for something
     * absent.
     *
     * @param {object} o
     * @param {Sienna.Diagram} o.diagram
     * @param {string} o.id
     * @param {object} o.draft     the element as edited (source of the excerpts)
     * @param {Array} o.findings   as `equationCheck.completeness().reasons`
     * @param {function} o.onEdit  chose to go back; nothing has been written
     * @param {function} o.onClose chose to keep it; the caller commits
     * @param {JQuery} [o.host]
     */
    problems: function (o) {
      var d = o.diagram;
      var id = o.id;
      var findings = o.findings;
      if (!findings || !findings.length) return null;
      var el = o.draft || d.get(id) || {};
      var props = el.props || {};
      var spec = specFor(d, id) || { fields: [] };

      function labelOf(name) {
        var f = (spec.fields || []).filter(function (x) { return x.name === name; })[0];
        return f ? f.label : name;
      }

      // The equation, with `len` characters from `at` marked. Clamped, because a
      // stale offset must not be able to garble the text it is explaining.
      function excerpt(f) {
        var text = String(props[f.field] == null ? '' : props[f.field]);
        if (!text || f.at == null) return '';
        var at = Math.max(0, Math.min(f.at, text.length));
        var end = Math.max(at + 1, Math.min(at + (f.len || 1), text.length));
        return '<pre class="slx-problem-code">' + esc(text.slice(0, at))
          + '<mark>' + esc(text.slice(at, end)) + '</mark>'
          + esc(text.slice(end)) + '</pre>';
      }

      var rows = findings.map(function (f) {
        var where = f.field ? '<span class="slx-problem-field">' + esc(labelOf(f.field)) + '</span>' : '';
        return '<li class="slx-problem slx-problem-' + esc(f.kind || 'other') + '">'
          + where + '<span class="slx-problem-message">' + esc(f.message) + '</span>'
          + excerpt(f) + '</li>';
      }).join('');

      var $host = o.host && o.host.length ? o.host : $('body');
      var $back = $('<div class="slx-dlg-backdrop slx-dlg-over">').appendTo($host);
      var $dlg = $(
        '<div class="slx-dlg slx-dlg-problems" role="dialog" aria-modal="true">'
        + '<h2>' + esc(el.label || id) + ' — '
        + findings.length + ' problem' + (findings.length > 1 ? 's' : '') + '</h2>'
        + '<ul class="slx-problem-list">' + rows + '</ul>'
        + '<p class="slx-dlg-note">Nothing has been saved yet. '
        + 'You can go back and fix these, or keep the element as it is — '
        + 'it will stay marked until they are resolved.</p>'
        + '<div class="slx-dlg-buttons">'
        + '<button type="button" data-act="close">Close anyway</button>'
        + '<button type="button" data-act="edit">Return to the equation</button>'
        + '</div></div>'
      ).appendTo($back);

      var done = false;
      function finish(fn) {
        if (done) return;                  // one answer only, whatever the route
        done = true;
        $(document).off('keydown.slxproblems');
        $back.remove();
        if (typeof fn === 'function') fn();
      }
      $dlg.on('click', '[data-act=edit]', function () { finish(o.onEdit); });
      $dlg.on('click', '[data-act=close]', function () { finish(o.onClose); });
      // Dismissing without choosing means going back to the equation: it is the
      // option that discards nothing, so it is the safe reading of a stray click
      // or an Escape.
      $back.on('mousedown', function (e) { if (e.target === $back[0]) finish(o.onEdit); });
      $(document).on('keydown.slxproblems', function (e) {
        if (e.key === 'Escape') { e.preventDefault(); finish(o.onEdit); }
        else if (e.key === 'Enter') { e.preventDefault(); finish(o.onEdit); }
      });
      $dlg.find('[data-act=edit]').focus();
      return { close: function () { finish(null); }, element: $dlg };
    },
  };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /** The field model for an element: whatever the schema says about its type. */
  function specFor(d, id) {
    var el = d.get(id);
    if (!el) return null;
    var schema = d.schema();
    if (String(id).indexOf('submodel') === 0) {
      return schema.submodel || { has_label: true, fields: [] };
    }
    return schema.nodes[el.type] || { has_label: true, fields: [] };
  }

  /** Current value of one field, from the element. */
  function readValue(el, f) {
    var v = f.layout ? (el.layoutFields || {})[f.layout]
      : f.target ? el[f.target] : (el.props || {})[f.name];
    if (v == null && f.default != null) return f.default;
    return v == null ? '' : v;
  }

  function isExpression(f) {
    return f.type === 'expression' || f.type === 'expression-list';
  }

  /**
   * The names this element's equation is entitled to use, as the equation must
   * WRITE them.
   *
   * Straight from `Diagram.namesSuppliedBy`, which is the same source the
   * completeness check compares against (§14.1) — so the list offered and the
   * "no influence supplies it" finding cannot disagree, and a name pasted from
   * here can never be reported as undeclared. That includes the brackets on an
   * outward crossing of a multi-instance submodel (`[biomass]`), which are part
   * of what must be typed and not decoration, and one entry per ROLE where an
   * association renames.
   */
  function influenceNames(d, id) {
    var out = [];
    var seen = {};
    d.arcsAt(id).forEach(function (a) {
      var arc = d.get(a);
      if (!arc || arc.type !== 'influence' || arc.to !== id) return;
      var from = d.get(arc.from) || {};
      var model = d.model();
      var roles = Sienna.Diagram.rolesCrossedBy(model, a);
      // What to type. Across an association, one name per role, written as a
      // list or not by its role — `{id_farmer}` out through one that is not
      // exclusive (item 35); otherwise the one alias, bracketed where it comes
      // out of a submodel with many instances (`{size}`).
      var names = roles.length
        ? roles.map(function (r) {
          var n = Sienna.Diagram.roleAliasFor(model, a, r);
          return { name: n, insert: Sienna.Diagram.roleAsWritten(model, a, r, n) };
        })
        : d.namesSuppliedBy(a).map(function (n) {
          return { name: n, insert: Sienna.Diagram.asWritten(model, arc, n) };
        });
      names.forEach(function (x) {
        if (!x.name || seen[x.name]) return;
        seen[x.name] = true;
        // Where it comes from, named as seen from here: `S1/a` when it lives in
        // another submodel, plain `a` when it is a neighbour.
        out.push({
          name: x.name,
          from: d.relativeName(arc.from, id) || from.label || arc.from,
          insert: x.insert,
        });
      });
    });
    return out;
  }

  /**
   * The influences panel: what may be referenced, one click to insert it.
   *
   * Simile puts three of these beside an equation — a numeric keypad, a
   * hierarchical list of the built-in functions, and the influencing variables —
   * and all three insert at the caret. This is the third; the other two are the
   * next things to go in this same column, which is why the markup is a list in
   * a labelled block rather than something shaped only for names.
   *
   * A name is offered with the element it comes FROM, because an alias need not
   * resemble its source and "where is this from?" is otherwise unanswerable
   * without closing the dialog.
   */
  function influencesHtml(d, id) {
    var names = influenceNames(d, id);
    var body;
    if (!names.length) {
      body = '<p class="slx-dlg-help">Nothing influences this yet. '
        + 'Draw an influence arrow into it and its name will appear here.</p>';
    } else {
      body = '<ul class="slx-influence-list">' + names.map(function (n) {
        var also = n.from && n.from !== n.name
          ? '<span class="slx-influence-from">' + esc(n.from) + '</span>' : '';
        return '<li><button type="button" class="slx-influence" data-insert="'
          + esc(n.insert || n.name) + '">' + esc(n.insert || n.name) + '</button>' + also + '</li>';
      }).join('') + '</ul>';
    }
    // **Variables**, not Simile's "Parameters". Matching Simile's layout is
    // worth a lot and matching its vocabulary is not worth being wrong: in
    // modelling a parameter is a variable whose value is a NUMBER, so the word
    // claims something about these that is not true of them — any of these may
    // be a computed variable, a stock, or a flow rate.
    //
    // Whether `variable` is itself the right word, given that the thing drawn
    // is an INFLUENCE and one of our node types is already called `variable`,
    // is left open on purpose (2026-09-01). The checker still says "influence".
    return '<div class="slx-dlg-aside"><label>Variables</label>' + body + '</div>';
  }

  /**
   * What to write when a function is chosen: its name and a bracketed
   * placeholder per argument, `pow(arg1, arg2)`.
   *
   * The count comes from the schema's own arity table — the one the checker
   * uses — so a call inserted here is arity-correct by construction and cannot
   * come straight back as a `function` finding. Where a function accepts a
   * RANGE (`dt` takes 0 or 1, `trend` 2 or 3), the fewest is written: it is the
   * form that is always legal, and adding an optional argument is easier than
   * noticing an unwanted one and deleting it.
   */
  function callTemplate(name, arity) {
    var n = Array.isArray(arity) ? Math.min.apply(null, arity) : (arity || 0);
    var args = [];
    for (var i = 1; i <= n; i++) args.push('arg' + i);
    return name + '(' + args.join(', ') + ')';
  }

  /**
   * The function chooser: Simile's five groups, collapsed, each holding its
   * functions.
   *
   * A TREE rather than the flat list Simile shows, because eighty-seven names
   * in one column is a scroll rather than a menu, and the grouping already
   * exists — it is how the help documents them, so it is what a modeller coming
   * from Simile will already have in their head. The grouping is the schema's
   * (`functionGroups`), not this file's: a different notation groups its own
   * functions its own way, and one that says nothing gets no tree at all.
   *
   * `<details>`/`<summary>` does the collapsing, so there is no state to keep,
   * nothing to persist, and it works with the keyboard for free. All groups
   * start closed: the point of the tree is that it is small until asked.
   */
  function functionsHtml(schema) {
    var groups = schema.functionGroups || [];
    if (!groups.length) return '';
    var table = schema.functions || {};
    var help = schema.functionHelp || {};
    var body = groups.map(function (g) {
      var items = (g.functions || []).map(function (name) {
        // The tooltip is Simile's own signature and sentence (see the schema's
        // `functionHelp`), NOT the placeholder call being inserted: the
        // signature names its arguments — `pow(X,Y)`, `delay1(input, duration
        // [, initial])` — which is the thing worth reading on the way past, and
        // it shows the optional arguments that the inserted call leaves out.
        var h = help[name];
        var title = h ? h[0] + '\n' + h[1] : callTemplate(name, table[name]);
        return '<li><button type="button" class="slx-fn" title="' + esc(title)
          + '" data-insert="' + esc(callTemplate(name, table[name])) + '">'
          + esc(name) + '</button></li>';
      }).join('');
      return '<details class="slx-fn-group"><summary>' + esc(g.label)
        + '<span class="slx-fn-count">' + (g.functions || []).length + '</span></summary>'
        + '<ul class="slx-fn-list">' + items + '</ul></details>';
    }).join('');
    // The `Built-in` root is Simile's, and it is not decoration: its sibling
    // there is `Macros`, the user-defined functions. We have none, so there is
    // one root — but the shape is the one a transitioning user knows, and it is
    // where macros would go.
    return '<div class="slx-dlg-aside"><label>Functions</label>'
      + '<div class="slx-fn-tree">'
      + '<details class="slx-fn-root" open><summary>Built-in</summary>'
      + body + '</details></div></div>';
  }

  /** One row of the generated form. A renderer can reuse these via `ctx.field`. */
  function fieldHtml(f, value) {
    var id = 'fld-' + f.name;
    var control;
    if (f.type === 'choice') {
      // A value the list does not have (from a file, say) stays selectable:
      // OK must write back what was there, not the first option.
      var known = (f.options || []).some(function (o) { return String(o.value) === String(value); });
      var opts = (f.options || []).concat(known ? [] : [{ value: value }]);
      control = '<select id="' + id + '" data-field="' + esc(f.name) + '">'
        + opts.map(function (o) {
          var sel = String(o.value) === String(value) ? ' selected' : '';
          return '<option value="' + esc(o.value) + '"' + sel + '>' + esc(o.label || o.value) + '</option>';
        }).join('')
        + '</select>';
    } else if (f.type === 'scale') {
      // A slider and the number it stands for, either of which can be used.
      // Only the number is the field: a value beyond the slider stays as it is.
      control = '<span class="slx-scale-field"><input type="range" class="slx-scale-slider" min="' + esc(f.min)
        + '" max="' + esc(f.max) + '" step="' + esc(f.step) + '" value="' + esc(value) + '">'
        + '<input type="number" id="' + id + '" data-field="' + esc(f.name) + '" min="' + esc(f.min)
        + '" step="' + esc(f.step) + '" value="' + esc(Math.round(value * 1000) / 1000) + '"></span>';
    } else if (f.type === 'colour') {
      // The hidden input is the field, so a shade the picker cannot show
      // (`white`, from a file) survives a visit, and Clear can mean "none".
      var hex = /^#[0-9a-f]{6}$/i.test(value) ? value : '#ffffff';
      control = '<span class="slx-colour-field"><input type="color" class="slx-colour-pick" value="' + esc(hex) + '">'
        + '<input type="hidden" id="' + id + '" data-field="' + esc(f.name) + '" value="' + esc(value) + '">'
        + '<button type="button" class="slx-colour-clear">Clear</button>'
        + '<span class="slx-colour-state">' + (value ? '' : 'standard shade') + '</span></span>';
    } else if (f.type === 'longtext') {
      control = '<textarea id="' + id + '" rows="' + (f.rows || 5) + '" data-field="' + esc(f.name) + '">' + esc(value) + '</textarea>';
    } else if (f.type === 'boolean') {
      control = '<input type="checkbox" id="' + id + '" data-field="' + esc(f.name) + '"'
        + (value ? ' checked' : '') + '>';
    } else if (f.type === 'number') {
      control = '<input type="number" id="' + id + '" data-field="' + esc(f.name) + '" value="' + esc(value) + '">';
    } else if (f.type === 'expression' || f.type === 'expression-list') {
      // Expressions can be long and are stored verbatim, so give them room. A
      // LIST of them is edited the same way — it is one piece of text with
      // commas in it, which is also how Simile stores a multi-dimensional
      // membership; the field's `help` says so.
      control = '<textarea id="' + id + '" rows="2" class="slx-expression" data-field="'
        + esc(f.name) + '">' + esc(value) + '</textarea>';
    } else {
      control = '<input type="text" id="' + id + '" data-field="' + esc(f.name) + '" value="' + esc(value) + '">';
    }
    return '<div class="slx-dlg-row"' + (f.showWhen ? ' data-show-when="' + esc(JSON.stringify(f.showWhen)) + '"' : '') + '>'
      + '<label for="' + id + '">' + esc(f.label || f.name) + '</label>'
      + control
      + (f.explain ? '<p class="slx-dlg-help" data-explain="' + esc(f.name) + '">' + esc(f.explain[value] || '') + '</p>' : '')
      + (f.help ? '<p class="slx-dlg-help">' + esc(f.help) + '</p>' : '')
      + '</div>';
  }

  /** A table from a data file, read only: its source, then its values. */
  function tableHtml(t) {
    var vals = Array.isArray(t.values) ? t.values : [t.values];
    var src = '<p class="slx-table-src">From <code>' + esc(String(t.file || '').split(/[\\/]/).pop() || '?')
      + '</code>, column <strong>' + esc(t.column || '?') + '</strong>'
      + ((t.indices || []).length ? ', keyed by ' + esc((t.indices || []).join(', ')) : '')
      + ' — ' + vals.length + ' value' + (vals.length === 1 ? '' : 's') + '.</p>'
      + '<p class="slx-dlg-note">The values as Simile last read them from <code>' + esc(t.file || '') + '</code>.'
      + ' The model runs on these; the equation uses them as <code>table(…)</code>.'
      + ' Reading the file again, or changing the values, cannot be done here yet.</p>';
    var rows = vals.map(function (v, i) {
      var shown = Array.isArray(v) ? v.join(', ') : String(v);
      return '<tr><td>' + (i + 1) + '</td><td>' + esc(shown) + '</td></tr>';
    }).join('');
    return src + '<div class="slx-table-scroll"><table class="slx-table-values">'
      + '<thead><tr><th>#</th><th>' + esc(t.column || 'value') + '</th></tr></thead>'
      + '<tbody>' + rows + '</tbody></table></div>';
  }

  /**
   * Open the dialog for one element.
   * @param {object} d   a Sienna.Diagram
   * @param {string} id  element id
   * @param {jQuery} [host] element to overlay (defaults to the document body)
   */
  Sienna.propertyDialog = function (d, id, host) {
    var el = d.get(id);
    if (!el) return null;
    var spec = specFor(d, id);
    var fields = spec.fields || [];
    // A field with nothing stored but a value to be read off the model
    // (`inferWith`, an `exportSimile` function) shows that value — so OK
    // writes what the element already was, not the first option.
    fields.forEach(function (f) {
      if (!f.inferWith || (el.props || {})[f.name] != null) return;
      var infer = Sienna.exportSimile && Sienna.exportSimile[f.inferWith];
      if (!infer) return;
      el = $.extend({}, el, { props: $.extend({}, el.props) });
      el.props[f.name] = infer(d.model(), id);
    });
    var typeName = String(id).indexOf('submodel') === 0 ? 'submodel' : el.type;
    if (fields.some(function (f) { return f.layout; })) {
      el = $.extend({}, el, { layoutFields: d.layout(id) || {} });
    }

    // The standard row for one field, by name — what a custom renderer reuses
    // for the parts it does not want to reinvent.
    function rowFor(name) {
      var f = fields.filter(function (x) { return x.name === name; })[0];
      return f ? fieldHtml(f, readValue(el, f)) : '';
    }
    // A sketched graph is not a row: it has a tab of its own (below).
    function allRows(tab) {
      return fields.filter(function (f) { return f.type !== 'sketch' && (f.tab || null) === (tab || null); })
        .map(function (f) { return fieldHtml(f, readValue(el, f)); }).join('');
    }

    var hasEquation = fields.some(isExpression);

    var schema = d.schema();
    var renderer = Sienna.dialogs.rendererFor(schema.name, typeName);
    var body = spec.firstTab ? allRows() : renderer
      ? renderer({
        element: el,
        id: id,
        type: typeName,
        spec: spec,
        schema: schema,          // e.g. `schema.functions` for a function list
        diagram: d,
        value: function (n) { return readValue(el, { name: n }); },
        field: rowFor,
        fields: allRows,
        // A custom renderer OWNS the body, so the influences panel is offered
        // rather than imposed: ask for it and place it, or leave it out.
        influences: function () { return influencesHtml(d, id); },
        functions: function () { return functionsHtml(schema); },
      })
      : (hasEquation
        // AIDS ABOVE, EQUATION BELOW — the arrangement of Simile's own equation
        // dialogue (help/equations/dialogue.htm), which puts Functions,
        // Parameters and Keypad in a row across the top and the equation field
        // full-width underneath. Adopted deliberately: it reads better, because
        // what you pick flows downward into what you are writing, and it is one
        // less thing to relearn for someone arriving from Simile. The keypad is
        // the third panel in that row when it is built.
        ? '<div class="slx-eq-aids">' + functionsHtml(schema) + influencesHtml(d, id) + '</div>'
          + allRows()
        : allRows());

    // ---- tabs -----------------------------------------------------------
    //
    // This is a NODE PROPERTIES dialog that opens on its equation, not an
    // equation dialog — the distinction Robert drew on 2026-08-31, and the
    // reason the tab strip exists before there is a second tab to put in it.
    // Styling, and whatever else turns out to belong to a node rather than to
    // its equation, goes beside Equation without rearranging what is here.
    //
    // Only tabs with content are built, so nothing shows an empty panel. The
    // first is named for what it holds: an element with an expression field
    // opens on `Equation`, one without (a cloud, a plain submodel) says
    // `Properties`, because calling a units-and-dimensions form "Equation"
    // would be a lie in service of a layout.
    var tabs = [{
      key: 'equation',
      label: spec.firstTab || (hasEquation ? 'Equation' : 'Properties'),
      body: body,
    }];
    fields.forEach(function (f) {
      if (!f.tab || tabs.some(function (t) { return t.label === f.tab; })) return;
      tabs.push({ key: 'tab-' + f.tab, label: f.tab, body: allRows(f.tab) });
    });
    // **Graph** — the sketched graph, as a tab where Simile has a button that
    // opens a separate window (Robert, 2026-10-13): it is a property of this
    // element like its equation, so it belongs in the element's dialog, and a
    // tab keeps the equation one click away while drawing.
    var sketchField = fields.filter(function (f) { return f.type === 'sketch'; })[0];
    if (sketchField && Sienna.sketch) {
      tabs.push({ key: 'graph', label: 'Graph', body: '<div class="slx-sketch-host"></div>' });
    }

    // **Table** — a table read from a data file (`props.table`, imported from
    // Simile's `table_data`; see `readTable` in import-simile.js), which the
    // equation uses as `table(…)`. Shown, read only: the values as Simile last
    // read them from the file are what the model runs on, and where they came
    // from. Re-reading the file, or editing the values, is not done yet.
    var table = (el.props || {}).table;
    if (table && table.values != null) tabs.push({ key: 'table', label: 'Table', body: tableHtml(table) });

    var strip = tabs.map(function (t, i) {
      return '<button type="button" class="slx-dlg-tab' + (i === 0 ? ' slx-dlg-tab-on' : '')
        + '" data-tab="' + esc(t.key) + '">' + esc(t.label) + '</button>';
    }).join('');
    var panels = tabs.map(function (t, i) {
      return '<div class="slx-dlg-tab-panel' + (i === 0 ? '' : ' slx-hidden')
        + '" data-panel="' + esc(t.key) + '"></div>';
    }).join('');

    var $host = host && host.length ? host : $('body');
    $host.find('.slx-dlg-backdrop').remove();

    var $back = $('<div class="slx-dlg-backdrop">').appendTo($host);
    var $dlg = $(
      '<div class="slx-dlg slx-dlg-tabbed" role="dialog" aria-modal="true">'
      + '<h2>' + esc(((schema.nodes || {})[typeName] || {}).label || typeName) + '</h2>'
      // Name sits ABOVE the tabs: it is the element's identity, and its own
      // equation name (§14), not a property of one tab among several.
      + '<div class="slx-dlg-row"><label for="fld-label">Name</label>'
      + '<input type="text" id="fld-label" data-field=":label" value="' + esc(el.label || '') + '"></div>'
      + '<div class="slx-dlg-tabs" role="tablist">' + strip + '</div>'
      + '<div class="slx-dlg-fields">' + panels + '</div>'
      + '<div class="slx-dlg-buttons">'
      + '<button type="button" data-act="cancel">Cancel</button>'
      + '<button type="button" data-act="ok">OK</button>'
      + '<button type="button" data-act="back" class="slx-hidden">Back to the equation</button>'
      + '</div></div>'
    ).appendTo($back);

    tabs.forEach(function (t) {
      // A string or an element; jQuery takes either.
      $dlg.find('[data-panel="' + t.key + '"]').html(t.body);
    });

    var sketch = sketchField && Sienna.sketch
      ? Sienna.sketch.pad($dlg.find('.slx-sketch-host'), readValue(el, sketchField) || null)
      : null;
    var hadGraph = !!(sketchField && (el.props || {})[sketchField.name]);

    // A Simile equation passed through (equation-check.js, passedThrough):
    // say so under its field. Still editable (Robert, 2026-12-09); once
    // changed it is checked like any other equation.
    var simile = Sienna.equationCheck && Sienna.equationCheck.passedThrough(el);
    if (simile) {
      $dlg.find('[data-field="' + simile.field + '"]').first().after(
        '<p class="slx-dlg-note slx-simile-note">A Simile equation, not checked by the app:'
        + ' it uses something the app cannot read yet, and is passed to Simile as Simile'
        + ' wrote it. If you change it, the app checks it like any other equation.</p>');
    }

    // A graph just drawn is used as `graph(x)`; Simile writes `graph( )` into
    // an empty equation and leaves the modeller to fill in x. Here x is filled
    // in too when there is only one thing it could be — the single influence.
    // Only into an EMPTY equation: one already written is the modeller's, and
    // they may mean to use the graph inside it (`k*graph(x)`).
    function offerGraphCall() {
      if (!sketch || !sketch.touched()) return;
      var $eq = $dlg.find('[data-panel="equation"] textarea.slx-expression').first();
      if (!$eq.length || String($eq.val()).trim() !== '') return;
      var names = influenceNames(d, id);
      $eq.val('graph(' + (names.length === 1 ? names[0].name : '') + ')');
    }

    // OK and Cancel belong to the EQUATION tab. Finishing a drawing and
    // pressing OK reads as "OK, that graph", but OK closes the whole dialog
    // (Robert, 2026-10-13) — and the graph is only half the job until the
    // equation uses it. So the Graph tab's one button goes back to the
    // equation, where `graph(x)` has just been filled in to be looked at,
    // and the dialog is OK'd from there.
    function showTab(key) {
      if (key !== 'graph') offerGraphCall();
      $dlg.find('.slx-dlg-tab').removeClass('slx-dlg-tab-on')
        .filter('[data-tab="' + key + '"]').addClass('slx-dlg-tab-on');
      $dlg.find('.slx-dlg-tab-panel').addClass('slx-hidden')
        .filter('[data-panel="' + key + '"]').removeClass('slx-hidden');
      var drawing = key === 'graph';
      $dlg.find('[data-act=ok], [data-act=cancel]').toggleClass('slx-hidden', drawing);
      $dlg.find('[data-act=back]').toggleClass('slx-hidden', !drawing);
      if (!drawing) {
        var $eq = $dlg.find('[data-panel="' + key + '"] textarea.slx-expression').first();
        if ($eq.length) $eq.focus();
      }
    }
    function onGraphTab() {
      var $g = $dlg.find('[data-panel="graph"]');
      return $g.length > 0 && !$g.hasClass('slx-hidden');
    }

    $dlg.on('click', '.slx-dlg-tab', function () { showTab($(this).attr('data-tab')); });

    // What depends on a choice: its explanation, and the rows that apply.
    function syncChoices() {
      fields.forEach(function (f) {
        if (!f.explain) return;
        var v = $dlg.find('[data-field="' + f.name + '"]').val();
        $dlg.find('[data-explain="' + f.name + '"]').text(f.explain[v] || '');
      });
      $dlg.find('[data-show-when]').each(function () {
        var when = JSON.parse($(this).attr('data-show-when'));
        var on = Object.keys(when).every(function (k) {
          var f = fields.filter(function (x) { return x.target === k || x.name === k; })[0];
          return $dlg.find('[data-field="' + (f ? f.name : k) + '"]').val() === when[k];
        });
        $(this).toggleClass('slx-hidden', !on);
      });
    }
    $dlg.on('change', 'select[data-field]', syncChoices);
    syncChoices();

    $dlg.on('input', '.slx-scale-slider', function () {
      $(this).siblings('input[type=number]').val(this.value);
    });
    $dlg.on('input', '.slx-scale-field input[type=number]', function () {
      $(this).siblings('.slx-scale-slider').val(this.value);
    });
    $dlg.on('input', '.slx-colour-pick', function () {
      $(this).siblings('input[type=hidden]').val(this.value);
      $(this).siblings('.slx-colour-state').text('');
    });
    $dlg.on('click', '.slx-colour-clear', function () {
      $(this).siblings('input[type=hidden]').val('');
      $(this).siblings('.slx-colour-state').text('standard shade');
    });
    $dlg.on('click', '[data-act=back]', function () { showTab(tabs[0].key); });

    // ---- inserting at the caret -----------------------------------------
    //
    // Everything in the aside column inserts into the equation AT THE CARET,
    // which means the caret has to survive the click that asks for it. Two
    // halves: remember where it was in whichever expression field was last
    // touched, and stop the mousedown on a name from moving focus at all.
    // WHICH fields can receive one. Expression fields and nothing else: a name
    // pasted into Name would rename the element, and into Units would be
    // nonsense. Tracking every `[data-field]` was the first attempt and did
    // exactly that — leave the caret in Name, click an influence, and the
    // element got renamed to whatever was clicked.
    var INSERTABLE = 'textarea.slx-expression, textarea[data-field]:not([data-field=":label"])';

    var caret = null;                         // { el, start, end }
    function remember(node) {
      caret = { el: node, start: node.selectionStart, end: node.selectionEnd };
    }
    $dlg.on('focus keyup click', INSERTABLE, function () {
      if (this.selectionStart == null) return;         // checkbox, select
      remember(this);
    });
    // preventDefault on mousedown is what keeps the caret: without it the button
    // takes focus, the textarea's selection collapses, and every insertion lands
    // at the end of the text instead of where the modeller was working.
    //
    // The same goes for OPENING a group. A `<summary>` is focusable, so
    // expanding Arithmetic quietly moved the caret out of the equation and the
    // next few characters typed went nowhere — the disclosure triangle stealing
    // the keyboard from the field it exists to serve. `<details>` toggles on
    // click, not on mousedown, so suppressing focus costs the tree nothing.
    $dlg.on('mousedown', '[data-insert], .slx-fn-tree summary', function (e) { e.preventDefault(); });
    $dlg.on('click', '[data-insert]', function () {
      var text = $(this).attr('data-insert');
      // The remembered caret, but only if it is still in a field that may
      // receive text; otherwise the first expression field, at its end.
      var target = (caret && caret.el && $.contains($dlg[0], caret.el)
                    && $(caret.el).is(INSERTABLE)) ? caret.el
        : $dlg.find(INSERTABLE)[0];
      if (!target) return;
      var start = caret && caret.el === target ? caret.start : target.value.length;
      var end = caret && caret.el === target ? caret.end : target.value.length;
      target.value = target.value.slice(0, start) + text + target.value.slice(end);
      target.focus();

      // Land on the first placeholder if the insertion brought any, so the next
      // keystroke replaces `arg1` instead of appending to it. A function call is
      // the one insertion that is never finished on arrival — `pow(arg1, arg2)`
      // is a shape to fill in, not an answer — and without this the modeller has
      // to go back and select the placeholder by hand every time.
      var hole = /\barg\d+\b/.exec(text);
      if (hole) {
        target.setSelectionRange(start + hole.index, start + hole.index + hole[0].length);
      } else {
        var to = start + text.length;
        target.setSelectionRange(to, to);
      }
      remember(target);
    });

    function close() {
      $(document).off('keydown.slxdlg');
      $back.remove();
    }

    function commit() {
      var label = $dlg.find('[data-field=":label"]').val();
      var props = {};
      var direct = {};
      var layout = {};
      $dlg.find('[data-field]').each(function () {
        var name = $(this).attr('data-field');
        if (name === ':label') return;
        var f = fields.filter(function (x) { return x.name === name; })[0] || { name: name };
        var v = this.type === 'checkbox' ? this.checked : $(this).val();
        if (f.layout) layout[f.layout] = v;
        else if (f.target) direct[f.target] = v;
        else props[name] = v;
      });
      // The graph is kept only if there is one to keep: visiting the tab and
      // drawing nothing must not give the element a graph it never asked for.
      if (sketch && (sketch.touched() || hadGraph)) {
        offerGraphCall();
        props[sketchField.name] = sketch.value();
        var eqField = fields.filter(isExpression)[0];
        if (eqField) props[eqField.name] = $dlg.find('[data-field="' + eqField.name + '"]').val();
      }

      function reject(message) {
        $dlg.find('.slx-dlg-error').remove();
        $('<p class="slx-dlg-error">').text(message).insertBefore($dlg.find('.slx-dlg-buttons'));
      }

      // ONE action: label, direct fields and props together, so a visit to the
      // dialog is a single undo step — including a visit that went round by way
      // of the problem report, since nothing is written until the end.
      function write() {
        try {
          d.setProperties(id, { label: label, props: props, direct: direct, layout: layout });
        } catch (err) {
          reject(err.message);
          return false;                            // the label was rejected; stay open
        }
        close();
        return true;
      }

      // The LABEL is checked first and on its own, because it is structural: a
      // bad name breaks other elements' equations and is refused outright
      // (§12.3, §19.9). Doing it before the equation report also stops the
      // report offering "close anyway" on a change that cannot be saved at all.
      try {
        d.checkLabel(label);
        d.checkSiblingName(id, label);
      } catch (err) {
        reject(err.message);
        return;
      }

      // Then the equations — on a DRAFT, before writing, so "return to the
      // equation" is a real option and not a re-opening. §19.9 stands: the
      // report cannot refuse the edit, only ask.
      if (Sienna.equationCheck) {
        var draft = $.extend({}, el, direct, { label: label, props: $.extend({}, el.props, props) });
        var verdict = Sienna.equationCheck.completeness(d, id, draft);
        if (!verdict.complete) {
          Sienna.dialogs.problems({
            diagram: d, id: id, draft: draft, findings: verdict.reasons, host: host,
            onEdit: function () { $dlg.find('[data-field]').first().focus(); },
            onClose: write,
          });
          return;
        }
      }

      write();
    }

    $dlg.on('click', '[data-act=ok]', commit);
    $dlg.on('click', '[data-act=cancel]', close);
    $back.on('mousedown', function (e) { if (e.target === $back[0]) close(); });
    $(document).on('keydown.slxdlg', function (e) {
      // The problem report is modal OVER this dialog and owns the keyboard while
      // it is up. Without this, Escape would close the dialog underneath it and
      // lose the very text the report is asking about, and Enter would commit
      // the edit the modeller is still being asked about.
      if ($host.find('.slx-dlg-problems').length) return;
      // On the Graph tab both keys go back to the equation, like its button:
      // Escape should not throw away an equation edited before the drawing
      // began. (Enter in an axis-limit box never gets here — the pad keeps it
      // to apply the limit.)
      if (onGraphTab() && (e.key === 'Escape' || e.key === 'Enter')) {
        e.preventDefault();
        showTab(tabs[0].key);
      } else if (e.key === 'Escape') close();
      else if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA') commit();
    });

    $dlg.find('#fld-label').focus().select();
    return { close: close, element: $dlg };
  };

  /**
   * A model's METADATA (`<model>/metadata`, Robert 2026-11-15) as fields: the
   * one statement of them, used by Model properties' Metadata tab and the
   * Metadata panel (src/widgets/metadata.js). `toFields` gives each field's
   * text from what is held; `fromFields` the metadata from the fields' text,
   * empty ones left out — keywords a list, the paper `{citation, url}` —
   * and, given what was `held`, every entry the fields do not edit kept as
   * it was: a model's `family` (below), or anything a later version adds,
   * must not vanish when a title is edited.
   *
   * A FAMILY (Robert, 2026-11-23): models that are alternatives to one
   * another — thirteen forms of density dependence, four ways of building
   * the same model — each listing them all, `{title, members: [{model,
   * title, summary, file}], current}`; `file` is the member's model spec,
   * relative to this model's own address (as the model gallery lays them
   * out, `../<model>/<model>.json`). The Metadata panel lists them, this one
   * marked, each other a link that opens it in this window
   * (`Sienna.openFamilyMember`, src/widgets/metadata.js).
   */
  Sienna.metadataForm = {
    FIELDS: [
      { key: 'title', label: 'Title', hint: 'A descriptive title, e.g. “Pangolin harvest: bioeconomic drivers of extinction”' },
      { key: 'description', label: 'Description', long: true, hint: 'One to three sentences: what the model is about' },
      { key: 'keywords', label: 'Keywords', hint: 'Separated by commas' },
      { key: 'page', label: 'Web page', hint: 'The model’s page, e.g. in the model gallery: https://…' },
      { key: 'citation', label: 'Paper', long: true, hint: 'If the model is published: the full citation' },
      { key: 'url', label: 'Paper’s link', hint: 'https://doi.org/…' },
    ],
    toFields: function (m) {
      m = m && typeof m === 'object' ? m : {};
      return {
        title: m.title || '',
        description: m.description || '',
        keywords: Array.isArray(m.keywords) ? m.keywords.join(', ') : '',
        page: typeof m.page === 'string' ? m.page : '',
        citation: (m.paper && m.paper.citation) || '',
        url: (m.paper && m.paper.url) || '',
      };
    },
    EDITED: ['title', 'description', 'keywords', 'page', 'paper'],
    fromFields: function (f, held) {
      var v = function (k) { return String(f[k] == null ? '' : f[k]).trim(); };
      var out = {};
      var edited = this.EDITED;
      if (held && typeof held === 'object') {
        Object.keys(held).forEach(function (k) { if (edited.indexOf(k) < 0) out[k] = held[k]; });
      }
      if (v('title')) out.title = v('title');
      if (v('description')) out.description = v('description');
      var kw = v('keywords').split(',').map(function (x) { return x.trim(); }).filter(Boolean);
      if (kw.length) out.keywords = kw;
      if (v('page')) out.page = v('page');
      if (v('citation') || v('url')) {
        out.paper = {};
        if (v('citation')) out.paper.citation = v('citation');
        if (v('url')) out.paper.url = v('url');
      }
      return out;
    },
  };

  /**
   * `Sienna.modelDialog(d, host)` — **Model properties**: its Metadata
   * (`Sienna.metadataForm`), then the whole model's own settings (Robert, 2026-11-18: the model is, in effect, the top-level
   * submodel). Its fields are the submodel dialog's that the schema marks
   * `atTop`, on the same tabs, made by the same rows; they are kept in the
   * model's `props` (`Diagram.setModelProperties`, one undo step). Opened by a
   * double-click on the diagram's background, or Edit ▸ Model properties….
   * No Name row: a model is renamed with File ▸ Rename model.
   *
   * @param {Sienna.Diagram} d
   * @param {jQuery} [host] element to overlay (defaults to the document body)
   */
  Sienna.modelDialog = function (d, host) {
    var m = d.model();
    if (!m) return null;
    var schema = d.schema();
    var fields = ((schema.submodel || {}).fields || []).filter(function (f) { return f.atTop; });
    var el = { props: d.modelProps() };

    // **Metadata** first: what most people will come here for. Its fields
    // are `data-meta`, not `data-field`: they are the model's `metadata`,
    // not its props.
    var meta = Sienna.metadataForm;
    var heldMeta = meta.toFields(m.metadata);
    var tabs = [{ key: 'tab-Metadata', label: 'Metadata', rows: meta.FIELDS.map(function (f) {
      var id = 'fld-meta-' + f.key;
      var control = f.long
        ? '<textarea id="' + id + '" rows="3" data-meta="' + f.key + '" placeholder="' + esc(f.hint) + '">' + esc(heldMeta[f.key]) + '</textarea>'
        : '<input type="text" id="' + id + '" data-meta="' + f.key + '" placeholder="' + esc(f.hint) + '" value="' + esc(heldMeta[f.key]) + '">';
      return '<div class="slx-dlg-row"><label for="' + id + '">' + esc(f.label) + '</label>' + control + '</div>';
    }) }];
    fields.forEach(function (f) {
      var label = f.tab || 'Properties';
      var t = tabs.filter(function (x) { return x.label === label; })[0];
      if (!t) tabs.push(t = { key: 'tab-' + label, label: label, rows: [] });
      t.rows.push(fieldHtml(f, readValue(el, f)));
    });
    var strip = tabs.map(function (t, i) {
      return '<button type="button" class="slx-dlg-tab' + (i === 0 ? ' slx-dlg-tab-on' : '')
        + '" data-tab="' + esc(t.key) + '">' + esc(t.label) + '</button>';
    }).join('');
    var panels = tabs.map(function (t, i) {
      return '<div class="slx-dlg-tab-panel' + (i === 0 ? '' : ' slx-hidden')
        + '" data-panel="' + esc(t.key) + '">' + t.rows.join('') + '</div>';
    }).join('');

    var $host = host && host.length ? host : $('body');
    $host.find('.slx-dlg-backdrop').remove();
    var $back = $('<div class="slx-dlg-backdrop">').appendTo($host);
    var $dlg = $(
      '<div class="slx-dlg slx-dlg-tabbed slx-dlg-model" role="dialog" aria-modal="true">'
      + '<h2>Model properties: ' + esc(m.name || m.id || '') + '</h2>'
      + '<div class="slx-dlg-tabs" role="tablist">' + strip + '</div>'
      + '<div class="slx-dlg-fields">' + panels + '</div>'
      + '<div class="slx-dlg-buttons">'
      + '<button type="button" data-act="cancel">Cancel</button>'
      + '<button type="button" data-act="ok">OK</button>'
      + '</div></div>'
    ).appendTo($back);

    $dlg.on('click', '.slx-dlg-tab', function () {
      var key = $(this).attr('data-tab');
      $dlg.find('.slx-dlg-tab').removeClass('slx-dlg-tab-on').filter(this).addClass('slx-dlg-tab-on');
      $dlg.find('.slx-dlg-tab-panel').addClass('slx-hidden')
        .filter('[data-panel="' + key + '"]').removeClass('slx-hidden');
    });

    function close() {
      $(document).off('keydown.slxmodeldlg');
      $back.remove();
    }
    function commit() {
      var changes = {};
      $dlg.find('[data-field]').each(function () {
        changes[$(this).attr('data-field')] = this.type === 'checkbox' ? this.checked : $(this).val();
      });
      // Only what changed, so OK on an untouched dialog writes nothing.
      var was = d.modelProps();
      Object.keys(changes).forEach(function (k) {
        if (String(changes[k] == null ? '' : changes[k]) === String(was[k] == null ? '' : was[k])) delete changes[k];
      });
      var typed = {};
      $dlg.find('[data-meta]').each(function () { typed[$(this).attr('data-meta')] = $(this).val(); });
      var nowMeta = meta.fromFields(typed, m.metadata);
      var metaChanged = JSON.stringify(nowMeta) !== JSON.stringify(meta.fromFields(heldMeta, m.metadata));
      if (Object.keys(changes).length || metaChanged) {
        d.setModelProperties(changes, metaChanged ? nowMeta : undefined);
      }
      close();
    }
    $dlg.on('click', '[data-act=ok]', commit);
    $dlg.on('click', '[data-act=cancel]', close);
    $back.on('mousedown', function (e) { if (e.target === $back[0]) close(); });
    $(document).on('keydown.slxmodeldlg', function (e) {
      if (e.key === 'Escape') close();
      else if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA') commit();
    });
    $dlg.find('[data-meta], [data-field]').first().focus();
    return { close: close, element: $dlg };
  };
})(window.Sienna, window.jQuery);

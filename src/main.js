/**
 * Bootstrap for the simile app: build the App, define the menus, restore panels.
 *
 * The Widgets menu is generated from the manifest in src/widgets/index.js, so
 * it fills in automatically as widgets are registered. The File menu handles
 * model lifecycle and interchange: under `file://` a browser cannot write
 * silently, so saving is a download and opening is a file chooser — the shell's
 * `Sienna.files` wraps both.
 *
 * Classic script — runs after all shell scripts have loaded. No imports/exports.
 */
(function (Sienna) {
  'use strict';

  var app = new Sienna.App('#app');

  /**
   * What a panel is called (§25): `<model id>: <widget>/<n>`, e.g.
   * `growth: plotter/2`. Three parts because all three are needed to tell one
   * panel from another once a session has a few models open at once — the name
   * of the model alone repeats across its diagram and its plots, and the name
   * of the widget alone repeats across models.
   *
   * `n` counts per (model, widget), not across the workspace, so the second
   * plotter for `growth` is `plotter/2` however many plots other models have.
   * It is the lowest free number among the panels open NOW, so closing
   * `plotter/1` frees the name for the next one rather than counting for ever.
   * Assigned once, at creation, and then carried in the title the workspace
   * persists — a title that renumbered itself as neighbours came and went would
   * not be an identifier at all.
   */
  /** What a model is called — its name, which may be changed; else its id. */
  function modelName(subjectPath) {
    if (!subjectPath) return '';
    var doc = Sienna.userData.get(subjectPath);
    return (doc && doc.name) || String(subjectPath).split('/').pop();
  }

  function panelTitle(subjectPath, widget) {
    var id = modelName(subjectPath);
    var taken = {};
    app.panels().forEach(function ($p) {
      if ($p.panel('ref') !== subjectPath) return;
      if (app.widgetOf($p) !== widget) return;
      var m = /\/(\d+)$/.exec($p.panel('title') || '');
      if (m) taken[Number(m[1])] = true;
    });
    var n = 1;
    while (taken[n]) n++;
    return (id ? id + ': ' : '') + widget + '/' + n;
  }

  /**
   * Does `$p` already carry a title in the scheme above? Then it keeps it —
   * number and all. Two panels of the same widget on the same model are
   * perfectly allowed, side by side in one window, and the number is how you
   * tell them apart; a number that changed on a refresh, or as neighbours came
   * and went, would not be an identifier at all.
   */
  function hasSchemeTitle($p) {
    return schemeNumber($p, modelName($p.panel('ref') || '')) != null;
  }

  /** The `n` of a title `<prefix>: <widget>/<n>`, or null if it is not one. */
  function schemeNumber($p, name) {
    var prefix = (name ? name + ': ' : '') + app.widgetOf($p) + '/';
    var title = $p.panel('title') || '';
    var rest = title.slice(prefix.length);
    return title.indexOf(prefix) === 0 && /^\d+$/.test(rest) ? rest : null;
  }

  /**
   * Name a panel that has no scheme title yet (§25.2): one a template made
   * ("Run control"), or one restored from a session saved before the scheme
   * or by a build with other rules. It takes the lowest free number, like any
   * panel made from the menu. A collection is named after its model and its
   * template ("growth: Simulation") when it is made, and a bare panel names
   * itself; neither is one of a numbered series.
   */
  function nameIfUnnamed($p) {
    var widget = app.widgetOf($p);
    if (!widget || widget === 'container') return;
    // About no model, and only ever one: it keeps its own name.
    if (widget === 'samples') { $p.panel('title', 'Sample models'); return; }
    if (hasSchemeTitle($p)) return;
    var ref = $p.panel('ref') || '';
    // Titled after the model's id, as panels were before a model could be
    // renamed: the same title under its name, number kept.
    var n = ref ? schemeNumber($p, ref.split('/').pop()) : null;
    if (n != null) { $p.panel('title', modelName(ref) + ': ' + widget + '/' + n); return; }
    $p.panel('title', panelTitle(ref, widget));
  }

  // Every panel as it appears, from any depth. Not while restoring: a restored
  // panel's title is only checked once all of them are back, so an old one
  // cannot take a number a later one in the session already has.
  var restoring = true;
  app.$workspace.on('slxpaneladd', function (e, $p) {
    if (!restoring) nameIfUnnamed($p);
  });
  function afterRestore() {
    restoring = false;
    app.panels().forEach(nameIfUnnamed);
    app.persist();
  }

  /**
   * One Widgets entry per registered widget, in registration order (none yet).
   *
   * A widget panel is bound to the CURRENT model by its `ref` (§25). A plot or
   * a grid is not a view of the model's structure the way the diagram is, but
   * it is about that model and nothing else, and `ref` is the shell's word for
   * what a panel is about — it is what makes the titlebar colour, the numbering
   * and File's idea of the current model all agree without a second concept.
   */
  function openWidget(w) {
    var subject = Sienna.documents.current(app) || '';
    // One with no role is a panel of its own at the top level (Metadata):
    // it opens at its working size, not at a tool panel's.
    var spec = Sienna.widgetRegistry.spec(w.name) || {};
    app.addPanel({
      title: panelTitle(subject, w.name),
      widget: w.name,
      ref: subject,
      options: w.options,
      geometry: !spec.role && spec.workingSize ? spec.workingSize : undefined,
    });
  }
  // The app's own; the ones the user added come after, from the shell
  // (sienna's added-widgets.js), opened the same way.
  // Not the Sample models panel, which is about no model: File opens it.
  var widgetItems = Sienna.widgetRegistry.list().filter(function (w) {
    return !w.external && w.name !== 'samples';
  }).map(function (w) {
    return { label: w.label, onSelect: function () { openWidget(w); } };
  });

  /**
   * Is this parsed file a model this editor can open?
   *
   * Deliberately more than a shape check. The shell hands over anything the
   * user picked, and without a schema test a file from another notation
   * imports happily, joins the model list, and only fails when a panel tries
   * to draw it — leaving the user a document they cannot open and no
   * explanation. Refusing here means one clear sentence instead.
   *
   * Content validation belongs to simile and not to the shell (§18): the shell
   * never inspects a document's contents.
   */
  function validateModel(obj) {
    if (!obj || typeof obj !== 'object') throw new Error('that is not a model file');
    if (!obj.nodes || !obj.arcs) throw new Error('expected a model with nodes and arcs');

    // Migrate BEFORE the checks below, in place. The shell hands `validate` the
    // very object it is about to store, and a file written before `compartment`
    // became `stock` is not a bad file — it is an old one, and the difference
    // matters to whoever saved it. Bringing it forward here means the app has
    // exactly one place that knows how to read an older model, shared by the
    // File menu's Open and by the startup pass over the store.
    Sienna.Diagram.migrate(obj);

    var format = obj.format == null ? 1 : obj.format;
    if (!(format <= Sienna.Diagram.FORMAT)) {
      throw new Error('it was saved by a newer version of simile (format ' + format
                      + '; this one reads up to ' + Sienna.Diagram.FORMAT + ')');
    }

    // A model names the notation it is written in, and we can only draw a
    // notation we have. Naming what IS available turns a dead end into a hint.
    var schema = obj.schema;
    if (!schema) throw new Error('the file does not say which notation it uses');
    if (!Sienna.schemas.has(schema)) {
      throw new Error('it uses the notation "' + schema + '", which this editor does not have'
                      + ' (available: ' + Sienna.schemas.list().join(', ') + ')');
    }
  }

  // Tell the shell what a simile document IS. The File menu itself — New,
  // Open, Save as, and the list of stored models — belongs to the shell
  // (Sienna.documents), because it is conventional furniture that should not
  // vary between the applications sienna hosts, and because a model will
  // eventually be viewed by several widgets, none of which should own saving
  // it. All simile supplies is the shape of an empty model and which widget
  // opens one.
  Sienna.documents.configure({
    root: 'models',
    label: 'model',
    widget: 'diagram',
    // Four times the panel default's width and roughly twice its height. The
    // default is sized for a tool panel: at 260px the diagram's own palette
    // wraps into six rows, so the toolbars are taller than the canvas and a new
    // model opens with nowhere to draw. No position, so panels still cascade.
    geometry: { width: 1040, height: 680 },
    // The empty-model shape lives in the model layer, not here, so that a
    // model made from the File menu and one made from code cannot differ.
    create: function (id) { return Sienna.Diagram.emptyModel(id); },
    validate: validateModel,
    panelTitle: function (doc) { return panelTitle(doc.path, 'diagram'); },
    // Simile's own formats, in and out. These used to be a top-level `Simile`
    // menu of their own, which put two file commands somewhere no one looks
    // for file commands. They are about a different program, but they are
    // still Open and Save, so File is where they belong.
    extraItems: function () {
      return [
        { label: 'Import Simile model (.pl / .sml)…', onSelect: importSimileFile },
        { label: 'Export current model as .pl…', onSelect: exportSimileFile },
        { label: 'Export model as script (.js)…', onSelect: exportScriptFile },
      ];
    },
    // At the very bottom (Robert): models the user does not have yet.
    trailingItems: function () {
      return [{ label: 'Sample models…', onSelect: function () { openSamples(); } }];
    },
    // A model just opened, not brought back with a session: its default
    // displays, prepared and run once (src/presentation.js).
    // A model spec written outside the app has no positions for where its
    // arcs cross a submodel's edge: placed now, as the editor would have
    // placed them, one undoable action and only when one is missing.
    opened: function (path) {
      var d = new Sienna.Diagram(path);
      if (d.portsMissing()) {
        Sienna.actions.dispatch({ type: 'diagram.seedPorts', target: path, payload: {} },
          function () { d._seedAllPorts(); });
      }
      Sienna.presentation.apply(app, path);
    },
  });

  // =======================================================================
  // SAMPLE MODELS, AND THE WELCOME
  // =======================================================================
  // The Sample models panel (src/widgets/samples.js) lists the model
  // gallery's models. ONE of it: asked for again, the one open is brought
  // forward. `?gallery=<address>` points it at another copy of the gallery
  // (a check's own).

  function openSamples() {
    var open = app.windows().filter(function ($p) { return app.widgetOf($p) === 'samples'; })[0];
    if (open) { app.showWindow(open); return Promise.resolve(open); }
    var gallery = null;
    try { gallery = new URLSearchParams(window.location.search).get('gallery'); } catch (e) { /* none */ }
    return app.addPanel({
      title: 'Sample models',
      widget: 'samples',
      options: gallery ? { gallery: gallery } : undefined,
      geometry: { width: 900, height: Math.max(300, Math.min(620, window.innerHeight - 120)) },
    });
  }

  /**
   * A first visit (no models, no session): the Sample models panel, and a
   * word of welcome over it, gone at the user's first press or key
   * (Robert, 2026-11-15). Its own links work: they are what it is for.
   */
  function welcome() {
    openSamples();
    var tutorials = [
      ['Bank account', 'help/tutorials/bank-account.html'],
      ['Predator-prey', 'help/tutorials/predator-prey.html'],
      ['Trees', 'help/tutorials/trees.html'],
    ];
    var $box = $('<div class="slx-welcome" role="dialog" aria-label="Welcome to Simile">')
      .append($('<h2>').text('Welcome to Simile'))
      .append($('<p>').text('You can select a model from the list of sample models, and open it to explore, or work through a tutorial:'));
    var $ul = $('<ul>').appendTo($box);
    tutorials.forEach(function (t) {
      $('<li>').append($('<a target="_blank" rel="noopener">').attr('href', t[1]).text(t[0])).appendTo($ul);
    });
    $box.append($('<p class="slx-welcome-small">')
      .text('Later, File ▸ Sample models… and Help ▸ Tutorials bring them back.'))
      .appendTo(document.body);
    var gone = function (e) {
      if (e && e.type === 'pointerdown' && $box[0].contains(e.target)) return;   // a click follows
      $box.remove();
      document.removeEventListener('pointerdown', gone, true);
      document.removeEventListener('keydown', gone, true);
    };
    $box.on('click', function () { setTimeout(gone, 0); });
    document.addEventListener('pointerdown', gone, true);
    document.addEventListener('keydown', gone, true);
  }

  // =======================================================================
  // REPLAY
  // =======================================================================
  // Every model edit already goes through `Sienna.actions.dispatch`, so a whole
  // modelling session is on tape without anything being added for it. What the
  // shell cannot know is how to re-perform this app's LAYOUT actions, so those
  // get handlers here; model edits need none, since replay re-applies each
  // entry's captured `changes` and `_watchModel` redraws the bound widgets.

  function panelById(id) {
    return app.$workspace.workspace('panelById', id);
  }

  Sienna.actions.onReplay('panel.add', function (e) {
    // `ref` is what makes a replayed diagram panel view the right model. The
    // recorded id says where the panel goes — inside a collection it is a path
    // ('p1/p0/p1') — and the options carry what a collection was made with.
    return app.addPanel({
      id: e.target,
      title: e.payload.title,
      widget: e.payload.widget || undefined,
      ref: e.payload.ref || '',
      options: e.payload.options || undefined,
    });
  });
  Sienna.actions.onReplay('layout.apply', function (e) {
    // The panels re-opened into the layout were logged after this, each in its
    // own right, so replay must not open them a second time.
    return app.applyLayout(e.payload.name, { keepPanels: false });
  });
  // A tiled panel's share and a tab being chosen belong to the workspace the
  // panel sits in, which is its parent element.
  Sienna.actions.onReplay('panel.share', function (e) {
    var $p = panelById(e.target);
    if ($p) $p.parent().workspace('share', e.target, e.payload.share);
  });
  // A collection re-arranged from its Arrange contents button.
  Sienna.actions.onReplay('panel.arrange', function (e) {
    var $p = panelById(e.target);
    if ($p) $p.panel('content').container('mode', e.payload.mode, e.payload.direction || undefined);
  });
  Sienna.actions.onReplay('panel.activate', function (e) {
    var $p = panelById(e.target);
    if ($p) $p.parent().workspace('activate', e.target);
  });
  Sienna.actions.onReplay('panel.close', function (e) {
    var $p = panelById(e.target);
    if ($p) $p.panel('close');
  });
  function replayGeometry(e) {
    var $p = panelById(e.target);
    if ($p) $p.panel('setGeometry', e.payload);
  }
  Sienna.actions.onReplay('panel.move', replayGeometry);
  Sienna.actions.onReplay('panel.resize', replayGeometry);
  Sienna.actions.onReplay('panel.minimize', function (e) {
    var $p = panelById(e.target);
    if ($p) $p.panel('minimize', !!e.payload.minimized);
  });
  Sienna.actions.onReplay('panel.maximize', function (e) {
    var $p = panelById(e.target);
    if ($p) $p.panel('maximize', !!e.payload.maximized);
  });

  /**
   * Rewrite the timestamps so a session is worth watching.
   *
   * Real timings are useless as video: a modeller thinks for two minutes, then
   * fires off six actions in a second. Replayed faithfully that is two minutes
   * of nothing followed by a blur. Clamping every gap into a narrow band gives
   * an even pace — which is what someone watching a model being built actually
   * wants, and it costs only a copy of the log.
   *
   * A speed multiplier alone cannot do this: it scales every gap equally, so
   * the pauses still dominate whatever number you pick.
   */
  function paced(entries, minGap, maxGap) {
    var t = entries.length ? entries[0].ts : 0;
    var prev = null;
    return entries.map(function (e) {
      if (prev != null) t += Math.min(Math.max(e.ts - prev, minGap), maxGap);
      prev = e.ts;
      return Object.assign({}, e, { ts: t });
    });
  }

  /**
   * Replay onto a clean slate — which means DESTROYING the current one. Replay
   * needs it: freshly minted panel ids must line up with the recorded ones.
   *
   * Hence the confirmation, and hence its wording. The action log lives in
   * memory only, so it does not survive a reload: after one, the log is empty
   * while `localStorage` still holds the models, and replaying then would clear
   * everything and put nothing back. That is the trap this guards.
   */
  /**
   * Which stored models this log could NOT put back.
   *
   * The trap this exists for: the action log lives in memory, `localStorage`
   * holds the models, and the two part company at every reload. Come back the
   * next day and you have four models and an empty log — and a replay, which
   * must start from a clean slate, would delete all four and rebuild nothing.
   *
   * A general warning is not good enough for that, because the condition is
   * exactly checkable: a model is safe if the log contains the action that
   * created it. So say which ones are about to be lost, by name.
   */
  function modelsNotInLog(session) {
    var created = {};
    session.forEach(function (e) {
      (e.changes || []).forEach(function (c) {
        // The WHOLE model being written — `models/growth`, not
        // `models/growth/nodes/node3/label`. Creating a model writes the whole
        // object at once, whereas an edit writes deep inside one that must
        // already exist. Counting edits would be the dangerous mistake: a log
        // holding nothing but a rename would claim it could rebuild the model,
        // and replaying it would leave a stub with a single label in it.
        var m = /^models\/([^/]+)$/.exec(c.ref || '');
        if (m && c.value !== undefined) created[m[1]] = true;
      });
    });
    return (Sienna.userData.keys('models') || []).filter(function (id) {
      return !created[id];
    });
  }

  function replaySession(watch) {
    var session = Sienna.actions.log();
    if (!session.length) {
      window.alert('Nothing recorded to replay.\n\n'
        + 'The action log is kept in memory only, so it starts empty after a '
        + 'reload. Build something first, or open a saved session log.');
      return;
    }
    var doomed = modelsNotInLog(session);
    if (!window.confirm(
      'Replay ' + session.length + ' recorded actions?\n\n'
      + 'This first CLEARS the workspace and every stored model, then rebuilds '
      + 'from the log.'
      + (doomed.length
        ? '\n\nTHIS LOG CANNOT REBUILD: ' + doomed.join(', ')
          + '.\nThose models will be deleted permanently. Save them first '
          + '(File ▸ Save model) if you want to keep them.'
        : '\n\nEvery stored model is in the log, so all of them come back.'))) return;

    app.clearWorkspace();
    Sienna.userData.clear();
    Sienna.history.clear();
    Sienna.actions
      .replay(watch ? paced(session, 150, 1200) : session, watch ? { speed: 1 } : {})
      .catch(function (e) {
        window.alert('Replay stopped: ' + (e && e.message ? e.message : e));
      });
  }

  /**
   * Pick a file and hand back its TEXT.
   *
   * `Sienna.files.pickFile` parses JSON, which a `.pl` is not. A raw-text
   * picker is generic furniture and belongs in the shell rather than here; it
   * is local for now because sienna is a submodule and this is the first app
   * that has wanted one.
   */
  function pickText(accept, cb) {
    var input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.addEventListener('change', function () {
      var file = input.files && input.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () { cb(String(reader.result), file.name); };
      reader.readAsText(file);
    });
    input.click();
  }

  /** A model id from a filename: `landuse1b.pl` → `landuse1b`. */
  // =======================================================================
  // OPENING A MODEL FROM AN ADDRESS
  // =======================================================================
  // `index.html?open=<address of a model's .json>` — how the model gallery's
  // page (or any page, or a link in an email) opens a model in the app: the
  // file File ▸ Save writes, fetched, added to the user's models as a copy,
  // and opened. Any address (Robert): a model is data, never run, and is
  // checked as File ▸ Open checks one. Parameter values come from
  // `&parameters=<address>`, or else from `<name>.parameters.json` beside
  // the model, if there is one. The copy records where it came from
  // (`openedFrom`), so opening the same address again offers that copy.
  // Fetching from another site needs it to allow that (CORS); GitHub Pages
  // does, for any file. From a copy of the app opened from disk, only web
  // addresses can be fetched. The app then starts clean (see the end).

  /** `{model, parameters}` from the address bar, taken out of it, or null. */
  function openRequested() {
    var q;
    try { q = new URLSearchParams(window.location.search); } catch (e) { return null; }
    var model = q.get('open');
    if (!model) return null;
    var parameters = q.get('parameters');
    // Once only: a reload must not open another copy. Taken out of the text
    // as it stands, so the rest is left exactly as it was (`?newuser`).
    var rest = window.location.search.replace(/^\?/, '').split('&').filter(function (kv) {
      return !/^(open|parameters)(=|$)/.test(kv);
    }).join('&');
    try {
      history.replaceState(history.state, '',
        window.location.pathname + (rest ? '?' + rest : '') + window.location.hash);
    } catch (e) { /* the address stays; a reload asks again about the copy */ }
    return { model: model, parameters: parameters };
  }

  /**
   * A question with buttons that say what they do, in place of confirm().
   * Resolves to the value of the button pressed, or null for Escape (nothing
   * done). Enter presses the focused button, the `primary` one at first.
   */
  function askChoice(heading, text, buttons) {
    return new Promise(function (resolve) {
      var $back = $('<div class="slx-ask-back">');
      var $box = $('<div class="slx-ask" role="alertdialog" aria-modal="true">')
        .append($('<p class="slx-ask-head">').text(heading))
        .append(text ? $('<p>').text(text) : null)
        .appendTo($back);
      var $row = $('<div class="slx-ask-buttons">').appendTo($box);
      var first = null;
      var done = function (value) {
        document.removeEventListener('keydown', onKey, true);
        $back.remove();
        resolve(value);
      };
      buttons.forEach(function (b) {
        var $b = $('<button type="button">').text(b.label).toggleClass('slx-ask-primary', !!b.primary)
          .on('click', function () { done(b.value); }).appendTo($row);
        if (b.primary) first = $b;
      });
      var onKey = function (e) {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(null); }
      };
      document.addEventListener('keydown', onKey, true);
      $back.appendTo(document.body);
      (first || $row.children().first()).trigger('focus');
    });
  }

  function openFromAddress(address, parametersAddress) {
    var said = function (e) {
      var m = e && e.message ? e.message : String(e);
      return m.charAt(0).toUpperCase() + m.slice(1);
    };
    var url = address;
    try { url = Sienna.remote.absolute(address); } catch (e) { /* said below */ }
    return Sienna.remote.model(address, parametersAddress).then(function (got) {
      // A copy already among the user's models?
      var had = Sienna.documents.list().filter(function (d) {
        var m = Sienna.userData.get(d.path);
        return m && m.openedFrom && m.openedFrom.url === got.url;
      })[0];
      if (!had) return got;
      // Not confirm(): its OK and Cancel do not say what they do (Robert).
      return askChoice('You already have a copy of this model: “' + had.name + '”.',
        'Open it with any changes you made to it, or make a new copy from the address.',
        [{ label: 'Make new copy', value: 'new' },
          { label: 'Open previous copy', value: 'old', primary: true }]).then(function (choice) {
        if (choice === 'old') Sienna.documents.openOrShow(app, had.path);
        return choice === 'new' ? got : null;
      });
    }).then(function (got) {
      if (!got) return;
      var model = got.model;
      model.openedFrom = { url: got.url, at: new Date().toISOString() };
      var path;
      try { path = Sienna.documents.import(model); } catch (e) {
        throw new Error('the file there is not a model this app can open: ' + (e && e.message));
      }
      var notes = got.problem ? [said({ message: got.problem }) + '.'] : [];
      if (got.parameters) {
        var given = Sienna.Simulation.readParameterFile(path, got.parameters);
        Sienna.Simulation.setInputValues(path, given.values, true, given.fills, given.wraps);
        var told = [];
        if (given.unknown.length) told.push('not in this model: ' + given.unknown.join(', '));
        if (given.bad.length) told.push('not taken: ' + given.bad.join('; '));
        if (told.length) {
          notes.push('Parameter values were loaded from ' + got.parametersAt
            + ', but some were not used — ' + told.join('. ') + '.');
        }
      }
      Sienna.documents.open(app, path);
      if (notes.length) window.alert(notes.join('\n\n'));
    }).catch(function (e) {
      window.alert('Could not open the model at\n' + url + '\n\n' + said(e) + '.');
    });
  }

  function idFromFilename(name) {
    var base = String(name).replace(/\.(pl|sml)$/i, '').replace(/[^A-Za-z0-9_-]+/g, '-');
    return base.replace(/^-+|-+$/g, '').toLowerCase() || 'imported';
  }

  /**
   * What the import did, in the order that matters: what it could not do, then
   * what it guessed, then what it threw away. An import that quietly loses
   * something is the failure mode worth spending a dialog on.
   */
  function importReport(r, id) {
    var by = {};
    r.notes.forEach(function (n) { (by[n.kind] = by[n.kind] || []).push(n.text); });
    var lines = ['Imported as "' + id + '": ' + r.stats.nodes + ' nodes, '
      + r.stats.arcs + ' arcs, ' + r.stats.submodels + ' submodels.'];
    ['dropped', 'unsupported', 'incomplete', 'passed-through', 'inferred', 'ambiguous', 'renamed', 'ignored']
      .forEach(function (kind) {
        var list = by[kind];
        if (!list) return;
        lines.push('');
        lines.push(kind.toUpperCase() + ' (' + list.length + ')');
        list.slice(0, 6).forEach(function (t) { lines.push('  • ' + t); });
        if (list.length > 6) lines.push('  …and ' + (list.length - 6) + ' more');
      });
    return lines.join('\n');
  }

  function importSimileFile() {
    pickText('.pl,.sml,text/plain', function (text, filename) {
      var r;
      try {
        r = Sienna.importSimile.read(text);
      } catch (e) {
        window.alert('Could not read that file: ' + (e && e.message ? e.message : e));
        return;
      }
      var id = idFromFilename(filename);
      var path = 'models/' + id;
      // Never overwrite a stored model without being asked — an import is not
      // a reason to lose work that happens to share a filename.
      if (Sienna.userData.get(path)) {
        var alt = window.prompt('A model called "' + id + '" already exists.\n'
          + 'Name for the imported one (or Cancel):', id + '-imported');
        if (!alt) return;
        id = idFromFilename(alt);
        path = 'models/' + id;
        if (Sienna.userData.get(path)) { window.alert('"' + id + '" is taken too.'); return; }
      }
      Sienna.importSimile.install(path, r.model);
      window.alert(importReport(r, id));
      app.addPanel({ title: r.model.name || id, widget: 'diagram', ref: path });
    });
  }

  /**
   * The current model, as Prolog, into a file the user picks. The exporter
   * refuses a model it cannot faithfully convert, and that message is worth
   * showing whole — it names the elements to fix.
   */
  function exportSimileFile() {
    var path = Sienna.documents.current(app);
    if (!path) { window.alert('There is no current model — open one first.'); return; }
    var model = Sienna.userData.get(path);
    var text;
    try {
      text = Sienna.exportSimile.prolog(model);
    } catch (e) {
      window.alert(e && e.message ? e.message : String(e));
      return;
    }
    var name = String(path).split('/').pop() + '.pl';
    // `Sienna.files` serialises to JSON; Prolog is text, so this writes its own
    // Blob. Same gap as `pickText` above, and the same reason.
    var url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  /**
   * File ▸ Export model as script: the current model as a `.js` file that a
   * page with widgets embedded in it loads with `<script>` (src/page.js) —
   * which works from disk, where fetching a file beside the page does not.
   * One call, `Simile.model(name, model, run)`, so several models can share a
   * page; `run` is the run settings chosen for it here, if any were.
   *
   * The name is the model's own, made fit to be a page's `data-model`:
   * `Predator-prey` → `predator-prey`. The file is named after it.
   */
  function scriptName(model, path) {
    var n = String(model.name || '').trim().toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
    return n || String(path).split('/').pop();
  }

  function exportScriptFile() {
    var path = Sienna.documents.current(app);
    if (!path) { window.alert('There is no current model — open one first.'); return; }
    var model = Sienna.userData.get(path);
    // A model that will not convert would not run on a page either: say why
    // now, in the modeller's terms, rather than in a reader's browser later.
    try {
      Sienna.exportSimile.prolog(model);
    } catch (e) {
      window.alert(e && e.message ? e.message : String(e));
      return;
    }
    var name = scriptName(model, path);
    var copy = JSON.parse(JSON.stringify(model));
    copy.id = name;
    var run = Sienna.Simulation.settingsFor(path);
    var text = '// ' + (model.name || name) + ' — a Simile model, exported '
      + new Date().toISOString().slice(0, 10) + '.\n'
      + '// For a page with widgets embedded in it: load this file with\n'
      + '//   <script src="' + name + '.js"></script>\n'
      + '// and refer to the model as data-model="' + name + '" (see src/page.js).\n'
      + 'Simile.model(' + JSON.stringify(name) + ', ' + JSON.stringify(copy, null, 2)
      + (run ? ', ' + JSON.stringify(run) : '') + ');\n';
    // Text, not JSON, so its own Blob — as for .pl above.
    var url = URL.createObjectURL(new Blob([text], { type: 'text/javascript' }));
    var a = document.createElement('a');
    a.href = url;
    a.download = name + '.js';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  // ---- top-level panels -----------------------------------------------
  // A collection at the top level — a model's Model panel, its Simulation
  // panel (never "window" to the user: Robert). These find a model's by the
  // template they were made from (src/layouts.js).

  /** The open top-level panels made from one template, frontmost first. */
  function windowsOf(template) {
    return app.windows().filter(function ($p) {
      var $c = $p.panel('content');
      return $c.hasClass('slx-container') && $c.container('option', 'fromTemplate') === template;
    }).sort(function (a, b) {
      return (parseInt(b.css('z-index'), 10) || 0) - (parseInt(a.css('z-index'), 10) || 0);
    });
  }

  /** Side by side, or say why not. */
  function arrange(list, need) {
    if (list.length < 2) { window.alert(need); return; }
    app.sideBySide(list.slice(0, 2));
  }

  var arrangeItems = [
    {
      label: 'This model beside its simulation',
      onSelect: function () {
        var ref = Sienna.documents.current(app);
        var pick = function (t) {
          return windowsOf(t).filter(function ($p) { return $p.panel('ref') === ref; });
        };
        arrange(pick('Model').concat(pick('Simulation')),
          'This needs the current model\'s model and simulation panels open.');
      },
    },
    {
      label: 'Two models side by side',
      onSelect: function () {
        arrange(windowsOf('Model'), 'This needs two model panels open — the two frontmost are used.');
      },
    },
    {
      label: 'Two simulations side by side',
      onSelect: function () {
        arrange(windowsOf('Simulation'), 'This needs two simulation panels open — the two frontmost are used.');
      },
    },
  ];

  /** Model properties of the current model, over its diagram if one is open. */
  function openModelProperties() {
    var path = Sienna.documents.current(app);
    if (!path || !Sienna.userData.get(path)) { window.alert('No model is open.'); return; }
    var $p = app.panels().filter(function ($x) { return $x.panel('ref') === path && $x.find('.slx-diagram').length; })[0];
    var $host = $p ? $p.find('.slx-diagram').first() : $('body');
    if ($p) app.showWindow($p);
    Sienna.modelDialog(new Sienna.Diagram(path), $host);
  }

  function arrangeDiagram() {
    var path = Sienna.documents.current(app);
    if (!path || !Sienna.userData.get(path)) { window.alert('No model is open.'); return; }
    var $p = app.panels().filter(function ($x) { return $x.panel('ref') === path && $x.find('.slx-diagram').length; })[0];
    if (!$p) { window.alert('Open the model\'s diagram first.'); return; }
    app.showWindow($p);
    $p.find('.slx-diagram').first().diagram('arrange');
  }

  function buildMenu() {
    return [
    {
      label: 'Edit',
      items: [
        { label: 'Undo', onSelect: function () { Sienna.history.undo(); } },
        { label: 'Redo', onSelect: function () { Sienna.history.redo(); } },
        // The model's own settings, as a submodel's dialog holds a submodel's
        // (the model is the top-level submodel, Robert 2026-11-18). Also a
        // double-click on the diagram's background.
        { label: 'Model properties…', onSelect: openModelProperties },
        // Automatic layout (src/arrange.js, NOTE-graph-layout.md): the
        // diagram's own "arrange" button, for the current model.
        { label: 'Arrange diagram', onSelect: arrangeDiagram },
      ],
    },
    {
      label: 'Widgets',
      items: function () { return widgetItems.concat(Sienna.addedWidgets.menuItems(app, openWidget)); },
    },
    {
      label: 'View',
      items: [
        // How the workspace is arranged (src/layouts.js). Switching re-opens
        // every panel into the new arrangement, so nothing is lost.
        // Every open window, to bring one to the front; re-drawn as windows
        // come and go.
        { label: 'Panels', items: function () { return app.windowItems(); } },
        { label: 'Arrange panels', items: arrangeItems },
        { label: 'Layout', items: Sienna.layouts.menuItems(app) },
        { label: 'Clear workspace', onSelect: function () { app.clearWorkspace(); } },
      ],
    },
    {
      // Saving the log is not a nicety: the log is in memory only, so this is
      // the only way a session outlives the tab it was made in.
      label: 'Session',
      items: [
        // What someone opening simile for the first time sees: a new tab with a
        // store of its own, emptied each time. Nothing here is touched.
        { label: 'Open as a new user (new tab)', onSelect: function () { Sienna.openAsNewUser(); } },
        { separator: true },
        { label: 'Watch replay', onSelect: function () { replaySession(true); } },
        { label: 'Replay at once', onSelect: function () { replaySession(false); } },
        { separator: true },
        {
          label: 'Save session log…',
          onSelect: function () {
            Sienna.files.saveAs('simile-session.json', Sienna.actions.toJSON());
          },
        },
        {
          label: 'Open session log…',
          onSelect: function () {
            Sienna.files.pickFile(function (obj) {
              if (!Array.isArray(obj)) {
                window.alert('That is not a session log.');
                return;
              }
              Sienna.actions.fromJSON(obj);
              window.alert(obj.length + ' actions loaded. Session ▸ Watch replay to run them.');
            });
          },
        },
      ],
    },
    {
      label: 'Help',
      items: [
        // Help pages open in a tab of their own, beside the app rather than over it.
        {
          label: 'Tutorials',
          items: [
            { label: 'Bank account', onSelect: function () { window.open('help/tutorials/bank-account.html', '_blank'); } },
            { label: 'Predator-prey', onSelect: function () { window.open('help/tutorials/predator-prey.html', '_blank'); } },
            { label: 'Trees', onSelect: function () { window.open('help/tutorials/trees.html', '_blank'); } },
          ],
        },
        { label: 'Live models in your own web pages', onSelect: function () { window.open('help/pages.html', '_blank'); } },
        { label: 'Writing a widget', onSelect: function () { window.open('help/widgets.html', '_blank'); } },
        // Plain text, oldest first.
        { label: 'Release notes', onSelect: function () { window.open('RELEASES.txt', '_blank'); } },
      ],
    },
    ];
  }

  app.setMenu(buildMenu());
  if (window.SIMILE_RELEASE) {
    app.setNote('Release ' + window.SIMILE_RELEASE, 'Help > Release notes says what is in it');
  }

  // Keyboard: Ctrl/Cmd-Z = undo, Ctrl/Cmd-Shift-Z (or Ctrl-Y) = redo. Skip when
  // typing in a field so native text undo keeps working there.
  $(document).on('keydown', function (e) {
    var tag = (e.target && e.target.tagName) || '';
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag) || e.target.isContentEditable) return;
    var key = (e.key || '').toLowerCase();
    var mod = e.ctrlKey || e.metaKey;
    if (mod && key === 'z' && !e.shiftKey) {
      e.preventDefault();
      Sienna.history.undo();
    } else if (mod && (key === 'y' || (key === 'z' && e.shiftKey))) {
      e.preventDefault();
      Sienna.history.redo();
    }
  });

  // Bring every stored model up to the current format before anything opens
  // one. Models in localStorage were written by whichever build made them, and
  // the store is the one copy — there is no file to re-import and no undo that
  // reaches back past this session. Written straight to `userData` rather than
  // through `actions.dispatch`, because this is not something the user did: it
  // must not appear in the action log, and undoing it would put a model back
  // into a spelling the schema no longer has.
  Sienna.userData.keys('models').forEach(function (id) {
    var model = Sienna.userData.get('models/' + id);
    if (Sienna.Diagram.migrate(model)) Sienna.userData.set('models/' + id, model);
  });

  // The built-in models (src/demo-*.js) are seeded ONLY when asked for,
  // `index.html?demos`: a new user's models start empty (Robert,
  // 2026-11-15), and examples come from File ▸ Sample models…. Checks and
  // tinkering ask for them. A user who has them already keeps them.
  var demos = false;
  try { demos = new URLSearchParams(window.location.search).has('demos'); } catch (e) { /* no */ }
  if (demos) {
    if (!Sienna.userData.get('models/growth') && Sienna.demoGrowth) Sienna.demoGrowth();
    if (!Sienna.userData.get('models/plant') && Sienna.demoSubmodel) Sienna.demoSubmodel();
    if (!Sienna.userData.get('models/landuse') && Sienna.demoLanduse) Sienna.demoLanduse();
    if (!Sienna.userData.get('models/farmers') && Sienna.demoFarmers) Sienna.demoFarmers();
    if (!Sienna.userData.get('models/lamos') && Sienna.demoLamos) Sienna.demoLamos();
    if (!Sienna.userData.get('models/stand') && Sienna.demoStand) Sienna.demoStand();
    if (!Sienna.userData.get('models/drain') && Sienna.demoDrain) Sienna.demoDrain();
    if (!Sienna.userData.get('models/rank') && Sienna.demoRank) Sienna.demoRank();
    if (!Sienna.userData.get('models/mixed') && Sienna.demoMixed) Sienna.demoMixed();
    if (!Sienna.userData.get('models/pangolin') && Sienna.demoPangolin) Sienna.demoPangolin();
  }

  // Opened from an address (the model gallery), the app starts CLEAN: the
  // last session's panels are not brought back, only the default layout
  // with the model asked for (Robert, 2026-11-15: another model showing
  // first was confusing). The models themselves are all still there.
  var wanted = openRequested();
  var dflt = wanted && Sienna.layouts && Sienna.layouts.defaultName();
  var started = dflt ? app.applyLayout(dflt, { keepPanels: false }) : app.restore();
  started.then(function (restored) {
    afterRestore();
    if (wanted) openFromAddress(wanted.model, wanted.parameters);
    else if (!restored && !Sienna.documents.list().length) welcome();
  });
  // The Sample models panel's Open, as the gallery's own link.
  Sienna.openModelFromAddress = function (address) { return openFromAddress(address); };

  // Handy for tinkering from the browser console.
  window.app = app;
})(window.Sienna);

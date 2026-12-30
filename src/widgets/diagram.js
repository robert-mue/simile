/**
 * `sienna.diagram` — renders a model as SVG. Read-only for now.
 *
 * The foundational calls of DESIGN-diagram.md §11.4 are made here, because they
 * are painful to retrofit:
 *
 *   - **One flat world coordinate space.** Every element's layout is in world
 *     coordinates, and a *single* transform on one root `<g>` does pan/zoom.
 *     There are deliberately NO nested per-submodel transforms: they would make
 *     dragging a submodel's children free, but would force a coordinate-space
 *     conversion on every cross-boundary arc, and cross-boundary arcs are the
 *     case we cannot afford to make awkward (§11.4, a conscious trade).
 *   - **Explicit layer groups**, because SVG has no z-index — paint order is
 *     document order. Bodies, then arcs, then nodes, then labels, then overlay.
 *   - **Layout is read only through `d.appearanceOf(id)`** (ruling 18), never
 *     by indexing the layout map, so that ghosts stay a one-place change.
 *
 * Glyphs and sizes come from the **schema's** style face, not from code here —
 * swapping the schema must be able to change how a notation looks (§3, §6).
 *
 * Arcs are drawn as straight/curved links between element edges. The §13
 * segment-and-port machinery is NOT here yet: it only bites once submodels are
 * on the diagram, which this milestone does not cover.
 *
 * Classic script, injected on demand by the widget registry.
 */
$.widget('sienna.diagram', $.sienna.widgetBase, {
  options: {
    /** Model path to view when the panel is unbound (no `ref`). */
    path: 'models/growth',
    /** Screen pixels left clear around the model by fit (labels are inside the box measured). */
    padding: 16,
    maxFitScale: 2,
    /**
     * What the view bar's "100%" restores. The notation's world units are small
     * enough that a true 1:1 is unreadably tiny, so the default zoom is a
     * setting rather than the identity — destined for the Diagram widget's
     * Settings dialog when there is one.
     */
    defaultScale: 1.8,
    /** Influence curvature: sagitta as a fraction of the chord (§ _bow). */
    bowFraction: 0.12,
    /**
     * How far apart to fan arcs that share both endpoints, in the same units.
     * Without this they are drawn identically and a two-role association looks
     * like one arc (§7.5, and see `_bowFor`).
     */
    fanBow: 0.18,
    /**
     * Which bars to show: `'all'`, or `'view'` for the view commands alone —
     * zoom, fit, re-centre. A diagram embedded in a page is mostly there to be
     * read, in a box too small for the whole palette; its elements can still
     * be opened and edited by double-click.
     */
    tools: 'all',
    /**
     * Names show only when readable (NOTE-diagram-navigation.md, step 1): the
     * names in a submodel show together or not at all, when they would be at
     * least this many pixels tall on screen. Display only.
     */
    namePixels: 8,
    /**
     * A submodel's name is a place name, so it stays readable longer: below
     * this size on screen it is held at it, inside the box, top left...
     */
    placeNamePixels: 11,
    /** ...or smaller, down to this, to fit the box's width; below, hidden. */
    placeNameFit: 8.5,
    /**
     * Influences (step 2): `'readable'`, drawn only when the names at both
     * ends show and one end is in view; or `'always'`. The view bar toggles it.
     */
    influences: 'readable',
  },

  // A name's size in world units at scale 1: `.slx-label` in styles.css.
  _NAME_SIZE: 7.5,

  // A port's radius, and the radius that takes a press, in world units.
  _PORT_R: 5 / 3,
  _PORT_HIT: 5,

  // Layers, painted in this order (SVG has no z-index).
  _LAYERS: ['bodies', 'arcs', 'nodes', 'labels', 'overlay'],

  // How close a moved or resized element may come to a submodel's edge, or a
  // growing submodel to anything outside it, in world units (Robert,
  // 2026-10-20). Never enforced against a gap that is already smaller.
  _MARGIN: 10,
  // How far in and out the view goes. In far enough to read the inside of a
  // submodel drawn at a twentieth of its size, nested in one at a half
  // (nkometou has both).
  _ZOOM_MIN: 0.05,
  _ZOOM_MAX: 60,

  // Arrowhead length per arc type, in world units — must match the marker
  // paths built in _buildCanvas, since the line is shortened by exactly this.
  _ARROW_LEN: { flow: 6.3, influence: 4.725, role: 7.5 },
  // Arrowheads: path, length, half-height (see `_marker`).
  _ARROWS: {
    flow: ['M0,0 L6.3,2.625 L0,5.25 z', 6.3, 2.625],
    influence: ['M0,0.525 L4.725,2.625 L0,4.725 z', 4.725, 2.625],
    role: ['M0,0 L7.5,3.15 L0,6.3 z', 7.5, 3.15],
  },

  // Sagitta as a fraction of the chord may not reach 0.5: at 0.5 the arc is a
  // semicircle, and beyond it the drawn arc is no longer the one intended.
  _MAX_BOW: 0.48,

  _create() {
    this.element.addClass('slx-diagram');

    // Pan/zoom: the one root transform. It starts at `defaultScale` and not at
    // 1, because 1 is not what this app calls 100% — the view bar's "100%"
    // restores `defaultScale` for the reason given there, that the notation's
    // world units are unreadably small at a true 1:1. An empty model opened at
    // k=1 was the one view in the app that no button would have produced, and
    // its nodes drew at barely half the size they take everywhere else.
    this._view = { x: 0, y: 0, k: this.options.defaultScale };
    this._tool = null;                 // null = select/drag; else a palette tool
    this._sel = [];                    // selected element ids

    // Declare what this panel is a view of, so the shell's File commands can
    // find it (see widgetBase._bindPathOption).
    this._bindPathOption();

    this._buildPalette();
    this._buildViewBar();
    if (this.options.tools === 'view') {
      this._palette.hide();
      this._viewBar.find('.slx-select-group, [data-tool="select:box"], .slx-influences-toggle').hide();
    }
    this._buildCanvas();
    this._bindView();
    // The view is only real once it is on the root transform. Nothing else
    // applies it at startup — zoom, pan and fit each apply their own — so a
    // starting scale other than 1 would otherwise be believed by `_toWorld` and
    // not by the picture, and every placement would land at the click point
    // divided by it.
    this._applyView();

    // Two sources, deliberately. The panel tells us the moment IT resizes —
    // synchronously, and whether or not the tab is being painted — which is
    // what makes opening a thumbnail back up re-scale the diagram there and
    // then rather than at the next reload. The observer stays for the size
    // changes the panel never hears about, chiefly the window resizing.
    this._watchPanelResize(() => this._onResize());
    if (window.ResizeObserver) {
      this._ro = new ResizeObserver(() => this._onResize());
      this._ro.observe(this.element[0]);
    }

    // Live-update on model change (undo, a sibling panel, an import) — ONCE
    // per change, however many writes it makes (`_renderSoon`).
    if (this._bound()) this._watchModel(this._modelChanged);
    else this._unsub = Sienna.userData.subscribe(this.options.path, (c) => this._modelChanged(c));
    // ...and follow a gesture in another view of the same model while it is
    // in progress, before anything is written (`_follow`).
    if (this._bound()) this._hearAnnouncements(this._follow);

    this._render();
  },

  /** The diagram this panel views: its `ref` when bound, else the option. */
  _diagram() {
    const path = this._bound() ? this._ref() : this.options.path;
    return Sienna.userData.get(path) ? new Sienna.Diagram(path) : null;
  },

  // ---- palette --------------------------------------------------------

  /**
   * The palette is generated from the schema's vocabulary, so a different
   * notation gets a different palette with no code change (§3). Types marked
   * `autoCreated` (cloud, valve) are omitted: they arrive as a side effect of
   * drawing a flow and are never placed by hand.
   *
   * A type carrying `notImplemented` gets a button that is present, disabled
   * and titled with the reason. That is deliberate: the vocabulary is the
   * honest list of what the notation HAS, and a type we can read but not yet
   * draw belongs on it, greyed, rather than being invisible. `alarm` is the
   * first — event-based modelling was set aside early and this is the
   * reminder.
   */
  _buildPalette() {
    const bar = this._palette = $('<div class="slx-palette slx-chrome">').appendTo(this.element);
    const d = this._diagram();
    const schema = d ? d.schema() : null;
    if (!schema) return;

    const add = (kind, name, label, title) => {
      $('<button type="button">')
        .attr({ 'data-tool': kind + ':' + name, title: title || label })
        .text(label)
        .appendTo(bar);
    };

    $('<span class="slx-palette-group">').text('add').appendTo(bar);
    Object.keys(schema.nodes).forEach((t) => {
      const spec = schema.nodes[t];
      if (spec.autoCreated) return;
      if (spec.notImplemented) {
        $('<button type="button" disabled>')
          .addClass('slx-not-implemented')
          .attr({ title: t + ' — ' + spec.notImplemented })
          .text(t)
          .appendTo(bar);
        return;
      }
      add('node', t, spec.label || t);
    });
    add('submodel', 'submodel', 'submodel');

    $('<span class="slx-palette-group">').text('connect').appendTo(bar);
    Object.keys(schema.arcs).forEach((t) => add('arc', t, t));

    // Acts on the selection the moment it is clicked, so it is a command and
    // not an armable tool — the palette above arms, this does.
    $('<span class="slx-palette-group">').text('edit').appendTo(bar);
    $('<button type="button" data-act="ungroup">')
      .attr('title', 'Dissolve the selected submodel, keeping its contents')
      .text('ungroup')
      .appendTo(bar);
    // Automatic layout (src/arrange.js): what is selected stays where it is.
    $('<button type="button" data-act="arrange">')
      .attr('title', 'Arrange the diagram automatically; selected elements stay where they are')
      .text('arrange')
      .appendTo(bar);

    $('<span class="slx-palette-group">').text('check').appendTo(bar);
    $('<button type="button" data-act="validate">').text('check model').appendTo(bar);

    this._on(bar, {
      'click button': (e) => {
        const act = $(e.currentTarget).attr('data-act');
        if (act === 'validate') return this._validate();
        if (act === 'ungroup') return this._ungroupSelection();
        if (act === 'arrange') return this.arrange();
        const tool = $(e.currentTarget).attr('data-tool');
        this._tool = this._tool === tool ? null : tool;   // click again to drop it
        this._syncPalette();
      },
    });
    this._on($(document), {
      keydown: (e) => {
        // Never while typing: the rename box and the property dialog own the
        // keyboard when they are open.
        const tag = (e.target && e.target.tagName) || '';
        if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag) || e.target.isContentEditable) return;
        if (e.key === 'Escape') { this._tool = null; this._syncPalette(); return; }
        if (e.key === 'Delete' || e.key === 'Backspace') {
          if (!this._sel.length) return;
          e.preventDefault();
          this._deleteSelection();
        }
      },
    });
  },

  _syncPalette() {
    // Both bars hold armable tools, so both show which one is armed.
    this._palette.add(this._viewBar).find('button[data-tool]').each((i, b) => {
      $(b).toggleClass('slx-active', $(b).attr('data-tool') === this._tool);
    });
    this.element.toggleClass('slx-placing', !!this._tool && this._tool !== 'select:box');
    this.element.toggleClass('slx-banding', this._tool === 'select:box');
  },

  // ---- view bar --------------------------------------------------------

  /**
   * A second row: the view commands, plus rubber-band selection. These are
   * notation-independent — unlike the palette above, nothing here is read from
   * the schema, because zooming means the same thing whatever is being drawn.
   *
   * Select box is an ARMED TOOL rather than a modifier-drag, because dragging
   * blank canvas already means pan. Arming it the way the palette tools are
   * armed resolves that conflict with a mode the user can see, and one that
   * Escape cancels like any other.
   */
  _buildViewBar() {
    const bar = this._viewBar = $('<div class="slx-palette slx-chrome slx-viewbar">').appendTo(this.element);

    $('<span class="slx-palette-group">').text('view').appendTo(bar);
    const cmd = (act, label, title) =>
      $('<button type="button">').attr({ 'data-act': act, title }).text(label).appendTo(bar);

    cmd('zoom-in', '+', 'Zoom in');
    cmd('zoom-out', '−', 'Zoom out');
    cmd('fit', 'fit', 'Zoom to fit the whole model in the panel');
    cmd('reset', '100%', 'Back to the default zoom level');
    cmd('recentre', 're-centre', 'Centre the model without changing the zoom');
    this._influencesButton = cmd('influences', 'all influences',
      'Draw every influence arrow. When off, an influence is drawn only where the names at its ends can be read')
      .addClass('slx-influences-toggle');
    this._syncInfluencesButton();

    $('<span class="slx-palette-group slx-select-group">').text('select').appendTo(bar);
    $('<button type="button" data-tool="select:box">')
      .attr('title', 'Drag a box to select what it encloses')
      .text('select box')
      .appendTo(bar);

    this._on(bar, {
      'click button': (e) => {
        const el = $(e.currentTarget);
        const tool = el.attr('data-tool');
        if (tool) {
          this._tool = this._tool === tool ? null : tool;   // click again to drop it
          this._syncPalette();
          return;
        }
        switch (el.attr('data-act')) {
          case 'zoom-in':   this._zoomStep(1.25); break;
          case 'zoom-out':  this._zoomStep(1 / 1.25); break;
          case 'fit':       this._fit(true); break;
          case 'reset':     this._restoreDefault(); break;
          case 'recentre':  this._recentre(); break;
          case 'influences':
            this.options.influences = this.options.influences === 'always' ? 'readable' : 'always';
            this._syncInfluencesButton();
            this._applyInfluences();
            break;
        }
      },
    });
  },

  _syncInfluencesButton() {
    if (!this._influencesButton) return;
    const on = this.options.influences === 'always';
    this._influencesButton.toggleClass('slx-active', on).attr('aria-pressed', String(on));
  },

  /** The panel centre in client coordinates — the anchor the buttons zoom about. */
  _centre() {
    const r = this._svg.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  },

  _zoomStep(factor) { this._zoomTo(this._view.k * factor); },

  /**
   * Zoom to an absolute scale, holding the panel's centre point still — the
   * stepped counterpart of the wheel, which holds the pointer still instead.
   */
  _zoomTo(k) {
    k = Math.min(this._ZOOM_MAX, Math.max(this._ZOOM_MIN, k));
    const c = this._centre();
    const p = this._toWorld(c.x, c.y);
    this._userView = true;
    this._view.x += p.x * (this._view.k - k);
    this._view.y += p.y * (this._view.k - k);
    this._view.k = k;
    this._applyView();
  },

  /**
   * Back to the default zoom — and centred, unlike the stepped buttons, which
   * hold the panel centre still. That is deliberate: this is the command you
   * reach for when the view has got away from you, so it must always end up
   * looking at the model. Anchoring it to the centre instead would faithfully
   * keep whatever distant spot happened to be there, which is the one outcome
   * a restore-default is meant to rescue you from.
   */
  _restoreDefault() {
    if (this._centreContent(this.options.defaultScale)) {
      this._userView = true;
      this._applyView();
    }
  },

  /** Centre the content in the panel at the current zoom. */
  _recentre() {
    if (this._centreContent(this._view.k)) {
      this._userView = true;
      this._applyView();
    }
  },

  /**
   * Put the content's centre at the panel's centre, at scale `k`. Shared by
   * re-centre and by fit, which is a scale followed by exactly this. Returns
   * false when there is nothing to centre or nothing to centre it in.
   */
  _centreContent(k) {
    const box = this._root.getBBox ? this._root.getBBox() : null;
    if (!box || !box.width) return false;
    // The SVG, not the whole widget: the toolbars above it are not canvas, and
    // the view transform is measured from the SVG's own top-left (see _toWorld).
    const r = this._svg.getBoundingClientRect();
    if (!r.width) return false;
    this._view = {
      k,
      x: r.width / 2 - (box.x + box.width / 2) * k,
      y: r.height / 2 - (box.y + box.height / 2) * k,
    };
    return true;
  },

  /**
   * Rubber-band selection. "Encloses" means exactly what it means for submodel
   * capture — wholly inside, siblings only — so the same gesture over the same
   * picture selects the same things it would have captured (see
   * `Diagram.enclosedBy`). Which siblings is decided by where the drag STARTED:
   * begin inside a submodel and you band its children, begin outside and you
   * band the top level.
   *
   * Shift or Ctrl adds to the selection, as it does for a click.
   */
  _beginBandSelect(e) {
    const d = this._diagram();
    if (!d) return;
    const origin = this._toWorld(e.clientX, e.clientY);
    const parent = this._dropTargetAt(d, origin, null);
    const add = e.shiftKey || e.ctrlKey || e.metaKey;
    const band = this._el('rect', { class: 'slx-band', rx: 2 });
    this._layer.overlay.appendChild(band);

    let cur = origin;
    const move = (ev) => {
      cur = this._toWorld(ev.clientX, ev.clientY);
      band.setAttribute('x', Math.min(origin.x, cur.x));
      band.setAttribute('y', Math.min(origin.y, cur.y));
      band.setAttribute('width', Math.abs(cur.x - origin.x));
      band.setAttribute('height', Math.abs(cur.y - origin.y));
    };
    const end = (ev) => {
      $(document).off('pointermove', move).off('pointerup pointercancel', end);
      band.remove();
      if (ev && ev.type === 'pointercancel') return;                        // the browser took the gesture
      const w = Math.abs(cur.x - origin.x);
      const h = Math.abs(cur.y - origin.y);
      if (w < 4 || h < 4) return;              // not a drag: tool stays armed
      const rect = { x: (origin.x + cur.x) / 2, y: (origin.y + cur.y) / 2, w, h };
      const hit = d.enclosedBy(rect, parent);
      this._sel = add ? this._sel.concat(hit.filter((id) => this._sel.indexOf(id) < 0)) : hit;
      this._tool = null;                       // one band per pick, as for placing
      this._syncPalette();
      this._render();
    };
    $(document).on('pointermove', move).on('pointerup pointercancel', end);
  },

  // ---- canvas ---------------------------------------------------------

  _buildCanvas() {
    const svg = this._svg = this._el('svg', { class: 'slx-diagram-svg' });
    this.element.append(svg);

    // Arrowheads: one marker per arc type, so the schema's styling can grow.
    const defs = this._el('defs');
    // A role's head is the largest: it is drawn thick and dashed, and a small
    // head was lost in the dashes (Robert's item 36). Scaled copies are made
    // as scaled submodels ask for them (`_markerFor`).
    Object.keys(this._ARROWS).forEach((t) => {
      const [path, w, h] = this._ARROWS[t];
      defs.appendChild(this._marker('slx-arrow-' + t, path, w, h));
    });
    svg.appendChild(defs);

    // THE root transform — pan/zoom lives here and nowhere else.
    this._root = this._el('g', { class: 'slx-diagram-root' });
    svg.appendChild(this._root);

    this._layer = {};
    this._LAYERS.forEach((name) => {
      this._layer[name] = this._el('g', { class: 'slx-layer-' + name });
      this._root.appendChild(this._layer[name]);
    });
  },

  _bindView() {
    const el = this.element;

    // Wheel = zoom about the pointer; drag on blank canvas = pan.
    this._on(el, {
      wheel: (e) => {
        e.preventDefault();
        this._userView = true;
        const ev = e.originalEvent;
        const p = this._toWorld(ev.clientX, ev.clientY);
        const k = Math.min(this._ZOOM_MAX, Math.max(this._ZOOM_MIN, this._view.k * (ev.deltaY < 0 ? 1.1 : 1 / 1.1)));
        // Keep the world point under the cursor fixed.
        this._view.x += p.x * (this._view.k - k);
        this._view.y += p.y * (this._view.k - k);
        this._view.k = k;
        this._applyView();
      },
      pointerdown: (e) => {
        if (e.target !== this._svg && e.target !== this._root) return; // blank only
        if (this._tool && this._tool.indexOf('arc:') === 0) {
          this._beginArcDraw(e, this._diagram(), null);                // from blank space
          return;
        }
        if (this._tool === 'submodel:submodel') {
          this._beginSubmodelDraw(e);                                  // drag out a box
          return;
        }
        if (this._tool === 'select:box') {
          this._beginBandSelect(e);                                    // drag out a band
          return;
        }
        if (this._tool) { this._placeAt(e); return; }                  // creating, not panning
        // A double-click on the background is the model's own dialog, as one
        // on an element is that element's: the model is the top-level
        // submodel (Robert, 2026-11-18). Not in a view-only diagram (a page).
        if (this._isDoubleClick(':model', e) && this.options.tools !== 'view') {
          this._openModelDialog();
          return;
        }
        if (this._sel.length) { this._sel = []; this._render(); }       // click away = deselect
        this._userView = true;
        const start = { x: e.clientX, y: e.clientY, vx: this._view.x, vy: this._view.y };
        const move = (ev) => {
          this._view.x = start.vx + (ev.clientX - start.x);
          this._view.y = start.vy + (ev.clientY - start.y);
          this._applyView();
        };
        const up = () => {
          $(document).off('pointermove', move).off('pointerup pointercancel', up);
        };
        $(document).on('pointermove', move).on('pointerup pointercancel', up);
      },
    });
  },

  /**
   * Place a new element where the user clicked. Its parent is whichever
   * submodel it lands in — containment follows from the drop point, exactly as
   * it does when an existing element is dragged in.
   */
  _placeAt(e) {
    const d = this._diagram();
    if (!d || !this._tool) return;
    const [kind, type] = this._tool.split(':');
    if (kind === 'arc') return;                    // arcs are drawn, not placed

    const p = this._toWorld(e.clientX, e.clientY);
    const parent = this._dropTargetAt(d, p, null);

    if (kind !== 'submodel') {
      const verdict = Sienna.grammar.mayContain(d, type, parent);
      if (!verdict.ok) { this._flash(verdict.message); return; }
    }

    this._placedByHand();
    let id;
    if (kind === 'submodel') {
      id = d.addSubmodel({ parent, x: p.x, y: p.y, label: '' });
    } else {
      id = d.addNode(type, { parent, x: p.x, y: p.y, label: '' });
    }
    this._tool = null;                             // one placement per pick
    this._syncPalette();
    this._render();
    this._editLabel(d, id);                        // straight into naming it
  },

  /**
   * Draw a submodel by dragging out its rectangle. This is the ONLY way to make
   * one: a submodel is drawn AROUND things, and it captures whatever it
   * encloses, so its size is part of the gesture. A click that never becomes a
   * drag creates nothing and leaves the tool armed to try again — one mode, not
   * two, and no default size to be surprised by.
   */
  _beginSubmodelDraw(e) {
    const d = this._diagram();
    if (!d) return;
    const origin = this._toWorld(e.clientX, e.clientY);
    const ghost = this._el('rect', { class: 'slx-ghost-box', rx: 8 });
    this._layer.overlay.appendChild(ghost);

    let cur = origin;
    const move = (ev) => {
      cur = this._toWorld(ev.clientX, ev.clientY);
      ghost.setAttribute('x', Math.min(origin.x, cur.x));
      ghost.setAttribute('y', Math.min(origin.y, cur.y));
      ghost.setAttribute('width', Math.abs(cur.x - origin.x));
      ghost.setAttribute('height', Math.abs(cur.y - origin.y));
    };
    const end = (ev) => {
      $(document).off('pointermove', move).off('pointerup pointercancel', end);
      ghost.remove();
      if (ev && ev.type === 'pointercancel') return;                        // the browser took the gesture
      const w = Math.abs(cur.x - origin.x);
      const h = Math.abs(cur.y - origin.y);
      if (w < 20 || h < 20) return;              // not a drag: nothing made, tool stays armed
      const box = { x: (origin.x + cur.x) / 2, y: (origin.y + cur.y) / 2, w: w, h: h };
      this._tool = null;
      this._syncPalette();
      this._placedByHand();
      const id = d.addSubmodel(Object.assign({ parent: this._dropTargetAt(d, origin, null), label: '' }, box));
      this._render();
      // Capture is NOT refused when it creates an illegal containment: boxing a
      // flat model and then declaring the box a population is a workflow we
      // deliberately support, and it passes through exactly this state. So the
      // breach is REPORTED, in the manner of the validation pass (§12.5).
      const bad = Sienna.grammar.validate(d).filter((v) => d.parentOf(v.id) === id);
      if (bad.length) this._flash(`${bad[0].message} (${bad.length} to fix)`);
      this._editLabel(d, id);
    };
    $(document).on('pointermove', move).on('pointerup pointercancel', end);
  },

  /**
   * The user is about to place something with their own hand, so the panel has
   * nothing left to frame.
   *
   * The initial fit exists for content that ARRIVES — a model opened, imported
   * or restored, which the user has not seen and could be anywhere. Content the
   * user places is the opposite case: they chose the spot, they are looking at
   * it, and re-framing moves it out from under the cursor. Worse, `maxFitScale`
   * lets fit zoom IN, so the first node in an empty model was flung to the
   * centre at 200% — the sole element of an empty model being, technically, a
   * model that fits the panel very well indeed.
   *
   * Called BEFORE the write, because `userData.set` notifies synchronously and
   * the render that frames the model happens inside the add, not after it.
   */
  _placedByHand() {
    this._fittedOnce = true;
  },

  _applyView() {
    const v = this._view;
    this._root.setAttribute('transform', `translate(${v.x},${v.y}) scale(${v.k})`);
    this._applyNames();
  },

  /**
   * Names for the zoom (NOTE-diagram-navigation.md, step 1). The names drawn
   * at one scale (`data-name-scale`: every name in a submodel shares its
   * scale) show together or not at all: hidden while they would be less than
   * `namePixels` tall on screen. Hidden with `visibility`, never `display`,
   * since Fit measures the drawing with getBBox and must not depend on the
   * zoom it starts from; a hidden name is not pressable either.
   */
  _applyNames() {
    if (!this._layer) return;
    // Only the names of a scale whose answer changed are written: on a large
    // model a change to every name, or to a stylesheet they all match, costs
    // as much again as the zoom itself.
    (this._nameScales || new Map()).forEach((names, s) => {
      const hidden = this._nameHidden(Number(s));
      if (names.hidden === hidden) return;
      names.hidden = hidden;
      names.forEach((t) => { t.style.visibility = hidden ? 'hidden' : ''; });
    });
    this._applyPlaceNames();
    this._applyInfluences();
  },

  /**
   * Influences wait for the names (NOTE-diagram-navigation.md, step 2): one is
   * drawn only when the names at BOTH its ends show (`_nameHidden` of the
   * smaller of their scales, fixed when it was drawn) and at least ONE end is
   * in view, so arrows that only pass across the view are left out. Flows and
   * role arcs are always drawn, and so are the influences of what is
   * selected. Its hit strip goes with it (`visibility`: not pressable), and
   * so does a port that only hidden influences pass through.
   * Only what changed is written.
   */
  _applyInfluences() {
    const list = this._influences;
    if (!list || !list.length) return;
    const always = this.options.influences === 'always';
    const sel = new Set(this._sel);
    const v = this._view;
    // The view in world units, the panel's size read once and on a resize.
    let size = this._viewSize;
    if (!size) {
      size = { w: this._svg.clientWidth, h: this._svg.clientHeight };
      if (size.w) this._viewSize = size;      // not kept while the panel is not shown
    }
    const x0 = -v.x / v.k, y0 = -v.y / v.k;
    const x1 = x0 + size.w / v.k, y1 = y0 + size.h / v.k;
    const seen = (b) => b.cx + b.w / 2 >= x0 && b.cx - b.w / 2 <= x1 && b.cy + b.h / 2 >= y0 && b.cy - b.h / 2 <= y1;
    list.forEach((r) => {
      const show = always || sel.has(r.id) || sel.has(r.from) || sel.has(r.to)
        || (!this._nameHidden(r.scale) && (seen(r.a) || seen(r.z)));
      if (r.shown === show) return;
      r.shown = show;
      r.els.forEach((el) => { el.style.visibility = show ? '' : 'hidden'; });
    });
    (this._influencePorts || []).forEach((p) => {
      const show = p.arcs.some((r) => r.shown);
      if (p.shown === show) return;
      p.shown = show;
      p.el.style.visibility = show ? '' : 'hidden';
    });
  },

  /** Whether names drawn at scale `s` are too small to read at this zoom. */
  _nameHidden(s) {
    return this._NAME_SIZE * s * this._view.k < this.options.namePixels;
  },

  /**
   * Submodel names are the place names. At their true size while that is at
   * least `placeNamePixels` on screen, above the box as always; smaller, held
   * at that size (down to `placeNameFit` to fit the box) INSIDE the box, top
   * left, where held large they do not run into the neighbours; hidden if
   * even that does not fit. Held, what shows is a copy in the overlay
   * (`__held`); the name itself stays where it is, hidden, so the drawing's
   * extent, which Fit measures, is the same at every zoom. Only what changed
   * is written.
   */
  _applyPlaceNames() {
    const z = this._view.k;
    const o = this.options;
    const N = this._NAME_SIZE;
    const names = Array.from(this._layer.labels.querySelectorAll('.slx-submodel-label'))
      .filter((t) => t.__place);
    // Each one's width per pixel of font size, measured once, at its true size,
    // all before anything is written: measuring after a write lays out again.
    names.forEach((t) => {
      if (t.__per || !t.getComputedTextLength) return;
      const w = t.getComputedTextLength();
      if (w > 0) t.__per = w / (N * t.__place.k);
    });
    names.forEach((t) => {
      const p = t.__place;
      let size = N * p.k * z;                           // its true size on screen
      let state = 'true';
      if (size < o.placeNamePixels) {
        const per = t.__per || 0.6 * String(t.textContent).length;
        const room = p.w * z - 8;                       // 4px either side
        size = Math.min(o.placeNamePixels, room / per);
        state = (size >= o.placeNameFit && size * 1.4 + 4 <= p.h * z) ? 'held' : 'hidden';
      }
      const key = state === 'held' ? 'held' + size.toFixed(2) + '@' + z : state;
      if (t.__state === key) return;
      t.__state = key;
      t.style.visibility = state === 'true' ? '' : 'hidden';
      let h = t.__held;
      if (state !== 'held') {
        if (h) { h.remove(); t.__held = null; }
        return;
      }
      if (!h || !h.isConnected) {
        h = t.__held = this._text(0, 0, t.textContent, t.getAttribute('class') + ' slx-held-name');
        h.setAttribute('data-held-for', t.getAttribute('data-label-for'));
        this._layer.overlay.appendChild(h);
      }
      h.style.fontSize = (size / z) + 'px';
      h.setAttribute('x', p.left + 4 / z);
      h.setAttribute('y', p.top + (size + 3) / z);
    });
    // A copy whose name has gone (its box redrawn alone, by a resize).
    const live = new Set(names.map((t) => t.__held).filter(Boolean));
    this._layer.overlay.querySelectorAll('.slx-held-name').forEach((h) => { if (!live.has(h)) h.remove(); });
  },

  /** Screen point -> world coordinates (the inverse of the root transform). */
  _toWorld(clientX, clientY) {
    const r = this._svg.getBoundingClientRect();
    return {
      x: (clientX - r.left - this._view.x) / this._view.k,
      y: (clientY - r.top - this._view.y) / this._view.k,
    };
  },

  // ---- geometry -------------------------------------------------------

  /** An element's box — computed in the model layer, which owns the geometry. */
  _box(d, id) {
    return d.box(id, this._drag && this._drag.moves);
  },

  /**
   * Where a line aimed at `towards` leaves the boundary of box `b` — so arcs
   * stop at the glyph's edge rather than at its centre.
   */
  _edge(b, towards) {
    const dx = towards.x - b.cx;
    const dy = towards.y - b.cy;
    const len = Math.hypot(dx, dy) || 1;
    if (b.shape === 'rect') {
      const sx = b.w / 2 / Math.abs(dx || 1e-6);
      const sy = b.h / 2 / Math.abs(dy || 1e-6);
      const s = Math.min(sx, sy);
      return { x: b.cx + dx * s, y: b.cy + dy * s };
    }
    const r = Math.max(b.w, b.h) / 2;
    return { x: b.cx + (dx / len) * r, y: b.cy + (dy / len) * r };
  },

  // ---- render ---------------------------------------------------------

  /**
   * Redraw when the change under way is complete. Every write to the model
   * notifies, and one action can write hundreds of times — a dropped
   * submodel writes the position of each thing it holds, and undoing it
   * writes them all back — so redrawing per write made one drop on a large
   * model take hours (nkometou, 2026-11-02). The writes of one action happen
   * in one task; the redraw comes straight after it, before the screen is
   * painted. A redraw asked for meanwhile does the job and cancels this one.
   */
  /**
   * The model changed. What is red or black is kept until it changes in
   * anything but layout: where things are drawn cannot make an equation
   * complete or incomplete, and on a large model deriving it is most of a
   * redraw — so a move, a resize or a bend keeps every answer.
   */
  _modelChanged(change) {
    if (!change || !/\/layout(\/|$)/.test(change.ref || '')) this._complete = null;
    this._renderSoon();
  },

  _renderSoon() {
    if (this._soon) return;
    this._soon = true;
    queueMicrotask(() => { if (this._soon) this._render(); });
  },

  _render() {
    this._soon = false;
    // A ghosted drag owns the drawing until it is dropped (`_ghostBegin`):
    // the drop redraws, so a redraw asked for meanwhile is only put off.
    if (this._ghost) { this._ghost.stale = true; return; }
    const d = this._diagram();
    this._LAYERS.forEach((n) => { this._layer[n].textContent = ''; });
    this._nameScales = new Map();             // scale -> the names drawn at it
    this._influences = [];                    // what `_applyInfluences` decides on
    this._influenceById = new Map();
    this._influencePorts = [];                // ports only influences pass through
    if (!d) {
      this._layer.labels.appendChild(
        this._text(20, 30, 'No model at ' + (this._bound() ? this._ref() : this.options.path), 'slx-empty')
      );
      return;
    }

    Sienna.Diagram.memo(() => this._draw(d));
  },

  /** The drawing itself: one pass that only reads, so memoised (`Diagram.memo`). */
  _draw(d) {
    this._drawing = true;
    try { this._drawAll(d); } finally { this._drawing = false; }
    this._applyNames();
    this._fitOnce();
  },

  _drawAll(d) {
    const model = d.model();
    this._index = this._arcIndex(model);

    // Bodies first (submodels sit under everything), then arcs, then nodes.
    // What is inside a closed submodel (`Diagram.isHidden`) is left out, and so
    // is any stretch of an arc in there (`_renderArc`).
    Object.keys(model.submodels || {}).forEach((id) => {
      if (!d.isHidden(id)) this._renderSubmodel(d, id, model.submodels[id]);
    });
    Object.keys(model.arcs || {}).forEach((id) => this._renderArc(d, id, model.arcs[id]));
    Object.keys(model.nodes || {}).forEach((id) => {
      if (!d.isHidden(id)) this._renderNode(d, id, model.nodes[id]);
    });
    d.allPorts().forEach((p) => { if (!d.isHidden(p.boundary)) this._renderPort(d, p); });

    this._drawRings(d);
  },

  _fitOnce() {
    // Frame the model ONCE, when content it did not draw itself first arrives —
    // a model opened, imported or restored. Never re-frame after an edit:
    // adding or moving an element changes the bounding box, and a view that
    // re-scales every time you place something is unusable. Nor on the first
    // element the user places by hand, which `_placedByHand` rules out ahead of
    // the write: they chose that spot and are looking at it. Resizing the panel
    // still re-fits (via the ResizeObserver), until the user takes the view
    // over by panning or zooming.
    if (!this._drag && !this._portDrag && !this._fittedOnce) {
      this._fit();
      if (this._root.getBBox && this._root.getBBox().width) this._fittedOnce = true;
    }
  },

  /** The selection rings, in the overlay so they are never painted over. */
  _drawRings(d) {
    this._sel.forEach((sid) => {
      if (!d.get(sid)) return;
      const b = d.box(sid, this._overrides());
      this._layer.overlay.appendChild(this._el('rect', {
        class: 'slx-selected', 'data-ring-for': sid,
        x: b.cx - b.w / 2 - 4, y: b.cy - b.h / 2 - 4,
        width: b.w + 8, height: b.h + 8, rx: 3,
      }));
    });
  },

  /**
   * Show the selection as it now is, redrawing nothing else. A click selects,
   * and is very often the first of two: a whole redraw between them is what a
   * double-click on a large model could not survive, and it changes nothing a
   * selection shows.
   */
  _showSelection(d) {
    this._layer.overlay.querySelectorAll('[data-ring-for]').forEach((el) => el.remove());
    this._layer.arcs.querySelectorAll('.slx-arc-selected').forEach((el) => el.classList.remove('slx-arc-selected'));
    this._sel.forEach((sid) => {
      this._layer.arcs.querySelectorAll('path.slx-arc[data-id="' + sid + '"]')
        .forEach((el) => el.classList.add('slx-arc-selected'));
    });
    this._drawRings(d);
    this._applyInfluences();
  },

  /**
   * The graph's reverse lookups, made once per render: the arcs at each
   * element (`at`, in the model's arc order) and the flow each attachment
   * node rides on (`host`, valve → flow). A drag reads them to find what it
   * carries; drawing reads them so no arc has to scan every other one.
   */
  _arcIndex(model) {
    const at = {};
    const host = {};
    const arcs = model.arcs || {};
    Object.keys(arcs).forEach((a) => {
      const arc = arcs[a];
      if (!arc) return;
      (at[arc.from] = at[arc.from] || []).push(a);
      if (arc.to !== arc.from) (at[arc.to] = at[arc.to] || []).push(a);
      if (arc.valve) host[arc.valve] = a;
    });
    return { at, host };
  },

  /** A submodel: a box in the bodies layer, labelled along its top edge. */
  _renderSubmodel(d, id, sub) {
    const b = this._box(d, id);
    const k = d.scaleOf(id);                 // the scale its box is drawn at
    const g = this._el('g', {
      class: 'slx-submodel slx-submodel-' + sub.kind + (this._incomplete(d, id) ? ' slx-incomplete' : ''),
      'data-id': id,
    });
    this._scaled(g, k);
    // The kind's decoration goes on FIRST, so the box itself paints over it and
    // the stack reads as sitting behind. Which decoration is the schema's to
    // say (`style.submodel.byKind`); how to draw one is this renderer's.
    this._decorateKind(g, b, ((d.schema().style || {}).submodel || {}).byKind, sub.kind, k);

    g.appendChild(this._el('rect', {
      x: b.cx - b.w / 2, y: b.cy - b.h / 2, width: b.w, height: b.h, rx: 8 * k,
      // Hue for kind, deepening with nesting (`_submodelFill`). Inline: a
      // stylesheet's `fill` would beat an attribute.
      style: 'fill:' + this._submodelFill(d, id, sub),
    }));
    g.addEventListener('pointerdown', (e) => this._beginElementDrag(e, d, id));
    g.addEventListener('dblclick', () => this._openDialog(d, id));
    this._resizeZones(d, id, g, b);
    this._layer.bodies.appendChild(g);

    // The name sits just ABOVE the box, flush with its left edge (Robert,
    // 2026-10-20): inside, it took room from the contents and sat in the way
    // of the top edge's resize zone.
    if (sub.label) {
      const t = this._placeLabel(d, id, sub.label, b.cx - b.w / 2, b.cy - b.h / 2 - 4 * k,
        'slx-label slx-submodel-label', k);         // anchored at its start: styles.css
      // What `_applyPlaceNames` needs to hold it at a readable size inside.
      t.__place = {
        k, x: t.getAttribute('x'), y: t.getAttribute('y'),
        left: b.cx - b.w / 2, top: b.cy - b.h / 2, w: b.w, h: b.h,
      };
      // Drawn outside a full redraw (a resize redraws its box alone).
      if (!this._drawing) this._applyPlaceNames();
    }
  },

  /**
   * A submodel's background (NOTE-diagram-navigation.md, step 3): a colour
   * chosen for it in the app (`layout.colour`), else hue for its kind —
   * violet for an association or satellite, whatever its kind — and a step
   * darker for each level in, from the schema's `style.submodel.colours`.
   * The colour Simile's file gave (`layout.fill`) is not drawn (Robert,
   * 2026-12-29: their allocation was arbitrary).
   */
  _submodelFill(d, id, sub) {
    const own = (d.layout(id) || {}).colour;
    if (own) return own;
    const spec = ((d.schema().style || {}).submodel || {}).colours;
    if (!spec) return '#fcfcfa';
    const key = Sienna.Diagram.isAssociation(d.model(), id) ? 'association' : sub.kind;
    const c = spec[key] || spec.single;
    const n = Math.min(spec.maxDepth, d.ancestorsOf(id).length);
    const r = (v) => Math.round(v * 10000) / 10000;
    return `oklch(${r(c.l - spec.depthStep * n)} ${r(c.c + c.dc * n)} ${c.h})`;
  },

  /**
   * Resize zones along a submodel's edges and corners: invisible bands that
   * show a resize cursor and start `_beginResize`. Always there, not only on a
   * selected submodel, because dragging an edge is the gesture people try
   * first. They sit inside the box, so the interior still moves it, and in
   * the bodies layer, so a node or port near the edge still wins the press.
   * None while a placing tool is armed: a press there is a placement.
   */
  _resizeZones(d, id, g, b) {
    if (this._tool) return;
    const style = (d.schema().style || {}).submodel || {};
    if (!style.resizable) return;
    // ~6 screen pixels wide at any zoom, but never more than a quarter of the box.
    const t = Math.min(6 / this._view.k, b.w / 4, b.h / 4);
    const l = b.cx - b.w / 2, r = b.cx + b.w / 2;
    const top = b.cy - b.h / 2, bo = b.cy + b.h / 2;
    const zones = {
      n: [l + t, top, b.w - 2 * t, t], s: [l + t, bo - t, b.w - 2 * t, t],
      w: [l, top + t, t, b.h - 2 * t], e: [r - t, top + t, t, b.h - 2 * t],
      nw: [l, top, t, t], ne: [r - t, top, t, t],
      sw: [l, bo - t, t, t], se: [r - t, bo - t, t, t],
    };
    Object.keys(zones).forEach((edge) => {
      const z = zones[edge];
      const rect = this._el('rect', {
        class: 'slx-resize slx-resize-' + edge,
        x: z[0], y: z[1], width: z[2], height: z[3],
      });
      rect.addEventListener('pointerdown', (e) => this._beginResize(e, d, id, edge));
      g.appendChild(rect);
    });
  },

  /**
   * Resize a submodel by dragging an edge or corner (`edge` is n, s, e, w or
   * a corner, nw … se). Like a move, nothing is written until the drop, so
   * the gesture is one undo step, and it changes layout only.
   *
   * The same preventive geometry as a move (§12.3), per side:
   *   - never smaller than what it contains, nor than a usable minimum;
   *   - never outside its parent, nor within MARGIN of its edge;
   *   - never over an element it does not contain, nor within MARGIN of one —
   *     growing must not swallow a node or crowd a sibling submodel. Anything
   *     ALREADY overlapping it
   *     is left out of that, as `_clampDrag` does, or it could never be fixed.
   * The ports on its boundary stay on the side they were on.
   */
  _beginResize(e, d, id, edge) {
    if (this._tool || this._drag || this._portDrag || this._isDoubleClick(id, e)) {
      return this._beginElementDrag(e, d, id);
    }
    e.preventDefault();
    e.stopPropagation();

    const MIN_W = 40, MIN_H = 30, PAD = 4;
    const MARGIN = this._MARGIN * d.scaleOf(id);      // at the scale the box is drawn
    const rect = (bx) => ({ l: bx.cx - bx.w / 2, r: bx.cx + bx.w / 2, t: bx.cy - bx.h / 2, b: bx.cy + bx.h / 2 });
    const hits = (a, c) => a.l < c.r && a.r > c.l && a.t < c.b && a.b > c.t;
    const geom = d.appearanceOf(id) || {};
    const s = rect(d.box(id));
    const start = { x: geom.x, y: geom.y, w: s.r - s.l, h: s.b - s.t };

    // What it holds: its own children's boxes (theirs hold theirs) and the
    // positions of its children's ports, which sit on those children's edges.
    const kids = d.childrenOf(id).map((k) => rect(d.box(k)));
    const inner = kids.length ? {
      l: Math.min(...kids.map((k) => k.l)) - PAD, r: Math.max(...kids.map((k) => k.r)) + PAD,
      t: Math.min(...kids.map((k) => k.t)) - PAD, b: Math.max(...kids.map((k) => k.b)) + PAD,
    } : null;
    const parent = d.parentOf(id);
    const outer = parent ? rect(d.box(parent)) : null;
    const inside = d.descendantsOf(id).concat(d.ancestorsOf(id), [id]);
    // Each one grown by MARGIN, so an edge stops that far short of it — or by
    // the gap there already is, if that is less, so a box that starts close
    // to something can still grow on its other sides.
    const strangers = d.ids('nodes').concat(d.ids('submodels'))
      .filter((k) => inside.indexOf(k) < 0)
      .map((k) => rect(d.box(k)))
      .filter((k) => !hits(s, k))
      .map((k) => {
        const gap = Math.max(k.l - s.r, s.l - k.r, k.t - s.b, s.t - k.b);
        const m = Math.min(MARGIN, Math.max(gap, 0));
        return { l: k.l - m, r: k.r + m, t: k.t - m, b: k.b + m };
      });

    // A side's new value, limited by contents, minimum size and parent.
    const side = (key, v) => {
      if (key === 'l') v = Math.min(v, s.r - MIN_W, inner ? inner.l : Infinity);
      if (key === 'r') v = Math.max(v, s.l + MIN_W, inner ? inner.r : -Infinity);
      if (key === 't') v = Math.min(v, s.b - MIN_H, inner ? inner.t : Infinity);
      if (key === 'b') v = Math.max(v, s.t + MIN_H, inner ? inner.b : -Infinity);
      // MARGIN inside the outer submodel too — or the gap there already is,
      // if less, so a side already closer is not pushed inwards.
      if (outer) {
        const m = (gap) => Math.min(MARGIN, Math.max(gap, 0));
        if (key === 'l') v = Math.max(v, outer.l + m(s.l - outer.l));
        if (key === 'r') v = Math.min(v, outer.r - m(outer.r - s.r));
        if (key === 't') v = Math.max(v, outer.t + m(s.t - outer.t));
        if (key === 'b') v = Math.min(v, outer.b - m(outer.b - s.b));
      }
      return v;
    };
    const moves = edge.split('').map((c) => ({ n: 't', s: 'b', w: 'l', e: 'r' })[c]);

    const ports = d.portsOn(id).map((key) => {
      const p = d.layout(key);
      if (!p) return null;
      const dist = { l: Math.abs(p.x - s.l), r: Math.abs(p.x - s.r), t: Math.abs(p.y - s.t), b: Math.abs(p.y - s.b) };
      const on = Object.keys(dist).reduce((a, k) => (dist[k] < dist[a] ? k : a), 'l');
      return { key, x: p.x, y: p.y, on };
    }).filter(Boolean);

    const origin = this._toWorld(e.clientX, e.clientY);
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    const handle = e.currentTarget;
    if (handle.setPointerCapture) {
      try { handle.setPointerCapture(e.pointerId); } catch (err) { /* not captured */ }
    }

    let legal = Object.assign({}, s);   // the starting box is legal by definition
    let changed = false;

    const move = (ev) => {
      const w = this._toWorld(ev.clientX, ev.clientY);
      const delta = { l: w.x - origin.x, r: w.x - origin.x, t: w.y - origin.y, b: w.y - origin.y };
      const want = Object.assign({}, legal);
      moves.forEach((k) => { want[k] = side(k, s[k] + delta[k]); });
      // Growing over a stranger: a moving side stops at the near edge of
      // anything it would reach, so the box comes to rest against it.
      strangers.forEach((k) => {
        if (!hits(want, k)) return;
        moves.forEach((m) => {
          if (m === 'r' && k.l >= s.r) want.r = Math.min(want.r, k.l);
          if (m === 'l' && k.r <= s.l) want.l = Math.max(want.l, k.r);
          if (m === 'b' && k.t >= s.b) want.b = Math.min(want.b, k.t);
          if (m === 't' && k.b <= s.t) want.t = Math.max(want.t, k.b);
        });
      });
      // Anything still hit (a corner drag meeting something diagonally): keep
      // each side's last legal value where the new one would hit.
      const blocked = (bx) => strangers.some((k) => hits(bx, k));
      let next = want;
      if (blocked(next)) {
        moves.forEach((k) => {
          const trial = Object.assign({}, next, { [k]: legal[k] });
          if (!blocked(trial)) next = trial;
        });
        if (blocked(next)) next = legal;
      }
      legal = next;
      changed = ['l', 'r', 't', 'b'].some((k) => legal[k] !== s[k]);

      const preview = {};
      preview[id] = Object.assign({}, start, {
        x: (legal.l + legal.r) / 2, y: (legal.t + legal.b) / 2,
        w: legal.r - legal.l, h: legal.b - legal.t,
      });
      ports.forEach((p) => {
        const q = { x: p.x, y: p.y };
        if (p.on === 'l' || p.on === 'r') { q.x = legal[p.on]; q.y = Math.min(legal.b, Math.max(legal.t, p.y)); }
        else { q.y = legal[p.on]; q.x = Math.min(legal.r, Math.max(legal.l, p.x)); }
        if (q.x !== p.x || q.y !== p.y) preview[p.key] = q;
      });
      this._drag = { id, moves: preview };
      // Ghosted (`_ghostResize`): the box, its ports and the arcs they carry.
      if (!ghost) ghost = this._ghostResize(d, id, ports.map((p) => p.key));
      this._ghostFrame(ghost);
      this._announce({ gesture: 'resize', id, ports: ports.map((p) => p.key), moves: preview });
    };
    let ghost = null;
    const end = (ev) => {
      $(document).off('pointermove', move).off('pointerup pointercancel', end);
      if (ghost) { this._ghostEnd(ghost); this._announce({ gesture: 'end' }); }
      const drag = this._drag;
      this._drag = null;
      if (ev && ev.type === 'pointercancel') { this._render(); return; }
      // A press that never changed the size is a selection, as on the body.
      if (!changed || !drag) {
        this._select(id, additive);
        this._showSelection(d);
        return;
      }
      d.commitDrag(drag.moves, null);
      this._render();
    };
    $(document).on('pointermove', move).on('pointerup pointercancel', end);
  },

  /**
   * The four population symbols (§6, glyphs chosen 2026-08-06).
   *
   * Simile's toolbar icons are the source — a sprouting mound for
   * initialisation, a wandering zigzag for migration, an egg for reproduction,
   * an axe for extermination — but they are 16×15 colour bitmaps and these are
   * ~18-unit line drawings that must survive being zoomed out. So each is the
   * *idea* of the toolbar icon reduced to strokes that stay legible: the
   * silhouette, not the picture. All four were previously drawn as the
   * renderer's default circle, indistinguishable from a variable and from each
   * other, which the farmers & fields model made plain.
   *
   * Open paths carry `slx-glyph-line` so the stylesheet leaves them unfilled;
   * closed ones take the usual white fill.
   */
  _populationGlyph(g, b) {
    const w = b.w, h = b.h;
    const x1 = b.cx - w / 2, y1 = b.cy - h / 2;
    const x2 = b.cx + w / 2, y2 = b.cy + h / 2;
    const line = (d) => g.appendChild(this._el('path', { class: 'slx-glyph-line', d }));
    const solid = (d) => g.appendChild(this._el('path', { d }));
    // The whole symbol is the target, not just its strokes: the zigzag is
    // nothing but two-unit lines, and a double-click aimed at its middle fell
    // through to the canvas, so its dialog would not open (Trees tutorial).
    g.appendChild(this._el('rect', {
      class: 'slx-hit-box', x: x1 - w * 0.1, y: y1 - h * 0.1, width: w * 1.2, height: h * 1.2,
    }));

    switch (b.shape) {
      case 'sprout':                     // initialiser: something coming up
        solid(`M${x1},${y2} A${w / 2},${h * 0.6} 0 0 1 ${x2},${y2} z`);
        line(`M${b.cx},${y1} L${b.cx},${y1 + h * 0.3}`);
        line(`M${x1 + w * 0.1},${y1 + h * 0.32} L${b.cx - w * 0.2},${y1 + h * 0.1}`);
        line(`M${x2 - w * 0.1},${y1 + h * 0.32} L${b.cx + w * 0.2},${y1 + h * 0.1}`);
        return;

      case 'zigzag':                     // migrator: a wandering path
        line(`M${x1},${y2} L${x1 + w * 0.25},${y1} L${b.cx},${y2}`
           + ` L${b.cx + w * 0.25},${y1} L${x2},${y2}`);
        return;

      case 'egg':                        // reproduction: narrower at the top
        solid(`M${b.cx},${y1} C${x2},${y1 + h * 0.3} ${x2},${y2} ${b.cx},${y2}`
            + ` C${x1},${y2} ${x1},${y1 + h * 0.3} ${b.cx},${y1} z`);
        return;

      case 'axe':                        // exterminator
        line(`M${x1 + w * 0.05},${y2} L${b.cx + w * 0.1},${y1 + h * 0.35}`);
        solid(`M${b.cx - w * 0.05},${y1 + h * 0.45} L${b.cx + w * 0.15},${y1}`
            + ` L${x2},${y1 + h * 0.15} L${b.cx + w * 0.3},${y1 + h * 0.6} z`);
        return;

      case 'bell':                       // alarm: an event signal
        solid(`M${x1 + w * 0.08},${y1 + h * 0.72}`
            + ` C${x1 + w * 0.2},${y1 + h * 0.6} ${x1 + w * 0.18},${y1 + h * 0.12} ${b.cx},${y1 + h * 0.12}`
            + ` C${x2 - w * 0.18},${y1 + h * 0.12} ${x2 - w * 0.2},${y1 + h * 0.6} ${x2 - w * 0.08},${y1 + h * 0.72} z`);
        line(`M${b.cx},${y1} L${b.cx},${y1 + h * 0.12}`);          // the crown
        line(`M${b.cx - w * 0.16},${y2} L${b.cx + w * 0.16},${y2}`); // the clapper
        return;
    }
  },

  /**
   * Draw how many instances a submodel has (§6, ruled 2026-08-06).
   *
   *   stack        a known number: `layers` outlines stepped up and to the
   *                right, a deck seen from the front. Up-right rather than
   *                down-right because the label sits at the top LEFT and the
   *                contents fill downwards, so that corner is the free one.
   *   open-shadow  an unknown, changing number: a shadow edge along top-and-left
   *                and another along bottom-and-right, NOT meeting at the two
   *                corners between them. The gaps are the point — an outline
   *                that does not close says the membership is not fixed.
   *
   * Decoration only: the box itself remains the hit target, so selecting,
   * dragging and dropping are untouched.
   */
  _decorateKind(g, b, byKind, kind, k = 1) {
    const spec = (byKind || {})[kind];
    if (!spec) return;                       // `single` — one instance, no mark

    const x1 = b.cx - b.w / 2, y1 = b.cy - b.h / 2;
    const x2 = b.cx + b.w / 2, y2 = b.cy + b.h / 2;

    if (spec.decoration === 'stack') {
      const step = (spec.step || 3) * k;
      // Back to front, so each sits over the one behind it. Down and to the
      // right (ruled 2026-08-06).
      for (let i = (spec.layers || 3) - 1; i >= 1; i--) {
        g.appendChild(this._el('rect', {
          class: 'slx-kind-stack',
          x: x1 + i * step, y: y1 + i * step, width: b.w, height: b.h, rx: 8 * k,
        }));
      }
      return;
    }

    if (spec.decoration === 'open-shadow') {
      const o = (spec.offset || 4) * k;
      const gx = b.w * (spec.gap || 0.2);    // how far short of each open corner
      const gy = b.h * (spec.gap || 0.2);
      g.appendChild(this._el('path', {
        class: 'slx-kind-shadow',
        d: `M${x2 - gx - o},${y1 - o} L${x1 - o},${y1 - o} L${x1 - o},${y2 - gy - o}`,
      }));
      g.appendChild(this._el('path', {
        class: 'slx-kind-shadow',
        d: `M${x1 + gx + o},${y2 + o} L${x2 + o},${y2 + o} L${x2 + o},${y1 + gy + o}`,
      }));
    }
  },

  /** A Simile equation passed through, not checked by the app (equation-check.js). */
  _passed(node) {
    return !!(Sienna.equationCheck && Sienna.equationCheck.passedThrough(node));
  },

  /**
   * Red/black completeness (§19.9). Derived at render, never stored, because it
   * depends on the arrows as much as on the equation: drawing an influence into
   * an element can make it incomplete without its equation changing. The parse
   * cache in `src/equation.js` is what makes deriving it per render affordable.
   */
  _incomplete(d, id) {
    if (!Sienna.equationCheck) return false;
    // Kept per element until the model changes (`_modelChanged`): asked for
    // twice per element per drawing (glyph and name), and every drawing.
    if (!this._complete || this._completeFor !== d.path) {
      this._complete = {};
      this._completeFor = d.path;
    }
    const c = this._complete;
    if (!(id in c)) c[id] = !Sienna.equationCheck.completeness(d, id).complete;
    return c[id];
  },

  _renderNode(d, id, node) {
    const b = this._box(d, id);
    const k = d.scaleOf(id);
    const g = this._el('g', {
      class: 'slx-node slx-node-' + node.type + (this._incomplete(d, id) ? ' slx-incomplete' : '')
        + (this._passed(node) ? ' slx-simile' : ''),
      'data-id': id,
    });
    this._scaled(g, k);

    switch (b.shape) {
      case 'rect':
        g.appendChild(this._el('rect', { x: b.cx - b.w / 2, y: b.cy - b.h / 2, width: b.w, height: b.h }));
        break;
      case 'cloud':
        g.appendChild(this._el('path', { d: this._cloudPath(b) }));
        break;
      case 'valve':
        // The System Dynamics valve: a bow-tie sitting on its flow.
        // An invisible rectangle over the whole box goes in FIRST, because the
        // bow-tie is two thin triangles meeting at a point and pressing it
        // means hitting ink — the notch either side of the waist is empty, and
        // at 12px there is not much of it that isn't. What the user aims at is
        // the symbol's extent, so that is what answers (item 13).
        g.appendChild(this._el('rect', {
          class: 'slx-hit-box',
          x: b.cx - b.w / 2, y: b.cy - b.h / 2, width: b.w, height: b.h,
        }));
        g.appendChild(this._el('path', {
          d: `M${b.cx - b.w / 2},${b.cy - b.h / 2} L${b.cx + b.w / 2},${b.cy + b.h / 2}`
           + ` L${b.cx + b.w / 2},${b.cy - b.h / 2} L${b.cx - b.w / 2},${b.cy + b.h / 2} z`,
        }));
        break;
      case 'diamond':
        g.appendChild(this._el('path', {
          d: `M${b.cx},${b.cy - b.h / 2} L${b.cx + b.w / 2},${b.cy} L${b.cx},${b.cy + b.h / 2} L${b.cx - b.w / 2},${b.cy} z`,
        }));
        break;
      case 'sprout':
      case 'zigzag':
      case 'egg':
      case 'axe':
      case 'bell':
        this._populationGlyph(g, b);
        break;
      default:
        g.appendChild(this._el('circle', { cx: b.cx, cy: b.cy, r: Math.max(b.w, b.h) / 2 }));
    }
    g.addEventListener('pointerdown', (e) => this._beginElementDrag(e, d, id));
    g.addEventListener('dblclick', () => this._openDialog(d, id));
    this._layer.nodes.appendChild(g);

    if (node.label) {
      // The notation's default anchor. A valve's label goes BELOW its glyph,
      // since influences into it bow overhead; everything else sits above.
      // The user's own offset is added on top.
      //
      // A stock used to hold its label inside the box, the way Simile draws it,
      // and that cost more than it was worth: the text lies across the middle
      // of the rectangle, which is exactly where you press to drag the stock,
      // so the gesture started a label drag instead (item 7). Below the box,
      // the whole of the symbol is the symbol again. The valve's clearance is
      // larger than the stock's because it has a flow line running through it.
      let ly;
      if (b.shape === 'valve') ly = b.cy + b.h / 2 + 13 * k;
      else if (b.shape === 'rect') ly = b.cy + b.h / 2 + 8 * k;
      else ly = b.cy - b.h / 2 - 6 * k;
      const t = this._placeLabel(d, id, node.label, b.cx, ly, null, k);
      // A long name on several lines, growing away from its glyph.
      this._wrapLabel(t, node.label, b.shape !== 'valve' && b.shape !== 'rect');
    }
  },

  /**
   * Draw an arc as its **segments** (§13). The point chain comes from the model
   * layer — source, each port it passes through, target — so the number of
   * segments is derived here too, never stored. Each segment is its own path
   * element, which is what later makes per-segment hit-testing and collapse
   * possible; only the last one carries the arrowhead.
   */
  /**
   * Draw a label at the notation's default anchor plus any offset the user has
   * dragged it to, and make it draggable. The offset is layout, stored per
   * element — the default stays the schema's business, so a label that has
   * never been moved follows the notation if that changes.
   */
  _placeLabel(d, id, text, ax, ay, cls, k = 1) {
    const off = (this._labelDrag && this._labelDrag.id === id)
      ? this._labelDrag.off
      : (d.labelOffset(id) || { dx: 0, dy: 0 });
    // The label carries the completeness class too: it lives in its own layer,
    // so the class on the glyph's group does not reach it — and the NAME going
    // red is the part of the convention a modeller actually reads.
    const full = (cls || 'slx-label') + (this._incomplete(d, id) ? ' slx-incomplete' : '');
    const t = this._text(ax + (off.dx || 0), ay + (off.dy || 0), text, full);
    t.setAttribute('data-label-for', id);
    this._scaled(t, k);
    // Element and role names show or hide by their scale (`_applyNames`);
    // a submodel's name has its own rule.
    if (!/slx-submodel-label/.test(full)) {
      t.setAttribute('data-name-scale', String(k));
      if (this._nameScales) {
        let names = this._nameScales.get(String(k));
        if (!names) {
          names = [];
          names.hidden = false;
          this._nameScales.set(String(k), names);
        }
        names.push(t);
        // Drawn outside a full redraw: shown or hidden as the others are.
        if (!this._drawing && names.hidden) t.style.visibility = 'hidden';
      }
    }
    t.__drawnOff = off;                           // what a label drag moves it from
    t.addEventListener('pointerdown', (e) => this._beginLabelDrag(e, d, id, off));
    this._layer.labels.appendChild(t);
    return t;
  },

  /**
   * A long name broken after underscores onto lines of at most `_WRAP`
   * characters (Robert, 2026-11-20: Vensim's names are long, and Vensim
   * wraps them too). The underscore stays at the end of its line, so the
   * name still reads as the one name it is. `up`: the label sits above its
   * glyph, so its last line keeps the anchor and the others go above.
   * Display only: the label, its editing and its equation name are unchanged.
   */
  _WRAP: 16,
  _wrapLabel(t, text, up) {
    if (!t || String(text).length <= this._WRAP || String(text).indexOf('_') < 0) return;
    const words = String(text).split('_');
    const lines = [];
    let line = '';
    words.forEach((w, i) => {
      const piece = w + (i < words.length - 1 ? '_' : '');
      if (line && (line + piece).length > this._WRAP - 2) { lines.push(line); line = piece; } else line += piece;
    });
    if (line) lines.push(line);
    if (lines.length < 2) return;
    const x = t.getAttribute('x');
    t.textContent = '';
    lines.forEach((l, i) => {
      const span = this._el('tspan', { x, dy: i === 0 ? (up ? -(lines.length - 1) * 1.1 + 'em' : '0') : '1.1em' });
      span.textContent = l;
      t.appendChild(span);
    });
  },

  /** Show a label at an offset while it is dragged: only the label is touched. */
  _labelTo(id, off) {
    // The label drawn now, which a redraw meanwhile may have replaced.
    const el = this._layer.labels.querySelector('[data-label-for="' + id + '"]');
    const was = (el && el.__drawnOff) || { dx: 0, dy: 0 };
    if (el) el.setAttribute('transform', `translate(${off.dx - (was.dx || 0)},${off.dy - (was.dy || 0)})`);
  },

  _beginLabelDrag(e, d, id, off) {
    if (this._tool) return;                       // placing/connecting takes precedence
    if (this._isDoubleClick(id, e)) {
      e.preventDefault();
      e.stopPropagation();
      // (c) A label sitting INSIDE its node's rectangle counts as part of the
      // node, so double-clicking it opens the node's dialog. A label that has
      // been dragged clear of the glyph is just a label — nothing to open.
      const inside = this._insideBox(d.box(id), this._toWorld(e.clientX, e.clientY));
      if (inside) return this._openDialog(d, id);
      return;
    }
    e.preventDefault();
    e.stopPropagation();                          // not a drag of the element itself
    const origin = this._toWorld(e.clientX, e.clientY);
    const start = { dx: off.dx || 0, dy: off.dy || 0 };
    const handle = e.currentTarget;
    if (handle.setPointerCapture) {
      try { handle.setPointerCapture(e.pointerId); } catch (err) { /* not captured */ }
    }

    const move = (ev) => {
      const w = this._toWorld(ev.clientX, ev.clientY);
      const off2 = { dx: start.dx + (w.x - origin.x), dy: start.dy + (w.y - origin.y) };
      this._labelDrag = { id, off: off2 };
      this._labelTo(id, off2);
      this._announce({ gesture: 'label', id, off: off2 });
    };
    const end = (ev) => {
      $(document).off('pointermove', move).off('pointerup pointercancel', end);
      if (this._labelDrag) this._announce({ gesture: 'end' });
      const final = this._labelDrag && this._labelDrag.off;
      this._labelDrag = null;
      if (ev && ev.type === 'pointercancel') { this._render(); return; }    // cancelled: put it back
      const moved = final && (final.dx !== start.dx || final.dy !== start.dy);
      if (moved) {
        d.moveLabel(id, final.dx, final.dy);      // one action per drag
        this._render();
        return;
      }
      // (b) A press on a label that never moved is a request to EDIT it — one
      // click, not two. (A click that moved nothing must not re-render: that is
      // what used to destroy the DOM node mid-double-click.)
      this._editLabel(d, id);
    };
    $(document).on('pointermove', move).on('pointerup pointercancel', end);
  },

  _renderArc(d, id, arc) {
    const ov = this._overrides();
    const boxA = d.box(arc.from, ov);
    const boxZ = d.box(arc.to, ov);
    const raw = d.arcPoints(id, ov).slice();
    const seg = this._segments(d, id, arc, raw);
    if (seg.lastShown < 0) return;           // wholly inside a closed submodel
    const ks = seg.scales;
    const kz = ks[seg.lastShown];
    const pts = this._trimChain(arc, raw, boxA, boxZ, kz);
    if (pts.length < 2) return;

    const crossings = d.portsFor(id).length;
    const marker = this._markerFor(arc.type, kz);
    const bow = this._bowFor(d, id, arc);
    const curved = Math.abs(bow) > 0.001;
    // Only a role arrow can be incomplete (unnamed); asking for every arc
    // would parse nothing, but costs a lookup per segment.
    const red = arc.type === 'role' && this._incomplete(d, id);
    // An influence's paths and hit strips, shown or hidden together.
    const els = arc.type === 'influence' && this._influences ? [] : null;
    if (els) {
      const r = {
        id, from: arc.from, to: arc.to, els, shown: true, a: boxA, z: boxZ,
        scale: Math.min(d.scaleOf(arc.from), d.scaleOf(arc.to)),
      };
      this._influences.push(r);
      this._influenceById.set(id, r);
    }

    this._segmentPaths(arc, pts, bow, boxA, boxZ, kz).forEach((dAttr, i) => {
      if (!dAttr || seg.hidden[i]) return;
      const last = i === seg.lastShown;
      const k = ks[i] || 1;

      // A wide invisible twin under the visible stroke: a 0.8px hairline is
      // impossible to hit otherwise, so this is what the pointer actually grabs.
      const hit = this._scaled(this._el('path', {
        class: 'slx-arc-hit', 'data-id': id, 'data-segment': i, d: dAttr,
      }), k);
      if (curved) {
        hit.setAttribute('class', 'slx-arc-hit slx-arc-hit-bow');
        hit.addEventListener('pointerdown', (e) => {
          if (!this._throughStrip(e, d, id)) this._beginBowDrag(e, d, id, pts[i], pts[i + 1]);
        });
      } else if (arc.type !== 'flow') {
        // A straight influence or role: a click selects it. (A flow is
        // selected by its valve, which deleting takes the flow with.)
        hit.addEventListener('click', (e) => {
          if (this._tool) return;
          this._select(id, e.shiftKey || e.ctrlKey || e.metaKey);
          this._showSelection(d);
        });
      }
      if (!curved) hit.addEventListener('pointerdown', (e) => this._throughStrip(e, d, id));
      hit.addEventListener('dblclick', (e) => this._openUnder(e, d));
      this._layer.arcs.appendChild(hit);
      if (els) els.push(hit);

      const path = this._el('path', {
        class: 'slx-arc slx-arc-' + arc.type + (crossings ? ' slx-arc-split' : '')
          + (this._sel.indexOf(id) >= 0 ? ' slx-arc-selected' : '')
          + (red ? ' slx-incomplete' : ''),
        'data-id': id,
        'data-segment': i,
        d: dAttr,
      });
      this._scaled(path, k);
      if (last) path.setAttribute('marker-end', 'url(#' + marker + ')');
      this._layer.arcs.appendChild(path);
      if (els) els.push(path);
    });

    // An arc type may carry a label — in this notation only `role` does (§14),
    // and until the reference models were built nothing drew it, so a
    // two-role association showed as two unnamed arcs.
    const midSeg = Math.max(0, Math.floor((pts.length - 1) / 2));
    if (arc.label && d.arcType(arc.type).has_label && !seg.hidden[midSeg]) {
      const at = this._arcLabelAt(pts, bow);
      this._placeLabel(d, id, arc.label, at.x, at.y, 'slx-label slx-arc-label', ks[midSeg] || 1);
    }
  },

  /**
   * What each segment of an arc runs through. `pts` is its chain (`arcPoints`),
   * ports marked: the first segment is in the source's submodel, and each port
   * passed changes it — to the boundary's parent going out, into the boundary
   * coming in. So: `scales`, the scale each is drawn at; `hidden`, whether it
   * is inside a closed submodel; `lastShown`, the last that is not (-1: none),
   * which carries the arrowhead, so an arc into a closed box ends at its edge.
   */
  _segments(d, id, arc, pts) {
    const byKey = {};
    d.portsFor(id).forEach((p) => { byKey[p.key] = p; });
    const scales = [];
    const hidden = [];
    let c = d.parentOf(arc.from);
    const add = () => {
      scales.push(d.contentScale(c));
      hidden.push(c != null && (!!(d.layout(c) || {}).hide || d.isHidden(c)));
    };
    add();
    for (let i = 1; i < pts.length - 1; i++) {
      const p = byKey[pts[i].port];
      if (p) c = p.shared ? d.parentOf(p.boundary) : p.boundary;
      add();
    }
    return { scales, hidden, lastShown: hidden.lastIndexOf(false) };
  },

  /** The arrowhead for an arc type at scale `k`: made the first time one is asked for. */
  _markerFor(type, k) {
    const t = type === 'flow' || type === 'role' ? type : 'influence';
    if (k === 1) return 'slx-arrow-' + t;
    const id = 'slx-arrow-' + t + '-' + Math.round(k * 1e5);
    if (!this._svg.querySelector('#' + id)) {
      const [path, w, h] = this._ARROWS[t];
      const m = this._marker(id, path, w * k, h * k);
      m.firstChild.setAttribute('transform', 'scale(' + k + ')');
      this._svg.querySelector('defs').appendChild(m);
    }
    return id;
  },

  /**
   * The path data of each of an arc's segments, through `pts` (from
   * `_trimChain`), or null for one too short to draw. Only the true ends have
   * a glyph to trim against (`boxA`, `boxZ`); a port is a bare point on a
   * boundary, so a segment runs right up to it. Only the last has a head.
   */
  _segmentPaths(arc, pts, bow, boxA, boxZ, kz = 1) {
    const curved = Math.abs(bow) > 0.001;
    const head = (this._ARROW_LEN[arc.type] || 4.5) * kz;
    const out = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const last = i === pts.length - 2;
      if (curved) {
        const seg = this._arcPath(pts[i], pts[i + 1], i === 0 ? boxA : null, last ? boxZ : null,
          bow, last ? head : 0);
        out.push(seg ? seg.d : null);
      } else {
        out.push(`M${pts[i].x},${pts[i].y} L${pts[i + 1].x},${pts[i + 1].y}`);
      }
    }
    return out;
  },

  /**
   * Where an arc's label is anchored: the middle of the chain, pushed out along
   * the bow so that fanned siblings do not stack their labels on one another.
   */
  _arcLabelAt(pts, bow) {
    const mid = Math.max(0, Math.floor((pts.length - 1) / 2));
    const a = pts[mid];
    const z = pts[mid + 1] || pts[mid];
    const len = Math.hypot(z.x - a.x, z.y - a.y) || 1;
    // Just outside the curve's furthest point (its sagitta, len × bow), so
    // the labels of a fanned pair sit apart, each by its own arrow.
    const out = len * bow + Math.sign(bow) * 5;
    return {
      x: (a.x + z.x) / 2 - ((z.y - a.y) / len) * out,
      y: (a.y + z.y) / 2 + ((z.x - a.x) / len) * out - 3 + (bow > 0 ? 6 : 0),
    };
  },

  /**
   * Where this arc sits among those sharing the same pair of endpoints, as
   * {i, n}. Direction is ignored: A→B and B→A would still be drawn on top of
   * one another.
   */
  _fanOf(d, id, arc) {
    const key = [arc.from, arc.to].sort().join('|');
    const pool = this._index ? this._index.at[arc.from] || [] : d.ids('arcs');
    // A bent flow takes its own way, so it does not share the pair's.
    const set = pool.filter((a) => {
      const x = d.get(a);
      return x && [x.from, x.to].sort().join('|') === key && !d.flowBends(a).length;
    });
    return { i: Math.max(0, set.indexOf(id)), n: set.length };
  },

  /**
   * How much this arc bows. Three sources, in order: what the user dragged or
   * stored; a FAN, when several arcs share the same two endpoints; else the
   * notation's default for the type (influences curve, everything else is
   * straight — §7.5).
   *
   * The fan is why this exists. Two arcs between the same pair are otherwise
   * drawn identically, pixel for pixel — which is exactly the shape of a
   * self-association, where `me` and `my_neighbour` both run from PATCH to
   * NEXT_TO. The land-use reference model rendered them as one arc until this
   * was added (2026-08-06). Spreading them is a RENDERING decision, derived at
   * paint time from the endpoint pairs, with nothing stored: drag one and the
   * stored bow takes over, as it always did.
   */
  _bowFor(d, id, arc) {
    if (this._bowDrag && this._bowDrag.id === id) return this._bowDrag.bow;
    const stored = d.arcBow(id);
    if (stored != null) return stored;

    // A bent flow goes the way its bends say, straight between them.
    if (arc.type === 'flow' && d.flowBends(id).length) return 0;
    // Influences and roles are drawn curved, so they can be bent (a curved
    // arrow's strip takes the drag); a flow is straight.
    const base = arc.type === 'influence' || arc.type === 'role' ? this.options.bowFraction : 0;
    const fan = this._fanOf(d, id, arc);
    if (fan.n < 2) return base;
    const spread = (fan.i - (fan.n - 1) / 2) * this.options.fanBow;
    // Role arrows sharing both ends (a submodel associated with itself) bend
    // evenly either way, so neither is straight and their labels part; added
    // to the default curve, one of a pair came out flat.
    return arc.type === 'role' ? spread : base + spread;
  },

  /**
   * A double-click on an arrow's invisible strip goes to what is under it. The
   * strip is wider than the line so the line can be grabbed, and where arrows
   * are dense they cover what they cross — about half of the insides of
   * nkometou's submodels — while a double-click on an arrow has nothing of its
   * own to do. True if it was one, and was taken.
   */
  _throughStrip(e, d, id) {
    if (this._tool || !this._isDoubleClick(id, e)) return false;
    if (!this._openUnder(e, d)) return false;
    e.preventDefault();
    e.stopPropagation();
    this._lastClick = null;
    return true;
  },

  /** Open the dialog of the element under a pointer event: true if there was one. */
  _openUnder(e, d) {
    const under = document.elementsFromPoint(e.clientX, e.clientY)
      .map((el) => el.closest && el.closest('.slx-node[data-id], .slx-submodel[data-id]'))
      .filter(Boolean)[0];
    if (!under) return false;
    this._openDialog(d, under.getAttribute('data-id'));
    return true;
  },

  /**
   * Drag an influence's curvature. The new bow is the pointer's signed
   * perpendicular distance from the segment's chord, as a fraction of it — so
   * dragging across the chord flips the bend to the other side. Nothing is
   * written until the drop: one action, one undo step.
   */
  _beginBowDrag(e, d, id, a, z) {
    if (this._tool || this._drag || this._portDrag || this._bowDrag) return;
    e.preventDefault();
    e.stopPropagation();
    const handle = e.currentTarget;
    if (handle.setPointerCapture) {
      try { handle.setPointerCapture(e.pointerId); } catch (err) { /* not captured */ }
    }
    const start = this._bowOf(d, id);
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    const from = { x: e.clientX, y: e.clientY };
    let moved = false;

    const move = (ev) => {
      // A few pixels of wobble is still a click: a press that bends nothing
      // must be able to select the arrow, or an influence could never be
      // selected — and so never deleted — at all.
      if (!moved && Math.hypot(ev.clientX - from.x, ev.clientY - from.y) < 4) return;
      moved = true;
      const w = this._toWorld(ev.clientX, ev.clientY);
      const dx = z.x - a.x;
      const dy = z.y - a.y;
      const c = Math.hypot(dx, dy);
      if (c < 1) return;
      // Signed distance from the chord, positive on the side the default bows.
      const side = ((w.x - a.x) * dy - (w.y - a.y) * dx) / c;
      // Clamped so the sagitta stays under half the chord: beyond that the arc
      // exceeds a semicircle, which a large-arc-flag of 0 cannot express, and
      // the curve would silently snap to the minor arc on the far side.
      this._bowDrag = { id, bow: Math.max(-this._MAX_BOW, Math.min(this._MAX_BOW, -side / c)) };
      // Ghosted: this arc alone is redrawn.
      if (!ghost) ghost = this._ghostBend(d, id);
      this._ghostFrame(ghost);
      this._announce({ gesture: 'bend', id, bow: this._bowDrag.bow });
    };
    let ghost = null;
    const end = (ev) => {
      $(document).off('pointermove', move).off('pointerup pointercancel', end);
      if (ghost) { this._ghostEnd(ghost); this._announce({ gesture: 'end' }); }
      const final = this._bowDrag && this._bowDrag.bow;
      this._bowDrag = null;
      if (ev && ev.type === 'pointercancel') { this._render(); return; }    // cancelled: put it back
      if (!moved) {
        this._select(id, additive);               // a press that never moved selects
        this._showSelection(d);
        return;
      }
      if (final != null && final !== start) d.setArcBow(id, final);
      this._render();
    };
    $(document).on('pointermove', move).on('pointerup pointercancel', end);
  },

  /**
   * The points an arc is drawn through, with the two ends pulled back to the
   * glyph edges. A flow runs STRAIGHT from one end to the other: its valve sits
   * at the midpoint (derived — see Diagram.box) and rides on the line rather
   * than being a bend in it.
   */
  _trimChain(arc, pts, boxA, boxZ, kz = 1) {
    if (pts.length < 2) return pts;

    // An INFLUENCE keeps the raw centres: its arc is defined THROUGH them and
    // trimmed where it crosses each glyph (see _arcPath), which is what makes
    // it look like it leaves the node rather than a point on its rim. Straight
    // arcs can be clipped here, since chord and curve coincide. The boxes must
    // be the ones being drawn — a drag's, while it is live — or a dragged
    // glyph slides away from the arc attached to it.
    if (arc.type === 'influence') return pts;

    pts[0] = this._edge(boxA, pts[1]);
    pts[pts.length - 1] = this._edge(boxZ, pts[pts.length - 2]);

    // Stop the line short so the arrowhead — anchored at its base — reaches the
    // glyph edge on its own. Without this the stroke's square end shows through
    // the point of the arrow.
    const n = pts.length - 1;
    const head = (this._ARROW_LEN[arc.type] || 7) * kz;
    const dx = pts[n].x - pts[n - 1].x;
    const dy = pts[n].y - pts[n - 1].y;
    const len = Math.hypot(dx, dy);
    if (len > head) {
      pts[n] = { x: pts[n].x - (dx / len) * head, y: pts[n].y - (dy / len) * head };
    }
    return pts;
  },

  /**
   * A port handle. Ports are auto-placed but user-owned (ruling 15), so they
   * are draggable — constrained to the boundary they belong to, since a port
   * that left its boundary would not be a crossing point at all.
   *
   * A drag writes NOTHING until it is dropped: mid-drag positions are previewed
   * through `_portDrag`, and the drop is one `movePort` action, so the whole
   * gesture is a single undo step.
   */
  _renderPort(d, port) {
    const ov = this._overrides();
    const pos = (ov && ov[port.key]) || port;
    const k = d.scaleOf(port.boundary);      // the scale its boundary is drawn at
    // A dot a third of the old size (Robert, 2026-12-30: they crowded the
    // boundaries), over an invisible circle of the old size that takes the
    // press, so it is as easy to grab as it was. Moved as one (`_movePort`).
    const h = this._el('g', { class: 'slx-port-handle', 'data-port': port.key });
    h.appendChild(this._el('circle', { class: 'slx-port-hit', cx: 0, cy: 0, r: this._PORT_HIT * k }));
    h.appendChild(this._scaled(this._el('circle', {
      class: 'slx-port' + (port.shared ? ' slx-port-shared' : ''), cx: 0, cy: 0, r: this._PORT_R * k,
    }), k));
    this._movePort(h, pos.x, pos.y);
    const title = this._el('title');
    title.textContent = port.shared
      ? `shared exit of ${d.label(port.owner) || port.owner} (${port.arcs.length} arc${port.arcs.length > 1 ? 's' : ''})`
      : `crossing of ${port.owner}`;
    h.appendChild(title);

    h.addEventListener('pointerdown', (e) => this._beginPortDrag(e, d, port));
    this._layer.overlay.appendChild(h);
    // A port only influences pass through goes when they all do.
    const byId = this._influenceById;
    if (byId && port.arcs.every((a) => byId.has(a))) {
      this._influencePorts.push({ el: h, arcs: port.arcs.map((a) => byId.get(a)), shown: true });
    }
  },

  /** A port's handle to (x, y). */
  _movePort(h, x, y) {
    h.setAttribute('transform', 'translate(' + x + ',' + y + ')');
  },

  _beginPortDrag(e, d, port) {
    e.preventDefault();
    e.stopPropagation();               // never let this start a canvas pan
    if (this._portDrag) return;        // a drag is already in flight
    const rect = d.box(port.boundary);
    const start = { x: port.x, y: port.y };

    // Capture the pointer so we still hear move/up if it leaves the handle —
    // and so a lost pointerup cannot strand the document-level listeners.
    const handle = e.currentTarget;
    if (handle.setPointerCapture) {
      try { handle.setPointerCapture(e.pointerId); } catch (err) { /* not captured */ }
    }

    const move = (ev) => {
      const w = this._toWorld(ev.clientX, ev.clientY);
      this._portDrag = { [port.key]: this._ontoRect(w, rect) };
      if (!ghost) ghost = this._ghostPort(d, port);
      this._ghostFrame(ghost);
      this._announce({ gesture: 'port', key: port.key, at: this._portDrag[port.key] });
    };
    let ghost = null;
    const end = (ev) => {
      $(document).off('pointermove', move).off('pointerup pointercancel', end);
      if (ghost) { this._ghostEnd(ghost); this._announce({ gesture: 'end' }); }
      const final = this._portDrag && this._portDrag[port.key];
      this._portDrag = null;
      if (ev && ev.type === 'pointercancel') { this._render(); return; }    // cancelled: put it back
      // A click that never moved is not an edit: no action, so no undo entry.
      if (final && (final.x !== start.x || final.y !== start.y)) {
        d.movePort(port.key, final.x, final.y);          // ONE action per drag
      }
      this._render();
    };
    $(document).on('pointermove', move).on('pointerup pointercancel', end);
  },

  /** Positions being previewed by an in-flight drag (ports or elements). */
  _overrides() {
    if (this._portDrag) return this._portDrag;
    return this._drag ? this._drag.moves : null;
  },

  /**
   * Drag an element. A submodel carries everything inside it — and the ports on
   * its own boundary — because §11.4 chose ONE flat coordinate space with no
   * nested transforms: translation is explicit, computed through the derived
   * child index, which is the cost that choice deliberately accepted.
   *
   * Like a port drag, nothing is written until the drop, so the gesture is one
   * undo step. On drop the element may also change parent, which is a model
   * change rather than a layout one.
   */
  /**
   * Draw an arc: press on the source, release on the target. A flow released
   * over blank canvas gets a cloud there, because the schema says a flow's
   * blank end is a cloud — the same path the API takes (§4).
   *
   * NOTE: nothing checks that the connection is legal. The grammar engine does
   * not exist yet, so the rules in the schema are declared and unconsulted
   * (§12.3 would make these preventive, refusing the gesture mid-drag).
   */
  _beginArcDraw(e, d, fromId) {
    if (!d) return;
    e.preventDefault();
    e.stopPropagation();
    const type = this._tool.split(':')[1];
    // A null source means the gesture began on blank canvas: the anchor is the
    // press point, and a flow will grow a cloud there (the schema's blankEnd).
    // From a submodel (a role arrow) the line starts where the press was, not
    // at the box's centre, which may be far off under the contents (item 34).
    const press = this._toWorld(e.clientX, e.clientY);
    const start = fromId && fromId.indexOf('submodel') !== 0 ? d.box(fromId) : { cx: press.x, cy: press.y };
    const rubber = this._el('path', { class: 'slx-rubber' });
    this._layer.overlay.appendChild(rubber);

    const move = (ev) => {
      const w = this._toWorld(ev.clientX, ev.clientY);
      rubber.setAttribute('d', `M${start.cx},${start.cy} L${w.x},${w.y}`);
      const over = this._elementAt(ev);
      this._layer.overlay.querySelectorAll('.slx-arc-target').forEach((n) => n.classList.remove('slx-arc-target'));
      const g = over && this.element[0].querySelector(`[data-id="${over}"]`);
      if (g) g.classList.add('slx-arc-target');
    };
    const end = (ev) => {
      $(document).off('pointermove', move).off('pointerup pointercancel', end);
      rubber.remove();
      this.element[0].querySelectorAll('.slx-arc-target').forEach((n) => n.classList.remove('slx-arc-target'));
      // Cancelled — the browser took the gesture — is not a drop: a cancel
      // event's position is not where the finger was, and an arc made there
      // lands somewhere nobody pointed. The tool stays armed.
      if (ev.type === 'pointercancel') { this._render(); return; }
      let toId = this._elementAt(ev);
      // Released on a submodel's interior: blank space inside it, unless this
      // is an arrow that can end on a submodel (a role).
      if (toId && toId.indexOf('submodel') === 0 && type !== 'role') toId = null;
      const w = this._toWorld(ev.clientX, ev.clientY);
      this._tool = null;
      this._syncPalette();
      this._createArc(d, type, fromId, toId, w, { x: start.cx, y: start.cy });
      this._render();
    };
    $(document).on('pointermove', move).on('pointerup pointercancel', end);
  },

  /**
   * A new role arrow's name: the base submodel's own, so an influence across
   * the association supplies `id_farmer` rather than `id_` (Robert's item 37).
   * Numbered where the association already has a role of that name — a
   * submodel associated with itself gets `patch` and `patch2`. The modeller
   * renames it like any label.
   */
  _roleName(d, baseId, assocId) {
    const stem = String((d.get(baseId) || {}).label || 'role').replace(/[^A-Za-z0-9_]/g, '_') || 'role';
    const taken = Sienna.Diagram.rolesOf(d.model(), assocId).map((r) => (d.get(r) || {}).label);
    if (taken.indexOf(stem) < 0) return stem;
    for (let n = 2; ; n++) if (taken.indexOf(stem + n) < 0) return stem + n;
  },

  _createArc(d, type, fromId, toId, dropPoint, anchor) {
    // §12.3: structural rules are PREVENTIVE — refuse the gesture and say why.
    const verdict = Sienna.grammar.mayConnect(d, type, fromId, toId);
    if (!verdict.ok) { this._flash(verdict.message); return; }

    if (type === 'flow') {
      if (!fromId && !toId) return;                // a flow with neither end is nothing
      // Either blank end becomes a cloud: addFlow does that when an end is null,
      // and the valve sits midway between the two ends.
      const a = fromId ? d.box(fromId) : anchor && { cx: anchor.x, cy: anchor.y };
      const z = toId ? d.box(toId) : { cx: dropPoint.x, cy: dropPoint.y };
      const made = d.addFlow({
        from: fromId || null,
        to: toId || null,
        x: (a.cx + z.cx) / 2, y: (a.cy + z.cy) / 2,        // the valve
        fromXY: fromId ? null : { x: anchor.x, y: anchor.y },
        toXY: toId ? null : { x: dropPoint.x, y: dropPoint.y },
        parent: d.parentOf(fromId || toId),
      });
      this._editLabel(d, made.valve);
      return;
    }
    // An influence or role needs two real ends.
    if (!fromId || !toId || toId === fromId) return;
    if (type === 'influence') d.addInfluence(fromId, toId);
    else if (type === 'role') d.addRole(fromId, toId, { label: this._roleName(d, fromId, toId) });
  },

  /** The topmost model element under a pointer event, or null for blank canvas. */
  _elementAt(ev) {
    const el = document.elementFromPoint(ev.clientX, ev.clientY);
    const g = el && el.closest('[data-id]');
    return g ? g.getAttribute('data-id') : null;
  },

  _beginElementDrag(e, d, id) {
    // A press on a submodel's empty interior with an arrow tool armed: the
    // submodel is the source only for an arrow that can start there (a role).
    // For any other — a flow, above all — it is blank space INSIDE it, so a
    // flow can be drawn from there to a stock in it (Robert's item 33).
    if (this._tool && this._tool.indexOf('arc:') === 0) {
      const fromSubmodel = id.indexOf('submodel') === 0 && this._tool !== 'arc:role';
      return this._beginArcDraw(e, d, fromSubmodel ? null : id);
    }
    if (!this._tool && this._isDoubleClick(id, e)) {
      e.preventDefault();
      e.stopPropagation();
      return this._openDialog(d, id);            // (c) the node's own dialog
    }
    // With a placing tool armed, a press on an existing element is still a
    // placement, not a drag — otherwise nothing could ever be put INSIDE a
    // submodel, since the submodel's own body covers its whole interior.
    if (this._tool === 'submodel:submodel') { e.stopPropagation(); return this._beginSubmodelDraw(e); }
    if (this._tool) { e.stopPropagation(); return this._placeAt(e); }
    if (this._drag || this._portDrag) return;
    e.preventDefault();
    e.stopPropagation();

    // Dragging one of a multiple selection drags all of it.
    const group = this._sel.indexOf(id) >= 0 && this._sel.length > 1 ? this._sel.slice() : [id];
    let carried = [];
    group.forEach((gid) => {
      carried.push(gid);
      if (gid.indexOf('submodel') === 0) carried = carried.concat(d.descendantsOf(gid));
    });
    const keys = Array.from(new Set(carried));
    // A submodel's boundary ports travel with it, as do those of its contents.
    const portKeys = [];
    keys.forEach((k) => {
      if (k.indexOf('submodel') === 0) portKeys.push(...d.portsOn(k));
    });

    const start = {};
    keys.concat(portKeys).forEach((k) => {
      const g = k.indexOf('ports/') === 0 ? d.layout(k) : d.appearanceOf(k);
      if (g) start[k] = { x: g.x, y: g.y, w: g.w, h: g.h };
    });

    const origin = this._toWorld(e.clientX, e.clientY);
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    const handle = e.currentTarget;
    if (handle.setPointerCapture) {
      try { handle.setPointerCapture(e.pointerId); } catch (err) { /* not captured */ }
    }

    let legal = { dx: 0, dy: 0 };   // the drag's origin is legal by definition

    // The elements whose own parent is NOT also being dragged: those are the
    // ones a boundary can stop. Anything carried along inside them is already
    // constrained by whatever stops its ancestor.
    const primaries = group.filter((g) => !group.some(
      (o) => o !== g && d.descendantsOf(o).indexOf(g) >= 0));
    const plan = this._clampPlan(d, primaries, start);

    // Where everything would be at an offset — what the drop writes.
    const movesAt = (dx, dy) => {
      const moves = {};
      Object.keys(start).forEach((k) => {
        moves[k] = Object.assign({}, start[k], { x: start[k].x + dx, y: start[k].y + dy });
        if (moves[k].w === undefined) delete moves[k].w;
        if (moves[k].h === undefined) delete moves[k].h;
      });
      return moves;
    };

    // Nothing is redrawn while the drag is live: what moves is ghosted
    // (`_ghostBegin`), from the first movement, so a press that never moves
    // stays a plain click.
    this._drag = { id, moves: null };
    let ghost = null;

    const move = (ev) => {
      const w = this._toWorld(ev.clientX, ev.clientY);
      // Preventive geometry: the drag stops at the submodel boundary (§12.3).
      // Clamped on every event, even those not drawn, so a flick still meets
      // what is in its way.
      legal = this._clampDrag(plan, w.x - origin.x, w.y - origin.y, legal);
      if (!ghost && (legal.dx || legal.dy)) ghost = this._ghostBegin(d, keys, portKeys);
      if (ghost) {
        this._ghostTo(ghost, legal.dx, legal.dy);
        this._announce({ gesture: 'move', keys, ports: portKeys, dx: legal.dx, dy: legal.dy });
      }
    };
    const end = (ev) => {
      $(document).off('pointermove', move).off('pointerup pointercancel', end);
      if (ghost) { this._ghostEnd(ghost); this._announce({ gesture: 'end' }); }
      this._drag = null;
      // Cancelled is not dropped: nothing is written until the drop, so putting
      // it back is just drawing what the model still says.
      if (ev && ev.type === 'pointercancel') { this._render(); return; }
      const moved = legal.dx !== 0 || legal.dy !== 0;
      // (a) A press that never moved is a SELECTION, not a drag.
      if (!moved) {
        this._select(id, additive);
        this._showSelection(d);
        return;
      }
      // A drag moves things; it never re-parents. The clamp in `move` has
      // already made an illegal position unreachable, so there is nothing left
      // to judge here — and an element cannot have crossed into a submodel it
      // does not belong to. Changing an element's parent is cut-and-paste.
      d.commitDrag(movesAt(legal.dx, legal.dy), null);
      this._render();
    };
    $(document).on('pointermove', move).on('pointerup pointercancel', end);
  },

  /**
   * Ghosting (Robert, 2026-11-02): while elements are dragged nothing is
   * redrawn, which on a large model takes far longer than a pointer waits.
   * What the drag carries is found ONCE, when it starts, from the graph's
   * reverse lookups (`_index`, made with the drawing):
   *   - RIGID: what is dragged (a submodel with all it holds, or a whole
   *     selection), its labels and selection rings, the ports on a dragged
   *     boundary, and every arc whose points all move with it. Gathered into
   *     one group per layer, so a frame moves all of it with five transforms.
   *   - CUT: arcs with some points moving and some not. Only these are
   *     redrawn each frame, by the same geometry as the drawing.
   *   - The second order: a cut flow moves its valve, which rides on its
   *     middle, and with it the arcs at that valve. There is no third: nothing
   *     attaches to an influence or a role.
   * The drop redraws everything properly; until then a redraw asked for by
   * anything else is put off (`_render`).
   */
  _ghostBegin(d, keys, portKeys) {
    const idx = this._index || this._arcIndex(d.model());
    const derived = (k) => idx.host[k] != null;
    const movers = new Set(keys.filter((k) => !derived(k)).concat(portKeys));
    const portsOf = {};
    const ports = (a) => portsOf[a] || (portsOf[a] = d.portsFor(a).map((p) => p.key));
    const together = (a, moves) => {
      const arc = d.get(a);
      return moves(arc.from) && moves(arc.to) && ports(a).every((k) => movers.has(k));
    };
    const rigidFlow = (f) => together(f, (k) => movers.has(k));
    const moves = (k) => movers.has(k) || (derived(k) && rigidFlow(idx.host[k]));

    const touched = new Set();
    movers.forEach((k) => (idx.at[k] || []).forEach((a) => touched.add(a)));
    const valves = [];
    touched.forEach((a) => { const v = d.get(a).valve; if (v) valves.push(v); });
    valves.forEach((v) => (idx.at[v] || []).forEach((a) => touched.add(a)));

    const rigid = new Set(movers);
    const cut = [];
    touched.forEach((a) => { if (together(a, moves)) rigid.add(a); else cut.push(a); });
    valves.forEach((v) => { if (moves(v)) rigid.add(v); });
    const sliding = new Set(valves.filter((v) => !rigid.has(v)));

    // Where an end's box is at an offset: carried, riding on a flow whose
    // ends are carried, or where it was.
    const base = {};
    const box0 = (k) => base[k] || (base[k] = d.box(k));
    const boxAt = (k, dx, dy) => {
      const b = box0(k);
      if (rigid.has(k)) return Object.assign({}, b, { cx: b.cx + dx, cy: b.cy + dy });
      if (sliding.has(k)) {
        const f = d.get(idx.host[k]);
        const a = boxAt(f.from, dx, dy);
        const z = boxAt(f.to, dx, dy);
        return Object.assign({}, b, { cx: (a.cx + z.cx) / 2, cy: (a.cy + z.cy) / 2 });
      }
      return b;
    };

    // The drawing's own elements, sorted once.
    const wraps = [];
    const slid = [];
    this._LAYERS.forEach((name) => {
      const layer = this._layer[name];
      const wrap = this._el('g', { class: 'slx-ghost-carried' });
      Array.from(layer.children).forEach((el) => {
        const id = el.getAttribute('data-id') || el.getAttribute('data-label-for')
          || el.getAttribute('data-ring-for') || el.getAttribute('data-port')
          || el.getAttribute('data-held-for');
        if (!id) return;
        if (rigid.has(id)) wrap.appendChild(el);
        else if (sliding.has(id)) slid.push({ el, id });
      });
      layer.appendChild(wrap);
      wraps.push(wrap);
    });

    const g = { boxAt, box0, movers, wraps, slid, arcs: this._ghostArcs(d, cut), frame: null, dx: 0, dy: 0 };
    g.paint = () => this._ghostDraw(g);
    this._ghost = g;
    return g;
  },

  /** Ask for the ghost at an offset; drawn on the next frame, once however many ask. */
  _ghostTo(g, dx, dy) {
    g.dx = dx;
    g.dy = dy;
    this._ghostFrame(g);
  },

  /** Paint a ghost on the next frame — once, however many pointer events ask first. */
  _ghostFrame(g) {
    if (g.frame == null) g.frame = requestAnimationFrame(() => { g.frame = null; g.paint(); });
  },

  _ghostDraw(g) {
    const { dx, dy } = g;
    const t = `translate(${dx},${dy})`;
    g.wraps.forEach((w) => w.setAttribute('transform', t));
    g.slid.forEach((s) => {
      const b0 = g.box0(s.id);
      const b = g.boxAt(s.id, dx, dy);
      s.el.setAttribute('transform', `translate(${b.cx - b0.cx},${b.cy - b0.cy})`);
    });
    this._ghostArcsDraw(g.arcs, (k) => g.boxAt(k, dx, dy),
      (p) => (g.movers.has(p.port) ? { x: p.x + dx, y: p.y + dy } : p));
  },

  /** Ghosted bend: this arc alone is redrawn, at `_bowDrag.bow`. */
  _ghostBend(d, id) {
    return this._ghostStill(d, [id], () => {}, null, () => this._bowDrag.bow);
  },

  /** Ghosted port drag: the handle, and the arcs passing through it, at `_portDrag`. */
  _ghostPort(d, port) {
    const handle = this._layer.overlay.querySelector('[data-port="' + port.key + '"]');
    return this._ghostStill(d, port.arcs || [], () => {
      const q = this._portDrag[port.key];
      if (handle) this._movePort(handle, q.x, q.y);
    }, (p) => (p.port === port.key ? this._portDrag[port.key] : p));
  },

  /**
   * Follow a gesture another view of this model is making (Robert,
   * 2026-11-11): what it announces (`_announce`, sienna's
   * `userData.announce`) is drawn here by the same ghost it draws there, so
   * every view moves together, mid-drag. Nothing is written until the drop,
   * which this view then hears as any change and redraws from — once: on
   * 'end' the redraw is only asked for (`_renderSoon`), and the drop's write
   * comes in the same task, before it runs. A drag cancelled writes nothing,
   * and the redraw puts the drawing back. While following, this view's own
   * gestures wait (`_drag` and the rest are set, as for its own), and a
   * gesture of its own already in progress is not interrupted.
   */
  _follow(msg) {
    const f = this._following;
    if (msg.gesture === 'end') {
      if (!f) return;
      this._following = null;
      if (f.ghost) this._ghostEnd(f.ghost);
      this._drag = this._portDrag = this._bowDrag = this._labelDrag = null;
      this._renderSoon();
      return;
    }
    if (!f && (this._ghost || this._drag || this._portDrag || this._bowDrag || this._labelDrag)) return;
    const d = this._diagram();
    if (!d) return;
    if (!f) this._following = { gesture: msg.gesture, ghost: null };
    const g = this._following;
    switch (msg.gesture) {
      case 'move':
        this._drag = { id: null, moves: null };
        if (!g.ghost) g.ghost = this._ghostBegin(d, msg.keys, msg.ports);
        this._ghostTo(g.ghost, msg.dx, msg.dy);
        break;
      case 'resize':
        this._drag = { id: msg.id, moves: msg.moves };
        if (!g.ghost) g.ghost = this._ghostResize(d, msg.id, msg.ports);
        this._ghostFrame(g.ghost);
        break;
      case 'bend':
        this._bowDrag = { id: msg.id, bow: msg.bow };
        if (!g.ghost) g.ghost = this._ghostBend(d, msg.id);
        this._ghostFrame(g.ghost);
        break;
      case 'port': {
        this._portDrag = { [msg.key]: msg.at };
        if (!g.ghost) {
          const port = d.allPorts().find((p) => p.key === msg.key);
          if (port) g.ghost = this._ghostPort(d, port);
        }
        if (g.ghost) this._ghostFrame(g.ghost);
        break;
      }
      case 'label':
        this._labelDrag = { id: msg.id, off: msg.off };
        this._labelTo(msg.id, msg.off);
        break;
      default:
    }
  },

  /**
   * A ghost for a gesture that moves no glyph — a port, or an arc's bend: the
   * arcs it changes are redrawn each frame, after `paint` has moved whatever
   * else it moves. Ends stay where they are; `portOf` and `bowOf` say what
   * the gesture changes (see `_ghostArcsDraw`).
   */
  _ghostStill(d, arcIds, paint, portOf, bowOf) {
    const boxes = {};
    const boxOf = (k) => boxes[k] || (boxes[k] = Sienna.Diagram.memo(() => d.box(k)));
    const arcs = this._ghostArcs(d, arcIds);
    const g = { frame: null };
    g.paint = () => {
      paint();
      this._ghostArcsDraw(arcs, boxOf, portOf || ((p) => p), bowOf);
    };
    this._ghost = g;
    return g;
  },

  /**
   * A ghost for resizing a submodel: its box is redrawn in place (in the
   * same spot in its layer, so what it holds stays on top), the handles of
   * the ports on its boundary moved, and the arcs at it or through those
   * ports redrawn — all from the preview in `_drag.moves`.
   */
  _ghostResize(d, id, portKeys) {
    const moving = new Set(portKeys);
    const arcIds = new Set((this._index && this._index.at[id]) || []);
    if (moving.size) {
      Sienna.Diagram.memo(() => d.allPorts()).forEach((p) => {
        if (moving.has(p.key)) p.arcs.forEach((a) => arcIds.add(a));
      });
    }
    const arcs = this._ghostArcs(d, Array.from(arcIds));
    const handles = portKeys.map((k) => this._layer.overlay.querySelector('[data-port="' + k + '"]'));
    const boxes = {};
    const sub = d.get(id);
    const g = { frame: null };
    g.paint = () => {
      const moves = (this._drag && this._drag.moves) || {};
      // The box itself, redrawn where it was.
      const old = this._layer.bodies.querySelector('[data-id="' + id + '"]');
      const next = old ? old.nextSibling : null;
      if (old) old.remove();
      const label = this._layer.labels.querySelector('[data-label-for="' + id + '"]');
      if (label) label.remove();
      this._renderSubmodel(d, id, sub);
      if (next) this._layer.bodies.insertBefore(this._layer.bodies.lastChild, next);
      const ring = this._layer.overlay.querySelector('[data-ring-for="' + id + '"]');
      if (ring) {
        const b = d.box(id, moves);
        ring.setAttribute('x', b.cx - b.w / 2 - 4); ring.setAttribute('y', b.cy - b.h / 2 - 4);
        ring.setAttribute('width', b.w + 8); ring.setAttribute('height', b.h + 8);
      }
      portKeys.forEach((k, i) => {
        const q = moves[k];
        if (q && handles[i]) this._movePort(handles[i], q.x, q.y);
      });
      this._ghostArcsDraw(arcs,
        (k) => (k === id ? d.box(id, moves) : boxes[k] || (boxes[k] = Sienna.Diagram.memo(() => d.box(k)))),
        (p) => moves[p.port] || p);
    };
    this._ghost = g;
    return g;
  },

  /**
   * Ghosting for arcs: each one's drawn paths (and hit strips) hidden, and a
   * path per segment of its own laid where the arcs are, to be redrawn by
   * `_ghostArcsDraw` from wherever its ends and ports are meanwhile. Its label,
   * if it has one, is the drawing's own, moved.
   */
  _ghostArcs(d, ids) {
    const layer = this._el('g', { class: 'slx-ghost', style: 'pointer-events:none' });
    this._layer.arcs.appendChild(layer);
    return ids.map((a) => {
      const arc = d.get(a);
      // One hidden as unreadable (`_applyInfluences`) stays hidden while it moves.
      let unread = false;
      this._layer.arcs.querySelectorAll('[data-id="' + a + '"]').forEach((el) => {
        el.style.display = 'none';
        if (el.style.visibility === 'hidden') unread = true;
      });
      const chain = d.arcPoints(a);
      const mid = chain.slice(1, -1);
      const seg = this._segments(d, a, arc, chain);
      const ks = seg.scales;
      const marker = this._markerFor(arc.type, ks[Math.max(0, seg.lastShown)]);
      const cls = 'slx-arc slx-arc-' + arc.type + (d.portsFor(a).length ? ' slx-arc-split' : '')
        + (this._sel.indexOf(a) >= 0 ? ' slx-arc-selected' : '');
      const paths = [];
      for (let i = 0; i <= mid.length; i++) {
        const path = this._scaled(this._el('path', { class: cls, 'data-ghost-for': a, 'data-segment': i }), ks[i] || 1);
        if (unread) path.style.visibility = 'hidden';
        if (i === seg.lastShown) path.setAttribute('marker-end', 'url(#' + marker + ')');
        layer.appendChild(path);
        paths.push(path);
      }
      return {
        id: a, arc, mid, paths, seg, bow: this._bowFor(d, a, arc),
        label: this._layer.labels.querySelector('[data-label-for="' + a + '"]'),
        off: d.labelOffset(a) || { dx: 0, dy: 0 },
      };
    });
  },

  /**
   * Redraw ghosted arcs: `boxOf(id)` is where an end's glyph is now,
   * `portOf(p)` where a port is (p as it was: {x, y, port}), `bowOf(c)`, if
   * given, an arc's bend.
   */
  _ghostArcsDraw(arcs, boxOf, portOf, bowOf) {
    arcs.forEach((c) => {
      const a = boxOf(c.arc.from);
      const z = boxOf(c.arc.to);
      const raw = [{ x: a.cx, y: a.cy }].concat(
        c.mid.map((p) => { const q = portOf(p); return { x: q.x, y: q.y }; }),
        [{ x: z.cx, y: z.cy }]);
      const bow = bowOf ? bowOf(c) : c.bow;
      const kz = c.seg.scales[Math.max(0, c.seg.lastShown)];
      const pts = this._trimChain(c.arc, raw, a, z, kz);
      this._segmentPaths(c.arc, pts, bow, a, z, kz).forEach((dAttr, i) => {
        if (c.paths[i]) c.paths[i].setAttribute('d', c.seg.hidden[i] ? '' : dAttr || '');
      });
      if (c.label) {
        const at = this._arcLabelAt(pts, bow);
        c.label.setAttribute('x', at.x + (c.off.dx || 0));
        c.label.setAttribute('y', at.y + (c.off.dy || 0));
      }
    });
  },

  /** The drag is over: stop drawing it. The caller redraws, from the model. */
  _ghostEnd(g) {
    if (g.frame != null) cancelAnimationFrame(g.frame);
    if (this._ghost === g) this._ghost = null;
  },

  /**
   * The submodel a dropped point lands in: the DEEPEST one containing it, so
   * nesting resolves inward. `exclude` keeps an element from being dropped into
   * itself or its own contents.
   */
  /**
   * Stop a drag at the submodel boundary — §12.3 PREVENTIVE geometry.
   *
   * Simile refuses to let an element leave its parent: the drag simply stops
   * when it reaches the boundary (confirmed against Simile itself, 2026-08-09).
   * So parentage is never changed by dragging, in either direction — moving an
   * element between submodels is a cut-and-paste, not a drag.
   *
   * Clamping beats refusing-on-drop: the user sees the limit as they meet it,
   * rather than making a whole gesture that is then thrown away. Each axis is
   * clamped independently so the element SLIDES along a boundary it is pressed
   * against, instead of freezing whenever a diagonal move is partly illegal.
   *
   * Two constraints, and the second is deliberately forgiving:
   *   - an element must stay within its parent's box, _MARGIN inside it;
   *   - it must not move INTO a submodel it does not belong to, nor within
   *     _MARGIN of one — but only if it
   *     was clear of that submodel to begin with. An element already overlapping
   *     one (a valve stranded by a boundary-crossing flow, a model built before
   *     this rule) must stay draggable, or it could never be tidied up.
   */
  _clampDrag(plan, dx, dy, prev) {
    const hits = (a, b) => a.l < b.r && a.r > b.l && a.t < b.bo && a.bo > b.t;
    const shift = (b, ddx, ddy) => ({ l: b.l + ddx, r: b.r + ddx, t: b.t + ddy, bo: b.bo + ddy });
    plan.forEach((pl) => {
      const b = pl.box;
      // (a) stay inside the parent — an exact interval, so clamp rather than veto.
      const p = pl.within;
      if (p) {
        dx = Math.min(Math.max(dx, p.l - b.l), p.r - b.r);
        dy = Math.min(Math.max(dy, p.t - b.t), p.bo - b.bo);
        if (p.r - b.r < p.l - b.l) dx = 0;   // wider than its parent: do not fight
        if (p.bo - b.bo < p.t - b.t) dy = 0;
      }
      // (b) do not enter a stranger. Per axis, so sliding past still works.
      if (!pl.walls.length) return;
      const blocked = (ddx, ddy) => {
        const m = shift(b, ddx, ddy);
        return pl.walls.some((w) => hits(m, w));
      };
      // Fall back to the last offset known to be legal, NOT to zero. Two
      // reasons. Zero would snap the element back to where the drag started
      // the moment both axes were blocked, when what the user expects is for
      // it to rest against the boundary. And because each event is computed
      // from the drag's origin rather than from the previous event, a fast
      // flick would otherwise sample only positions beyond an obstacle and
      // sail through it — the end state stays legal either way, but the
      // element visibly jumps the boundary instead of stopping at it.
      if (blocked(dx, dy)) {
        if (!blocked(dx, prev.dy)) dy = prev.dy;
        else if (!blocked(prev.dx, dy)) dx = prev.dx;
        else { dx = prev.dx; dy = prev.dy; }
      }
    });
    return { dx, dy };
  },

  /**
   * What `_clampDrag` holds each primary to, worked out once when the drag
   * starts: none of it changes while the drag is live, and on a large model
   * finding it costs far more than testing against it.
   */
  _clampPlan(d, primaries, start) {
    const rect = (b) => ({ l: b.cx - b.w / 2, r: b.cx + b.w / 2, t: b.cy - b.h / 2, bo: b.cy + b.h / 2 });
    const hits = (a, b) => a.l < b.r && a.r > b.l && a.t < b.bo && a.bo > b.t;
    return primaries.filter((id) => start[id]).map((id) => {
      // The margin is drawn at the element's scale, like everything else.
      const M = this._MARGIN * d.scaleOf(id);
      const m = (gap) => Math.min(M, Math.max(gap, 0));
      const b = rect(d.box(id));
      const parent = d.parentOf(id);
      let within = null;
      if (parent && !start[parent]) {
        // _MARGIN inside it, or the gap there already is, if less.
        const p0 = rect(d.box(parent));
        within = { l: p0.l + m(b.l - p0.l), r: p0.r - m(p0.r - b.r),
          t: p0.t + m(b.t - p0.t), bo: p0.bo - m(p0.bo - b.bo) };
      }
      const up = d.ancestorsOf(id);
      const down = id.indexOf('submodel') === 0 ? d.descendantsOf(id) : [];
      const walls = d.ids('submodels').filter((sid) => {
        if (sid === id || start[sid]) return false;                 // itself, or moving too
        if (up.indexOf(sid) >= 0) return false;                     // own ancestor: expected
        if (down.indexOf(sid) >= 0) return false;                   // own content
        return !hits(b, rect(d.box(sid)));                          // already inside: leave alone
      }).map((sid) => {
        // Each kept _MARGIN away, or the gap there already is, if less.
        const k = rect(d.box(sid));
        const g = m(Math.max(k.l - b.r, b.l - k.r, k.t - b.bo, b.t - k.bo));
        return { l: k.l - g, r: k.r + g, t: k.t - g, bo: k.bo + g };
      });
      return { box: b, within, walls };
    });
  },

  _dropTargetAt(d, pt, exclude) {
    let best = null;
    let bestDepth = -1;
    d.ids('submodels').forEach((sid) => {
      if (sid === exclude || d.ancestorsOf(sid).indexOf(exclude) >= 0) return;
      const b = d.box(sid, this._drag && this._drag.moves);
      if (pt.x < b.cx - b.w / 2 || pt.x > b.cx + b.w / 2) return;
      if (pt.y < b.cy - b.h / 2 || pt.y > b.cy + b.h / 2) return;
      const depth = d.ancestorsOf(sid).length;
      if (depth > bestDepth) { best = sid; bestDepth = depth; }
    });
    return best;
  },

  /**
   * Rename in place. An HTML input floated over the glyph, NOT a browser
   * prompt: a modal dialog blocks the page, and the label needs validating
   * against the schema's naming rule as it is typed (§14 — no spaces).
   */
  _editLabel(d, id) {
    const el = d.get(id);
    if (!el || (id.indexOf('arc') === 0 && !d.arcType(el.type).has_label)) return;
    // Position over the LABEL where it actually sits — which may have been
    // dragged away from its glyph — falling back to the glyph when there is no
    // label drawn. Taken from the rendered node rather than recomputing the
    // world->screen transform, so it cannot drift out of step with pan/zoom or
    // the palette's height.
    const g = this.element[0].querySelector(`[data-label-for="${id}"]`)
      || this.element[0].querySelector(`[data-id="${id}"]`);
    const host = this.element[0].getBoundingClientRect();
    const gr = g ? g.getBoundingClientRect() : null;
    const left = (gr ? gr.left + gr.width / 2 - host.left : 20) - 50;
    const top = (gr ? gr.top + gr.height / 2 - host.top : 20) - 10;

    this.element.find('.slx-label-edit').remove();
    const input = $('<input class="slx-label-edit" type="text">')
      // Empty label? Offer the id, so a label that was deleted can be revived
      // by double-clicking the glyph and pressing Enter.
      .val(el.label || id)
      .css({ left, top })
      .appendTo(this.element);

    // What is wrong with the name as typed, or null. The name is also the
    // equation name, so the naming rule is imposed rather than repaired: a
    // space is refused, not quietly turned into an underscore, and the box
    // says so as it is typed — not only after Enter has thrown the name away.
    const problem = (text) => {
      try {
        d.checkLabel(text);
        d.checkSiblingName(id, text);
        return null;
      } catch (err) {
        // The commonest refusal by far is a space, from habit or from older
        // Simile; say what to type instead.
        const fix = /\s/.test(text) ? text.replace(/\s+/g, '_') : null;
        return err.message + (fix && !problemOf(fix) ? ' Try "' + fix + '".' : '');
      }
    };
    const problemOf = (text) => {
      try { d.checkLabel(text); d.checkSiblingName(id, text); return false; } catch (e) { return true; }
    };
    const showProblem = () => {
      const text = String(input.val() || '').trim();
      const why = text && text !== el.label ? problem(text) : null;
      input.toggleClass('slx-label-edit--bad', !!why).attr('title', why || null);
    };

    let live = false;
    // `insist`: Enter on a refused name keeps the box open to be put right.
    // Leaving it any other way (a press elsewhere, focus going) cannot wait,
    // so the old name stays and the reason is shown.
    const commit = (save, insist) => {
      if (!input.parent().length) return;
      const text = String(input.val() || '').trim();
      const why = save && text !== el.label ? problem(text) : null;
      if (why && insist) {
        this._flash(why);
        input[0].focus({ preventScroll: true });
        return;
      }
      input.remove();
      this.element[0].removeEventListener('pointerdown', pressElsewhere, true);
      if (!save) return;
      if (why) this._flash(why);
      else {
        try {
          d.setLabel(id, text);
        } catch (err) {
          this._flash(err.message);               // the schema refused the name
        }
      }
      this._render();
    };
    input.on('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') commit(true, true);
      else if (e.key === 'Escape') commit(false);
    });
    input.on('input', showProblem);
    // Only honour a blur once the field has actually held focus: the mouseup of
    // the very click that created the element would otherwise blur it away
    // before the user can type.
    input.on('focus', () => { live = true; });
    input.on('blur', () => { if (live) commit(true); });
    // A press anywhere else in the diagram is Enter too. Blur does not cover
    // it: pressing a glyph to drag it cancels the press's default, so focus
    // never leaves the field, and dragging a just-placed stock left its name
    // box floating where the stock had been. Capturing, so the name is taken
    // before the press starts whatever it starts.
    const pressElsewhere = (e) => { if (e.target !== input[0]) commit(true); };
    this.element[0].addEventListener('pointerdown', pressElsewhere, true);
    // preventScroll matters: this element is the panel's scrollable content, so
    // focusing a field near the edge would otherwise scroll the whole diagram.
    setTimeout(() => {
      if (!input.parent().length) return;
      input[0].focus({ preventScroll: true });
      input[0].select();
    }, 0);
  },

  /** Transient message — used for a rule the schema refused. */
  _flash(text) {
    const note = $('<div class="slx-flash">').text(text).appendTo(this.element);
    setTimeout(() => note.fadeOut(200, () => note.remove()), 2200);
  },

  /**
   * (a) Selection. A plain click replaces the selection; shift/ctrl/cmd adds to
   * or removes from it. Selection is the hook everything else hangs off — a
   * properties panel, dragging several elements at once, and later deletion.
   */
  _select(id, additive) {
    if (!additive) {
      this._sel = id ? [id] : [];
      return;
    }
    if (!id) return;
    const i = this._sel.indexOf(id);
    if (i >= 0) this._sel.splice(i, 1);
    else this._sel.push(id);
  },

  /**
   * (3) The whole-model pass. Reports, never blocks — it catches states reached
   * by routes the preventive checks do not sit on: a submodel capture, an
   * import, or a kind changed under contents that were legal before (§12.5's
   * non-monotonicity).
   *
   * Two passes, deliberately kept apart and merely concatenated here: the graph
   * rules from the schema (`Sienna.grammar`) and the equations against the
   * diagram (`Sienna.equationCheck`). Neither knows about the other, and the
   * user has no reason to care which found what — one report, graph breaches
   * first because they are the structural ones.
   */
  _validate() {
    const d = this._diagram();
    if (!d) return;
    const found = Sienna.grammar.validate(d).concat(
      Sienna.equationCheck ? Sienna.equationCheck.audit(d) : []
    );
    if (!found.length) { this._flash('No problems found'); return; }
    this._sel = found.map((v) => v.id).filter((id, i, a) => a.indexOf(id) === i);
    this._render();
    this._flash(`${found.length} problem${found.length > 1 ? 's' : ''}: ${found[0].label} — ${found[0].message}`);
  },

  /**
   * Delete what is selected, with everything the schema says must go with it —
   * a submodel's contents, an element's arcs, a flow's valve, a cloud that has
   * just lost its last flow. One action, so one undo step, however wide the
   * cascade; the count is reported since a delete can reach much further than
   * what was selected.
   */
  _deleteSelection() {
    const d = this._diagram();
    if (!d || !this._sel.length) return;
    const asked = this._sel.length;
    const gone = d.remove(this._sel);
    this._sel = [];
    this._render();
    if (gone.length > asked) {
      this._flash(`Deleted ${gone.length} elements (${asked} selected, ${gone.length - asked} attached)`);
    }
  },

  /**
   * Arrange the whole diagram (src/arrange.js), the selection fixed: one
   * undo step. Resolves to the number of elements moved.
   */
  arrange() {
    const d = this._diagram();
    if (!d || !Sienna.arrange) return Promise.resolve(0);
    const fixed = this._sel.filter((id) => d.get(id));
    this._flash('Arranging…');
    return Sienna.arrange.plan(d, { fixed }).then((plan) => {
      const n = Object.keys(plan.moves).length;
      if (d.arrange(plan)) {
        this._fit(true);
        this._flash(`Arranged: ${n} moved${fixed.length ? ', ' + fixed.length + ' selected kept in place' : ''}`);
      } else this._flash('Already arranged');
      return n;
    }, (e) => { this._flash('Could not arrange: ' + (e && e.message || e)); return 0; });
  },

  /**
   * Ungroup the selected submodels: dissolve the box, keep the contents. The
   * counterpart to deleting one, which takes the contents with it.
   *
   * The promoted contents are left SELECTED — they are what the user still has
   * in hand, and the box they were selected inside no longer exists. Anything
   * that had to go with the box (an arc attached to the box itself) is
   * reported, as a delete's cascade is, since it is more than was asked for.
   * A breach of containment created by the promotion is reported too, never
   * refused, in the manner of submodel capture (§12.5).
   */
  _ungroupSelection() {
    const d = this._diagram();
    if (!d) return;
    const boxes = this._sel.filter((id) => id.indexOf('submodel') === 0 && d.get(id));
    if (!boxes.length) { this._flash('Select a submodel to ungroup'); return; }

    const { promoted, removed } = d.ungroup(boxes);
    this._sel = promoted.filter((id) => d.get(id));
    this._render();

    const extra = removed.length - boxes.length;
    if (extra > 0) {
      this._flash(`Ungrouped, keeping ${promoted.length} — ${extra} attached element${extra > 1 ? 's' : ''} went with the box`);
      return;
    }
    const bad = Sienna.grammar.validate(d).filter((v) => promoted.indexOf(v.id) >= 0);
    if (bad.length) this._flash(`${bad[0].message} (${bad.length} to fix)`);
  },

  /**
   * (c) The element's own settings dialog, built from the schema's field model
   * for its type (see src/dialog.js). It writes through the model layer, so the
   * widget re-renders from the resulting userData change like any other edit.
   *
   * Over the diagram, inside its panel — but a diagram embedded in a page has
   * no panel and is often too short to hold the dialog, so there it goes over
   * the whole window instead.
   */
  _openDialog(d, id) {
    // Two routes reach here for one double-click: the second press, and the
    // browser's own `dblclick` after it. And no dialog with a tool armed.
    if (this._tool || this.element[0].querySelector('.slx-dlg')
        || document.querySelector('body > .slx-dlg-backdrop')) return;
    this._select(id, false);
    this._render();
    const host = this._panel().length ? this.element : $('body');
    if (Sienna.propertyDialog) Sienna.propertyDialog(d, id, host);
  },

  /** Model properties (`Sienna.modelDialog`), over the diagram as an element's dialog is. */
  _openModelDialog() {
    const d = this._diagram();
    if (!d || this.element[0].querySelector('.slx-dlg')
        || document.querySelector('body > .slx-dlg-backdrop')) return;
    const host = this._panel().length ? this.element : $('body');
    if (Sienna.modelDialog) Sienna.modelDialog(d, host);
  },

  /**
   * Our own double-click detection, keyed on the element ID rather than the DOM
   * node. The native `dblclick` cannot be relied on alone: a gesture that
   * changes the model ends in a re-render that REPLACES the SVG element, so the
   * browser sees two clicks on two different nodes and never pairs them. A
   * plain click no longer redraws (`_showSelection`), so it usually does pair
   * them, at the user's own double-click speed, and is heard too.
   */
  _isDoubleClick(id, e) {
    // When the press HAPPENED, not when it got here: a press waits for
    // whatever is running, and on a large model what ran was a redraw long
    // enough to put every second click outside the window (nkometou).
    const now = e && e.timeStamp ? e.timeStamp : performance.now();
    const prev = this._lastClick;
    this._lastClick = { id, t: now };
    return !!(prev && prev.id === id && now - prev.t < 450);
  },

  /** Nearest point on a rectangle's perimeter — a port lives ON its boundary. */
  _ontoRect(p, rect) {
    const x1 = rect.cx - rect.w / 2, x2 = rect.cx + rect.w / 2;
    const y1 = rect.cy - rect.h / 2, y2 = rect.cy + rect.h / 2;
    const x = Math.min(x2, Math.max(x1, p.x));
    const y = Math.min(y2, Math.max(y1, p.y));
    // Snap to whichever edge is closest.
    const d4 = [x - x1, x2 - x, y - y1, y2 - y];
    const m = Math.min.apply(null, d4);
    if (m === d4[0]) return { x: x1, y };
    if (m === d4[1]) return { x: x2, y };
    if (m === d4[2]) return { x, y: y1 };
    return { x, y: y2 };
  },

  /**
   * An influence, drawn as an ARC OF A CIRCLE **through the two node centres**,
   * then trimmed where it crosses each glyph. Defining the circle by the
   * centres is what makes the arrow appear to come from the node rather than
   * from an arbitrary point on its rim. (Simile does not do this; we take the
   * chance to correct it.)
   *
   * For chord c and SIGNED sagitta h, radius = (c² / 4 + h²) / 2|h|. The sign
   * of h chooses the side, so a negative bow bends the other way.
   *
   * Trimming walks the arc rather than solving circle-against-glyph
   * analytically: glyphs are rects, circles, clouds and bow-ties, and a walk is
   * exact enough at these sizes while working for all of them.
   */
  _arcPath(a, z, boxA, boxZ, bow, head) {
    const dx = z.x - a.x;
    const dy = z.y - a.y;
    const c = Math.hypot(dx, dy);
    if (c < 1) return null;

    const h = c * Math.max(-this._MAX_BOW, Math.min(this._MAX_BOW, bow));
    if (Math.abs(h) < 0.5) return this._straightTrim(a, z, boxA, boxZ, head);

    const sgn = h < 0 ? -1 : 1;
    const r = (c * c / 4 + h * h) / (2 * Math.abs(h));
    const nx = -dy / c;
    const ny = dx / c;
    const cx = (a.x + z.x) / 2 - nx * sgn * (r - Math.abs(h));
    const cy = (a.y + z.y) / 2 - ny * sgn * (r - Math.abs(h));

    const a1 = Math.atan2(a.y - cy, a.x - cx);
    const a2 = Math.atan2(z.y - cy, z.x - cx);
    let delta = a2 - a1;
    while (delta > Math.PI) delta -= 2 * Math.PI;
    while (delta < -Math.PI) delta += 2 * Math.PI;

    const at = (t) => ({
      x: cx + r * Math.cos(a1 + delta * t),
      y: cy + r * Math.sin(a1 + delta * t),
    });

    const STEPS = 240;
    let t0 = 0;
    if (boxA) while (t0 < 1 && this._insideBox(boxA, at(t0))) t0 += 1 / STEPS;
    let t1 = 1;
    if (boxZ) while (t1 > t0 && this._insideBox(boxZ, at(t1))) t1 -= 1 / STEPS;
    if (head) {
      const arcLen = Math.abs(delta) * r;
      if (arcLen > 0) t1 -= head / arcLen;
    }
    if (t1 <= t0) return null;

    const p0 = at(t0);
    const p1 = at(t1);
    return { d: `M${p0.x},${p0.y} A${r},${r} 0 0,${delta > 0 ? 1 : 0} ${p1.x},${p1.y}`, from: p0, to: p1 };
  },

  /** The straight case of the above, used when the bow is ~0. */
  _straightTrim(a, z, boxA, boxZ, head) {
    const p0 = boxA ? this._edge(boxA, z) : a;
    let p1 = boxZ ? this._edge(boxZ, a) : z;
    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    const len = Math.hypot(dx, dy);
    if (head && len > head) p1 = { x: p1.x - (dx / len) * head, y: p1.y - (dy / len) * head };
    return { d: `M${p0.x},${p0.y} L${p1.x},${p1.y}`, from: p0, to: p1 };
  },

  /** Is a point within a glyph's own shape? */
  _insideBox(b, p) {
    const dx = p.x - b.cx;
    const dy = p.y - b.cy;
    if (b.shape === 'rect') return Math.abs(dx) <= b.w / 2 && Math.abs(dy) <= b.h / 2;
    const r = Math.max(b.w, b.h) / 2;
    return dx * dx + dy * dy <= r * r;
  },

  /** An arc's curvature: a live drag, else the stored value, else the default. */
  _bowOf(d, id) {
    if (this._bowDrag && this._bowDrag.id === id) return this._bowDrag.bow;
    const stored = d.arcBow(id);
    return stored == null ? this.options.bowFraction : stored;
  },


  /**
   * Frame the content (world coords; the view transform does the work). Re-runs
   * whenever the panel is resized — but stops as soon as the user pans or zooms,
   * since after that the view is theirs, not ours. `force` is the view bar's
   * "fit" command: asking for it explicitly overrides that, and leaves the view
   * flagged as the user's, so the next resize does not silently re-fit.
   */
  /**
   * The panel changed size. Normally that just re-frames a view the user has
   * not touched (`_fit`), but a panel small enough to be a THUMBNAIL is a
   * different job: whatever the user was zoomed into, what a miniature has to
   * show is the whole model, or it is not a picture of anything.
   *
   * So entering thumbnail size forces a fit and puts the user's view aside;
   * leaving it hands the view back exactly as it was. The panel's own rule
   * decides when that is (`slx-panel--thumb`), so the two cannot disagree about
   * where the threshold is.
   */
  _onResize() {
    this._viewSize = null;                   // the view's extent, for the influences
    this._applyInfluences();
    const thumb = this._panel().hasClass('slx-panel--thumb');
    const crossed = thumb !== !!this._thumb;
    this._thumb = thumb;

    if (thumb) {
      // A thumbnail always shows the whole model: it is a picture of what this
      // panel holds, and a picture of the corner someone was zoomed into is a
      // picture of nothing. The view they had is put aside on the way in.
      if (crossed) {
        this._preThumb = { view: Object.assign({}, this._view), userView: !!this._userView };
      }
      this._userView = false;
      this._fit();
      return;
    }

    // On the way out, hand back a view the user CHOSE — panned or zoomed to
    // deliberately. A view they never chose is not worth restoring and is
    // actively wrong here, because it was framed for a panel of a different
    // size; the right answer at any size is to fit. Restoring it regardless is
    // what left an opened-up thumbnail still drawn at thumbnail scale.
    const kept = this._preThumb;
    this._preThumb = null;
    if (crossed && kept && kept.userView) {
      this._view = kept.view;
      this._userView = true;
      this._applyView();
      return;
    }
    if (crossed) this._userView = false;
    this._fit();
  },

  _fit(force) {
    if (this._userView && !force) return;
    const box = this._root.getBBox ? this._root.getBBox() : null;
    if (!box || !box.width) return;
    const r = this._svg.getBoundingClientRect();
    if (!r.width) return;
    const pad = this.options.padding;
    // Scale up to fill the panel, but only so far: a two-node model blown up
    // to full screen looks absurd. Then CENTRE — with that cap in play, framing
    // from the top-left corner leaves a small model stranded up there.
    const k = Math.min(this.options.maxFitScale, (r.width - pad * 2) / box.width, (r.height - pad * 2) / box.height);
    if (!this._centreContent(k)) return;
    if (force) this._userView = true;
    this._applyView();
  },

  // ---- small SVG helpers ----------------------------------------------

  /** Mark an element as drawn at scale `k` (styles.css multiplies its lines and text by --k). */
  _scaled(el, k) {
    if (k !== 1) el.style.setProperty('--k', k);
    return el;
  },

  _el(name, attrs) {
    const n = document.createElementNS('http://www.w3.org/2000/svg', name);
    Object.keys(attrs || {}).forEach((k) => n.setAttribute(k, attrs[k]));
    return n;
  },

  _text(x, y, str, cls) {
    const t = this._el('text', { x, y, class: cls });
    t.textContent = str;
    return t;
  },

  /**
   * An arrowhead anchored at its BASE (refX 0), not its tip. The line is then
   * shortened by the head's length (see ARROW_LEN), so the stroke stops where
   * the triangle begins. With the line running all the way to the tip instead,
   * its flat cap is wider than the triangle's apex and pokes out either side —
   * the blunt-tipped arrow this avoids.
   */
  _marker(id, path, w, h) {
    const m = this._el('marker', {
      id, markerWidth: w, markerHeight: h * 2, refX: 0, refY: h,
      orient: 'auto', markerUnits: 'userSpaceOnUse',
    });
    m.appendChild(this._el('path', { d: path }));
    return m;
  },

  _cloudPath(b) {
    const { cx, cy, w, h } = b;
    const r = h / 2;
    return `M${cx - w / 2},${cy + r * 0.4}
            a${r * 0.7},${r * 0.7} 0 0 1 ${r * 0.2},-${r}
            a${r * 0.8},${r * 0.8} 0 0 1 ${r * 1.4},-${r * 0.4}
            a${r * 0.8},${r * 0.8} 0 0 1 ${r * 1.5},${r * 0.5}
            a${r * 0.7},${r * 0.7} 0 0 1 ${r * 0.1},${r * 0.9} z`.replace(/\s+/g, ' ');
  },

  _destroy() {
    if (this._ro) this._ro.disconnect();
    if (this._unsub) this._unsub();
    this.element.removeClass('slx-diagram').empty();
  },
});

window.Sienna.widgetRegistry._loaded('diagram', 'diagram');

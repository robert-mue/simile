#!/usr/bin/env python3
"""Convert a Stella model (.stmx, XMILE) into a Simile model spec (.json).

    python3 tools/stella/stmx2json.py model.stmx [-o model.json]

First written for MacroLab Lite (models_from_others/macroeconomics/MacroLab,
Robert, 2026-12-18); what it handles is what that model uses.

What it reads (XMILE 1.0 with isee's extensions):

  sim_specs   start, stop, dt (`reciprocal="true"`: dt is 1/value). Euler only.
  variables   stock (eqn = initial value; inflow, outflow; non_negative), flow
              (eqn = rate; non_negative = a uniflow), aux (eqn; a gf, a graphical
              function, makes it `interpolate`), module (a single submodel; its
              connect lines give its inputs their values). Groups (Stella's
              sectors) are drawing only: left out.
  views       the stock_flow view of each model: positions (x, y the top left
              where a width is given, else the centre), a flow's points (its
              clouds), the first graph with variables as the default display.

Names: Stella's, lower case, every run of spaces or other characters made `_`,
`∆` "delta", `&` "and", `:` "to", `+` "plus"; a stock's first letter a capital
(one style across the gallery, as the Vensim converter does). A module's
contents are a single submodel named after the module.

Functions:
  SMTH1(x, T[, init])   a stock `<owner>_smoothed`, flow (x - it)/T, starting at
                        init, else at x (the Vensim converter's way: the engine's
                        own smoothing does not build)
  TREND(x, T[, i0])     a stock `<owner>_average` as SMTH1 of x, starting at
                        x/(1+i0*T); the value (x - average)/(average*T), Stella's
  INIT(x)               a stock `<x>_initial` with no flows, starting at x
  STEP(h, t)            if time() >= t then h else 0
  PULSE(v, t[, every])  v/DT for one step at t (and every `every` after, if > 0)
  SINWAVE(a, p)         a*sin(2*pi*time()/p)
  MIN, MAX, ABS         min, max, abs
  a // b                Stella's safe division (0 where b is 0), NOT Simile's
                        `//`, integer division: if b == 0 then 0 else a/b
  TIME, DT, STARTTIME, STOPTIME   time(), and the run's numbers

A uniflow's rate is max(0, rate). A non-negative stock is not limited
(Simile has no such thing): listed in the model's comment, as are units.

Prints what it could not convert, and exits 1 if anything.
"""
import argparse, json, math, os, re, sys
import xml.etree.ElementTree as ET

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'python'))
from simile_build import Model

NS = {'x': 'http://docs.oasis-open.org/xmile/ns/XMILE/v1.0', 'isee': 'http://iseesystems.com/XMILE'}
problems = []
notes = []


def warn(msg):
    problems.append(msg)


def note(msg):
    notes.append(msg)


def canon(name):
    """Stella's identity of a name: case, spaces, underscores and quotes ignored."""
    name = name.replace('\\n', ' ')              # Stella writes a line break in a name as \n
    return re.sub(r'[\s_]+', '_', name.strip().strip('"')).lower()


def label_of(name, stock=False):
    s = name.replace('\\n', ' ').strip().strip('"')
    for a, b in (('∆', ' delta '), ('&', ' and '), (':', ' to '), ('+', ' plus '), ("'", '')):
        s = s.replace(a, b)
    s = re.sub(r'[^A-Za-z0-9]+', '_', s).strip('_').lower()
    if not s or s[0].isdigit():
        s = 'v_' + s
    return s[0].upper() + s[1:] if stock else s


def real(num):
    """A number as Simile wants it in an equation: a real, written plainly."""
    v = float(num)
    if v == int(v) and abs(v) < 1e15:
        return '%.1f' % v
    return repr(v)


# ---------------------------------------------------------------- expressions

TOKEN = re.compile(r'''
    (?P<ws>\s+)
  | (?P<num>(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)
  | (?P<qname>"[^"]*")
  | (?P<op><=|>=|<>|//|[-+*/^(),<>=])
  | (?P<name>[^\s\-+*/^(),<>="{}]+)
''', re.X)


def tokens(text):
    text = re.sub(r'\{[^}]*(\}|$)', ' ', text)     # Stella's comments (one left open runs to the end)
    out, i = [], 0
    while i < len(text):
        m = TOKEN.match(text, i)
        if not m:
            raise ValueError('cannot read "%s"' % text[i:i + 20])
        i = m.end()
        kind = m.lastgroup
        if kind == 'ws':
            continue
        val = m.group(kind)
        if kind == 'name' and val.upper() in ('IF', 'THEN', 'ELSE', 'AND', 'OR', 'NOT', 'MOD'):
            kind, val = 'kw', val.upper()
        out.append((kind, val))
    return out


class Expr:
    """A Stella expression -> a Simile one. Helper stocks (SMTH1, TREND, INIT)
    are asked of `owner`, the converter for the model being converted."""

    PREC = {'OR': 1, 'AND': 2, '=': 4, '<>': 4, '<': 4, '>': 4, '<=': 4, '>=': 4,
            '+': 5, '-': 5, '*': 6, '/': 6, '//': 6, 'MOD': 6, '^': 8}

    def __init__(self, owner, var_label):
        self.owner, self.var = owner, var_label

    def convert(self, text):
        self.toks, self.i = tokens(text), 0
        out = self.parse(0)
        if self.i != len(self.toks):
            raise ValueError('unexpected "%s"' % self.toks[self.i][1])
        return out

    def peek(self):
        return self.toks[self.i] if self.i < len(self.toks) else (None, None)

    def take(self, val=None):
        t = self.peek()
        if val is not None and t[1] != val:
            raise ValueError('expected "%s", found "%s"' % (val, t[1]))
        self.i += 1
        return t

    def parse(self, min_prec):
        left = self.unary()
        while True:
            kind, val = self.peek()
            prec = self.PREC.get(val) if kind in ('op', 'kw') else None
            if prec is None or prec < min_prec:
                return left
            self.take()
            right = self.parse(prec if val == '^' else prec + 1)
            left = self.binary(val, left, right)

    def binary(self, op, a, b):
        if op == '//':
            return '(if (%s)==0.0 then 0.0 else (%s)/(%s))' % (b, a, b)
        if op == 'MOD':
            return 'fmod(%s,%s)' % (a, b)
        sym = {'=': '==', '<>': '!=', 'AND': ' and ', 'OR': ' or '}.get(op, op)
        return a + sym + b

    def unary(self):
        kind, val = self.peek()
        if val in ('-', '+'):
            self.take()
            x = self.parse(7)
            return val + x if val == '-' else x
        if kind == 'kw' and val == 'NOT':
            self.take()
            return 'not ' + self.parse(3)
        if kind == 'kw' and val == 'IF':
            self.take()
            c = self.parse(0)
            self.take('THEN')
            a = self.parse(0)
            self.take('ELSE')
            b = self.parse(0)
            return '(if %s then %s else %s)' % (c, a, b)
        if val == '(':
            self.take()
            x = self.parse(0)
            self.take(')')
            return '(' + x + ')'
        if kind == 'num':
            self.take()
            return real(val)
        if kind in ('name', 'qname'):
            self.take()
            if self.peek()[1] == '(' and kind == 'name':
                return self.function(val.upper(), self.args())
            return self.name(val)
        raise ValueError('unexpected "%s"' % val)

    def args(self):
        self.take('(')
        out = []
        if self.peek()[1] != ')':
            out.append(self.parse(0))
            while self.peek()[1] == ',':
                self.take(',')
                out.append(self.parse(0))
        self.take(')')
        return out

    def name(self, val):
        o = self.owner
        key = canon(val)
        if key == 'time':
            return 'time()'
        if key == 'dt':
            return o.dt_text
        if key == 'starttime':
            return real(o.start)
        if key == 'stoptime':
            return real(o.stop)
        if key == 'pi':
            return repr(math.pi)
        return o.ref(key, val)

    def function(self, f, a):
        o = self.owner
        if f in ('MIN', 'MAX') and len(a) >= 2:
            out = a[0]
            for x in a[1:]:
                out = '%s(%s,%s)' % (f.lower(), out, x)
            return out
        if f == 'ABS':
            return 'abs(%s)' % a[0]
        if f in ('EXP', 'SQRT', 'SIN', 'COS', 'TAN'):
            return '%s(%s)' % (f.lower(), a[0])
        if f == 'LN':
            return 'log(%s)' % a[0]
        if f == 'INT':
            return 'floor(%s)' % a[0]
        if f == 'STEP':
            return '(if time()>=%s then %s else 0.0)' % (a[1], a[0])
        if f == 'PULSE':
            v, t0 = a[0], a[1] if len(a) > 1 else real(o.start)
            every = a[2] if len(a) > 2 else '0.0'
            if re.fullmatch(r'0(\.0*)?', every):
                return '(if time()>=%s and time()<%s+%s then %s/%s else 0.0)' % (
                    t0, t0, o.dt_text, v, o.dt_text)
            return ('(if time()>=%s and (%s<=0.0 or fmod(time()-%s,%s)<%s) then %s/%s else 0.0)'
                    % (t0, every, t0, every, o.dt_text, v, o.dt_text))
        if f == 'SINWAVE':
            return '(%s*sin(2.0*%r*time()/(%s)))' % (a[0], math.pi, a[1])
        if f == 'SMTH1':
            s = o.helper_stock(self.var, 'smoothed', a[2] if len(a) > 2 else a[0],
                               '(%s-{s})/(%s)' % (a[0], a[1]))
            return s
        if f == 'TREND':
            i0 = a[2] if len(a) > 2 else None
            init = '(%s)/(1.0+(%s)*(%s))' % (a[0], i0, a[1]) if i0 else a[0]
            s = o.helper_stock(self.var, 'average', init, '(%s-{s})/(%s)' % (a[0], a[1]))
            return '((%s-%s)/(%s*(%s)))' % (a[0], s, s, a[1])
        if f == 'INIT':
            plain = a[0] if re.fullmatch(r'[A-Za-z_][A-Za-z0-9_]*', a[0]) else None
            return o.helper_stock(self.var, 'initial', a[0], None, named=plain)
        raise ValueError('no Simile equivalent for the function %s' % f)


# ---------------------------------------------------------------- the model

def q(tag):
    return '{%s}%s' % (NS['x'], tag)


class Converter:
    def __init__(self, root):
        self.root = root
        ss = root.find('x:sim_specs', NS)
        self.start = float(ss.findtext('x:start', '0', NS))
        self.stop = float(ss.findtext('x:stop', '10', NS))
        dt = ss.find('x:dt', NS)
        h = float(dt.text)
        self.dt = 1.0 / h if dt.get('reciprocal') == 'true' else h
        self.dt_text = repr(self.dt)
        if (ss.get('method') or 'Euler').lower() != 'euler':
            warn('integration method %s: Simile integrates by Euler here' % ss.get('method'))
        self.time_units = ss.get('time_units', '')
        self.models = {m.get('name'): m for m in root.findall('x:model', NS)
                       if m.find('x:variables', NS) is not None}
        self.m = Model('macrolab', 'model')
        self.units = {}
        self.nonneg = []

    # -- names in scope: per Stella model, canon -> Simile node label
    def ref(self, key, raw):
        if key in self.scope:
            return self.scope[key]
        raise ValueError('unknown name "%s"' % raw)

    def helper_stock(self, owner, word, initial, rate, named=None):
        """A stock standing for SMTH1, TREND or INIT in `owner`'s equation,
        named after `named` (INIT's argument) if given, else after `owner`."""
        if named and named in self.taken_helpers:
            return self.taken_helpers[named]
        n = self.helpers.setdefault((owner, word), 0) + 1
        self.helpers[(owner, word)] = n
        base = '%s_%s' % ((named or owner).lower(), word) + ('' if n == 1 or named else '_%d' % n)
        label = base[0].upper() + base[1:]
        while label in self.taken:
            label += '_'
        self.taken.add(label)
        x, y = self.pos.get(owner, (0, 0))
        k = len([1 for (o, _w) in self.helpers if o == owner]) + n - 1
        at = (x + 40, y + 70 + 60 * k)
        sid = self.m.stock(label, initial, at=at, parent=self.parent)
        self.m.nodes[sid]['props']['comment'] = 'Stands for %s in %s.' % (
            {'smoothed': 'SMTH1', 'average': 'TREND (its average)', 'initial': 'INIT'}[word], owner)
        if rate:
            self.m.flow(label + '_change', rate.replace('{s}', label), into=sid,
                        cloud_at=(at[0] - 110, at[1]))
            valve = [k for k, v in self.m.nodes.items() if v['type'] == 'valve'][-1]
            self.m.layout[valve] = {'x': at[0] - 55, 'y': at[1]}
        if named:
            self.taken_helpers[named] = label
        return label

    def view_positions(self, model):
        """name canon -> centre, and flow canon -> its points, from the stock_flow view."""
        pos, pts = {}, {}
        for v in model.iter(q('view')):
            if v.get('type', 'stock_flow') != 'stock_flow':
                continue
            for e in v:
                tag = e.tag.split('}')[1]
                if tag not in ('stock', 'flow', 'aux', 'module'):
                    continue
                x, y = float(e.get('x', 0)), float(e.get('y', 0))
                if e.get('width') and tag != 'flow':
                    x += float(e.get('width')) / 2
                    y += float(e.get('height', 0)) / 2
                pos[canon(e.get('name'))] = (x, y)
                if tag == 'flow':
                    pts[canon(e.get('name'))] = [(float(p.get('x')), float(p.get('y')))
                                                 for p in e.iter(q('pt'))]
            break
        return pos, pts

    def convert_model(self, model, parent, offset, inputs):
        """One Stella model's variables into `parent` (None: the top level)."""
        self.parent = parent
        variables = model.find('x:variables', NS)
        pos, pts = self.view_positions(model)
        dx, dy = offset
        pos = {k: (x + dx, y + dy) for k, (x, y) in pos.items()}
        pts = {k: [(x + dx, y + dy) for x, y in p] for k, p in pts.items()}
        elems = [e for e in variables if e.tag.split('}')[1] in ('stock', 'flow', 'aux')]
        # labels, unique within this model and against the enclosing scope
        self.scope = dict(self.outer) if parent else {}
        labels = {}
        self.taken = set(self.outer.values()) if parent else set()
        for e in elems:
            stock = e.tag == q('stock')
            lab = label_of(e.get('name'), stock)
            while lab in self.taken:
                lab += '_'
            self.taken.add(lab)
            labels[canon(e.get('name'))] = lab
        self.scope.update(labels)
        self.pos = {labels[k]: p for k, p in pos.items() if k in labels}
        self.helpers = {}
        self.taken_helpers = {}
        ids = {}
        flows_of = {}
        # stocks first (flows need them), then auxiliaries and flows
        for e in sorted(elems, key=lambda e: e.tag != q('stock')):
            tag = e.tag.split('}')[1]
            key = canon(e.get('name'))
            lab = labels[key]
            eqn = (e.findtext('x:eqn', '', NS) or '').strip()
            units = e.findtext('x:units', '', NS)
            if units:
                self.units.setdefault(units, []).append(lab)
            if e.get('access') == 'input' and not eqn:
                if key in inputs:
                    eqn = None
                    text = inputs[key]
                else:
                    text = '0.0'
                    note('%s: a module input connected to nothing in Stella: 0' % lab)
            else:
                text = None
            at = self.pos.get(lab, (dx, dy))
            if text is None:
                try:
                    text = Expr(self, lab).convert(eqn) if eqn else ''
                except ValueError as ex:
                    warn('%s: %s (equation: %s)' % (lab, ex, eqn))
                    text = ''
                if not eqn:
                    warn('%s: no equation' % lab)
            gf = e.find('x:gf', NS)
            if gf is not None:
                text = self.graphical(gf, text, lab)
            if tag == 'stock':
                ids[key] = self.m.stock(lab, text, at=at, parent=parent)
                if e.find('x:non_negative', NS) is not None:
                    self.nonneg.append(lab)
                for io in ('inflow', 'outflow'):
                    for f in e.findall('x:' + io, NS):
                        flows_of.setdefault(canon(f.text), {})[io] = key
            elif tag == 'flow':
                if e.find('x:non_negative', NS) is not None and text:
                    text = 'max(0.0,%s)' % text
                ids[key] = (lab, text)
            else:
                ids[key] = self.m.var(lab, text, at=at, parent=parent)
            doc = e.findtext('x:doc', '', NS).strip()
            if doc and not isinstance(ids[key], tuple):
                self.m.nodes[ids[key]]['props']['comment'] = doc
        for key, v in list(ids.items()):
            if not isinstance(v, tuple):
                continue
            lab, text = v
            ends = flows_of.get(key, {})
            into = ids.get(ends.get('inflow'))
            out_of = ids.get(ends.get('outflow'))
            if not into and not out_of:
                warn('%s: a flow joined to no stock: made a variable' % lab)
                ids[key] = self.m.var(lab, text, at=self.pos.get(lab, (dx, dy)), parent=parent)
                continue
            p = pts.get(key) or []
            cloud = (p[-1] if not into else p[0]) if p else None
            vid = self.m.flow(lab, text, into=into, out_of=out_of, cloud_at=cloud)
            if lab in self.pos:
                self.m.layout[vid] = {'x': self.pos[lab][0], 'y': self.pos[lab][1]}
            ids[key] = vid
        return ids, labels

    def graphical(self, gf, x, lab):
        xs_el, ys_el = gf.find('x:xpts', NS), gf.find('x:ypts', NS)
        ys = [float(v) for v in ys_el.text.split(',')]
        if xs_el is not None:
            xs = [float(v) for v in xs_el.text.split(',')]
        else:
            sc = gf.find('x:xscale', NS)
            lo, hi = float(sc.get('min')), float(sc.get('max'))
            n = len(ys)
            xs = [lo + (hi - lo) * i / (n - 1) for i in range(n)] if n > 1 else [lo]
        if gf.get('type') == 'extrapolate':
            lo, hi = min(xs), max(xs)
            if x == 'time()' and lo <= self.start and self.stop <= hi:
                pass                       # read inside its range only: no difference
            else:
                note('%s: an extrapolating graphical function: Simile\'s interpolate holds its end '
                     'values (matters only where it is read outside its range)' % lab)
        if gf.get('type') == 'discrete':
            warn('%s: a discrete graphical function made continuous' % lab)
        fmt = lambda v: repr(round(v, 10)) if v != int(v) else '%.1f' % v
        return 'interpolate(%s, [%s], [%s])' % (x or 'time()', ', '.join(fmt(v) for v in xs),
                                                ', '.join(fmt(v) for v in ys))

    def first_graph(self, model, ids):
        for g in model.iter(q('graph')):
            names = [p.find('x:entity', NS).get('name') for p in g.findall('x:plot', NS)
                     if p.find('x:entity', NS) is not None]
            got = [ids[canon(n)] for n in names if canon(n) in ids and not isinstance(ids[canon(n)], tuple)]
            if got:
                return got
        return []

    def run(self, title):
        main = self.models[None]
        self.outer = {}
        ids, labels = self.convert_model(main, None, (0, 0), {})
        top = dict(labels)
        # modules: single submodels to the right of the main model's drawing
        xs = [p['x'] for p in self.m.layout.values() if isinstance(p, dict) and 'x' in p]
        left = (max(xs) if xs else 0) + 250
        top_y = 0
        for mod in main.find('x:variables', NS).findall('x:module', NS):
            name = mod.get('name')
            mname = mod.get('model') or re.sub(r'\W+', '_', name.replace('\\n', ' '))
            model = self.models.get(mname)
            if model is None:
                model = self.models.get(re.sub(r'\s+', '_', name))
            if model is None:
                warn('module %s: its model %s not found' % (name, mname))
                continue
            pos, _ = self.view_positions(model)
            if pos:
                x0 = min(x for x, y in pos.values()) - 100
                y0 = min(y for x, y in pos.values()) - 100
                w = max(x for x, y in pos.values()) - x0 + 150
                h = max(y for x, y in pos.values()) - y0 + 150
            else:
                x0 = y0 = 0
                w, h = 400, 300
            label = re.sub(r'[^A-Za-z0-9]+', '_', name.replace('\\n', ' ')).strip('_')
            sid = self.m.submodel(label, 'single', None, None,
                                  at=(left + w / 2, top_y + h / 2, w, h))
            self.m.subs[sid]['props']['comment'] = 'Stella module %s (model %s).' % (
                name.replace('\\n', ' '), mname)
            inputs = {}
            for c in mod.findall('x:connect', NS):
                to, frm = c.get('to'), c.get('from')
                inner = canon(to.split('.', 1)[1])
                src = canon(frm.lstrip('.'))
                if src in top:
                    inputs[inner] = top[src]
                else:
                    warn('module %s: input %s from %s, not found' % (name, to, frm))
            self.outer = top
            self.convert_model(model, sid, (left - x0, top_y - y0), inputs)
            # the box round what is in it, helper stocks and clouds too
            inside = [self.m.layout[k] for k, n in self.m.nodes.items()
                      if n['parent'] == sid and k in self.m.layout]
            if inside:
                bx0 = min(p['x'] for p in inside) - 100
                by0 = min(p['y'] for p in inside) - 80
                bx1 = max(p['x'] for p in inside) + 120
                by1 = max(p['y'] for p in inside) + 80
                w, h = bx1 - bx0, by1 - by0
                self.m.layout[sid] = {'x': (bx0 + bx1) / 2, 'y': (by0 + by1) / 2, 'w': w, 'h': h}
                h = by1 - top_y
            top_y += h + 150
        plot = self.first_graph(main, ids)
        m = self.m
        m.id = re.sub(r'\W+', '_', title.lower()).strip('_')
        m.name = title
        m.run(startTime=self.start, runLength=self.stop - self.start,
              logEach=0.25 if self.stop - self.start > 5 else self.dt, timeStep=self.dt_text)
        if plot:
            m.plot(*plot)
        notes = ['Converted from Stella (%s) by tools/stella/stmx2json.py.' % title,
                 'Time units: %s.' % self.time_units]
        if self.nonneg:
            notes.append('Non-negative in Stella (Stella limits their outflows; not here): %s.'
                         % ', '.join(self.nonneg))
        if self.units:
            notes.append('Units in Stella: ' + '; '.join(
                '%s: %s' % (u, ', '.join(v)) for u, v in sorted(self.units.items())) + '.')
        m.props['comment'] = '\n'.join(notes)
        return m


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('stmx')
    ap.add_argument('-o', '--out')
    ap.add_argument('--title')
    a = ap.parse_args()
    root = ET.parse(a.stmx).getroot()
    title = a.title or os.path.splitext(os.path.basename(a.stmx))[0]
    m = Converter(root).run(title)
    out = a.out or os.path.splitext(a.stmx)[0] + '.json'
    try:
        m.write(out)
    except ValueError as ex:
        warn('drawing the influences: %s' % ex)
    kinds = {}
    for n in m.nodes.values():
        kinds[n['type']] = kinds.get(n['type'], 0) + 1
    print('wrote', out, kinds, len(m.subs), 'submodels')
    for p in notes:
        print('  NOTE:', p)
    for p in problems:
        print('  NOT CONVERTED:', p)
    sys.exit(1 if problems else 0)


if __name__ == '__main__':
    main()

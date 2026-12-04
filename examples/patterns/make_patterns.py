"""
Builds simile's structure-pattern models into examples/patterns/<name>/:
<name>.json (the model) and <name>.expected.json (values worked out by hand,
or the failure a known limit must still give). The notes (<name>.md) are
written separately. Built with tools/python/simile_build.py.
"""
import sys, os, json
REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(REPO, 'tools/python'))
from simile_build import Model

OUT = os.path.dirname(os.path.abspath(__file__))


class PatternModel(Model):
    """simile_build plus a value read OUT of a sibling submodel ([x])."""
    def _resolve(self, name, here, up, roles):
        r = super()._resolve(name, here, up, roles)
        if r is not None:
            return r
        c = [k for k, v in self.nodes.items() if v['label'] == name and v['parent'] and v['parent'] not in up]
        return c[0] if len(c) == 1 else None


def save(m, name, expected):
    d = os.path.join(OUT, name)
    os.makedirs(d, exist_ok=True)
    m.write(os.path.join(d, name + '.json'))
    with open(os.path.join(d, name + '.expected.json'), 'w') as f:
        json.dump(expected, f, indent=1)
    print('wrote', name)


def model(name, title, desc, run=3, start=None):
    m = PatternModel(name, title)
    kw = dict(runLength=run, logEach=1, timeStep='1')
    if start is not None:
        kw['startTime'] = start
    m.run(**kw)
    m.about(title, desc, ['pattern'])
    return m


# ---------------------------------------------------------------- 1 grid of cells
m = model('grid-of-cells', 'Pattern: a grid of cells',
          'One fixed-membership submodel whose instances are the cells of a 3 x 4 grid; each cell works out its own '
          'row and col from index(1). value = 10*row + col; total adds every cell.')
m.param('n_cols', 4, at=(90, 60), kind='fixed')
C = m.submodel('cell', 'fixed-membership', '12', at=(330, 230, 300, 200))
m.var('row', 'floor((index(1)-1)/n_cols) + 1', at=(240, 190), parent=C)
m.var('col', 'fmod(index(1)-1, n_cols) + 1', at=(330, 190), parent=C)
m.var('value', '10*row + col', at=(420, 270), parent=C)
m.var('total', 'sum([value])', at=(600, 230))
m.plot([k for k, v in m.nodes.items() if v['label'] == 'total'][0])
save(m, 'grid-of-cells', {'expect': 'pass', 'values': {'total': {'1': 270}},
     'working': 'sum over rows 1..3, cols 1..4 of 10*row + col = 10*(1+2+3)*4 + (1+2+3+4)*3 = 240 + 30 = 270'})

# ---------------------------------------------------------------- 2 lookup table (enumerated type)
m = model('lookup-table', 'Pattern: a lookup table sized by an enumerated type',
          'The submodel habitat_class has one instance per member of the enumerated type habitat (marsh, mangrove, '
          'seagrass) and holds a rate for each. Four sites, each of one habitat, read their rate from it as an '
          'array: element([rate], habitat_code).')
m.props['enumTypes'] = 'habitat: marsh, mangrove, seagrass'
H = m.submodel('habitat_class', 'fixed-membership', 'habitat', at=(170, 230, 220, 160))
m.var('rate', 'element([0.5, 1.5, 0.2], as_number(index(1)))', at=(170, 230), parent=H)
S = m.submodel('site', 'fixed-membership', '4', at=(480, 230, 260, 160))
m.var('habitat_code', 'element([1, 2, 3, 2], index(1))', at=(420, 200), parent=S)
m.var('site_rate', 'element([rate], habitat_code)', at=(520, 260), parent=S)
m.var('total_rate', 'sum([site_rate])', at=(720, 230))
save(m, 'lookup-table', {'expect': 'pass', 'values': {'total_rate': {'1': 3.7}},
     'working': 'sites are marsh, mangrove, seagrass, mangrove: 0.5 + 1.5 + 0.2 + 1.5 = 3.7'})

# ---------------------------------------------------------------- 3 nested population with movement
m = model('nested-population-movement', 'Pattern: a population nested in a place, with movement between places',
          'Each region (enumerated type region: P, Q, R) contains its population as a nested fixed-membership '
          'submodel of two classes. A self-association of the NESTED submodel, transfer, links class 1 in any '
          'region to class 2 in any region: 80% stay in their own region, 10% go to each other. Class 1 is refilled '
          'with 5 each step. numbers(t+1) = numbers_next, by a flow numbers_next - numbers.', run=2)
m.props['enumTypes'] = 'region: P, Q, R'
R = m.submodel('region', 'fixed-membership', 'region', at=(420, 280, 520, 380))
m.var('region_id', 'as_number(index(1))', at=(220, 130), parent=R)
A = m.submodel('class', 'fixed-membership', '2', parent=R, at=(450, 270, 320, 210))
m.var('age', 'index(1)', at=(360, 220), parent=A)
m.var('region_here', 'region_id', at=(450, 220), parent=A)
N = m.stock('numbers', '10*region_here + age', at=(470, 300), parent=A)
m.var('numbers_next', 'if age == 1 then 5 else sum({moved_destination})', at=(360, 340), parent=A)
m.flow('update', 'numbers_next - numbers', into=N)
m.var('region_total', 'sum([numbers])', at=(250, 430), parent=R)
T = m.submodel('transfer', 'single', at=(450, 600, 420, 140))
m.role(A, T, 'origin')
m.role(A, T, 'destination')
m.condition('next_class', 'age_destination == age_origin + 1', at=(320, 580), parent=T)
m.var('fraction', 'if region_here_origin == region_here_destination then 0.8 else 0.1', at=(450, 620), parent=T)
m.var('moved', 'numbers_origin*fraction', at=(580, 580), parent=T)
m.var('total', 'sum([region_total])', at=(820, 100))
save(m, 'nested-population-movement', {'expect': 'pass', 'values': {'total': {'1': 78, '2': 30}},
     'working': 'start: class 1 = 11, 21, 31; class 2 = 12, 22, 32. Year 1: class 1 = 5 each (15); class 2 in P = '
                '0.8*11 + 0.1*(21+31) = 14, Q = 0.8*21 + 0.1*(11+31) = 21, R = 0.8*31 + 0.1*(11+21) = 28: total 78. '
                'Year 2: class 1 = 15, class 2 = 5*(0.8+0.1+0.1) each = 15: total 30.'})

# ---------------------------------------------------------------- 4 reading sibling instances
m = model('sibling-array', 'Pattern: an instance reading its sibling instances\' values',
          'Inside a nested fixed-membership submodel, each instance needs values of the OTHER instances of the same '
          'submodel (here: the product of the survival of all younger classes). The parent collects them as an '
          'array, s_by_age = [s] with units "array(1,3)", and each instance reads element([s_by_age], k).')
m.props['enumTypes'] = 'region: P, Q, R'
R = m.submodel('region', 'fixed-membership', 'region', at=(400, 280, 520, 380))
m.var('region_id', 'as_number(index(1))', at=(220, 130), parent=R)
A = m.submodel('class', 'fixed-membership', '3', parent=R, at=(440, 300, 320, 220))
m.var('s', '0.1*region_id + 0.01*index(1)', at=(360, 250), parent=A)
m.var('survival_to_here', '(if index(1) > 1 then element([s_by_age], 1) else 1.0) * '
                          '(if index(1) > 2 then element([s_by_age], 2) else 1.0)', at=(480, 340), parent=A)
m.var('s_by_age', '[s]', at=(220, 250), parent=R, units='array(1,3)')
m.var('region_total', 'sum([survival_to_here])', at=(220, 420), parent=R)
m.var('total', 'sum([region_total])', at=(800, 100))
tot = 0
for r in (1, 2, 3):
    s = [0.1 * r + 0.01 * a for a in (1, 2, 3)]
    tot += 1 + s[0] + s[0] * s[1]
save(m, 'sibling-array', {'expect': 'pass', 'values': {'total': {'1': tot}},
     'working': 'for region r, s_a = 0.1r + 0.01a; class 1: 1, class 2: s_1, class 3: s_1*s_2; summed over r = %r' % tot})

# ---------------------------------------------------------------- 5 discrete-time update
m = model('discrete-update', 'Pattern: a difference equation as a stock and one flow',
          'A difference equation N(t+1) = f(N(t)) - here doubling - is a stock with one flow, next - N, and a time '
          'step of 1: Euler with dt = 1 is then exactly the difference equation.', run=5)
N = m.stock('N', '10', at=(330, 200))
m.var('N_next', '2*N', at=(230, 290))
m.flow('update', '(N_next - N)/dt()', into=N)
save(m, 'discrete-update', {'expect': 'pass', 'values': {'N': {'1': 20, '5': 320}},
     'working': 'N(t) = 10 * 2^t: 20 at t = 1, 320 at t = 5'})

# ---------------------------------------------------------------- 6 memory of an event
m = model('event-memory', 'Pattern: remembering a value at an event',
          'A value captured when something happens (here: level at time 3) and held afterwards is a stock with a '
          'flow that jumps it to the new value in one step - (new - old)/dt() at the event, 0 otherwise - and a '
          'variable that uses the new value already in the event step.', run=6)
m.var('level', '10*time()', at=(150, 120))
m.param('event_time', 3, at=(150, 300), kind='fixed')
Rm = m.stock('remembered', '0', at=(400, 200))
m.var('happening', 'if time() == event_time then 1 else 0', at=(250, 300))
m.flow('record', 'if happening == 1 then (level - remembered)/dt() else 0.0', into=Rm)
m.var('remembered_now', 'if happening == 1 then level else remembered', at=(560, 300))
save(m, 'event-memory', {'expect': 'pass',
     'values': {'remembered': {'3': 0, '4': 30, '6': 30}, 'remembered_now': {'2': 0, '3': 30, '6': 30}},
     'working': 'level = 10t; at t = 3 the flow is (30 - 0)/1, so the stock is 30 from t = 4; remembered_now is 30 from t = 3'})

# ---------------------------------------------------------------- 7 age classes with a plus group
m = model('age-classes-plus-group', 'Pattern: age classes with a plus group',
          'A fixed-membership submodel of 3 age classes, updated as a difference equation. Class 1 gets 100 '
          'recruits a year; class a gets survivors of class a-1; the last class (plus group) also keeps its own '
          'survivors. Each class reads the others through the top-level array numbers_all = [numbers] '
          '(units "array(1,3)").', run=60)
m.param('s', 0.5, 0, 1, at=(120, 60))
m.param('recruits', 100, at=(220, 60), kind='fixed')
m.param('n_classes', 3, at=(320, 60), kind='fixed')
m.var('numbers_all', '[numbers]', at=(650, 150), units='array(1,3)')
A = m.submodel('age_class', 'fixed-membership', '3', at=(380, 290, 340, 220))
N = m.stock('numbers', '0', at=(420, 290), parent=A)
m.var('numbers_next', 'if index(1) == 1 then recruits '
                      'elseif index(1) < n_classes then s*element([numbers_all], index(1)-1) '
                      'else s*element([numbers_all], index(1)-1) + s*numbers', at=(300, 360), parent=A)
m.flow('update', 'numbers_next - numbers', into=N)
m.var('total', 'sum([numbers])', at=(650, 300))
save(m, 'age-classes-plus-group', {'expect': 'pass', 'tolerance': 1e-6,
     'values': {'total': {'1': 100, '2': 150, '60': 200}},
     'working': 'from zero: t1: 100,0,0 (100); t2: 100,50,0 (150); equilibrium 100, 100s, 100s^2/(1-s) = 100, 50, 50 (200)'})

# ---------------------------------------------------------------- 8 geometry carried in the model
m = model('polygon-geometry', 'Pattern: polygons carried in the model',
          'Two square regions, and their outlines as a fixed-membership submodel of vertices, each with the region '
          'it belongs to and x, y, in order round the polygon. A polygon-map display can draw any variable of '
          'region on them; the model needs no separate geometry file.')
R = m.submodel('region', 'fixed-membership', '2', at=(180, 230, 220, 160))
m.var('density', 'element([3.0, 7.0], index(1))', at=(180, 230), parent=R)
V = m.submodel('vertex', 'fixed-membership', '8', at=(480, 230, 260, 160))
m.var('polygon_region', 'element([1, 1, 1, 1, 2, 2, 2, 2], index(1))', at=(410, 200), parent=V)
m.var('x', 'element([0, 1, 1, 0, 1, 2, 2, 1], index(1))', at=(490, 200), parent=V)
m.var('y', 'element([0, 0, 1, 1, 0, 0, 1, 1], index(1))', at=(560, 260), parent=V)
m.var('sum_x', 'sum([x])', at=(720, 200))
m.var('total_density', 'sum([density])', at=(720, 280))
save(m, 'polygon-geometry', {'expect': 'pass', 'values': {'sum_x': {'1': 8}, 'total_density': {'1': 10}},
     'working': 'x: 0+1+1+0 + 1+2+2+1 = 8; density 3 + 7 = 10'})

# ---------------------------------------------------------------- known limits (each must still FAIL)
limits = [
    ('limit-integer-division', 'index(1)//n_cols', 'could not make C++', '// (integer division) builds when the divisor is a number (index(1)//4 works) but not when it is a variable or parameter; use floor(a/b).'),
    ('limit-remainder', '7%2', 'could not make C++', '% (remainder) is listed in the reference but does not build; use fmod(a, b).'),
    ('limit-not-equal', 'if 3 != 2 then 1 else 0', 'could not make C++', '!= is listed in the reference but does not build; use not (a == b), or > / <.'),
]
for name, expr, msg, why in limits:
    m = model(name, 'Known limit: ' + name[6:].replace('-', ' '), why + ' This model must FAIL until the engine handles it.')
    m.param('n_cols', 4, at=(90, 60), kind='fixed')
    C = m.submodel('cell', 'fixed-membership', '2', at=(300, 200, 200, 140))
    m.var('a', expr, at=(300, 200), parent=C)
    m.var('total', 'sum([a])', at=(520, 200))
    save(m, name, {'expect': 'fail', 'fails_with': msg, 'why': why})

m = model('limit-double-bracket-sum', 'Known limit: summing a doubly nested value in one step',
          'sum([[x]]) of a value two fixed-membership submodels deep is accepted by the app but its C++ does not '
          'compile. Sum in two steps: a variable sum([x]) in the outer submodel, then sum([that]) at the top. '
          'This model must FAIL until the engine handles it.')
O = m.submodel('outer', 'fixed-membership', '3', at=(350, 250, 400, 300))
I = m.submodel('inner', 'fixed-membership', '2', parent=O, at=(370, 260, 220, 160))
m.var('x', 'index(1)', at=(370, 260), parent=I)
m.var('total', 'sum([[x]])', at=(680, 250))
save(m, 'limit-double-bracket-sum', {'expect': 'fail', 'fails_with': 'would not compile',
     'why': 'sum([[x]]) of a doubly nested value: the C++ does not compile ("subscripted value is not an array").'})

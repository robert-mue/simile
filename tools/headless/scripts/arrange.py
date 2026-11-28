# Arranging a diagram automatically (Robert, 2026-11-24; src/arrange.js,
# NOTE-graph-layout.md): ELK's stress layout, flows straight, submodels
# fitted round their contents. On the farmers example (three submodels) and
# a model of its own (a flow with bends): everything placed, what is
# selected kept where it is, each flow horizontal or vertical, no two boxes
# at the top level overlapping, every port placed, a bent flow straightened;
# one undo puts it all back; the diagram's own button does it too.
#   python3 tools/headless/cdp.py tools/headless/scripts/arrange.py
# Over http (tools/serve.py); a new-user preview.
ok = [0, 0]
def check(name, cond, detail=''):
    ok[0 if cond else 1] += 1; print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else '  ' + str(detail)))

await nav('http://localhost:8731/index.html?newuser=fresh'); await sleep(5)
farmers = json.load(open('examples/models/farmers.json'))
P = "'models/__arrange'"
await ev("Sienna.userData.set(%s, %s); 1" % (P, json.dumps(farmers)))
D = "new Sienna.Diagram(%s)" % P
before = await ev("JSON.stringify(Sienna.userData.get(%s).layout)" % P)

# Keep one element where it is: the first top-level stock or variable.
keep = await ev("(()=>{const d=%s; return d.ids('nodes').find(k=>d.parentOf(k)==null && ['stock','variable'].includes(d.get(k).type))})()" % D)
kept_at = await ev("(()=>{const b=%s.box(%s); return [b.cx,b.cy]})()" % (D, json.dumps(keep)))
plan = await ev("Sienna.arrange.plan(%s, {fixed: [%s]}).then(p=>p)" % (D, json.dumps(keep)))
moves = (plan or {}).get('moves') or {}
check('a plan: elements moved', len(moves) > 5, len(moves))
check('the fixed element is not among them', keep not in moves, keep)
check('no valve is placed (it rides on its flow)', not any(k for k in moves if (farmers['nodes'].get(k) or {}).get('type') == 'valve'))
done = await ev("%s.arrange(%s)" % (D, json.dumps(plan)))
check('written', done is True, done)
still = await ev("(()=>{const b=%s.box(%s); return [b.cx,b.cy]})()" % (D, json.dumps(keep)))
check('the fixed element stayed', still == kept_at, (kept_at, still))

flows = await ev("""(()=>{const d=%s; return d.ids('arcs').filter(a=>d.get(a).type==='flow').map(a=>{
   const f=d.get(a), p=d.box(f.from), q=d.box(f.to); return [a, Math.abs(p.cx-q.cx), Math.abs(p.cy-q.cy)]})})()""" % D)
crooked = [f for f in flows if min(f[1], f[2]) > 0.5]
check('every flow horizontal or vertical', not crooked, crooked)

overlap = await ev("""(()=>{const d=%s; const top=d.childrenOf(null).filter(k=>!(d.get(k).type==='valve'));
   const bx=top.map(k=>[k,d.box(k)]); const out=[];
   for(let i=0;i<bx.length;i++) for(let j=i+1;j<bx.length;j++){const a=bx[i][1], b=bx[j][1];
     if(Math.abs(a.cx-b.cx)<(a.w+b.w)/2-0.5 && Math.abs(a.cy-b.cy)<(a.h+b.h)/2-0.5) out.push([bx[i][0],bx[j][0]])}
   return out})()""" % D)
check('no two glyphs at the top level overlap', not overlap, overlap)

inside = await ev("""(()=>{const d=%s; return d.ids('submodels').every(s=>{const S=d.box(s);
   return d.childrenOf(s).every(k=>{const b=d.box(k); return Math.abs(b.cx-S.cx)<=S.w/2 && Math.abs(b.cy-S.cy)<=S.h/2})})})()""" % D)
check('every submodel holds its contents', inside is True, inside)
missing = await ev("%s.portsMissing()" % D)
check('every port placed', missing is False, missing)

await ev("Sienna.history.undo(); 1"); await sleep(0.3)
after_undo = await ev("JSON.stringify(Sienna.userData.get(%s).layout)" % P)
def bare(x):          # an empty container left by undo is no difference
    if isinstance(x, dict):
        x = {k: bare(v) for k, v in x.items()}
        return {k: v for k, v in x.items() if v != {}}
    return x
A, B = bare(json.loads(after_undo)), bare(json.loads(before))
diff = sorted(k for k in set(A) | set(B) if A.get(k) != B.get(k))
check('one undo: the layout as it was', not diff, [(k, B.get(k), A.get(k)) for k in diff][:4])

# A bent flow is straightened, its bends gone.
bent = {"id": "bent", "name": "Bent", "format": 3, "schema": "simile-v1", "enums": {}, "submodels": {},
  "nodes": {
    "node1": {"type": "stock", "parent": None, "label": "A", "props": {"initial": "100"}},
    "node2": {"type": "stock", "parent": None, "label": "B", "props": {"initial": "0"}},
    "node3": {"type": "valve", "parent": None, "label": "move", "props": {"rate": "0.1*A*r"}},
    "node4": {"type": "variable", "parent": None, "label": "r", "props": {"value": "0.5"}}},
  "arcs": {
    "arc1": {"type": "flow", "from": "node1", "to": "node2", "valve": "node3", "props": {}},
    "arc2": {"type": "influence", "from": "node1", "to": "node3", "alias": "A", "props": {}},
    "arc3": {"type": "influence", "from": "node4", "to": "node3", "alias": "r", "props": {}}},
  "layout": {"node1": {"x": 100, "y": 100}, "node2": {"x": 260, "y": 180}, "node4": {"x": 400, "y": 40},
    "arcs": {"arc1": {"points": [{"x": 100, "y": 250}, {"x": 260, "y": 250}]}}}}
Q = "'models/__bent'"
await ev("Sienna.userData.set(%s, %s); 1" % (Q, json.dumps(bent)))
E = "new Sienna.Diagram(%s)" % Q

# Through the diagram's own button, as a user would.
await ev("Sienna.documents.open(app, %s); 1" % Q); await sleep(4)
n = await ev("""(()=>{const $d=app.panels().filter($p=>$p.panel('ref')==='models/__bent').map($p=>$p.find('.slx-diagram'))
   .filter($x=>$x.length)[0]; if(!$d) return -1; $d.find('button[data-act=arrange]').click();
   return new Promise(r=>setTimeout(()=>r(1), 3000))})()""")
check('the diagram\'s arrange button ran', n == 1, n)
bends = await ev("%s.flowBends('arc1').length" % E)
check('the bent flow lost its bends', bends == 0, bends)
ab = await ev("(()=>{const d=%s, a=d.box('node1'), b=d.box('node2'); return Math.min(Math.abs(a.cx-b.cx), Math.abs(a.cy-b.cy))})()" % E)
check('and is straight', ab is not None and ab < 0.5, ab)
await ev("Sienna.userData.remove(%s); Sienna.userData.remove(%s); 1" % (P, Q))
print('%d passed, %d failed' % tuple(ok))

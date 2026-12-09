# Fixed parameters: labour_by_priority1 (three of them, two arrays) imported,
# exported as Simile's single-node param_type=file, refused a run while
# values are missing, given them in the Parameters panel, run, and a
# parameter file saved and loaded. Over http (tools/serve.py). PASS/FAIL lines.
import base64, json, os, struct
B='http://localhost:8731/'
ROOT=os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..')) if '__file__' in globals() else '/home/user/Projects/simile'
PL=open(ROOT+'/reference/catalogue/labour_by_priority1.pl', errors='replace').read()
await nav(B+'index.html?newuser=fresh'); await sleep(4)
async def check(what, ok, got): print(('PASS ' if ok else 'FAIL ') + what + ('' if ok else '  got: ' + str(got)))
await ev("window.__pl=%s; Sienna.persistence.writeJSON(Sienna.storageKey('fileParameters.v1'), {}); 1" % json.dumps(PL))
await ev("(()=>{const r=Sienna.importSimile.read(__pl); Sienna.importSimile.install('models/labour', r.model); return 1})()")
fp = await ev("JSON.stringify(Sienna.Simulation.inputParametersOf('models/labour').map(p=>[p.label,p.kind,p.shape,p.default]))")
await check('three fixed parameters, shaped', fp == '[["priorities","fixed",[5],""],["time_available","fixed",[],""],["times_required","fixed",[5],""]]', fp)
pl = await ev("Sienna.exportSimile.prolog(Sienna.userData.get('models/labour'))")
lines = [l for l in pl.split('\n') if 'param_type=file' in l]
await check('exported single-node, param_type=file', len(lines) == 3 and all('function' not in l and 'value=' not in l for l in lines) and 'units=array(1,5)' in lines[0], lines)
await ev("Sienna.documents.openOrShow(app, 'models/labour')"); await sleep(3)
await ev("app.addPanel({title:'Parameters', widget:'parameters', ref:'models/labour'})"); await sleep(1.5)
heads = await ev("$('.slx-params-sub').map((i,e)=>e.textContent).get().join('|')")
await check('grouped (all at the top level)', heads == 'Top level', heads)
note = await ev("$('.slx-params-note').text()")
await check('says 3 values are needed', note.startswith('3 values are needed'), note)
await ev("(()=>{const v=Sienna.Simulation.viewFor('models/labour'); return v.loadOwn('models/labour').catch(e=>e.message)})()")
for i in range(80):
    if await ev("Sienna.Simulation.status") in ('error','ready') and i > 2: break
    await sleep(0.5)
msg = await ev("Sienna.Simulation.message")
await check('run refused, naming what is missing', 'Values needed' in msg and 'times_required' in msg, msg)
async def give(name, text):
    await ev("(()=>{const r=$('.slx-param').filter((i,e)=>$(e).find('.slx-param-name').text()===%r); r.find('input').val(%r).trigger('change')})()" % (name, text))
    await sleep(0.3)
await give('priorities', '[1, 2]')
err = await ev("$('.slx-param-error').text()")
await check('a wrong count is refused in the panel', '5 values are needed; 2 are given' in err, err)
await give('priorities', '[3,1,2,5,4]'); await give('time_available', '10'); await give('times_required', '[4,3,2,1,5]')
for i in range(40):
    if await ev("Sienna.Simulation.status") == 'ready': break
    await sleep(0.5)
await check('runs once given', await ev("Sienna.Simulation.status") == 'ready', await ev("Sienna.Simulation.message"))
c = await ev("(()=>{const cs=Sienna.Simulation.components; const id=k=>Object.keys(cs).find(i=>cs[i].captpath===k); return Sienna.Simulation.query([id('/time_available'),id('/priorities'),id('/Activity/time_allocated')]).then(v=>JSON.stringify(Object.values(v)))})()")
await check('the model has the values', c.startswith('[10,[3,1,2,5,4],'), c)
txt = await ev("$('.slx-params').parameters('instance')._fileText()")
doc = json.loads(txt)
await check('saved as JSON grouped by submodel', doc['variables'] == {'priorities':[3,1,2,5,4],'time_available':10,'times_required':[4,3,2,1,5]} and doc['submodels'] == {}, txt)
kept = await ev("JSON.stringify(Sienna.persistence.readJSON(Sienna.storageKey('fileParameters.v1')))")
inmodel = await ev("JSON.stringify(Sienna.userData.get('models/labour'))")
await check('kept beside the model, not in it', '[3,1,2,5,4]' in kept and '[3,1,2,5,4]' not in inmodel, kept)
await ev("$('.slx-params').parameters('instance')._clear()"); await sleep(1)
await check('clear: values needed again', (await ev("$('.slx-params-note').text()")).startswith('3 values'), await ev("$('.slx-params-note').text()"))
doc['variables']['time_available'] = 7; doc['variables']['extra'] = 1
await ev("$('.slx-params').parameters('instance')._read(%s, 'x.spf')" % json.dumps(json.dumps(doc)))
await sleep(1.5)
note = await ev("$('.slx-params-note').text()")
await check('load reports a name not in the model', 'not in this model: extra' in note, note)
v = await ev("$('.slx-param input').map((i,e)=>e.value).get().join('|')")
await check('load fills the fields', v == '[3, 1, 2, 5, 4]|7|[4, 3, 2, 1, 5]', v)
x = await ev("""$('.slx-params').parameters('instance')._read('<?xml version="1.0"?><spf/>', 'old.spf'); $('.slx-params-note').text()""")
await check('not a parameter file: said so', 'XML' in x, x)
# Simile's own formats: XML (single_value, multi_value, byte_array, a data
# file reference) and the first, text format.
XML = '<?xml version="1.0"?><spf simile_version="7.2"><submodel label="top"><variables><single_value label="time&#10;available" val="9"/><multi_value label="priorities"><value index="1" value="5"/><value index="2" value="4"/><value index="3" value="3"/><value index="4" value="2"/><value index="5" value="1"/></multi_value><byte_array label="times&#10;required" type="REAL"><value index="1" val="5"/><![CDATA[AAAAAAAAEEAAAAAAAAAIQAAAAAAAAABAAAAAAAAA8D8AAAAAAAAUQA==]]></byte_array><csv_columns label="nothing" filename="x.csv" data_column="A" separator=","/></variables><submodels></submodels></submodel></spf>'
await ev("$('.slx-params').parameters('instance')._read(%s, 'simile.spf')" % json.dumps(XML)); await sleep(1.2)
v = await ev("$('.slx-param input').map((i,e)=>e.value).get().join('|')")
await check('Simile XML: single, multi and binary values read', v == '[5, 4, 3, 2, 1]|9|[4, 3, 2, 1, 5]', v)
note = await ev("$('.slx-params-note').text()")
await check('Simile XML: a data file reference said not read', 'x.csv' in note, note)
TEXT = 'MIME-Version: 1.0\nContent-Type: application/x-simile\n\n/time available=literal=NOW 11\n/priorities=literal=0 1\n'
await ev("$('.slx-params').parameters('instance')._read(%s, 'old-text.spf')" % json.dumps(TEXT)); await sleep(1.2)
v = await ev("$('.slx-param input').map((i,e)=>e.value).get().join('|')")
await check('Simile text format: NOW and time-value pairs read', v.endswith('|11|') or v.split('|')[1] == '11', v)

# Variable parameters: values over time. p (a variable parameter, default 1,
# range 0..100, so also a slider) drives q = 2p. Given 10, 20, 40 at times
# 0, 3, 6, interpolated, q must follow 2 × that.
await ev("""(()=>{const d=Sienna.Diagram.create('models/ser',{name:'ser'});
  const p=d.addNode('variable',{label:'p',props:{value:'1',min:'0',max:'100',paramKind:'variable'},x:100,y:100});
  const q=d.addNode('variable',{label:'q',props:{value:'p*2'},x:220,y:100}); d.addInfluence(p,q); return 1})()""")
pl = await ev("Sienna.exportSimile.prolog(Sienna.userData.get('models/ser'))")
pline = [l for l in pl.split('\n') if 'name=p,' in l or 'name=p]' in l]
await check('variable parameter exported as one node, no param_type', len(pline) == 1 and 'param_type' not in pline[0] and 'value=1' in pline[0], pline)
kinds = await ev("JSON.stringify(Sienna.Simulation.inputParametersOf('models/ser').map(p=>[p.label,p.kind,p.slider]))")
await check('listed as variable, with a slider', kinds == '[["p","variable",true]]', kinds)
async def qs():
    return await ev("""(async()=>{const S=Sienna.Simulation; const v=S.viewFor('models/ser');
      for(let i=0;i<60 && (S.status==='loading'||S.status==='running'||S._rerunning);i++) await new Promise(r=>setTimeout(r,250));
      const cs=S.components; const q=Object.keys(cs).find(i=>cs[i].captpath==='/q');
      const rows=[]; const off=S.subscribe(e=>{ if(e.type==='data' && e.values && q in e.values) rows.push(Math.round(e.time)+':'+(+e.values[q].toFixed(2))) });
      S.addTarget('fp-test', q); await S.reset(); S.start();
      for(let i=0;i<80 && S.status==='running';i++) await new Promise(r=>setTimeout(r,250));
      off(); S.removeTarget('fp-test'); return S.status+' '+rows.slice(0,9).join(' ')})()""")
await ev("Sienna.documents.openOrShow(app, 'models/ser')"); await sleep(2)
await ev("(()=>{Sienna.Simulation.setSetting('runLength', 8); return Sienna.Simulation.viewFor('models/ser').loadOwn('models/ser').catch(e=>e.message)})()")
r = await qs()
await check('runs on its default (q = 2)', r.startswith('ready 0:2 1:2'), r)
await ev("app.addPanel({title:'P', widget:'parameters', ref:'models/ser'})"); await sleep(1.2)
await ev("(()=>{const r=$('.slx-param').filter((i,e)=>$(e).find('.slx-param-name').text()==='p').last(); r.find('input').val('{\"0\": 10, \"3\": 20, \"6\": 40}').trigger('change')})()"); await sleep(0.5)
shown = await ev("$('.slx-param').filter((i,e)=>$(e).find('.slx-param-name').text()==='p').last().find('.slx-param-fill').is(':visible')")
await check('values over time show the between-times choice', shown, shown)
await ev("(()=>{const r=$('.slx-param').filter((i,e)=>$(e).find('.slx-param-name').text()==='p').last(); r.find('select').val('interpolate').trigger('change')})()"); await sleep(0.5)
r = await qs()
await check('interpolated over time', r == 'ready 0:20 1:26.67 2:33.33 3:40 4:53.33 5:66.67 6:80 7:80 8:80', r)
await ev("(()=>{const r=$('.slx-param').filter((i,e)=>$(e).find('.slx-param-name').text()==='p').last(); r.find('select').val('use_last').trigger('change')})()"); await sleep(0.5)
r = await qs()
await check('last value between times', r == 'ready 0:20 1:20 2:20 3:40 4:40 5:40 6:80 7:80 8:80', r)
await ev("(()=>{const r=$('.slx-param').filter((i,e)=>$(e).find('.slx-param-name').text()==='p').last(); r.find('input').val('[5, 6, 7]').trigger('change')})()"); await sleep(0.5)
r = await qs()
await check('an array is values at times 0, 1, 2', r == 'ready 0:10 1:12 2:14 3:14 4:14 5:14 6:14 7:14 8:14', r)
await ev("(()=>{const r=$('.slx-param').filter((i,e)=>$(e).find('.slx-param-name').text()==='p').last(); r.find('input').val('7').trigger('change')})()"); await sleep(0.5)
r = await qs()
await check('a number holds through the run', r.startswith('ready 0:14 1:14') and r.endswith('8:14'), r)
await ev("Sienna.Simulation.setParameter('models/ser', Object.keys(Sienna.userData.get('models/ser').nodes).find(k=>Sienna.userData.get('models/ser').nodes[k].label==='p'), 30)"); await sleep(0.5)
r = await qs()
await check('a slider moved last wins over a number', r.startswith('ready 0:60'), r)
await ev("""(()=>{const r=$('.slx-param').filter((i,e)=>$(e).find('.slx-param-name').text()==='p').last(); r.find('input').val('{"0": 10, "3": 20}').trigger('change'); r.find('select').val('interpolate').trigger('change')})()"""); await sleep(0.8)
txt = await ev("$('.slx-params').last().parameters('instance')._fileText()")
doc2 = json.loads(txt)
await check('values over time and fill saved in the file', doc2['variables'] == {'p': {'0': 10, '3': 20}} and doc2.get('fill') == {'p': 'interpolate'}, txt)
await ev("$('.slx-params').last().parameters('instance')._clear()"); await sleep(0.8)
await ev("$('.slx-params').last().parameters('instance')._read(%s, 'ser.spf')" % json.dumps(txt)); await sleep(0.8)
back = await ev("JSON.stringify(Sienna.Simulation.inputValues('models/ser'))")
await check('loaded back with its fill', '"interpolate"' in back and '"3":20' in back, back)
# Values that repeat (Simile's wrap time, 2026-12-09): 10, 20, 30 at times
# 0, 1, 2, again every 3, so q = 2p cycles 20, 40, 60; and kept when saved.
wrapped = json.dumps({'variables': {'p': {'0': 10, '1': 20, '2': 30}}, 'fill': {'p': 'use_last'}, 'wrap': {'p': 3}})
await ev("$('.slx-params').last().parameters('instance')._read(%s, 'wrap.parameters.json')" % json.dumps(wrapped)); await sleep(0.8)
r = await qs()
await check('values over time repeat at their wrap time', r == 'ready 0:20 1:40 2:60 3:20 4:40 5:60 6:20 7:40 8:60', r)
txt = await ev("$('.slx-params').last().parameters('instance')._fileText()")
await check('the wrap time saved in the file', json.loads(txt).get('wrap') == {'p': 3}, txt)
xml = '<?xml version="1.0"?><spf simile_version="7.5"><submodel label="top"><variables><byte_array label="p" type="REAL" wrap_time="3.0" interval="1.0*day"><value index="1" val="TIME"/><![CDATA[%s]]></byte_array></variables><submodels></submodels></submodel></spf>'
blob = base64.b64encode(b''.join(struct.pack('<dd', t, v) for t, v in ((0, 5), (1, 6), (2, 7)))).decode()
await ev("$('.slx-params').last().parameters('instance')._read(%s, 'wrap.spf')" % json.dumps(xml % blob)); await sleep(0.8)
r = await qs()
await check("Simile's wrap_time read from its XML", r == 'ready 0:10 1:12 2:14 3:10 4:12 5:14 6:10 7:12 8:14', r)
# Membership by record (2026-12-09): a records submodel's fixed parameter is
# given one value per record, and the number of records is the number of
# instances. total = sum([v]), n = count([v]).
await ev("""(()=>{const d=Sienna.Diagram.create('models/rec',{name:'rec'});
  const s=d.addSubmodel({kind:'records',label:'rec',x:80,y:60,w:200,h:150});
  const v=d.addNode('variable',{label:'v',parent:s,props:{paramKind:'fixed'},x:150,y:120});
  const t=d.addNode('variable',{label:'total',props:{value:'sum([v])'},x:400,y:120}); d.addInfluence(v,t);
  const n=d.addNode('variable',{label:'n',props:{value:'count([v])'},x:400,y:220}); d.addInfluence(v,n); return 1})()""")
pl = await ev("Sienna.exportSimile.prolog(Sienna.userData.get('models/rec'))")
await check('a records submodel exports as type=records', 'multiplication_spec=[type=records]' in pl, pl[:200])
ps = await ev("JSON.stringify(Sienna.Simulation.inputParametersOf('models/rec').map(p=>[p.label,p.kind,p.shape]))")
await check('its parameter is shaped one per record', ps == '[["rec/v","fixed",["records"]]]', ps)
await ev("Sienna.documents.openOrShow(app, 'models/rec')"); await sleep(2)
await ev("app.addPanel({title:'R', widget:'parameters', ref:'models/rec'})"); await sleep(1.2)
async def rec_run():
    await ev("(()=>{Sienna.Simulation.setSetting('runLength', 2); return Sienna.Simulation.viewFor('models/rec').loadOwn('models/rec').catch(e=>e.message)})()")
    for i in range(120):
        if await ev("Sienna.Simulation.status") in ('ready', 'error') and i > 4: break
        await sleep(0.5)
    return await ev("""(async()=>{const S=Sienna.Simulation; const cs=S.components;
      const id=k=>Object.keys(cs).find(i=>cs[i].captpath==='/'+k);
      const t=id('total'), n=id('n'); const rows=[];
      const off=S.subscribe(e=>{ if(e.type==='data' && e.values && t in e.values) rows.push(e.values[t]+'/'+e.values[n]) });
      S.addTarget('r1', t); S.addTarget('r2', n); await S.reset(); S.start();
      for(let i=0;i<60 && S.status==='running';i++) await new Promise(r=>setTimeout(r,250));
      off(); S.removeTarget('r1'); S.removeTarget('r2'); return S.status+' '+(rows[0]||'')})()""")
await ev("$('.slx-params').last().parameters('instance')._read(%s, 'rec.parameters.json')" % json.dumps(json.dumps({'submodels': {'rec': {'variables': {'v': [1, 2, 3, 4]}}}}))); await sleep(0.8)
r = await rec_run()
await check('four records: total 10, n 4', r == 'ready 10/4', r)
xml = '<?xml version="1.0"?><spf simile_version="7.5"><submodel label="top"><variables></variables><submodels><submodel label="rec"><variables><byte_array label="v" type="REAL"><value index="1" val="RECORDS"/><![CDATA[%s]]></byte_array></variables><submodels></submodels></submodel></submodels></submodel></spf>'
blob = base64.b64encode(struct.pack('<i', 3) + struct.pack('<3d', 2, 2, 2)).decode()
await ev("$('.slx-params').last().parameters('instance')._read(%s, 'rec.spf')" % json.dumps(xml % blob)); await sleep(0.8)
r = await rec_run()
await check("Simile's XML records: three, total 6", r == 'ready 6/3', r)
# A variable parameter with no value but a range runs at the middle of it
# (Robert, 2026-11-02): m in 2..8, r = 10m, so r = 50; not "needed".
await ev("""(()=>{const d=Sienna.Diagram.create('models/mid',{name:'mid'});
  const p=d.addNode('variable',{label:'m',props:{min:'2',max:'8',paramKind:'variable'},x:100,y:100});
  const q=d.addNode('variable',{label:'r',props:{value:'m*10'},x:220,y:100}); d.addInfluence(p,q); return 1})()""")
await ev("Sienna.documents.openOrShow(app, 'models/mid')"); await sleep(2)
await ev("(()=>{ return Sienna.Simulation.viewFor('models/mid').loadOwn('models/mid').catch(e=>e.message)})()")
for i in range(60):
    if await ev("Sienna.Simulation.status") in ('ready', 'error') and i > 2: break
    await sleep(0.5)
r = await ev("(()=>{const cs=Sienna.Simulation.components; const id=Object.keys(cs).find(i=>cs[i].captpath==='/r'); return Sienna.Simulation.query([id]).then(v=>Sienna.Simulation.status+' '+JSON.stringify(Object.values(v)))})()")
await check('no value, a range: runs at its middle', r == 'ready [50]', r + ' ' + str(await ev("Sienna.Simulation.message")))

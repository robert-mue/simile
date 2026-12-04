#!/usr/bin/env python3
"""Check simile's structure patterns (examples/patterns/): each is a tiny model
of one construct, with the values it must give worked out by hand, or - for a
known limit of the engine - the failure it must still give.

Run it from the simile folder:
  python3 tools/check_patterns.py
        every pattern
  python3 tools/check_patterns.py nested-population-movement event-memory
        only these

For each pattern folder examples/patterns/<name>/ it reads
  <name>.json           the model
  <name>.expected.json  {"expect": "pass", "values": {"total": {"1": 78, "2": 30}},
                         "tolerance": 1e-9 (optional), "working": "how the values were worked out"}
                     or {"expect": "fail", "fails_with": "text in the failure", "why": "..."}
runs them all through tools/check_models.py (load, completeness, export,
C++, compile, run; nothing in it changed) with --csv, and then says, pattern
by pattern:
  RIGHT      it ran and every expected value is right
  WRONG      it ran but a value differs (it shows which)
  BROKEN     it should run but failed (check_models' reason)
  STILL FAILS  a known limit, failing as recorded: as it should
  NOW WORKS  a known limit that runs now: the engine has changed - update the
             reference (help/model-file-reference.md) and the pattern notes
Values are compared at the times given, relative to the larger: |a-b| <= tol * max(|a|,|b|,1).
Written 2026-12-04 by Claude (structure patterns, with Robert).
"""
import csv, json, os, subprocess, sys, tempfile

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PATTERNS = os.path.join(REPO, 'examples', 'patterns')


def main():
    wanted = sys.argv[1:]
    names = sorted(n for n in os.listdir(PATTERNS)
                   if os.path.isfile(os.path.join(PATTERNS, n, n + '.json')) and (not wanted or n in wanted))
    if not names:
        sys.exit('No patterns found' + (' named ' + ', '.join(wanted) if wanted else ' in ' + PATTERNS))
    work = tempfile.mkdtemp(prefix='patterns-')
    files = [os.path.join(PATTERNS, n, n + '.json') for n in names]
    report = os.path.join(work, 'report.txt')
    print('Checking %d patterns with tools/check_models.py ...' % len(names))
    subprocess.run([sys.executable, os.path.join(REPO, 'tools', 'check_models.py')] + files +
                   ['--csv', work, '--report', report], cwd=REPO, stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT)
    sections = read_report(report)

    lines, ok = [], 0
    for n in names:
        exp = json.load(open(os.path.join(PATTERNS, n, n + '.expected.json')))
        fails = [l for l in sections.get(n, []) if 'FAIL' in l]
        ran = n in sections and not fails
        if exp.get('expect') == 'fail':
            if ran:
                lines.append('NOW WORKS    %s: a known limit that runs now - update the reference and notes' % n)
            elif any(exp.get('fails_with', '') in l for l in fails):
                lines.append('STILL FAILS  %s (as it should: %s)' % (n, exp.get('fails_with')))
                ok += 1
            else:
                lines.append('BROKEN       %s: fails, but not as recorded (%s): %s' % (
                    n, exp.get('fails_with'), fails[0] if fails else 'not checked'))
            continue
        if not ran:
            lines.append('BROKEN       %s: %s' % (n, fails[0].strip() if fails else 'not checked (did the check stop?)'))
            continue
        series = read_csv(os.path.join(work, n + '.csv'))
        tol = exp.get('tolerance', 1e-9)
        wrong = []
        for var, at in exp['values'].items():
            for t, want in at.items():
                got = series.get(float(t), {}).get(var)
                if got is None:
                    wrong.append('%s at t=%s missing' % (var, t))
                elif abs(got - want) > tol * max(abs(got), abs(want), 1.0):
                    wrong.append('%s at t=%s is %r, should be %r' % (var, t, got, want))
        if wrong:
            lines.append('WRONG        %s: %s' % (n, '; '.join(wrong)))
        else:
            lines.append('RIGHT        %s' % n)
            ok += 1
    print('\n'.join(lines))
    print('\n%d of %d as they should be.' % (ok, len(names)))
    sys.exit(0 if ok == len(names) else 1)


def read_report(path):
    """check_models' report: '== <file>' then that model's lines; keyed by model name."""
    out, cur = {}, None
    try:
        text = open(path).read().splitlines()
    except OSError:
        return out
    for line in text:
        if line.startswith('== ') and line.endswith('.json'):
            cur = os.path.basename(line[3:])[:-5]
            out[cur] = []
        elif cur and line.startswith('  '):
            out[cur].append(line)
    return out


def read_csv(path):
    """time -> {variable label: value}, from check_models' --csv file."""
    rows = {}
    try:
        for r in csv.DictReader(open(path)):
            t = float(r.pop('time'))
            rows[t] = {k.split('/')[-1]: float(v) for k, v in r.items() if v not in ('', None)}
    except OSError:
        pass
    return rows


if __name__ == '__main__':
    main()

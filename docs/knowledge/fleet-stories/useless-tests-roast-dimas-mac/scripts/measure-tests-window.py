"""what tests cost over a window of days, so before and after read the same way.
usage: python3 measure-tests-window.py <from YYYY-MM-DD> <to, exclusive>"""
import json, os, statistics as st, subprocess, sys
from datetime import datetime

start, end = sys.argv[1], sys.argv[2]
state = os.path.expanduser('~/.local/state/x/')


def rows(name):
    for line in open(state + name, errors='replace'):
        cells = line.rstrip('\n').split('\t')
        if start <= cells[0][:10] < end:
            yield cells


def spread(label, xs, unit='s'):
    xs = sorted(xs)
    if not xs:
        return print(f'- {label}: no rows')
    print(f'- {label}: median {st.median(xs):.0f} {unit}, slowest tenth from {xs[int(len(xs) * 0.9)]:.0f} {unit}, worst {xs[-1]:.0f} {unit}, {len(xs)} runs')


queue = list(rows('gate-queue.log'))
door = lambda slot, verb: [int(r[3]) + int(r[4]) for r in queue if r[2] == slot and r[7].startswith(verb)]
spread('a commit in frame, wait included', door('checkout', 'x lane commit'))
spread('a push, wait included', door('gate', 'x lane push'))

spread("a commit's own tests", [int(r[6]) for r in rows('test-commit.log') if r[3] == 'related' and not r[2].startswith('worktree')])

pushes = []
for name in os.listdir(state + 'turbo-runs'):
    if start <= f'{name[:4]}-{name[4:6]}-{name[6:8]}' < end:
        tasks = json.load(open(state + 'turbo-runs/' + name))['tasks']
        pushes.append(sum((t['execution']['endTime'] - t['execution']['startTime']) / 1000 for t in tasks if t['cache']['status'] != 'HIT' and t.get('execution')))
if pushes:
    # until 22 Dec 2026 a push wrote these records; since FRM-780 a push runs no suite and a finished piece writes them
    print(f'- suites whole, on a push until 22 Dec, at a piece\'s end since: {sum(pushes) / 60:.0f} min in all, {len(pushes)} runs with a record')

cpu = [r for r in rows('gate-queue-cpu.log') if r[7] != '-']
active = len({r[0][:10] for r in queue}) or 1
commits = len(door('checkout', 'x lane commit')) or 1
total = sum(float(r[7]) for r in cpu)
print(f'- cpu of queued test runs, pushes not counted: {total / 60 / active:.0f} cpu-min a day over {active} active days, {total / commits:.0f} cpu-s per commit made; cc mods are {100 * sum(float(r[7]) for r in cpu if r[2] == "1") / (total or 1):.0f} % of it')
go = [float(r[3]) for r in rows('test-cpu-budget.log') if r[2] == 'x-go']
print(f'- go tests: {sum(go) / 60 / active:.0f} cpu-min an active day, {len(go) / active:.0f} runs')

loads = [float(r[1]) for r in rows('gate-steps.log')]
print(f'- checks started on a full mac (load 20 or more): {100 * sum(x >= 20 for x in loads) / len(loads):.0f} % of {len(loads)}, median load {st.median(loads):.0f}')

out = subprocess.run(['gh', 'run', 'list', '-R', 'dvakatsiienko/frame', '--workflow', 'ci.yml', '--branch', 'main', '--created', f'{start}..{end}', '--limit', '1000', '--json', 'conclusion,createdAt,updatedAt'], capture_output=True, text=True).stdout
runs = [r for r in json.loads(out or '[]') if start <= r['createdAt'][:10] < end]
when = lambda s: datetime.fromisoformat(s.replace('Z', '+00:00'))
spread('github, push to green', [(when(r['updatedAt']) - when(r['createdAt'])).total_seconds() for r in runs if r['conclusion'] == 'success'])
count = lambda c: sum(r['conclusion'] == c for r in runs)
print(f"- github runs on main: {len(runs)}, green {count('success')}, red {count('failure')}, cancelled {count('cancelled')}")

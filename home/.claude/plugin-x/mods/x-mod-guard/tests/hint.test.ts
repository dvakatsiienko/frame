import type { FsEntry, On } from 'claude-code';

import { type Engine, expect, mock, test } from './shared-boot.ts';
import { liveStore } from './store.ts';

function world(on: On, cwd = '/repo', listed: FsEntry[] = []) {
  mock.clock(on, { now: 1_000_000 });
  mock.store(on);
  const ran: string[] = [];
  on('session.id', () => ({ value: 'a1a1a1a1-0000' }));
  on('session.cwd', () => ({ value: cwd }));
  on('env.get', () => ({ value: '/home' }));
  on('fs.exists', () => ({ value: true }));
  on('fs.list', () => ({ value: listed }));
  on('tool.call', (_$, e) => {
    ran.push('command' in e ? String(e.command) : '');

    return { result: {}, text: 'ran' };
  });

  return { ran };
}

const bash = ($: Engine, command: string) =>
  $.tool.call({ command, tool: 'Bash' });
const hinted = (context: readonly string[] | undefined, verb: string) =>
  (context ?? []).filter((l) => l.includes(`hint: \`${ verb }`));

const chainHint = (context: readonly string[] | undefined) =>
  (context ?? []).filter((l) => l.includes('run_in_background: true'));

for (const typed of [
  'x lane commit m -- a.ts',
  'x lane push --apply',
  'x/bin/x lane push --apply',
  'cd /repo && x lane commit m -- a.ts',
] as const)
  test(`a foreground chain runs with one hint naming run_in_background: ${ typed }`, async ($, on) => {
    const w = world(on);
    const r = await bash($, typed);
    expect(w.ran).toEqual([ typed ]);
    expect(chainHint(r.context)).toHaveLength(1);
  });

for (const typed of [
  'x lane gate m',
  'echo x lane commit',
  'x lane commit m -- a.ts # fg-ok: a one-file doc',
] as const)
  test(`no chain hint: ${ typed }`, async ($, on) => {
    world(on);
    const r = await bash($, typed);
    expect(chainHint(r.context)).toHaveLength(0);
  });
test('a chain already in the background gets no hint', async ($, on) => {
  world(on);
  const r = await $.tool.call({
    command:           'x lane commit m -- a.ts',
    run_in_background: true,
    tool:              'Bash',
  });
  expect(chainHint(r.context)).toHaveLength(0);
});

const waitHint = (context: readonly string[] | undefined) =>
  (context ?? []).filter((l) => l.includes('holds the session on another job'));

for (const typed of [
  "sed -n 425,500p a.mjs; until ! pgrep -f 'kit.sh canvas 5401' >/dev/null; do sleep 3; done; tail -22 b8a3ewdj0.output",
  'while [ "$(wc -l < $S/kit88/sum.txt)" -lt 60 ] && [ $SECONDS -lt 100 ]; do sleep 5; done; wc -l < $S/kit88/sum.txt',
  'while kill -0 4242 2>/dev/null; do sleep 2; done',
  'until [[ -s out.txt && $SECONDS -gt 5 ]]; do sleep 1; done',
  'while [[ $SECONDS -lt 100 && ! -s out.txt ]]; do sleep 5; done',
  'until (( $(wc -l < out.txt) >= 60 )); do sleep 5; done',
  'end=9; while (( $(date +%s) < end )); do if grep -q finished o.txt; then break; fi; sleep 5; done',
  'while true; do s=$(gh run view 12 --json status -q .status); [ "$s" = completed ] && break; sleep 20; done',
  'bash -c "until test -f out.txt; do sleep 1; done"',
  "until [ -f o ]; do sleep 1; done; git commit -m 'fix (for x) & y'",
  'for i in $(seq 30); do grep -q x o && exit 0; sleep 5; done',
  "until sed -n '$p' out.txt | grep -q end; do sleep 5; done",
  'for i in $(seq 1 55); do grep -q "exited with code" $O && break; sleep 5; done',
  '(bun work.ts > o.txt; echo end >> o.txt) & until grep -q end o.txt; do sleep 2; done',
  'while :; do s=$(gh run view 1 --jq .status); case "$s" in completed*) echo ok; break ;; esac; sleep 30; done',
  'until false; do case $(cat o) in (a|b) exit ;; *) sleep 5 ;; esac; done',
  'until x gh pr 5 | grep -q MERGED; do sleep 30; done',
] as const)
  test(`a foreground loop that waits on another job runs with one hint: ${ typed }`, async ($, on) => {
    const w = world(on);
    const first = await bash($, typed);
    const second = await bash($, typed);
    expect([
      w.ran,
      waitHint(first.context).length,
      waitHint(second.context).length,
    ]).toEqual([[ typed, typed ], 1, 0 ]);
  });

for (const typed of [
  'sleep 5; tail -3 out.txt',
  'until curl -sf -o /dev/null localhost:3020; do sleep 0.3; done',
  'while [ -s queue.txt ]; do bun work.ts; sleep 1; done',
  'while kill -0 42; do date >> seen.txt; sleep 1; done',
  'while pgrep x; do kill 42; sleep 1; done',
  "while grep -q a a.txt; do sed -i '' 1d a.txt; sleep 1; done",
  'for f in a.txt b.txt; do cat $f; sleep 1; done',
  'for i in $(seq 5); do bun work.ts $i && break; cat out.txt; sleep 2; done',
  'while [ $SECONDS -lt 9 ]; do sleep 1; done',
  'until [ -f out.txt ]; do sleep 1; done & bun work.ts',
  '(until [ -f out.txt ]; do sleep 1; done; echo ok) &',
  '(until [ -f o ]; do sleep 1; done) > log 2>&1 &',
  '{ until [ -f o ]; do sleep 1; done; echo ok; } &',
  "nohup bash -c 'until [ -f o ]; do sleep 1; done; bun next.ts' > log 2>&1 &",
  'until [ -f o ]; do sleep 1; done && bun next.ts "$(cat o)" &',
  '(until [ -f o ]; do sleep 1; done; echo ok) | tee log &',
  "{ bash -c 'until [ -f o ]; do sleep 1; done'; echo ok; } &",
  'while (( $(bun work.ts) < 9 )); do cat o; sleep 1; done',
  'while grep -q a a.txt; do sed -i.bak 1d a.txt; sleep 1; done',
  'while grep -q a q; do gh api repos/o/r/issues/1/comments -fbody=hi; sleep 5; done',
  'while [ -s queue ]; do until [ -f ready ]; do sleep 1; done; bun work.ts; done &',
  'while true; do cat o; sleep 1; while [ -f b ]; do cat b; done; bun work.ts; done',
  'while :; do s=$(cat o); case $s in done*) break ;; *) bun work.ts ;; esac; sleep 1; done',
  "cat > w.sh <<'E'\nuntil [ -f out.txt ]; do sleep 1; done\nE",
  'echo "until [ -f out.txt ]; do sleep 1; done"',
  'zsh w.sh # until it is there, sleep',
  'until [ -f out.txt ]; do sleep 1; done # fg-ok: two seconds at most',
] as const)
  test(`no wait hint: ${ typed }`, async ($, on) => {
    world(on);
    const r = await bash($, typed);
    expect(waitHint(r.context)).toHaveLength(0);
  });

for (const [ who, call ] of [
  [ 'in the background', { run_in_background: true, tool: 'Bash' }],
  [ 'in a Monitor', { description: 'd', timeout_ms: 1000, tool: 'Monitor' }],
  [ 'of a subagent card', { agentId: 'a1', tool: 'Bash' }],
] as const)
  test(`a waiting loop ${ who } gets no hint`, async ($, on) => {
    world(on);
    const r = await $.tool.call({
      ...call,
      command: 'until [ -f out.txt ]; do sleep 1; done',
    });
    expect(waitHint(r.context)).toHaveLength(0);
  });

const pipeHint = (context: readonly string[] | undefined) =>
  (context ?? []).filter((l) => l.includes('lose their exit'));

for (const typed of [
  'x lane commit m -- a.ts | tail -3',
  'x lane commit m -- a.ts 2>&1 | tail -6 | cut -c1-900',
  'x lane push --apply 2>&1 | grep -v ok | head -5',
  'x lane commit m -- a.ts; x lane push --apply | tail -1',
] as const)
  for (const isBackground of [ false, true ])
    test(`a lane call cut short gets the pipe hint alone${ isBackground ? ', in the background' : '' }: ${ typed }`, async ($, on) => {
      const w = world(on);
      const r = await $.tool.call({
        command: typed,
        tool:    'Bash',
        ...(isBackground ? { run_in_background: true } : {}),
      });
      expect([
        w.ran,
        pipeHint(r.context).length,
        chainHint(r.context).length,
      ]).toEqual([[ typed ], 1, 0 ]);
    });

for (const typed of [
  'x lane commit m -- a.ts > /tmp/o 2>&1; echo "exit $?"; tail -3 /tmp/o',
  'x lane commit m -- a.ts | jq .data',
  'x lane gate m | tail -3',
  'x lane commit --help | head -12',
  'git log | tail -3',
  'set -o pipefail; x lane push --apply | tail -3',
] as const)
  test(`no pipe hint: ${ typed }`, async ($, on) => {
    world(on);
    const r = await bash($, typed);
    expect(pipeHint(r.context)).toHaveLength(0);
  });

const PR_READS = [
  'gh pr view 12',
  'gh pr checks 12',
  'gh api repos/o/r/pulls/12/comments',
  'gh api -X GET repos/o/r/pulls',
] as const;

for (const typed of PR_READS)
  test(`a raw pr read runs with an x gh pr hint: ${ typed }`, async ($, on) => {
    const w = world(on);
    const r = await bash($, typed);
    expect(w.ran).toEqual([ typed ]);
    expect(hinted(r.context, 'x gh pr')).toHaveLength(1);
  });

const LANE = [
  [ '/home/frame', 'git add a.ts' ],
  [ '/home/frame/x', 'git commit -m m -- a.ts' ],
  [ '/repo', 'git -C /home/projects/bytes add a.ts' ],
  [ '/repo', 'cd ~/frame && git add a.ts' ],
] as const;

for (const [ cwd, typed ] of LANE)
  test(`a raw git add or commit in frame or bytes runs with an x lane commit hint: ${ typed }`, async ($, on) => {
    const w = world(on, cwd);
    const r = await bash($, typed);
    expect(w.ran).toEqual([ typed ]);
    expect(hinted(r.context, 'x lane commit')).toHaveLength(1);
  });

const QUIET = [
  [ '/repo', 'git add a.ts' ],
  [ '/repo', 'git commit -m m -- a.ts' ],
  [ '/home/frame', 'git status' ],
  [ '/home/frame', 'x lane commit m.txt -- a.ts # fg-ok: a quiet row' ],
  [ '/home/frame', "echo 'git add a.ts and gh pr view 1'" ],
  [ '/home/frame', "cat <<'EOF'\ngit add a.ts\ngh pr view 1\nEOF" ],
  [ '/repo', 'x gh pr 12' ],
  [ '/repo', 'x as codie -- gh pr view 12' ],
  // FRM-519 item 11: a --json read already wants fields x gh pr would not hand it
  [ '/repo', 'cd /repo && gh pr view 3 --json title | jq .title' ],
  [ '/repo', 'gh pr view 3 --json=state' ],
  [ '/repo', 'gh pr checks 3 --json name,bucket' ],
  [ '/repo', 'gh pr create --fill' ],
  [ '/repo', 'gh api repos/o/r/issues/12' ],
  [ '/repo', 'gh api -X POST repos/o/r/pulls/12/comments' ],
  [ '/repo', 'gh api repos/o/r/pulls -f title=t' ],
] as const;

for (const [ cwd, typed ] of QUIET)
  test(`no hint for: ${ typed }`, async ($, on) => {
    world(on, cwd);
    const r = await bash($, typed);
    expect(hinted(r.context, 'x ')).toEqual([]);
  });

// FRM-519 item 11: the hint fired 187 times in one session; once a session is its whole job
test('two raw pr reads in one session hint once', async ($, on) => {
  world(on);
  const first = await bash($, 'gh pr view 12');
  const second = await bash($, 'gh pr checks 12');
  expect([
    hinted(first.context, 'x gh pr').length,
    hinted(second.context, 'x gh pr').length,
  ]).toEqual([ 1, 0 ]);
});

// FRM-729: the edit, chain and gojq hints follow the pr hint's way; one heard never quiets another
for (const [ typed, words ] of [
  [ "sd -F 'a' 'b' x.ts", 'goes through `Edit`' ],
  [ 'x lane push', 'run_in_background' ],
  [ "gh api user --jq '.login'", 'gojq' ],
] as const)
  test(`a hint heard once stays quiet for the session: ${ typed }`, async ($, on) => {
    world(on, '/home/frame');
    await bash($, 'gh pr view 12');
    const count = async () =>
      ((await bash($, typed)).context ?? []).filter((l) => l.includes(words))
        .length;
    expect([ await count(), await count() ]).toEqual([ 1, 0 ]);
  });

test("a subagent's hint leaves the main thread its own", async ($, on) => {
  world(on);
  await $.tool.call({
    agentId: 'a1',
    command: 'gh pr view 12',
    tool:    'Bash',
  } as never);
  const main = await bash($, 'gh pr view 12');
  expect(hinted(main.context, 'x gh pr')).toHaveLength(1);
});

// the hunt's A4-14: a mark per session piled up in the shared store, pruned by nothing
test('the pr hint leaves nothing in the shared store', async ($, on) => {
  const store = liveStore(on);
  mock.clock(on, { now: 1_000_000 });
  on('fs.exists', () => ({ value: true }));
  on('fs.list', () => ({ value: [] }));
  on('session.id', () => ({ value: 'a1a1a1a1-0000' }));
  on('session.cwd', () => ({ value: '/repo' }));
  on('env.get', () => ({ value: '/home' }));
  on('tool.call', () => ({ result: {}, text: 'ran' }));
  const r = await bash($, 'gh pr view 12');
  expect([ hinted(r.context, 'x gh pr').length, [ ...store.keys() ]]).toEqual([
    1,
    [],
  ]);
});

// FRM-812: 30 hand reads of 28 Dec, sorted, set the two lists
const TOLD = '~/.claude/projects/-home-frame/a1b2c3d4-1.jsonl';

for (const typed of [
  `jq -r 'select(.timestamp>"2026-12-28T10")|.message.content[]?.text' ${ TOLD }`,
  `T=${ TOLD }; jq -r '.message.content' "$T" | cut -c1-900`,
  `grep -oE '.{250}late read.{350}' ${ TOLD } | sort -u | head -8`,
  `rg -i 'snow' ~/.claude/projects/*/a1b2c3d4*.jsonl`,
  `tail -40 ${ TOLD } | jq -r '.message.content[]?.text'`,
  `grep 'snow' ${ TOLD } | jq -c .`,
  `rg -e snow ${ TOLD }`,
])
  test(`a hand search of a transcript names the thread search: ${ typed }`, async ($, on) => {
    const w = world(on);
    const first = await bash($, typed);
    const second = await bash($, typed);
    expect([
      w.ran.length,
      hinted(first.context, 'x thread search').length,
      hinted(second.context, 'x thread search').length,
    ]).toEqual([ 2, 1, 0 ]);
  });

for (const typed of [
  `grep -c 'snow' ${ TOLD }`,
  `grep 'snow' ${ TOLD } | wc -l`,
  `rg -o 'held' ${ TOLD } | sort | uniq -c`,
  `jq -r '.message.content' ${ TOLD } | grep -c snow`,
  `grep '"type":"user"' ${ TOLD } | jq -s length`,
  "rg '/.claude/projects/.*.jsonl' x/go",
  `jq -s 'map(.message.usage.output_tokens)|add' ${ TOLD }`,
  `jq -r '.message.model' ${ TOLD }`,
  `python3 - <<'E'\nfor l in open('/home/.claude/projects/-home-frame/a1b2c3d4-1.jsonl'): print(l)\nE`,
  `sed -n 298p ${ TOLD } | jq -r '.message.content[]?.text'`,
  "x thread search a1b2c3d4 'snow'",
  `echo "grep snow ${ TOLD }"`,
  `ls -la ${ TOLD }`,
  "grep 'snow' ~/.claude/shelf/logs/comms-log.jsonl",
])
  test(`no search hint: ${ typed.split('\n')[ 0 ] }`, async ($, on) => {
    world(on);
    const r = await bash($, typed);
    expect(hinted(r.context, 'x thread search')).toHaveLength(0);
  });

// FRM-394: gh's --jq is gojq, not jq
for (const typed of [
  "gh pr view 3 --json title --jq '.title'",
  "gh api repos/o/r --jq='.name'",
  "gh api repos/o/r -q '.name'",
])
  test(`a gh --jq call runs with a gojq hint: ${ typed }`, async ($, on) => {
    const w = world(on);
    const r = await bash($, typed);
    expect([ w.ran, hinted(r.context, 'gh --jq').length ]).toEqual([[ typed ], 1 ]);
  });

test('gh --json piped into jq gets no gojq hint', async ($, on) => {
  world(on);
  const r = await bash($, "gh pr view 3 --json title | jq '.title'");
  expect(hinted(r.context, 'gh --jq')).toHaveLength(0);
});

/* PK-67: the three warnings */

const HOME_REPO = '/home/frame';
const edited = (context: readonly string[] | undefined) =>
  (context ?? []).filter((l) => l.includes('goes through `Edit`'));

for (const typed of [
  "sd -F 'a' 'b' x.ts",
  "sed -i '' 's/a/b/' x.ts",
  "python3 - <<'EOF'\nopen('x.ts', 'w').write(s)\nEOF",
  "perl -pi -e 's/a/b/' x.ts",
])
  test(`a scripted replace into a repo file names Edit: ${ typed.split('\n')[ 0 ] }`, async ($, on) => {
    const w = world(on, HOME_REPO);
    const r = await bash($, typed);
    expect([ w.ran, edited(r.context).length ]).toEqual([[ typed ], 1 ]);
  });

// FRM-472: a replacer that only reads (`sed -n`) beside a write it did not make (`curl -o`) is no scripted replace
test('a read-only sed beside a curl -o runs unhinted', async ($, on) => {
  world(on, HOME_REPO);
  const r = await bash($, 'curl -so x.ts https://e.com/x && sed -n 1p x.ts');
  expect(edited(r.context)).toEqual([]);
});

test('a scripted replace outside the repos runs unhinted', async ($, on) => {
  world(on, '/tmp/scratch');
  const r = await bash($, "sd -F 'a' 'b' x.ts");
  expect(edited(r.context)).toEqual([]);
});

test('an append into a repo file runs with no Edit hint', async ($, on) => {
  const w = world(on, HOME_REPO);
  const r = await bash($, 'echo hi >> x.ts');
  expect([ w.ran, edited(r.context) ]).toEqual([[ 'echo hi >> x.ts' ], []]);
});

const echoed = (context: readonly string[] | undefined) =>
  (context ?? []).filter((l) => l.includes("zsh's `echo`"));

test("echo of json names zsh's escapes and printf", async ($, on) => {
  world(on);
  const r = await bash($, `echo '{"text":"a\\nb"}' | jq .`);
  expect(echoed(r.context)).toHaveLength(1);
});

test('echo of plain words gets no json hint', async ($, on) => {
  world(on);
  const r = await bash($, 'echo hi there');
  expect(echoed(r.context)).toEqual([]);
});

const looped = (context: readonly string[] | undefined) =>
  (context ?? []).filter((l) => l.includes('`claude -p` inside `while read`'));

test('claude -p inside while read names </dev/null', async ($, on) => {
  world(on);
  const r = await $.tool.call({
    // a prompt filled by `read` is pane-proof's to refuse, so the loop's prompt here is literal
    command:           'ls | while read f; do claude -p "say hi"; done',
    run_in_background: true,
    tool:              'Bash',
  });
  expect(looped(r.context)).toHaveLength(1);
});

test('claude -p inside while read with </dev/null runs unhinted', async ($, on) => {
  world(on);
  const r = await $.tool.call({
    command:           'ls | while read f; do claude -p "say $f" </dev/null; done',
    run_in_background: true,
    tool:              'Bash',
  });
  expect(looped(r.context)).toEqual([]);
});

const RG_MISSES = [
  [ '/repo', "rg -l 'x:shape' /home/frame" ],
  [ '/home/frame', "rg -n 'shape-idea'" ],
  [ '/repo', "rg -c 'foo' /home/frame/home" ],
  [ '/home/frame', "rg -l 'x' --glob '*.py' ." ],
] as const;

for (const [ cwd, typed ] of RG_MISSES)
  test(`an rg that skips dot dirs runs with a --hidden hint: ${ typed }`, async ($, on) => {
    const w = world(on, cwd);
    const r = await bash($, typed);
    expect(w.ran).toEqual([ typed ]);
    expect(hinted(r.context, 'rg')).toHaveLength(1);
  });

const RG_FINE = [
  [ '/home/frame', "rg --hidden -n 'shape-idea' ." ],
  [ '/home/frame', "rg -uu -l 'x'" ],
  [ '/repo', "rg -n 'foo' src" ],
  [ '/home/frame', "sed -n 1,9p a.md | rg 'status'" ],
  [ '/home/frame', "rg -c 'x' home/.claude/shelf/flawlog/a.md" ],
  [ '/home/frame', "rg -n -e '- dead code' -A1 home/.claude/skills/a.md" ],
  [ '/home/frame', "rg -n -g '!*.jsonl' 'x' src" ],
] as const;

for (const [ cwd, typed ] of RG_FINE)
  test(`an rg that reaches dot dirs or needs none gets no hint: ${ typed }`, async ($, on) => {
    const w = world(on, cwd);
    expect(hinted((await bash($, typed)).context, 'rg')).toHaveLength(0);
    expect(w.ran).toEqual([ typed ]);
  });

/* FRM-729:W23: a whole-tree stash in a checkout another live session works in hints, nothing refused */
function stashWorld(on: On, { cwd = '/repo/sub', isAlive = true } = {}) {
  const w = world(on, '/repo', [
    { isLink: false, kind: 'file', mtimeMs: 0, name: '7.json', size: 1 },
  ]);
  on('fs.read', (_$, e) =>
    e.path === '/home/.claude/sessions/7.json'
      ? { value: JSON.stringify({ cwd, pid: 7, sessionId: 'other' }) }
      : { deny: 'ENOENT' },
  );
  on('process.run', (_$, e) => {
    const out = (stdout: string) => ({
      value: {
        exitCode:          0,
        isStderrTruncated: false,
        isStdoutTruncated: false,
        stderr:            '',
        stdout,
      },
    });
    if (e.argv[ 0 ] === 'ps') return out(isAlive ? '    7\n' : '');
    const dir = String(e.argv[ 2 ]);

    return out(
      dir.startsWith('/repo/.claude/worktrees/x')
        ? '/repo/.claude/worktrees/x\n'
        : '/repo\n',
    );
  });

  return w;
}
const stashHint = (context: readonly string[] | undefined) =>
  (context ?? []).filter((l) => l.includes('sets its uncommitted work aside'));

for (const typed of [
  'git stash',
  'git stash -u',
  'git stash push',
  'git stash push -u -m wip',
  'git stash save wip',
] as const)
  test(`a whole-tree stash in a shared checkout runs with the hint: ${ typed }`, async ($, on) => {
    const w = stashWorld(on);
    const r = await bash($, typed);
    expect([ w.ran, stashHint(r.context).length ]).toEqual([[ typed ], 1 ]);
  });

for (const typed of [
  'git stash list',
  'git stash show',
  'git stash pop',
  'git stash apply',
  'git stash push -- a.ts',
  'git stash push -m wip a.ts',
  'git stash -- a.ts',
  'git stash push --staged',
  'git stash -p',
] as const)
  test(`${ typed } in a shared checkout runs with no stash hint`, async ($, on) => {
    const w = stashWorld(on);
    const r = await bash($, typed);
    expect([ w.ran, stashHint(r.context) ]).toEqual([[ typed ], []]);
  });
test('a stash beside a session in its own worktree runs with no stash hint', async ($, on) => {
  stashWorld(on, { cwd: '/repo/.claude/worktrees/x' });
  expect(stashHint((await bash($, 'git stash')).context)).toEqual([]);
});
test('a stash beside a dead session record runs with no stash hint', async ($, on) => {
  stashWorld(on, { isAlive: false });
  expect(stashHint((await bash($, 'git stash')).context)).toEqual([]);
});
test('a stash beside a session outside the checkout runs with no stash hint', async ($, on) => {
  stashWorld(on, { cwd: '/elsewhere' });
  expect(stashHint((await bash($, 'git stash')).context)).toEqual([]);
});

import { expect, test } from './shared-boot.ts';
import { NOW, type Tick, bash, tickOn, world } from './ticks-world.ts';

// FRM-580 and FRM-566 took two ticks or a raw api call for one sign: now the label and the body line run as written
for (const command of [
    'x linear set FRM-9 --add-label signed',
    'x linear body FRM-9 --set /tmp/b.md',
    'x lane merge-auto 104 --apply --dima-ok 104',
])
    test(`a sign or merge-auto call meets no guard: ${command}`, async ($, on) => {
        const { ran } = world(on);
        expect([(await bash($, command)).deny, ran]).toEqual([
            undefined,
            [command],
        ]);
    });

test('his tick quoting git branch -D foo runs it once; a second run is refused', async ($, on) => {
    const { ran } = world(on, [tickOn('git branch -D foo')]);
    expect((await bash($, 'git branch -D foo')).deny).toBeUndefined();
    expect((await bash($, 'git branch -D foo')).deny).toContain(
        'git branch -D',
    );
    expect(ran).toEqual(['git branch -D foo']);
});

// parallel calls of one turn each read the spent list before the other wrote it (the hunt's bugs-cc 47)
test('two calls at once on one tick: exactly one runs', async ($, on) => {
    const { ran } = world(on, [tickOn('git branch -D foo')]);
    const answers = await Promise.all([
        bash($, 'git branch -D foo'),
        bash($, 'git branch -D foo'),
    ]);
    expect(answers.filter((a) => a.deny === undefined).length).toBe(1);
    expect(ran).toEqual(['git branch -D foo']);
});

test('two different ticked calls at once are both spent', async ($, on) => {
    const { ran } = world(on, [
        tickOn('git branch -D foo'),
        tickOn('git branch -D bar', 'o2'),
    ]);
    const both = () =>
        Promise.all([
            bash($, 'git branch -D foo'),
            bash($, 'git branch -D bar'),
        ]);
    await both();
    expect((await both()).filter((a) => a.deny === undefined)).toEqual([]);
    expect(ran.length).toBe(2);
});

// the near-misses of a tick's match and its spend, each call beside the other
const FOO = 'git branch -D foo';
const FOOBAR = 'git branch -D foobar';
for (const [what, quoted, calls, runs] of [
    ['a tick on the short line, short first', [FOO], [FOO, FOOBAR], [FOO]],
    ['a tick on the short line, long first', [FOO], [FOOBAR, FOO], [FOO]],
    ['a tick on the long line, short first', [FOOBAR], [FOO, FOOBAR], [FOOBAR]],
    ['a tick on the long line, long first', [FOOBAR], [FOOBAR, FOO], [FOOBAR]],
    ['both ticked, short first', [FOO, FOOBAR], [FOO, FOOBAR], [FOO, FOOBAR]],
    ['both ticked, long first', [FOO, FOOBAR], [FOOBAR, FOO], [FOOBAR, FOO]],
    [
        'one line on two asks, called three times',
        [FOO, FOO],
        [FOO, FOO, FOO],
        [FOO, FOO],
    ],
] as const)
    test(`at once, ${what}: only what he quoted runs`, async ($, on) => {
        const { ran } = world(
            on,
            quoted.map((c, i) => tickOn(c, `o${i + 1}`)),
        );
        const answers = await Promise.all(calls.map((c) => bash($, c)));
        expect([
            [...ran].sort(),
            answers.filter((a) => a.deny === undefined).length,
        ]).toEqual([[...runs].sort(), runs.length]);
    });

test('a tick taken back opens nothing, and one given again opens once', async ($, on) => {
    const ticks = [tickOn(FOO)];
    const { ran } = world(on, ticks);
    ticks.length = 0;
    const back = await bash($, FOO);
    ticks.push(tickOn(FOO));
    const again = await Promise.all([bash($, FOO), bash($, FOO)]);
    expect([
        back.deny !== undefined,
        again.filter((a) => a.deny === undefined).length,
        ran,
    ]).toEqual([true, 1, [FOO]]);
});

test('two calls at once on one tick, the one that ran failing: the resend runs once', async ($, on) => {
    const { fail, ran } = world(on, [tickOn(FOO)]);
    fail.add(FOO);
    await Promise.all([bash($, FOO), bash($, FOO)]);
    fail.clear();
    const failed = ran.length;
    const again = [await bash($, FOO), await bash($, FOO)];
    expect([failed, again.map((a) => a.deny === undefined)]).toEqual([
        1,
        [true, false],
    ]);
});

// the agent asks for the line it typed; the rewrite quotes the glob before the tick is read (the hunt's A4-13)
test('his tick quoting the typed spelling runs a rewritten floor line', async ($, on) => {
    const typed = 'git clean -fd --exclude=*.env';
    const { ran } = world(on, [tickOn(typed)]);
    expect((await bash($, typed)).deny).toBeUndefined();
    expect(ran).toEqual(["git clean -fd '--exclude=*.env'"]);
});

test('a ticked command that fails keeps the tick for the retry', async ($, on) => {
    const { fail, ran } = world(on, [tickOn('git branch -D foo')]);
    fail.add('git branch -D foo');
    await bash($, 'git branch -D foo');
    fail.clear();
    expect((await bash($, 'git branch -D foo')).deny).toBeUndefined();
    expect(ran.length).toBe(2);
});

// a verdict already reached stands (clio's call on wishkeeper's read): a break past it refuses, never runs unchecked
test('a floor line whose tick lookup throws is refused with its door', async ($, on) => {
    const { ran } = world(on);
    on('state.get', (_$, e, next) =>
        e.plugin === 'x-mod-guard' && e.key === 'spent'
            ? { deny: 'no spent' }
            : next(e),
    );
    expect([(await bash($, 'git reset --hard')).deny, ran]).toEqual([
        expect.stringContaining('git stash push -u -- <your paths>'),
        [],
    ]);
});

test('a ticked floor line whose spend throws is refused, never run', async ($, on) => {
    const { ran } = world(on, [tickOn('git reset --hard')]);
    on('state.set', (_$, e, next) =>
        e.plugin === 'x-mod-guard' && e.key === 'spent'
            ? { deny: 'no spend' }
            : next(e),
    );
    expect([(await bash($, 'git reset --hard')).deny, ran]).toEqual([
        expect.stringContaining('git stash push -u -- <your paths>'),
        [],
    ]);
});

test('a tick quoting another command opens nothing', async ($, on) => {
    const { ran } = world(on, [tickOn('git branch -D foo')]);
    expect((await bash($, 'git branch -D bar')).deny).toBeDefined();
    expect(ran).toEqual([]);
});

test('a tick never opens plain rm', async ($, on) => {
    const { ran } = world(on, [tickOn('rm -rf build')]);
    expect((await bash($, 'rm -rf build')).deny).toContain('trash');
    expect(ran).toEqual([]);
});

const TWO_HOURS = 2 * 60 * 60 * 1000;
// the record's spent key is his press's, gone at 2 h from it: a record read as younger would run the command again
test('a record 20 s younger than his press opens nothing once the press is 2 h old', async ($, on) => {
    const { ran } = world(on, [
        {
            ...tickOn(DROP),
            at: NOW - TWO_HOURS + 15_000,
            pressedAt: NOW - TWO_HOURS - 5_000,
        },
    ]);
    expect((await bash($, DROP)).deny).toBeDefined();
    expect(ran).toEqual([]);
});

test('a tick older than 2 h opens nothing', async ($, on) => {
    const { ran } = world(on, [
        { ...tickOn('git branch -D foo'), at: NOW - TWO_HOURS - 1 },
    ]);
    expect((await bash($, 'git branch -D foo')).deny).toBeDefined();
    expect(ran).toEqual([]);
});

test('his tick on a raw merge runs it while the brake is off', async ($, on) => {
    const { ran } = world(on, [tickOn('gh pr merge 5 --squash')]);
    on('process.run', () => ({
        value: {
            exitCode: 0,
            isStderrTruncated: false,
            isStdoutTruncated: false,
            stderr: '',
            stdout: JSON.stringify({ data: { brake: '' } }),
        },
    }));
    expect((await bash($, 'gh pr merge 5 --squash')).deny).toBeUndefined();
    expect(ran).toEqual(['gh pr merge 5 --squash']);
});

test('his tick on a raw merge stops at a brake that reads on', async ($, on) => {
    const { ran } = world(on, [tickOn('gh pr merge 5 --squash')]);
    on('process.run', () => ({
        value: {
            exitCode: 0,
            isStderrTruncated: false,
            isStdoutTruncated: false,
            stderr: '',
            stdout: JSON.stringify({ data: { brake: 'revert on main' } }),
        },
    }));
    expect((await bash($, 'gh pr merge 5 --squash')).deny).toContain('brake');
    expect(ran).toEqual([]);
});

test('his tick on a release of the brake takes it off', async ($, on) => {
    const command = 'x lane merge-auto 5 --release-brake --dima-ok 5';
    const { ran } = world(on, [tickOn(command)]);
    expect((await bash($, command)).deny).toBeUndefined();
    expect(ran).toEqual([command]);
});

// wisphunter on fc3197ae: a tick on one part of a line never carries a brake release or a stash sweep beside it
test('a tick on one command of a line never takes the brake off beside it', async ($, on) => {
    const { ran } = world(on, [tickOn('git branch -D foo')]);
    const line =
        'x lane merge-auto 5 --release-brake --dima-ok 5; git branch -D foo';
    expect([(await bash($, line)).deny !== undefined, ran]).toEqual([true, []]);
});

test("a brake release behind x's own flags is still read", async ($, on) => {
    const { ran } = world(on);
    const r = await bash(
        $,
        'x --json lane merge-auto 5 --release-brake --dima-ok 5',
    );
    expect([r.deny?.includes('brake'), ran]).toEqual([true, []]);
});

// his newest press in herdr's file counts before x-mod-stash has read it: the call that would read it is the ticked
// command itself. each row: when the stash's orbit has the ask pressed (none once a turn ended), and the presses there
const PRESSES = '/home/.claude/shelf/orbit-ticks/t1t1t1t1-0000.jsonl';
const DROP = 'git branch -D foo';
for (const [how, pressedAt, presses, runs] of [
    ['its press alone in the file', NOW - 9, [['o1', 'tick', -9]], 1],
    [
        'taken back since',
        NOW - 9,
        [
            ['o1', 'tick', -9],
            ['o1', 'untick', -5],
        ],
        0,
    ],
    ['taken back, its press pruned', NOW - 9, [['o1', 'untick', -5]], 0],
    ['turned to a replay', NOW - 9, [['o1', 'replay', -5]], 0],
    [
        'taken back and ticked again',
        NOW - 9,
        [
            ['o1', 'untick', -5],
            ['o1', 'tick', -3],
        ],
        1,
    ],
    ['another ask taken back', NOW - 9, [['o2', 'untick', -5]], 1],
    ['ticked on the board after an untick', NOW, [['o1', 'untick', -5]], 1],
    ['taken back after its turn ended', undefined, [['o1', 'untick', 0]], 0],
    ['an untick from before the tick', undefined, [['o1', 'untick', -5]], 1],
] as const)
    test(`a tick x-mod-stash recorded, ${how}: its command runs ${runs} times`, async ($, on) => {
        const w = world(on, [tickOn(DROP)]);
        on('state.get', (_$, e, next) =>
            e.plugin === 'x-mod-stash' && e.key === 'orbit'
                ? {
                      value: {
                          value: {
                              asks: [
                                  {
                                      id: 'o1',
                                      isLocked: true,
                                      mark: 'accepted',
                                      pick: 'yes',
                                      pressedAt,
                                      text: tickOn(DROP).text,
                                  },
                              ],
                              turns: 1,
                          },
                          version: 1,
                      },
                  }
                : next(e as never),
        );
        on('fs.read', (_$, e, next) =>
            e.path === PRESSES
                ? {
                      value: presses
                          .map(([id, verdict, at]) =>
                              JSON.stringify({
                                  at: NOW + at,
                                  id,
                                  text: tickOn(DROP).text,
                                  verdict,
                              }),
                          )
                          .join('\n'),
                  }
                : next(e as never),
        );
        // the second call finds what the first left: never one press as two ticks
        await bash($, DROP);
        await bash($, DROP);
        expect(w.ran.filter((c) => c.includes(DROP))).toHaveLength(runs);
    });

// the security read of slice B: the press ran the command, then x-mod-stash recorded it and herdr pruned it from the file
test('a press that ran its command, then recorded and pruned: the record runs nothing more', async ($, on) => {
    const ticks: Tick[] = [];
    const w = world(on, ticks);
    const { text } = tickOn(DROP);
    let file = JSON.stringify({ at: NOW - 3, id: 'o1', text, verdict: 'tick' });
    const asks = [{ id: 'o1', mark: 'accepted', pick: 'yes', text }];
    on('state.get', (_$, e, next) =>
        e.plugin === 'x-mod-stash' && e.key === 'orbit'
            ? { value: { value: { asks, turns: 1 }, version: 1 } }
            : next(e as never),
    );
    on('fs.read', (_$, e, next) =>
        e.path === PRESSES ? { value: file } : next(e as never),
    );
    await bash($, DROP);
    ticks.push({ ...tickOn(DROP), pressedAt: NOW - 3 });
    file = '';
    await bash($, DROP);
    expect(w.ran.filter((c) => c.includes(DROP))).toHaveLength(1);
});

for (const [how, markedAt] of [
    ['already absorbed', NOW - 3],
    ['not absorbed yet', undefined],
] as const)
    test(`a recorded tick he pressed again, ${how}: the command runs once`, async ($, on) => {
        const { text } = tickOn(DROP);
        const w = world(on, [
            { ...tickOn(DROP), at: NOW - 7, pressedAt: NOW - 9 },
        ]);
        const asks = [
            {
                id: 'o1',
                isHerdrMark: true,
                mark: 'accepted',
                markedAt: markedAt ?? NOW - 9,
                pick: 'yes',
                text,
            },
        ];
        on('state.get', (_$, e, next) =>
            e.plugin === 'x-mod-stash' && e.key === 'orbit'
                ? { value: { value: { asks, turns: 1 }, version: 1 } }
                : next(e as never),
        );
        on('fs.read', (_$, e, next) =>
            e.path === PRESSES
                ? {
                      value: JSON.stringify({
                          at: NOW - 3,
                          id: 'o1',
                          text,
                          verdict: 'tick',
                      }),
                  }
                : next(e as never),
        );
        await bash($, DROP);
        await bash($, DROP);
        expect(w.ran.filter((c) => c.includes(DROP))).toHaveLength(1);
    });

test('a second press whose run fails hands back its own tick, never the one a run already spent', async ($, on) => {
    const ticks: Tick[] = [{ ...tickOn(DROP), at: NOW - 7 }];
    const w = world(on, ticks);
    const { text } = tickOn(DROP);
    const asks = [{ id: 'o1', mark: 'accepted', pick: 'yes', text }];
    let file = '';
    on('state.get', (_$, e, next) =>
        e.plugin === 'x-mod-stash' && e.key === 'orbit'
            ? { value: { value: { asks, turns: 1 }, version: 1 } }
            : next(e as never),
    );
    on('fs.read', (_$, e, next) =>
        e.path === PRESSES ? { value: file } : next(e as never),
    );
    await bash($, DROP);
    file = JSON.stringify({ at: NOW - 3, id: 'o1', text, verdict: 'tick' });
    w.fail.add(DROP);
    await bash($, DROP);
    // the turn ended and its mark with it: only the first record is left, and its run is spent
    asks.length = 0;
    w.fail.clear();
    const late = await bash($, DROP);
    expect(late.deny).toBeDefined();
});

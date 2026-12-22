import { MOD_LINES } from '../hooks/quiet.ts';
import {
    CODIE,
    CODIE_SID,
    DAY,
    EVEN,
    FORGED,
    MEMBER,
    MIN,
    PID,
    POLL,
    SENT_1604,
    SID,
    alarmWorld,
    answering,
    busyWorld,
    codiePeer,
    endTurn,
    fromApp,
    fromAppText,
    gluedPrompt,
    heldLine,
    linesFor,
    logOf,
    message,
    noteOf,
    ping,
    quiet,
    say,
    send,
    silentWorld,
    start,
    world,
} from './quiet-helpers.ts';
import { expect, test } from './shared-boot.ts';
import { THREADS_FILE, recordOf, threadsFile } from './threads.ts';
import { turnRows } from './turn-rows.ts';

test('the log names the arm from the switch', async ($, on) => {
    const w = world(on);
    await start($);
    await quiet($, 'off');
    await ping($, 'a');
    const day = new Date(EVEN).toISOString().slice(0, 10);
    expect(w.logLines(day).map((l) => l.arm)).toEqual(['off']);
});

test('each delivery logs its sender, tag, verdict and whether it started a turn', async ($, on) => {
    const w = world(on);
    await start($);
    await ping($, 'step 2 landed');
    await ping($, '[done] landed, final', '🔎 sixth sense');
    const day = new Date(EVEN).toISOString().slice(0, 10);
    expect(
        w
            .logLines(day)
            .map((l) => [l.from, l.tag, l.verdict, l.startedTurn, l.arm]),
    ).toEqual([
        ['☕️ 🔧 codie: mods', 'none', 'held', false, 'on'],
        ['🔎 sixth sense', 'done', 'passed', true, 'on'],
    ]);
});

test('a [done] naming final or linking its pr logs as handed over, a middle one does not', async ($, on) => {
    const w = world(on);
    await start($);
    await ping($, '[done] step 2 landed');
    await ping($, '[done] landed, final');
    await ping($, '[done] https://github.com/o/r/pull/7 at abc1234');
    const day = new Date(EVEN).toISOString().slice(0, 10);
    expect(w.logLines(day).map((l) => l.handedOver === true)).toEqual([
        false,
        true,
        true,
    ]);
});

// FRM-658: every read of the store parses the whole of it, so the log lives in a file a day
test('a logged delivery adds nothing to the store under the log', async ($, on) => {
    const w = world(on);
    await start($);
    await ping($, 'step 2 landed');
    expect([
        logOf(w).length,
        [...w.store.keys()].filter((k) => k.startsWith('quiet-log')),
    ]).toEqual([1, []]);
});

test("a delivery keeps the lines another session wrote to the day's log", async ($, on) => {
    const w = world(on);
    await start($);
    w.seedLog(DAY, [heldLine('🔎 sixth sense', EVEN)]);
    await ping($, 'step 2 landed');
    expect(logOf(w).map((l) => l.from)).toEqual([
        '🔎 sixth sense',
        '☕️ 🔧 codie: mods',
    ]);
});

// FRM-658:W2, dima's ages: the log's files 30 days, a gone session's keys 7
const DAY_MS = 24 * 60 * MIN;
const dayOf = (ago: number) =>
    new Date(EVEN - ago * DAY_MS).toISOString().slice(0, 10);
// the log's dir holds these files, and what the mod removed
const logDir = (names: string[]) => {
    const removed: string[] = [];
    return {
        removed,
        world: {
            listed: {
                '/home/.claude/shelf/quiet-log': names.map((name) => ({
                    mtimeMs: 0,
                    name,
                })),
            },
            run: (argv: readonly string[]) => {
                if (argv[0] === 'trash') removed.push(...argv.slice(1));
                return undefined;
            },
        },
    };
};

test("a day's first log line drops the log's files past 30 days", async ($, on) => {
    const dir = logDir([
        ...Array.from({ length: 40 }, (_, i) => `${dayOf(i + 1)}.jsonl`),
        '2020-notes.md',
    ]);
    world(on, dir.world);
    await start($);
    await ping($, 'step 2 landed');
    expect(dir.removed.sort()).toEqual(
        Array.from(
            { length: 10 },
            (_, i) => `/home/.claude/shelf/quiet-log/${dayOf(i + 31)}.jsonl`,
        ).sort(),
    );
});

test("a day's sends file past 30 days leaves with the log's", async ($, on) => {
    const dir = logDir([`${dayOf(1)}.sends.jsonl`, `${dayOf(35)}.sends.jsonl`]);
    world(on, dir.world);
    await start($);
    await ping($, 'step 2 landed');
    expect(dir.removed).toEqual([
        `/home/.claude/shelf/quiet-log/${dayOf(35)}.sends.jsonl`,
    ]);
});

test("a later log line of the day looks at no file's age", async ($, on) => {
    const dir = logDir([`${dayOf(40)}.jsonl`]);
    const w = world(on, dir.world);
    await start($);
    w.seedLog(DAY, [heldLine('🔎 sixth sense', EVEN)]);
    await ping($, 'step 2 landed');
    expect(dir.removed).toEqual([]);
});

test("a test child's log sits beside its store, the fleet's untouched", async ($, on) => {
    const w = world(on, { isTestChild: true });
    await start($);
    await ping($, 'step 2 landed');
    expect(Object.keys(w.files).filter((f) => f.includes('quiet-log'))).toEqual(
        [`/run/plugin-cache/quiet-log/${DAY}.jsonl`],
    );
});

const GONE_SID = '11111111-1111-4111-8111-111111111111';
const RECENT_SID = '22222222-2222-4222-8222-222222222222';
const LIVE_SID = '33333333-3333-4333-8333-333333333333';
const FAMILIES = [
    'asks:',
    'band-read:',
    'band-refused:',
    'boot:',
    'compacting:',
    'context:',
    'fill:',
    'held:',
    'hot:',
    'join-done:',
    'join-owed:',
    'join-reactions:',
    'join-taken:',
    'model:',
    'waker:',
    'waker-claim:',
    'waker-limit:',
    'waker-rung:',
    'parked-dialog:',
    'parked-ping:',
    'parked-woke:',
    'quiet-held:',
    'reply:',
    'seat-seen:',
    'seat-told:',
    'second-wind-auto:',
    'wind:',
];
const KEPT_FAMILIES = ['herdr-read:', 'words:2026-10-01:', 'lane-step:'];
// a start over a store holding each family's key of a gone, a recent and a live session; `find` lists recent transcripts
const pruneStart = async (
    $: Parameters<typeof start>[0],
    on: Parameters<typeof world>[0],
    find: string | { exitCode: number; stdout: string },
    listed = {},
    tear = (_files: Record<string, string>) => {},
) => {
    const w = world(on, {
        listed,
        peers: [{ name: 'peer', pid: 77, sessionId: LIVE_SID }],
        // a whole `7d`: a bare number rounds each age up to full days
        run: (argv) =>
            argv[0] === 'find' && argv.includes('-7d') ? find : undefined,
    });
    for (const sid of [GONE_SID, RECENT_SID, LIVE_SID])
        for (const family of [...FAMILIES, ...KEPT_FAMILIES])
            w.store.set(family + sid, { at: 1 });
    w.store.set('model:a name, no session id', 'x');
    tear(w.files);
    await start($);
    return w;
};
const goneKeys = (w: { store: Map<string, unknown> }) =>
    [...w.store.keys()].filter((k) => k.endsWith(GONE_SID));
const RECENT = `/home/.claude/projects/-p/${RECENT_SID}.jsonl\n`;

test('a start drops a gone session’s keys, and no key of a recent or a live one', async ($, on) => {
    const w = await pruneStart($, on, RECENT);
    expect([
        goneKeys(w),
        [...w.store.keys()].filter(
            (k) => k.endsWith(RECENT_SID) || k.endsWith(LIVE_SID),
        ).length,
        w.store.has('model:a name, no session id'),
    ]).toEqual([
        KEPT_FAMILIES.map((f) => f + GONE_SID),
        2 * (FAMILIES.length + KEPT_FAMILIES.length),
        true,
    ]);
});

for (const [why, find] of [
    ['fails halfway', { exitCode: 1, stdout: RECENT }],
    ['finds none', ''],
] as const)
    test(`a transcript lookup that ${why} drops no key`, async ($, on) => {
        const w = await pruneStart($, on, find);
        expect(goneKeys(w).length).toBe(FAMILIES.length + KEPT_FAMILIES.length);
    });

test('a registry that lists no session drops no key', async ($, on) => {
    const w = await pruneStart($, on, RECENT, { '/home/.claude/sessions': [] });
    expect(goneKeys(w).length).toBe(FAMILIES.length + KEPT_FAMILIES.length);
});

test("a gone session's 🔥 off outlives it", async ($, on) => {
    const w = world(on, {
        run: (argv) => (argv[0] === 'find' ? RECENT : undefined),
    });
    // 🔋 off and 🍃 off outlive it the same way: a seat's default would turn each back on at a resume
    w.store.set(`hot:${GONE_SID}`, { off: true });
    w.store.set(`waker:${GONE_SID}`, { off: true });
    w.store.set(`second-wind-auto:${GONE_SID}`, { at: 1, on: false });
    await start($);
    expect([
        w.store.has(`hot:${GONE_SID}`),
        w.store.has(`waker:${GONE_SID}`),
        w.store.has(`second-wind-auto:${GONE_SID}`),
        w.store.has('pruned-at'),
    ]).toEqual([true, true, true, true]);
});

test("a gone session's 🔋 off inside a shift outlives it", async ($, on) => {
    const w = world(on, {
        run: (argv) => (argv[0] === 'find' ? RECENT : undefined),
    });
    w.store.set(`waker:${GONE_SID}`, { since: 1, was: { off: true } });
    await start($);
    expect(w.store.has(`waker:${GONE_SID}`)).toBe(true);
});

test("a gone session's unjoined herdr rows go back before its joined list is dropped", async ($, on) => {
    const joins = `/home/.claude/shelf/herdr-joins/${GONE_SID}.jsonl`;
    const line = (id: string) => JSON.stringify({ id, text: id });
    const w = world(on, {
        files: { [joins]: `${line('j1')}\n${line('j2')}\n` },
        run: (argv) => (argv[0] === 'find' ? RECENT : undefined),
    });
    w.store.set(`join-done:${GONE_SID}`, ['j1']);
    await start($);
    expect([
        w.files[`/home/.claude/shelf/herdr-joins/back/${GONE_SID}.jsonl`],
        w.store.has(`join-done:${GONE_SID}`),
    ]).toEqual([`${line('j2')}\n`, false]);
});

test('a torn registry file drops no key', async ($, on) => {
    const w = await pruneStart($, on, RECENT, {}, (files) => {
        files['/home/.claude/sessions/77.json'] = '{"pid":7';
    });
    expect(goneKeys(w).length).toBe(FAMILIES.length + KEPT_FAMILIES.length);
});

test('a resumed session keeps its own keys, its transcript old', async ($, on) => {
    on('session.id', () => ({ value: GONE_SID }));
    const w = await pruneStart($, on, RECENT);
    expect(goneKeys(w)).toContain(`reply:${GONE_SID}`);
});

test('a second start of the day looks for nothing to drop', async ($, on) => {
    const w = await pruneStart($, on, RECENT);
    w.store.set(`reply:${GONE_SID}`, { at: 1 });
    await start($);
    const same = w.store.has(`reply:${GONE_SID}`);
    w.store.set('pruned-at', EVEN - DAY_MS);
    await start($);
    expect([same, w.store.has(`reply:${GONE_SID}`)]).toEqual([true, false]);
});

// exit 6: 40 days of each family, 12 sessions a day, each value as long as the live store's is on 23 Nov
const PER_DAY = 12;
const CAP = 160_000;
const sidAt = (ago: number, n: number) =>
    `${String(ago).padStart(8, '0')}-1111-4111-8111-${String(n).padStart(12, '0')}`;
const longAs = (bytes: number) => 'x'.repeat(bytes);
const seedOldStore = (store: Map<string, unknown>) => {
    for (let ago = 0; ago < 40; ago++)
        for (let n = 0; n < PER_DAY; n++) {
            const sid = sidAt(ago, n);
            const at = EVEN - ago * DAY_MS;
            store.set(`reply:${sid}`, { at, text: longAs(80) });
            store.set(`band-read:${sid}`, at);
            store.set(`model:${sid}`, 'Opus 5.5 (xhigh)');
            store.set(`hot:${sid}`, { at, isOn: true });
            store.set(`context:${sid}`, 41);
            store.set(`quiet-held:${sid}`, []);
            store.set(`kept:${sid}`, { asks: longAs(420), at });
            store.set(`succ:${sid}`, { at, to: sid });
        }
};
// the oldest day each family still holds a key of, in days
const oldestDays = (store: Map<string, unknown>) => {
    const oldest: Record<string, number> = {};
    for (const key of store.keys()) {
        const ago = Number(/(\d{8})-1111-/.exec(key)?.[1] ?? -1);
        const family = key.split(':')[0] ?? '';
        if (ago >= 0) oldest[family] = Math.max(oldest[family] ?? 0, ago);
    }
    return oldest;
};

test('a store fed 40 days of each family keeps its ages and stays under the cap', async ($, on) => {
    const recent = Array.from({ length: 7 }, (_, ago) =>
        Array.from(
            { length: PER_DAY },
            (__, n) => `/home/.claude/projects/-p/${sidAt(ago, n)}.jsonl\n`,
        ).join(''),
    ).join('');
    const w = world(on, {
        run: (argv) => (argv[0] === 'find' ? recent : undefined),
    });
    seedOldStore(w.store);
    await start($);
    expect(oldestDays(w.store)).toEqual({
        'band-read': 6,
        context: 6,
        hot: 6,
        kept: 6,
        model: 6,
        'quiet-held': 6,
        reply: 6,
        succ: 6,
    });
    expect(JSON.stringify(Object.fromEntries(w.store)).length).toBeLessThan(
        CAP,
    );
});

test('a held ping that rides the next prompt logs flushed', async ($, on) => {
    const w = world(on);
    await start($);
    await ping($, 'step 2 landed');
    await say($, 'status?');
    expect(logOf(w).map((l) => l.verdict)).toEqual(['held', 'flushed']);
});

// FRM-368 part 3: the delivery ledger x reads before a merge, one line per peer message reaching this session
const ledgerOf = (w: ReturnType<typeof world>) =>
    (w.files[`/home/.claude/shelf/delivery-ledger/${SID}.jsonl`] ?? '')
        .split('\n')
        .filter(Boolean)
        .map((l) => JSON.parse(l) as Record<string, unknown>);

test('a held ping writes a held ledger line, and a delivered one naming it once it rides a prompt', async ($, on) => {
    const w = world(on);
    await start($);
    await ping($, 'step 2 landed');
    await say($, 'status?');
    const [held, delivered] = ledgerOf(w);
    expect([
        ledgerOf(w).map((l) => [l.verdict, l.to, l.toName]),
        delivered?.heldAt === held?.at,
    ]).toEqual([
        [
            ['held', SID, '🦉 clio'],
            ['delivered', SID, '🦉 clio'],
        ],
        true,
    ]);
});

// a compact holds what quiet comms let through: read as passed, a merge would go past it (the hunt's bugs-cc 35)
test('an ask held while clio compacts is held in the ledger, never passed', async ($, on) => {
    const w = world(on);
    await start($);
    w.store.set(`compacting:${SID}`, EVEN);
    const r = (await ping($, '[ask] land it now?')) as { consumed?: string };
    expect([
        r.consumed?.includes('while this thread compacts'),
        ledgerOf(w).map((l) => [l.verdict, l.from]),
    ]).toEqual([true, [['held', CODIE.name]]]);
});

// a prompt queued behind a running turn may be taken back: nothing it carried would come back (the hunt's bugs-cc 11)
test('a prompt queued mid-turn leaves the held pings, and the next turn of his carries them', async ($, on) => {
    const w = world(on);
    await start($);
    await say($, 'run the long job');
    await ping($, 'step 2 landed');
    await say($, 'and this, once you are done');
    const queued = w.contexts.at(-1)?.join('\n') ?? '';
    const before = ledgerOf(w).map((l) => l.verdict);
    await endTurn($);
    await say($, 'status?');
    expect([
        queued.includes('step 2 landed'),
        before,
        w.contexts.at(-1)?.join('\n').includes('step 2 landed'),
        ledgerOf(w).map((l) => l.verdict),
    ]).toEqual([false, ['held'], true, ['held', 'delivered']]);
});

// the near-misses of that queue: every held ping joins one prompt, once, and the ledger pairs each with its own hold
const SHORT = 'step 2 landed';
const LONG = 'step 2 landed, and step 3';
for (const [what, pings, queued, last] of [
    ['one line queued twice', [SHORT], ['go on', 'go on'], 'go on'],
    ['a short line queued before the long one', [SHORT], ['go', 'go on'], 'go'],
    [
        'a long line queued before the short one',
        [SHORT],
        ['go on', 'go'],
        'go on',
    ],
    ['a queued line taken back, then sent again', [SHORT], ['go on'], 'go on'],
    ['a short ping before a long one', [SHORT, LONG], ['go on'], 'status?'],
    ['a long ping before a short one', [LONG, SHORT], ['go on'], 'status?'],
    ['the same ping twice', [SHORT, SHORT], ['go on'], 'status?'],
    [
        'a prompt dropped, then sent again',
        [SHORT, LONG],
        ['dropped'],
        'dropped',
    ],
] as const)
    test(`held pings ride once: ${what}`, async ($, on) => {
        let isDropping = false;
        const w = world(on, { dropSubmit: () => isDropping });
        await start($);
        await say($, 'run the long job');
        for (const p of pings) {
            await ping($, p);
            await w.skip(1_000);
        }
        const before = w.contexts.length;
        for (const q of queued) await say($, q);
        const isEarly = w.contexts
            .slice(before)
            .some((c) => c.join('\n').includes(SHORT));
        await endTurn($);
        if (what.startsWith('a prompt dropped')) {
            isDropping = true;
            await say($, last);
            isDropping = false;
        }
        const landed = w.contexts.length;
        const early = ledgerOf(w).map((l) => l.verdict);
        await say($, last);
        await endTurn($);
        await say($, 'and later');
        const rides = w.contexts
            .slice(landed)
            .flatMap((c) => c.join('\n').split('\n'))
            .filter((l) => l.includes(SHORT));
        const ledger = ledgerOf(w);
        const at = (verdict: string, key: string) =>
            ledger.filter((l) => l.verdict === verdict).map((l) => l[key]);
        expect([
            isEarly,
            early,
            rides.length,
            rides.filter((l) => l.includes(LONG)).length,
            at('delivered', 'heldAt'),
            new Set(at('held', 'at')).size,
        ]).toEqual([
            false,
            pings.map(() => 'held'),
            pings.length,
            pings.filter((p) => p === LONG).length,
            at('held', 'at'),
            pings.length,
        ]);
    });

test('a prompt queued mid-turn leaves the wind and the hang notes', async ($, on) => {
    const w = world(on);
    await start($);
    await say($, 'run the long job');
    w.store.set(`wind:${SID}`, { at: EVEN, state: 'asked' });
    w.store.set('hang-notes:clio-main', ['🩺 mods hangs']);
    w.store.set('hang-wake:clio-main', true);
    await say($, 'and this, once you are done');
    expect([
        (w.store.get(`wind:${SID}`) as { state?: string }).state,
        w.store.get('hang-notes:clio-main'),
        w.store.get('hang-wake:clio-main'),
    ]).toEqual(['asked', ['🩺 mods hangs'], true]);
});

// the hunt's bugs-cc 31: every other note went back, these were gone
test('a prompt a hook below drops gives the hang notes and their wake back', async ($, on) => {
    const w = world(on, { dropSubmit: (text) => text === 'dropped' });
    await start($);
    w.store.set('hang-notes:clio-main', ['🩺 mods hangs']);
    w.store.set('hang-wake:clio-main', true);
    await say($, 'dropped');
    const after = [
        w.store.get('hang-notes:clio-main'),
        w.store.get('hang-wake:clio-main'),
    ];
    await say($, 'again');
    expect([
        after,
        w.contexts.at(-1)?.join('\n').includes('🩺 mods hangs'),
        w.store.has('hang-notes:clio-main'),
    ]).toEqual([[['🩺 mods hangs'], true], true, false]);
});

test('a logged mod line and a pushed ask each write their verdict to the ledger', async ($, on) => {
    const w = world(on);
    await start($);
    await ping($, MOD_LINES.compacting('⚡ 🔧 mods'));
    await ping($, '[ask] land it now?');
    expect(ledgerOf(w).map((l) => l.verdict)).toEqual(['logged', 'passed']);
});

test('a ping glued to a prompt and held writes a held ledger line, the merge reading it', async ($, on) => {
    const w = world(on);
    await start($);
    await fromAppText($, gluedPrompt(message(SENT_1604)));
    // the glued turn-end note beside it is logged, never held
    expect(ledgerOf(w).map((l) => l.verdict)).toEqual(['held', 'logged']);
});

test('a held ping that lands as the idle row logs flushed', async ($, on) => {
    const w = world(on);
    await start($);
    await ping($, 'step 2 landed');
    await w.skip(11 * MIN);
    expect(logOf(w).map((l) => l.verdict)).toEqual(['held', 'flushed']);
});

test("a delivery test ping's held and flushed lines carry its nonce", async ($, on) => {
    const w = world(on);
    await start($);
    await ping($, 'quiet delivery test c42: a test ping');
    await say($, 'status?');
    expect(logOf(w).map((l) => [l.verdict, l.deliveryTest])).toEqual([
        ['held', 'c42'],
        ['flushed', 'c42'],
    ]);
});

// a held ping 13 min old: past the idle wait + 2 min, so the poll raises its alarm; the log refuses its append so it stays held
const stuckWorld = (
    on: Parameters<typeof alarmWorld>[0],
    opts: Parameters<typeof alarmWorld>[1] = {},
) => {
    const w = alarmWorld(on, { refuseAppend: true, ...opts });
    w.store.set(`quiet-held:${SID}`, [
        { at: EVEN - 12.2 * MIN, from: '☕️ 🔧 codie: mods', text: 'a' },
    ]);
    return w;
};
const STUCK_TEXT = '1 held ping stuck 13 min, oldest from ☕️ 🔧 codie: mods';

test('a stuck held ping raises one native alarm, through osascript when notify finds no surface', async ($, on) => {
    const w = stuckWorld(on);
    await start($);
    await w.skip(3 * MIN);
    expect([w.notified, w.scripted]).toEqual([[STUCK_TEXT], [STUCK_TEXT]]);
});

/* a member with an open lane, silent past three waits */

const silentAlarms = (w: { scripted: string[] }) =>
    w.scripted.filter((s) => s.includes(' silent '));

test('a lane member silent past three waits raises one alarm naming it, no turn', async ($, on) => {
    const w = silentWorld(on, {
        peer: { ...codiePeer, status: 'busy' },
        wait: 10,
    });
    await start($);
    await w.skip(29 * MIN);
    const early = silentAlarms(w).length;
    await w.skip(3 * MIN);
    expect([early, silentAlarms(w), w.contexts]).toEqual([
        0,
        // an idle clio's books poll reads every 30 s (FRM-555), so the alarm may land a minute past the wait
        [
            expect.stringMatching(
                new RegExp(
                    `^${codiePeer.name} silent 3[01] min on «mods lane»$`,
                ),
            ),
        ],
        [],
    ]);
});

test('a member that spoke and fell silent again alarms again', async ($, on) => {
    const w = silentWorld(on);
    await start($);
    await w.skip(4 * MIN);
    w.spoke.at = EVEN + 4 * MIN;
    await w.skip(4 * MIN);
    expect(silentAlarms(w).length).toBe(2);
});

// FRM-706 exit 1: the card keeps the old name, its link the session id
test('a codie renamed after its link still raises the silent alarm, under its new name', async ($, on) => {
    const renamed = '🌗 🔧 codie: herdr | FRM-9';
    const w = silentWorld(on, {
        card: { linkedIds: { codie: CODIE_SID } },
        peer: { ...codiePeer, name: renamed },
    });
    await start($);
    await w.skip(4 * MIN);
    expect(silentAlarms(w)).toEqual([
        expect.stringContaining(`${renamed} silent `),
    ]);
});

test('a member whose last word to clio was its [done] raises none', async ($, on) => {
    const w = silentWorld(on);
    await start($);
    await ping($, '[done] FRM-1 landed', codiePeer.name);
    await w.skip(9 * MIN);
    expect(silentAlarms(w)).toEqual([]);
});

test('a [done] and its turn-end notice raise none', async ($, on) => {
    const w = silentWorld(on);
    await start($);
    await ping($, '[done] FRM-1 landed', codiePeer.name);
    await fromApp($, noteOf(codiePeer.name, 'landed'));
    await w.skip(9 * MIN);
    expect(silentAlarms(w)).toEqual([]);
});

test('an untagged receipt after a [done] re-arms nothing', async ($, on) => {
    const w = silentWorld(on);
    await start($);
    await ping($, '[done] FRM-1 landed', codiePeer.name);
    await ping($, 'heard, parked', codiePeer.name);
    await w.skip(9 * MIN);
    expect(silentAlarms(w)).toEqual([]);
});

// FRM-698 exit 4: a codie whose lane's reviewer is done raises no silent alarm on that card
const REVIEWER = {
    ...codiePeer,
    name: '🔎 sixth sense',
    pid: 779,
    sessionId: 's1x7s1x7-sixth',
};
for (const [why, tagged, sent, count] of [
    ['its reviewer’s [done] is in', true, false, 0],
    ['its reviewer sent none', false, false, 1],
    ['its clio sent it a line after the [done]', true, true, 1],
] as const)
    test(`a silent codie, ${why}: ${count} alarm`, async ($, on) => {
        const w = silentWorld(on, {
            also: [REVIEWER],
            card: {
                members: {
                    codie: codiePeer.name,
                    'sixth-sense': REVIEWER.name,
                },
            },
        });
        await start($);
        if (tagged)
            w.store.set('quiet-tagged', {
                [REVIEWER.sessionId]: { at: EVEN, tag: 'done' },
            });
        if (sent) w.store.set('quiet-sent', { [CODIE_SID]: EVEN + 1 });
        await w.skip(5 * MIN);
        expect(
            silentAlarms(w).filter((t) => t.startsWith(codiePeer.name)).length,
        ).toBe(count);
    });

test('a wing’s member parked by its [done] raises no silent alarm in main', async ($, on) => {
    const w = silentWorld(on, {
        files: {
            [THREADS_FILE]: threadsFile([
                { pid: PID, sessionId: SID, ...recordOf('🦉 clio') },
                {
                    coordinator: 'clio-wing-1',
                    pid: codiePeer.pid,
                    role: 'codie',
                    sessionId: CODIE_SID,
                },
            ]),
        },
    });
    await start($);
    w.store.set('quiet-tagged:clio-wing-1', {
        [CODIE_SID]: { at: EVEN, tag: 'done' },
    });
    await w.skip(5 * MIN);
    const parked = silentAlarms(w).length;
    w.store.set('quiet-sent:clio-wing-1', { [CODIE_SID]: EVEN + 5 * MIN });
    await w.skip(5 * MIN);
    expect([parked, silentAlarms(w).length]).toEqual([0, 1]);
});

test('an [escalate] after a [done] alarms', async ($, on) => {
    const w = silentWorld(on);
    await start($);
    await ping($, '[done] FRM-1 landed', codiePeer.name);
    await ping($, '[escalate] the gate refuses', codiePeer.name);
    await w.skip(4 * MIN);
    expect(silentAlarms(w).length).toBe(1);
});

test('an [ask] after a [done] alarms', async ($, on) => {
    const w = silentWorld(on);
    await start($);
    await ping($, '[done] FRM-1 landed', codiePeer.name);
    await ping($, '[ask] a or b?', codiePeer.name);
    await w.skip(4 * MIN);
    expect(silentAlarms(w).length).toBe(1);
});

for (const [why, ago, count] of [
    ['from yesterday still parks', 24 * 60 * MIN, 0],
    ['past a week parks no more', 8 * 24 * 60 * MIN, 1],
] as const)
    test(`a [done] ${why}`, async ($, on) => {
        const w = silentWorld(on);
        await start($);
        w.store.set('quiet-tagged', {
            [CODIE_SID]: { at: EVEN - ago, tag: 'done' },
        });
        await w.skip(4 * MIN);
        expect(silentAlarms(w).length).toBe(count);
    });

test("clio's send after a [done] re-arms the member, counted from the send", async ($, on) => {
    const w = silentWorld(on);
    await start($);
    await ping($, '[done] FRM-1 landed', codiePeer.name);
    await w.skip(5 * MIN);
    await send($, CODIE_SID, 'next: FRM-2');
    await w.skip(2 * MIN);
    const early = silentAlarms(w).length;
    await w.skip(2 * MIN);
    expect([early, silentAlarms(w)]).toEqual([
        0,
        [`${codiePeer.name} silent 3 min on «mods lane»`],
    ]);
});

// real sends, clio's transcripts: only the bare checkpoint re-arms nothing
for (const line of [
    'pause — clio is checkpointing, hold every message',
    'pause — clio is checkpointing, hold every message to me until «resume»; finish and commit what you are on.',
    'pause: clio is taking a second wind, hold every message to me until «resume»; finish what you are on.',
    'pause — clio is checkpointing: hold every message to me until «resume»; finish and commit what you are on, through the gate queue.',
    'pause — 🦉 clio is checkpointing. no open chore; hold every message until «resume».',
    'pause — 🦉 clio (main) is checkpointing (second wind). hold every message to me until «resume».',
    "resume — clio's second wind is done",
    "resume — clio's second wind is done. Send what you held.",
    "resume — clio's checkpoint is done, send what you held. Window is on pace.",
    'resume — clio is back from her checkpoint; send what you held.',
    "resume — main's second wind is done, send what you held.",
    "resume — main clio's second wind is done, send whatever you held.",
    "resume — clio's second wind is done, chores open again.",
    'resume',
    'second wind — main clio is second-winding: hold messages to main clio until it says back. nothing else pauses, keep working.',
    'second wind — wing 1 is second-winding: hold messages to wing 1 until it says back. nothing else pauses, keep working.',
    'second wind — main clio is back: send what you held.',
    'second wind — wing 2 is back: send what you held.',
])
    test(`clio's «${line}» after a [done] re-arms nothing`, async ($, on) => {
        const w = silentWorld(on);
        await start($);
        await ping($, '[done] FRM-1 landed', codiePeer.name);
        await w.skip(5 * MIN);
        await send($, codiePeer.name, line);
        await w.skip(9 * MIN);
        expect(silentAlarms(w)).toEqual([]);
    });

for (const line of [
    'resume FRM-2 from step 3',
    "resume — clio's checkpoint is done. Order after FRM-501 round 4: FRM-510, then the raw merge rule.",
    "resume — clio's second wind is done. One read I need: the count of held pings.",
    "resume — clio's second wind is done; send what you held, and carry on with frame#127's scoped round.",
    "resume — clio's checkpoint is done. send what you held; your final on FRM-472 (07c folded in) goes to me as before.",
    'pause — clio is taking her second wind; hold every message to me until «resume». keep working on FRM-494 and commit what you finish.',
    'second wind — wing 1 is second-winding: hold messages to wing 1 until it says back. keep working on FRM-494.',
])
    test(`clio's «${line}» after a [done] is work, so it re-arms`, async ($, on) => {
        const w = silentWorld(on);
        await start($);
        await ping($, '[done] FRM-1 landed', codiePeer.name);
        await w.skip(5 * MIN);
        await send($, codiePeer.name, line);
        await w.skip(4 * MIN);
        expect(silentAlarms(w).length).toBe(1);
    });

test("a [done] older than the day's log lines still parks the member", async ($, on) => {
    const w = silentWorld(on);
    await start($);
    await ping($, '[done] FRM-1 landed', codiePeer.name);
    const day = new Date(w.clock.now()).toISOString().slice(0, 10);
    const kept = w.logLines(day);
    w.seedLog(
        day,
        Array.from({ length: 500 }, () => ({
            ...kept.at(-1),
            sid: 'someone-else',
        })),
    );
    await w.skip(9 * MIN);
    expect(silentAlarms(w)).toEqual([]);
});

test("clio's send before a [done] re-arms nothing", async ($, on) => {
    const w = silentWorld(on);
    await start($);
    await send($, codiePeer.name, 'next: FRM-2');
    await w.clock.advance(MIN);
    await ping($, '[done] FRM-2 landed', codiePeer.name);
    await w.skip(9 * MIN);
    expect(silentAlarms(w)).toEqual([]);
});

test('a keep-hot ping is no word of the member, so it raises no second alarm', async ($, on) => {
    const w = silentWorld(on);
    await start($);
    await w.skip(4 * MIN);
    w.store.set(`reply:${CODIE_SID}`, {
        at: EVEN - 3000,
        pingedAt: EVEN + 4 * MIN,
    });
    w.spoke.at = EVEN + 4 * MIN;
    await w.skip(4 * MIN);
    expect(silentAlarms(w).length).toBe(1);
});

test('a member working after a ping reads as speaking', async ($, on) => {
    const w = silentWorld(on);
    await start($);
    w.store.set(`reply:${CODIE_SID}`, { at: EVEN - 60 * MIN, pingedAt: EVEN });
    w.spoke.at = EVEN + 2 * MIN;
    await w.skip(4 * MIN);
    expect(silentAlarms(w)).toEqual([]);
});

test('a member of a finished card raises none', async ($, on) => {
    const w = silentWorld(on, { card: { current: 1 } });
    await start($);
    await w.skip(4 * MIN);
    expect(silentAlarms(w)).toEqual([]);
});

test('an old held notice draws no stuck alarm', async ($, on) => {
    const w = alarmWorld(on);
    w.store.set(`quiet-held:${SID}`, [
        { at: EVEN - 33 * MIN, from: codiePeer.name, tag: 'notice', text: 'a' },
    ]);
    await start($);
    await w.skip(3 * MIN);
    expect(w.scripted.join('')).not.toContain('stuck');
});

test('a member of an ended lane raises none', async ($, on) => {
    const w = silentWorld(on, { card: { endedAt: EVEN } });
    await start($);
    await w.skip(4 * MIN);
    expect(silentAlarms(w)).toEqual([]);
});

test('a member with no lane raises none', async ($, on) => {
    const w = silentWorld(on, { card: { members: {} } });
    await start($);
    await w.skip(4 * MIN);
    expect(silentAlarms(w)).toEqual([]);
});

test('quiet off raises no silent alarm', async ($, on) => {
    const w = silentWorld(on);
    await start($);
    await quiet($, 'off');
    await w.skip(4 * MIN);
    expect(silentAlarms(w)).toEqual([]);
});

test('under afk a silent member takes no turn of clio', async ($, on) => {
    const w = busyWorld(on);
    await start($);
    w.store.set('afk', { on: true });
    await w.skip(4 * MIN);
    expect([silentAlarms(w).length, w.contexts]).toEqual([1, []]);
});

/* a lane parked: open steps, every live member idle */

test('under a shift a silent member wakes clio once', async ($, on) => {
    const w = busyWorld(on);
    const row = turnRows(on, w.files);
    await start($);
    w.store.set(`waker:${SID}`, { since: EVEN });
    const before = w.contexts.length;
    await w.skip(4 * MIN);
    await $.turn.start({ text: '', turnId: 't' });
    const reason = await row($, 't', true);
    await w.skip(3 * MIN);
    expect([
        silentAlarms(w).length,
        w.contexts.length - before,
        reason,
    ]).toEqual([1, 1, 'quiet']);
});

test('under a shift a busy clio takes the wake when her turn ends', async ($, on) => {
    const w = silentWorld(on);
    await start($);
    w.store.set(`waker:${SID}`, { since: EVEN });
    await say($, 'status?');
    const before = w.contexts.length;
    await w.skip(4 * MIN);
    const busy = w.contexts.length - before;
    await $.turn.complete({
        answer: 'ok',
        durationMs: 1,
        isAborted: false,
        reason: 'answer',
        turnId: 't',
    });
    await w.skip(2 * MIN);
    expect([busy, w.contexts.length - before]).toEqual([0, 1]);
});

test('under a shift a refused wake asks again at the next poll', async ($, on) => {
    let tries = 0;
    const w = busyWorld(on, {
        dropSubmit: (t) => t.includes(' silent ') && ++tries === 1,
    });
    await start($);
    w.store.set(`waker:${SID}`, { since: EVEN });
    await w.clock.advance(6 * MIN);
    expect([tries, silentAlarms(w).length]).toEqual([2, 1]);
});

test('a test child raises no alarm on the mac, its log says what it would', async ($, on) => {
    const w = stuckWorld(on, { isTestChild: true });
    await start($);
    await w.skip(3 * MIN);
    expect([
        w.notified,
        w.scripted,
        w.logged.filter((l) => l.includes('quiet alarm in a test child'))
            .length,
    ]).toEqual([[], [], 1]);
});

test('an alarm notify sends itself goes no further', async ($, on) => {
    const w = stuckWorld(on, { notify: 'sent' });
    await start($);
    await w.skip(3 * MIN);
    expect([w.notified.length, w.scripted]).toEqual([1, []]);
});

test('a held ping stuck past the idle wait + 2 min raises one alarm', async ($, on) => {
    const w = stuckWorld(on);
    await start($);
    await w.skip(3 * MIN);
    expect(w.scripted).toEqual([STUCK_TEXT]);
});

test('a held ping inside the idle wait + 2 min raises none', async ($, on) => {
    const w = alarmWorld(on, { refuseAppend: true });
    w.store.set(`quiet-held:${SID}`, [
        {
            at: EVEN - 10.9 * MIN,
            from: '☕️ 🔧 codie: mods',
            text: 'a',
        },
    ]);
    await start($);
    await w.clock.advance(POLL);
    expect([w.notified, w.scripted]).toEqual([[], []]);
});

// FRM-727 B: a [progress] no longer waits 30 min: the hidden row takes it at the quiet wait, so it is never stuck
test('a [progress] past the idle wait + 2 min is in the hidden row, no alarm', async ($, on) => {
    const w = alarmWorld(on);
    const at = EVEN - 12.2 * MIN;
    const from = '☕️ 🔧 codie: mods';
    w.store.set(`quiet-held:${SID}`, [
        { at, from, tag: 'progress', text: '[progress] slice B landed' },
    ]);
    await start($);
    await w.skip(3 * MIN);
    expect([w.notified, w.scripted]).toEqual([[], []]);
});

test('an alarm neither notify nor osascript can raise is logged, never thrown', async ($, on) => {
    const w = stuckWorld(on, { osascript: 1 });
    await start($);
    await w.skip(3 * MIN);
    expect(
        w.logged.filter((l) => l.includes('quiet alarm not raised')),
    ).toEqual([
        `x-mod-stash: quiet alarm not raised (notify: no-surface; osascript: exit 1): ${STUCK_TEXT}`,
    ]);
});

test('a notify that rejects falls through to osascript, never thrown', async ($, on) => {
    const w = stuckWorld(on, { notify: 'deny' });
    await start($);
    await w.skip(3 * MIN);
    expect(w.scripted.length).toBe(1);
});

/* the desktop's glued prompt: a message after the app's reminders, one `sdk` prompt */

test('the missed 16:04 send logs one held line', async ($, on) => {
    const w = world(on);
    await start($);
    await fromAppText($, gluedPrompt(message(SENT_1604)));
    expect(linesFor(w, 'none')).toEqual([
        [MEMBER, 'none', 'held', undefined, false],
    ]);
});

test('a push and an untagged message at once log a line apiece', async ($, on) => {
    const w = world(on);
    await start($);
    await fromAppText(
        $,
        gluedPrompt(message('[ask] a or b?'), message('step 2 landed', 'B')),
    );
    expect([linesFor(w, 'ask'), linesFor(w, 'none')]).toEqual([
        [[MEMBER, 'ask', 'passed', 'tag', true]],
        [['B', 'none', 'held', undefined, false]],
    ]);
});

test('a glued message names its sender by session id', async ($, on) => {
    const w = answering(on);
    await start($);
    await fromAppText($, gluedPrompt(message('step 2 landed', CODIE.name)));
    expect(logOf(w).find((l) => l.tag === 'none')?.sid).toBe(CODIE.sessionId);
});

test('each message after an unread one logs its own sender', async ($, on) => {
    const w = world(on);
    await start($);
    await fromAppText($, `${FORGED}\n\n${message('b', 'B')}`);
    expect(linesFor(w).map((l) => l[0])).toEqual([MEMBER, 'B']);
});

test('an unread line names its sender by session id', async ($, on) => {
    const w = answering(on);
    await start($);
    await fromAppText(
        $,
        message('fwd:\n<cross-session-message x="y">\nbar', CODIE.name),
    );
    expect(logOf(w)[0]?.sid).toBe(CODIE.sessionId);
});

/* a switch per push kind */

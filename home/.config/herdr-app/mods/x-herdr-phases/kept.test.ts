import { describe, expect, test, vi } from 'vitest';

import { LEGACY_DECK } from '../_shared/legacy.js';

// the deck's kept rows, their plan halves moved here with the phases block (FRM-709 slice C); the harness is the deck's:
// herdr's one JavaScript runtime keeps `localStorage` per copy, and what `init` left queued runs inside another mod's call
const at = vi.hoisted(() => ({
    /** how long the deck's data folder takes to list */
    deckMs: 0,
    files: new Map<string, string>(),
    inFlight: 0,
    isDeckDown: false,
    isFolderDown: false,
    isTicksLocked: false,
    scope: 'phases',
    stores: { other: {}, phases: {} } as Record<string, Record<string, string>>,
}));
const native = <T>(answer: () => T, ms = 0) => {
    const made = at.scope;
    at.inFlight += 1;
    return new Promise<T>((done, fail) =>
        setTimeout(() => {
            at.inFlight -= 1;
            at.scope = made;
            try {
                done(answer());
            } catch (err) {
                fail(err);
            }
        }, ms),
    );
};
type Handler = (e: unknown, cx: unknown) => void;

const DECK_DATA = `/app/data/${LEGACY_DECK}`;

vi.mock('herdr', () => ({
    agents: () => [],
    appHome: () => '/app',
    exec: () =>
        native(() => ({
            code: 0,
            stderr: '',
            stdout: '7 Wed Nov 25 10:00:00 2026\n8 Wed Nov 25 10:00:00 2026',
        })),
    home: () => '/Users/me',
    layout: () => null,
    props: () => null,
    readTextFile: (path: string) => native(() => at.files.get(path) ?? null),
    run: vi.fn(),
    setShared: vi.fn(),
    settings: () => ({}),
    shared: () => null,
    theme: () => ({}),
    watchFolder: () => new Promise(() => {}),
    writeTextFile: (path: string, text: string) =>
        native(() => {
            if (at.isTicksLocked) throw new Error('permission denied');
            at.files.set(path, text);
        }),
}));
vi.mock('fs/promises', () => ({
    readdir: (dir: string) =>
        native(
            () => {
                const names = [...at.files.keys()]
                    .filter((path) => path.startsWith(`${dir}/`))
                    .map((path) => path.slice(dir.length + 1));
                if (dir === DECK_DATA ? at.isDeckDown : at.isFolderDown)
                    throw new Error('EMFILE');
                return names;
            },
            dir === DECK_DATA ? at.deckMs : 0,
        ),
}));
vi.mock('gpui-kit', () => ({ View: class {}, div: vi.fn() }));
vi.mock('gpui-base', () => ({
    InputState: {
        new: ({ value }: { value: string }) => {
            const made = at.scope;
            let text = value;
            const on = new Map<string, Handler>();
            return {
                on: (name: string, handler: Handler) =>
                    on.set(name, (e, cx) => {
                        at.scope = made;
                        handler(e, cx);
                    }),
                set_value: (next: string) => {
                    text = next;
                },
                value: () => text,
            };
        },
    },
    TextView: {},
}));
vi.stubGlobal('localStorage', {
    getItem: (key: string) => at.stores[at.scope]?.[key] ?? null,
    key: (i: number) => Object.keys(at.stores[at.scope] ?? {})[i] ?? null,
    get length() {
        return Object.keys(at.stores[at.scope] ?? {}).length;
    },
    removeItem: (key: string) => delete at.stores[at.scope]?.[key],
    setItem: (key: string, value: string) => {
        at.stores[at.scope] = { ...at.stores[at.scope], [key]: value };
    },
});

const { default: Phases } = await import('./main.js');

const cx: Record<string, unknown> = {
    bind_keys: () => {},
    notify: () => {},
    spawn: (run: (c: unknown) => Promise<void>) => void run(cx),
    timer: {
        after: (ms: number, run: (c: unknown) => void) => {
            const made = at.scope;
            // a retry seconds away is not waited for
            const weight = ms <= 100 ? 1 : 0;
            at.inFlight += weight;
            const id = setTimeout(() => {
                at.inFlight -= weight;
                at.scope = made;
                run(cx);
            }, ms);
            return { cancel: () => clearTimeout(id) };
        },
        every: () => ({ cancel() {} }),
    },
};

/** every read asked for has answered, and what its answer asked for too, however slow the mac */
async function settled() {
    for (let calm = 0; calm < 5; calm = at.inFlight ? 0 : calm + 1)
        await new Promise((done) => setTimeout(done, 0));
}

const SHELF = '/Users/me/.claude/shelf';
const STATE = `${SHELF}/herdr-state/a.json`;

type Landed = {
    init: (props: unknown, cx: unknown) => void;
    view: { pressPlan: (cx: unknown, key: string) => Promise<void> };
    planPresses: { recordOf: (s: unknown) => { verdict: string } | null };
    reload: (c: unknown) => void;
    rows: { phases: string[] }[];
    steers: Map<
        string,
        { set_value: (text: string) => void; value: () => string }
    >;
};

/** phases landed over what it kept, or, with `deck`, over what the deck kept before the split */
function landed(
    plan: string[] = [],
    {
        deck,
        kept,
    }: { deck?: Record<string, string>; kept?: Record<string, string> } = {
        kept: { 'steer:a:plan': 'my phases words' },
    },
) {
    at.files.clear();
    at.isFolderDown = false;
    at.files.set(
        `${SHELF}/threads.json`,
        JSON.stringify({ threads: [{ name: 'clio', pid: 7, sessionId: 'a' }] }),
    );
    at.files.set(
        STATE,
        JSON.stringify({
            asks: [],
            at: 1,
            pid: 7,
            plan: { lines: plan },
            sid: 'a',
        }),
    );
    if (deck)
        at.files.set(
            `${DECK_DATA}/store-c2ffde1dde6fe160.json`,
            JSON.stringify(deck),
        );
    at.stores = { other: {}, phases: { ...kept } };
    at.scope = 'phases';
    const phases = new Phases() as unknown as Landed;
    phases.init({}, cx);
    return phases;
}

const readAgain = async (phases: Landed) => {
    phases.reload(cx);
    await settled();
};

describe.each([
    ['half-written', true],
    ['in a folder that did not answer', false],
])('a state file %s', (_what, isHalf) => {
    const breakIt = (isBroken: boolean, whole: string) => {
        if (isHalf) at.files.set(STATE, isBroken ? whole.slice(0, 20) : whole);
        else at.isFolderDown = isBroken;
    };

    test('wipes nothing kept for its thread, its asks and the phases stay drawn', async () => {
        const phases = landed(['step one']);
        await settled();
        expect(phases.steers.get('a:plan')?.value()).toBe('my phases words');
        const whole = at.files.get(STATE) ?? '';

        breakIt(true, whole);
        await readAgain(phases);
        expect(phases.rows[0]?.phases).toEqual(['step one']);
        breakIt(false, whole);
        await readAgain(phases);

        expect(phases.steers.get('a:plan')?.value()).toBe('my phases words');
        expect(at.stores.phases).toMatchObject({
            'steer:a:plan': 'my phases words',
        });
    });

    test('at the landing’s own first read wipes nothing either', async () => {
        const phases = landed(['step one']);
        const whole = at.files.get(STATE) ?? '';
        breakIt(true, whole);
        await settled();
        breakIt(false, whole);
        await readAgain(phases);

        expect(phases.steers.get('a:plan')?.value()).toBe('my phases words');
    });
});

test('a thread back under a new pid, its state file half-written, loses no box and no press on its way', async () => {
    const phases = landed(['step one']);
    await settled();
    await phases.view.pressPlan(cx, 'a:plan');
    at.files.set(STATE, '{"asks":[{"id":');
    at.files.set(
        `${SHELF}/threads.json`,
        JSON.stringify({ threads: [{ name: 'clio', pid: 8, sessionId: 'a' }] }),
    );
    await readAgain(phases);
    expect(phases.steers.get('a:plan')?.value()).toBe('my phases words');
    expect(at.stores.phases).toHaveProperty('plan-sent:a');
});

test('a plan that left takes its steer with it', async () => {
    const phases = landed(['step one']);
    await settled();
    at.files.set(STATE, JSON.stringify({ asks: [], at: 2, pid: 7, sid: 'a' }));
    await readAgain(phases);
    expect(phases.steers.has('a:plan')).toBe(false);
    expect(at.stores.phases).not.toHaveProperty('steer:a:plan');
});

test('a plan’s words of a thread a week gone leave the store', async () => {
    landed(['step one'], {
        kept: {
            away: JSON.stringify({ at: 1, hours: { gone: 167 } }),
            'plan-sent:gone': '{"at":1}',
            'steer:a:plan': 'mine',
            'steer:gone:plan': 'left',
        },
    });
    await settled();
    expect(at.stores.phases).toEqual({ 'steer:a:plan': 'mine' });
});

// FRM-709 exit 5: herdr gives each mod its own store, so the plan drafts the deck kept come over once, from its store file
describe('the plan drafts the deck kept', () => {
    test('a plan draft the deck kept draws in the plan box', async () => {
        const phases = landed(['step one'], {
            deck: {
                'glide:order': '[]',
                'steer:a:o1': 'an ask draft, orbit’s',
                'steer:a:plan': 'my phases words',
            },
        });
        at.scope = 'other';
        await settled();
        expect(phases.steers.get('a:plan')?.value()).toBe('my phases words');
        expect(at.stores.phases).toEqual({
            'legacy:plan-drafts-carried': '["steer:a:plan"]',
            'steer:a:plan': 'my phases words',
        });
        expect(at.stores.other).toEqual({});
    });

    // wisphunter, slice C: the deck's store keeps its drafts for good, so a carry on every load brought a sent one back
    test('a draft carried, then sent and cleared, stays cleared at the next load', async () => {
        landed(['step one'], { deck: { 'steer:a:plan': 'my phases words' } });
        await settled();
        delete at.stores.phases?.['steer:a:plan'];
        const again = new Phases() as unknown as Landed;
        again.init({}, cx);
        await settled();
        expect(again.steers.get('a:plan')?.value()).toBe('');
    });

    // the ci reviewer, slice C: a carry cut short was marked done, and his drafts never came over
    test('a deck folder that would not list at the first load carries the draft at the next', async () => {
        at.isDeckDown = true;
        landed(['step one'], { deck: { 'steer:a:plan': 'my phases words' } });
        await settled();
        at.isDeckDown = false;
        const again = new Phases() as unknown as Landed;
        again.init({}, cx);
        await settled();
        expect(again.steers.get('a:plan')?.value()).toBe('my phases words');
    });

    // the sixth sense, round 1: a deck store file that never parses must not make every load carry a sent draft back
    test('a draft sent and cleared stays cleared, beside a deck store file that never parses', async () => {
        landed(['step one'], { deck: { 'steer:a:plan': 'my phases words' } });
        at.files.set(`${DECK_DATA}/store-0a.json`, '{"steer:b:pl');
        await settled();
        delete at.stores.phases?.['steer:a:plan'];
        const again = new Phases() as unknown as Landed;
        again.init({}, cx);
        await settled();
        expect(again.steers.get('a:plan')?.value()).toBe('');
    });

    // a read before the carry ends made the box empty, the carried draft shown only at the next load
    test('a shelf write while the drafts are carried draws the carried draft', async () => {
        at.deckMs = 30;
        const phases = landed(['step one'], {
            deck: { 'steer:a:plan': 'my phases words' },
        });
        phases.reload(cx);
        await settled();
        at.deckMs = 0;
        expect(phases.steers.get('a:plan')?.value()).toBe('my phases words');
    });

    test('a draft phases already keeps is his newer word and stays', async () => {
        const phases = landed(['step one'], {
            deck: { 'steer:a:plan': 'the deck’s older words' },
            kept: { 'steer:a:plan': 'my newer words' },
        });
        await settled();
        expect(phases.steers.get('a:plan')?.value()).toBe('my newer words');
    });
});

// the hunt's bugs-herdr 30 and 46
describe('a tick on the plan', () => {
    const TICKS = `${SHELF}/orbit-ticks/a.jsonl`;
    const state = (over = {}) =>
        at.files.set(
            STATE,
            JSON.stringify({
                asks: [],
                at: 2,
                pid: 7,
                plan: { lines: ['step one'] },
                sid: 'a',
                ...over,
            }),
        );
    const lines = () =>
        (at.files.get(TICKS) ?? '')
            .split('\n')
            .filter(Boolean)
            .map((l) => JSON.parse(l));
    const box = (phases: Landed) => phases.steers.get('a:plan');
    const press = (phases: Landed) => phases.view.pressPlan(cx, 'a:plan');
    const isTicked = (phases: Landed) =>
        phases.planPresses.recordOf(phases.rows[0])?.verdict === 'tick';
    const reloaded = async () => {
        const again = new Phases() as unknown as Landed;
        again.init({}, cx);
        await settled();
        return again;
    };
    const taken = async (phases: Landed) => {
        state({ taken: lines().at(-1)?.at });
        await readAgain(phases);
    };
    const ticked = async (words: string) => {
        at.isTicksLocked = false;
        const phases = landed(['step one'], {
            kept: { 'steer:a:plan': words },
        });
        await settled();
        await press(phases);
        return phases;
    };

    test.each([
        ['nothing typed since', 'go on', 'go on', ''],
        ['more typed since', 'go on', 'go on, then rest', ', then rest'],
        ['the same words twice', 'go on', 'go on go on', 'go on'],
        ['a longer word', 'ok', 'okay then', 'okay then'],
        ['words before them', 'go on', 'first go on', 'first go on'],
        ['his words changed', 'go on', 'go home', 'go home'],
        ['a tick with no words', '', 'later words', 'later words'],
    ])(
        'read by its thread takes only the words it carried: %s',
        async (_what, said, now, left) => {
            const phases = await ticked(said);
            box(phases)?.set_value(now);
            // as the box's own change keeps it
            if (at.stores.phases) at.stores.phases['steer:a:plan'] = now;
            await readAgain(phases);
            expect(box(phases)?.value()).toBe(now);
            await taken(phases);
            expect(box(phases)?.value()).toBe(left);
            expect(isTicked(phases)).toBe(false);
            expect(at.stores.phases?.['steer:a:plan'] ?? '').toBe(left);
        },
    );

    test('waits through a read that misses its thread, his words with it', async () => {
        const phases = await ticked('go on');
        const threads = at.files.get(`${SHELF}/threads.json`) ?? '';
        at.files.set(`${SHELF}/threads.json`, '{"threads":[]}');
        await readAgain(phases);
        expect(box(phases)?.value()).toBe('go on');
        at.files.set(`${SHELF}/threads.json`, threads);
        await readAgain(phases);
        expect(isTicked(phases)).toBe(true);
    });

    test('still waits after a reload, a second press takes it back', async () => {
        await ticked('go on');
        const again = await reloaded();
        expect(isTicked(again)).toBe(true);
        await press(again);
        expect(lines().at(-1)).toMatchObject({ id: 'plan', verdict: 'untick' });
        await taken(again);
        expect(box(again)?.value()).toBe('go on');
    });

    test('read while phases reloaded takes its words, so the next tick carries none of them', async () => {
        await ticked('go on');
        state({ taken: lines().at(-1)?.at });
        const again = await reloaded();
        expect([box(again)?.value(), isTicked(again)]).toEqual(['', false]);
        await press(again);
        expect(lines().at(-1)).not.toHaveProperty('steer');
    });

    test('reads open once its thread changes the plan', async () => {
        const phases = await ticked('go on');
        state({ plan: { lines: ['step two'] } });
        await readAgain(phases);
        expect(isTicked(phases)).toBe(false);
        await press(phases);
        expect(lines().at(-1)).toMatchObject({
            text: 'step two',
            verdict: 'tick',
        });
    });

    test('on a changed plan that could not be written leaves the first tick’s words to go when it is read', async () => {
        const phases = await ticked('go on');
        state({ plan: { lines: ['step two'] } });
        await readAgain(phases);
        box(phases)?.set_value('go on, then rest');
        at.isTicksLocked = true;
        await press(phases);
        at.isTicksLocked = false;
        state({ plan: { lines: ['step two'] }, taken: lines().at(-1)?.at });
        await readAgain(phases);
        expect(box(phases)?.value()).toBe(', then rest');
    });

    test('written after a press the thread is only now reading still waits', async () => {
        const phases = landed(['step one'], {
            kept: { 'steer:a:plan': 'go on' },
        });
        await settled();
        const later = Date.now() + 10_000;
        at.files.set(
            TICKS,
            `${JSON.stringify({ at: later, id: 'o1', verdict: 'tick' })}\n`,
        );
        await press(phases);
        state({ taken: later });
        await readAgain(phases);
        expect([isTicked(phases), box(phases)?.value()]).toEqual([
            true,
            'go on',
        ]);
    });

    test('two presses at once are a tick taken back', async () => {
        const phases = landed(['step one']);
        await settled();
        await Promise.all([press(phases), press(phases)]);
        await readAgain(phases);
        expect(lines().map((l) => l.verdict)).toEqual(['tick', 'untick']);
        expect(isTicked(phases)).toBe(false);
        expect(at.stores.phases).not.toHaveProperty('plan-sent:a');
    });

    test('that could not be written draws open and keeps his words', async () => {
        const phases = landed(['step one'], {
            kept: { 'steer:a:plan': 'go on' },
        });
        await settled();
        at.isTicksLocked = true;
        await press(phases);
        at.isTicksLocked = false;
        await readAgain(phases);
        expect([isTicked(phases), box(phases)?.value()]).toEqual([
            false,
            'go on',
        ]);
        expect(at.stores.phases).not.toHaveProperty('plan-sent:a');
    });
});

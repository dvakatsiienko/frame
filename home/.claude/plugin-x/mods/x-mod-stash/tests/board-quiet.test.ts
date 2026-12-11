import { isSeated } from '../hooks/roster.ts';
import {
    HERE,
    MIN,
    NOW,
    PEER,
    board,
    fleet,
    held,
    rowsBySid,
} from './board-world.ts';
import { expect, test } from './shared-boot.ts';

test('a row shows 🤫 n while its session holds n member pings, nothing at 0', async ($, on) => {
    fleet(on, {
        [`quiet-held:${HERE}`]: [held('a', 'x', 1), held('b', 'y', 2)],
        [`quiet-held:${PEER}`]: [],
    });
    const rows = await rowsBySid($);
    expect([rows[HERE]?.includes('🤫 2'), rows[PEER]?.includes('🤫')]).toEqual([
        true,
        false,
    ]);
});

test('🤫 n opens the held pings: sender, age, first line', async ($, on) => {
    fleet(on, {
        [`quiet-held:${HERE}`]: [held('🔎 sixth sense', 'round 2 clean', 3)],
    });
    const ui = await board($);
    const closed = (await ui.findAll({ type: 'Text' })).some((t) =>
        t.text?.includes('round 2 clean'),
    );
    await ui.press({ key: `fold:quiet:${HERE}` });
    const line = (await ui.findAll({ type: 'Text' })).find((t) =>
        t.text?.includes('round 2 clean'),
    )?.text;
    expect([closed, line]).toEqual([
        false,
        '🤫 🔎 sixth sense · 3m ago: round 2 clean',
    ]);
});

test('a held message of many lines draws its first line in the row', async ($, on) => {
    fleet(on, {
        [`quiet-held:${HERE}`]: [
            held('🔎 sixth sense', 'round 2 clean\nthe detail', 3),
        ],
    });
    const ui = await board($);
    await ui.press({ key: `fold:quiet:${HERE}` });
    expect(
        (await ui.findAll({ type: 'Text' })).find((t) =>
            t.text?.includes('round 2 clean'),
        )?.text,
    ).toBe('🤫 🔎 sixth sense · 3m ago: round 2 clean');
});

const PEER_NAME = '☕️ 🔧 FRM-1 code: x';

// the stuck alarm: a held ping past the idle wait (10 min) + 2 min turns clio's 🤫 n red
const heldFor = (ms: number) => ({
    [`quiet-held:${HERE}`]: [{ at: NOW - ms, from: PEER_NAME, text: 'step 2' }],
});

test('a held ping past the wait + 2 min turns the 🤫 n red', async ($, on) => {
    fleet(on, heldFor(13 * MIN));
    const badge = await (await board($)).find({ text: '🤫 1', type: 'Text' });
    expect(badge?.props.color).toBe('error');
});

// FRM-570 exit 16, FRM-579: a chair is a record's role, a claim for clio, a wing, crow and helga; a name alone carries none
test('a chair comes from a role, never a name', () => {
    expect([isSeated(undefined), isSeated('wing'), isSeated('codie')]).toEqual([
        false,
        true,
        true,
    ]);
});

test('a held ping inside the wait + 2 min keeps the 🤫 n plain', async ($, on) => {
    fleet(on, heldFor(11 * MIN));
    const badge = await (await board($)).find({ text: '🤫 1', type: 'Text' });
    expect(badge?.props.color).toBeUndefined();
});

// FRM-429 exit 2 (dima's o56): no quiet-comms card draws on any board; held pings stay in the store
test('no quiet-comms card draws on clio’s board, with pings held', async ($, on) => {
    fleet(
        on,
        {
            [`quiet-held:${HERE}`]: [
                { at: NOW - MIN, from: PEER_NAME, text: 'step 2' },
            ],
        },
        { isOwner: true },
    );
    const ui = await board($);
    expect([
        await ui.find({ key: 'quiet:card', type: 'Box' }),
        await ui.find({ text: /quiet comms/, type: 'Text' }),
    ]).toEqual([undefined, undefined]);
});

// FRM-703 H10, exit 7: an open board's tick asked the registry 2–3 times, each a dir list, a read per session and a `ps`
test('an open board reads the session registry once a tick', async ($, on) => {
    const lists: number[] = [];
    on('fs.list', (_$, e, next) => {
        if (e.path.endsWith('/.claude/sessions')) lists.push(1);
        return next(e);
    });
    const { clock } = fleet(on, {}, { isOwner: true });
    await board($);
    const was = lists.length;
    await clock.advance(4000);
    expect(lists.length - was).toBe(1);
});

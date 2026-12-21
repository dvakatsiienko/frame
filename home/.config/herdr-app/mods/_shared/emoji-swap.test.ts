import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';

import { fixture } from './emoji-fixture.ts';

vi.mock('gpui-base', () => ({}));
vi.mock('gpui-kit', () => ({}));
vi.mock('herdr', () => ({ home: () => '/nowhere' }));

const { ANTENNA_KNOBS } = await import('../x-herdr-antenna/settings.js');
const { joinedTexts } = await import('../x-herdr-chat/joins.js');
const { startWords } = await import('../x-herdr-chat/opening-view.js');
const { pages, rowWords } = await import('../x-herdr-chat/settings-model.js');
const { bandParts } = await import('../x-herdr-fleet-stats/fleet-stats.js');
const { pushLine } = await import('../x-herdr-orbit/presses.js');
const { emoji, holdEmoji } = await import('./emoji-names.js');
const { PITCH } = await import('./pitcher.js');
const { pressLabel } = await import('./press.js');

const LIST = JSON.parse(
    readFileSync(
        join(import.meta.dirname, '../x-herdr-fleet-stats/stats.json'),
        'utf8',
    ),
);
const FLEET = {
    slipstreams: 2,
    winds: { byDima: [1], byMod: [1], byProposal: [1], bySelf: [1] },
};

// each name as itself, so a drawn one says which name it asked
const named = Object.fromEntries(
    Object.keys(fixture).map((n) => [n, `«${n}»`]),
);
const swap = (swaps: Record<string, string>) =>
    holdEmoji({ ...fixture, ...swaps });
afterEach(() => holdEmoji(fixture));

// FRM-759 exit 1, the herdr half: a swap in the store alone shows in every place that draws it
describe('a swapped store shows', () => {
    test("in antenna's settings and the chat's", () => {
        holdEmoji(named);
        const groups = pages.flatMap((p) => p.groups);
        const press = groups
            .flatMap((g) => g.rows)
            .find((r) => r.key === 'stash.wind.text.press');
        if (!press) throw new Error('no press row');
        expect([
            ANTENNA_KNOBS.find((k) => k.key === 'antenna.details.hot')?.label,
            groups.map((g) => g.heading).filter((h) => h.includes('«')),
            rowWords(press, {}).title,
        ]).toEqual([
            'keep hot «keep-hot»',
            ['«second-wind» second wind', '«afk» afk', '«keep-hot» keep hot'],
            'when you press «second-wind»',
        ]);
    });

    test("on the opening screen's button, both ways", () => {
        holdEmoji(named);
        expect([startWords(false), startWords(true)]).toEqual([
            'start «badge-clio» clio',
            'starting «badge-clio» clio…',
        ]);
    });

    test('in the fleet stats: a row leads with it, and so does its hover', () => {
        holdEmoji(named);
        const parts = bandParts(LIST, { fleet: FLEET });
        expect(parts.map((p) => [p.text, p.tip])).toEqual([
            [
                '«wind-by-mod»1 «second-wind»1 «wind-by-thread»1 💫1',
                "second winds\n«wind-by-mod» 1 auto\n«second-wind» 1 by hand\n«wind-by-thread» 1 taken by the thread\n💫 1 on a coordinator's proposal",
            ],
            ['«pitcher-pitch»2', 'messages\n«pitcher-pitch» 2 slipstreamed'],
        ]);
    });

    test("in the pitcher's five states, a tick and the line a push sends", () => {
        holdEmoji(named);
        expect([
            Object.values(PITCH).map((s) => s.emoji),
            pressLabel(null).tick,
            pressLabel(null, { isMidturn: true }).tick,
            pushLine('o1', 'tick'),
        ]).toEqual([
            Object.keys(PITCH).map((k) => `«pitcher-${k}»`),
            '«pitcher-ready»',
            '«pitcher-midturn»',
            '«pitcher-push» o1 ticked',
        ]);
    });
});

// exit 2
test('two meanings of one emoji move apart: afk from midturn, the tick from ready', () => {
    swap({ afk: '🍇', tick: '🍈' });
    expect([
        PITCH.midturn.emoji,
        PITCH.ready.emoji,
        emoji('afk'),
        emoji('tick'),
    ]).toEqual(['💨', '🛎️', '🍇', '🍈']);
});

// exit 4
test('a line joined under an old emoji is still drawn as his after a swap', () => {
    swap({ 'pitcher-pitch': '🍇' });
    const entry = (head: string) => ({
        attachment: {
            content: [
                `${head} dima wrote this in herdr while you worked; it joins this turn as his own words:\n«ship it»`,
            ],
            type: 'hook_additional_context',
        },
        type: 'attachment',
    });
    expect(
        ['🍕', '💨', '🍇', '🇺🇦', '🐦‍🔥', '1️⃣', '?', 'so'].map((e) =>
            joinedTexts(entry(e)),
        ),
    ).toEqual([...Array(7).fill(['ship it']), []]);
});

// exit 5: a thread's name is an address, never a drawn emoji
test('a clio badge swapped before the opening screen loads leaves her tab found by its name', async () => {
    vi.resetModules();
    const names = await import('./emoji-names.js');
    names.holdEmoji({ ...fixture, 'badge-clio': '🍇' });
    const screen = await import('../x-herdr-chat/opening-view.js');
    const tab = { address: 't1', tab_name: '🦉 clio' };
    expect(screen.mainClioOf([tab])).toBe(tab);
});

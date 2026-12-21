import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import './emoji-fixture.ts';

vi.mock('herdr', () => ({ home: () => '/nowhere' }));

const { ANTENNA_KNOBS } = await import('../x-herdr-antenna/settings.js');
const { pages } = await import('../x-herdr-chat/settings-model.js');
const { bandParts } = await import('../x-herdr-fleet-stats/fleet-stats.js');
const { pushLine } = await import('../x-herdr-orbit/presses.js');
const { PITCH } = await import('./pitcher.js');

const LIST = JSON.parse(
    readFileSync(
        join(import.meta.dirname, '../x-herdr-fleet-stats/stats.json'),
        'utf8',
    ),
);
const WINDS = { byDima: [1], byMod: [1], byProposal: [1], bySelf: [1] };
const FLEET = { asksOpened: 1, pushed: 1, slipstreams: 1, winds: WINDS };

const words = () => ({
    knobs: ANTENNA_KNOBS.map((k) => k.label),
    pitch: Object.entries(PITCH).map(([k, v]) => [k, v.emoji, v.word]),
    push: [pushLine('o1', 'tick'), pushLine('o1', 'replay')],
    settings: pages.flatMap((p) => [
        `${p.icon} ${p.title}`,
        ...p.groups.flatMap((g) => [
            g.heading,
            ...g.rows.map((r) => `${r.key}: ${r.title} | ${r.why ?? ''}`),
        ]),
    ]),
    stats: bandParts(LIST, { fleet: FLEET }).map((p) => [p.text, p.tip]),
});

// taken at 44d42649, before the words read the store: a word changed on purpose moves its line in the snapshot
test('every settings word, state and pushed line reads as it did before the emoji store (FRM-759 exit 4)', () => {
    expect(words()).toMatchSnapshot();
});

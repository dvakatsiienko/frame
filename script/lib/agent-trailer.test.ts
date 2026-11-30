import { describe, expect, test } from 'vitest';

import { modelFor, roleFor, seatName, trailerAdd } from './agent-trailer.ts';

describe('roleFor', () => {
    test.each([
        ['🦉 clio', 'clio'],
        ['🦉 clio (fork)', 'clio-side'],
        ['🦉 clio (fork 2)', 'clio-side'],
        ['🦉 clio (side)', 'clio-side'],
        ['🦉🪽 clio: wing 2', 'clio-wing-2'],
        ['🦉🪽 clio', 'clio-wing'],
        ['⚡ 🔧 codie: BYT-100', 'codie'],
        ['☕️ 🔧 BYT-100 code: review gate', 'codie'],
        ['🌗 🔎 cli lane sixth sense: #125', 'sixth-sense'],
        ['⚡ 🔧 codie: mods lane 3 | FRM-467', 'codie'],
        ['🌗 🔎 sixth sense: cli lane | #125', 'sixth-sense'],
        ['☕️ 🔎 BYT-100 verify: #125', 'sixth-sense'],
        ['🎀 helga', 'helga'],
        ['frame-df', 'frame-df'],
    ])('reads the role of %s', (name, role) => {
        expect(roleFor(name)).toBe(role);
    });
});

describe('modelFor', () => {
    test.each([
        ['claude-opus-5-5', 'Claude Opus 5.5'],
        ['claude-fable-5-1', 'Claude Fable 5.1'],
        ['claude-haiku-5-5-20261001', 'Claude Haiku 5.5'],
    ])('names %s as its product', (id, name) => {
        expect(modelFor(id)).toBe(name);
    });
});

describe('trailerAdd', () => {
    test('appends the trailer after a blank line', () => {
        expect(
            trailerAdd('🔧 x: a change\n\n- a: b\n', 'clio', 'Claude Opus 5.5'),
        ).toBe('🔧 x: a change\n\n- a: b\n\nAgent: clio · Claude Opus 5.5\n');
    });

    test('leaves a message that already carries one', () => {
        const message = '🔧 x: a change\n\nAgent: codie · Claude Sonnet 5.5\n';
        expect(trailerAdd(message, 'clio', 'Claude Opus 5.5')).toBe(message);
    });
});

// a seat switch moves the record at once and the live name only later (FRM-596 gap 5, 25 Nov 17:30)
describe('seatName', () => {
    const records = JSON.stringify({
        threads: [
            { display: '🦉 clio', sessionId: 's-main' },
            { display: '🦉🪽 clio: wing 1', sessionId: 's-old' },
            { display: 'taxes', roleName: '🦉 clio', sessionId: 's-titled' },
        ],
    });
    test("a titled seat reads its role's own name", () => {
        expect(seatName(records, 's-titled', 'taxes')).toBe('🦉 clio');
    });
    test('the thread record outranks the lagging live name', () => {
        expect(seatName(records, 's-main', '🦉🪽 clio: wing 1')).toBe(
            '🦉 clio',
        );
    });
    test('a session with no record, or records that do not parse, keep the live name', () => {
        expect([
            seatName(records, 's-none', '⚡ 🔧 mods | FRM-1'),
            seatName('{"thr', 's-main', '🦉🪽 clio: wing 1'),
        ]).toEqual(['⚡ 🔧 mods | FRM-1', '🦉🪽 clio: wing 1']);
    });
});

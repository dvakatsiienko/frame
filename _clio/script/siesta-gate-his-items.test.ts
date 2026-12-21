import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

import { stop } from './siesta-gate.ts';
import { SID, fixtureHome, said } from './siesta-gate-world.ts';

describe('his items wait for his prompt', () => {
    const stopOn = (home: string, rows: object[]) => {
        const file = join(home, 'pace.jsonl');
        writeFileSync(file, rows.map((r) => JSON.stringify(r)).join('\n'));
        return {
            session_id: SID,
            stop_hook_active: false,
            transcript_path: file,
        };
    };
    const orbitAdd = {
        message: {
            content: [
                {
                    input: { asks: [], op: 'add' },
                    name: 'mcp__x-mod-stash__orbit',
                    type: 'tool_use',
                },
            ],
        },
        type: 'assistant',
    };
    const reply = {
        message: { content: [{ text: 'on it', type: 'text' }] },
        type: 'assistant',
    };
    // cc writes a peer's message as an isMeta user row with origin.kind peer
    const peerRow = {
        isMeta: true,
        message: {
            content:
                'Another Claude session sent a message:\n<cross-session-message from="codie">[ask] x</cross-session-message>',
        },
        origin: { kind: 'peer' },
        type: 'user',
    };
    const turnFrom = (home: string, opener: string) =>
        stopOn(home, [
            { message: { content: opener }, type: 'user' },
            orbitAdd,
        ]);

    test('a job-woken turn that asks him is hinted, never blocked', () => {
        const home = fixtureHome();
        const out = stop(home, turnFrom(home, '<task-notification> done'));
        expect(said(out)).toContain('his items wait');
        expect(out).not.toHaveProperty('decision');
    });

    test('a queue run holds the hint off', () => {
        const home = fixtureHome();
        const flags = join(home, '.local/state/clio/queue-run');
        mkdirSync(flags, { recursive: true });
        writeFileSync(join(flags, SID), '');
        const out = stop(home, turnFrom(home, '<task-notification> done'));
        expect(said(out) ?? '').not.toContain('his items wait');
    });

    test('his own prompt opening an ask is fine', () => {
        const home = fixtureHome();
        const out = stop(home, turnFrom(home, 'go 1 + 2'));
        expect(said(out) ?? '').not.toContain('his items wait');
    });

    test('a peer-woken turn that asks him is hinted', () => {
        const home = fixtureHome();
        const out = stop(home, stopOn(home, [peerRow, orbitAdd]));
        expect(said(out)).toContain('his items wait');
    });

    test.each([
        ['x-mod-stash', false],
        ['x-other', true],
    ])(
        'a peer-woken turn a line %s sent as his joined is hinted: %s',
        (name, isHinted) => {
            const home = fixtureHome();
            const sent = {
                attachment: {
                    origin: { asUser: true, kind: 'plugin', name },
                    prompt: 'and ship the kiwi page',
                    type: 'queued_command',
                },
                type: 'attachment',
            };
            const out = stop(home, stopOn(home, [peerRow, sent, orbitAdd]));
            expect((said(out) ?? '').includes('his items wait')).toBe(isHinted);
        },
    );

    test.each([
        '🍕 dima wrote this in herdr while you worked; it joins this turn as his own words:',
        '🪐 dima wrote this in herdr while you worked; it joins this turn as his own words:',
        '? dima wrote these 2, in order, in herdr while you worked; it joins this turn as his own words:',
    ])(
        'his joined words hold the hint off, whatever leads them: %s',
        (head) => {
            const home = fixtureHome();
            const joined = {
                attachment: { content: `${head}\n«go»`, type: 'hook_context' },
                type: 'attachment',
            };
            const out = stop(home, stopOn(home, [peerRow, joined, orbitAdd]));
            expect(said(out) ?? '').not.toContain('his items wait');
        },
    );

    test('a peer-woken turn without an add is not hinted for an earlier turn', () => {
        const home = fixtureHome();
        const earlier = {
            message: { content: '<task-notification> done' },
            type: 'user',
        };
        const out = stop(
            home,
            stopOn(home, [earlier, orbitAdd, reply, peerRow, reply]),
        );
        expect(said(out) ?? '').not.toContain('his items wait');
    });

    test('the hint is given once a turn', () => {
        const home = fixtureHome();
        const feedback = {
            isMeta: true,
            message: {
                content:
                    "Stop hook feedback:\n🙋 this turn began on a member's or a job's event and opened one of dima's items",
            },
            type: 'user',
        };
        const out = stop(
            home,
            stopOn(home, [peerRow, orbitAdd, feedback, reply]),
        );
        expect(said(out) ?? '').not.toContain('his items wait');
    });
});

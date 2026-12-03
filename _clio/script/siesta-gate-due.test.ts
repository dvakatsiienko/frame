import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

import { prompt, stop } from './siesta-gate.ts';
import {
    HOUR,
    commit,
    fixtureHome,
    said,
    stamp,
    stopInput,
} from './siesta-gate-world.ts';

describe('the siesta comes due', () => {
    const plant = (home: string, files: string[]) => {
        const repo = join(home, 'frame');
        for (const file of files) {
            mkdirSync(join(repo, file, '..'), { recursive: true });
            writeFileSync(join(repo, file), 'x');
        }
        commit(home, 0, 'clio');
    };

    // n text files cycling through a memory leaf, a rule and a skill
    const memoryTexts = (n: number) =>
        Array.from(
            { length: n },
            (_, i) =>
                `${['_clio/memory', 'home/.claude/rules', '_clio/plugin-clio/skills/boot'][i % 3]}/leaf-${i}.md`,
        );

    test('eight memory, rule or skill text files of clio’s make it due', () => {
        const home = fixtureHome();
        plant(home, memoryTexts(8));
        expect(said(stop(home, stopInput(home)))).toContain(
            '8 memory, rule or skill text files',
        );
    });

    test('seven memory, rule or skill text files of clio’s make none due', () => {
        const home = fixtureHome();
        plant(home, memoryTexts(7));
        expect(stop(home, stopInput(home))).toBeUndefined();
    });

    test('a skill’s code files never count as memory text', () => {
        const home = fixtureHome();
        plant(home, [
            'home/.claude/plugin-x/skills/crew-adviser/scripts/wake.ts',
            'home/.claude/plugin-x/skills/crew-adviser/scripts/wake.test.ts',
            'home/.claude/plugin-x/skills/crew-adviser/scripts/decision.ts',
        ]);
        expect(stop(home, stopInput(home))).toBeUndefined();
    });

    test.each([
        'x linear set FRM-9 --state Done',
        "x linear set FRM-9 --state 'Canceled'",
        "node script/ticket-sign.ts FRM-9 re-signed 'why'",
        'x lane landed FRM-9 --pr 161 --apply',
    ])('clio’s «%s» since the stamp makes it due', (command) => {
        const home = fixtureHome();
        const input = stopInput(home);
        appendFileSync(
            input.transcript_path,
            `\n${JSON.stringify({ message: { content: [{ input: { command }, name: 'Bash', type: 'tool_use' }] }, timestamp: new Date().toISOString(), type: 'assistant' })}`,
        );
        expect(said(stop(home, input))).toContain('ticket close(s) or sign(s)');
    });

    test.each([
        'x linear set FRM-9 --state Todo',
        "node script/ticket-sign.ts FRM-9 changed 'tiny'",
        'x lane landed FRM-9 --pr 161',
    ])('clio’s «%s» makes none due', (command) => {
        const home = fixtureHome();
        const input = stopInput(home);
        appendFileSync(
            input.transcript_path,
            `\n${JSON.stringify({ message: { content: [{ input: { command }, name: 'Bash', type: 'tool_use' }] }, timestamp: new Date().toISOString(), type: 'assistant' })}`,
        );
        expect(stop(home, input)).toBeUndefined();
    });

    test('a ticket close within 30 min of the stamp makes none due', () => {
        const home = fixtureHome();
        writeFileSync(
            join(home, '.local/state/clio/siesta-last'),
            `${stamp(new Date(Date.now() - 10 * 60_000))}\n`,
        );
        const input = stopInput(home);
        appendFileSync(
            input.transcript_path,
            `\n${JSON.stringify({ message: { content: [{ input: { command: 'x linear set FRM-9 --state Done' }, name: 'Bash', type: 'tool_use' }] }, timestamp: new Date().toISOString(), type: 'assistant' })}`,
        );
        expect(stop(home, input)).toBeUndefined();
    });

    test.each([
        [
            'two ticket closes',
            [
                'x linear set FRM-9 --state Done',
                'x linear set FRM-8 --state Done',
            ],
        ],
        ['a landed lane', ['x lane landed FRM-9 --pr 161 --apply']],
    ])('%s within 30 min of the stamp makes it due', (_name, commands) => {
        const home = fixtureHome();
        writeFileSync(
            join(home, '.local/state/clio/siesta-last'),
            `${stamp(new Date(Date.now() - 10 * 60_000))}\n`,
        );
        const input = stopInput(home);
        for (const command of commands)
            appendFileSync(
                input.transcript_path,
                `\n${JSON.stringify({ message: { content: [{ input: { command }, name: 'Bash', type: 'tool_use' }] }, timestamp: new Date().toISOString(), type: 'assistant' })}`,
            );
        expect(said(stop(home, input))).toContain('ticket close(s) or sign(s)');
    });

    test('a ticket close before the stamp makes none due', () => {
        const home = fixtureHome();
        const input = stopInput(home);
        appendFileSync(
            input.transcript_path,
            `\n${JSON.stringify({ message: { content: [{ input: { command: 'x linear set FRM-9 --state Done' }, name: 'Bash', type: 'tool_use' }] }, timestamp: new Date(Date.now() - 2 * HOUR).toISOString(), type: 'assistant' })}`,
        );
        expect(stop(home, input)).toBeUndefined();
    });

    const reply = (input: { transcript_path: string }, n: number, at: Date) => {
        for (let i = 0; i < n; i++)
            appendFileSync(
                input.transcript_path,
                `\n${JSON.stringify({ message: { content: [{ text: `PR ${i} is merged`, type: 'text' }] }, timestamp: at.toISOString(), type: 'assistant', uuid: `reply-${i}` })}`,
            );
    };

    test('six replies claiming «merged» since the stamp make it due', () => {
        const home = fixtureHome();
        const input = stopInput(home);
        reply(input, 6, new Date());
        expect(said(stop(home, input))).toContain('6 claim(s) to dima');
    });

    test('five replies claiming «merged» since the stamp make none due', () => {
        const home = fixtureHome();
        const input = stopInput(home);
        reply(input, 5, new Date());
        expect(stop(home, input)).toBeUndefined();
    });

    test('six replies claiming «merged» before the stamp make none due', () => {
        const home = fixtureHome();
        const input = stopInput(home);
        reply(input, 6, new Date(Date.now() - 2 * HOUR));
        expect(stop(home, input)).toBeUndefined();
    });

    test('another agent’s memory file makes none due', () => {
        const home = fixtureHome();
        const repo = join(home, 'frame');
        mkdirSync(join(repo, '_clio/memory'), { recursive: true });
        writeFileSync(join(repo, '_clio/memory/craft-pm.md'), 'x');
        commit(home, 0, 'codie');
        expect(stop(home, stopInput(home))).toBeUndefined();
    });

    const stampedAgo = (home: string, minutes: number) =>
        writeFileSync(
            join(home, '.local/state/clio/siesta-last'),
            `${stamp(new Date(Date.now() - minutes * 60_000))}\n`,
        );

    test('eight memory text files 20 min after the stamp make none due', () => {
        const home = fixtureHome();
        stampedAgo(home, 20);
        plant(home, memoryTexts(8));
        expect(stop(home, stopInput(home))).toBeUndefined();
    });

    test('eight memory text files 61 min after the stamp make it due', () => {
        const home = fixtureHome();
        stampedAgo(home, 61);
        plant(home, memoryTexts(8));
        expect(said(stop(home, stopInput(home)))).toContain(
            '8 memory, rule or skill text files',
        );
    });

    test('40 files 20 min after the stamp make none due', () => {
        const home = fixtureHome();
        stampedAgo(home, 20);
        commit(home, 40, 'clio');
        expect(stop(home, stopInput(home))).toBeUndefined();
    });

    test('a member’s done 20 min after the stamp still makes it due', () => {
        const home = fixtureHome();
        stampedAgo(home, 20);
        prompt(home, {
            prompt: '<cross-session-message from="uds:/tmp/cc-socks/1.sock" from-name="⚡ 🔧 codie: clio-lean | FRM-1">\n[done] FRM-1 shipped\n</cross-session-message>',
        });
        expect(said(stop(home, stopInput(home)))).toContain(
            '1 member done ping(s)',
        );
    });

    test('39 files, another agent’s, or the pocket’s auto commits make none due', () => {
        const home = fixtureHome();
        commit(home, 39, 'clio');
        commit(home, 5, 'clio-side');
        commit(home, 5, 'codie');
        commit(home, 5, 'clio', '📜 pocket: pk-1 (auto)');
        expect(stop(home, stopInput(home))).toBeUndefined();
    });
});

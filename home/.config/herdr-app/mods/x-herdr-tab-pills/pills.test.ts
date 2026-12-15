import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, test } from 'vitest';

import {
    askBegin,
    askEnd,
    askFocusFirst,
    askKeyStep,
    closeAsks,
    closeOrAsk,
    closeWords,
    dialogActs,
    leadPane,
    pillLabel,
    pillName,
    swallow,
} from './pills.js';

const pane = (pane: string, more: object = {}) => ({
    focused: false,
    pane,
    program: { agent: false },
    tab: 'tb1',
    terminal: pane.replace('p', 't'),
    ...more,
});

describe('the pane that speaks for a tab', () => {
    test('the focused one wins over an agent', () => {
        const all = [
            pane('p1', { program: { agent: true } }),
            pane('p2', { focused: true }),
        ];
        expect(leadPane(all, 'tb1')?.pane).toBe('p2');
    });

    test('with none focused, its agent', () => {
        const all = [pane('p1'), pane('p2', { program: { agent: true } })];
        expect(leadPane(all, 'tb1')?.pane).toBe('p2');
    });

    test('with no agent, the first', () => {
        expect(leadPane([pane('p1'), pane('p2')], 'tb1')?.pane).toBe('p1');
    });

    test("another tab's pane never speaks for this one", () => {
        const all = [pane('p9', { focused: true, tab: 'tb2' }), pane('p1')];
        expect(leadPane(all, 'tb1')?.pane).toBe('p1');
    });
});

describe("a pill's name", () => {
    const names = { t1: '⚡ 🔧 codie: herdr | FRM-635' };

    test('a thread shows its registry name, the member word dropped, whole on hover', () => {
        expect(pillName({ name: 'Claude Code' }, ['t1'], names)).toEqual({
            full: '⚡ 🔧 codie: herdr | FRM-635',
            isThread: true,
            label: '🔧 herdr | FRM-635',
        });
    });

    test('a thread in a pane that does not speak still names the tab', () => {
        expect(pillName({ name: '3' }, ['t7', 't1'], names).label).toBe(
            '🔧 herdr | FRM-635',
        );
    });

    test("a tab with no thread keeps the tab's own name", () => {
        expect(pillName({ name: 'logs' }, ['t7', null], names)).toEqual({
            full: 'logs',
            isThread: false,
            label: 'logs',
        });
    });

    test('no published names yet: the tab name', () => {
        expect(pillName({ name: 'logs' }, ['t1'], null).label).toBe('logs');
    });

    test.each([
        ['🦉 clio', '🦉 clio'],
        ['⚡ 🔎 sixth: mods | FRM-634', '🔎 mods | FRM-634'],
        ['🌗 🔧 cli', '🔧 cli'],
        ['🌘 🔧 shift: herdr', '🔧 herdr'],
        ['⚡', '⚡'],
        ['zsh: not a badge', 'zsh: not a badge'],
    ])('the label of «%s»', (name, label) => {
        expect(pillLabel(name)).toBe(label);
    });
});

describe('the × asks before it closes', () => {
    const reply = (facts: object) => ({
        code: 0,
        stdout: JSON.stringify(facts),
    });
    const idle = reply({ foreground: { pid: 10 }, pid: 10, state: 'live' });
    const busy = reply({ foreground: { pid: 42 }, pid: 10, state: 'live' });

    test.each([
        ['an agent', { agent: true }, idle],
        ['a shell with a program running in it', { shell: true }, busy],
        [
            'a program that is no shell, though it is its own foreground',
            { shell: false },
            idle,
        ],
        ['a read that failed', { shell: true }, { code: 1, stdout: '' }],
        ['a read that never came back', { shell: true }, null],
        [
            'a reply that is not json',
            { shell: true },
            { code: 0, stdout: 'no such terminal' },
        ],
        [
            'a reply with no foreground',
            { shell: true },
            reply({ pid: 10, state: 'live' }),
        ],
        [
            'a state herdr never named to us',
            { shell: true },
            reply({ foreground: { pid: 10 }, pid: 10, state: 'paused' }),
        ],
        [
            'a failed read that still printed an idle shell',
            { shell: true },
            {
                code: 1,
                stdout: JSON.stringify({
                    foreground: { pid: 10 },
                    pid: 10,
                    state: 'live',
                }),
            },
        ],
        [
            'a live shell with no pid on either side',
            { shell: true },
            reply({ foreground: {}, state: 'live' }),
        ],
    ])('%s asks', (_name, program, got) => {
        expect(closeAsks(program, 't1', got)).toBe(true);
    });

    test.each([
        ['an idle shell', { shell: true }, 't1', idle],
        [
            'an ended terminal',
            { shell: false },
            't1',
            reply({ foreground: null, pid: 10, state: 'finished' }),
        ],
        ['a pane with no terminal', null, null, null],
    ])('%s closes at once', (_name, program, terminal, got) => {
        expect(closeAsks(program, terminal, got)).toBe(false);
    });

    test('the dialog names what ends', () => {
        expect(closeWords('logs', 0).detail).toContain(
            'the program running in it',
        );
        expect(closeWords('🦉 clio', 1).detail).toContain('its agent');
        expect(closeWords('pair', 2).detail).toContain('2 agents');
    });

    test("a space's last tab says the space goes too, in T15's words", () => {
        expect(closeWords('🧪 haiku probe', 1, 'tab', true).detail).toBe(
            'closing the tab ends its agent, and the space closes too.',
        );
        expect(closeWords('🐦‍⬛ crow', 0, 'tab', true, false).detail).toBe(
            'it is the last tab, so the space closes too.',
        );
    });
});

test('a press or a wheel on the bar goes no further', () => {
    let stopped = 0;
    swallow(null, { stop_propagation: () => stopped++ });
    expect(stopped).toBe(1);
});

test('no colour is a literal: every one comes from the theme', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    for (const name of ['main.js', 'pills.js'])
        expect(readFileSync(join(here, name), 'utf8')).not.toMatch(
            /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/,
        );
});

describe('one close ask at a time', () => {
    afterEach(askEnd);

    test('a second press while one is open is refused', () => {
        askBegin();
        expect(askBegin()).toBe(false);
    });

    test('a press after the dialog went asks again', () => {
        askBegin();
        askEnd();
        expect(askBegin()).toBe(true);
    });
});

// the ci reviewer on #206: a copy closed mid-read gave the ask back, then its check still opened a dialog; a dialog that
// failed to open kept the ask, and ⌘W and × stayed silent until a reload
describe("a held ask's check", () => {
    afterEach(askEnd);
    const live = [{ program: { agent: true }, terminal: 't1' }];
    const plain = [{ program: { agent: false }, terminal: null }];
    const stepOf = (over: Partial<Parameters<typeof closeOrAsk>[0]>) => {
        const did: string[] = [];
        return {
            did,
            step: {
                ask: () => did.push('ask'),
                close: () => did.push('close'),
                isGone: () => false,
                panes: live,
                read: async () => null,
                ...over,
            },
        };
    };

    test('a copy closed mid-read opens no dialog and closes no tab', async () => {
        askBegin();
        let isGone = false;
        const { did, step } = stepOf({
            isGone: () => isGone,
            panes: [{ program: { agent: false }, terminal: 't1' }],
            read: async () => {
                isGone = true;
                askEnd();
                return null;
            },
        });
        expect(await closeOrAsk(step)).toBe('gone');
        expect(did).toEqual([]);
        expect(askBegin()).toBe(true);
    });

    test('a dialog that fails to open gives the ask back', async () => {
        askBegin();
        const { step } = stepOf({
            ask: () => {
                throw new Error('no overlay');
            },
        });
        await expect(closeOrAsk(step)).rejects.toThrow('no overlay');
        expect(askBegin()).toBe(true);
    });

    test('a tab with nothing running closes and gives the ask back', async () => {
        askBegin();
        const { did, step } = stepOf({ panes: plain });
        expect(await closeOrAsk(step)).toBe('closed');
        expect(did).toEqual(['close']);
        expect(askBegin()).toBe(true);
    });

    test("a space's last tab asks with nothing running", async () => {
        askBegin();
        const { did, step } = stepOf({ isLastTab: true, panes: plain });
        expect(await closeOrAsk(step)).toBe('asked');
        expect(did).toEqual(['ask']);
    });
});

// FRM-711 exit 7: focus moves to another tab while the dialog is open; Close still ends the tab the press asked about
describe("the close dialog's choices", () => {
    const made = () => {
        const calls: unknown[][] = [];
        const acts = dialogActs({ tab: 'tbA' }, 'ov1', {
            closeOverlay: (o: unknown) => calls.push(['closeOverlay', o]),
            run: (command: string, args: unknown) =>
                calls.push([command, args]),
        });
        return { acts, calls };
    };

    test('Close ends the tab captured at the press, whatever is focused now', () => {
        const { acts, calls } = made();
        acts.close();
        expect(calls).toEqual([
            ['closeOverlay', 'ov1'],
            ['tab.close', { confirmed: true, id: 'tbA' }],
        ]);
    });

    test('Close on one pane of a split ends that pane, not its tab', () => {
        const calls: unknown[][] = [];
        dialogActs({ pane: 'p2' }, 'ov1', {
            closeOverlay: () => {},
            run: (...args: unknown[]) => calls.push(args),
        }).close();
        expect(calls).toEqual([['pane.close', { pane: 'p2' }]]);
    });

    test('a held Enter’s repeat answers nothing more', () => {
        const { acts, calls } = made();
        acts.close();
        acts.close();
        acts.keep();
        expect(calls.filter(([c]) => c === 'tab.close')).toHaveLength(1);
        expect(calls).toHaveLength(2);
    });

    test('Keep only shuts the dialog', () => {
        const { acts, calls } = made();
        acts.keep();
        expect(calls).toEqual([['closeOverlay', 'ov1']]);
    });
});

// FRM-711:W5–W7 (his thread killed by a wrong button, 1 Dec): Tab moves the focus between the buttons, Enter or Space
// presses the focused one, Keep is focused first, Esc keeps
describe('the close dialog keys', () => {
    test.each(['enter', 'space'])(
        '%s with Keep focused, as it opens, keeps the tab',
        (key) => {
            expect(askKeyStep('keep', key)).toEqual({
                focus: 'keep',
                press: 'keep',
            });
        },
    );

    test.each(['enter', 'space'])('%s with Close focused closes it', (key) => {
        expect(askKeyStep('close', key)?.press).toBe('close');
    });

    test('Tab moves the focus to the other button and presses nothing', () => {
        expect(askKeyStep('keep', 'tab')).toEqual({
            focus: 'close',
            press: null,
        });
        expect(askKeyStep('close', 'tab')).toEqual({
            focus: 'keep',
            press: null,
        });
    });

    test('Shift-Tab moves it back the same way', () => {
        expect(askKeyStep('close', 'shift-tab')?.focus).toBe('keep');
    });

    test('a chord on Enter is not the dialog’s, so it presses nothing', () => {
        expect(askKeyStep('close', 'cmd-enter')).toBeNull();
        expect(askKeyStep('close', 'shift-enter')).toBeNull();
    });

    test('Esc keeps the tab whichever button is focused', () => {
        expect(askKeyStep('close', 'escape')?.press).toBe('keep');
    });

    test('the dialog opens with Keep focused', () => {
        expect(askFocusFirst()).toBe('keep');
    });

    test('another key is not the dialog’s', () => {
        expect(askKeyStep('keep', 'w')).toBeNull();
    });
});

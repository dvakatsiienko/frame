/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { beforeEach, expect, test, vi } from 'vitest';

const { bound } = vi.hoisted(() => ({
    bound: [] as { action: string; keys: string; section: string }[],
}));
vi.mock('herdr', () => ({ keys: () => bound }));
vi.mock('gpui-kit', () => ({ PathBuilder: {}, div: () => null }));
vi.mock('gpui-base', () => ({ h_flex: () => null, v_flex: () => null }));

const { chordCaps, keyHint } = await import('./parts.js');

beforeEach(() => {
    bound.length = 0;
});

test.each([
    ['cmd-shift-k', '⌘⇧K'],
    ['shift-cmd-k', '⌘⇧K'],
    ['cmd-alt-p', '⌘⌥P'],
    ['ctrl-j', '⌃J'],
    ['f6', 'F6'],
    ['cmd-shift-,', '⌘⇧,'],
    ['cmd--', '⌘-'],
    ['cmd-=', '⌘='],
    ['-', '-'],
    ['cmd-enter', '⌘⏎'],
    ['shift-f2', '⇧F2'],
    ['ctrl-tab', '⌃tab'],
    ['cmd-alt-left', '⌘⌥←'],
])('%s prints as %s', (chord, caps) => {
    expect(chordCaps(chord).join('')).toBe(caps);
});

test('a hint names the key its action is on now, and none once it has none', () => {
    const action = 'x-herdr-orbit.tickall';
    bound.push({ action, keys: 'cmd-shift-k', section: 'global' });
    expect(keyHint(action)).toEqual(['⌘', '⇧', 'K']);
    bound[0] = { action, keys: 'cmd-j', section: 'global' };
    expect(keyHint(action)).toEqual(['⌘', 'J']);
    bound[0] = { action, keys: 'cmd-j', section: 'terminal' };
    expect(keyHint(action)).toEqual([]);
});

// the hunt's architect-shared 21: «tick all ⌘⇧K» stood on the button after he moved the key
test('no hint types a chord he can move: only a view’s own keys are written out', () => {
    // read by the box or the viewer itself, never bound in keys.json
    const own = ['⌘⏎', '⇧⏎', '⌘C', '⌘'];
    const files = process
        .getBuiltinModule('node:child_process')
        .execFileSync('git', ['ls-files', '--', '*.js'], {
            cwd: `${import.meta.dirname}/..`,
            encoding: 'utf8',
        })
        .split('\n')
        .filter(Boolean);
    const typed = files.flatMap((file) =>
        [
            ...readFileSync(
                `${import.meta.dirname}/../${file}`,
                'utf8',
            ).matchAll(/\[((?:\s*'[⌘⌃⌥⇧]',?)+(?:\s*'[^']*',?)?\s*)\]/gu),
        ].map(([, caps = '']) => [
            file,
            [...caps.matchAll(/'([^']*)'/g)].map((m) => m[1]).join(''),
        ]),
    );
    expect(typed.length).toBeGreaterThan(3);
    expect(typed.filter(([, chord]) => !own.includes(chord ?? ''))).toEqual([]);
});

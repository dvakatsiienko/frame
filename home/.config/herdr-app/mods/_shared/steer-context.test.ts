import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';

import { unspaced } from './unspaced.ts';

// FRM-709 slice C: orbit and phases each draw steer boxes from one kit; two mods binding Enter and Tab in one key context
// would each catch the other's keys, so each mod keeps a context of its own, bound and drawn alike
const MODS = join(import.meta.dirname, '..');

const drawers = readdirSync(MODS, { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name !== '_shared')
    .flatMap((d) => {
        const text = unspaced(
            readFileSync(join(MODS, d.name, 'main.js'), 'utf8'),
        );
        if (!text.includes('createSteerBoxes(')) return [];
        const context = text.match(/const STEER_CONTEXT = '(\w+)';/)?.[1];
        return [{ context, mod: d.name, text }];
    });

test('orbit and phases each draw steer boxes', () => {
    expect(drawers.map((d) => d.mod)).toEqual(
        expect.arrayContaining(['x-herdr-orbit', 'x-herdr-phases']),
    );
});

test('each mod drawing a steer box keys it in a context no other mod binds', () => {
    const contexts = drawers.map((d) => d.context);
    expect(contexts.every(Boolean)).toBe(true);
    expect(new Set(contexts).size).toBe(contexts.length);
});

test.each(drawers.map((d) => [d.mod, d.text]))(
    '%s hands its context to the kit and binds no steer key beside it',
    (_mod, text) => {
        expect(text).toContain('context: STEER_CONTEXT,');
        expect(text).not.toContain('bind_keys(');
    },
);

test('the kit binds its keys in the context its boxes draw', () => {
    const kit = unspaced(
        readFileSync(join(MODS, '_shared/steer-kit.js'), 'utf8'),
    );
    expect(kit).toMatch(/const on = `\$\{context\} > Input`;/);
    expect(
        new Set([...kit.matchAll(/ context: (\w+), ?/g)].map(([, c]) => c)),
    ).toEqual(new Set(['on']));
    expect(kit).toContain('keyContext: context,');
});

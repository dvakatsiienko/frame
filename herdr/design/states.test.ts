// every part in the states list shows its shot or says why it has none, and every shot is used
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const list = readFileSync(join(import.meta.dirname, 'states.md'), 'utf8');

it('gives every part a shot that exists, or the reason it has none', () => {
    const parts = list.split(/^### /m).slice(1);
    expect(parts.length).toBeGreaterThan(0);
    expect(
        parts
            .filter((part) => !/^.+\n(shots?: \[|no shot: \S)/.test(part))
            .map((part) => part.split('\n')[0]),
    ).toEqual([]);
    const linked = [...list.matchAll(/\]\(states\/([\w-]+\.png)\)/g)];
    expect([...new Set(linked.map((m) => m[1]))].sort()).toEqual(
        readdirSync(join(import.meta.dirname, 'states')).sort(),
    );
});

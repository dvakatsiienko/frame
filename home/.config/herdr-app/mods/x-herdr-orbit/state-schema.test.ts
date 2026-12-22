/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

import { breaks, contract } from '../_shared/contract-schema.ts';
import { activityShown } from '../x-herdr-antenna/details.js';
import { asksOf } from './session-state.js';
import { activityIn, threadFacts } from './thread-facts.js';

// FRM-618 slice D exit 4: a file written by the schema alone, by no x-mod-stash, draws in antenna as the stash's would;
// the door for another harness (W27) and one source for every surface (W42)
const schema = contract('herdr-state.schema.json');
const now = 1_000_000;

/** a file holding the schema's required fields and nothing else */
function bySchema(state: string, since: number) {
    const file: Record<string, unknown> = {
        at: now,
        pid: 7,
        sid: 's7',
        since,
        state,
        wait: 'waiting on **🙋‍♂️ dima**',
    };
    expect(Object.keys(file).sort()).toEqual([...schema.required].sort());
    return file;
}

describe('a state file by the schema alone', () => {
    test('every state the schema names reads back', () => {
        for (const state of schema.properties.state.enum)
            expect(activityIn(bySchema(state, now - 1))?.state).toBe(state);
    });

    test('antenna draws it as it draws the stash’s: waiting 3m with its wait', () => {
        const activity = activityIn(bySchema('waiting', now - 3 * 60_000));
        const facts = threadFacts(
            [
                {
                    activity,
                    context: null,
                    hot: null,
                    model: null,
                    pid: 7,
                    sid: 's7',
                    status: 'idle',
                    wait: 'waiting on **🙋‍♂️ dima**',
                },
            ],
            null,
        )['7'];
        expect(
            activityShown(
                'idle',
                facts?.state && facts.since !== null
                    ? { since: facts.since, state: facts.state }
                    : null,
                now,
            ),
        ).toEqual({ dot: 'waiting', time: 'waiting 3m' });
    });

    test('a state the schema does not name reads as none', () => {
        expect(activityIn({ ...bySchema('idle', now), state: 'busy' })).toBe(
            null,
        );
    });
});

const REPO = join(import.meta.dirname, '../../../../..');
const read = (path: string) => readFileSync(join(REPO, path), 'utf8');

// x-mod-stash's herdr-state.test.ts runs on an overlay that cannot read the schema, so it holds the lists its writer is
// tested on; read from its source here, so neither side moves alone
test('the stash writes the schema’s fields, no more and no fewer', () => {
    const source = read(
        'home/.claude/plugin-x/mods/x-mod-stash/tests/herdr-state.test.ts',
    );
    const list = (name: string) =>
        new RegExp(`const ${name} = \\[([^\\]]*)\\]`)
            .exec(source)?.[1]
            ?.match(/\w+/g);
    expect(list('STATE_FIELDS')?.sort()).toEqual(
        Object.keys(schema.properties).sort(),
    );
    expect(list('STATES')).toEqual(schema.properties.state.enum);
});

test('every field a herdr reader takes from the file is in the schema', () => {
    const readers = [
        '_shared/phase-rules.js',
        '_shared/session-state.js',
        '_shared/shelf.js',
        'x-herdr-chat/thread-feed.js',
    ].map((path) => read(`home/.config/herdr-app/mods/${path}`));
    const taken = new Set(
        readers.flatMap((text) =>
            [...text.matchAll(/(?<![\w.-])state\??\.(\w+)/g)].map((m) => m[1]),
        ),
    );
    expect(taken.size).toBeGreaterThan(10);
    expect([...taken].filter((f) => !schema.properties[f ?? ''])).toEqual([]);
});

// one ask as x-mod-stash publishes it whole, from round two on
const ask = {
    area: 'herdr',
    areaEmoji: '🐑',
    asked: 'smaller',
    before: { pick: 'big', text: 'how big?' },
    body: 'the new size',
    from: { line: '🔧 herdr | FRM-1', ticket: 'FRM-1', who: 'codie' },
    id: 'o1',
    kind: 'look',
    link: '/a.png',
    mark: 'accepted',
    pick: 'small',
    round: 2,
    text: 'look: how big?',
    title: 'how big?',
    why: 'he asked',
};

test('an ask by the schema reads back whole: what orbit draws is what was written', () => {
    expect(breaks(schema, { ...bySchema('idle', now), asks: [ask] })).toEqual(
        [],
    );
    const { asked, body, id, kind, link, mark, pick, round, text, title } = ask;
    expect(asksOf({ asks: [ask] })).toMatchObject([
        {
            asked,
            before: ask.before,
            body,
            id,
            kind,
            link,
            mark,
            origin: ask.from.line,
            pick,
            round,
            text,
            title,
        },
    ]);
});

import {
    mkdirSync,
    mkdtempSync,
    readFileSync,
    readdirSync,
    writeFileSync,
} from 'node:fs';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

import { ORDER_KEY, loadOrder } from './glide-order.js';
import { LEGACY_DECK, carryDeckValue } from './legacy.js';

const ORDER = [{ id: 'l129', lane: 'herdr', plan: null }];

/** a herdr app home whose deck saved its stores as his did: one empty, one holding glide's order beside orbit's drafts */
function appHomeWithDeck() {
    const home = mkdtempSync(
        join(process.env.TMPDIR ?? '/tmp', 'glide-carry-'),
    );
    const deck = join(home, 'data', LEGACY_DECK);
    mkdirSync(deck, { recursive: true });
    writeFileSync(join(deck, 'store-5a54c6eadf9ae7e4.json'), '{}');
    writeFileSync(
        join(deck, 'store-c2ffde1dde6fe160.json'),
        JSON.stringify({ [ORDER_KEY]: JSON.stringify(ORDER), seen: '[]' }),
    );
    writeFileSync(join(deck, 'store.json'), JSON.stringify({ seen: '[]' }));
    return home;
}

const io = (home: string) => ({
    appHome: () => home,
    readTextFile: async (path: string) => readFileSync(path, 'utf8'),
    readdir,
});

/** herdr's storage for the new mod, empty at its first start */
function freshStore(seed: Record<string, string> = {}) {
    const kept = new Map(Object.entries(seed));
    return {
        getItem: (key: string) => kept.get(key) ?? null,
        setItem: (key: string, value: string) => void kept.set(key, value),
    };
}

describe("glide's order carried over from the deck", () => {
    test('a first start shows the order the deck saved', async () => {
        const store = freshStore();
        await carryDeckValue(ORDER_KEY, store, io(appHomeWithDeck()));
        expect(loadOrder(store)).toEqual(ORDER);
    });

    test('an order glide saved itself is kept over the deck’s', async () => {
        const own = JSON.stringify([{ id: 'l7', lane: 'cli', plan: null }]);
        const store = freshStore({ [ORDER_KEY]: own });
        await carryDeckValue(ORDER_KEY, store, io(appHomeWithDeck()));
        expect(store.getItem(ORDER_KEY)).toBe(own);
    });

    test('a drag he makes while the deck’s files are read wins over them', async () => {
        const store = freshStore();
        const mine = JSON.stringify([{ id: 'l7', lane: 'cli', plan: null }]);
        const slow = io(appHomeWithDeck());
        await carryDeckValue(ORDER_KEY, store, {
            ...slow,
            readdir: async (dir: string) => {
                store.setItem(ORDER_KEY, mine);
                return slow.readdir(dir);
            },
        });
        expect(store.getItem(ORDER_KEY)).toBe(mine);
    });

    test('a home with no deck data carries nothing', async () => {
        const home = mkdtempSync(
            join(process.env.TMPDIR ?? '/tmp', 'glide-carry-'),
        );
        const store = freshStore();
        expect(await carryDeckValue(ORDER_KEY, store, io(home))).toBe(false);
        expect(readdirSync(home)).toEqual([]);
    });
});

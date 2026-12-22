import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, test, vi } from 'vitest';

import { byId } from '../_shared/herdr-fakes.ts';
import { modelsIn, readModels } from './model-catalog.js';
import type * as Picker from './picker.js';
import { MODELS, NO_RUNS_AT, modelNow } from './picker.js';

const dir = mkdtempSync(join(tmpdir(), 'model-catalog-'));
afterAll(() => rmSync(dir, { force: true, recursive: true }));

const typed = vi.hoisted(() => vi.fn(async () => ({ code: 0, stdout: '' })));
vi.mock('gpui-base', async () => {
    const { element } = await import('../_shared/herdr-fakes.ts');
    const Popover = {
        new: () => {
            const it: unknown = new Proxy(element() as object, {
                get: (target, name) =>
                    name === 'content'
                        ? (body: unknown) => body
                        : name === 'drawn'
                          ? Reflect.get(target, name)
                          : () => it,
            });
            return it;
        },
    };
    return { Popover, h_flex: element, v_flex: element };
});
vi.mock('gpui-kit', async () => {
    const { element } = await import('../_shared/herdr-fakes.ts');
    return { div: element, svg: element };
});
vi.mock('herdr', () => ({
    agents: () => [],
    hc: typed,
    home: () => dir,
}));

vi.mock('./picker.js', async (original) => ({
    ...(await original<typeof Picker>()),
    pickIn: async () => true,
}));

/** Claude Code's file, cut to the fields read, as cc 2.1.354 wrote it */
const catalog = (fetchedAt: number, models: unknown) =>
    JSON.stringify({
        catalog: { config: { id: 'cc', models }, surface: 'cc' },
        fetchedAt,
        version: 2,
    });
const model = (id: string, name: string, section = 'main') => ({
    id,
    name,
    section,
});
const LIVE = [
    model('claude-opus-5-6', 'Opus 5.6'),
    model('claude-fable-5-2', 'Fable 5.2'),
    model('claude-sonnet-5-6', 'Sonnet 5.6'),
    model('claude-haiku-5-5', 'Haiku 5.5'),
    model('claude-opus-5-5', 'Opus 5.5', 'overflow'),
];
const names = (models: string[][]) => models.map(([, name]) => name);

describe('the models the picker lists', () => {
    test('a model Claude adds shows with no change here, families in order, an unknown one last', () => {
        const added = [
            model('claude-koi-1', 'Koi 1'),
            model('claude-opus-5-7', 'Opus 5.7'),
            ...LIVE,
        ];
        expect(names(modelsIn([catalog(1, added)]))).toEqual([
            'Fable 5.2',
            'Opus 5.7',
            'Opus 5.6',
            'Sonnet 5.6',
            'Haiku 5.5',
            'Koi 1',
        ]);
    });

    test('the file Claude fetched last wins', () => {
        const old = catalog(1, [model('claude-opus-4-1', 'Opus 4.1')]);
        expect(names(modelsIn([catalog(2, LIVE), old]))).not.toContain(
            'Opus 4.1',
        );
    });

    test.each([
        ['no file', []],
        ['cut short', ['{"version":2,"fetchedAt":17']],
        ['empty text', ['']],
        ['null', ['null']],
        ['no models', [catalog(3, [])]],
        ['models no list', [catalog(3, { opus: 1 })]],
        ['nothing in main', [catalog(3, [model('claude-a-1', 'A 1', 'x')])]],
        ['entries of another shape', [catalog(3, [null, 'x', { id: 4 }])]],
        ['no fetchedAt', [JSON.stringify({ catalog: { config: {} } })]],
    ])('the saved list stands: %s', (_what, files) => {
        expect(modelsIn(files)).toEqual(MODELS);
    });

    test("only the cli's own files are read, and a missing folder gives the saved list", async () => {
        writeFileSync(join(dir, 'a-cc.json'), catalog(1, LIVE.slice(0, 1)));
        writeFileSync(
            join(dir, 'a-ccd.json'),
            catalog(9, [model('claude-koi-1', 'Koi 1')]),
        );
        writeFileSync(join(dir, 'a-cc.badges.json'), catalog(9, LIVE));
        expect(names(await readModels(dir))).toEqual(['Opus 5.6']);
        expect(await readModels(join(dir, 'gone'))).toEqual(MODELS);
    });

    test("the default «opus[1m]» in Claude's settings reads as that family's first model", () => {
        const models = [['opus', 'Opus 5.7'], ...MODELS];
        expect(modelNow(NO_RUNS_AT, { model: 'opus[1m]' }, models)).toBe(
            'Opus 5.7',
        );
    });
});

/** the open picker as drawn, over the shown thread @param address the thread's terminal */
async function openPicker(
    address: string | null,
    typer: 'chatSends' | null = null,
) {
    const { createPickers } = await import('./pickers.js');
    const pickers = createPickers({
        addFiles: () => {},
        claudeSettings: () => null,
        column: () => 700,
        hasRows: () => false,
        isMidturn: () => false,
        quillBox: () => null,
        shownAddress: () => address,
        status: () => 'idle',
        typerOf: () => typer,
        typingInto: { add: () => {}, delete: () => {}, has: () => false },
    });
    let read: Promise<unknown> = Promise.resolve();
    const cx = {
        bind_keys: () => {},
        focus_handle: () => ({ focus: () => {} }),
        notify: () => {},
        spawn: (run: (cx: unknown) => Promise<unknown>) => {
            read = run(cx);
        },
        timer: { after: (_ms: number, run: (cx: unknown) => void) => run(cx) },
    };
    pickers.start(cx as never);
    await read;
    const t = new Proxy({}, { get: () => '#112233' });
    return { cx, pickers, view: () => pickers.view(t as never) };
}

test('the open picker draws the list the catalog holds', async () => {
    const { mkdirSync } = await import('node:fs');
    const at = join(dir, '.claude/cache/model-catalog');
    mkdirSync(at, { recursive: true });
    writeFileSync(
        join(at, 'a-cc.json'),
        catalog(1, [model('claude-opus-5-7', 'Opus 5.7'), ...LIVE]),
    );
    const drawn = (await openPicker(null)).view();
    expect(byId(drawn, 'chat-pick-model-Opus 5.7')).toBeTruthy();
});

test.each([
    ['a model', ['chat-pick-model-Haiku 5.5']],
    ['an effort', ['chat-pick-level-high']],
    ['a permission mode', ['chat-permissions', 'chat-permission-plan']],
])(
    '%s picked while his own send goes types nothing and says why',
    async (_what, clicks) => {
        const { cx, pickers, view } = await openPicker('t1', 'chatSends');
        typed.mockClear();
        for (const id of clicks) byId(view(), id).handler('on_click')?.({}, cx);
        expect(typed).not.toHaveBeenCalled();
        expect(pickers.note()).toContain('your message is still on its');
    },
);

test.each([
    ['a model', 'chat-pick-model-Haiku 5.5'],
    ['an effort, no turn running', 'chat-pick-level-high'],
])('%s Claude took waits for no later look', async (_what, id) => {
    const { cx, pickers, view } = await openPicker('t1');
    byId(view(), id).handler('on_click')?.({}, cx);
    await vi.waitFor(() => expect(pickers.isOpen()).toBe(false));
    await new Promise((done) => setTimeout(done, 0));
    expect(pickers.settle()).toBe(false);
});

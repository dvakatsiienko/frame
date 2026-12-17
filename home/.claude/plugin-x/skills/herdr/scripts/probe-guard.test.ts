import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

import {
    type ProbeRun,
    awayRefusal,
    clickRefusal,
    doRefusal,
    dragRefusal,
    keyRefusal,
    restRefusal,
    targetRefusal,
} from './probe-guard.ts';

const run: ProbeRun = { dialogFor: null, made: ['tbProbe'] };
const send = (o: Partial<Parameters<typeof doRefusal>[0]>) =>
    doRefusal({
        args: {},
        command: 'tab.close',
        expect: 'tbProbe',
        focusedTab: 'tbProbe',
        run,
        ...o,
    });

describe('a command the kit does not name', () => {
    // the sixth sense's hostile calls on 02a70f9e: each acted on his shared core
    it.each([
        ['tab.settle', { id: 'tbWing' }],
        ['tab.rename', { id: 'tbWing', name: 'x' }],
        ['tab.move', { id: 'tbWing', index: 0 }],
        ['space.rename', { id: 'spFrame', name: 'x' }],
        ['space.close', {}],
        ['agent.focus', { terminal: 't1b0' }],
        ['pane.resize', {}],
        ['pane.swap', {}],
        ['pane.zoom', {}],
        ['pane.close', {}],
        ['terminal.kill', {}],
        ['app.update_core', {}],
        ['app.update', {}],
        ['app.reset', {}],
        ['layout.set', { name: 'probe' }],
    ])('%s is refused, even on a probe-made focus', (command, args) => {
        expect(send({ args, command })).toMatch(
            /is not one the probe kit passes/,
        );
    });
});

describe('an argument a named command does not take', () => {
    // the sixth sense's round 2 on f497b28e: a focus command aimed past its tab by its own argument
    it.each([
        ['pane.split', { direction: 'right', pane: 'pHis' }],
        ['overlay.close', { id: 'ovHis' }],
        ['x-herdr-tab-pills.close', { id: 'tbWing' }],
        ['tab.new', { name: 'p', space: 'spHis' }],
    ])('%s with %o is refused', (command, args) => {
        expect(send({ args, command })).toMatch(/takes no/);
    });
});

describe('a layout switch', () => {
    const planted = { ...run, layouts: ['probe', 'playground'] };
    const to = (args: object, over = planted as ProbeRun) =>
        send({ args: { ...args }, command: 'layout.switch', run: over });

    it('goes between the layouts this launch planted', () => {
        expect(to({ name: 'playground' })).toBeNull();
        expect(to({ name: 'probe' })).toBeNull();
    });

    it.each([[{ name: 'main' }], [{}], [{ name: ['probe', 'main'] }]])(
        'to %o is refused',
        (args) => {
            expect(to(args)).toMatch(/only between the layouts/);
        },
    );

    it('is refused when a run recorded none', () => {
        expect(to({ name: 'probe' }, run)).toMatch(/only between/);
    });
});

describe('a command the kit names', () => {
    it('refuses a tab of his', () => {
        expect(send({ args: { id: 'tbWing' }, expect: 'tbWing' })).toMatch(
            /is not one/,
        );
    });

    it('allows a tab this run made', () => {
        expect(send({ args: { id: 'tbProbe' } })).toBeNull();
    });

    it('refuses an id that is not the expected tab', () => {
        expect(send({ args: { id: 'tbWing' } })).toMatch(
            /would act on tab «tbWing»/,
        );
    });

    it('refuses a focus read with no expected tab', () => {
        expect(
            send({ command: 'x-herdr-tab-pills.close', expect: null }),
        ).toMatch(/needs --expect/);
    });

    it('refuses when the focus sits on his tab, not the expected one', () => {
        expect(send({ command: 'pane.split', focusedTab: 'tbWing' })).toMatch(
            /would act on tab «tbWing»/,
        );
    });

    it('lets tab.new make a tab with no target', () => {
        expect(send({ command: 'tab.new', expect: null })).toBeNull();
    });

    it('stops tab.select on an empty id lookup', () => {
        expect(
            send({ args: { id: '' }, command: 'tab.select', expect: '' }),
        ).toMatch(/empty lookup stops the run/);
    });
});

describe('a real key', () => {
    const key = (o: Partial<Parameters<typeof keyRefusal>[0]>) =>
        keyRefusal({
            expect: 'tbProbe',
            focusedTab: 'tbProbe',
            isFront: true,
            run,
            ...o,
        });

    it('is refused when the probe is not in front', () => {
        expect(key({ isFront: false })).toMatch(/not in front/);
    });

    it('is refused when the probe focuses his tab', () => {
        expect(key({ focusedTab: 'tbWing' })).toMatch(
            /focused tab is «tbWing»/,
        );
    });

    it('goes on a probe-made tab in front', () => {
        expect(key({})).toBeNull();
    });
});

describe('a click', () => {
    const asked = { ...run, dialogFor: 'tbProbe' };

    it('is refused on a dialog no guarded close opened', () => {
        expect(
            clickRefusal({ focusedTab: 'tbProbe', overlayCount: 1, run }),
        ).toMatch(/no guarded close/);
    });

    it('is refused when the focus moved since the close asked', () => {
        expect(
            clickRefusal({ focusedTab: 'tbWing', overlayCount: 1, run: asked }),
        ).toMatch(/the focus moved to «tbWing»/);
    });

    it('goes on the dialog a guarded close opened, the focus unmoved', () => {
        expect(
            clickRefusal({
                focusedTab: 'tbProbe',
                overlayCount: 1,
                run: asked,
            }),
        ).toBeNull();
    });

    it('is refused with no dialog while the focus sits on his tab', () => {
        expect(
            clickRefusal({ focusedTab: 'tbWing', overlayCount: 0, run }),
        ).toMatch(/not one this run made/);
    });
});

describe('his hands', () => {
    it('stop a key or click while they moved lately', () => {
        expect(awayRefusal({ hid: 4, sinceKit: null })).toMatch(
            /his hands moved/,
        );
    });

    it('stop it when he touched the machine after the kit’s last input', () => {
        expect(awayRefusal({ hid: 2, sinceKit: 9 })).toMatch(/his hands moved/);
    });

    it('let it go when the last input was the kit’s own', () => {
        expect(awayRefusal({ hid: 2, sinceKit: 2.3 })).toBeNull();
    });

    it('let it go after half a minute away', () => {
        expect(awayRefusal({ hid: 31, sinceKit: null })).toBeNull();
    });
});

describe('a drag', () => {
    const block = (mod: string) => ({ content: { mod }, type: 'block' });
    const layout = (...mods: string[]) => ({
        children: [{ children: mods.map(block), type: 'row' }],
        type: 'column',
    });
    it('passes on the playground and the kit’s own mods', () => {
        expect(
            dragRefusal(layout('x-herdr-playground', 'probe-aim')),
        ).toBeNull();
    });
    it('is refused where a tab or a thread could move', () => {
        for (const mod of ['x-herdr-tab-pills', 'x-herdr-antenna', 'tabs'])
            expect(dragRefusal(layout('x-herdr-playground', mod))).toMatch(
                `holds ${mod}`,
            );
    });
    it('is refused on a terminal block and on no planted layout', () => {
        expect(
            dragRefusal({ children: [{ content: 'tabs', type: 'block' }] }),
        ).toMatch('a block with no mod');
        expect(dragRefusal(null)).toMatch('not one this run planted');
    });
});

describe('a hover’s rest', () => {
    it('is the kit’s own while nothing moved since its move', () => {
        expect(restRefusal({ hid: 1.5, sinceMove: 1.6 })).toBeNull();
    });
    it('is refused when his hand came in the middle of it', () => {
        expect(restRefusal({ hid: 1.1, sinceMove: 1.6 })).toMatch(
            'his hands moved 1.1 s ago',
        );
    });
});

describe("a click on his window's layout", () => {
    const fixture = (name: string) =>
        fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
    // his tab list as `herdr-app ls` printed it on 17 Dec, and the kit's own tab beside it
    const tabs = [
        ...(
            JSON.parse(readFileSync(fixture('ls-tabs.json'), 'utf8')) as {
                spaces: { tabs: { id: string; name: string }[] }[];
            }
        ).spaces.flatMap((space) => space.tabs),
        { id: 'tbProbe', name: 'probe' },
    ];
    const clickAt = (
        x: number,
        y: number,
        layout = fixture('itrout.json.txt'),
    ) => {
        const done = spawnSync(
            'python3',
            [
                '-I',
                fileURLToPath(new URL('./window-map.py', import.meta.url)),
                '--block-at',
                layout,
                '1500x900',
                String(x),
                String(y),
            ],
            { timeout: 10_000 },
        );
        return targetRefusal({
            at: { x, y },
            block: JSON.parse(String(done.stdout)),
            run,
            tabs,
        });
    };

    it('is refused on the tab pills, naming his live tabs', () => {
        expect(clickAt(40, 30)).toMatch(
            /block «tabs» \(x-herdr-tab-pills\).*«🦉 clio»/,
        );
    });

    it("goes in the focused tab's own chat, the stack's active child", () => {
        expect(clickAt(600, 400)).toBeNull();
    });

    // a layout of one row, its blocks side by side across 1500 px, each 1500 / n wide
    const dir = mkdtempSync(join(process.env.TMPDIR ?? '/tmp', 'guard-'));
    afterAll(() => rmSync(dir, { force: true, recursive: true }));
    const rowOf = (name: string, children: unknown[]) => {
        const file = join(dir, `${name}.json`);
        writeFileSync(
            file,
            JSON.stringify({ children, id: 'root', type: 'row' }),
        );
        return file;
    };
    const block = (id: string, content: unknown) => ({
        content,
        id,
        type: 'block',
    });

    it('is refused on a pane pinned to a tab of its own', () => {
        const file = rowOf('pinned', [
            block('pinned', {
                pane: {},
                tab: 'tb76ebcb56f8ca467bb53cbac6d671164b',
            }),
        ]);
        expect(clickAt(600, 400, file)).toMatch(
            /block «pinned» \(pane of tab tb76/,
        );
    });

    it.each([
        ['orbit', 'x-herdr-orbit'],
        ['phases', 'x-herdr-phases'],
    ])('is refused on %s, which draws his real asks', (id, mod) => {
        expect(clickAt(600, 400, rowOf(id, [block(id, { mod })]))).toMatch(
            `block «${id}» (${mod})`,
        );
    });

    it("is refused on a stack's shown child, though a later child shares its box", () => {
        const file = rowOf('stack', [
            {
                active: 'pills',
                children: [
                    block('pills', { mod: 'x-herdr-tab-pills' }),
                    block('chat', { mod: 'x-herdr-chat' }),
                ],
                id: 'views',
                type: 'stack',
            },
        ]);
        expect(clickAt(600, 400, file)).toMatch('block «pills»');
    });
});

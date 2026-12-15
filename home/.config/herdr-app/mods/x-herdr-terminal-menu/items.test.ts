import { beforeEach, expect, test, vi } from 'vitest';

const at = vi.hoisted(() => ({
    did: [] as unknown[][],
    labels: {} as Record<string, string>,
}));
vi.mock('gpui-kit', () => ({}));
vi.mock('gpui-base', () => ({}));
vi.mock('herdr', () => ({
    closeOverlay: (id: string) => at.did.push(['closeOverlay', id]),
    panes: () => [{ pane: 'p1' }, { pane: 'p2' }],
    run: (...args: unknown[]) => at.did.push(['run', ...args]),
    setShared: (_key: string, { pane }: { pane: string }) =>
        at.did.push(['press', pane]),
    shared: () => null,
    terminals: () => [
        { address: 't1', labels: at.labels, name: 'clio' },
        { address: 't2', labels: {}, parent: 't1' },
    ],
}));
const { terminalItems } = await import('./items.js');

const labels = (pane: string, terminal: string) =>
    terminalItems({ pane, terminal }, 'ov1').map((item) => item.label);

beforeEach(() => {
    at.did.length = 0;
    at.labels = {};
});

test('«close pane» leaves the pane clicked to the question and ends nothing', () => {
    terminalItems({ pane: 'p2', terminal: 't2' }, 'ov1').at(-1)?.pick();
    expect(at.did).toEqual([
        ['closeOverlay', 'ov1'],
        ['press', 'p2'],
    ]);
});

test('every other row runs on the pane clicked', () => {
    const items = terminalItems({ pane: 'p2', terminal: 't2' }, 'ov1');
    for (const item of items.slice(0, -1)) item.pick();
    expect(at.did.filter(([what]) => what === 'run')).toEqual([
        ['run', 'pane.rename', { pane: 'p2' }],
        ['run', 'pane.split', { direction: 'right', pane: 'p2' }],
        ['run', 'pane.split', { direction: 'down', pane: 'p2' }],
        ['run', 'pane.zoom', { pane: 'p2' }],
        ['run', 'terminal.right_click', { terminal: 't2', to: 'program' }],
        ['run', 'terminal.park', { terminal: 't2' }],
    ]);
});

test('the tray’s terminal has no pane: only where right-clicks go', () => {
    expect(labels('tray-block', 't1')).toEqual([
        'send right-clicks to the pane',
    ]);
    at.labels = { 'herdr.right-click': 'program' };
    expect(labels('tray-block', 't1')).toEqual([
        "use herdr's right-click menu",
    ]);
});

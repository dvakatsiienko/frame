import { expect, test, vi } from 'vitest';

vi.mock('herdr', () => ({ settings: () => ({}), shared: () => null }));

// the close dialog drawn into a stand-in element tree: each element keeps its id, its colours and its key handlers,
// so a row reads what the dialog draws and presses its keys (FRM-711:W5–W7)
const { all, byId, element, parentOf } = await vi.hoisted(
    () => import('../_shared/herdr-fakes.ts'),
);
vi.mock('gpui-kit', () => ({ div: element }));
vi.mock('gpui-base', () => ({ h_flex: element, v_flex: element }));

const { askDialog } = await import('./close-ask.js');
const { askAction } = await import('./pills.js');

const t = {
    accent: 'accent',
    ansi1: 'red',
    dim: 'dim',
    foreground: 'fg',
    muted: 'muted',
    popover: 'popover',
    raised: '#ffffff',
    solid: '#1b2024',
    solid_foreground: '#ffffff',
};
const ask = { detail: 'it ends its agent', tab: 'tbA', title: 'Close clio?' };

/** the dialog as one frame draws it, with its focus kept outside it as the dialog copy keeps it */
function drawn(focus: { now: 'keep' | 'close' }, did: string[] = []) {
    const dialog: unknown = askDialog(
        t as never,
        ask,
        {} as never,
        { close: () => did.push('close'), keep: () => did.push('keep') },
        {
            get: () => focus.now,
            set: (next: 'keep' | 'close') => {
                focus.now = next;
            },
        },
    );
    /** a button by id: its words' colour, and whether T20's ink bar sits under it */
    const button = (id: string) => ({
        hasBar: parentOf(dialog, id).children.some(
            (k) => k.value('bg') === 'fg',
        ),
        tone: byId(dialog, id).value('text_color'),
    });
    const [root] = all(dialog);
    const press = (key: string) =>
        root?.action(askAction(key))?.({}, { notify: () => {} });
    return { button, press };
}

test('Close is drawn red and Keep in paper on ink, Keep holding the keyboard as it opens', () => {
    const { button } = drawn({ now: 'keep' });
    expect(button('close')).toEqual({ hasBar: false, tone: 'red' });
    expect(button('keep')).toEqual({ hasBar: true, tone: '#ffffff' });
});

test('after one Tab the bar sits under Close, and Enter presses Close', () => {
    const focus = { now: 'keep' as const } as { now: 'keep' | 'close' };
    const did: string[] = [];
    drawn(focus, did).press('tab');
    const again = drawn(focus, did);
    expect(again.button('close').hasBar).toBe(true);
    expect(again.button('keep').hasBar).toBe(false);
    again.press('enter');
    expect(did).toEqual(['close']);
});

test('two Tabs inside one frame bring the focus back to Keep', () => {
    const focus = { now: 'keep' } as { now: 'keep' | 'close' };
    const did: string[] = [];
    const frame = drawn(focus, did);
    frame.press('tab');
    frame.press('tab');
    frame.press('enter');
    expect(focus.now).toBe('keep');
    expect(did).toEqual(['keep']);
});

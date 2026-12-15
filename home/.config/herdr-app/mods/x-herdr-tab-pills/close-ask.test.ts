import { expect, test, vi } from 'vitest';

vi.mock('herdr', () => ({ settings: () => ({}), shared: () => null }));

// the close dialog drawn into a stand-in element tree: each element keeps its id, its colours and its key handlers,
// so a row reads what the dialog draws and presses its keys (FRM-711:W5–W7)
type El = {
    actions: Map<string, (e: unknown, cx: unknown) => void>;
    bg: string | null;
    border: string[];
    id: string | null;
    kids: El[];
    text: string | null;
};
const { make } = vi.hoisted(() => ({
    make: (): unknown => {
        const el: El = {
            actions: new Map(),
            bg: null,
            border: [],
            id: null,
            kids: [],
            text: null,
        };
        const self: unknown = new Proxy(el, {
            get(target, name) {
                if (name === 'raw') return target;
                return (...args: unknown[]) => {
                    const [a, b] = args;
                    if (name === 'id') target.id = String(a);
                    else if (name === 'bg') target.bg = String(a);
                    else if (name === 'border_color')
                        target.border.push(String(a));
                    else if (name === 'text_color') target.text = String(a);
                    else if (name === 'on_action')
                        target.actions.set(
                            String(a),
                            b as (e: unknown, cx: unknown) => void,
                        );
                    else if (name === 'child' && a && typeof a === 'object')
                        target.kids.push((a as { raw: El }).raw);
                    else if (name === 'when' && a)
                        (b as (el: unknown) => void)(self);
                    return self;
                };
            },
        });
        return self;
    },
}));
vi.mock('gpui-kit', () => ({ div: make }));
vi.mock('gpui-base', () => ({ h_flex: make, v_flex: make }));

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
    const root = (
        askDialog(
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
        ) as unknown as { raw: El }
    ).raw;
    const all: El[] = [];
    const walk = (el: El) => {
        all.push(el);
        el.kids.forEach(walk);
    };
    walk(root);
    /** a button by id: its words' colour, and whether T20's ink bar sits under it */
    const button = (id: string) => {
        const holder = all.find((el) => el.kids.some((k) => k.id === id));
        const own = all.find((el) => el.id === id);
        return {
            hasBar: Boolean(holder?.kids.some((k) => k.bg === 'fg')),
            tone: own?.text,
        };
    };
    const press = (key: string) =>
        root.actions.get(askAction(key))?.({}, { notify: () => {} });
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

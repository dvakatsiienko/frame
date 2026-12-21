import { describe, expect, test } from 'vitest';

import { settingRows } from './settings-model.js';
import { numberTyped, settingChange, settingsText } from './settings-store.js';
import { createSettingsTab, keyedValue, nextRow } from './settings-tab.js';

const rowOf = (key: string) => {
    const row = settingRows.find((r) => r.key === key);
    if (!row) throw new Error(`no row ${key}`);
    return row;
};

describe('Tab on a settings page (FRM-767 exit 7)', () => {
    const rows = [
        'stash.afk.grace',
        'stash.afk.clock.on',
        'stash.afk.clock.minutes',
        'stash.afk.clock.off',
    ].map(rowOf);
    // herdr's own parts: a handle or a box holds the keyboard, an element keeps the handlers it was given
    function world() {
        let held: unknown = null;
        const focusable = () => {
            const self = {
                focus: () => {
                    held = self;
                },
                is_focused: () => held === self,
            };
            return self;
        };
        const box = focusable();
        const scrolled: [string, number][] = [];
        const recorded: string[] = [];
        const at = { isRecording: false, page: 'cc' };
        const changed: [string, unknown][] = [];
        const acts = new Map<string, (e: unknown, cx: unknown) => void>();
        const cx = {
            bind_keys: () => {},
            focus_handle: focusable,
            notify: () => {},
            stop_propagation: () => {},
        };
        const tab = createSettingsTab({
            boxOf: (key) =>
                key === 'stash.afk.clock.minutes' ? box : undefined,
            change: (key, value) => changed.push([key, value]),
            cx,
            heldBox: () => (held === box ? box : null),
            page: () => ({
                groups: [{ heading: '💨 afk', rows }],
                icon: '',
                id: at.page,
                title: '',
            }),
            record: (keystroke) => {
                if (at.isRecording) recorded.push(keystroke);
                return at.isRecording;
            },
            rowNow: (r) => r.default,
            rows,
            scrollOf: (id) => ({
                scroll_to_item: (i) => scrolled.push([id, i]),
            }),
        });
        const root = {
            key_context: () => root,
            on_action: (name: string, run: never) => {
                acts.set(name, run);
                return root;
            },
        };
        tab.window(root);
        /** what each row's stop is given, and whether it draws its ring */
        const drawn = () =>
            rows.map((row) => {
                const on = new Map<string, (e: unknown, cx: unknown) => void>();
                let isRinged = false;
                const el = {
                    child: () => {
                        isRinged = true;
                        return el;
                    },
                    on_key_down: (run: never) => {
                        on.set('key', run);
                        return el;
                    },
                    on_mouse_down: (_b: string, run: never) => {
                        on.set('mouse', run);
                        return el;
                    },
                    track_focus: () => el,
                    when: (is: boolean, draw: (x: unknown) => unknown) => {
                        if (is) draw(el);
                        return el;
                    },
                };
                tab.stop(el, {}, row);
                return { isRinged, on };
            });
        const press = (name: string) => acts.get(name)?.({}, cx);
        return {
            at,
            back: () => press('x_herdr_settings_back'),
            box,
            changed,
            clickBeside: () => {
                held = null;
            },
            cx,
            drawn,
            isBoxHeld: () => held === box,
            recorded,
            ringed: () => drawn().findIndex((d) => d.isRinged),
            scrolled,
            tab: () => press('x_herdr_settings_tab'),
        };
    }

    test('it reaches every row in order, the box too, and goes round; each is scrolled into view', () => {
        const w = world();
        const seen = Array.from({ length: 5 }, () => {
            w.tab();
            return w.isBoxHeld() ? 'box' : w.ringed();
        });
        expect([seen, w.scrolled.map(([, i]) => i)]).toEqual([
            [0, 1, 'box', 3, 0],
            [1, 2, 3, 4, 1],
        ]);
    });

    test('it scrolls the shown page alone', () => {
        const w = world();
        w.tab();
        w.at.page = 'orbit';
        w.tab();
        expect(w.scrolled.map(([id]) => id)).toEqual(['cc', 'orbit']);
    });

    test('while a shortcut is recorded, Tab and ⇧Tab are its keys and move nothing', () => {
        const w = world();
        w.at.isRecording = true;
        w.tab();
        w.back();
        expect([w.recorded, w.scrolled]).toEqual([['tab', 'shift-tab'], []]);
    });

    test('⇧Tab goes back, from nowhere to the last', () => {
        const w = world();
        w.back();
        const last = w.ringed();
        w.back();
        expect([last, w.isBoxHeld()]).toEqual([3, true]);
    });

    test('after a click beside the rows Tab goes on from the last one it reached', () => {
        const w = world();
        w.tab();
        w.clickBeside();
        w.tab();
        expect(w.ringed()).toBe(1);
    });

    test('Space on the ringed switch flips it, and a click takes the ring away', () => {
        const w = world();
        w.tab();
        w.tab();
        w.drawn()[1].on.get('key')?.({ keystroke: 'space' }, w.cx);
        w.drawn()[1].on.get('mouse')?.({}, w.cx);
        expect([w.changed, w.ringed()]).toEqual([
            [['stash.afk.clock.on', true]],
            -1,
        ]);
    });
});

test.each([
    ['stash.afk.grace', 30, 'up', 35],
    ['stash.afk.grace', 30, 'left', 25],
    ['stash.afk.grace', 600, 'up', undefined],
    ['stash.afk.clock.off', true, 'enter', false],
    ['stash.afk.clock.off', true, 'escape', undefined],
    ['orbit.look.color', 'ansi5', 'tab', undefined],
])('%s at %s: %s asks for %s', (key, value, keystroke, next) => {
    expect(keyedValue(rowOf(key), value, keystroke)).toBe(next);
});

test('a page with no rows has nowhere to go', () => {
    expect(nextRow([], null, false)).toBeUndefined();
});

describe('the minutes box', () => {
    const KEY = 'stash.afk.clock.minutes';
    test.each(['abc', '0', '121', '2.5', '-3'])(
        '«%s» is refused in words and nothing is written',
        (typed) => {
            const got = settingChange(
                { [KEY]: 15 },
                {},
                {},
                KEY,
                numberTyped(typed, 15),
            );
            expect([got.write, got.notes[KEY]]).toEqual([
                null,
                '🛑 not saved: a whole number from 1 to 120, so it stays 15',
            ]);
        },
    );
    test('an empty box asks for the kept number, a good one is written', () => {
        expect([numberTyped('', 15), numberTyped('007', 15)]).toEqual([15, 7]);
        const text = settingsText([rowOf(KEY)], null, { [KEY]: 7 });
        expect(JSON.parse(text).rows[KEY]).toBe(7);
    });
});

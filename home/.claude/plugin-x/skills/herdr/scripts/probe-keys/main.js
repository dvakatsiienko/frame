// which Enter chords a herdr text box hands a mod: a one-line Input and a Textarea, each with the four chords bound as
// orbit binds them; every action, key-up, modifier change and text change is logged to <probe home>/data/probe-keys.jsonl
import { writeFile } from 'fs/promises';
import { Input, InputState, Textarea, TextareaState, v_flex } from 'gpui-base';
import { View, div } from 'gpui-kit';
import { appHome } from 'herdr';

const LOG = `${appHome()}/data/probe-keys.jsonl`;
const CONTEXT = 'ProbeKeys';
const CHORDS = ['enter', 'cmd-enter', 'alt-enter', 'cmd-alt-enter'];
/** @param {string} chord */
const actionOf = (chord) => `probe_keys_${chord.replaceAll('-', '_')}`;

/** @type {string[]} */
const lines = [];
let writing = Promise.resolve();
/** @param {Record<string, unknown>} row */
function log(row) {
    lines.push(JSON.stringify({ at: Date.now(), ...row }));
    const all = `${lines.join('\n')}\n`;
    writing = writing.then(() => writeFile(LOG, all)).catch(() => {});
}

export default class ProbeKeys extends View {
    /** @param {unknown} _props @param {import('gpui-kit').Context} cx */
    init(_props, cx) {
        cx.bind_keys(
            CHORDS.map((keystroke) => ({
                action: actionOf(keystroke),
                context: `${CONTEXT} > Input`,
                keystroke,
            })),
        );
        const line = InputState.new({ placeholder: 'one line' });
        const area = TextareaState.new({ placeholder: 'many lines' });
        area.set_auto_grow(1, 6);
        line.on('change', () => log({ box: 'line', text: line.value() }));
        area.on('change', () => log({ box: 'area', text: area.value() }));
        this.boxes = { area, line };
        // a tab shown after the launch takes the keyboard, so the first box asks for it until something is typed; Tab
        // then moves on to the other box
        cx.spawn(async (/** @type {any} */ cx) => {
            while (!line.value()) {
                line.focus();
                await new Promise((done) => cx.timer.after(400, done));
            }
        });
        log({ event: 'ready' });
    }

    render() {
        const { area, line } = this.boxes;
        /** @param {string} name @param {any} child */
        const box = (name, child) =>
            CHORDS.reduce(
                (el, chord) =>
                    el.on_action(actionOf(chord), () =>
                        log({ box: name, event: 'action', key: chord }),
                    ),
                div().id(`keys-${name}`).key_context(CONTEXT),
            )
                .on_key_up((/** @type {any} */ e) =>
                    log({ box: name, event: 'up', key: e.key }),
                )
                .on_modifiers_changed((/** @type {any} */ e) =>
                    log({ box: name, event: 'modifiers', ...e.modifiers }),
                )
                .w(420)
                .p(6)
                .rounded(8)
                .border_1()
                .child(child);
        return v_flex()
            .id('probe-keys')
            .size_full()
            .p(16)
            .gap(16)
            .child(box('line', Input.new(line).tab_index(1)))
            .child(box('area', Textarea.new(area).tab_index(2)));
    }
}

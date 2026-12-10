// orbit's steer box as a textarea that grows with its lines (dima's ask, 8 Dec): one empty, one holding a 3-line steer,
// each auto-growing between 1 and 6 rows as the chat's quill does; it logs each change's line count to
// <probe home>/data/probe-steer.jsonl
import { writeFile } from 'fs/promises';
import { Textarea, TextareaState, v_flex } from 'gpui-base';
import { View, div } from 'gpui-kit';
import { appHome } from 'herdr';

const LOG = `${appHome()}/data/probe-steer.jsonl`;
const STEER =
    'first: keep the 5h pace by the buttons\nsecond: amber from 10 over the pace\nthird: and a tooltip naming the 20 %/h baseline';

/** @type {string[]} */
const lines = [];
let writing = Promise.resolve();
/** @param {string} box @param {string} text */
function log(box, text) {
    lines.push(
        JSON.stringify({ at: Date.now(), box, rows: text.split('\n').length }),
    );
    const all = `${lines.join('\n')}\n`;
    writing = writing.then(() => writeFile(LOG, all)).catch(() => {});
}

export default class ProbeSteer extends View {
    /** @param {unknown} _props @param {import('gpui-kit').Context} _cx */
    init(_props, _cx) {
        /** @type {Record<string, import('gpui-base').TextareaState>} */
        this.boxes = {};
        for (const [key, value] of [
            ['empty', ''],
            ['three', STEER],
        ]) {
            const box = TextareaState.new({
                placeholder: 'steer, or drop a file…',
                value,
            });
            box.set_auto_grow(1, 6);
            box.on('change', () => log(key, box.value()));
            this.boxes[key] = box;
        }
    }

    render() {
        return v_flex()
            .id('probe-steer')
            .size_full()
            .p(16)
            .gap(16)
            .children(
                ['empty', 'three'].map((key) =>
                    div()
                        .id(`steer-${key}`)
                        .w(420)
                        .p(6)
                        .rounded(8)
                        .border_1()
                        .child(
                            Textarea.new(/** @type {any} */ (this.boxes[key])),
                        ),
                ),
            );
    }
}

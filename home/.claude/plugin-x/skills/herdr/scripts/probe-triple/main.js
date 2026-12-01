// two selectable paragraphs that log each press on the second and each on_selection_change: probe-triple-report.ts asks
// whether herdr tells a triple click's words beside ten other panes (herdr-app#1640); it never calls cx.notify
import { writeFile } from 'fs/promises';
import { TextView, v_flex } from 'gpui-base';
import { View, div } from 'gpui-kit';
import { appHome, theme } from 'herdr';

// the probe window runs with HERDR_APP_HOME on the probe home; herdr's `os` has no homedir
const LOG = `${appHome()}/data/probe-triple.jsonl`;
const FIRST = 'First paragraph: double click a word here, then wait.';
const SECOND =
    'Second paragraph: triple click here, then wait. A drag over these words reports at its release.';

const lines = [];
let writing = Promise.resolve();

function log(what, fields = {}) {
    lines.push(JSON.stringify({ at: Date.now(), what, ...fields }));
    const text = `${lines.join('\n')}\n`;
    writing = writing.then(() => writeFile(LOG, text)).catch(() => {});
}

export default class ProbeTriple extends View {
    init() {
        log('loaded');
    }

    render() {
        const t = theme();
        return v_flex()
            .size_full()
            .p(24)
            .bg(t.background)
            .text_color(t.foreground)
            .text_size(16)
            .gap(16)
            .child(
                TextView.markdown('probe-triple-first', FIRST)
                    .selectable(true)
                    .on_selection_change((s) =>
                        log('report', { words: s?.text ?? null }),
                    ),
            )
            .child(
                // only a press on the second paragraph logs, so a triple that misses it reads invalid, never silent
                div()
                    .on_mouse_down('left', (event) =>
                        log('press', { clicks: event.click_count }),
                    )
                    .child(
                        TextView.markdown('probe-triple-second', SECOND)
                            .selectable(true)
                            .on_selection_change((s) =>
                                log('report', { words: s?.text ?? null }),
                            ),
                    ),
            );
    }
}

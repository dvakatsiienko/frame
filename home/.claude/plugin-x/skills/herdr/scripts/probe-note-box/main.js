// a text field in a box that stops presses, over a selectable paragraph, three ways: bare, the paragraph in a nested
// view, that view in a virtual list row (the chat's note box over a reply, FRM-726). a triple in the field should select
// only there; a fourth, held, draws its paragraph unselectable, the chat's fix while its note box stands. it logs
// each box press and each paragraph's selection report to <probe home>/data/probe-note-box.jsonl
import { writeFile } from 'fs/promises';
import {
    TextView,
    Textarea,
    TextareaState,
    v_flex,
    v_virtual_list,
} from 'gpui-base';
import { View, div } from 'gpui-kit';
import { appHome } from 'herdr';

const LOG = `${appHome()}/data/probe-note-box.jsonl`;
const TEXT =
    'A paragraph behind the box, long enough to run under it from the left edge of this view all the way across to the right edge, so the box sits on top of its words.';
const STEPS = ['bare', 'nested', 'list-row', 'held'];

/** @type {string[]} */
const lines = [];
let writing = Promise.resolve();

/** @param {string} step @param {string} what @param {Record<string, unknown>} [fields] */
function log(step, what, fields = {}) {
    lines.push(JSON.stringify({ at: Date.now(), step, what, ...fields }));
    const text = `${lines.join('\n')}\n`;
    writing = writing.then(() => writeFile(LOG, text)).catch(() => {});
}

/** @param {string} step */
const paragraph = (step) =>
    TextView.markdown(`behind-${step}`, TEXT)
        .selectable(step !== 'held')
        .on_selection_change((s) =>
            log(step, 'behind report', { words: s?.text ?? null }),
        );

class Body extends View {
    /** @param {{ step: string }} props */
    init(props) {
        this.step = props.step;
    }

    render() {
        return paragraph(this.step);
    }
}

export default class ProbeNoteBox extends View {
    /** @param {unknown} _props @param {import('gpui-kit').Context} cx */
    init(_props, cx) {
        /** @type {Record<string, import('gpui-base').TextareaState>} */
        this.boxes = {};
        for (const step of STEPS) {
            this.boxes[step] = TextareaState.new({ placeholder: 'a note' });
            this.boxes[step].set_value('the words he typed');
        }
        /** @type {Record<string, import('gpui-kit').Entity>} */
        this.bodies = {};
        // herdr allows a child view only after init's own turn
        cx.timer.after(0, (later) => {
            for (const step of ['nested', 'list-row'])
                this.bodies[step] = later.new(Body, { step });
            later.notify();
        });
    }

    /** @param {string} step */
    behind(step) {
        if (step === 'bare' || step === 'held') return paragraph(step);
        const body = this.bodies[step] ?? div();
        if (step === 'nested') return body;
        return v_virtual_list(
            `list-${step}`,
            1,
            100,
            () => `row-${step}`,
            () => [div().w_full().h(100).child(body)],
        ).size_full();
    }

    /** @param {string} step */
    section(step) {
        return div()
            .id(`section-${step}`)
            .relative()
            .w_full()
            .h(150)
            .p(16)
            .child(
                v_flex()
                    .h(110)
                    .child(TextView.markdown(`title-${step}`, `**${step}**`))
                    .child(this.behind(step)),
            )
            .child(
                div()
                    .id(`box-${step}`)
                    .absolute()
                    .top(42)
                    .left(200)
                    .w(300)
                    .p(8)
                    .bg('#ffffff')
                    .border_1()
                    .on_mouse_down('left', (e, cx) => {
                        log(step, 'box press', { clicks: e.click_count });
                        cx.stop_propagation();
                    })
                    .on_mouse_up('left', (_e, cx) => cx.stop_propagation())
                    .child(Textarea.new(this.boxes[step])),
            );
    }

    render() {
        return div()
            .id('probe-note-box')
            .size_full()
            .flex()
            .flex_col()
            .children(STEPS.map((s) => this.section(s)));
    }
}

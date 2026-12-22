// the opening screen (T10): no thread is shown, so the chat draws the salmon run and, in the quill's place, the start
// card: «+ new thread» opens a tab, «start 🦉 clio» focuses the live main clio or starts one (FRM-591:W71, W72)

import { h_flex, v_flex } from 'gpui-base';
import { div, image, svg } from 'gpui-kit';
import { agents, exec, hc, home, run as runCommand, spaces } from 'herdr';

import { emoji } from './emoji-names.js';
import { ICONS } from './icons.js';
import { keyCaps, keyHint } from './parts.js';
import { isDark, tint } from './tint.js';

/** @typedef {import('./chat-types.js').Context} Context */
/** @typedef {import('./chat-types.js').Theme} Theme */
/** @typedef {import('gpui-kit').Color} Color */

const PICTURE = { height: 430, width: 760 };
/** the picture's own air, T10's 24 px round it */
const PICTURE_AIR = 24;
const DIR = 'mods/x-herdr-chat';
const START = 'x_herdr_chat_opening_start';
/** clio-start waits on a summon and a tab; past this it is told as failed */
const START_MS = 90_000;
/**
 * clio-start on a terminal of its own: x gives a role only to a caller with a tty, and a mod's exec has none. its stdin
 * is /dev/null since `script` dies on a socket; its two streams come back as one, on stdout
 */
export const START_CLIO = [
    '-c',
    'exec script -q /dev/null bun run clio:start </dev/null',
];
/** main clio's tab, as clio-start names it; a wing's reads «🦉🪽 clio: wing N» */
const MAIN_CLIO = ['🦉 clio', 'clio'];

/**
 * the picture's size in an area: T10's 760 × 430 with its air round it, smaller as the area shrinks, never larger
 * @param {{ width: number, height: number } | null} area the picture's area, null before its first layout
 */
export function pictureSize(area) {
    if (!area) return PICTURE;
    const scale = Math.max(
        0,
        Math.min(
            1,
            (area.width - 2 * PICTURE_AIR) / PICTURE.width,
            (area.height - 2 * PICTURE_AIR) / PICTURE.height,
        ),
    );
    return {
        height: Math.round(PICTURE.height * scale),
        width: Math.round(PICTURE.width * scale),
    };
}

/** the start button's words; clio's badge is the store's, her tab's name never is @param {boolean} isStarting */
export const startWords = (isStarting) =>
    isStarting
        ? `starting ${emoji('badge-clio')} clio…`
        : `start ${emoji('badge-clio')} clio`;

/**
 * the live main clio's thread, or null: its tab is named «🦉 clio» or «clio», never a wing's
 * @template {{ address: string, tab_name: string }} Agent
 * @param {Agent[]} list herdr's `agents()`
 */
export function mainClioOf(list) {
    return (
        list.find((agent) => MAIN_CLIO.includes(agent.tab_name.trim())) ?? null
    );
}

/**
 * his window moves to the pane showing that terminal, its tab with it; pane.focus takes `terminal` or `pane`, never
 * `id`, which it ignored without a word (dima's 🐞, 17 Dec 11:50)
 * @param {string} address
 */
export function focusThread(address) {
    runCommand('pane.focus', { terminal: address });
}

/**
 * main clio's live terminal, as `hc ls --json` names it (clio-start's `--name clio`), or null: read before a start, since
 * a start whose tab step failed or outlived its wait leaves her with no «🦉 clio» tab, and a second start doubles her
 * @param {string} json `hc ls --json`'s output
 */
export function liveClioOf(json) {
    try {
        const terminals =
            /** @type {{ address: string, name: string | null, state: string }[]} */ (
                JSON.parse(json).terminals ?? []
            );
        return (
            terminals.find((t) => t.name === 'clio' && t.state === 'live')
                ?.address ?? null
        );
    } catch {
        return null;
    }
}

/**
 * why a start failed, in clio-start's own line; bun's «script exited» line under it says nothing
 * @param {{ code: number, stderr: string, stdout: string }} out
 */
export function startFailure({ code, stderr, stdout }) {
    const lines = `${stdout}\n${stderr}`
        .split(/\r?\n/u)
        .map((line) => line.trim())
        .filter((line) => line && !line.startsWith('error: script '));
    return (
        lines.filter((line) => line.startsWith('clio-start: ')).at(-1) ??
        lines.at(-1) ??
        `clio-start ended with ${code}`
    );
}

/** @typedef {{ kind: 'idle' } | { kind: 'starting' } | { kind: 'failed', why: string }} StartState */

export function createOpening() {
    /** @type {StartState} */
    let state = { kind: 'idle' };
    /** @type {{ width: number, height: number } | null} */
    let area = null;
    /** the card's keyboard, so Enter starts clio @type {import('gpui-kit').FocusHandle | null} */
    let keys = null;
    let wasShown = false;

    /** @param {Context} cx */
    function start(cx) {
        keys = cx.focus_handle();
        cx.bind_keys([
            { action: START, context: 'ChatOpening', keystroke: 'enter' },
        ]);
    }

    /** the live main clio takes the focus; with none, clio-start opens one in its own tab @param {Context} cx */
    function startClio(cx) {
        const live = mainClioOf(agents());
        if (live) {
            focusThread(live.address);
            return;
        }
        if (state.kind === 'starting') return;
        state = { kind: 'starting' };
        cx.notify();
        cx.spawn(async (cx) => {
            const listed = await hc(['ls', '--json']).catch(() => null);
            const running =
                listed?.code === 0 ? liveClioOf(listed.stdout) : null;
            if (running) {
                // a tab under another name still holds her: it takes the focus; none does, so it is said, never doubled
                const shown = agents().find((a) => a.address === running);
                if (shown) focusThread(running);
                state = shown
                    ? { kind: 'idle' }
                    : {
                          kind: 'failed',
                          why: `clio runs as ${running} with no tab: give it one with the herdr skill's thread-tab.ts`,
                      };
                cx.notify();
                return;
            }
            const out = await exec('sh', START_CLIO, {
                cwd: `${home()}/frame`,
                timeout: START_MS,
            }).catch((/** @type {unknown} */ error) => ({
                code: 1,
                stderr: String(error),
                stdout: '',
            }));
            if (out.code === 0) {
                state = { kind: 'idle' };
                const opened = mainClioOf(agents());
                if (opened) focusThread(opened.address);
            } else
                state = {
                    kind: 'failed',
                    why: startFailure(out),
                };
            cx.notify();
        });
    }

    /** the salmon run, centred, as large as its area lets it be up to T10's 760 × 430 @param {Theme} t */
    function picture(t) {
        const size = pictureSize(area);
        return div()
            .id('chat-opening-picture')
            .flex_1()
            .min_h(0)
            .w_full()
            .flex()
            .items_center()
            .justify_center()
            .on_size_change((next, cx) => {
                if (area?.width === next.width && area?.height === next.height)
                    return;
                area = next;
                cx.notify();
            })
            .child(
                // T10's ring is a 1 px ink 10 % spread round the picture, so it sits outside its 760 × 430 with a 15 px
                // corner; its 0 10 28 shadow is the nearest of herdr's fixed seven. the picture rounds itself: a parent
                // that clips leaves an image's corners square
                div()
                    .flex_none()
                    .w(size.width + 2)
                    .h(size.height + 2)
                    .rounded(15)
                    .border_1()
                    .border_color(tint(t.foreground, '1a'))
                    .shadow_lg()
                    .child(
                        image(
                            `${DIR}/opening-${isDark(t) ? 'night' : 'day'}.svg`,
                        )
                            .w(size.width)
                            .h(size.height)
                            .rounded(14),
                    ),
            );
    }

    /** T10's outline button: «+ new thread», ⌘ T, a new tab beside the one shown @param {Theme} t */
    function newThread(t) {
        return h_flex()
            .id('chat-opening-new')
            .flex_none()
            .h(28)
            .px(10)
            .gap(6)
            .items_center()
            .rounded(8)
            .border_1()
            .border_color(t.input)
            .bg(t.raised)
            .text_size(13)
            .text_color(t.foreground)
            .cursor_pointer()
            .hover((s) => s.bg(t.hover))
            .tooltip('a new tab in this space')
            .on_click(() => runCommand('tab.new'))
            .child(svg(ICONS.attach).size(12).flex_none())
            .child('new thread')
            .child(keyCaps(t, keyHint('tab.new')));
    }

    /** T10's ink button: «start 🦉 clio» ⏎ @param {Theme} t */
    function startButton(t) {
        const isStarting = state.kind === 'starting';
        return h_flex()
            .id('chat-opening-start')
            .flex_none()
            .h(32)
            .px(14)
            .gap(8)
            .items_center()
            .rounded(8)
            .bg(t.solid)
            .text_color(t.solid_foreground)
            .text_size(14)
            .font_semibold()
            .cursor_pointer()
            .hover((s) => s.bg(t.solid_hover ?? t.solid))
            .tooltip(
                mainClioOf(agents())
                    ? 'clio is open: go to her tab'
                    : 'start clio in her own tab',
            )
            .on_click((_e, cx) => startClio(cx))
            .child(startWords(isStarting))
            .child(keyCaps(t, ['⏎'], { isOnInk: true }));
    }

    /** the words over the buttons: what the screen is, or what the start is doing @param {Theme} t */
    function line(t) {
        const words =
            state.kind === 'failed'
                ? state.why
                : state.kind === 'starting'
                  ? 'opening clio’s tab…'
                  : 'no thread is open yet';
        return div()
            .flex_1()
            .text_size(15)
            .line_height('24px')
            .text_color(state.kind === 'failed' ? t.ansi1 : t.dim)
            .child(words);
    }

    /**
     * T10's start card in the quill's place: white, a 1 px ink edge in a 3 px halo, the meters' card behind its top
     * @param {Theme} t @param {ReturnType<typeof div>} meters
     */
    function startCard(t, meters) {
        const card = v_flex()
            .id('chat-opening-card')
            .key_context('ChatOpening')
            .relative()
            .gap(6)
            .min_h(86)
            .pt(11)
            .pr(10)
            .pb(8)
            .pl(16)
            .rounded(12)
            .bg(t.raised)
            .border_1()
            .border_color(t.start_edge ?? t.foreground)
            .shadow_md()
            .on_mouse_down('left', () => keys?.focus())
            .on_action(START, (_e, cx) => startClio(cx))
            .child(
                div()
                    .absolute()
                    .top(-4)
                    .left(-4)
                    .right(-4)
                    .bottom(-4)
                    .rounded(15)
                    .border(3)
                    .border_color(tint(t.foreground, '14')),
            )
            .child(line(t))
            .child(
                h_flex()
                    .gap(8)
                    .items_center()
                    .child(newThread(t))
                    .child(div().flex_1())
                    .child(startButton(t)),
            );
        return h_flex()
            .id('chat-opening-dock')
            .w_full()
            .flex_none()
            .justify_center()
            .px(PICTURE_AIR)
            .pb(14)
            .child(
                v_flex()
                    .w_full()
                    .max_w(PICTURE.width)
                    .child(meters)
                    .child(keys ? card.track_focus(keys) : card),
            );
    }

    return {
        /** a thread shows again: the next opening screen asks for the keyboard anew */
        hide() {
            wasShown = false;
            if (state.kind !== 'starting') state = { kind: 'idle' };
        },
        start,
        /**
         * the whole opening screen; an empty space hands it the keyboard once, so Enter starts clio
         * @param {Theme} t @param {ReturnType<typeof div>} meters the band's ⛽ and 🫙 card @param {Context} cx
         */
        view(t, meters, cx) {
            if (!wasShown) {
                wasShown = true;
                const space = spaces().find((s) => s.active);
                if (!space?.tabs.length) cx.timer.after(0, () => keys?.focus());
            }
            return v_flex()
                .flex_1()
                .min_h(0)
                .w_full()
                .child(picture(t))
                .child(startCard(t, meters));
        },
    };
}

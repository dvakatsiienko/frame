// his reactions from the chat (FRM-582 B): the react icon on a bubble's dim line opens his seven (react-seven.js), or
// herdr's own whole picker (the shipped `chat-react` mod) when his setting says so; either pick comes back on shared
// `chat.reactreq`; on an agent's message the pick is one reaction
// row in the thread's join file, on his own message it stays in the chat's data folder
import { mkdir, readFile, writeFile } from 'fs/promises';
import { appHome, home, notify, openOverlay } from 'herdr';

import {
    REACT_SEVEN,
    frequentOf,
    hisOn,
    ownReactionsOf,
    pickOp,
    reactionRow,
    reactionRowsOf,
    toggleOwn,
} from './his-reactions.js';
import { joinIo, newId } from './join-io.js';
import { JOINS_DIR } from './joins.js';
import { createPopupToggle } from './popup-toggle.js';
import { editLocked } from './shelf-lock.js';
import { sidOf } from './thread.js';

const DATA = 'data/x-herdr-chat';
const OWN_FILE = 'own-reactions.json';
const USES_FILE = 'react-uses.json';
// the picker's size, as herdr's own chat opens it
const PICKER_W = 360;
const PICKER_H = 420;
// his seven's popup (react-seven.js): one row of cells

// the shared key the seven's popup writes as it closes (main.js `close()`)
export const SEVEN_CLOSED_AT = 'popup.react-seven.closedAt';

export const SEVEN_CELL = 36;
export const SEVEN_PAD = 6;
// a popup's 1 px border each side comes out of its width
export const SEVEN_W = 7 * SEVEN_CELL + 2 * SEVEN_PAD + 2;
export const SEVEN_H = SEVEN_CELL + 2 * SEVEN_PAD;
// a pick older than this was meant for a chat that has since reloaded
const PICK_FRESH_MS = 5000;

/** @typedef {import('./row-model.js').Row} Row */
/** @typedef {{ pane: string, at: number, target: string, text: string, emoji: string }} ReactAsk */

/**
 * where the picker opens: its left edge at the press, above it when there is room, else below
 * @param {{ x: number, y: number } | null} press the press, in window px @param {number} [height] the picker's
 * @returns {{ x: number, y: number } | 'pointer'}
 */
export function pickerAt(press, height = PICKER_H) {
    if (!press) return 'pointer';
    const above = press.y - 14 - height - 4;
    return {
        x: Math.max(8, press.x - 12),
        y: above >= 8 ? above : press.y + 18,
    };
}

/**
 * @param {object} deps
 * @param {() => readonly import('./his-reactions.js').ReactionRow[]} deps.joinRows the reaction rows of the open thread's join file
 * @param {() => readonly string[] | null | undefined} deps.joined the join ids a turn of the open thread took or is taking
 * @param {() => string | null} deps.file the open thread's transcript
 * @param {() => string | null} deps.latestReply the id of the open thread's newest reply, null with none
 */
export function createReactPicks(deps) {
    /** one per chat, so herdr's own chat and another of ours never take this one's pick */
    const pane = `x-herdr-chat-${newId()}`;
    const sevenToggle = createPopupToggle(SEVEN_CLOSED_AT);
    /** @type {import('./his-reactions.js').OwnReaction[]} */
    let own = [];
    /** @type {Record<string, number>} */
    let uses = {};
    /** the bubble the open picker is for, and its thread @type {{ target: string, isMine: boolean, isLatest: boolean, file: string, firstWords: string } | null} */
    let asked = null;
    let lastAt = 0;
    /** his setting: the whole picker in place of his seven */
    let isFull = false;
    /** each of the seven with his word, from settings @type {[string, string][]} */
    let words = REACT_SEVEN.map((e) => [e, e]);

    const pathOf = (/** @type {string} */ name) =>
        `${appHome()}/${DATA}/${name}`;
    const read = (/** @type {string} */ name) =>
        readFile(pathOf(name), 'utf8').catch(() => null);
    /** @param {string} name @param {unknown} value */
    async function keep(name, value) {
        await mkdir(`${appHome()}/${DATA}`, { recursive: true });
        await writeFile(pathOf(name), JSON.stringify(value));
    }

    /** his emojis on a bubble: his own message's from the chat's store, an agent's from the join file @param {Row} row */
    const hisOnRow = (row) =>
        row.kind === 'mine'
            ? own.filter((r) => r.messageId === row.id).map((r) => r.emoji)
            : hisOn(deps.joinRows(), row.id);

    return {
        /** his picker setting and his words for the seven @param {Record<string, unknown>} values */
        applySettings(values) {
            isFull = values['react.fullPicker'] === true;
            words = REACT_SEVEN.map((e) => {
                const word = values[`react.${e}.label`];
                return [e, typeof word === 'string' ? word : e];
            });
        },
        /**
         * the picker's answer, read each draw: one pick acted on once
         * @param {unknown} shared what `chat.reactreq` holds @param {import('gpui-kit').Context} cx
         */
        heard(shared, cx) {
            const ask = /** @type {Partial<ReactAsk> | null | undefined} */ (
                shared
            );
            if (
                typeof ask?.emoji !== 'string' ||
                typeof ask.at !== 'number' ||
                ask.pane !== pane ||
                ask.at === lastAt ||
                Date.now() - ask.at > PICK_FRESH_MS ||
                !asked ||
                asked.target !== ask.target
            )
                return;
            lastAt = ask.at;
            // a pick closes the seven: the bubble's next press opens them again
            sevenToggle.forget();
            const it = asked;
            const { emoji } = ask;
            asked = null;
            uses = { ...uses, [emoji]: (uses[emoji] ?? 0) + 1 };
            cx.spawn(async (cx) => {
                await keep(USES_FILE, uses).catch(() => {});
                if (it.isMine) {
                    // read again first: another chat may have kept a pick of his since this one loaded
                    own = toggleOwn(
                        ownReactionsOf(await read(OWN_FILE)),
                        it.target,
                        emoji,
                    );
                    cx.notify();
                    await keep(OWN_FILE, own).catch(() => {});
                    return;
                }
                const joined =
                    (deps.file() === it.file ? deps.joined() : null) ?? [];
                // the op is read off the file as the lock holds it, so a second pick before the watch re-read, or a
                // turn taking the row meanwhile, never writes a stale one
                const answer = await editLocked(
                    joinIo,
                    `${home()}/${JOINS_DIR}/${sidOf(it.file)}.jsonl`,
                    (was) => {
                        const op = pickOp(
                            reactionRowsOf(was),
                            joined,
                            it.target,
                            emoji,
                        );
                        if (!op) return null;
                        const row = reactionRow(
                            {
                                at: Date.now(),
                                emoji,
                                firstWords: it.firstWords,
                                isLatest: it.isLatest,
                                messageId: it.target,
                                op,
                            },
                            `rx-${newId()}`,
                        );
                        const head =
                            was && !was.endsWith('\n')
                                ? `${was}\n`
                                : (was ?? '');
                        return `${head}${JSON.stringify(row)}\n`;
                    },
                );
                const isWritten = answer !== 'held';
                if (!isWritten)
                    notify({
                        body: 'its thread’s file stayed busy; pick it again',
                        level: 'error',
                        title: 'the reaction was not saved',
                    });
            });
        },
        hisOn: hisOnRow,
        /** his own bubbles' reactions and his uses, read once @param {import('gpui-kit').AsyncContext} cx */
        async load(cx) {
            own = ownReactionsOf(await read(OWN_FILE));
            try {
                const parsed = JSON.parse((await read(USES_FILE)) ?? '{}');
                uses =
                    parsed &&
                    typeof parsed === 'object' &&
                    !Array.isArray(parsed)
                        ? Object.fromEntries(
                              Object.entries(parsed).filter(
                                  ([, n]) => typeof n === 'number',
                              ),
                          )
                        : {};
            } catch {
                uses = {};
            }
            cx.notify();
        },
        /**
         * the picker, opened on a bubble at his press
         * @param {Row} row @param {{ x: number, y: number } | null} press in window px
         */
        open(row, press) {
            const file = deps.file();
            if (!file || (row.kind !== 'mine' && row.kind !== 'reply')) return;
            const firstWords = (row.text ?? '').trim().slice(0, 60);
            asked = {
                file,
                firstWords,
                isLatest: row.id === deps.latestReply(),
                isMine: row.kind === 'mine',
                target: row.id,
            };
            // the seven close on the same bubble's next press (popup-toggle); another bubble's press opens its own
            if (!isFull)
                return sevenToggle.press(
                    () => ({
                        at: pickerAt(press, SEVEN_H),
                        height: SEVEN_H,
                        kind: 'popup',
                        mod: 'x-herdr-chat',
                        props: {
                            reactSeven: {
                                mine: hisOnRow(row),
                                pane,
                                target: row.id,
                                text: firstWords,
                                words,
                            },
                        },
                        width: SEVEN_W,
                    }),
                    row.id,
                );
            openOverlay({
                at: pickerAt(press),
                height: PICKER_H,
                kind: 'popup',
                mod: 'chat-react',
                props: {
                    frequent: frequentOf(uses),
                    height: PICKER_H,
                    mine: hisOnRow(row),
                    pane,
                    target: row.id,
                    text: firstWords,
                    width: PICKER_W,
                },
                width: PICKER_W,
            });
        },
    };
}

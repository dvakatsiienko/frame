// the words an ended thread never read, back in his quill or in one line over it (FRM-810): herdr's doors for
// handed-back.js, when it looks, and the line as drawn

import { readdir } from 'fs/promises';
import { h_flex, v_flex } from 'gpui-base';
import { div } from 'gpui-kit';
import { agents, home, spaces } from 'herdr';

import { onFolderChange } from './folder-change.js';
import { createHandedBack } from './handed-back.js';
import { joinIo } from './join-io.js';
import { quoteOf } from './note-text.js';
import { pressButton } from './press-button.js';
import { isLive } from './send-path.js';
import { JOINS_DIR } from './shelf-paths.js';
import { sidOf } from './thread.js';
import { createTabPlaces, wayBackOf } from './way-back.js';

/** @typedef {import('./chat-types.js').Context} Context */
/** @typedef {import('./chat-types.js').Theme} Theme */

const FILE_END = '.jsonl';
const FIRST_WORDS = 160;

/** the sessions with rows handed back; null when the folder is there and could not be read */
async function sidsBack() {
  const dir = `${ home() }/${ JOINS_DIR }`;
  try {
    const names = await readdir(`${ dir }/back`).catch(async () => {
      if ((await readdir(dir)).includes('back')) throw new Error('not read');

      return [];
    });

    return names
      .filter((name) => name.endsWith(FILE_END))
      .map((name) => name.slice(0, -FILE_END.length));
  } catch {
    return null;
  }
}

/**
 * @param {object} deps
 * @param {() => number} deps.column
 * @param {Pick<ReturnType<typeof import('./thread-feed.js').createThreadFeed>, 'address' | 'file' | 'fileNow' | 'fileOfSid'>} deps.feed
 * @param {ReturnType<typeof import('./notes.js').createNotes>} deps.notes
 * @param {(cx: Context) => void} deps.notesChanged
 * @param {(note: string | null, cx: Context) => void} deps.say
 * @param {ReturnType<typeof import('./send-path.js').createSendPath>} deps.sendPath
 * @param {import('./kept-store.js').KeptStore} deps.store
 * @param {() => string} deps.threadName
 */
export function createHandedBackView({
  column,
  feed,
  notes,
  notesChanged,
  say,
  sendPath,
  store,
  threadName,
}) {
  const places = createTabPlaces(store);
  /** the context of the last look or press, which says whether this build still runs @type {Context | null} */
  let own = null;
  const back = createHandedBack({
    dir:     `${ home() }/${ JOINS_DIR }`,
    give:    sendPath.handBack,
    heldRow: (sid, id) => {
      const file = feed.fileOfSid(sid);

      return sendPath.heldRow(id) ?? (file ? notes.heldRow(file, id) : null);
    },
    io:      joinIo,
    isLive:  () => own !== null && isLive(own),
    list:    sidsBack,
    store,
    wayBack: (sid) => {
      const shownFile = feed.file();
      const file = feed.fileOfSid(sid);

      return wayBackOf({
        claudes: agents().filter((a) => a.app === 'claude-code'),
        isShown:
          shownFile !== null &&
          (sidOf(shownFile) === sid ||
            (file !== null && feed.fileNow(file) === shownFile)),
        place:        places.of(sid),
        shownAddress: feed.address(),
        shownFile,
        tabs:         spaces().flatMap((space) => space.tabs.map((tab) => tab.id)),
      });
    },
  });

  /** @param {Context} cx */
  async function look(cx) {
    own = cx;
    const had = back.line()?.sid;
    const taken = await back.look();
    if (!isLive(cx)) return;
    if (taken.length) notesChanged(cx);
    if (taken.includes(feed.file() ?? ''))
      say('its thread ended before it read this: back in your quill', cx);
    if (taken.length || back.line()?.sid !== had) cx.notify();
  }

  /** @param {string} sid @param {string | null} to @param {Context} cx */
  function press(sid, to, cx) {
    cx.spawn(async (cx) => {
      own = cx;
      const isOut = await back.press(sid, to);
      if (!isLive(cx)) return;
      say(isOut ? null : 'its file was held, try again', cx);
    });
  }

  return {
    /** every few seconds and as a thread opens: where the shown thread stands, and the words that still wait @param {Context} cx */
    age(cx) {
      const file = feed.file();
      const tab = agents().find((a) => a.address === feed.address())?.tab;
      if (file && tab) places.see(sidOf(file), { name: threadName(), tab });
      if (back.isPending()) cx.spawn(look);
    },
    /** @param {Context} cx */
    start(cx) {
      onFolderChange(cx, `${ home() }/${ JOINS_DIR }/back`, look);
    },
    /** the line of a thread whose tab is gone, over the quill @param {Theme} t */
    view(t) {
      const line = back.line();
      if (!line) return null;
      const name = places.of(line.sid)?.name || 'a thread';
      const more = line.said.length - 1;
      /** @param {string} id @param {string} label @param {boolean} isMain @param {(cx: Context) => void} onClick */
      const choice = (id, label, isMain, onClick) =>
        pressButton(t, {
          id,
          label,
          leavesFocus: true,
          onClick,
          size:        'choice',
          variant:     isMain ? 'primary' : 'outline',
        });

      return h_flex()
        .w_full()
        .flex_none()
        .justify_center()
        .px(18)
        .pb(6)
        .child(
          v_flex()
            .w_full()
            .max_w(column())
            .gap(8)
            .p(10)
            .rounded(8)
            .border(1)
            .border_color(t.border)
            .bg(t.raised)
            .text_size(12)
            .child(
              div().font_semibold().child(`${ name } ended, nobody read this:`),
            )
            .child(
              div()
                .text_color(t.muted)
                .child(
                  `${ quoteOf([ line.said[ 0 ] ?? '' ], FIRST_WORDS) }${ more > 0 ? ` and ${ more } more` : '' }`,
                ),
            )
            .child(
              h_flex()
                .gap(6)
                .child(
                  choice('chat-back-take', 'put in this quill', true, (cx) => {
                    const file = feed.file();
                    if (file) press(line.sid, file, cx);
                  }),
                )
                .child(
                  choice('chat-back-drop', 'drop', false, (cx) =>
                    press(line.sid, null, cx),
                  ),
                ),
            ),
        );
    },
  };
}

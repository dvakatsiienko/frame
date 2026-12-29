// x-herdr's keys (FRM-577) as herdr hands them to the status bar, the one mod always placed: each command does its
// one thing in whatever view is shown

import {
  agents,
  exec,
  focused,
  layout,
  nextCommand,
  openOverlay,
  run,
  setShared,
  shared,
} from 'herdr';

import {
  CHAT_SHOWN,
  chatSelectArgs,
  chatShownOf,
  settingsOverlay,
} from './chat-asks.js';
import { toggleDeck } from './deck-block.js';
import { isChatShown } from './deck-commands.js';
import { layoutNode } from './layout-node.js';

/** whether a window, dialog or popup sits over the layout: no mod api lists them, the window's status does */
async function isOverlayOpen() {
  const status = await exec('herdr-app', [ 'status' ]).catch(() => null);
  try {
    return JSON.parse(status?.stdout ?? '').overlays?.length > 0;
  } catch {
    return false;
  }
}

/** ⌘D and ⇧⌘D, each with where the new terminal goes
 * @type {Record<string, string>} */
const SPLITS = { splitdown: 'down', splitright: 'right' };

/** the Chat view is the one shown; a view that can't be read is no Chat, so the split keys still split */
function isChatRead() {
  try {
    return isChatShown(layout());
  } catch {
    return false;
  }
}

/**
 * the tab's thread from its chat to its terminal, or back, as the header's switch does it; the chat gives its quill the
 * keyboard as it comes on screen. a tab with no thread has nothing to flip
 */
function flipView() {
  const at = focused();
  const mine = agents().filter(
    (a) => a.app === 'claude-code' && a.tab === at?.tab,
  );
  const tree = /** @type {any} */ (layout());
  const chat = chatSelectArgs(tree);
  if (!mine.length || !chat) return;
  const { address } = chatShownOf(shared(CHAT_SHOWN));
  const shown =
    mine.find((a) => a.address === (at?.agent ?? at?.terminal)) ??
    mine.find((a) => a.address === address) ??
    mine[ 0 ];
  run('pane.focus', { terminal: shown?.address });
  run('layout.select', {
    child: isChatShown(tree)
      ? layoutNode(tree?.root ?? tree, chat.stack)?.children?.find(
          (/** @type {{ id: string }} */ c) => c.id !== chat.child,
        )?.id
      : chat.child,
    stack: chat.stack,
  });
}

/** every x-herdr key's command, for the mod's life */
export async function takeCommands() {
  for (;;) {
    const command = await nextCommand();
    const pressed = Date.now();
    // ⌘F over an open window or dialog does nothing: find opens only on the chat in view (dima, 18:28)
    if (command === 'find' && (await isOverlayOpen())) continue;
    // ⌘F from any focus opens the chat's find; a terminal keeps its own ⌘F (keys.json's terminal section)
    if (command === 'quill' || command === 'effort' || command === 'find') {
      const chat = chatSelectArgs(layout());
      if (chat) run('layout.select', chat);
      setShared(`chat.${ command }`, Date.now());
    } else if (command === 'annotate') {
      // F6 acts on words he selected in the chat on screen: with none it moves no view (FRM-585:W4)
      setShared('chat.annotate', pressed);
    } else if (command === 'escape') {
      // the chat on screen closes its viewer or find; no view is switched for it
      setShared('chat.escape', Date.now());
    } else if (command === 'settings') {
      // ⌘⇧, opens the settings (x-herdr-settings) on its first page; the window's key keeps one open. no
      // «anything open?» gate: after a herdr restart it kept ⌘⇧, dead until settings opened once (dima, 19:11)
      openOverlay(settingsOverlay('general'));
    } else if (command === 'deck') {
      toggleDeck({ layout, run, setShared });
    } else if (command in SPLITS && !isChatRead()) {
      // over the Chat view it would open a terminal unseen behind it and give it the keyboard (dima, 29 Dec 18:52)
      run('pane.split', { direction: SPLITS[ command ] });
    } else if (command === 'flip') {
      flipView();
    }
  }
}

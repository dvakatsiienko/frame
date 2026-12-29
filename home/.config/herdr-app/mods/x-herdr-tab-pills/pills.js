// the tab pills' rules with no drawing in them: which pane speaks for a tab, what a pill is called, when a close asks

import { freshThreads, isColdShown, threadState } from './thread-facts.js';

/** @typedef {{ pane: string, tab: string, terminal: string | null, focused: boolean, program?: { agent?: boolean } | null }} Pane */

/**
 * the pane a tab's pill speaks for: the focused one, else its agent, else the first (herdr's `terminals-bar` rule)
 * @template {Pane} P
 * @param {P[]} all @param {string} tabId @returns {P | undefined}
 */
export function leadPane(all, tabId) {
  const mine = all.filter((p) => p.tab === tabId);

  return (
    mine.find((p) => p.focused) ?? mine.find((p) => p.program?.agent) ?? mine[ 0 ]
  );
}

// antenna's address → pid map

/** the loudest first: what a tab of several threads shows */
const LOUDEST = [ 'blocked', 'stuck', 'working', 'waiting', 'done', 'idle' ];

/**
 * what a tab's strip says: its thread's state, the same as antenna's row; `done`: herdr saw it finish while he looked
 * away, which no state file knows
 * @param {{ address?: string | null, status?: string | null }[]} terminals the tab's; herdr gives a status to a
 *   thread alone, while antenna's map keeps the pid of one that ended
 * @param {unknown} published what `shared(THREADS_KEY)` holds
 * @param {Record<string, number> | null | undefined} pids address → pid
 * @param {number} now
 * @returns {string | null} null: no thread in it
 */
export function tabState(terminals, published, pids, now) {
  const states = terminals.map(({ address, status }) => {
    if (!status) return null;
    const pid = address ? pids?.[ address ] : null;
    const state = threadState(published, pid, status, now);

    return state === 'idle' && status === 'done' ? 'done' : state;
  });

  return LOUDEST.find((state) => states.includes(state)) ?? null;
}

/**
 * whether a card wears snow: the thread it is named by is cold, as its antenna row says, and no thread of a split tab
 * is in a turn or stopped, whose strip then speaks
 * @param {string | null} state what `tabState` said @param {(string | null | undefined)[]} terminals as `pillName`'s
 * @param {Record<string, string> | null | undefined} names @param {unknown} published
 * @param {Record<string, number> | null | undefined} pids @param {number} now
 */
export function isTabCold(state, terminals, names, published, pids, now) {
  const address = terminals.find((a) => a && names?.[ a ]);
  const pid = address ? pids?.[ address ] : null;

  return isColdShown(
    pid == null ? null : freshThreads(published, now)?.[ String(pid) ],
    state === 'done' ? 'idle' : state,
    now,
  );
}

/**
 * a thread's registry name as a pill shows it: the member word after the badges dropped, «⚡ 🔧 codie: herdr | FRM-1»
 * → «⚡ 🔧 herdr | FRM-1»; the badges already say who, and a cut pill keeps what tells it apart
 * @param {string} name
 */
export function pillLabel(name) {
  const parts = /^([^\p{L}\p{N}]*[^\s\p{L}\p{N}]\s*)[^:]+:\s*(.+)$/u.exec(name);
  const label = parts ? `${ parts[ 1 ] }${ parts[ 2 ] }` : name;

  // the lane's mode (⚡ quick, 🌗 side, 🌘 shift) leaves the pill: its role emoji says enough there
  return label.replace(/^(?:⚡|🌗|🌘)\s+(?=\S)/u, '');
}

/**
 * what a pill is called: its thread's registry name when the tab holds a thread (the names the agents list publishes,
 * by terminal address), else the tab's own name. `full` is the hover text
 * @param {{ name: string }} tab
 * @param {(string | null | undefined)[]} terminals the tab's terminals, the speaking pane's first
 * @param {Record<string, string> | null | undefined} names
 * @returns {{ label: string, full: string, isThread: boolean }}
 */
export function pillName(tab, terminals, names) {
  const address = terminals.find((a) => a && names?.[ a ]);
  const session = address ? names?.[ address ] : undefined;

  return session
    ? { full: session, isThread: true, label: pillLabel(session) }
    : { full: tab.name, isThread: false, label: tab.name };
}

/** @typedef {{ code?: number, stdout?: string } | null | undefined} HcReply what `hc get <t> --json` resolved with */

/**
 * whether closing this pane asks first. it closes at once only for what is proven harmless: a pane with no terminal,
 * a terminal `hc` reports ended, or a shell that is its own foreground process (idle). everything else asks: an agent,
 * a program that is no shell, a shell with a program running in it, and any reply that is not the shape expected
 * @param {{ agent?: boolean, shell?: boolean } | null | undefined} program
 * @param {string | null | undefined} terminal
 * @param {HcReply} got
 */
export function closeAsks(program, terminal, got) {
  if (!terminal) return false;
  if (program?.agent || got?.code !== 0) return true;
  /** @type {{ state?: unknown, pid?: unknown, foreground?: { pid?: unknown } | null }} */
  let facts;
  try {
    facts = JSON.parse(got.stdout ?? '');
  } catch {
    return true;
  }
  if (facts?.state === 'finished') return false;
  const isIdleShell =
    facts?.state === 'live' &&
    program?.shell === true &&
    typeof facts.pid === 'number' &&
    facts.foreground?.pid === facts.pid;

  return !isIdleShell;
}

// module code is shared by every copy of the mod, so this is the one close ask across the pills and their dialog: a second
// press while one is checked or shown opens no copy
let isAsking = false;

/** takes the one ask; false while another is checked or shown */
export function askBegin() {
  if (isAsking) return false;
  isAsking = true;

  return true;
}

/** gives the ask back: the check closed at once, or the dialog went */
export function askEnd() {
  isAsking = false;
}

/**
 * a held ask's check, after the press: each pane's program read, then the tab closes at once or the dialog opens. a
 * copy closed mid-read gave the ask back already, so it opens nothing and closes nothing; a dialog that fails to open
 * gives the ask back, or ⌘W and × would stay silent until a reload. a space's last tab always asks: its close takes the
 * space with it
 * @param {{ panes: { program: Parameters<typeof closeAsks>[0], terminal: string | null | undefined }[],
 *   read: (terminal: string) => Promise<HcReply>, isGone: () => boolean, ask: (isRunning: boolean) => void, close: () => void,
 *   isLastTab?: boolean }} step
 * @returns {Promise<'gone' | 'closed' | 'asked'>}
 */
export async function closeOrAsk({
  panes,
  read,
  isGone,
  ask,
  close,
  isLastTab = false,
}) {
  let isAsked = false;

  for (const p of panes) {
    if (isAsked) break;
    const got =
      p.terminal && !p.program?.agent
        ? await read(p.terminal).catch(() => null)
        : null;
    isAsked = closeAsks(p.program, p.terminal, got);
  }
  if (isGone()) return 'gone';
  if (!isAsked && !isLastTab) {
    askEnd();
    close();

    return 'closed';
  }
  try {
    ask(isAsked);
  } catch (err) {
    askEnd();
    throw err;
  }

  return 'asked';
}

/**
 * herdr's command for a close
 * @param {import('./close-press.js').CloseTarget} target @returns {[string, Record<string, string>]}
 */
export const closeCommand = (target) =>
  'pane' in target
    ? [ 'pane.close', { pane: target.pane }]
    : // our question already asked: herdr's own for a space's last tab never follows it (FRM-591, exit line 5)
      [ 'tab.close', { confirmed: true, id: target.tab }];

/**
 * the dialog's two choices: Close ends the tab or pane captured at the press, never the one focused now (focus may have moved
 * while the dialog was open: the wing killed on 1 Dec was a close that read the focus); Keep only shuts the dialog.
 * the dialog answers once: a held Enter's repeats, or a click after a key, do nothing more
 * @param {import('./close-press.js').CloseTarget} ask @param {unknown} overlay
 * @param {{ closeOverlay: (overlay: any) => unknown, closeTarget: (target: import('./close-press.js').CloseTarget) => unknown }} doors
 */
export function dialogActs(ask, overlay, { closeOverlay, closeTarget }) {
  let isAnswered = false;
  /** @param {() => void} answer */
  const once = (answer) => () => {
    if (isAnswered) return;
    isAnswered = true;
    answer();
  };

  return {
    close: once(() => {
      closeOverlay(overlay);
      closeTarget(ask);
    }),
    keep: once(() => closeOverlay(overlay)),
  };
}

/** @typedef {'keep' | 'close'} AskButton the dialog's two buttons */

/** the button focused as the dialog opens: Keep, always, so a bare Enter keeps; nothing opens it on Close @returns {AskButton} */
export const askFocusFirst = () => 'keep';

// the close dialog's keys, each bound exactly in its own key context: a chord (cmd-enter, shift-enter) binds nothing
// here and never presses a button, and gpui's own Tab traversal never takes Tab first
export const ASK_KEYS = [ 'tab', 'shift-tab', 'enter', 'space', 'escape' ];
export const ASK_CONTEXT = 'XCloseAsk';

/** the action a dialog key fires @param {string} key */
export const askAction = (key) =>
  `x_herdr_tab_pills_ask_${ key.replace('-', '_') }`;

/**
 * a key in the close dialog (FRM-711:W5–W7, his thread killed by a wrong button): Tab and Shift-Tab move the focus
 * between the two buttons, Enter or Space presses the focused one, Esc keeps; Keep holds the focus first, so a bare
 * Enter still keeps. any other key is not the dialog's
 * @param {AskButton} focus @param {string} key a keystroke, as `ASK_KEYS` spells it
 * @returns {{ focus: AskButton, press: AskButton | null } | null}
 */
export function askKeyStep(focus, key) {
  if (key === 'escape') return { focus, press: 'keep' };
  if (key === 'enter' || key === 'space') return { focus, press: focus };
  if (key === 'tab' || key === 'shift-tab')
    return { focus: focus === 'keep' ? 'close' : 'keep', press: null };

  return null;
}

// a control in the draggable bar keeps its own press, and the bar swallows a wheel: neither reaches the window or
// herdr's tab switch
/** @param {unknown} _e @param {{ stop_propagation(): void }} cx */
export const swallow = (_e, cx) => cx.stop_propagation();

/**
 * the confirm dialog's words for a tab or a pane that asks, lowercase as all his ui text (FRM-591:W36); a space's last
 * tab says the space goes with it, in T15's words
 * @param {string} name @param {number} agentCount @param {'tab' | 'pane'} [what] @param {boolean} [isLastTab]
 * @param {boolean} [isRunning] something in the tab asked on its own
 */
export const closeWords = (
  name,
  agentCount,
  what = 'tab',
  isLastTab = false,
  isRunning = true,
) => {
  // T15: a last tab with nothing running reads «it is the last tab, so the space closes too.»
  if (isLastTab && !isRunning)
    return {
      detail: 'it is the last tab, so the space closes too.',
      title:  `close ${ name }?`,
    };
  const ends =
    agentCount > 1
      ? `${ agentCount } agents`
      : agentCount === 1
        ? 'its agent'
        : 'the program running in it';

  return {
    detail: `closing the ${ what } ends ${ ends }${ isLastTab ? ', and the space closes too' : '' }.`,
    title:  `close ${ name }?`,
  };
};

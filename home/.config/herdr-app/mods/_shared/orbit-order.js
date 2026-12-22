// the order orbit draws its asks and threads in: pinned look and test cards, each thread's sections, the Tab order

import { isMidturn, stateOf } from './thread-facts.js';

/** @typedef {import('./session-state.js').Ask} Ask */

/**
 * look and 🧪 test cards first («look:», «test:»), then hazards, then the rest; a stable sort keeps the store's
 * order inside each group (FRM-620:W12, W16, W18)
 * @param {string} text
 */
export const pinRank = (text) => {
    const head = text.trimStart();
    if (isPinnedCard(head)) return 0;
    // the bare ⚠ prefix matches ⚠️ too, the stash itself writes it bare
    return head.startsWith('⚠') ? 1 : 2;
};

/** an ask's text past a 👀 or 🧪 a thread led it with, so the kind reads the words @param {string} text */
export const wordsOf = (text) => text.trimStart().replace(/^(👀|🧪)\s*/u, '');

/**
 * a look card («look: …»), a 🧪 test card («test: …»), or a plain ask; only the colon form counts, so «try a) or b)?»
 * stays plain (FRM-620:W16, W18; crow 15:24)
 * @param {string} text @returns {'look' | 'test' | null}
 */
export const cardKind = (text) => {
    const words = wordsOf(text);
    if (/^look:/i.test(words)) return 'look';
    return /^test:/i.test(words) ? 'test' : null;
};

/** a look card or a 🧪 test card: always pinned (FRM-620:W16) @param {string} text */
export const isPinnedCard = (text) => cardKind(text) !== null;

/** @typedef {'top' | 'bottom'} OrbitPin */
/** @template T @typedef {{ kind: 'pinned', groups: { asks: Ask[], row: T }[] } | { kind: 'thread', row: T, asks: Ask[] }} OrbitSection */

/**
 * orbit's sections (FRM-620:W16, W17, W63): look and 🧪 cards first or last by his setting, grouped by their sender,
 * then each thread's other asks in the agents list's order; a thread it does not show goes last by name, never by its
 * status, so an arriving ask moves no other row
 * @template {{ asks: Ask[], name: string, pid: number }} T
 * @param {T[]} rows @param {number[] | null | undefined} pids @param {OrbitPin} pin
 * @returns {OrbitSection<T>[]}
 */
export function orbitSections(rows, pids, pin) {
    const ordered = inListOrder(
        [...rows].sort((a, b) => byName(a.name, b.name)),
        pids,
    );
    const groups = ordered.flatMap((row) => {
        const asks = row.asks.filter((a) => isPinnedCard(a.text));
        return asks.length > 0 ? [{ asks, row }] : [];
    });
    /** @type {OrbitSection<T>[]} */
    const threads = ordered.flatMap((row) => {
        const asks = row.asks.filter((a) => !isPinnedCard(a.text));
        return asks.length > 0 ? [{ asks, kind: 'thread', row }] : [];
    });
    if (groups.length === 0) return threads;
    /** @type {OrbitSection<T>} */
    const pinned = { groups, kind: 'pinned' };
    return pin === 'bottom' ? [...threads, pinned] : [pinned, ...threads];
}

/**
 * the Tab order of orbit (FRM-620:W14, his 14:12 steer): each ask's steer box, in the order the sections draw; Enter
 * and ⌘Enter there tick and replay, so no button takes Tab. an id is `steer-<sid>:<ask id>`, the deck's own key
 * @template {{ sid: string }} T
 * @param {OrbitSection<T>[]} sections
 * @param {(row: T, ask: Ask) => boolean} [isBox] whether the ask's steer box is drawn as a box
 */
export function orbitTabOrder(sections, isBox = () => true) {
    return sections
        .flatMap((s) =>
            (s.kind === 'pinned' ? s.groups : [s]).flatMap(({ asks, row }) =>
                asks.map((ask) => ({ ask, row })),
            ),
        )
        .filter(({ ask, row }) => ask.id && isBox(row, ask))
        .map(({ ask, row }) => `steer-${row.sid}:${ask.id}`);
}

/**
 * threads sort by the words of their name: a leading badge (🦉, ⚡ 🔧) would otherwise order them by emoji code point
 * @param {string} a
 * @param {string} b
 */
export const byName = (a, b) => {
    /** @param {string} name */
    const words = (name) => name.replace(/^[^\p{L}\p{N}]+/u, '');
    return words(a).localeCompare(words(b));
};

// antenna's address → pid map: the deck finds the focused thread's pid by it
export const PIDS_KEY = 'x-herdr-antenna.pids';

/**
 * the focused thread: its address in herdr's agents, its pid by antenna's map
 * @param {{ address: string, focused?: boolean }[]} agents herdr's `agents()` @param {unknown} pids `shared(PIDS_KEY)`
 */
export function focusedOf(agents, pids) {
    const map = /** @type {Record<string, number> | null} */ (pids);
    const address = agents.find((a) => a.focused)?.address ?? null;
    return {
        address,
        pid: address ? (map?.[address] ?? null) : null,
        pids: map,
    };
}

/** the terminal a thread runs in, by antenna's map; none: it runs outside herdr, or it is gone @param {unknown} pids `shared(PIDS_KEY)` @param {number} pid */
export const addressOf = (pids, pid) =>
    Object.entries(
        /** @type {Record<string, number> | null} */ (pids) ?? {},
    ).find(([, p]) => p === pid)?.[0] ?? null;

/**
 * whether a turn runs in a row's thread, by the one rule of `stateOf`
 * @param {{ activity: import('./thread-facts.js').Activity | null, pid: number }} row
 * @param {{ address: string, status?: string }[]} agents herdr's `agents()` @param {unknown} pids `shared(PIDS_KEY)`
 */
export function isRowMidturn(row, agents, pids) {
    const address = addressOf(pids, row.pid);
    const status = agents.find((a) => a.address === address)?.status;
    return isMidturn(stateOf(row.activity, status));
}

/** cc's status words ranked: blocked threads first, then working, then the rest @type {Record<string, number>} */
const RANK = { blocked: 0, busy: 1, working: 1 };

/**
 * the read's own order, kept for a thread the agents list does not show: blocked, working, then by name
 * @template {{ name: string, status: string }} T @param {T[]} rows @returns {T[]}
 */
export const inReadOrder = (rows) =>
    [...rows].sort(
        (a, b) =>
            (RANK[a.status] ?? 2) - (RANK[b.status] ?? 2) ||
            byName(a.name, b.name),
    );

/**
 * @template {{ pid: number }} T
 * @param {T[]} rows
 * @param {number[] | null | undefined} pids
 * @returns {T[]}
 */
export function inListOrder(rows, pids) {
    if (!Array.isArray(pids)) return rows;
    const at = new Map(pids.map((pid, i) => [pid, i]));
    return [...rows].sort(
        (a, b) =>
            (at.get(a.pid) ?? pids.length) - (at.get(b.pid) ?? pids.length),
    );
}

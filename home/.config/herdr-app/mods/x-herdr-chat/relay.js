// a message between threads: one folded line, «sender → receiver · first words · time», that opens to its whole text

import { rejoin } from './joined.js';

const FIRST_WORDS = 72;

/**
 * a message another thread sent this one, from its transcript entry: Claude Code writes it as a meta user entry when
 * it starts a turn, or as a queued command when it lands mid-turn; both carry the sender in `origin`
 * @param {any} entry
 * @returns {{ kind: 'relay', dir: 'in', from: string, text: string, at: string | null, msgId: string | null } | null}
 */
export function relayIn(entry) {
    const origin = peerOf(entry);
    if (!origin) return null;
    return {
        at: entry.timestamp ?? null,
        dir: 'in',
        from: rejoin(origin.name || 'another thread'),
        kind: 'relay',
        msgId: origin.msg_id ?? null,
        text: origin.body.trim(),
    };
}

/**
 * the peer origin of a message another thread sent, null for any other entry
 * @param {any} entry
 * @returns {{ body: string, name?: string, from?: string, msg_id?: string } | null}
 */
function peerOf(entry) {
    const origin =
        entry?.type === 'attachment' &&
        entry.attachment?.type === 'queued_command'
            ? entry.attachment.origin
            : entry?.type === 'user'
              ? entry.origin
              : null;
    return origin?.kind === 'peer' && typeof origin.body === 'string'
        ? origin
        : null;
}

/**
 * the address a peer's message came from, which a reply to it names as its receiver: `uds:/tmp/cc-socks/<pid>.sock`
 * @param {any} entry
 */
export const peerAddress = (entry) => {
    const from = peerOf(entry)?.from;
    return typeof from === 'string' && from ? from : null;
};

/**
 * a receiver named by its address, read as the name its last message before the send came under: a thread renamed
 * later, or a pid reused, never renames an earlier send; an address no message here came from is «another thread»
 * @param {string} to @param {number} at the send's time, in ms
 * @param {ReadonlyMap<string, readonly { at: number, from: string }[]>} heard each address's messages, oldest first
 */
export function receiverName(to, at, heard) {
    if (!to.startsWith('uds:')) return to;
    const before = (heard.get(to) ?? []).filter((m) => m.at <= at).at(-1);
    return before?.from ?? 'another thread';
}

/**
 * a message this thread sent another, from its `SendMessage` call; a call with no message only asks to hear when a
 * thread goes idle, and is none
 * @param {any} block the assistant entry's tool_use block
 * @returns {{ to: string, text: string, callId: string } | null}
 */
export function relayOut(block) {
    const input = block?.input;
    // a message to one of the thread's own subagents stays a tool call: a relay goes between threads
    if (
        block?.type !== 'tool_use' ||
        block.name !== 'SendMessage' ||
        input?.recipient_kind === 'agent' ||
        typeof block.id !== 'string' ||
        typeof input?.message !== 'string' ||
        !input.message.trim()
    )
        return null;
    return {
        callId: block.id,
        text: input.message.trim(),
        to: rejoin(typeof input.to === 'string' && input.to ? input.to : '?'),
    };
}

/**
 * whether a send arrived, by its tool result: Claude Code answers `success: false` when no thread took it, and an
 * error result when the call itself failed
 * @param {any} result the user entry's tool_result block
 * @param {any} record the entry's `toolUseResult`
 * @returns {'sent' | 'failed'}
 */
export function relaySent(result, record) {
    if (result?.is_error === true || record?.success === false) return 'failed';
    const said = Array.isArray(result?.content)
        ? result.content.map((/** @type {any} */ b) => b?.text ?? '').join('')
        : String(result?.content ?? '');
    return /"success"\s*:\s*false/.test(said) ? 'failed' : 'sent';
}

/**
 * the first words of a message's first line, cut at a word
 * @param {string} text
 */
export function firstWords(text) {
    const first = (text.split('\n').find((l) => l.trim()) ?? '').trim();
    return first.length > FIRST_WORDS
        ? `${first.slice(0, FIRST_WORDS).replace(/\s+\S*$/, '')}…`
        : first;
}

/**
 * the folded line: who to whom, the first words of its first line, the time
 * @param {{ from: string, to: string, text: string, at: string | null }} relay
 * @returns {string}
 */
export function relayLine({ at, from, text, to }) {
    return [`${from} → ${to}`, firstWords(text), clockOf(at)]
        .filter(Boolean)
        .join(' · ');
}

/**
 * an iso timestamp as the local HH:MM, or '' when there is none
 * @param {string | null} at
 */
export function clockOf(at) {
    const d = at ? new Date(at) : null;
    if (!d || Number.isNaN(d.getTime())) return '';
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

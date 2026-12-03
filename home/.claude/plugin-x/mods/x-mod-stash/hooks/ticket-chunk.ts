// a lane's next chunk as its linear ticket says: dispatched, signed or unsigned, read through x and kept a while; the
// parked-lane wake asks it of a chunk near its end

import type { EngineInterface } from 'claude-code';

import { xRead } from './x-cli.ts';

const TICKET_READ_MS = 10 * 60_000;
export type NextChunk = 'dispatched' | 'signed' | 'unsigned' | 'unread';
const ticketReads = new Map<
    string,
    { at: number; chunk: NextChunk; fails: number }
>();
const DISPATCHED = /^[\s>*-]*🚀 dispatched /u;
const TAKEN_BACK = /^[\s>*-]*↩️/u;
// a 🚀 line of the sign block, the last `## signed` heading's, stands until a later ↩️ one takes it back, x's own rule; it
// outranks the label, which a dispatch takes off; a quick ticket has no block, its 🚀 line closes the body
function chunkOf(ticket: { description?: unknown; labels?: unknown }) {
    if (!Array.isArray(ticket.labels)) return 'unread';
    const body = String(ticket.description ?? '').split('\n');
    const from = body.findLastIndex((l) => /^## signed\s*$/u.test(l)) + 1;
    const block = body.slice(from);
    const end = from ? block.findIndex((l) => l.startsWith('## ')) : -1;
    const lines = end < 0 ? block : block.slice(0, end);
    const at = lines.findLastIndex((l) => DISPATCHED.test(l));
    if (at >= 0 && !lines.slice(at).some((l) => TAKEN_BACK.test(l)))
        return 'dispatched';
    return ticket.labels.includes('signed') ? 'signed' : 'unsigned';
}
// a ticket's state through x: a dispatched one is read once in 10 min, any other no older than a poll before it is said, and
// a failed read is tried again at the next poll, «unread» only at the second in a row, 10 min apart at most
export async function nextChunk(
    $: EngineInterface,
    ticket: string,
    now: number,
    isSaid: (chunk: NextChunk) => boolean,
): Promise<NextChunk | undefined> {
    const kept = ticketReads.get(ticket);
    const isKept =
        kept &&
        kept.chunk !== 'unread' &&
        now - kept.at < TICKET_READ_MS &&
        (kept.chunk === 'dispatched' || isSaid(kept.chunk));
    if (isKept) return kept.chunk;
    const read = await xRead($, ['linear', 'read', ticket], 8000);
    const first = (read?.data as { tickets?: object[] } | undefined)
        ?.tickets?.[0];
    const chunk = first ? chunkOf(first) : 'unread';
    const wasFailing = kept && now - kept.at < TICKET_READ_MS ? kept.fails : 0;
    const fails = chunk === 'unread' ? wasFailing + 1 : 0;
    ticketReads.set(ticket, { at: now, chunk, fails });
    if (fails === 1)
        await $.ui.log(
            `x-mod-stash: x linear read ${ticket} failed; tried again at the next poll`,
        );
    return fails === 1 ? undefined : chunk;
}
export const CHUNK_SAYS = {
    signed: 'is signed, not dispatched',
    unread: 'could not be read from linear',
    unsigned: 'is unsigned',
} as const satisfies Record<Exclude<NextChunk, 'dispatched'>, string>;

export function resetTicketChunk() {
    ticketReads.clear();
}

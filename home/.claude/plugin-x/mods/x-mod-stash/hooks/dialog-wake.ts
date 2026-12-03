// 🅿️ the dialog wake (FRM-698, dima's o8): a summoned member or a wing standing on a cc dialog, read from the registry,
// what it asks read from herdr, each dialog due to the clio it wakes once; the turn that says it is parked-wake.ts's

import type { EngineInterface } from 'claude-code';

import { LEDGER_EVERY_MS } from './quiet-books.ts';
import type { Registered } from './roster.ts';
import {
    MAIN_OWNER,
    type ThreadRecord,
    WING_ROLE,
    ownerOf,
} from './session-identity.ts';
import { isTurnBusy } from './turn.ts';

// the roles x summons, never a clio's, crow's or helga's
const MEMBER_ROLES = ['codie', 'designer', 'sixth-sense'] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];
export const isMember = (role: string | undefined): role is MemberRole =>
    MEMBER_ROLES.some((r) => r === role);
export const minutesOf = (ms: number) => Math.round(ms / 60_000);

// a member on a dialog (FRM-698, dima's o8): cc's registry says whether, herdr says what it asks. one unbroken
// stretch of the read is one dialog, kept in the store, so a reload says it no second time
const DIALOG = 'parked-dialog:';
const DIALOG_WAKE_MS = 3 * 60_000;
// cc 2.1.331's own words, as its table reads them
const DIALOGS = {
    'goal proposal': 'permission',
    'input needed': 'question',
    'permission prompt': 'permission',
    'sandbox request': 'permission',
    'worker request': 'permission',
} as const;
// `readAt` and `stamp`, the last poll's read: a stamp that moved while nobody read is another dialog, one moved between two
// polls is cc drawing the same one again
type Dialog = {
    readAt: number;
    saidTo?: string;
    since: number;
    stamp?: number;
};
const DIALOG_GAP_MS = 3 * LEDGER_EVERY_MS;
type DueDialog = { kept: Dialog; key: string; text: string };
type DialogRead = (typeof DIALOGS)[keyof typeof DIALOGS] | 'none' | 'unknown';
const isDialog = (word: string): word is keyof typeof DIALOGS =>
    Object.hasOwn(DIALOGS, word);
function dialogOf({ base, waitingFor = '' }: Registered): DialogRead {
    if (['busy', 'idle', 'shell'].includes(base.status ?? '')) return 'none';
    if (base.status !== 'waiting') return 'unknown';
    // a screen somebody opened by hand, a picker
    if (waitingFor === 'dialog open') return 'none';
    return isDialog(waitingFor) ? DIALOGS[waitingFor] : 'unknown';
}
const HERDR_MS = 4000;
const DIALOG_WORDS = 200;
async function herdrJson($: EngineInterface, args: string[]) {
    const run = await $.process
        .run(['hc', ...args, '--json'], { timeoutMs: HERDR_MS })
        .catch(() => undefined);
    if (run?.exitCode !== 0) return undefined;
    try {
        return JSON.parse(run.stdout) as Record<string, unknown> | null;
    } catch {
        return undefined;
    }
}
type Terminal = {
    foreground?: { pid?: unknown } | null;
    pid?: unknown;
    status?: { msg?: unknown } | null;
};
// what the dialog asks, as herdr's own json prints it; a member outside herdr has no words, a herdr that does not answer
// costs the words and one log line
async function dialogWords($: EngineInterface, name: string, pid: number) {
    const ls = await herdrJson($, ['ls']);
    const terminals = Array.isArray(ls?.terminals)
        ? (ls.terminals as { address?: unknown; status?: unknown }[])
        : undefined;
    let isRead = terminals !== undefined;
    for (const { address, status } of terminals ?? []) {
        if (status !== 'blocked' || typeof address !== 'string') continue;
        const got = (await herdrJson($, ['get', address])) as
            | Terminal
            | undefined;
        if (!got) isRead = false;
        if (got?.pid !== pid && got?.foreground?.pid !== pid) continue;
        const msg = got.status?.msg;
        if (typeof msg === 'string' && msg.trim())
            return msg.replace(/\s+/gu, ' ').trim().slice(0, DIALOG_WORDS);
        isRead = false;
    }
    if (!isRead)
        await $.ui.log(`x-mod-stash: herdr did not say what ${name} is asked`);
    return undefined;
}
// a member, by its word's log line, until the word reads again
const unknownDialogs = new Map<string, string>();
async function logUnknown(
    $: EngineInterface,
    name: string,
    sid: string,
    word: string,
) {
    if (unknownDialogs.get(sid) === word) return;
    unknownDialogs.set(sid, word);
    await $.ui.log(
        `x-mod-stash: ${name} reads «${word}», a status the dialog wake does not know`,
    );
}
// the dialogs due to this clio, past their 3 min and not said to her yet; undefined when her turn runs, so nothing is said
export async function dueDialogs(
    $: EngineInterface,
    {
        now,
        rows,
        self,
        threads,
    }: {
        now: number;
        rows: Registered[];
        self: ThreadRecord;
        threads: ThreadRecord[];
    },
): Promise<DueDialog[] | undefined> {
    const reads = threads
        .filter((t) => isMember(t.role) || t.role === WING_ROLE)
        .flatMap((t) => {
            const row = rows.find(
                (r) => r.isAlive && r.base.sid === t.sessionId,
            );
            return row ? [{ dialog: dialogOf(row), row, t }] : [];
        });
    const runners = new Set(
        reads
            .filter((r) => r.t.role === WING_ROLE)
            .filter((r) => r.dialog === 'none' || r.dialog === 'unknown')
            .map((r) => ownerOf(r.t)),
    );
    const due: DueDialog[] = [];
    for (const { dialog, row, t } of reads) {
        const { name, sid, status, statusSince } = row.base;
        const runner =
            t.role !== WING_ROLE && t.coordinator && runners.has(t.coordinator)
                ? t.coordinator
                : MAIN_OWNER;
        if (runner !== ownerOf(self)) continue;
        if (dialog === 'unknown') {
            const word = [status ?? 'no status', row.waitingFor];
            await logUnknown($, name, sid, word.filter(Boolean).join(' · '));
            continue;
        }
        unknownDialogs.delete(sid);
        const key = DIALOG + sid;
        const was = (await $.store.get(key)) as Dialog | undefined;
        if (dialog === 'none') {
            if (was) await $.store.delete(key);
            continue;
        }
        const isSame =
            was &&
            (statusSince === was.stamp || now - was.readAt < DIALOG_GAP_MS) &&
            (row.startedAt ?? 0) <= was.since;
        const kept: Dialog = {
            ...(isSame ? was : { since: statusSince ?? now }),
            readAt: now,
            stamp: statusSince,
        };
        await $.store.set(key, kept);
        // main is the last to hear: what she was told, no wing is told again
        if ([runner, MAIN_OWNER].includes(kept.saidTo ?? '')) continue;
        if (now - kept.since < DIALOG_WAKE_MS) continue;
        if (await isTurnBusy($)) return undefined;
        const words = await dialogWords($, name, row.pid);
        due.push({
            kept,
            key,
            text: `${name} stands on a ${dialog} dialog ${minutesOf(now - kept.since)} min${words ? `: «${words}»` : ''}`,
        });
    }
    // herdr's answer took its time
    if (!due.length || (await isTurnBusy($))) return undefined;
    return due;
}
// the dialogs one turn of the runner named, each said to her once
export async function dialogsSaid(
    $: EngineInterface,
    due: DueDialog[],
    owner: string,
) {
    for (const { kept, key } of due)
        await $.store.set(key, { ...kept, saidTo: owner } satisfies Dialog);
}

export function resetDialogWake() {
    unknownDialogs.clear();
}

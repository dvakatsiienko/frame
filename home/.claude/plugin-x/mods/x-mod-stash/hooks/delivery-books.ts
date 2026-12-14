// the delivery ledger (FRM-368 part 3): one line per peer message reaching this session, held, logged, passed, or
// delivered when a held one reaches a turn; x reads it with the turn rows to refuse a merge past an unread message

import type { EngineInterface } from 'claude-code';

import { QUIET_LOG_APPEND } from './parse.ts';
import { currentId, homeDir, sessionName } from './session-identity.ts';
import { errorText } from './util.ts';

const LEDGER_DIR = '.claude/shelf/delivery-ledger';
export type LedgerLine = {
    at: number;
    from: string;
    fromSid?: string;
    // a delivered line names the held line it releases by that line's time
    heldAt?: number;
    tag: string;
    verdict: 'delivered' | 'held' | 'logged' | 'passed';
};
async function ledgerFile($: EngineInterface, sid: string) {
    if ((await $.env.get('X_MODS_TEST_CHILD')) === '1')
        return `${await $.env.get('CLAUDE_CODE_PLUGIN_CACHE_DIR')}/delivery-ledger/${sid}.jsonl`;
    return `${await homeDir($)}/${LEDGER_DIR}/${sid}.jsonl`;
}
// a line that cannot be written is said once: a missing held line lets a merge pass the message, so it never stays quiet
export async function ledgerNote(
    $: EngineInterface,
    lines: readonly LedgerLine[],
) {
    if (!lines.length) return;
    try {
        const sid = await currentId($);
        if (!sid) throw new Error('this session has no id');
        // the registry name joins this thread's files across a /clear, which moves it to a new id
        const toName = await sessionName($);
        const r = await $.process.run([
            'sh',
            '-c',
            QUIET_LOG_APPEND,
            'sh',
            await ledgerFile($, sid),
            ...lines.map((l) => JSON.stringify({ ...l, to: sid, toName })),
        ]);
        if (r.exitCode !== 0)
            throw new Error(r.stderr.trim() || 'append failed');
    } catch (err) {
        $.ui.log(
            `x-mod-stash: error: the delivery ledger missed ${lines.length} line(s): ${errorText(err)}`,
        );
    }
}

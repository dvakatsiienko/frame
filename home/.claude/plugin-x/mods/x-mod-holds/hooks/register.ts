import type { Register } from 'claude-code';

import {
    dropFile,
    dropUnlanded,
    guard,
    land,
    markBusy,
    releaseClean,
    settle,
} from './claim.ts';
import { dropAll } from './holds-file.ts';
import { dropPasses, passedNotes } from './pass.ts';
import { readProc } from './paths.ts';
import { pruneHolds } from './release.ts';

// x-mod-holds: no two sessions write the same file. a session's first Edit or Write of a file holds it until the file
// is committed, the session ends or sits idle; another session's edit of it is refused and names the holder, while a
// Bash write runs (FRM-581). a session's holds live in its holds file on the shelf, which x reads.

// a commit run through the shell, `git commit` (past git's own `-C <dir>`, `-c <k=v>` and `--flags`) or `x lane commit`
const COMMIT =
    /\b(?:git(?:\s+(?:-[Cc]\s+\S+|--[a-z][a-z-]*(?:=\S+)?))*|x\s+lane)\s+commit\b/;

export const register: Register = (on) => {
    on('session.start', async ($, e, next) => {
        await readProc($).catch(() =>
            $.ui.log(
                'x-mod-holds: no pid for this session, a dead holder releases only by idle',
            ),
        );
        const sid = await $.session.id().catch(() => undefined);
        if (sid) {
            await pruneHolds($, sid).catch(() => undefined);
        }
        return next(e);
    });

    // a new turn: this session is no longer idle, so its holds keep
    on('prompt.submit', async ($, e, next) => {
        await markBusy($).catch(() => undefined);
        const notes = await passedNotes($).catch(() => [] as string[]);
        const sent = await next(e);
        return !notes.length || sent.drop !== undefined
            ? sent
            : { ...sent, context: [...(sent.context ?? []), ...notes] };
    });

    // a prompt queued behind a turn is submitted then, and that turn's end stamps the session idle: the queued one's own
    // start says it works again
    on('turn.start', async ($, e, next) => {
        // a subagent's run beside an idle main thread is no turn of the session's, as its end is none
        if (!e.agentId) await markBusy($).catch(() => undefined);
        return next(e);
    });

    on('turn.complete', async ($, e, next) => {
        const r = await next(e);
        // a subagent's turn ending is not the session going idle
        if (e.agentId) return r;
        await settle($).catch(() =>
            $.ui.log("x-mod-holds: could not settle this turn's holds"),
        );
        return r;
    });

    on('session.end', async ($, e, next) => {
        await dropAll($, e.sessionId).catch(() => undefined);
        await dropFile($, e.sessionId).catch(() => undefined);
        return next(e);
    });

    // `/clear` and `/resume` leave the conversation: its holds go now
    on('command.run', async ($, e, next) => {
        if (e.command !== 'clear' && e.command !== 'resume') return next(e);
        const left = await $.session.id().catch(() => undefined);
        const r = await next(e);
        if (!left) return r;
        await dropAll($, left).catch(() => undefined);
        await dropFile($, left).catch(() => undefined);
        return r;
    });

    on(
        'tool.call',
        { tool: /^(Edit|Write|NotebookEdit)$/ },
        async ($, e, next) => {
            const g = await guard(
                $,
                'notebook_path' in e
                    ? e.notebook_path
                    : 'file_path' in e
                      ? e.file_path
                      : undefined,
            );
            if (g.deny) return { deny: g.deny };
            const r = await next(e);
            // a hook beneath refused the edit or the tool errored: no write came, so the hold this call took would only
            // block a rival, unlanded and never released, until its holder idles 30 min
            if (g.key && (r.deny !== undefined || r.isError))
                await dropUnlanded($, g.key).catch(() => undefined);
            else if (g.key) await land($, g.key).catch(() => undefined);
            return r;
        },
    );

    // a commit made through Bash releases its clean files now, not at the turn's end
    on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
        const command = 'command' in e ? e.command : undefined;
        const r = await next(e);
        if (typeof command === 'string' && COMMIT.test(command)) {
            const sid = await $.session.id();
            await dropPasses($, sid).catch(() => undefined);
            await releaseClean($, sid).catch(() =>
                $.ui.log('x-mod-holds: could not release after a commit'),
            );
        }
        return r;
    });
};

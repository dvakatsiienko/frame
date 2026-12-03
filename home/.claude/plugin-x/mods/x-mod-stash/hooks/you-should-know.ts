import type { EngineInterface } from 'claude-code';

import { currentId, homeDir, identity } from './session-identity.ts';
import { writeWhole } from './util.ts';

// cc's builtin «you should know» note (FRM-717) lands only in its own store, never the transcript, one view a session that
// the next replaces: each offered view is copied to `~/.claude/shelf/you-should-know/<sid>.jsonl`, one line a note, which
// herdr reads; the file goes at the conversation's end
const STORE_PREFIX = 'cc-plugin-you-should-know_builtin-';
const notesDir = (home: string) => `${home}/.claude/shelf/you-should-know`;
const notesFile = (home: string, sid: string) =>
    `${notesDir(home)}/${sid}.jsonl`;

export type YouShouldKnowNote = {
    explanation: string;
    line: string;
    shownAt: number;
    tag: string;
};

// the store's offered view for one session, as the builtin writes it: `sessions[]` by `id`, a `view` of kind «offer»
export function offeredNoteOf(
    store: unknown,
    sid: string,
): YouShouldKnowNote | undefined {
    const sessions = (store as { sessions?: unknown })?.sessions;
    if (!Array.isArray(sessions)) return undefined;
    const row = sessions.find((s) => (s as { id?: unknown })?.id === sid) as
        | { tag?: unknown; view?: Record<string, unknown> }
        | undefined;
    const view = row?.view;
    if (
        view?.kind !== 'offer' ||
        typeof view.line !== 'string' ||
        typeof view.shownAt !== 'number'
    )
        return undefined;
    return {
        explanation:
            typeof view.explanation === 'string' ? view.explanation : '',
        line: view.line,
        shownAt: view.shownAt,
        tag: typeof row?.tag === 'string' ? row.tag : '',
    };
}

// a note already copied keeps its line: the store keeps showing the same view until the next replaces it; a line that
// does not parse is passed over, so one bad line never stops every later note
export function notesAfter(kept: string, note: YouShouldKnowNote) {
    const shownAtOf = (l: string) => {
        try {
            return (JSON.parse(l) as { shownAt?: unknown } | null)?.shownAt;
        } catch {
            return undefined;
        }
    };
    const isKept = kept.split('\n').some((l) => shownAtOf(l) === note.shownAt);
    if (isKept) return undefined;
    const { explanation, line, shownAt, tag } = note;
    return `${kept}${JSON.stringify({ explanation, line, shownAt, tag })}\n`;
}

export async function copyYouShouldKnow($: EngineInterface) {
    const home = await homeDir($);
    const sid = await currentId($);
    if (!home || !sid) return;
    const dir = `${home}/.claude/plugins/store`;
    const store = (await $.fs.list(dir).catch(() => [])).find((f) =>
        f.name.startsWith(STORE_PREFIX),
    );
    if (!store) return;
    const note = offeredNoteOf(
        JSON.parse(await $.fs.read(`${dir}/${store.name}`)),
        sid,
    );
    if (!note) return;
    const after = notesAfter(
        await $.fs.read(notesFile(home, sid)).catch(() => ''),
        note,
    );
    if (!after) return;
    await $.process.run(['mkdir', '-p', notesDir(home)]);
    await writeWhole($, identity.proc?.pid ?? 0, notesFile(home, sid), after);
}

export async function forgetYouShouldKnow($: EngineInterface, sid: string) {
    const home = await homeDir($).catch(() => undefined);
    if (!home) return;
    await $.process.run(['rm', '-f', notesFile(home, sid)]);
}

// cc's «You should know» notes (FRM-717): its builtin plugin shows each above the prompt and keeps it only in its own
// store, never in the transcript; x-mod-stash copies each into `<SIDE_NOTES_DIR>/<sid>.jsonl`, one `{tag, line,
// explanation, shownAt}` a line, and the chat draws each under the reply it followed, read by time: a note carries no
// message id, and it shows a few seconds after its reply's last line (the probe, `~/.local/state/looks/FRM-717/probe.log`)

export const SIDE_NOTES_DIR = '.claude/shelf/you-should-know';

/** @typedef {import('./row-model.js').Row} Row */
/** @typedef {{ tag: string, line: string, explanation: string, shownAt: number }} SideNote */

const SIDE_ROW = /#side-(\d+)$/;

/** the moment a note showed, by its row's id; null for any other row @param {string} id */
export const sideNoteAt = (id) => {
    const at = SIDE_ROW.exec(id)?.[1];
    return at ? Number(at) : null;
};

/**
 * the record's notes, each once by when it showed: a line missing its words or its time, or no json, is dropped
 * @param {string | null} text
 * @returns {SideNote[]}
 */
export function sideNotesOf(text) {
    /** @type {Map<number, SideNote>} */
    const byTime = new Map();
    for (const line of (text ?? '').split('\n')) {
        try {
            const n = JSON.parse(line);
            const shownAt = new Date(n?.shownAt).getTime();
            if (typeof n?.line !== 'string' || !n.line.trim()) continue;
            if (Number.isNaN(shownAt)) continue;
            byTime.set(shownAt, {
                explanation:
                    typeof n.explanation === 'string' ? n.explanation : '',
                line: n.line.trim(),
                shownAt,
                tag: typeof n.tag === 'string' && n.tag ? n.tag : 'Heads up',
            });
        } catch {}
    }
    return [...byTime.values()].sort((a, b) => a.shownAt - b.shownAt);
}

/**
 * each note by the reply it followed: the last reply written before it showed. a note older than every reply loaded
 * belongs to a page not read yet and stands nowhere
 * @param {readonly Row[]} rows
 * @param {readonly SideNote[]} notes
 * @returns {Map<string, SideNote[]>}
 */
export function sideNotesByRow(rows, notes) {
    /** @type {Map<string, SideNote[]>} */
    const under = new Map();
    if (!notes.length) return under;
    const replies = rows.flatMap((row) => {
        const at = row.kind === 'reply' && row.at ? Date.parse(row.at) : NaN;
        return Number.isNaN(at) ? [] : [{ at, id: row.id }];
    });
    for (const note of notes) {
        let reply = null;
        for (const r of replies) if (r.at <= note.shownAt) reply = r;
        if (reply) under.set(reply.id, [...(under.get(reply.id) ?? []), note]);
    }
    return under;
}

/**
 * a note's row under its reply: folded, its tag and line; open, the line and its explanation as markdown
 * @param {Row} reply @param {SideNote} note @param {boolean} isOpen
 * @returns {Row}
 */
export const sideNoteRow = (reply, note, isOpen) => ({
    at: new Date(note.shownAt).toISOString(),
    delivery: null,
    files: [],
    id: `${reply.id}#side-${note.shownAt}`,
    isTurnStart: false,
    isWaiting: false,
    kind: 'side',
    look: isOpen ? undefined : 'fold',
    pictures: [],
    replyId: null,
    side: { tag: note.tag },
    text: isOpen
        ? [`**${note.tag}** · ${note.line}`, note.explanation]
              .filter(Boolean)
              .join('\n\n')
        : note.line,
    tools: [],
    version: isOpen ? 2 : 1,
});

// dima's own messages in a session's transcript (FRM-582), pure: the ones an agent's reaction may land on, each by the
// entry's `uuid`, the id herdr stamps on his bubble (x-herdr-chat row-model.js), read since the last compact boundary
// so a match never hangs on the thread's length

import { isAnnotation } from './orbit.ts';
import { EMOJI, HERDR_WORDS_TAIL } from './quiet.ts';
import { isHcLine } from './script-line.ts';

export type HisMessage = { id: string; text: string };

// his herdr words that joined a turn, read as herdr reads them back (x-herdr-chat joins.js `joinedTexts`): each quoted
// line under the head is a message of his, `<uuid>#<n>` past the first; a grade's line is counted but never his words.
// any emoji may open the head, so a line already written is found after a swap in the store, and so does the «?» of a
// store that did not read
const GRADE_LEAD = '🎚️ grade: ';
const JOINED_HEAD = new RegExp(
    `^(?:${EMOJI}|\\?)+ dima wrote (?:this|these \\d+, in order,) ${HERDR_WORDS_TAIL}\\n`,
    'u',
);

// a hook's text, a cross-session message, a command's caveat or an interrupt: never words he typed (row-model.js's
// NOT_HIS_WORDS); a slash command is read back as he typed it first
const NOT_HIS = /^\s*(?:<(?!pasted_content\b)[\w-]+>|\[Request interrupted)/;
const COMMAND = /^<command-(?:message|name)>/;

const typed = (text: string) => {
    if (!COMMAND.test(text)) return text;
    const name = /<command-name>([^<]*)<\/command-name>/.exec(text)?.[1];
    if (!name) return text;
    const args = /<command-args>([\s\S]*?)<\/command-args>/.exec(text)?.[1];
    return `${name} ${args ?? ''}`.trim();
};
// the content as written: the string itself, or its first text block; a tool result has none
const saidIn = (content: unknown) => {
    if (typeof content === 'string') return content;
    if (!Array.isArray(content)) return '';
    const block: unknown = content.find(
        (b: unknown) =>
            typeof b === 'object' &&
            b !== null &&
            (b as { type?: unknown }).type === 'text',
    );
    const text = (block as { text?: unknown } | undefined)?.text;
    return typeof text === 'string' ? text : '';
};

function hisOf(entry: Record<string, unknown>): HisMessage[] {
    if (typeof entry.uuid !== 'string') return [];
    if (entry.isSidechain || entry.isMeta || entry.isCompactSummary) return [];
    if (entry.type === 'attachment')
        return attached(entry.uuid, entry.attachment);
    if (entry.type !== 'user') return [];
    // a tool's answer, even one carrying a text block beside it
    if (entry.toolUseResult !== undefined) return [];
    // a prompt a plugin, a peer or a task notice sent: Claude Code names who sent it, and only his is human
    const origin = entry.origin as { kind?: unknown } | undefined;
    if (origin && origin.kind !== 'human' && !isSentAsHis(origin)) return [];
    const said = typed(
        saidIn((entry.message as { content?: unknown } | undefined)?.content),
    );
    if (!said.trim() || NOT_HIS.test(said) || isHcLine(said)) return [];
    // a note alone is no message he typed; one folded on top of his prompt, a blank line between, leaves the prompt his
    if (isAnnotation(said) && !said.includes('\n\n')) return [];
    return [{ id: entry.uuid, text: said }];
}

// a waiting message of his this mod sent into a turn as his own prompt (FRM-764): the engine names the mod, and `asUser`
export function isSentAsHis(origin: unknown) {
    const o = (origin ?? {}) as Record<string, unknown>;
    return o.kind === 'plugin' && o.name === 'x-mod-stash' && o.asUser === true;
}

// the transcript lines this mod's sends left, `$1` home, `$2` session id; no transcript yet prints nothing
export const SENT_LINES = [
    'f=$(ls -t "$1"/.claude/projects/*/"$2".jsonl 2>/dev/null | head -n 1)',
    '[ -n "$f" ] || exit 0',
    'grep -F \'"asUser":true\' "$f" | grep -F \'"name":"x-mod-stash"\' || true',
].join('\n');
// each message this mod sent as his that a turn took, by its words and its time: a row's time is when the queue got it
export function sentAsHis(transcript: string) {
    return transcript.split('\n').flatMap((line) => {
        let entry: Record<string, unknown> | null;
        try {
            entry = JSON.parse(line) as Record<string, unknown> | null;
        } catch {
            return [];
        }
        if (!entry || entry.isSidechain) return [];
        const a = entry.attachment as Record<string, unknown> | undefined;
        const isQueued =
            entry.type === 'attachment' && a?.type === 'queued_command';
        if (!isQueued && entry.type !== 'user') return [];
        if (!isSentAsHis(isQueued ? a?.origin : entry.origin)) return [];
        const content = isQueued
            ? a?.prompt
            : (entry.message as { content?: unknown } | undefined)?.content;
        const at = Date.parse(String(entry.timestamp));
        return [{ at, text: saidIn(content).trim() }];
    });
}

function attached(id: string, attachment: unknown): HisMessage[] {
    if (typeof attachment !== 'object' || attachment === null) return [];
    const a = attachment as {
        content?: unknown;
        origin?: { kind?: unknown };
        prompt?: unknown;
        type?: unknown;
    };
    // a prompt he sent while a turn ran: Claude Code writes it as a queued command, never a user line; a peer's
    // message or a task notice queued the same way is not his
    if (a.type === 'queued_command') {
        const said = saidIn(a.prompt);
        const isHis =
            (a.origin?.kind === 'human' && !isHcLine(said)) ||
            (isSentAsHis(a.origin) && !isAnnotation(said));
        return isHis && said.trim() ? [{ id, text: said }] : [];
    }
    if (a.type !== 'hook_additional_context' || !Array.isArray(a.content))
        return [];
    const joined = a.content.flatMap((line: unknown) => {
        if (typeof line !== 'string') return [];
        if (line.startsWith(GRADE_LEAD)) return [undefined];
        if (!JOINED_HEAD.test(line)) return [];
        return line
            .replace(JOINED_HEAD, '')
            .replace(/^«/, '')
            .replace(/»$/, '')
            .split('»\n«');
    });
    // his note on words he selected keeps its place in the count, yet a reaction lands only on a message he typed (dima,
    // 3 Dec 18:47: «reactions on his own new messages, not on annotations»)
    return joined.flatMap((text, n) =>
        text === undefined || isAnnotation(text)
            ? []
            : [{ id: n ? `${id}#${n}` : id, text }],
    );
}

// the one assistant entry a yes lands on (FRM-742), printed by its uuid: `$1` home, `$2` session id, `$3` the uuid, matched
// as a plain string; the line stays a line, never the whole transcript
export const AGENT_LINE = [
    'f=$(ls -t "$1"/.claude/projects/*/"$2".jsonl 2>/dev/null | head -n 1)',
    '[ -n "$f" ] || exit 0',
    'grep -F "\\"uuid\\":\\"$3\\"" "$f" | grep \'"type":"assistant"\' | head -n 1',
].join('\n');
// the words of that entry: its text blocks in order; a thought, a tool call or a sidechain entry has none, and so has a line
// whose own uuid is not the one asked for (a nested mention matches the shell's plain-string search)
export function agentText(line: string, uuid: string) {
    let entry: unknown;
    try {
        entry = JSON.parse(line);
    } catch {
        return '';
    }
    const e = (entry ?? {}) as Record<string, unknown>;
    const content = (e.message as { content?: unknown } | undefined)?.content;
    if (
        e.type !== 'assistant' ||
        e.uuid !== uuid ||
        e.isSidechain ||
        !Array.isArray(content)
    )
        return '';
    return content
        .flatMap((b: unknown) => {
            const block = (b ?? {}) as { text?: unknown; type?: unknown };
            return block.type === 'text' && typeof block.text === 'string'
                ? [block.text]
                : [];
        })
        .join('\n');
}

// his messages in order, from the transcript's text; an entry of any other kind is read past
export function hisMessages(transcript: string) {
    const his: HisMessage[] = [];
    for (const line of transcript.split('\n')) {
        let entry: unknown;
        try {
            entry = JSON.parse(line);
        } catch {
            continue;
        }
        if (typeof entry !== 'object' || entry === null) continue;
        const e = entry as Record<string, unknown>;
        if (e.type === 'system' && e.subtype === 'compact_boundary') {
            his.length = 0;
            continue;
        }
        his.push(...hisOf(e));
    }
    return his;
}

// dima's own messages in a session's transcript (FRM-582), pure: the ones an agent's reaction may land on, each by the
// entry's `uuid`, the id herdr stamps on his bubble (x-herdr-chat row-model.js), read since the last compact boundary
// so a match never hangs on the thread's length

export type HisMessage = { id: string; text: string };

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

function hisOf(entry: Record<string, unknown>): HisMessage | undefined {
    if (entry.type !== 'user' || typeof entry.uuid !== 'string') return;
    if (entry.isSidechain || entry.isMeta || entry.isCompactSummary) return;
    // a tool's answer, even one carrying a text block beside it
    if (entry.toolUseResult !== undefined) return;
    // a prompt a plugin, a peer or a task notice sent: Claude Code names who sent it, and only his is human
    const origin = entry.origin as { kind?: unknown } | undefined;
    if (origin && origin.kind !== 'human') return;
    const said = typed(
        saidIn((entry.message as { content?: unknown } | undefined)?.content),
    );
    if (!said.trim() || NOT_HIS.test(said)) return;
    return { id: entry.uuid, text: said };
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
        const m = hisOf(e);
        if (m) his.push(m);
    }
    return his;
}

// the `Agent: <role> · <model>` trailer, derived from the session registry name and the transcript's model id
// the desktop names a fork «<parent> (fork)», a wing renames itself «🦉🪽 clio: wing <N>», its old shape «<parent> (side)»; none commits as the parent
export function roleFor(sessionName: string): string {
    if (sessionName.startsWith('🦉🪽')) {
        const number = /wing (\d+)/.exec(sessionName)?.[1];
        return number ? `clio-wing-${number}` : 'clio-wing';
    }
    const parent = sessionName.match(
        /^(.*?)\s*\((?:fork|side)[^)]*\)\s*$/,
    )?.[1];
    if (parent !== undefined) return `${roleFor(parent)}-side`;
    const glyph = ROLES.find(([mark]) => sessionName.includes(mark));
    if (glyph) return glyph[1];
    return (
        sessionName
            .replace(/[^\p{L}\p{N}\s:-]/gu, '')
            .trim()
            .split(/\s+/)[0] || 'agent'
    );
}

export function modelFor(modelId: string) {
    const [, family, major, minor] =
        modelId.match(/^claude-([a-z]+)-(\d+)(?:-(\d+))?/) ?? [];
    if (!family) return modelId;
    const name = family.charAt(0).toUpperCase() + family.slice(1);
    return `Claude ${name} ${minor ? `${major}.${minor}` : major}`;
}

// the name the session's thread record draws for its role: x moves it at a seat switch, while the registry's live name
// lags until a rename lands; a title keeps the role's own name beside it (`roleName`); no record, or a store that does
// not parse, keeps the live name
export function seatName(records: string, sessionId: string, liveName: string) {
    try {
        const { threads } = JSON.parse(records) as {
            threads?: {
                display?: unknown;
                roleName?: unknown;
                sessionId?: unknown;
            }[];
        };
        const record = threads?.find((t) => t.sessionId === sessionId);
        const name = record?.roleName ?? record?.display;
        if (typeof name === 'string' && name) return name;
    } catch {}
    return liveName;
}

export function trailerAdd(message: string, role: string, model: string) {
    if (/^Agent:/m.test(message)) return message;
    return `${message.replace(/\s*$/, '')}\n\nAgent: ${role} · ${model}\n`;
}

/* Helpers */
const ROLES = [
    ['🦉', 'clio'],
    ['🔧', 'codie'],
    ['🔎', 'sixth-sense'],
    ['🎀', 'helga'],
    ['🎨', 'designer'],
    ['🐦‍⬛', 'crow'],
    ['☁️', 'cloud'],
] as const;

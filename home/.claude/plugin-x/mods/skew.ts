// pnpm mods:skew — every event a mod hooks, checked against each engine a live session runs: an engine refuses a whole
// module that hooks an event it does not know, so one new event blanks the mod in every session one engine behind
// (claude-code#91870, 10-16: `prompt.change` from 2.1.300 refused a statusline mod on 2.1.296 and 2.1.299)
// an engine's events come from the types it wrote (its first line names the version), cached per version under
// $X_STATE/mods-events (else ~/.local/state/x) so a list outlives the tmp dir; a live engine with no list is unchecked,
// said out loud
import { execFile } from 'node:child_process';
import {
    existsSync,
    mkdirSync,
    readFileSync,
    readdirSync,
    writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

// every dotted key the engine declares as an event: a superset is safe, since a name it misses would only red a mod
export function eventsOf(types: string) {
    const engine = [
        ...types.matchAll(/^\s+'([a-zA-Z]+(?:\.[a-zA-Z]+)+)'\??:/gm),
    ].map((m) => m[1] as string);
    // a classic event is `classic.<hook_event_name>`, built by a mapped type rather than spelled as a key
    const classic = [...types.matchAll(/hook_event_name: '([A-Za-z]+)'/g)].map(
        (m) => `classic.${m[1]}`,
    );
    return new Set([...engine, ...classic]);
}

export const versionOf = (types: string) =>
    types.match(/^\/\/ Written by Claude Code (\d+\.\d+\.\d+)\./)?.[1];

// `claude plugin validate` prints «<module> hooks: a, b{door=x}, c (default matcher key: k)»; neither the matcher in
// braces nor the note in parens (cc 2.1.323) is the event
export function hookedEvents(validate: string) {
    const out = new Set<string>();
    for (const m of validate.matchAll(/❯ \S+ hooks: (.+)$/gm))
        for (const part of (m[1] as string).split(/,\s*(?![^{]*\})(?![^(]*\))/))
            out.add(
                part
                    .replace(/\s*\(.*\)$/, '')
                    .replace(/\{.*\}$/, '')
                    .trim(),
            );
    return out;
}

// every mod's validate runs at once (one claude start each, ~2 s), the result keeps the mods' order; a failed validate reads no events
export async function hookedByMod(
    mods: string[],
    validate: (mod: string) => Promise<{ isOk: boolean; text: string }>,
) {
    const results = await Promise.all(mods.map(validate));
    const hooked: Record<string, Set<string>> = {};
    for (const [i, mod] of mods.entries()) {
        const result = results[i];
        hooked[mod] = result?.isOk
            ? hookedEvents(result.text)
            : new Set<string>();
    }
    return hooked;
}

const semver = (v: string) => v.split('.').map(Number);
export const byVersion = (a: string, b: string) => {
    const [x, y] = [semver(a), semver(b)];
    for (let i = 0; i < 3; i++)
        if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
    return 0;
};

// the terminal's cc starts every new session (herdr, rex, a `--bg` member), so a mod must fit it whether or not a session
// runs it now; `claude --version` prints «2.1.339 (Claude Code)»
export const cliVersionOf = (printed: string) =>
    printed.match(/^(\d+\.\d+\.\d+) \(Claude Code\)/)?.[1];

export function terminalOf(isOk: boolean, printed: string): Terminal {
    if (!isOk)
        return {
            error: `claude --version failed: ${printed.trim() || 'no output'}`,
        };
    const version = cliVersionOf(printed);
    return version
        ? { version }
        : { error: `claude --version printed no version: ${printed.trim()}` };
}

// the oldest checked engine that knows every event a mod hooks
export const floorOf = (
    events: Set<string>,
    engines: Record<string, Set<string> | undefined>,
) =>
    Object.keys(engines)
        .filter((v) => [...events].every((e) => engines[v]?.has(e)))
        .sort(byVersion)[0];

export function verdict(
    hooked: Record<string, Set<string>>,
    engines: Record<string, Set<string> | undefined>,
    terminal?: Terminal,
) {
    const lines: string[] = [];
    let isRed = false;
    const versions = Object.keys(engines).sort(byVersion);
    const checked = versions.filter((v) => engines[v]);
    // a validate that failed or changed its output parses to no event, which would fit every engine
    for (const [mod, events] of Object.entries(hooked))
        if (events.size === 0) {
            isRed = true;
            lines.push(
                `mods:skew: ${mod}: claude plugin validate named no hooked event, so nothing was checked`,
            );
        }
    if (terminal && 'error' in terminal) {
        isRed = true;
        lines.push(`mods:skew: ${terminal.error}, the terminal cc is unnamed`);
    } else if (terminal) {
        lines.push(`mods:skew: the terminal runs cc ${terminal.version}`);
        if (engines[terminal.version]) {
            const floors = Object.values(hooked)
                .map((events) => floorOf(events, engines))
                .filter((f): f is string => !!f)
                .sort(byVersion);
            const top = floors.at(-1);
            if (top) lines.push(`mods:skew: the mods need cc ${top} or newer`);
            for (const [mod, events] of Object.entries(hooked)) {
                const floor = floorOf(events, engines);
                if (floor && byVersion(floor, terminal.version) > 0) {
                    isRed = true;
                    lines.push(
                        `mods:skew: ${mod} needs cc ${floor} or newer, the terminal runs ${terminal.version}`,
                    );
                }
            }
        } else {
            isRed = true;
            lines.push(
                `mods:skew: the terminal cc ${terminal.version} has no types on disk, unchecked: open a session on it once`,
            );
        }
    }
    for (const v of checked)
        for (const [mod, events] of Object.entries(hooked)) {
            const unknown = [...events].filter((e) => !engines[v]?.has(e));
            if (unknown.length) {
                isRed = true;
                lines.push(
                    `mods:skew: ${mod} hooks ${unknown.join(', ')}, unknown to ${v}: a session on ${v} refuses the whole mod`,
                );
            }
        }
    const unchecked = versions.filter((v) => !engines[v]);
    const tail = unchecked.length
        ? ` — unchecked, no types on disk: ${unchecked.join(', ')}`
        : '';
    if (!checked.length) isRed = true;
    lines.push(
        isRed
            ? `mods:skew: red${checked.length ? '' : ', no live engine checked'}${tail}`
            : `mods:skew: ${Object.keys(hooked).length} mods fit ${checked.join(', ')}${tail}`,
    );
    return { isRed, lines };
}

if (import.meta.main) {
    const root = import.meta.dirname;
    const home = homedir();
    const cache = join(
        process.env.X_STATE || join(home, '.local/state/x'),
        'mods-events',
    );
    mkdirSync(cache, { recursive: true });
    const tmp = join(
        '/private/tmp',
        `claude-${process.getuid?.()}`,
        'bundled-skills',
    );
    // the engine writes types beside the live mods; the commit hook runs this from a copy that holds none
    const liveMods = join(home, 'frame/home/.claude/plugin-x/mods');
    const typeFiles = [
        ...[root, liveMods].flatMap((dir) =>
            existsSync(dir)
                ? readdirSync(dir).map((m) =>
                      join(
                          dir,
                          m,
                          '.claude-plugin/types/claude-code/index.d.ts',
                      ),
                  )
                : [],
        ),
        ...(existsSync(tmp)
            ? readdirSync(tmp).flatMap((v) =>
                  readdirSync(join(tmp, v)).map((h) =>
                      join(
                          tmp,
                          v,
                          h,
                          'plugin-authoring/types/claude-code.d.ts',
                      ),
                  ),
              )
            : []),
    ].filter((f) => existsSync(f));
    for (const f of typeFiles) {
        const text = readFileSync(f, 'utf8');
        const v = versionOf(text);
        if (v)
            writeFileSync(
                join(cache, `${v}.json`),
                JSON.stringify([...eventsOf(text)].sort()),
            );
    }
    const sessions = join(home, '.claude/sessions');
    const live = new Set(
        readdirSync(sessions)
            .filter((f) => f.endsWith('.json'))
            .map((f) => {
                try {
                    return JSON.parse(readFileSync(join(sessions, f), 'utf8'))
                        .version as string | undefined;
                } catch {
                    return undefined;
                }
            })
            .filter((v): v is string => !!v),
    );
    const engines: Record<string, Set<string> | undefined> = {};
    const printed = await new Promise<{ isOk: boolean; text: string }>((done) =>
        execFile(
            'claude',
            ['--version'],
            { encoding: 'utf8' },
            (err, stdout, stderr) =>
                done({ isOk: !err, text: `${stdout}${stderr}` }),
        ),
    );
    const terminal = terminalOf(printed.isOk, printed.text);
    if ('version' in terminal) live.add(terminal.version);
    for (const v of live) {
        const f = join(cache, `${v}.json`);
        engines[v] = existsSync(f)
            ? new Set(JSON.parse(readFileSync(f, 'utf8')) as string[])
            : undefined;
    }
    const mods = readdirSync(root)
        .sort()
        .filter((mod) =>
            existsSync(join(root, mod, '.claude-plugin/plugin.json')),
        );
    const hooked = await hookedByMod(
        mods,
        (mod) =>
            new Promise((done) =>
                execFile(
                    'claude',
                    ['plugin', 'validate', join(root, mod)],
                    { encoding: 'utf8' },
                    (err, stdout, stderr) =>
                        done({ isOk: !err, text: `${stdout}${stderr}` }),
                ),
            ),
    );
    const { isRed, lines } = verdict(hooked, engines, terminal);
    console.log(lines.join('\n'));
    process.exit(isRed ? 1 : 0);
}

/* Types */

type Terminal = { version: string } | { error: string };

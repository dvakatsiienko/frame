// uxhunter's PreToolUse hook (its card's frontmatter): the card may run the app and read its own shots, never the code; a mac app only when its spawner named it in app.json
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

export const shotsDir = path.join(homedir(), 'frame/.scratch/uxhunter/shots');

// the spawner writes { pid, window_id } of the one window the hunt may touch; no file, no mac app
const appFile = path.join(homedir(), 'frame/.scratch/uxhunter/app.json');

export type App = { pid: number; window_id: number };

const cuaTools = ['get_window_state', 'click', 'hover', 'scroll', 'type_text', 'press_key'];

const cuaArguments = new Set(
    'pid window_id session query include_screenshot max_elements tree_format since element_token x y button count text key modifiers direction amount by'.split(
        ' ',
    ),
);

function cuaVerdict(command: string, shots: string, app?: App) {
    const call = /^\S*\/cua\.sh\s+([a-z_]+)\s+'(\{[^']*\})'(?:\s+--screenshot-out-file\s+(\S+))?$/.exec(command);
    if (!call) return "uxhunter calls Cua as cua.sh <tool> '<json>' [--screenshot-out-file <path>]";
    const [, tool, json, shot] = call;
    if (!cuaTools.includes(tool)) return `uxhunter only looks and presses, no ${tool}`;
    if (!app) return 'no mac app was named for this hunt';
    let args: Record<string, unknown>;
    try {
        args = JSON.parse(json) as Record<string, unknown>;
    } catch {
        return 'the Cua arguments are not json';
    }
    if (args.pid !== app.pid || args.window_id !== app.window_id)
        return `uxhunter touches only the window it was given: pid ${app.pid}, window_id ${app.window_id}`;
    const unknown = Object.keys(args).find((name) => !cuaArguments.has(name));
    if (unknown) return `uxhunter has no «${unknown}»: ${[...cuaArguments].join(', ')}`;
    if (/cmd|command|meta|ctrl|control|alt|option|fn/i.test(JSON.stringify([args.key, args.modifiers])))
        return 'uxhunter presses plain keys, shift at most';
    if (shot && !path.resolve(shot.replace(/^~(?=\/)/, homedir())).startsWith(`${shots}${path.sep}`))
        return `uxhunter saves shots only under ${shots}`;
    return undefined;
}

const sourceHints = [
    'file:',
    'view-source:',
    '--allow-file-access',
    '.map',
    '/src/',
    '/@fs/',
    '/@vite/',
    '/node_modules/',
];

export function verdict(
    tool: string,
    input: { command?: string; file_path?: string },
    shots = shotsDir,
    app?: App,
) {
    if (tool === 'Read') {
        const target = path.resolve(input.file_path ?? '');
        return target.startsWith(`${shots}${path.sep}`)
            ? undefined
            : `uxhunter reads only its own screenshots, under ${shots}`;
    }
    if (tool !== 'Bash') return `uxhunter has no ${tool}: it only runs the app`;
    const command = (input.command ?? '').trim();
    if (/[;&|`$<>\n]/.test(command))
        return 'uxhunter runs one call at a time, no chaining or redirection';
    if (/^x(\s|$)/.test(command)) {
        const isHelpRead =
            /^x(\s+[a-z-]+)?$/.test(command) ||
            /^x\s+schema(\s+[a-z-]+)?$/.test(command) ||
            /^x(\s+[a-z-]+){1,3}\s+--help$/.test(command);
        return isHelpRead
            ? undefined
            : 'uxhunter reads the x cli only through bare x, x <family>, x schema or --help';
    }
    if (/^\S*\/cua\.sh\s/.test(command)) return cuaVerdict(command, shots, app);
    if (!/^agent-browser\s/.test(command))
        return 'uxhunter runs only agent-browser, cua.sh or the x cli help';
    if (/\seval\s/.test(` ${command} `))
        return 'uxhunter never runs page javascript (eval)';
    const lowered = command.toLowerCase();
    const hint = sourceHints.find((h) => lowered.includes(h));
    if (hint) return `uxhunter never opens source: «${hint}»`;
    for (const [url] of command.matchAll(/[a-z][a-z0-9+.-]*:\/\/\S+/gi)) {
        const host = URL.parse(url)?.hostname;
        if (host !== 'localhost' && host !== '127.0.0.1')
            return `uxhunter opens only the local build, not ${url}`;
    }
    return undefined;
}

if (import.meta.main) {
    const { tool_name: tool, tool_input: input } = JSON.parse(
        readFileSync(0, 'utf8'),
    ) as { tool_name: string; tool_input: { command?: string; file_path?: string } };
    const reason = verdict(
        tool,
        input,
        shotsDir,
        existsSync(appFile) ? (JSON.parse(readFileSync(appFile, 'utf8')) as App) : undefined,
    );
    if (reason) {
        console.log(
            JSON.stringify({
                hookSpecificOutput: {
                    hookEventName: 'PreToolUse',
                    permissionDecision: 'deny',
                    permissionDecisionReason: reason,
                },
            }),
        );
    }
}

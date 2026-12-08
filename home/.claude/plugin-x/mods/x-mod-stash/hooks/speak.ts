import type { EngineInterface } from 'claude-code';

import { homeDir } from './session-identity.ts';

// x-speak from the board: the play state its 🔊 ⏯️ ⏹️ buttons draw, kept in `$.state` speaking, and the one door to its
// control socket

// speak's play state, the file its daemon rewrites whole at every change of the pair (FRM-734): reading and not paused
// draws ⏸️ on every play button, else ▶️ (dima, 15:51); no file or a broken one reads as quiet. a read spawns nothing
const SPEAKING = { key: 'speaking', plugin: 'x-mod-stash' } as const;
async function playState($: EngineInterface) {
    const raw = await $.fs
        .read(`${await homeDir($)}/.local/share/x-speak/state.json`)
        .catch(() => undefined);
    try {
        const v = JSON.parse(raw ?? '{}') as {
            speaking?: unknown;
            paused?: unknown;
        };
        return { isPaused: v.paused === true, isSpeaking: v.speaking === true };
    } catch {
        return { isPaused: false, isSpeaking: false };
    }
}
export async function refreshSpeaking($: EngineInterface) {
    const { isPaused, isSpeaking } = await playState($);
    const isPlaying = isSpeaking && !isPaused;
    if ((await $.state.get(SPEAKING)).value !== isPlaying)
        await $.state.set(SPEAKING, isPlaying).catch(() => undefined);
}

// one json line to x-speak's control socket; the text rides argv, never the shell's words
async function speak($: EngineInterface, request: Record<string, string>) {
    const socket = `${await homeDir($)}/.local/share/x-speak/control.sock`;
    const r = await $.process
        .run([
            'sh',
            '-c',
            'printf "%s\\n" "$1" | nc -U -w 2 "$2"',
            'sh',
            JSON.stringify(request),
            socket,
        ])
        .catch(() => undefined);
    if (!r || r.exitCode !== 0 || r.stdout.includes('"error"')) {
        $.ui.log(
            `x-mod-stash orbit: speak did not take ${request.op}: ${r?.stdout.trim() || r?.stderr.trim() || 'no answer'}`,
        );
        return undefined;
    }
    return r.stdout;
}

// a press sends its op, then draws what the op makes: the daemon writes its file a beat after the socket answers, so the
// file read at once can still hold the old pair; the poll's read of it settles the button after
export async function speakPress(
    $: EngineInterface,
    request: { op: 'read' | 'pause' | 'stop'; text?: string },
) {
    const wasPlaying = (await $.state.get(SPEAKING)).value === true;
    if ((await speak($, request)) === undefined) return refreshSpeaking($);
    const isPlaying =
        request.op === 'read'
            ? true
            : request.op === 'stop'
              ? false
              : !wasPlaying;
    await $.state.set(SPEAKING, isPlaying).catch(() => undefined);
}

// a play press: pause or resume what reads, or read this row when nothing does
export async function playPress($: EngineInterface, text: string) {
    const isPlaying = (await $.state.get(SPEAKING)).value === true;
    const { isPaused, isSpeaking } = isPlaying
        ? { isPaused: false, isSpeaking: true }
        : await playState($);
    await speakPress(
        $,
        isPlaying || (isSpeaking && isPaused)
            ? { op: 'pause' }
            : { op: 'read', text },
    );
}

export async function isSpeakingNow($: EngineInterface) {
    return (await $.state.get(SPEAKING)).value === true;
}

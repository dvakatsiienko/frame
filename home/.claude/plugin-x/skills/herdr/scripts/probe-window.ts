import {
    copyFileSync,
    cpSync,
    existsSync,
    mkdirSync,
    readFileSync,
    rmSync,
    statSync,
    writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import {
    type ProbeRun,
    awayRefusal,
    clickRefusal,
    doRefusal,
    dragRefusal,
    keyRefusal,
    restRefusal,
    targetRefusal,
} from './probe-guard.ts';
import { type Session, liveSessions } from './thread-stop.ts';

// a second herdr on its own scratch home, so a change is clicked by a script before dima's hands: his window kept its
// process and drew no reload across the first launch (30 Nov, FRM-723). its home is short and under ~: herdr serves its
// socket only below 104 bytes of path, and a mod reads files only under ~
export const PROBE_HOME = join(homedir(), '.cache/herdr-probe');
const HIS_HOME = join(homedir(), '.config/herdr-app');
const HERE = import.meta.dirname;
const FRAME = resolve(HERE, '../../../../../..');
const POINTER = join(PROBE_HOME, 'probe-pointer');
const HERDR_APP = '/Applications/Herdr.app';
const SOCKET_WAIT_MS = 10_000;
const RUN_FILE = join(PROBE_HOME, 'probe-run.json');
// dima's 💨 afk as x-mod-stash mirrors it for herdr: on by his own press is his yes to a real-pointer click (FRM-747, his o1 11 Dec), by the idle clock it is none (FRM-767)
const FLEET_FILE = join(homedir(), '.claude/shelf/herdr-state/fleet.json');

/** the AFK line a press prints before it goes: on by his press, the click is his yes and nobody asks; else it is no yes */
export function afkLine(fleet: string | undefined) {
    let afk: { by?: unknown; on?: unknown } | undefined;
    try {
        afk = (JSON.parse(fleet ?? '') as { afk?: typeof afk }).afk;
    } catch {}
    if (afk?.on !== true)
        return 'AFK off: this click waits for his hands still 30 s';
    return afk.by === 'hand'
        ? 'AFK on: dima is away, so this real-pointer click is his yes, no ask; his hands still 30 s stays the net'
        : 'AFK on, but not by his press: no yes of his, this click waits for his hands still 30 s';
}
/** the AFK line a press prints, read fresh from the file each press */
export function readAfkLine(file = FLEET_FILE) {
    return afkLine(existsSync(file) ? readFileSync(file, 'utf8') : undefined);
}

const HELP = `probe-window — a second herdr on a scratch home, clicked by a script

its three parts:
  1. the launch: launch --layout <file.json> [--also <file.json,…>] [--mods a,b] [--kit a,b] [--at x,y,w,h] [--shared <file.json>]
     the window opens on his side screen only, never on his main one: with one screen the launch refuses; --at is
     a place on the side screen, from its own corner, and a window that lands elsewhere is closed with an error
     --also plants more layouts under their own file names; layout.switch goes between them and «probe», the first one
     --shared plants its keys in the probe's shared store (a chat look: {"chat.look": {...}}), the launch's own
     keys on top
     lands each named chat-side mod from frame's source into ${PROBE_HOME}; --kit adds this kit's own probe mods
     (probe-grow, probe-note-box, probe-aim, probe-triple, probe-keys, probe-settings), each logging under <home>/data/; probe-settings
     opens the chat's settings window on the page --shared names ({"probe.settings.page": "<id>"}), its layout
     probe-settings/layout.json, so a shot needs no click; reads his window's
     status before and after, prints whether it kept its process; the new window takes the front by itself, so the
     app he had there gets it back at once, and «focus» says how often and for how long it was taken
  2. the clicks: click <x> <y> <left|right> [count] [--shot <file.png>], in the probe window's own points, or in that
     shot's pixels with --shot (the window's scale is read from the shot, never guessed)
     --hold <ms> keeps the press down that long, the pointer moving 1 px meanwhile as a hand does
     scroll <x> <y> <lines> [--shot <file.png>]: one wheel step at that point, under the same guards as a click;
     on his mac a positive count goes down the page, a negative one up
     drag <x> <y> <to x> <to y> [--shot <file.png>]: a press held from one point to the other, both inside the window,
     under the same guards as a click, and only on a layout of the playground or the kit's own mods: a tab or a
     thread row dragged in the probe moves his
     hover <x> <y> <out.png> [--shot <file.png>]: the pointer rests at that point 1.2 s, the window is shot into
     out.png with it there, then it goes back; the same guards as a click, and his hand during the rest keeps the pointer
     aim <file.png> <x> <y>: one left click on the probe-aim block at that shot pixel, then its log must name the same
     point within 2: exit 1 means every later click would miss, so a run stops there
     the real pointer: only in a minute dima is away. each press prints the AFK line first (fleet.json): AFK on by
     his own press is his yes, no ask; else ask him in orbit. the probe comes to the front, then his pointer and the app he had in front go
     back
     a click is refused unless the probe's focused tab is one this run made, or the open dialog is one a guarded close
     opened for such a tab; with no dialog open, a click also lands only in a block that draws the focused tab or the
     kit's own part (chat, its header, orbit, phases, a pane, the playground, a probe mod): pills, the antenna, glide and
     the status band list his tabs too, so a click there is refused, naming the block and his tabs
  3. the commands and keys: do <command> [--expect <tab>] ['<json args>'] | key <cmd-w|ctrl-d|up|escape|tab|enter|cmd-enter|
     alt-enter|cmd-alt-enter> --expect <tab>
     | type <text> --expect <tab>: up to 60 plain characters into the part that holds the keyboard, guarded as a key
     every do holds the app he had in front while it runs and 1.5 s after, so a command that raises the probe never
     takes his typing; its «focus» says how often and for how long the probe had the front
     📌 the scratch home shares herdr-core with his window: every tab and terminal it lists is his too. so tab.new
     goes last in its space, is selected in the probe unless focus is false, and
     records the tab it made; do passes only layout.switch {name} between the planted layouts, tab.new, tab.select, tab.close, pane.split, overlay.close and
     x-herdr-tab-pills.close and .closepane, each but the first two on a tab this run made, named by --expect and matching what herdr
     reports; every other command is refused. a key or click waits for his hands still 30 s, and a click on a dialog
     needs the focus still on the tab its close asked about; a refusal exits 1, so a script under set -e stops there
  4. the look: shot <file.png> | status | close (the probe's own pid, never his; it ends and archives the
     threads this run's tabs started and closes those tabs; do tab.close ends its own tab's)
     a made-up orbit ask: probe-scene/orbit-leap.sh <layout.json> <out dir> fires one into a scene home, never his shelf
     a selection proof: one throwaway click on empty chat, then the aiming shot, then the presses and a shot before
     the right press; probe-shot-changed.py on that shot says «invalid» when the press drew no selection`;

const KEYS = {
    'alt-enter': 'key code 36 using option down',
    'cmd-alt-enter': 'key code 36 using {command down, option down}',
    'cmd-enter': 'key code 36 using command down',
    'cmd-w': 'keystroke "w" using command down',
    'ctrl-d': 'keystroke "d" using control down',
    enter: 'key code 36',
    escape: 'key code 53',
    tab: 'key code 48',
    up: 'key code 126',
} as const;

export function parseProbeArgs(argv: string[]) {
    const [verb, ...rest] = argv;
    const flag = (name: string) => {
        const i = rest.indexOf(`--${name}`);
        const value = i >= 0 ? rest[i + 1] : undefined;
        return value && !value.startsWith('--') ? value : null;
    };
    if (verb === 'launch') {
        const layout = flag('layout');
        if (!layout) return null;
        const at = flag('at')?.split(',').map(Number) ?? null;
        if (at && (at.length !== 4 || at.some(Number.isNaN))) return null;
        return {
            also: flag('also')?.split(',').filter(Boolean) ?? [],
            at,
            kit: flag('kit')?.split(',').filter(Boolean) ?? [],
            layout,
            mods: flag('mods')?.split(',').filter(Boolean) ?? [],
            shared: flag('shared'),
            verb,
        } as const;
    }
    if (verb === 'aim') {
        const [shot, x, y] = rest;
        if (!shot || Number.isNaN(Number(x)) || Number.isNaN(Number(y)))
            return null;
        return { shot, verb, x: Number(x), y: Number(y) } as const;
    }
    if (verb === 'click') {
        const shot = flag('shot');
        const at = rest.indexOf('--shot');
        // a --shot with no file would click its pixels as points
        if (at >= 0 && !shot) return null;
        const hold = flag('hold');
        const words = at < 0 ? rest : rest.toSpliced(at, 2);
        const held = words.indexOf('--hold');
        if (held >= 0 && !(Number(hold) > 0)) return null;
        const [x, y, button = 'left', count = '1'] =
            held < 0 ? words : words.toSpliced(held, 2);
        if (Number.isNaN(Number(x)) || Number.isNaN(Number(y))) return null;
        if (button !== 'left' && button !== 'right') return null;
        if (!(Number.isInteger(Number(count)) && Number(count) >= 1))
            return null;
        return {
            button,
            count: Number(count),
            ...(hold ? { hold: Number(hold) } : {}),
            shot,
            verb,
            x: Number(x),
            y: Number(y),
        } as const;
    }
    if (verb === 'drag') {
        const shot = flag('shot');
        const at = rest.indexOf('--shot');
        if (at >= 0 && !shot) return null;
        const points = (at < 0 ? rest : rest.toSpliced(at, 2)).map(Number);
        const [x, y, toX, toY] = points;
        if (points.length !== 4 || points.some(Number.isNaN)) return null;
        return {
            shot,
            to: { x: Number(toX), y: Number(toY) },
            verb,
            x: Number(x),
            y: Number(y),
        } as const;
    }
    if (verb === 'hover') {
        const shot = flag('shot');
        const at = rest.indexOf('--shot');
        if (at >= 0 && !shot) return null;
        const [x, y, out] = at < 0 ? rest : rest.toSpliced(at, 2);
        if (!out || Number.isNaN(Number(x)) || Number.isNaN(Number(y)))
            return null;
        return { out, shot, verb, x: Number(x), y: Number(y) } as const;
    }
    if (verb === 'scroll') {
        const shot = flag('shot');
        const at = rest.indexOf('--shot');
        if (at >= 0 && !shot) return null;
        const [x, y, lines] = at < 0 ? rest : rest.toSpliced(at, 2);
        if (
            [x, y, lines].some(
                (n) => n === undefined || Number.isNaN(Number(n)),
            )
        )
            return null;
        if (!Number.isInteger(Number(lines)) || Number(lines) === 0)
            return null;
        return {
            lines: Number(lines),
            shot,
            verb,
            x: Number(x),
            y: Number(y),
        } as const;
    }
    if (verb === 'do') {
        const [command, ...more] = rest;
        if (!command || command.startsWith('--')) return null;
        const json = more.find((a) => a.startsWith('{'));
        let args: Record<string, unknown> = {};
        try {
            args = json ? JSON.parse(json) : {};
        } catch {
            return null;
        }
        return { args, command, expect: flag('expect'), verb } as const;
    }
    if (verb === 'key') {
        const [key] = rest;
        if (!key || !Object.hasOwn(KEYS, key)) return null;
        return {
            expect: flag('expect'),
            key: key as keyof typeof KEYS,
            verb,
        } as const;
    }
    if (verb === 'type') {
        const [text] = rest;
        // no Enter, no Tab and no escape code: a typed line is never sent by its own text
        if (!text || text.startsWith('--') || !/^[ -~]{1,60}$/.test(text))
            return null;
        return { expect: flag('expect'), text, verb } as const;
    }
    if (verb === 'shot')
        return rest[0] ? ({ file: rest[0], verb } as const) : null;
    if (verb === 'status' || verb === 'close') return { verb } as const;
    return null;
}

function spawnRun(
    command: string,
    args: string[],
    env: Record<string, string> = {},
) {
    // a tool off the PATH reads as exit 1, as node's spawnSync did; bun throws there
    try {
        const done = Bun.spawnSync([command, ...args], {
            env: { ...process.env, ...env },
        });
        return {
            code: done.exitCode ?? 1,
            out: `${done.stdout}${done.stderr}`.trim(),
        };
    } catch (error) {
        return { code: 1, out: (error as Error).message };
    }
}

const hisStatus = () => {
    const done = spawnRun('herdr-app', ['status'], {
        HERDR_APP_HOME: HIS_HOME,
    });
    return done.code === 0 ? JSON.parse(done.out) : null;
};

// the process that serves a home's socket: his window serves his, the probe the probe's; both run as `Herdr`, so a
// process name never tells them apart
const socketPid = (home = PROBE_HOME) =>
    spawnRun('lsof', ['-t', join(home, 'herdr-app.sock')])
        .out.split('\n')
        .find((line) => /^\d+$/.test(line)) ?? null;

const hisPid = () => socketPid(HIS_HOME);

// the recorded pid while it is still the probe: a probe he quit leaves its pid behind, and macOS may hand it on, so it
// counts only while it serves the probe home's socket
const probePid = () => {
    const file = join(PROBE_HOME, 'probe.pid');
    const pid = existsSync(file) ? readFileSync(file, 'utf8').trim() : '';
    return /^\d+$/.test(pid) && socketPid() === pid ? pid : null;
};

/** the probe's pid once its socket is served, null past the wait */
function waitForSocketPid() {
    const end = Date.now() + SOCKET_WAIT_MS;
    while (Date.now() < end) {
        const pid = socketPid();
        if (pid) return pid;
        Bun.sleepSync(100);
    }
    return null;
}

function pointerBuilt() {
    const source = join(HERE, 'probe-pointer.swift');
    if (
        !existsSync(POINTER) ||
        statSync(POINTER).mtimeMs < statSync(source).mtimeMs
    ) {
        const built = spawnRun('swiftc', ['-O', source, '-o', POINTER]);
        if (built.code !== 0)
            throw new Error(`probe-pointer did not build: ${built.out}`);
    }
    return POINTER;
}

function pointer(...args: string[]) {
    return spawnRun(pointerBuilt(), args);
}

// how long a `do` keeps his front app held: the probe's raise lands within the command's own run or just after it
const DO_HOLD_MS = 1500;

/**
 * his front app held while `act` runs and a beat after, so a command that raises the probe never takes his typing
 * (FRM-726:W4, 3 Dec 17:16: a `tab.new` after the launch's hold took his keys); the hold is stopped and read even when
 * `act` throws @returns the act's result and the hold's «taken longestMs»
 */
export function heldAround<T>(
    start: () => { read: () => string },
    act: () => T,
): { result: T; held: string } {
    const hold = start();
    try {
        const result = act();
        return { held: hold.read(), result };
    } catch (error) {
        hold.read();
        throw error;
    }
}

const HOLD_LOG = join(PROBE_HOME, 'hold-front.out');
const HOLD_STOP = join(PROBE_HOME, 'hold-front.stop');
// the hold's own cap, past any do: the stop file ends it sooner
const HOLD_CAP_MS = 60_000;
// how long its last line may take to land once stopped
const HOLD_READ_MS = 2000;

/**
 * the end of a hold: it runs DO_HOLD_MS past the command's own end, then stops and its line is read; the line is
 * polled, never the child's exit, which a blocking sleep never updates @returns «taken longestMs», '' when none came
 */
export function endHold(io: {
    sleep: (ms: number) => void;
    stop: () => void;
    out: () => string;
    kill: () => void;
    now: () => number;
}) {
    io.sleep(DO_HOLD_MS);
    io.stop();
    const end = io.now() + HOLD_READ_MS;
    while (!io.out() && io.now() < end) io.sleep(20);
    const line = io.out();
    if (!line) io.kill();
    return line;
}

/** the hold-front loop started beside the command, its «taken longestMs» read once it ends */
function holdFront(front: string, probe: string) {
    writeFileSync(HOLD_LOG, '');
    rmSync(HOLD_STOP, { force: true });
    const child = Bun.spawn(
        [
            pointerBuilt(),
            'hold-front',
            front,
            probe,
            String(HOLD_CAP_MS),
            HOLD_STOP,
        ],
        { stderr: 'ignore', stdout: Bun.file(HOLD_LOG) },
    );
    return {
        read: () =>
            endHold({
                // its own pid, captured at the spawn
                kill: () => child.kill(),
                now: Date.now,
                out: () => readFileSync(HOLD_LOG, 'utf8').trim(),
                sleep: Bun.sleepSync,
                stop: () => writeFileSync(HOLD_STOP, ''),
            }),
    };
}

/**
 * the side screen's place for a probe, so it never covers his main screen: the MacBook's own screen when it is not the
 * main one, else the first other screen; null with one screen
 * @param screens `probe-pointer screens` lines, `main|side x y w h uuid builtin|external`
 */
export function sideScreen(screens: string) {
    const sides = screens
        .split('\n')
        .map((line) => line.trim().split(/\s+/))
        .filter(([kind, ...rest]) => kind === 'side' && rest.length === 6);
    const side = sides.find((s) => s[6] === 'builtin') ?? sides[0];
    if (!side) return null;
    const [x, y, w, h] = side.slice(1, 5).map(Number) as [
        number,
        number,
        number,
        number,
    ];
    return {
        display: side[5] ?? '',
        // herdr's window.json reads a place on its display, from that display's corner
        place: [28, 60, Math.min(1500, w - 56), Math.min(950, h - 120)],
        screen: [x, y, w, h],
    };
}

/** whether bounds `x y w h` lie wholly inside a screen's `x y w h`; a window not found has no bounds, so is not */
export function isInside(bounds: number[], screen: number[]) {
    if (bounds.length !== 4 || bounds.some(Number.isNaN)) return false;
    const [bx = 0, by = 0, bw = 0, bh = 0] = bounds;
    const [sx = 0, sy = 0, sw = 0, sh = 0] = screen;
    return bx >= sx && by >= sy && bx + bw <= sx + sw && by + bh <= sy + sh;
}

/**
 * where a probe opens: a place on his side screen, from its own corner; with no side screen it does not open at all
 * (dima, 1 Dec: probe windows on his main screen covered his work, «side screen only»)
 * @param side `sideScreen`'s answer @param at an asked place, else the side screen's own
 */
export function probePlace(
    side: ReturnType<typeof sideScreen>,
    at: number[] | null,
) {
    if (!side)
        throw new Error(
            'no side screen: a probe opens on his side screen only, never on his main one',
        );
    const [, , w = 0, h = 0] = side.screen;
    if (at && !isInside(at, [0, 0, w, h]))
        throw new Error(
            `--at ${at.join(',')} does not fit the side screen (${w} × ${h}, from its own corner)`,
        );
    return { at: at ?? side.place, side };
}

/**
 * the probe's window moved onto the side screen by accessibility, the moment it exists: herdr 0.1.21 keeps no place in
 * window.json, so the window opens centred on his main screen (17 Dec); the launch's side-screen check still stands
 * @param at the place from the side screen's own corner
 */
function moveToSide(
    pid: number,
    side: NonNullable<ReturnType<typeof sideScreen>>,
    at: number[],
) {
    const [sx = 0, sy = 0] = side.screen;
    const [x = 0, y = 0, w = 0, h = 0] = at;
    const script = `tell application "System Events" to tell (first process whose unix id is ${pid})
    repeat 30 times
        if (count of windows) > 0 then exit repeat
        delay 0.1
    end repeat
    set position of window 1 to {${sx + x}, ${sy + y}}
    set size of window 1 to {${w}, ${h}}
end tell`;
    const moved = spawnRun('osascript', ['-e', script]);
    if (moved.code !== 0)
        console.error(`the probe window was not moved: ${moved.out}`);
}

function launch(
    opts: Extract<ReturnType<typeof parseProbeArgs>, { verb: 'launch' }>,
) {
    if (probePid())
        throw new Error(`a probe runs as ${probePid()}: close it first`);
    const { at, side } = probePlace(
        sideScreen(pointer('screens').out),
        opts.at,
    );
    mkdirSync(join(PROBE_HOME, 'layouts'), { recursive: true });
    mkdirSync(join(PROBE_HOME, 'data'), { recursive: true });
    copyFileSync(
        join(HIS_HOME, 'settings.json'),
        join(PROBE_HOME, 'settings.json'),
    );
    // his themes and fonts, so a shot has his colours and his weights
    for (const dir of ['themes', 'fonts'])
        cpSync(join(HIS_HOME, dir), join(PROBE_HOME, dir), {
            dereference: true,
            recursive: true,
        });
    const planted = [
        { file: opts.layout, name: 'probe' },
        ...opts.also.map((file) => ({ file, name: basename(file, '.json') })),
    ];
    for (const { file, name } of planted)
        copyFileSync(file, join(PROBE_HOME, 'layouts', `${name}.json`));
    writeFileSync(
        join(PROBE_HOME, 'shared.json'),
        JSON.stringify({
            ...(opts.shared
                ? JSON.parse(readFileSync(opts.shared, 'utf8'))
                : {}),
            'frame.welcomed': 'finished',
            layout: 'probe',
        }),
    );
    writeFileSync(
        join(PROBE_HOME, 'window.json'),
        JSON.stringify({
            bounds: at,
            display: side.display,
            state: 'windowed',
        }),
    );
    for (const mod of opts.mods) {
        const landed = spawnRun(
            'bun',
            [join(FRAME, 'script/herdr-mods-land.ts'), mod],
            {
                HERDR_APP_HOME: PROBE_HOME,
            },
        );
        if (landed.code !== 0)
            throw new Error(`${mod} did not land: ${landed.out}`);
    }
    for (const probeMod of opts.kit) {
        if (
            !/^probe-[a-z-]+$/.test(probeMod) ||
            !existsSync(join(HERE, probeMod, 'mod.json'))
        )
            throw new Error(`--kit ${probeMod}: not a probe mod of this kit`);
        cpSync(join(HERE, probeMod), join(PROBE_HOME, 'mods', probeMod), {
            recursive: true,
        });
    }
    const before = { pid: hisPid(), status: hisStatus() };
    const front = pointer('front').out.trim();
    // through Launch Services in the background: herdr 0.1.20 started from its binary forgets window.json's place and
    // opened on his main screen in front of his work; `open -g` keeps the place and never takes his focus (4 Dec 18:59,
    // the front app the same before and after)
    const opened = spawnRun('open', [
        '-n',
        '-g',
        '--env',
        `HERDR_APP_HOME=${PROBE_HOME}`,
        '-a',
        HERDR_APP,
    ]);
    if (opened.code !== 0) throw new Error(`herdr did not open: ${opened.out}`);
    const app = { pid: Number(waitForSocketPid()) };
    if (!app.pid) throw new Error('the probe herdr never served its socket');
    writeFileSync(join(PROBE_HOME, 'probe.pid'), String(app.pid));
    moveToSide(app.pid, side, at);
    writeRun({
        dialogFor: null,
        layouts: planted.map((l) => l.name),
        made: [],
    });
    // the new window takes the front by itself; the app he had there gets it back at once (FRM-726:W4)
    const [taken = 0, longestMs = 0] = pointer(
        'hold-front',
        front,
        String(app.pid),
        '3000',
    )
        .out.split(' ')
        .map(Number);
    const after = { pid: hisPid(), status: hisStatus() };
    const bounds = pointer('bounds', String(app.pid))
        .out.split(' ')
        .slice(1)
        .map(Number);
    if (!isInside(bounds, side.screen)) {
        process.kill(app.pid);
        writeFileSync(join(PROBE_HOME, 'probe.pid'), '');
        throw new Error(
            `the probe opened at ${bounds.join(' ') || 'no bounds'}, off the side screen (${side.screen.join(' ')}): closed it, probe nothing`,
        );
    }
    return {
        bounds,
        focus: { longestMs, taken },
        his: {
            after,
            before,
            isKept:
                before.pid === after.pid &&
                before.status?.layout === after.status?.layout &&
                !after.status?.errors?.length,
        },
        home: PROBE_HOME,
        pid: app.pid,
    };
}

/**
 * the screen point of a click in the window's own points, or null when it falls outside the window: a click there would
 * land on whatever lies beside the probe, his own window included
 * @param bounds the window's `x y w h` on screen, as `probe-pointer bounds` prints them
 */
export function clickPoint(bounds: number[], x: number, y: number) {
    const [wx, wy, w, h] = bounds;
    if ([wx, wy, w, h].some((n) => n === undefined || Number.isNaN(n)))
        return null;
    if (x < 0 || y < 0 || x >= Number(w) || y >= Number(h)) return null;
    return { x: Number(wx) + x, y: Number(wy) + y };
}

/**
 * a shot's pixel as the window's points: herdr shoots the whole window at the display's scale, and a window asked for
 * 1500 wide may open narrower, so the scale is the shot's width over the window's
 * @param shotWidth the png's width in pixels @param bounds the window's `x y w h`, as `probe-pointer bounds` prints them
 */
export function shotPoint(
    shotWidth: number,
    bounds: number[],
    x: number,
    y: number,
) {
    const scale = shotWidth / Number(bounds[2]);
    return { x: Math.round(x / scale), y: Math.round(y / scale) };
}

// a png's width sits in its IHDR chunk, bytes 16 to 19
const pngWidth = (file: string) => readFileSync(file).readUInt32BE(16);

type Click = {
    button: 'left' | 'right';
    count: number;
    hold?: number;
    shot: string | null;
    x: number;
    y: number;
};

type Pointer =
    | Click
    | { lines: number; shot: string | null; x: number; y: number }
    | { out: string; shot: string | null; x: number; y: number }
    | {
          shot: string | null;
          to: { x: number; y: number };
          x: number;
          y: number;
      };

type Point = { x: number; y: number };

function pointerArgs(
    opts: Exclude<Pointer, { out: string }>,
    at: Point,
    to: Point,
) {
    const from = [String(at.x), String(at.y)];
    if ('lines' in opts) return ['scroll', ...from, String(opts.lines)];
    if ('to' in opts) return ['drag', ...from, String(to.x), String(to.y)];
    const hold = opts.hold ? [String(opts.hold)] : [];
    return ['click', ...from, opts.button, String(opts.count), ...hold];
}

// a hint opens after about half a second of rest
const HOVER_MS = 1200;

function hover(at: Point, out: string) {
    const moved = pointer('move', String(at.x), String(at.y));
    if (moved.code !== 0) return moved;
    const movedAt = Date.now();
    Bun.sleepSync(HOVER_MS);
    const shot = spawnRun('herdr-app', ['shot', out], PROBE_ENV);
    const { hid } = humanIdle(readRun());
    const refused = restRefusal({
        hid,
        sinceMove: (Date.now() - movedAt) / 1000,
    });
    return refused ? { code: 1, isHis: true, out: refused } : shot;
}

function click(opts: Pointer) {
    const pid = probePid();
    if (!pid) throw new Error('no probe runs: launch one first');
    const bounds = pointer('bounds', pid).out.split(' ').slice(1).map(Number);
    if (bounds.length < 4) throw new Error('the probe window is not on screen');
    const { shot } = opts;
    const inWindow = (p: { x: number; y: number }) =>
        shot ? shotPoint(pngWidth(shot), bounds, p.x, p.y) : { x: p.x, y: p.y };
    const local = inWindow(opts);
    const at = clickPoint(bounds, local.x, local.y);
    const end = 'to' in opts ? inWindow(opts.to) : local;
    const to = clickPoint(bounds, end.x, end.y);
    if (!at || !to)
        throw new Error(
            `(${opts.x}, ${opts.y}) is outside the probe window (${bounds.join(' ')}): no click sent`,
        );
    const was = pointer('where').out.split(' ');
    const front = pointer('front').out;
    // his hands on the mac: the raise alone would take his focus, so it never runs
    const isHisNow = awayRefusal(humanIdle(readRun()));
    if (isHisNow) throw new Error(`refused: ${isHisNow}`);
    if (pointer('raise', pid).code !== 0)
        throw new Error('the probe would not come to the front: no click sent');
    Bun.sleepSync(400);
    // read again at the press: his hands may have come back since the raise; the focus and his AFK too
    console.error(readAfkLine());
    const run = readRun();
    const now = probeNow(run);
    const refused =
        awayRefusal(humanIdle(run)) ??
        clickRefusal({ ...now, run }) ??
        ('to' in opts
            ? dragRefusal(shownLayout())
            : now.overlayCount > 0 || !('button' in opts)
              ? null
              : targetRefusal({
                    at: local,
                    block: blockAt(local, bounds),
                    run,
                    tabs: probeTabs(),
                }));
    if (refused) {
        pointer('raise', front);
        throw new Error(`refused: ${refused}`);
    }
    run.inputAt = Date.now();
    writeRun(run);
    const sent: { code: number; isHis?: boolean; out: string } =
        'out' in opts
            ? hover(at, opts.out)
            : pointer(...pointerArgs(opts, at, to));
    // his hand is on the pointer: it stays his, his window gets the keys back, and no later press reads that input as
    // the kit's
    if (sent.isHis) {
        pointer('raise', front);
        run.inputAt = undefined;
        writeRun(run);
        throw new Error(`refused: ${sent.out}`);
    }
    pointer('raise', front);
    pointer('move', was[0] ?? '0', was[1] ?? '0');
    // the way back is the kit's input too: a hover's comes 2 s after its first, which the next press read as his
    run.inputAt = Date.now();
    writeRun(run);
    if (sent.code !== 0) throw new Error(`the click was refused: ${sent.out}`);
    return { at, back: front, local };
}

const AIM_LOG = join(PROBE_HOME, 'data/probe-aim.jsonl');

// the click lands where the probe-aim block logs it, or the run stops before a real press
function aim(opts: { shot: string; x: number; y: number }) {
    writeFileSync(AIM_LOG, '');
    const sent = click({ ...opts, button: 'left', count: 1, shot: opts.shot });
    Bun.sleepSync(500);
    const press = readFileSync(AIM_LOG, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((l) => JSON.parse(l) as { x: number; y: number })
        .at(-1);
    const drift = press
        ? Math.max(
              Math.abs(press.x - sent.local.x),
              Math.abs(press.y - sent.local.y),
          )
        : null;
    return {
        aimed: sent.local,
        drift,
        isAimed: drift !== null && drift <= 2,
        logged: press ?? null,
    };
}

function readRun(): ProbeRun {
    try {
        return JSON.parse(readFileSync(RUN_FILE, 'utf8'));
    } catch {
        return { dialogFor: null, made: [] };
    }
}

function writeRun(run: ProbeRun) {
    writeFileSync(RUN_FILE, JSON.stringify(run));
}

const PROBE_ENV = { HERDR_APP_HOME: PROBE_HOME };

/** the probe's focused tab and open overlays; a dialog that went clears the run's dialogFor */
/** the planted layout the probe shows, null when its file is not there */
// the probe's shown layout file, or null when the probe answers no status
function shownLayoutFile() {
    const done = spawnRun('herdr-app', ['status'], PROBE_ENV);
    if (done.code !== 0) return null;
    return join(
        PROBE_HOME,
        'layouts',
        `${basename(String(JSON.parse(done.out).layout))}.json`,
    );
}

function shownLayout(): unknown {
    const file = shownLayoutFile();
    return file && existsSync(file)
        ? JSON.parse(readFileSync(file, 'utf8'))
        : null;
}

// the innermost block of the shown layout under a point of the probe window, solved by the window map's own solver
function blockAt(at: Point, bounds: number[]) {
    const file = shownLayoutFile();
    if (!file || !existsSync(file)) return null;
    const done = spawnRun('python3', [
        '-I',
        join(HERE, 'window-map.py'),
        '--block-at',
        file,
        `${bounds[2]}x${bounds[3]}`,
        String(at.x),
        String(at.y),
    ]);
    if (done.code !== 0) throw new Error(`no block for the click: ${done.out}`);
    return JSON.parse(done.out) as { id: string; mod: string | null } | null;
}

function probeTabs() {
    const done = spawnRun('herdr-app', ['ls'], PROBE_ENV);
    if (done.code !== 0) throw new Error(`no probe tab list: ${done.out}`);
    return (
        JSON.parse(done.out) as {
            spaces: { tabs: { id: string; name: string }[] }[];
        }
    ).spaces.flatMap((space) => space.tabs);
}

function probeNow(run: ProbeRun) {
    const done = spawnRun('herdr-app', ['status'], PROBE_ENV);
    if (done.code !== 0) throw new Error(`no probe status: ${done.out}`);
    const status = JSON.parse(done.out);
    const overlayCount = Array.isArray(status.overlays)
        ? status.overlays.length
        : 0;
    if (overlayCount === 0 && run.dialogFor) {
        run.dialogFor = null;
        writeRun(run);
    }
    return { focusedTab: (status.tab as string) ?? null, overlayCount };
}

/** seconds since his last input: the HID idle time, unless the last input was the kit's own key or click */
function humanIdle(run: ProbeRun) {
    const hid =
        Number(
            /"HIDIdleTime" = (\d+)/.exec(
                spawnRun('ioreg', ['-c', 'IOHIDSystem', '-d', '4']).out,
            )?.[1] ?? 0,
        ) / 1e9;
    const sinceKit = run.inputAt ? (Date.now() - run.inputAt) / 1000 : null;
    return { hid, sinceKit };
}

/**
 * a probe's tab is his window's tab too: made with no focus it goes last in its space, so ⌘1 to ⌘9 keep reaching his
 * threads; a focused one lands right after the probe's focused tab (FRM-723:W25). the probe alone then shows it, unless
 * asked not to @returns the command's own answer; isShown only for a tab.new, false when its tab stayed unshown
 */
export function sendDo(
    send: (
        command: string,
        args: Record<string, unknown>,
    ) => { code: number; out: string },
    command: string,
    args: Record<string, unknown>,
) {
    if (command !== 'tab.new') return send(command, args);
    const done = send(command, { ...args, focus: false });
    if (done.code !== 0 || args.focus === false)
        return { ...done, isShown: false };
    const shown = send('tab.select', { id: JSON.parse(done.out).tab });
    return { ...done, isShown: shown.code === 0 };
}

function probeDo(
    opts: Extract<ReturnType<typeof parseProbeArgs>, { verb: 'do' }>,
) {
    const run = readRun();
    const refused = doRefusal({
        ...opts,
        focusedTab: probeNow(run).focusedTab,
        run,
    });
    if (refused) throw new Error(`refused: ${refused}`);
    // a bare close leaves its thread listed in his Claude app; the pills' close ends it itself, the thing a probe tests
    if (opts.command === 'tab.close') endThreads(run, opts.expect);
    // sentAt: when the command left, so a script can time it past the guard's own reads
    const sentAt = Date.now();
    const probe = probePid();
    const front = pointer('front').out.trim();
    // his own front app is held around the command; a probe already in front is his pick, never fought
    const { held, result: done } = heldAround(
        () =>
            probe && front && front !== probe
                ? holdFront(front, probe)
                : { read: () => '0 0' },
        () =>
            sendDo(
                (command, args) =>
                    spawnRun(
                        'herdr-app',
                        ['do', command, JSON.stringify(args)],
                        PROBE_ENV,
                    ),
                opts.command,
                opts.args,
            ),
    );
    const [taken = 0, longestMs = 0] = held.split(' ').map(Number);
    if (done.code !== 0) throw new Error(`${opts.command}: ${done.out}`);
    const made = opts.command === 'tab.new' ? JSON.parse(done.out).tab : null;
    if (made) run.made.push(made);
    const terminal = JSON.parse(done.out || 'null')?.terminal;
    const tab = made ?? opts.expect;
    if (terminal && tab)
        run.terminals = [...(run.terminals ?? []), { tab, terminal }];
    if (
        /\.close(pane)?$/.test(opts.command) &&
        opts.command !== 'overlay.close'
    )
        run.dialogFor = opts.expect;
    writeRun(run);
    return {
        focus: { longestMs, taken },
        ...('isShown' in done && { isShown: done.isShown }),
        out: JSON.parse(done.out || 'null'),
        sentAt,
        tab: made,
    };
}

/** the live threads that run under these terminals: no other thread, his own above all, is ever this run's to end */
export function threadsUnder(
    terminalPids: number[],
    sessions: Session[],
    parents: Map<number, number>,
) {
    const isUnder = (pid: number) => {
        for (
            let at: number | undefined = pid;
            at !== undefined && at > 1;
            at = parents.get(at)
        )
            if (terminalPids.includes(at)) return true;
        return false;
    };
    return sessions.filter((s) => isUnder(s.pid));
}

/** ends and archives the threads this run started, in one tab or in all of them */
function endThreads(run: ProbeRun, tab?: string | null) {
    const pids = (run.terminals ?? [])
        .filter((t) => !tab || t.tab === tab)
        .flatMap(({ terminal }) => {
            const got = spawnRun('hc', ['get', terminal, '--json']);
            const pid = got.code === 0 ? JSON.parse(got.out).pid : null;
            return typeof pid === 'number' ? [pid] : [];
        });
    if (!pids.length) return;
    const parents = new Map(
        spawnRun('ps', ['-Ao', 'pid=,ppid='])
            .out.trim()
            .split('\n')
            .map((l) => l.trim().split(/\s+/).map(Number) as [number, number]),
    );
    const threads = threadsUnder(pids, liveSessions(), parents);
    if (!threads.length) return;
    const ended = spawnRun('bun', [
        join(HERE, 'thread-stop.ts'),
        ...threads.map((t) => String(t.pid)),
    ]);
    console.error(ended.out.trim());
}

function probeKey(
    opts: Extract<ReturnType<typeof parseProbeArgs>, { verb: 'key' | 'type' }>,
) {
    const pid = probePid();
    if (!pid) throw new Error('no probe runs: launch one first');
    const front = pointer('front').out;
    if (pointer('raise', pid).code !== 0)
        throw new Error('the probe would not come to the front: no key sent');
    Bun.sleepSync(400);
    const run = readRun();
    const refused =
        awayRefusal(humanIdle(run)) ??
        keyRefusal({
            expect: opts.expect,
            focusedTab: probeNow(run).focusedTab,
            isFront: pointer('front').out === pid,
            run,
        });
    if (refused) {
        pointer('raise', front);
        throw new Error(`refused: ${refused}`);
    }
    run.inputAt = Date.now();
    writeRun(run);
    const sent = spawnRun('osascript', [
        '-e',
        `tell application "System Events" to ${
            opts.verb === 'key'
                ? KEYS[opts.key]
                : // a json string of plain ascii is an AppleScript string too
                  `keystroke ${JSON.stringify(opts.text)}`
        }`,
    ]);
    pointer('raise', front);
    // ⌘W, and ⌃D in the picker, ask about the focused tab: the picker opens on it
    if (
        opts.verb === 'key' &&
        (opts.key === 'cmd-w' || opts.key === 'ctrl-d')
    ) {
        run.dialogFor = opts.expect;
        writeRun(run);
    }
    if (sent.code !== 0) throw new Error(`the key was refused: ${sent.out}`);
    return {
        ...(opts.verb === 'key' ? { key: opts.key } : { text: opts.text }),
        tab: opts.expect,
    };
}

function main(argv: string[]) {
    const opts = parseProbeArgs(argv);
    if (!opts) {
        console.log(HELP);
        return argv.includes('--help') ? 0 : 2;
    }
    const probe = { HERDR_APP_HOME: PROBE_HOME };
    if (opts.verb === 'launch') console.log(JSON.stringify(launch(opts)));
    else if (
        opts.verb === 'click' ||
        opts.verb === 'scroll' ||
        opts.verb === 'hover' ||
        opts.verb === 'drag'
    )
        console.log(JSON.stringify(click(opts)));
    else if (opts.verb === 'aim') {
        const read = aim(opts);
        console.log(JSON.stringify(read));
        if (!read.isAimed) return 1;
    } else if (opts.verb === 'do') console.log(JSON.stringify(probeDo(opts)));
    else if (opts.verb === 'key' || opts.verb === 'type')
        console.log(JSON.stringify(probeKey(opts)));
    else if (opts.verb === 'shot')
        console.log(spawnRun('herdr-app', ['shot', opts.file], probe).out);
    else if (opts.verb === 'status')
        console.log(spawnRun('herdr-app', ['status'], probe).out);
    else {
        const pid = probePid();
        const run = readRun();
        endThreads(run);
        // a tab this run left open would stay in his window as a bare shell
        if (pid)
            for (const { id } of probeTabs().filter((t) =>
                run.made.includes(t.id),
            ))
                spawnRun(
                    'herdr-app',
                    ['do', 'tab.close', JSON.stringify({ id })],
                    PROBE_ENV,
                );
        writeRun({ ...run, terminals: [] });
        if (pid) process.kill(Number(pid));
        writeFileSync(join(PROBE_HOME, 'probe.pid'), '');
        console.log(pid ? `closed ${pid}` : 'no probe runs');
    }
    return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href)
    process.exitCode = main(process.argv.slice(2));

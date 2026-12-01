import {
    copyFileSync,
    cpSync,
    existsSync,
    mkdirSync,
    readFileSync,
    statSync,
    writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// a second herdr on its own scratch home, so a change is clicked by a script before dima's hands: his window kept its
// process and drew no reload across the first launch (30 Nov, FRM-723). its home is short and under ~: herdr serves its
// socket only below 104 bytes of path, and a mod reads files only under ~
export const PROBE_HOME = join(homedir(), '.cache/herdr-probe');
const HIS_HOME = join(homedir(), '.config/herdr-app');
const HERE = import.meta.dirname;
const FRAME = resolve(HERE, '../../../../../..');
const POINTER = join(PROBE_HOME, 'probe-pointer');

const HELP = `probe-window — a second herdr on a scratch home, clicked by a script

its three parts:
  1. the launch: launch --layout <file.json> [--mods a,b] [--grow] [--at x,y,w,h] [--shared <file.json>]
     --shared plants its keys in the probe's shared store (a chat look: {"chat.look": {...}}), the launch's own
     keys on top
     lands each named chat-side mod from frame's source into ${PROBE_HOME}, --grow adds probe-grow (one paragraph
     in five structures, logging presses and selection reports to <home>/data/probe-grow-log.jsonl); reads his
     window's status before and after, prints whether it kept its process
  2. the clicks: click <x> <y> <left|right> [count] [--shot <file.png>], in the probe window's own points, or in that
     shot's pixels with --shot (the window's scale is read from the shot, never guessed)
     aim <file.png> <x> <y>: one left click on the probe-aim block at that shot pixel, then its log must name the same
     point within 2: exit 1 means every later click would miss, so a run stops there
     the real pointer: only in a minute dima is away. the probe comes to the front, then his pointer and the app
     he had in front go back
  3. the look: shot <file.png> | status | close (the probe's own pid, never his)
     a selection proof: one throwaway click on empty chat, then the aiming shot, then the presses and a shot before
     the right press; probe-shot-changed.py on that shot says «invalid» when the press drew no selection`;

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
            at,
            hasGrow: rest.includes('--grow'),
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
        const [x, y, button = 'left', count = '1'] =
            at < 0 ? rest : rest.toSpliced(at, 2);
        if (Number.isNaN(Number(x)) || Number.isNaN(Number(y))) return null;
        if (button !== 'left' && button !== 'right') return null;
        if (!(Number.isInteger(Number(count)) && Number(count) >= 1))
            return null;
        return {
            button,
            count: Number(count),
            shot,
            verb,
            x: Number(x),
            y: Number(y),
        } as const;
    }
    if (verb === 'shot')
        return rest[0] ? ({ file: rest[0], verb } as const) : null;
    if (verb === 'status' || verb === 'close') return { verb } as const;
    return null;
}

function run(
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
            code: done.exitCode,
            out: `${done.stdout}${done.stderr}`.trim(),
        };
    } catch (error) {
        return { code: 1, out: (error as Error).message };
    }
}

const hisStatus = () => {
    const done = run('herdr-app', ['status'], { HERDR_APP_HOME: HIS_HOME });
    return done.code === 0 ? JSON.parse(done.out) : null;
};

const hisPid = () =>
    run('pgrep', ['-x', 'Herdr']).out.split('\n').filter(Boolean).at(0) ?? null;

// the recorded pid while it is still the probe: a probe he quit leaves its pid behind, and macOS may hand it on, so it
// counts only while its process runs `herdr-app` (his window runs `Herdr`, so never his)
const probePid = () => {
    const file = join(PROBE_HOME, 'probe.pid');
    const pid = existsSync(file) ? readFileSync(file, 'utf8').trim() : '';
    if (!/^\d+$/.test(pid)) return null;
    const command = run('ps', ['-o', 'comm=', '-p', pid]).out;
    return command.endsWith('herdr-app') ? pid : null;
};

function pointer(...args: string[]) {
    const source = join(HERE, 'probe-pointer.swift');
    if (
        !existsSync(POINTER) ||
        statSync(POINTER).mtimeMs < statSync(source).mtimeMs
    ) {
        const built = run('swiftc', ['-O', source, '-o', POINTER]);
        if (built.code !== 0)
            throw new Error(`probe-pointer did not build: ${built.out}`);
    }
    return run(POINTER, args);
}

function launch(
    opts: Extract<ReturnType<typeof parseProbeArgs>, { verb: 'launch' }>,
) {
    if (probePid())
        throw new Error(`a probe runs as ${probePid()}: close it first`);
    mkdirSync(join(PROBE_HOME, 'layouts'), { recursive: true });
    mkdirSync(join(PROBE_HOME, 'data'), { recursive: true });
    copyFileSync(
        join(HIS_HOME, 'settings.json'),
        join(PROBE_HOME, 'settings.json'),
    );
    cpSync(join(HIS_HOME, 'themes'), join(PROBE_HOME, 'themes'), {
        recursive: true,
    });
    copyFileSync(opts.layout, join(PROBE_HOME, 'layouts/probe.json'));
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
    if (opts.at) {
        const [x, y, w, h] = opts.at;
        writeFileSync(
            join(PROBE_HOME, 'window.json'),
            JSON.stringify({ bounds: [x, y, w, h], state: 'windowed' }),
        );
    }
    for (const mod of opts.mods) {
        const landed = run(
            'bun',
            [join(FRAME, 'script/herdr-mods-land.ts'), mod],
            {
                HERDR_APP_HOME: PROBE_HOME,
            },
        );
        if (landed.code !== 0)
            throw new Error(`${mod} did not land: ${landed.out}`);
    }
    if (opts.hasGrow)
        cpSync(join(HERE, 'probe-grow'), join(PROBE_HOME, 'mods/probe-grow'), {
            recursive: true,
        });
    const before = { pid: hisPid(), status: hisStatus() };
    const app = Bun.spawn(['herdr-app'], {
        detached: true,
        env: { ...process.env, HERDR_APP_HOME: PROBE_HOME },
        stdio: ['ignore', 'ignore', 'ignore'],
    });
    app.unref();
    writeFileSync(join(PROBE_HOME, 'probe.pid'), String(app.pid));
    Bun.sleepSync(3000);
    const after = { pid: hisPid(), status: hisStatus() };
    return {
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
    shot: string | null;
    x: number;
    y: number;
};

function click(opts: Click) {
    const pid = probePid();
    if (!pid) throw new Error('no probe runs: launch one first');
    const bounds = pointer('bounds', pid).out.split(' ').slice(1).map(Number);
    if (bounds.length < 4) throw new Error('the probe window is not on screen');
    const local = opts.shot
        ? shotPoint(pngWidth(opts.shot), bounds, opts.x, opts.y)
        : { x: opts.x, y: opts.y };
    const at = clickPoint(bounds, local.x, local.y);
    if (!at)
        throw new Error(
            `(${opts.x}, ${opts.y}) is outside the probe window (${bounds.join(' ')}): no click sent`,
        );
    const was = pointer('where').out.split(' ');
    const front = pointer('front').out;
    if (pointer('raise', pid).code !== 0)
        throw new Error('the probe would not come to the front: no click sent');
    Bun.sleepSync(400);
    const sent = pointer(
        'click',
        String(at.x),
        String(at.y),
        opts.button,
        String(opts.count),
    );
    pointer('raise', front);
    pointer('move', was[0] ?? '0', was[1] ?? '0');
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

function main(argv: string[]) {
    const opts = parseProbeArgs(argv);
    if (!opts) {
        console.log(HELP);
        return argv.includes('--help') ? 0 : 2;
    }
    const probe = { HERDR_APP_HOME: PROBE_HOME };
    if (opts.verb === 'launch') console.log(JSON.stringify(launch(opts)));
    else if (opts.verb === 'click') console.log(JSON.stringify(click(opts)));
    else if (opts.verb === 'aim') {
        const read = aim(opts);
        console.log(JSON.stringify(read));
        if (!read.isAimed) return 1;
    } else if (opts.verb === 'shot')
        console.log(run('herdr-app', ['shot', opts.file], probe).out);
    else if (opts.verb === 'status')
        console.log(run('herdr-app', ['status'], probe).out);
    else {
        const pid = probePid();
        if (pid) process.kill(Number(pid));
        writeFileSync(join(PROBE_HOME, 'probe.pid'), '');
        console.log(pid ? `closed ${pid}` : 'no probe runs');
    }
    return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href)
    process.exitCode = main(process.argv.slice(2));

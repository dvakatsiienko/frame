// Lands our herdr mods from frame into herdr's mods folder as real folders: herdr reloads a real folder on save and
// never a link, so frame stays the source and one landing write reaches dima's window.
// Usage: bun run herdr-mods:land <mod> [--dry] · bun run herdr-mods:land --watch [mod…] · bun run herdr-mods:land --layout|--theme <name>
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
    copyFileSync,
    existsSync,
    lstatSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    readdirSync,
    renameSync,
    rmSync,
    statSync,
    watch,
    writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { ownHerdrTypes } from './herdr-mods-typecheck.ts';

// both roots move for a test's fixture home; herdr itself reads HERDR_APP_HOME the same way
const sourceRoot =
    process.env.HERDR_MODS_SOURCE ??
    join(resolve(import.meta.dirname, '..'), 'home/.config/herdr-app/mods');
const targetRoot = join(
    process.env.HERDR_APP_HOME ?? join(homedir(), '.config/herdr-app'),
    'mods',
);
// the layouts and themes that are frame's to write; every other one in herdr's home is his, or herdr's own
const OWNED = {
    layouts: ['playground', 'itrout'],
    themes: ['itrout-light', 'itrout-dark'],
} as const;
type OwnedKind = keyof typeof OWNED;
// what each owned file looked like when frame last wrote it: a live file still equal to it is ours to replace
const recordRoot =
    process.env.HERDR_LAND_RECORD ??
    join(homedir(), '.local/state/x/herdr-land');
// a save settles this long before it lands, so an editor's burst of writes reaches his window as one
const SETTLE_MS = 400;
const SWEEP_MS = 1000;
// code two mods share lives once here; a mod lists what it takes in its mod.json `shared` (herdr/docs/adr/0002)
const SHARED = '_shared';

const args = process.argv.slice(2);
const named = args.filter((a) => !a.startsWith('--'));
if (args.includes('--help') || (!named.length && !args.includes('--watch'))) {
    console.log(
        'usage: bun run herdr-mods:land <mod> [--dry]   (--dry: check a staged copy, copy nothing)',
    );
    console.log('       bun run herdr-mods:land --watch [mod…]');
    console.log(
        `       bun run herdr-mods:land --layout <${OWNED.layouts.join('|')}> [--dry]`,
    );
    console.log(
        `       bun run herdr-mods:land --theme <${OWNED.themes.join('|')}> [--dry]   (replaced only while it is still what frame last wrote)`,
    );
    console.log(
        `  copies ${sourceRoot}/<mod> into ${targetRoot}/<mod>, changed files only; --watch lands each save that passes herdr-app check`,
    );
    process.exit(args.includes('--help') ? 0 : 2);
}

const ownedKind: OwnedKind | null = args.includes('--layout')
    ? 'layouts'
    : args.includes('--theme')
      ? 'themes'
      : null;
if (ownedKind) {
    if (!landOwned(ownedKind, named[0] ?? '', args.includes('--dry')))
        process.exit(1);
} else if (args.includes('--watch'))
    watchMods(named.length ? named : ourMods());
else {
    warnWhenMainIsBehind();
    if (!land(named[0] ?? '', args.includes('--dry'))) process.exit(1);
}

// a land from main behind origin copies an older build into his window (1 Dec: the ⌘W confirm landed a merge late)
function warnWhenMainIsBehind() {
    if (process.env.HERDR_MODS_SOURCE) return;
    const git = (...argv: string[]) =>
        spawnSync('git', ['-C', sourceRoot, ...argv], {
            encoding: 'utf8',
        }).stdout.trim();
    if (git('branch', '--show-current') !== 'main') return;
    const behind = Number(git('rev-list', '--count', 'HEAD..origin/main'));
    if (behind > 0)
        console.log(
            `herdr-mods:land: ⚠️ this checkout is ${behind} commit(s) behind origin/main, so the land copies an older build: run \`x lane merge-main\` first`,
        );
}

function ourMods() {
    return readdirSync(sourceRoot, { withFileTypes: true })
        .filter(
            (e) =>
                e.isDirectory() &&
                existsSync(join(sourceRoot, e.name, 'mod.json')),
        )
        .map((e) => e.name);
}

function watchMods(mods: string[]) {
    for (const mod of mods) {
        let timer: NodeJS.Timeout | undefined;
        let seen = newest(mod);
        const settle = () => {
            clearTimeout(timer);
            timer = setTimeout(() => {
                seen = newest(mod);
                const why = checkStaged(mod);
                if (why) {
                    console.log(
                        `herdr-mods:land: ${stamp()} ${mod} held, check failed: ${why}`,
                    );
                    return;
                }
                land(mod, false, true);
            }, SETTLE_MS);
        };
        for (const folder of [mod, SHARED].filter((f) =>
            existsSync(join(sourceRoot, f)),
        ))
            watch(
                join(sourceRoot, folder),
                { recursive: true },
                (_event, file) => {
                    if (file && isLanded(String(file).split('/').pop() ?? ''))
                        settle();
                },
            );
        // FSEvents drops some saves (a write right after the watch starts, a rename over the file): a sweep by mtime
        // lands what the events missed
        setInterval(() => {
            if (newest(mod) > seen) settle();
        }, SWEEP_MS);
    }
    // printed once every mod's baseline is read, so a save after this line is always newer than it
    console.log(
        `herdr-mods:land: watching ${mods.join(', ')}, pid ${process.pid}`,
    );
}

function newest(mod: string) {
    const files = filesOf(mod);
    return typeof files === 'string'
        ? Date.now()
        : Math.max(0, ...[...files.values()].map((p) => statSync(p).mtimeMs));
}

/**
 * what a mod lands, by name: its own files herdr reads, then each shared file its mod.json lists; a reason string when
 * its mod.json is not valid json, a listed file is missing, or the mod keeps its own copy of one, which would drift
 */
function filesOf(mod: string): Map<string, string> | string {
    const source = join(sourceRoot, mod);
    const ownTypes = ownHerdrTypes(readdirSync(source));
    if (ownTypes.length)
        return `${ownTypes.map((name) => `${mod}/${name}`).join(', ')}: a mod keeps no copy of herdr's types, trash it`;
    const files = new Map(
        readdirSync(source, { withFileTypes: true })
            .filter((e) => e.isFile() && isLanded(e.name))
            .map((e) => [e.name, join(source, e.name)] as const),
    );
    let listed: unknown;
    try {
        listed = JSON.parse(
            readFileSync(join(source, 'mod.json'), 'utf8'),
        ).shared;
    } catch (err) {
        // a mod.json caught mid-save is a reason to hold, never a throw that ends the watcher
        return `${mod}/mod.json is not valid json: ${err instanceof Error ? err.message : err}`;
    }
    for (const name of Array.isArray(listed) ? listed.map(String) : []) {
        if (files.has(name))
            return `${mod} keeps its own ${name}, which ${SHARED}/ holds: trash the copy`;
        const path = join(sourceRoot, SHARED, name);
        if (!existsSync(path))
            return `${mod} lists ${name}, missing from ${SHARED}/`;
        files.set(name, path);
    }
    return files;
}

/**
 * `herdr-app check` on the mod as herdr would read it, in a temp folder: the check writes herdr's type files and a
 * jsconfig.json into the folder it checks, so it never runs on the frame folder. the first line of why it failed, or
 * null
 */
function checkStaged(mod: string) {
    const staged = stage(mod);
    if (typeof staged === 'string') return staged;
    try {
        const checked = Bun.spawnSync(['herdr-app', 'check', staged.dir]);
        return checked.success
            ? null
            : `${checked.stdout}${checked.stderr}`.trim().split('\n')[0] ||
                  'herdr-app check failed';
    } catch (error) {
        // bun throws where node's spawnSync returned: herdr-app not on the PATH
        return (error as Error).message;
    } finally {
        staged.done();
    }
}

/** the mod as herdr would read it, its shared files beside its own, in a temp folder `herdr-app check` can read */
function stage(mod: string) {
    const files = filesOf(mod);
    if (typeof files === 'string') return files;
    const dir = join(mkdtempSync(join(tmpdir(), 'herdr-mods-land-')), mod);
    mkdirSync(dir);
    for (const [name, path] of files) copyFileSync(path, join(dir, name));
    return {
        dir,
        done: () => rmSync(join(dir, '..'), { force: true, recursive: true }),
    };
}

// what herdr reads; tests, types and editor config stay in frame
function isLanded(name: string) {
    return (
        Boolean(name) &&
        !name.startsWith('.') &&
        !name.endsWith('.test.ts') &&
        !name.endsWith('.d.ts') &&
        name !== 'jsconfig.json'
    );
}

/** @param isChecked the watcher checked this save's staged copy already */
function land(mod: string, isDry: boolean, isChecked = false) {
    const source = join(sourceRoot, mod);
    const target = join(targetRoot, mod);
    if (!existsSync(join(source, 'mod.json'))) {
        console.error(`herdr-mods:land: no mod.json in ${source}`);
        return false;
    }
    const stat = lstatOrNull(target);
    const isLink = stat?.isSymbolicLink() ?? false;
    if (stat && !isLink && !stat.isDirectory()) {
        console.error(
            `herdr-mods:land: ${target} is neither a link nor a folder`,
        );
        return false;
    }
    const files = filesOf(mod);
    if (typeof files === 'string') {
        console.error(`herdr-mods:land: ${files}`);
        return false;
    }
    const why = isChecked ? null : checkStaged(mod);
    if (why) {
        console.error(`herdr-mods:land: ${mod} check failed: ${why}`);
        return false;
    }
    const changed = [...files.keys()]
        .filter((name) => {
            const now = join(target, name);
            return (
                isLink ||
                !existsSync(now) ||
                !readFileSync(now).equals(readFileSync(files.get(name) ?? ''))
            );
        })
        // main.js lands last: herdr reloads a mod when its main.js changes, and a main.js landed before a new file it
        // imports kept the old build on screen
        .sort((a, b) => Number(a === 'main.js') - Number(b === 'main.js'));
    const plan = [
        ...(isLink ? [`trash the link ${target}`] : []),
        ...changed.map((name) => `copy ${name}`),
    ];
    if (!plan.length) {
        console.log(
            `herdr-mods:land: ${mod} is already landed, nothing to write`,
        );
        return true;
    }
    for (const line of plan)
        console.log(`herdr-mods:land: ${isDry ? 'would ' : ''}${line}`);
    if (isDry) return true;

    if (isLink) {
        const trashed = Bun.spawnSync(['trash', target]);
        if (!trashed.success) {
            console.error(
                `herdr-mods:land: trash failed: ${trashed.stderr.toString().trim()}`,
            );
            return false;
        }
    }
    mkdirSync(target, { recursive: true });
    // each file lands whole: written beside its target, then renamed over it, so herdr never reads half a file
    for (const name of changed) {
        const temp = join(target, `.${name}.landing`);
        copyFileSync(files.get(name) ?? '', temp);
        renameSync(temp, join(target, name));
    }
    console.log(
        `herdr-mods:land: ${stamp()} ${mod} landed, ${changed.length} file(s)`,
    );
    return true;
}

/**
 * a layout or theme of ours into herdr's home: a new file is copied; one there is replaced only while it is still what
 * frame last wrote, since a change he made in the app would be lost otherwise
 */
function landOwned(kind: OwnedKind, name: string, isDry: boolean) {
    const refuse = (why: string) => {
        console.error(`herdr-mods:land: ${why}`);
        return false;
    };
    if (!(OWNED[kind] as readonly string[]).includes(name))
        return refuse(
            `«${name}» is not one of the ${kind} frame lands (${OWNED[kind].join(', ')}): his own are his`,
        );
    const source = join(sourceRoot, '..', kind, `${name}.json`);
    const target = join(targetRoot, '..', kind, `${name}.json`);
    const record = join(recordRoot, `${kind}-${name}.sha256`);
    const ours = readFileSync(source);
    if (existsSync(target)) {
        const live = readFileSync(target);
        if (live.equals(ours)) {
            if (!isDry) writeRecord(record, ours);
            console.log(
                `herdr-mods:land: ${name} is already landed, nothing to write`,
            );
            return true;
        }
        const last = existsSync(record)
            ? readFileSync(record, 'utf8').trim()
            : null;
        if (last !== sha(live))
            return refuse(
                `${target} was changed outside frame since frame last wrote it, left as it is: fold the change into ${source} first`,
            );
    }
    console.log(`herdr-mods:land: ${isDry ? 'would ' : ''}copy ${target}`);
    if (isDry) return true;
    mkdirSync(join(targetRoot, '..', kind), { recursive: true });
    const temp = join(targetRoot, '..', kind, `.${name}.landing`);
    copyFileSync(source, temp);
    renameSync(temp, target);
    writeRecord(record, ours);
    return true;
}

function sha(data: Buffer) {
    return createHash('sha256').update(data).digest('hex');
}

function writeRecord(record: string, data: Buffer) {
    mkdirSync(recordRoot, { recursive: true });
    writeFileSync(record, `${sha(data)}\n`);
}

function stamp() {
    return new Date().toTimeString().slice(0, 8);
}

function lstatOrNull(path: string) {
    try {
        return lstatSync(path);
    } catch {
        return null;
    }
}

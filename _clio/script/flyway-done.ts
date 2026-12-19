// keeps a flyway readable: a finished line leaves into the done note, a new line lands in its kind's place.
// usage: node flyway-done.ts <PK-N> <n> | <PK-N> --add '<line>' [--his-word] | <PK-N> --sort | <PK-N> --check | --sweep [--today YYYY-MM-DD]
import { execFileSync } from 'node:child_process';
import {
    existsSync,
    readFileSync,
    readdirSync,
    renameSync,
    writeFileSync,
} from 'node:fs';
import path from 'node:path';

import {
    appendArchive,
    archivePath,
    lineSet,
    notesOf,
    readArchive,
    splitNotes,
} from './flyway-notes.ts';

const pocket =
    process.env.FLYWAY_POCKET ?? path.resolve(import.meta.dirname, '..');
const pocketDir = path.join(pocket, 'pocket');
const FLYWAY_ITEM = /^title: ['"]?flyway: /m;
const kinds = ['open', 'waits', 'dated', 'later'] as const;
const DATED_ON = / — on: (\d{4}-\d{2}-\d{2})\b/;
const NAMED_ID = /\b(?:PK|FRM|BYT)-\d+\b/g;
const CLOSED_STATES = new Set(['done', 'Done', 'Canceled', 'Duplicate']);
const usage =
    "usage: node flyway-done.ts <PK-N> <n> | <PK-N> --add '<line>' | <PK-N> --sort | <PK-N> --check | --sweep [--today YYYY-MM-DD]";

export function flywayKind(text: string): (typeof kinds)[number] {
    const body = text.replace(LINE_ID, '');
    if (body.startsWith('🦥')) return 'later';
    if (body.startsWith('📅')) return 'dated';
    if (body.startsWith('⏳')) return 'waits';
    return 'open';
}

// a line's id, f1, f2 …, is minted once and never reused, so «f5» names one line for good (dima, PK-346:W83); backlog's #n shifts on every clear
const LINE_ID = /^f(\d+) /;

export function flywayLines(text: string): FlywayLine[] {
    return [...text.matchAll(/^- \[([ x])\] #(\d+) (.+)$/gm)].map(
        ([, mark, n, line = '']) => {
            const id = line.match(LINE_ID)?.[0].trim();
            return {
                done: mark === 'x',
                n: Number(n),
                ref: id ?? `#${n}`,
                text: line,
            };
        },
    );
}

// a tail is an open line clio can close alone: no wait, no date, and not marked «— with: dima» (a grill, a walk with him);
// the marker is explicit, since a word match let any line naming him slip the cap
export const TAIL_CAP = 5;
const HIS = / — with: dima\b/;
export function isTail(text: string): boolean {
    return flywayKind(text) === 'open' && !HIS.test(text);
}
// a tail carries the day it was parked, so the pocket check can red one left past that day
export const PARKED = / — parked: (\d{4}-\d{2}-\d{2})$/;
export function parkedTails(lines: FlywayLine[]): FlywayLine[] {
    return lines.filter((line) => !line.done && isTail(line.text));
}

// the next id: one past every id a line or a done note of this item ever carried, the notes moved to its archive included
export function nextLineId(item: string, archive = ''): number {
    const used = [
        ...`${item}\n${archive}`.matchAll(
            /^- \[[ x]\] #\d+ f(\d+) |^\s*done [^:]+:\d{2}: f(\d+) /gm,
        ),
    ].map(([, line, done]) => Number(line ?? done));
    return Math.max(0, ...used) + 1;
}

// every flyway sits on the pocket's top in thread order (dima, 2026-11-09): main 1000, wing N 1000 + N; 1000–1099 are theirs
export const FLYWAY_SLOTS = 100;
export function flywayOrdinal(title: string): number | undefined {
    const thread = title.match(/^flyway: (?:main|wing ([1-9]\d?))$/);
    return thread ? 1000 + Number(thread[1] ?? 0) : undefined;
}

// the date a 📅 line waits for, empty when it names none
export function flywayDate(text: string): string {
    return text.match(DATED_ON)?.[1] ?? '';
}

// the unticked lines of these flyways that share 3 or more words of 4+ letters with a line about to be added
export function similarLines(
    added: string,
    flyways: { id: string; text: string }[],
): string[] {
    const words = (line: string) =>
        new Set(
            line
                .replace(NAMED_ID, '')
                .toLowerCase()
                .match(/\p{L}{4,}/gu),
        );
    const mine = words(added);
    return flyways.flatMap(({ id, text }) =>
        flywayLines(text)
            .filter(
                (l) =>
                    !l.done &&
                    [...words(l.text)].filter((w) => mine.has(w)).length >= 3,
            )
            .map(
                (l) =>
                    `similar open line: ${id} ${l.ref}: ${l.text.slice(0, 80)}`,
            ),
    );
}

// a stable sort: open lines keep their own order, then waits, then dated by date, then later
export function flywaySorted(lines: string[]): string[] {
    const rank = (line: string) => kinds.indexOf(flywayKind(line));
    return lines
        .map((line, index) => ({ index, line }))
        .sort(
            (a, b) =>
                rank(a.line) - rank(b.line) ||
                flywayDate(a.line).localeCompare(flywayDate(b.line)) ||
                a.index - b.index,
        )
        .map(({ line }) => line);
}

// moves the note blocks dated before today into the item's archive and returns how many moved; 0 when the file changed meanwhile
export function sweepFlyway(
    file: string,
    today: string,
    afterAppend: () => void = () => {},
): number {
    const text = readFileSync(file, 'utf8');
    const { kept, moved } = splitNotes(text, today);
    if (moved.length === 0) return 0;
    const id = path.basename(file).match(/^pk-\d+/i)?.[0] ?? '';
    // the item sits in the pocket's tasks/, so the pocket is two levels up
    const dir = path.dirname(path.dirname(file));
    appendArchive(dir, id, moved);
    // every note line lives in the item or its archive before the item is cut
    const held = [kept, readArchive(dir, id)].map(lineSet);
    const lost = [...lineSet(notesOf(text))].filter(
        (line) => !held.some((lines) => lines.has(line)),
    );
    if (lost.length > 0)
        throw new Error(
            `${id}: ${lost.length} note line(s) in neither the item nor its archive, left whole`,
        );
    afterAppend();
    // another thread wrote the item since it was read: the next sweep gets it
    if (readFileSync(file, 'utf8') !== text) return 0;
    const temp = path.join(path.dirname(file), `.sweep-${process.pid}`);
    writeFileSync(temp, kept);
    renameSync(temp, file);
    return moved.length;
}

function sweepAll(today: string) {
    const dir = path.join(pocketDir, 'tasks');
    for (const name of readdirSync(dir).filter((f) => f.endsWith('.md'))) {
        const file = path.join(dir, name);
        if (!FLYWAY_ITEM.test(readFileSync(file, 'utf8'))) continue;
        const id = name.match(/^pk-\d+/i)?.[0] ?? '';
        try {
            const moved = sweepFlyway(file, today);
            if (moved)
                console.log(
                    `${id.toUpperCase()}: ${moved} note block(s) moved to ${path.relative(pocket, archivePath(pocketDir, id))}`,
                );
        } catch (error) {
            console.error((error as Error).message);
            process.exitCode = 1;
        }
    }
}

if (import.meta.main) {
    const [rawId, mode, value] = process.argv.slice(2);
    const id = rawId?.toUpperCase() ?? '';
    if (rawId !== '--sweep' && (!/^PK-\d+$/.test(id) || !mode)) fail(usage);
    if (rawId === '--sweep') {
        const today = mode
            ? mode === '--today'
                ? (value ?? '')
                : ''
            : new Date().toLocaleDateString('sv');
        if (!/^\d{4}-\d\d-\d\d$/.test(today)) fail(usage);
        sweepAll(today);
    } else if (mode === '--add') {
        if (!value) fail(usage);
        // dima's tick, 2026-11-24: at the cap a tail is closed before another is parked; his word lifts it
        const parked = parkedTails(flywayLines(read(id)));
        if (
            isTail(value) &&
            parked.length >= TAIL_CAP &&
            !process.argv.includes('--his-word')
        )
            fail(
                `${id} holds ${parked.length} tails, the cap is ${TAIL_CAP}: close one first (${parked.map((line) => line.ref).join(', ')}); --his-word only when dima lifted the cap`,
            );
        if (isTail(value))
            console.log(`tails parked: ${parked.length + 1} of ${TAIL_CAP}`);
        const dir = path.join(pocket, 'pocket', 'tasks');
        const flyways = readdirSync(dir)
            .map((f) => ({
                id: f.match(/^pk-\d+/i)?.[0].toUpperCase() ?? '',
                text: readFileSync(path.join(dir, f), 'utf8'),
            }))
            .filter(({ text }) => FLYWAY_ITEM.test(text));
        for (const similar of similarLines(value, flyways))
            console.log(similar);
        rewrite(id, [value]);
    } else if (mode === '--sort') {
        rewrite(id, []);
    } else if (mode === '--check') {
        const lines = flywayLines(read(id));
        const { closed, report } = checkReport(
            lines,
            namedStates(...lines.map((l) => l.text)),
        );
        for (const line of report) console.log(line);
        if (closed)
            fail(
                `${closed} line(s) name a closed home: clear each with node flyway-done.ts ${id} <n>, or reword it to its live step`,
            );
    } else if (mode) {
        const item = read(id);
        const line = flywayLines(item).find((l) =>
            /^f\d+$/.test(mode) ? l.ref === mode : l.n === Number(mode),
        );
        if (!line) fail(`${id} has no line ${mode}`);
        const states = namedStates(line.text);
        const proof = states.length
            ? ` (${states.map((s) => `${s.id} ${s.state}`).join(', ')})`
            : '';
        const note = `done ${stamp()}: ${line.text}${proof}`;
        // a flyway's done note goes to its archive first: if the edit fails the note is kept, never lost
        const isFlyway = FLYWAY_ITEM.test(item);
        if (isFlyway) appendArchive(pocketDir, id, [note]);
        edit(id, [
            '--remove-ac',
            String(line.n),
            ...(isFlyway ? [] : ['--append-notes', note]),
        ]);
        console.log(`${id} ${line.ref} → done note${proof}`);
        for (const s of states.filter((s) => !CLOSED_STATES.has(s.state)))
            console.error(
                `check: ${s.id} is still ${s.state}; the step this line names must have landed`,
            );
    }
}

// one backlog edit removes every line and adds the sorted set, so a failed call leaves the flyway whole
function rewrite(id: string, added: string[]) {
    const item = read(id);
    const lines = flywayLines(item);
    const ticked = lines.find((l) => l.done);
    if (ticked)
        fail(
            `${id} ${ticked.ref} is ticked: move it first, node flyway-done.ts ${id} ${ticked.ref}`,
        );
    const open = lines.map((l) => l.text);
    let next = nextLineId(item, readArchive(pocketDir, id));
    const withId = (line: string) =>
        LINE_ID.test(line) ? line : `f${next++} ${line}`;
    // a tail parked before the stamp existed gets today's at the first write, so none stays unseen
    const withDay = (line: string) =>
        isTail(line) && !PARKED.test(line)
            ? `${line} — parked: ${stamp().slice(0, 10)}`
            : line;
    const sorted = flywaySorted([...open, ...added].map(withId).map(withDay));
    if (!added.length && sorted.every((line, i) => line === open[i])) return;
    edit(id, [
        ...lines.flatMap((l) => ['--remove-ac', String(l.n)]),
        ...sorted.flatMap((line) => ['--ac', line]),
    ]);
    console.log(
        `${id} ${added.length ? 'line added, ' : ''}sorted: open, then ⏳, then 📅 by date, then 🦥`,
    );
}

function namedStates(...texts: string[]): NamedState[] {
    const ids = [...new Set(texts.flatMap((t) => t.match(NAMED_ID) ?? []))];
    const tickets = ids.filter((i) => !i.startsWith('PK-'));
    const found: NamedState[] = tickets.length
        ? (JSON.parse(
              execFileSync('x', ['linear', 'read', ...tickets], {
                  encoding: 'utf8',
              }),
          ).data?.tickets ?? [])
        : [];
    return ids.map((named) => ({
        id: named,
        state: named.startsWith('PK-')
            ? (readMaybe(named)?.match(/^status: (\S+)/m)?.[1] ?? 'unknown')
            : (found.find((f) => f.id === named)?.state ?? 'unknown'),
    }));
}

// every open line beside the live state of each id it names, so a sync judges by the home, never by recall
export function checkReport(lines: FlywayLine[], states: NamedState[]) {
    const stateOf = new Map(states.map((s) => [s.id, s.state]));
    let closed = 0;
    const report = lines
        .filter((l) => !l.done)
        .map((l) => {
            const ids = [...new Set(l.text.match(NAMED_ID) ?? [])];
            const named = ids.map((i) => `${i} ${stateOf.get(i) ?? 'unknown'}`);
            const isClosed = ids.some((i) =>
                CLOSED_STATES.has(stateOf.get(i) ?? ''),
            );
            // a dated read after a ticket's close is its live step, shown but never counted
            const isDatedRead = isClosed && flywayKind(l.text) === 'dated';
            if (isClosed && !isDatedRead) closed++;
            const mark = isDatedRead
                ? '🟡'
                : isClosed
                  ? '🔴'
                  : ids.length
                    ? '🟢'
                    : '⚪';
            const home = ids.length
                ? named.join(', ')
                : 'no id: read its own home';
            return `${mark} ${l.ref} ${l.text.replace(LINE_ID, '').slice(0, 70)} → ${home}`;
        });
    return { closed, report };
}

function read(id: string): string {
    return readMaybe(id) ?? fail(`${id} is not in the pocket`);
}

// an archived item has left tasks/, so its state reads as done
function readMaybe(id: string): string | undefined {
    for (const sub of ['tasks', 'completed', path.join('archive', 'tasks')]) {
        const dir = path.join(pocket, 'pocket', sub);
        if (!existsSync(dir)) continue;
        const file = readdirSync(dir).find((f) =>
            f.toLowerCase().startsWith(`${id.toLowerCase()} `),
        );
        if (file)
            return sub === 'tasks'
                ? readFileSync(path.join(dir, file), 'utf8')
                : 'status: done\n';
    }
    return undefined;
}

function edit(id: string, args: string[]) {
    execFileSync('backlog', ['task', 'edit', id, ...args], {
        encoding: 'utf8',
        env: { ...process.env, BACKLOG_CWD: pocket },
    });
}

function stamp(): string {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

function fail(message: string): never {
    console.error(message);
    process.exit(2);
}

/* Types */

interface FlywayLine {
    done: boolean;
    n: number;
    ref: string;
    text: string;
}

interface NamedState {
    id: string;
    state: string;
}

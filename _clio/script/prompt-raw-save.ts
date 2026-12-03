// clio's UserPromptSubmit hook: every prompt dima types lands raw in a day file outside every repo (frame is public),
// so a wish folded from it is groomed from his exact words (pm revamp grill 8, dima's W59, o88, o93)
import { spawn } from 'node:child_process';
import {
    appendFileSync,
    copyFileSync,
    existsSync,
    mkdirSync,
    readFileSync,
    readdirSync,
} from 'node:fs';
import path from 'node:path';

import { ungroomedPrompts, ungroomedSteersToday } from './prompt-groom.ts';
import { threadOf } from './session-registry.ts';

const rawRoot =
    process.env.PROMPT_RAW_DIR ??
    path.join(process.env.HOME ?? '', '.local/state/clio/prompts');
// the fleet's own traffic arrives as a prompt too: a peer, a wake, a background task, a slash command's echo
const FLEET = [
    '<cross-session-message',
    '[Cross-session idle notice]',
    '<task-notification>',
    '<local-command',
    '<command-name>',
    '<command-message>',
];
// the app prepends notices (a fork's turn end) to his own prompt, so a reminder block never decides whose it is
const REMINDER = /<system-reminder>[\s\S]*?<\/system-reminder>/g;

export function dimasText(prompt: string) {
    const text = prompt.replace(REMINDER, '').trim();
    return text && !FLEET.some((mark) => text.startsWith(mark))
        ? text
        : undefined;
}

// the groom gate every prompt, not only at a siesta: the day's prompts older than 10 minutes and its orbit steers with no groom
export function groomNudge(
    dayText: string,
    day: string,
    now: string,
    noWishText: string,
    steerIds: string[] = [],
) {
    const late = [
        ...ungroomedPrompts(dayText, day, now, noWishText).map((p) => p.hhmm),
        ...steerIds,
    ];
    return late.length > 0
        ? `🔴 ${late.length} prompt(s) or steer(s) ungroomed: ${late.join(' ')} — node script/prompt-groom.ts <HH:MM|oN>, or a no-wish line`
        : undefined;
}

// the flyways' reds on every prompt, five at most; a check that threw or ran long says so, never silence
export const FLYWAY_SHOWN = 5;
export function flywayNudge(check: () => string): string[] {
    try {
        const reds = check()
            .split('\n')
            .filter((line) => line.startsWith('🔴'));
        return [
            ...reds.slice(0, FLYWAY_SHOWN),
            ...(reds.length > FLYWAY_SHOWN
                ? [`… and ${reds.length - FLYWAY_SHOWN} more`]
                : []),
        ];
    } catch (error) {
        const why = error instanceof Error ? error.message : String(error);
        return [`🟡 flyway not checked: ${why.split('\n')[0]}`];
    }
}

// the check costs 2.3 s, so a prompt reads the last run's answer and leaves a fresh run going behind it:
// a red shows one prompt late, and no prompt waits for it
// one run at a time, 20 s at most: a hung check is told, never read as green, and never piles up
const LEAVE_A_RUN =
    'find "$2.lock" -maxdepth 0 -mmin +1 -exec rmdir {} + 2>/dev/null; mkdir "$2.lock" 2>/dev/null || exit 0; timeout 20 node "$1" --flyway > "$2.$$" 2>/dev/null || echo "🔴 $3 not checked: the last background run failed" >> "$2.$$"; mv "$2.$$" "$2"; rmdir "$2.lock"';
export function lastFlywayCheck(
    file: string,
    own: string,
    script = path.join(import.meta.dirname, 'pocket-check.ts'),
) {
    const last = existsSync(file) ? readFileSync(file, 'utf8') : '';
    mkdirSync(path.dirname(file), { recursive: true });
    spawn('sh', ['-c', LEAVE_A_RUN, 'sh', script, file, own], {
        detached: true,
        stdio: 'ignore',
    }).unref();
    return last;
}

// measured over his raw prompts 10-30 → 11-03: these hit only personal chores; «order», «card», «subscription»,
// «anthropic», «plan» and «billing» hit fleet prompts too, so they stay out
const PERSONAL_CHORE =
    /\b(email|buy|auto-renew|refund|invoice|recruiter|tax|bank)\b/i;

// a personal chore mixed into a running lane's thread is offered a wing, one line
export function wingNudge(text: string, home: string) {
    return PERSONAL_CHORE.test(text) && isLaneLive(home)
        ? '🪽 a wing? a personal chore while a lane runs — `clio:wing` keeps it out of the lane'
        : undefined;
}

// a live lane is a live session whose registry name carries codie
function isLaneLive(home: string) {
    const dir = path.join(home, '.claude/sessions');
    if (!existsSync(dir)) return false;
    return readdirSync(dir)
        .filter((f) => /^\d+\.json$/.test(f))
        .some((f) => {
            const name = registryName(path.join(dir, f));
            return (
                Boolean(name?.includes('codie')) &&
                isAlive(Number.parseInt(f, 10))
            );
        });
}

// a registry file cc is mid-writing reads as no name, never a crash of the prompt hook
function registryName(file: string) {
    try {
        return (JSON.parse(readFileSync(file, 'utf8')) as { name?: string })
            .name;
    } catch {
        return undefined;
    }
}

function isAlive(pid: number) {
    try {
        process.kill(pid, 0);
        return true;
    } catch {
        return false;
    }
}

export function entryFor(prompt: string, at: Date) {
    const hh = String(at.getHours()).padStart(2, '0');
    const mm = String(at.getMinutes()).padStart(2, '0');
    return `## ${hh}:${mm}\n\n${prompt.trim()}\n\n`;
}

// what dima types in herdr mid-turn reaches the agent but never this hook; the chat app's mod keeps it in a joins file
// a row no turn took yet can still be edited or taken back, so it is logged only once `handed` holds it; no set logs all
export function newJoins(
    joinsText: string,
    seen: ReadonlySet<string>,
    handed?: ReadonlySet<string>,
) {
    const known = new Set(seen);
    const fresh: { id: string; text: string }[] = [];
    for (const line of joinsText.split('\n')) {
        try {
            const { id, text } = JSON.parse(line) as {
                id?: unknown;
                text?: unknown;
            };
            if (
                typeof id === 'string' &&
                typeof text === 'string' &&
                text.trim() &&
                !known.has(id) &&
                (handed?.has(id) ?? true)
            ) {
                known.add(id);
                fresh.push({ id, text });
            }
        } catch {
            // a torn or non-JSON line is skipped
        }
    }
    return fresh;
}

// the rows a turn took or joined, as x-mod-stash publishes them for herdr; unreadable → undefined, so no word of his is lost
export function handedJoins(sessionId: string) {
    const dir = path.join(process.env.HOME ?? '', '.claude/shelf/herdr-state');
    try {
        const { joins } = JSON.parse(
            readFileSync(path.join(dir, `${sessionId}.json`), 'utf8'),
        ) as { joins?: { joined?: string[]; taken?: string[] } };
        return (
            joins && new Set([...(joins.joined ?? []), ...(joins.taken ?? [])])
        );
    } catch {
        return undefined;
    }
}

// herdr writes a message's files as its last lines, one backslash before each special character (attach.js `promptPath`);
// each still there is copied beside the day file and its line names the copy, since a shot's own folder is cleaned
export function keptFiles(text: string, id: string, dir: string) {
    const lines = text.split('\n');
    for (let i = lines.length - 1; i >= 0; i--) {
        const source = (lines[i] ?? '').replace(/\\(.)/gu, '$1');
        if (!path.isAbsolute(source) || !existsSync(source)) break;
        const copy = path.join(dir, `${id}-${i}-${path.basename(source)}`);
        try {
            mkdirSync(dir, { recursive: true });
            copyFileSync(source, copy);
            lines[i] = copy;
        } catch {
            // a folder or an unreadable file keeps its own path
        }
    }
    return lines.join('\n');
}

// the first run of a session only marks the old lines seen, so a backfill never lands in today's file; never throws
function saveHerdrJoins(
    sessionId: string | undefined,
    file: string,
    now: Date,
) {
    try {
        if (!sessionId) return;
        const seenFile = path.join(
            rawRoot,
            '.herdr-joins-seen',
            `${sessionId}.txt`,
        );
        const isFirstRun = !existsSync(seenFile);
        const joinsFile = path.join(
            process.env.HERDR_JOINS_DIR ??
                path.join(process.env.HOME ?? '', '.claude/shelf/herdr-joins'),
            `${sessionId}.jsonl`,
        );
        const seen = isFirstRun
            ? []
            : readFileSync(seenFile, 'utf8').split('\n').filter(Boolean);
        const fresh = existsSync(joinsFile)
            ? newJoins(
                  readFileSync(joinsFile, 'utf8'),
                  new Set(seen),
                  handedJoins(sessionId),
              )
            : [];
        mkdirSync(path.dirname(seenFile), { recursive: true });
        if (!isFirstRun && fresh.length > 0) {
            mkdirSync(path.dirname(file), { recursive: true });
            appendFileSync(
                file,
                fresh
                    .map(({ id, text }) => {
                        const kept = keptFiles(
                            text,
                            id,
                            file.replace(/\.md$/, '-files'),
                        );
                        return entryFor(`(herdr-typed)\n${kept}`, now);
                    })
                    .join(''),
            );
        }
        appendFileSync(seenFile, fresh.map((j) => `${j.id}\n`).join(''));
    } catch {
        // a hook never throws: a missing or unreadable joins file is silence
    }
}

// a thread's turn cannot end while a prompt or steer of his waits past 10 minutes for a groom (dima's o76, 2026-11-09; FRM-680, 3 Dec)
export const GROOM_BLOCK_AT = 1;
export function groomBlock(
    dayText: string,
    day: string,
    now: string,
    noWishText: string,
    steerIds: string[] = [],
) {
    const [hh = 0, mm = 0] = now.split(':').map(Number);
    const minutes = Math.max(0, hh * 60 + mm - 10);
    const cutoff = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
    const late = [
        ...ungroomedPrompts(dayText, day, cutoff, noWishText).map(
            (p) => p.hhmm,
        ),
        ...steerIds,
    ];
    return late.length >= GROOM_BLOCK_AT
        ? `🔴 ${late.length} prompt(s) or steer(s) wait past 10 min for a groom: ${late.join(' ')}. groom them before the turn ends: node script/prompt-groom.ts <HH:MM|oN>, or prompt-groom.ts --no-wish <HH:MM|oN> '<why>'`
        : undefined;
}

const dayFile = (thread: string, now: Date) =>
    path.join(rawRoot, thread, `${now.toLocaleDateString('sv')}.md`);

// reads the whole transcript for the day's steers, so one call a prompt; the file alone is dayFile
function threadDay(thread: string, now: Date, transcriptPath?: string) {
    const day = now.toLocaleDateString('sv');
    const file = dayFile(thread, now);
    const noWish = path.join(
        process.env.PROMPT_GROOM_DIR ??
            path.join(process.env.HOME ?? '', '.local/state/clio/grooms'),
        thread,
        `${day}.no-wish.md`,
    );
    const noWishText = existsSync(noWish) ? readFileSync(noWish, 'utf8') : '';
    return {
        day,
        dayText: existsSync(file) ? readFileSync(file, 'utf8') : '',
        file,
        noWishText,
        now: now.toLocaleTimeString('sv').slice(0, 5),
        steerIds: ungroomedSteersToday(day, noWishText, transcriptPath).map(
            (s) => s.id,
        ),
    };
}

if (import.meta.main && process.argv[2] === '--stop') {
    const input = JSON.parse(readFileSync(0, 'utf8') || '{}') as {
        session_id?: string;
        stop_hook_active?: boolean;
        transcript_path?: string;
    };
    const thread = threadOf();
    if (thread !== undefined) {
        const now = new Date();
        saveHerdrJoins(input.session_id, dayFile(thread, now), now);
    }
    if (!input.stop_hook_active && thread !== undefined) {
        const d = threadDay(thread, new Date(), input.transcript_path);
        const reason = groomBlock(
            d.dayText,
            d.day,
            d.now,
            d.noWishText,
            d.steerIds,
        );
        if (reason) console.log(JSON.stringify({ decision: 'block', reason }));
    }
} else if (import.meta.main) {
    const {
        prompt = '',
        session_id,
        transcript_path,
    } = JSON.parse(readFileSync(0, 'utf8') || '{}') as {
        prompt?: string;
        session_id?: string;
        transcript_path?: string;
    };
    const text = dimasText(prompt);
    // a session that is no clio thread (a plain fork, a sidecar) keeps no log
    const thread = threadOf();
    if (thread !== undefined) {
        const now = new Date();
        saveHerdrJoins(session_id, dayFile(thread, now), now);
    }
    if (text && thread !== undefined) {
        const now = new Date();
        const file = dayFile(thread, now);
        mkdirSync(path.dirname(file), { recursive: true });
        const line = existsSync(file)
            ? readFileSync(file, 'utf8').split('\n').length
            : 1;
        appendFileSync(file, entryFor(text, now));
        console.log(`raw saved · ${file}:${line}`);
        const d = threadDay(thread, now, transcript_path);
        const nudge = groomNudge(
            d.dayText,
            d.day,
            d.now,
            d.noWishText,
            d.steerIds,
        );
        if (nudge) console.log(nudge);
        // each thread sees its own flyway's reds: main's are main's to fix, never a wing's noise
        const own = thread
            ? `flyway: wing ${thread.replace('wing-', '')}`
            : 'flyway: main';
        for (const line of flywayNudge(() =>
            lastFlywayCheck(
                path.join(
                    process.env.FLYWAY_CHECK_DIR ??
                        path.join(
                            process.env.HOME ?? '',
                            '.local/state/clio/flyway-check',
                        ),
                    `${thread || 'main'}.txt`,
                ),
                own,
            )
                .split('\n')
                .filter((red) => red.includes(own))
                .join('\n'),
        ))
            console.log(line);
        const wing = wingNudge(text, process.env.HOME ?? '');
        if (wing) console.log(wing);
    }
}

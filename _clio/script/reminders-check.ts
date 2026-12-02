// names each reminder whose trigger already fired (FRM-731): a done ticket, a closed github issue or pr, a passed date, a
// check that exits 0; it only names, a line still leaves by clio:remind's rules
// usage: node reminders-check.ts [file] — exit 1 when a line fired
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const RUN_TIMEOUT_MS = 20_000;
// a wish id (`FRM-491:W1787`) cites a line of his, never a trigger
const TICKET = /\b(?:FRM|BYT)-\d+\b(?!:W)/g;
const GITHUB = /github\.com\/([\w.-]+)\/([\w.-]+)\/(?:issues|pull)\/(\d+)/g;
const DUE = /\bdue: *(\d{4}-\d\d-\d\d)/;
const CHECK = /\bcheck: *`([^`]+)`/;
const TRIGGER_DIMA = /\btrigger: *dima\b/;
const SET = /\bset (\d{4}-\d\d-\d\d)/;
// a reminder waiting on no ticket, issue, date or check this long is a long-shelf todo (dima, 2 Dec: «not a reminder any more»)
const LONG_SHELF_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;
const CLOSED_TYPES = ['completed', 'canceled'];
const HEAD_CHARS = 90;

function daysBetween(from: string, to: string) {
    return (Date.parse(to) - Date.parse(from)) / DAY_MS;
}

export function fired(text: string, reads: Reads, today: string) {
    const lines = text
        .split('\n')
        .map((line, i) => ({ line, number: i + 1 }))
        .filter(({ line }) => line.startsWith('⏰'));
    const ids = [
        ...new Set(lines.flatMap(({ line }) => line.match(TICKET) ?? [])),
    ];
    const states = ids.length ? reads.tickets(ids) : new Map<string, string>();
    const reds: string[] = [];
    const yellows: string[] = [];
    for (const { line, number } of lines) {
        const reasons: string[] = [];
        const issues = [...line.matchAll(GITHUB)];
        for (const [, owner = '', repo = '', n = ''] of issues)
            if (reads.issue(owner, repo, n) === 'closed')
                reasons.push(`${owner}/${repo}#${n} closed`);
        const due = line.match(DUE)?.[1];
        if (due && due <= today) reasons.push(`due ${due}`);
        const check = line.match(CHECK)?.[1];
        if (check && reads.check(check))
            reasons.push(`check exits 0: ${check}`);
        // a ticket is the trigger only on a line with no other: beside an issue, a date, a check or his word it is context
        const byDima = TRIGGER_DIMA.test(line);
        const tickets =
            issues.length || due || check || byDima
                ? []
                : [...new Set(line.match(TICKET) ?? [])];
        const closed = tickets.filter((id) =>
            CLOSED_TYPES.includes(states.get(id) ?? ''),
        );
        // a line naming several tickets waits for all of them
        if (closed.length && closed.length === tickets.length)
            reasons.push(`${closed.join(', ')} closed`);
        const head = `line ${number}: ${line.slice(0, HEAD_CHARS)}`;
        const hasTrigger = tickets.length || issues.length || due || check;
        const set = line.match(SET)?.[1];
        if (reasons.length) reds.push(`🔴 ${head} — ${reasons.join('; ')}`);
        else if (
            !hasTrigger &&
            set &&
            daysBetween(set, today) > LONG_SHELF_DAYS
        )
            yellows.push(
                `🟡 ${head} — long-shelf, set ${set}: a todo now, move it to a ticket`,
            );
        else if (!hasTrigger && !byDima)
            yellows.push(`🟡 ${head} — no trigger`);
    }
    return { count: lines.length, reds, yellows };
}

function liveReads(home: string): Reads {
    return {
        check: (cmd) =>
            spawnSync('sh', ['-c', cmd], {
                stdio: 'ignore',
                timeout: RUN_TIMEOUT_MS,
            }).status === 0,
        issue: (owner, repo, n) => {
            const out = spawnSync(
                'gh',
                ['api', `repos/${owner}/${repo}/issues/${n}`],
                { encoding: 'utf8', timeout: RUN_TIMEOUT_MS },
            );
            return (
                (parsed(out.stdout) as { state?: string }).state ?? 'unknown'
            );
        },
        tickets: (ids) => {
            const out = spawnSync(
                path.join(home, '.local/bin/x'),
                ['linear', 'read', ...ids],
                { encoding: 'utf8', timeout: RUN_TIMEOUT_MS * 3 },
            );
            const data = parsed(out.stdout) as {
                data?: { tickets?: { id: string; stateType: string }[] };
            };
            return new Map(
                (data.data?.tickets ?? []).map((t) => [t.id, t.stateType]),
            );
        },
    };
}

function parsed(text: string): object {
    try {
        return (JSON.parse(text) as object) ?? {};
    } catch {
        return {};
    }
}

if (import.meta.main) {
    const file =
        process.argv[2] ??
        path.join(import.meta.dirname, '../memory/_reminders.md');
    const today = new Date().toLocaleDateString('sv-SE');
    const { count, reds, yellows } = fired(
        readFileSync(file, 'utf8'),
        liveReads(process.env.HOME ?? ''),
        today,
    );
    for (const line of [...reds, ...yellows]) console.log(line);
    console.log(
        reds.length
            ? `${reds.length} of ${count} reminders fired: act on each, then it leaves (clio:remind)`
            : `🟢 reminders: ${count} lines, none fired`,
    );
    process.exitCode = reds.length ? 1 : 0;
}

/* Types */

export type Reads = {
    check: (cmd: string) => boolean;
    issue: (owner: string, repo: string, n: string) => string;
    tickets: (ids: string[]) => Map<string, string>;
};

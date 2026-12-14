// what turbo did at each push (FRM-740): the push twin keeps every run summary in the state dir, and this reads them. no argument: per
// task its runs, its cache hits and its seconds; `--sha <sha>`: which tasks of that commit's pushes were hits
import { readFileSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const dir = join(
    process.env.X_STATE ?? join(homedir(), '.local/state/x'),
    'turbo-runs',
);
const runs = summaries(dir);
const shaAt = process.argv.indexOf('--sha');
const sha = shaAt === -1 ? undefined : process.argv[shaAt + 1];

if (shaAt !== -1 && !sha) {
    console.error('turbo-report: --sha takes a commit sha');
    process.exit(2);
}
if (!runs.length) {
    console.log(`turbo-report: no run summary in ${dir} yet`);
    process.exit(0);
}

if (sha) {
    const of = runs.filter((run) => run.scm?.sha?.startsWith(sha));
    if (!of.length) {
        console.log(`turbo-report: no push tested ${sha}`);
        process.exit(1);
    }
    for (const run of of) {
        console.log(`${run.file}: ${run.scm?.sha?.slice(0, 8)}`);
        for (const task of run.tasks)
            console.log(
                `  ${task.cache.status === 'HIT' ? 'hit ' : 'miss'} ${name(task)} ${seconds(task).toFixed(1)} s`,
            );
    }
    process.exit(0);
}

const byTask = new Map<
    string,
    { hits: number; runs: number; secs: number[] }
>();
for (const run of runs)
    for (const task of run.tasks) {
        const row = byTask.get(name(task)) ?? { hits: 0, runs: 0, secs: [] };
        row.runs++;
        if (task.cache.status === 'HIT') row.hits++;
        row.secs.push(seconds(task));
        byTask.set(name(task), row);
    }
console.log(`${runs.length} pushes, ${runs[0]?.file} to ${runs.at(-1)?.file}`);
for (const [task, row] of [...byTask].sort(([a], [b]) => a.localeCompare(b)))
    console.log(
        `${task}: ${row.hits} of ${row.runs} hits (${Math.round((100 * row.hits) / row.runs)} %), median ${median(row.secs).toFixed(1)} s, ${sum(row.secs).toFixed(0)} s in all`,
    );

// a file that fails to parse, or holds no task in turbo's shape, is named and left out: one bad summary never hides the rest
function summaries(from: string): Summary[] {
    let files: string[];
    try {
        files = readdirSync(from).filter((f) => f.endsWith('.json'));
    } catch {
        return [];
    }
    return files.sort().flatMap((file) => {
        try {
            const run = JSON.parse(
                readFileSync(join(from, file), 'utf8'),
            ) as Partial<Summary>;
            const tasks = (run.tasks ?? []).filter(
                (task) => task?.cache?.status && task.execution,
            );
            if (tasks.length) return [{ ...run, file, tasks }];
        } catch {}
        console.error(`turbo-report: ${file} holds no run summary, left out`);
        return [];
    });
}

function name(task: Task) {
    return task.taskId.replace(/^\/\/#/, '');
}

function seconds(task: Task) {
    return (task.execution.endTime - task.execution.startTime) / 1000;
}

function median(values: number[]) {
    const sorted = values.toSorted((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2
        ? (sorted[mid] ?? 0)
        : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

function sum(values: number[]) {
    return values.reduce((a, b) => a + b, 0);
}

/* Types */
interface Task {
    cache: { status: 'HIT' | 'MISS' };
    execution: { endTime: number; startTime: number };
    taskId: string;
}
interface Summary {
    file: string;
    scm?: { sha?: string };
    tasks: Task[];
}

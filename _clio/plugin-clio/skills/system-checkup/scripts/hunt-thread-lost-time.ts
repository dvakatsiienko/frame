// hunt-thread-lost-time's count: where every thread's tool calls spent their time, off the transcripts, no model
// usage: bun hunt-thread-lost-time.ts [--days 30] [--top 15]   a call's time is its result's stamp less its own, so parallel calls overlap
import { createReadStream, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
// a program whose next word says what it does
const FAMILIES = new Set([
  'backlog',
  'brew',
  'bun',
  'bunx',
  'gh',
  'git',
  'go',
  'hc',
  'launchctl',
  'limactl',
  'node',
  'npx',
  'pnpm',
  'x',
]);
// these wait on a person or on another agent's work, never on a slow tool
const NOT_A_TOOL_WAIT = new Set([
  'Agent',
  'AskUserQuestion',
  'Task',
  'Workflow',
]);

// quick by themselves: a call is named by them only when it runs nothing else
const QUICK = new Set([
  'awk',
  'cat',
  'cd',
  'chmod',
  'cp',
  'cut',
  'date',
  'diff',
  'do',
  'done',
  'echo',
  'else',
  'export',
  'false',
  'fi',
  'for',
  'grep',
  'head',
  'if',
  'jq',
  'ls',
  'mkdir',
  'mv',
  'printf',
  'pwd',
  'read',
  'rg',
  'sd',
  'sed',
  'set',
  'sort',
  'stat',
  'tail',
  'test',
  'then',
  'touch',
  'tr',
  'trap',
  'true',
  'uniq',
  'wc',
  'while',
  '[',
  '[[',
  '{',
  '}',
]);

function headOf(segment: string): string {
  const words = segment
    .replace(/^[\s(!]*(?:(?:do|then|else|if|while|until|time)\s+)?/, '')
    .split(/\s+/)
    .filter((word) => word && !/^[A-Za-z_]\w*=/.test(word));
  const program = path.basename(words[ 0 ] ?? '');
  if (!/^[\w[{}][\w.[{}-]*$/.test(program)) return '';
  if (!FAMILIES.has(program)) return program;
  const names = words
    .slice(1)
    .filter(
      (word) =>
        /^[\w@./:-]+$/.test(word) && !word.startsWith('-') && word !== 'run',
    );

  return [
    program,
    ...names
      .slice(0, program === 'x' ? 2 : 1)
      .map((word) => path.basename(word)),
  ].join(' ');
}

/** what a Bash call spends its time on, in 1 to 3 words: `sleep` when it waits, else its first part that is not quick */
export function commandHead(command: string): string {
  const heads = command
    .replace(/<<-?\s*['"]?(\w+)['"]?([^\n]*)\n[\s\S]*?\n\s*\1(?=\n|$)/g, '$2')
    .replace(/"(?:[^"\\]|\\.)*"|'[^']*'/g, (quoted) =>
      /^.[\w./:-]+.$/.test(quoted) ? quoted.slice(1, -1) : 'Q',
    )
    .split(/\n|&&|\|\||[;|]/)
    .filter((segment) => !segment.trim().startsWith('#'))
    .map(headOf)
    .filter(Boolean);
  if (heads.includes('sleep')) return 'sleep';

  return heads.find((head) => !QUICK.has(head)) ?? heads[ 0 ] ?? '(empty)';
}

export function sumByName(calls: Call[]): Row[] {
  return Object.entries(Object.groupBy(calls, (call) => call.name))
    .map(([ name, list = [] ]) => {
      const times = list.map((call) => call.ms).toSorted((a, b) => a - b);
      const failed = list.filter((call) => call.isError);

      return {
        failed:   failed.length,
        failedMs: failed.reduce((sum, call) => sum + call.ms, 0),
        median:   times[ Math.floor((times.length - 1) / 2) ] ?? 0,
        n:        list.length,
        name,
        p95:      times[ Math.floor((times.length - 1) * 0.95) ] ?? 0,
        total:    times.reduce((sum, ms) => sum + ms, 0),
      };
    })
    .toSorted((a, b) => b.total - a.total);
}

async function readCalls(
  file: string,
  since: number,
  seen: Set<string>,
): Promise<Call[]> {
  const open = new Map<string, { at: number; name: string }>();
  const calls: Call[] = [];

  for await (const line of createInterface({ input: createReadStream(file) })) {
    if (line.includes('"type":"tool_use"')) {
      let entry: Entry;
      try {
        entry = JSON.parse(line);
      } catch {
        continue;
      }
      const at = Date.parse(entry.timestamp ?? '');
      if (!(at >= since) || !Array.isArray(entry.message?.content)) continue;

      for (const part of entry.message.content) {
        if (
          part.type !== 'tool_use' ||
          !part.id ||
          !part.name ||
          seen.has(part.id)
        )
          continue;
        if (NOT_A_TOOL_WAIT.has(part.name) || part.input?.run_in_background)
          continue;
        // a resumed or forked thread copies its parent's lines
        seen.add(part.id);
        const command = part.name === 'Bash' ? (part.input?.command ?? '') : '';
        open.set(part.id, {
          at,
          name: command ? commandHead(command) : part.name,
        });
      }
    } else if (line.includes('"tool_use_id"')) {
      const id = /"tool_use_id":"([^"]+)"/.exec(line)?.[ 1 ] ?? '';
      const call = open.get(id);
      if (!call) continue;
      open.delete(id);
      const ms = resultStamp(line) - call.at;
      if (ms >= 0)
        calls.push({
          isError: line.includes('"is_error":true'),
          ms,
          name:    call.name,
        });
    }
  }

  return calls;
}

// parsed whole: a tool's own output may hold a `timestamp` too
function resultStamp(line: string): number {
  try {
    return Date.parse((JSON.parse(line) as Entry).timestamp ?? '');
  } catch {
    return Number.NaN;
  }
}

function duration(ms: number): string {
  if (ms >= HOUR_MS) return `${ (ms / HOUR_MS).toFixed(1) } h`;

  return ms >= 60_000
    ? `${ (ms / 60_000).toFixed(1) } min`
    : `${ (ms / 1000).toFixed(1) } s`;
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      days: { default: '30', type: 'string' },
      top:  { default: '15', type: 'string' },
    },
  });
  const since = Date.now() - Number(values.days) * DAY_MS;
  const top = Number(values.top);
  if (!(since > 0) || !(top > 0))
    throw new Error('hunt-thread-lost-time: --days and --top take a number');
  const root = path.join(homedir(), '.claude/projects');
  const files = readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.jsonl'))
    .map((name) => path.join(root, name))
    .filter((file) => statSync(file).mtimeMs >= since);
  const seen = new Set<string>();
  const calls: Call[] = [];

  for (const file of files) calls.push(...(await readCalls(file, since, seen)));
  const rows = sumByName(calls);
  const total = rows.reduce((sum, row) => sum + row.total, 0);
  const line = (row: Row) =>
    `- ${ row.name } · ${ duration(row.total) } · n ${ row.n } · median ${ duration(row.median) } · p95 ${ duration(row.p95) } · failed ${ row.failed } (${ duration(row.failedMs) })`;

  console.log(
    `hunt-thread-lost-time · ${ values.days } days · ${ files.length } transcripts · ${ calls.length } calls · ${ duration(total) } in tools`,
  );
  console.log(`\n## most time\n${ rows.slice(0, top).map(line).join('\n') }`);
  console.log(
    `\n## most time in calls that failed\n${ rows
      .toSorted((a, b) => b.failedMs - a.failedMs)
      .slice(0, top)
      .map(line)
      .join('\n') }`,
  );
  console.log(
    `\n## most failures\n${ rows
      .toSorted((a, b) => b.failed - a.failed)
      .slice(0, top)
      .map(line)
      .join('\n') }`,
  );
}

type Call = { isError: boolean; ms: number; name: string };
type Entry = {
  message?: {
    content?:
      | {
          id?:    string;
          input?: { command?: string; run_in_background?: boolean };
          name?:  string;
          type:   string;
        }[]
      | string;
  };
  timestamp?: string;
};
type Row = {
  failed:   number;
  failedMs: number;
  median:   number;
  n:        number;
  name:     string;
  p95:      number;
  total:    number;
};

// the exact details of a thread's last stretch, for its handoff: bun handoff-details.ts <transcript.jsonl> [--since <iso>] [--until <iso>] [--role clio]
// strings are copied, never retold; the stretch opens at the last compaction before `until`
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

const CAP_BYTES = 3000;
// a row's share of the cap; what one leaves free goes to the rows after it
const ROWS = [
  [ 'commits', 650 ],
  [ 'live tasks', 200 ],
  [ 'sockets', 250 ],
  [ 'pids', 100 ],
  [ 'files', 800 ],
  [ 'urls', 350 ],
  [ 'ids', 200 ],
  [ 'numbers', 450 ],
] as const;
const SECRET =
  /sk-[\w-]{8}|gh[opsu]_\w{8}|github_pat_|xox[abeoprs]-|AKIA[A-Z\d]{8}|eyJ[\w-]{10}|BEGIN [A-Z ]*PRIVATE KEY|‹[^›]*›|(?:token|secret|password|api[_-]?key)["']?\s*[=:]\s*["']?[\w-]{8}/i;
const TREES = [ 'frame', 'projects/bytes', 'projects/firelink' ];
const TALK = new Set([ 'assistant', 'attachment', 'system', 'user' ]);
const TASK_START =
  /^(?:Command running in background with ID|Monitor started \(task|Async agent launched[\s\S]*?agentId): ?(\w+)/;
const TASK_END =
  /<task-id>(\w+)<\/task-id>(?:(?!<task-id>)[\s\S])*?<status>(?:completed|failed|killed|stopped)/g;
const ID = /\b(?:FRM|BYT|PK)-\d+\b/g;
const PR = /\bpr #?(\d{2,5})\b/gi;
const PID = /\bpid(?: file)?[ :=`]+(\d{3,6})\b/gi;
const URL_TEXT = /https?:\/\/[^\s"'`<>()[\]{}|\\,;]+/g;
const NUMBER =
  /\d[\d.,]*(?: ?(?:to|→|–) ?\d[\d.,]*)? ?(?:%|°|ms\b|s\b|min\b|h\b|fps\b|KB\b|MB\b|GB\b|k tokens\b|tokens\b|tests\b|points\b)/;

// `earlier`: the entries before the stretch, read for one thing, the tasks started there and still running
export function detailsOf(
  entries: Entry[],
  commits: Commit[],
  earlier: Entry[] = [],
): Details {
  const found: Record<RowName, string[]> = {
    commits:      [],
    files:        [],
    ids:          [],
    'live tasks': [],
    numbers:      [],
    pids:         [],
    sockets:      [],
    urls:         [],
  };
  const calls = new Map<string, Block>();
  let seen = '';
  const add = (row: RowName, value: string) => {
    if (value !== '' && !SECRET.test(value)) found[ row ].push(value);
  };
  const addPlain = (text: string) => {
    for (const [ id ] of text.matchAll(ID)) add('ids', id);

    for (const [ , pr ] of text.matchAll(PR)) add('ids', `pr ${ pr }`);

    for (const [ hit ] of text.matchAll(PID)) add('pids', hit);

    // a ticket's link is its id over again
    for (const [ url ] of text.matchAll(URL_TEXT))
      if (!url.includes('linear.app/')) add('urls', plainUrl(url));
  };

  for (const entry of entries) {
    if (entry.isSidechain) continue;
    const isMine = entry.type === 'assistant';

    for (const block of blocksOf(entry)) {
      if (isMine && block.type === 'text') {
        addPlain(block.text ?? '');

        for (const line of (block.text ?? '').split('\n'))
          if (NUMBER.test(line)) add('numbers', clauseOf(line));
      } else if (isMine && block.type === 'tool_use') {
        calls.set(block.id ?? '', block);
        const input = block.input ?? {};
        addPlain(
          Object.values(input)
            .filter((v) => typeof v === 'string')
            .join('\n'),
        );
        if (
          (block.name === 'Edit' || block.name === 'Write') &&
          input.file_path
        )
          add('files', short(String(input.file_path)));
        if (block.name === 'SendMessage' && String(input.to).startsWith('uds:'))
          add('sockets', String(input.to));
      } else if (block.type === 'tool_result') {
        const text = plain(block.content);
        const call = calls.get(block.tool_use_id ?? '');
        const command = String(call?.input?.command ?? '');
        seen += `${ text }\n`;

        // a posted comment or an opened pr answers with its own link
        if (/\bgh (?:pr|issue|api)\b/.test(command))
          for (const [ url ] of text.matchAll(URL_TEXT))
            if (/#issuecomment-|\/pull\/\d+$/.test(url))
              add('urls', plainUrl(url));
      } else {
        const text = block.text ?? '';

        for (const [ , socket, name ] of text.matchAll(
          /from="(uds:[^"]+)" from-name="([^"]+)"/g,
        ))
          add('sockets', `${ name } ${ socket }`);
      }
    }
  }

  // a wing signs as clio too, so a commit counts only when this thread was shown its sha
  for (const { files, sha, subject } of commits.filter((one) =>
    seen.includes(one.sha.slice(0, 7)),
  )) {
    add('commits', `${ sha.slice(0, 8) } ${ subject }`);

    for (const file of files) add('files', file);
  }

  for (const task of liveTasks([ ...earlier, ...entries ]))
    add('live tasks', task);
  const named = found.sockets.filter((one) => !one.startsWith('uds:'));
  found.sockets = found.sockets.filter(
    (one) =>
      !one.startsWith('uds:') || !named.some((other) => other.endsWith(one)),
  );

  return found;
}

function liveTasks(entries: Entry[]) {
  const live = new Map<string, string>();
  const names = new Map<string, string>();

  for (const entry of entries) {
    if (entry.isSidechain) continue;

    for (const block of blocksOf(entry)) {
      if (block.type === 'tool_use') {
        names.set(block.id ?? '', String(block.input?.description ?? ''));
        if (block.name === 'TaskStop')
          live.delete(String(block.input?.task_id));
      }
      if (block.type !== 'tool_result') continue;
      const task = plain(block.content).match(TASK_START)?.[ 1 ];
      if (task)
        live.set(
          task,
          `${ task } ${ names.get(block.tool_use_id ?? '') ?? '' }`.trim(),
        );
    }
    // the end of a task comes as his turn or as an attachment, so the whole entry is searched
    if (entry.type !== 'assistant' && live.size > 0)
      for (const [ , id ] of JSON.stringify(entry).matchAll(TASK_END))
        live.delete(id ?? '');
  }

  return live.values();
}

export function blockOf(found: Details, cap = CAP_BYTES): string {
  const head = '# exact details (copied by handoff-details.ts, newest first)';
  let spare = 0;
  let left = cap - bytes(head);
  const lines = [ head ];

  for (const [ row, share ] of ROWS) {
    const values = [ ...new Set(found[ row ].toReversed()) ];
    if (values.length === 0) {
      spare += share;
      continue;
    }
    const room = Math.min(share + spare, left);
    let line = `- ${ row }: `;
    let kept = 0;

    for (const value of values) {
      const next = `${ line }${ kept === 0 ? '' : ' | ' }${ value }`;
      if (bytes(next) + 12 > room) break;
      line = next;
      kept += 1;
    }
    if (kept === 0) continue;
    if (kept < values.length) line += ` | +${ values.length - kept }`;
    lines.push(line);
    spare = Math.max(0, share + spare - bytes(line) - 1);
    left -= bytes(line) + 1;
  }

  return lines.join('\n');
}

export function stretchOf(
  entries: Entry[],
  since?: string,
  until?: string,
): Entry[] {
  const upTo = until
    ? entries.filter((entry) => (entry.timestamp ?? '') < until)
    : entries;
  if (since) return upTo.filter((entry) => (entry.timestamp ?? '') >= since);

  return upTo.slice(
    upTo.findLastIndex((entry) => entry.subtype === 'compact_boundary') + 1,
  );
}

function clauseOf(line: string) {
  const flat = line
    .replaceAll(/[*`]/g, '')
    .replaceAll(/\]\([^)]*\)|\[/g, '')
    .trim();
  const clause =
    flat.split(/(?<=[.;:!?]) /).find((part) => NUMBER.test(part)) ?? flat;

  return clause.length > 110 ? '' : clause;
}

function plainUrl(url: string) {
  return url.replace(/\?.*$/, '').replace(/[.:…]+$/, '');
}

function short(path: string) {
  return path.replace(`${ homedir() }/frame/`, '').replace(homedir(), '~');
}

function bytes(text: string) {
  return Buffer.byteLength(text);
}

function plain(content: Block[] | string | undefined): string {
  return typeof content === 'string'
    ? content
    : (content ?? []).map((block) => block.text ?? '').join('\n');
}

function blocksOf(entry: Entry): Block[] {
  const content = entry.message?.content ?? '';

  return typeof content === 'string'
    ? [{ text: content, type: 'text' }]
    : content;
}

// oldest first, the automatic pocket commits left out: their files are read from the pocket itself
function commitsIn(
  tree: string,
  since: string,
  until: string,
  role: string,
): Commit[] {
  const out = spawnSync(
    'git',
    [
      '-C',
      join(homedir(), tree),
      'log',
      '--all',
      '--reverse',
      '--name-only',
      `--since=${ since }`,
      `--until=${ until }`,
      '--format=%x00%H%n%(trailers:key=Agent,valueonly,separator=%x2C)%n%s',
    ],
    { encoding: 'utf8' },
  );

  return out.stdout
    .split('\0')
    .slice(1)
    .flatMap((row) => {
      const [ sha = '', agent = '', subject = '', ...files ] = row
        .trim()
        .split('\n');
      if (!agent.startsWith(role) || subject.endsWith('(auto)')) return [];

      return [
        {
          files: files
            .filter(Boolean)
            .map((file) => short(join(homedir(), tree, file))),
          sha,
          subject,
        },
      ];
    });
}

if (import.meta.main) {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options:          {
      role:  { default: 'clio', type: 'string' },
      since: { type: 'string' },
      until: { type: 'string' },
    },
  });
  const [ path ] = positionals;
  if (!path) {
    console.error(
      'usage: handoff-details.ts <transcript.jsonl> [--since <iso>] [--until <iso>]',
    );
    process.exit(2);
  }
  const entries = readFileSync(path, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((row) => JSON.parse(row) as Entry)
    // the raw api requests beside the talk repeat all of it, with no time on them
    .filter((entry) => TALK.has(entry.type) && entry.timestamp);
  const iso = (value?: string) => value && new Date(value).toISOString();
  const stretch = stretchOf(entries, iso(values.since), iso(values.until));
  const before = entries.slice(0, entries.indexOf(stretch[ 0 ] as Entry));
  const from = stretch[ 0 ]?.timestamp ?? '';
  const to = stretch.at(-1)?.timestamp ?? '';
  const commits = TREES.flatMap((tree) =>
    commitsIn(tree, from, to, values.role),
  );
  console.log(blockOf(detailsOf(stretch, commits, before)));
}

/* Types */

type Details = Record<RowName, string[]>;
type RowName = (typeof ROWS)[ number ][ 0 ];

interface Block {
  content?:     Block[] | string;
  id?:          string;
  input?:       Record<string, unknown>;
  name?:        string;
  text?:        string;
  tool_use_id?: string;
  type:         string;
}

interface Commit {
  files:   string[];
  sha:     string;
  subject: string;
}

interface Entry {
  isSidechain?: boolean;
  message?:     { content?: Block[] | string };
  subtype?:     string;
  timestamp?:   string;
  type:         string;
}

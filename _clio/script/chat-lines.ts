// dima's own typed lines (and orbit steers) from a session transcript: bun chat-lines.ts [--transcript <jsonl>] [--since-stamp]
// who said a line is decided in x alone (`x thread search`), so the transcript is named by its session id
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { parseArgs } from 'node:util';

import { liveSessions, transcriptOf } from './session-registry.ts';

const CLIO_NAME = '🦉 clio';
const OLD_CLIO_NAME = '🦉 cclio'; // read-both
const MAX_CHARS = 300;
const STAMP = '📄 last report:';
const STEER = /^- (o\d+) .*his steer: «(.*?)»(?: ·|$)/;
// x's row of an orbit answer: `o2 🛎️ accepted from herdr · «his steer»`, one ask a row
const ORBIT_STEER = /^(o\d+) [^«\n]*· «([\s\S]*)»$/gm;

// «Side chat» sessions write to the same project dir, so the live «🦉 clio» session is asked first
function defaultTranscript(): string {
  const live = liveSessions().find(
    (session) => session.name === CLIO_NAME || session.name === OLD_CLIO_NAME,
  );
  const own = live && transcriptOf(live.sessionId);
  if (own) return own;
  console.error(`no live «${ CLIO_NAME }» session: using the newest transcript`);
  // read-both: the live dir since the 10-29 move, and the old one for history
  const files = [ '-Users-dima-frame--clio', '-Users-dima-frame-cclio' ]
    .map((d) => join(homedir(), '.claude/projects', d))
    .filter((dir) => existsSync(dir))
    .flatMap((dir) =>
      readdirSync(dir)
        .filter((name) => name.endsWith('.jsonl'))
        .map((name) => join(dir, name)),
    );

  return (
    files.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[ 0 ] ?? ''
  );
}

function textOf(entry: Entry): string {
  return blocksText(entry.message?.content ?? '');
}

function blocksText(content: string | Block[]): string {
  if (typeof content === 'string') return content;

  return content.map((block) => block.text ?? '').join('\n');
}

export function steersOf(entry: Entry): { id: string; text: string }[] {
  const content = entry.attachment?.content;

  return (Array.isArray(content) ? content : []).flatMap((chunk) =>
    chunk.split('\n').flatMap((row) => {
      const found = row.match(STEER);

      return found?.[ 1 ] && found[ 2 ] ? [{ id: found[ 1 ], text: found[ 2 ] }] : [];
    }),
  );
}

function lastStamp(entries: Entry[]): string {
  return (
    entries.findLast(
      (entry) => entry.type === 'assistant' && textOf(entry).includes(STAMP),
    )?.timestamp ?? ''
  );
}

function clock(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-GB', {
    hour:   '2-digit',
    minute: '2-digit',
  });
}

function show(iso: string, text: string, isFull: boolean): string {
  const flat = text.replaceAll('\n', '⏎');

  return `${ clock(iso) } · ${ isFull || flat.length <= MAX_CHARS ? flat : `${ flat.slice(0, MAX_CHARS) }…` }`;
}

function saidByHim(transcript: string, since: string): Said[] {
  const id = basename(transcript, '.jsonl');
  const out = spawnSync(
    'x',
    [
      'thread',
      'search',
      id,
      '--who',
      'dima',
      '--full',
      '--limit',
      '5000',
      ...(since ? [ '--since', since ] : []),
      '--json',
    ],
    { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 },
  );
  if (out.status !== 0)
    throw new Error(
      `x thread search ${ id } failed: ${ out.stdout || out.stderr || out.error }`,
    );

  return (JSON.parse(out.stdout) as { data: { rows: Said[] } }).data.rows;
}

export function linesOf(rows: Said[], isFull: boolean): string[] {
  const seen = new Set<string>();

  return rows.flatMap(({ at, text, via }) => {
    // an orbit answer holds ticks and steers together: only the steers are lines of his
    if (via === 'orbit')
      return [ ...text.matchAll(ORBIT_STEER) ]
        .filter(([ , id, steer ]) => !seen.has(`${ id }${ steer }`))
        .map(([ , id, steer ]) => {
          seen.add(`${ id }${ steer }`);

          return show(at, `[${ id } steer] ${ steer }`, isFull);
        });
    // a bare slash command says nothing; one with words stays whole, since a path he typed first looks the same
    const said = !via && /^\/[\w:.-]+$/.test(text.trim()) ? '' : text.trim();

    return said ? [ show(at, said, isFull) ] : [];
  });
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      'since-stamp': { type: 'boolean' },
      transcript:    { type: 'string' },
    },
  });
  const isFull = values[ 'since-stamp' ] ?? false;
  const path = values.transcript ?? defaultTranscript();
  const after = values[ 'since-stamp' ]
    ? lastStamp(
        readFileSync(path, 'utf8')
          .split('\n')
          .filter(Boolean)
          .map((row) => JSON.parse(row) as Entry),
      )
    : '';

  for (const line of linesOf(saidByHim(path, after), isFull)) console.log(line);
}

/* Types */

interface Block {
  text?: string;
  type:  string;
}

// one row of `x thread search --who dima`; `via` is the door that brought words which were not his prompt
interface Said {
  at:   string;
  text: string;
  via?: 'herdr' | 'orbit';
}

interface Entry {
  attachment?: { content?: string | string[] };
  message?:    { content?: string | Block[] };
  timestamp?:  string;
  type:        string;
}

import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

// one owner per shelf file x-mod-stash writes (FRM-662 exit 4): only its owner module names the path in code, every
// other module reads and writes it through the owner's functions; a move out of register.tsx moves its row here
const HOOKS = join(import.meta.dirname, 'x-mod-stash/hooks');
const OWNERS = {
  'ask-counter':                'orbit-tool.ts',
  'band-settings.json':         'override.ts',
  'cc-usage-window.json':       'usage.ts',
  'delivery-ledger':            'delivery-books.ts',
  'fleet.json':                 'session-record.ts',
  'herdr-joins':                'joins.ts',
  'herdr-state':                'session-record.ts',
  'lane-rounds.json':           'rounds.ts',
  'lanes-archive.json':         'lanes-store.ts',
  'lanes.json':                 'lanes-store.ts',
  'operator-override.json':     'override.ts',
  'quiet-log':                  'quiet-books.ts',
  'relay.json':                 'crow-relay.ts',
  // syncWindStore writes it from wind-run.ts, the paths and parse are wind-store.ts's
  'second-wind.json':           [ 'wind-run.ts', 'wind-store.ts' ],
  'shelf/board/events':         'turn-log.ts',
  'shelf/board/reactions':      'reaction-record.ts',
  'shelf/seen/you-should-know': 'you-should-know.ts',
} as const satisfies Record<string, string | readonly string[]>;
// a module that only quotes the path in a text the model or dima reads, never touching the file
const QUOTED: Record<string, readonly string[]> = {
  'herdr-joins': [ 'quiet.ts' ],
};

// a module that reads a file there no module of the mod writes: crow's tips, her harvester's
const READ_THERE: Record<string, readonly string[]> = {
  'herdr-state': [ 'roster.ts' ],
};

function hooksFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const path = join(dir, d.name);
    if (d.isDirectory()) return hooksFiles(path);

    return /\.tsx?$/.test(d.name) ? [ path ] : [];
  });
}

// line comments only: a block-comment strip would read a glob string such as `dev-mods/*` as an opener
function codeOf(source: string) {
  return source.replace(/(^|\s)\/\/.*$/gm, '$1');
}

const files = hooksFiles(HOOKS).map((path) => ({
  code: codeOf(readFileSync(path, 'utf8')),
  name: relative(HOOKS, path),
}));

// a module-level const whose text holds the path names it too, in every file that uses the const:
// `${home}/.claude/shelf/${FILE}`; a function's own `const lock = …` is local, its name free in every other file
function namers(token: string) {
  const consts = files.flatMap((f) =>
    [
      ...f.code.matchAll(/^(?:export )?const (\w+) = ['`]([^'`]*)['`]/gm),
    ].flatMap(([ , name, value ]) =>
      value?.includes(token) && name ? [ name ] : [],
    ),
  );

  return files
    .filter(
      (f) =>
        f.code.includes(token) ||
        consts.some((c) => new RegExp(`\\b${ c }\\b`).test(f.code)),
    )
    .map((f) => f.name)
    .filter(
      (name) =>
        ![ ...(QUOTED[ token ] ?? []), ...(READ_THERE[ token ] ?? []) ].includes(
          name,
        ),
    );
}

describe('x-mod-stash: one module names each shelf file it writes', () => {
  it('reads code, never a comment', () => {
    expect(codeOf("a // lanes.json\nb 'https://x' // c")).toBe(
      "a \nb 'https://x' ",
    );
  });

  for (const [ token, owner ] of Object.entries(OWNERS))
    it(`${ token }: only ${ owner } names it`, () => {
      expect(namers(token).sort()).toEqual([ owner ].flat());
    });
});

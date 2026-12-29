import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const hook = join(
  import.meta.dirname,
  '../../home/.claude/shelf/hooks/reply-check.py',
);

function check(
  reply: string,
  lastMessage?: string,
  {
    dir = mkdtempSync(join(tmpdir(), 'reply-check-')),
    env = {},
    opener = 'ask',
    session = 'test',
  }: {
    dir?:     string;
    env?:     Record<string, string>;
    opener?:  string;
    session?: string;
  } = {},
) {
  const transcript = join(dir, 'session.jsonl');
  const log = join(dir, 'log.tsv');
  const lines = [
    { message: { content: opener, role: 'user' }, type: 'user' },
    {
      message: {
        content: [{ text: reply, type: 'text' }],
        role:    'assistant',
      },
      type: 'assistant',
    },
  ];
  writeFileSync(
    transcript,
    lines.map((line) => JSON.stringify(line)).join('\n'),
  );
  spawnSync('python3', [ hook ], {
    env: {
      ...process.env,
      REPLY_CHECK_HOME:   dir,
      REPLY_CHECK_LOG:    log,
      REPLY_CHECK_REMIND: join(dir, 'remind'),
      ...env,
    },
    input: JSON.stringify({
      last_assistant_message: lastMessage,
      session_id:             session,
      transcript_path:        transcript,
    }),
    timeout: 10_000,
  });
  if (!existsSync(log)) return [];

  return readFileSync(log, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => line.split('\t')[ 3 ]);
}

function stop(
  reply: string,
  home = mkdtempSync(join(tmpdir(), 'reply-check-')),
  session = 'test',
) {
  const run = spawnSync('python3', [ hook ], {
    encoding: 'utf8',
    env:      {
      ...process.env,
      REPLY_CHECK_HOME:   home,
      REPLY_CHECK_LOG:    join(home, 'log.tsv'),
      REPLY_CHECK_REMIND: join(home, 'remind'),
    },
    input: JSON.stringify({
      last_assistant_message: reply,
      session_id:             session,
    }),
    timeout: 10_000,
  });
  const out = run.stdout.trim();

  return out
    ? (JSON.parse(out) as { decision: string; reason: string })
    : undefined;
}

// a home whose registry names the session and whose stash store mirrors its orbit asks, dima's marks as given
function fleet(name: string, marks: (string | undefined)[]) {
  const home = mkdtempSync(join(tmpdir(), 'reply-check-home-'));
  mkdirSync(join(home, '.claude/sessions'), { recursive: true });
  mkdirSync(join(home, '.claude/plugins/store'), { recursive: true });
  writeFileSync(
    join(home, '.claude/sessions/1.json'),
    JSON.stringify({ name, pid: 1, sessionId: 'sid-1' }),
  );
  writeFileSync(
    join(home, '.claude/plugins/store/x-mod-stash_inline-0.json'),
    JSON.stringify({
      'asks:sid-1': {
        asks:  marks.map((_, i) => `ask ${ i }`),
        at:    Date.now(),
        items: marks.map((mark, i) => ({
          id:   `o${ i + 1 }`,
          pick: 'yes',
          text: `ask ${ i }`,
          ...(mark ? { mark } : {}),
        })),
      },
    }),
  );

  return home;
}

describe('reply-check: clio names dima in her 🔭 while his ask is open', () => {
  it('reminds, never blocks, her reply whose 🔭 omits dima while an ask waits on him', () => {
    const home = fleet('🦉 clio', [ undefined ]);
    const out = stop('done.\n\n🔭 waiting on **🔧 coder**', home, 'sid-1');
    expect(out).toBeUndefined();
    expect(readFileSync(join(home, 'remind/sid-1.txt'), 'utf8')).toMatch(
      /no 🔭 line naming/,
    );
  });

  it('passes her reply whose 🔭 names dima', () => {
    const home = fleet('🦉 clio', [ undefined ]);
    const out = stop('done.\n\n🔭 waiting on **🙋‍♂️ dima**', home, 'sid-1');
    expect(out).toBeUndefined();
  });

  it('passes her reply when every ask is already marked', () => {
    const home = fleet('🦉 clio', [ 'accepted' ]);
    expect(stop('done.', home, 'sid-1')).toBeUndefined();
  });

  it('leaves a wait line alone in a turn he did not start', () => {
    const wait = 'done.\n\n🔭 waiting on **🔧 coder**';
    const rules = (opener: string) =>
      check(wait, wait, {
        dir:     fleet('🦉 clio', [ undefined ]),
        opener,
        session: 'sid-1',
      });
    expect(rules('go on')).toContain('wait-without-dima');
    // his tick rides a plugin message: still his turn
    expect(
      rules(
        'The x-mod-stash plugin sent a message:\norbit: dima marked an ask',
      ),
    ).toContain('wait-without-dima');
    expect(rules('<task-notification> done')).not.toContain(
      'wait-without-dima',
    );
  });

  it('passes another session holding an open ask', () => {
    const home = fleet('☕️ 🔧 mods coder', [ undefined ]);
    expect(stop('done.', home, 'sid-1')).toBeUndefined();
  });
});

describe('reply-check: an internal id carries a gloss at first use', () => {
  it('lets an unglossed id through: a style miss returns as a reminder, never a block', () => {
    expect(stop('ticked o56, moving on')).toBeUndefined();
  });

  it('passes an id glossed in brackets, after a colon or a dash', () => {
    expect(
      stop(
        'o56 (the trash ask) landed; PK-50: quiet comms trial; I7 — the stale bars',
      ),
    ).toBeUndefined();
  });

  it('passes a grill question label, which the reply itself prints', () => {
    expect(stop('Q1 a settings file wins')).toBeUndefined();
  });

  it('judges only the first use: a later bare mention passes', () => {
    expect(stop('o56 (the trash ask) landed. o56 is closed.')).toBeUndefined();
  });

  it('passes an id inside inline code or a link label', () => {
    expect(
      stop('see `o56` and [PK-50](https://example.com/pk)'),
    ).toBeUndefined();
  });
});

describe('reply-check: what it reads', () => {
  it("skips the boot's own probe", () => {
    const env = { BOOT_PROBE: '1' };
    expect(check('ticked o56', 'ticked o56')).toEqual([ 'unglossed-id' ]);
    expect(check('ticked o56', 'ticked o56', { env })).toEqual([]);
  });

  it('reads the stop event message over a lagging transcript', () => {
    expect(check('an earlier clean block', 'ticked o56')).toEqual([
      'unglossed-id',
    ]);
  });

  it('ignores everything inside a code fence', () => {
    expect(check('```\nticked o56\n```')).toEqual([]);
  });

  it('reads past a half-written copy of the store', () => {
    const dir = fleet('🦉 clio', [ undefined ]);
    writeFileSync(
      join(dir, '.claude/plugins/store/x-mod-stash_inline-0.json.tmp.1'),
      '{"asks:sid',
    );
    expect(check('done.', 'done.', { dir, session: 'sid-1' })).toEqual([
      'wait-without-dima',
    ]);
  });
});

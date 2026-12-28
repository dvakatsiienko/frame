import {
  chmodSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import { buildPacket } from './packet.ts';
import {
  askOnce,
  cleanPacket,
  leafPathsOf,
  leavesBlock,
  readerPrompt,
} from './reader.ts';
import { fixtures, prompt, say, toolResult, toolUse } from './test-rows.ts';
import { receiptsOf, transcriptDelta } from './transcript.ts';

const LEAF = join(fixtures, 'leaves/strategy.md');
const VET_ID = '202612241430d05-opus';
const NOTE = `🐦‍⬛ 14:30 wake 202612241430d05\n🔴 sent: the lane stands\n\n🔎 **the catch:** nobody feeds the lane\n\nvet id: ${ VET_ID }`;

const mail = (from: string, body: string) =>
  `Another Claude session sent a message:\n<cross-session-message from="uds:/tmp/1.sock" from-name="${ from }" from-mode="bypass">\n${ body }\n</cross-session-message>`;
const peer = (content: string) =>
  JSON.stringify({
    isMeta:  true,
    message: { content },
    origin:  { kind: 'peer' },
    type:    'user',
  });
const call = (id: string, name: string, input: object) => [
  toolUse(id, name, input),
  toolResult(id, 'fine'),
];

// packet.ts and transcript.ts write it, so a change of a block's shape there reds the cleaning here
function packetOf(rows: string[], extra: object = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'crow-reader-test-'));
  buildPacket({
    cut:       'cut: 2 older blocks dropped, 0 tool outputs capped · transcript /t.jsonl',
    deltaText: transcriptDelta(rows, 0).text,
    dir,
    leaves:    [ LEAF ],
    meter:     '⏱️ 5h 40 %, resets in 2 h',
    missing:   [ '/none.md' ],
    receipts:  receiptsOf(rows),
    unchanged: [ '/a/habits.md' ],
    ...extra,
  });

  return readFileSync(join(dir, 'packet.md'), 'utf8');
}

describe('cleanPacket', () => {
  const thread = [
    say('the lane is done, all green'),
    peer(mail('⚡ 🔧 crow | FRM-794', 'round 1 is in')),
    prompt('did crow see the lane? 🐦‍⬛ said it stands'),
    ...call('a', 'Bash', { command: 'bun test' }),
  ];
  const traces = [
    ...call('b', 'Bash', {
      command: `bun --silent crow:note-vet ok ${ VET_ID } "true" --changed reply`,
    }),
    ...call('c', 'SendMessage', { message: 'a consult', to: '🐦‍⬛ crow' }),
    peer(mail('🐦‍⬛ crow', NOTE)),
    say("crow's note is right: nobody feeds the lane"),
    say('as 202612281430t-opus says, nobody feeds it'),
  ];

  test.each([ 'main', 'tilde' ])(
    "in a packet of %s only crow's traces go, the rest is as it would stand without them",
    (seat) => {
      const dirty = packetOf([ ...thread, ...traces ], {
        held: [
          {
            at:   '2026-12-24T13:00:00Z',
            id:   VET_ID,
            note: `${ NOTE }\n\n## more`,
          },
        ],
        ledger: '📒 3 sent today | last 14:30 | 🎯 2 ok today',
        thread: seat,
      });
      expect(dirty).toContain('## held by the last crow');
      expect(cleanPacket(dirty)).toBe(packetOf(thread, { thread: seat }));
    },
  );

  test('a packet with none of her traces comes back as it was', () => {
    const clean = packetOf(thread);
    expect(cleanPacket(clean)).toBe(clean);
  });

  test('held notes at the end of the file go with the file whole before them', () => {
    const held = `\n\n## held by the last crow · a restart ended it\n\n${ VET_ID }, 13:00\n${ NOTE }`;
    const clean = packetOf(thread);
    expect(cleanPacket(`${ clean.trimEnd() }${ held }\n`)).toBe(clean);
    expect(cleanPacket(`⏱️ 5h 40 %${ held }\n`)).toBe('⏱️ 5h 40 %\n');
  });

  const deltaOf = (rows: string[]) =>
    cleanPacket(packetOf([ say('on it'), ...rows ]));

  test.each([
    [ 'a vet id', `answered, ${ VET_ID } is ok` ],
    [ 'her mark', '🐦‍⬛ nobody feeds the lane, so i seal the next piece' ],
    [ 'her mark with no joiner', '🐦⬛ nobody feeds the lane' ],
    [ 'something she said', 'the lane rests. crow flagged it, i feed it now' ],
    [ 'her name in bold', '**crow** suggests i feed the lane' ],
    [ 'the vet verb', 'vetted: `crow:note-vet miss`, moving on' ],
    [ 'her note', 'the crow note says the lane stands' ],
    [ 'her wake line', 'sent: crow wake 202612241430 · mode day' ],
    [ 'thanks to her', 'the lane is fed now, thanks to **🐦‍⬛ crow**' ],
    [ "her read's outcome", "**🐦‍⬛ crow**'s read added two safeguards" ],
    [
      'what she found, told after a comma',
      'it was **🐦‍⬛ crow** and wishkeeper, who had found it',
    ],
    [
      'what she says in the next sentence',
      'i went to **🐦‍⬛ crow** with it. she says it stands',
    ],
  ])('a clio reply with %s goes', (_what, text) => {
    expect(deltaOf([ say(text) ])).toBe(packetOf([ say('on it') ]));
  });

  test.each([
    [
      'an ordinary sentence',
      say('the crow tests are green, scripts/crow.ts too'),
    ],
    [
      'a lane named for her',
      say('crow-fresh-eyes: done, told by crow-fresh-eyes'),
    ],
    [
      'her name and no word of hers',
      say(
        "i haven't started **🐦‍⬛ crow** yet, she starts next. nobody signed the lane, i found it",
      ),
    ],
    [
      'her time and cost',
      say('the boot and **🐦‍⬛ crow** took 15 points; crow is stopped'),
    ],
    [ 'dima quoting a vet id', prompt(`what is vet id: ${ VET_ID }?`) ],
    [ 'dima on her note', prompt("crow's note was wrong, 📒 3 sent today") ],
    [ 'a member quoting her', peer(mail('⚡ 🔧 mods', `vet id: ${ VET_ID }`)) ],
  ])('%s stays', (_what, row) => {
    const packet = packetOf([ say('on it'), row ]);
    expect(cleanPacket(packet)).toBe(packet);
  });

  test.each([
    [ 'under her name with a space in the emoji', mail('🐦 ⬛ crow', NOTE) ],
    [
      'with no name, signed by her',
      mail('', NOTE).replace(' from-name=""', ''),
    ],
  ])('a message %s goes', (_what, text) => {
    expect(deltaOf([ peer(text) ])).toBe(packetOf([ say('on it') ]));
  });

  test("a long notice that names a vet goes alone, dima's words after it stay", () => {
    const notice = (body: string) =>
      `<task-notification>\n${ body }\n</task-notification>`;
    const row = prompt(
      `${ notice(`vet id: ${ VET_ID } ${ 'x'.repeat(3000) }`) }\n\nfeed it\n\n${ notice('the build ended') }`,
    );
    expect(deltaOf([ row ])).toBe(
      packetOf([
        say('on it'),
        prompt(`feed it\n\n${ notice('the build ended') }`),
      ]),
    );
  });

  const vet = `bun --silent crow:note-vet ok ${ VET_ID } "fed; it's done && green" --changed reply`;
  test.each([
    [ `x lane push --apply && ${ vet }`, 'x lane push --apply' ],
    [ `${ vet } && x lane push --apply`, 'x lane push --apply' ],
    [ `${ vet }\nx lane push --apply`, 'x lane push --apply' ],
    [ `bun test a.test.ts\n${ vet } 2>&1`, 'bun test a.test.ts' ],
    [
      `bun --silent crow:note-vet miss ${ VET_ID } "she said \\"done; go\\" and wrong"; git status`,
      'git status',
    ],
  ])('a vet in a chain goes, the other act stays: %s', (command, left) => {
    const packet = (text: string) =>
      packetOf([ prompt('go'), ...call('a', 'Bash', { command: text }) ]);
    expect(cleanPacket(packet(command))).toBe(packet(left));
  });

  test('a vet whose verb fell in the cut of a long command goes too', () => {
    const cleaned = cleanPacket(
      packetOf([
        prompt('go'),
        ...call('a', 'Bash', {
          command: `cd ${ '/a'.repeat(200) } && ${ vet.replace('fed;', `${ 'long '.repeat(30) }fed;`) }`,
        }),
      ]),
    );
    expect(cleaned).toContain('- Bash exit 0 · …\n');
    expect(cleaned).not.toMatch(/--changed|fed;/);
  });

  test("dima's words beside a message of hers stay", () => {
    expect(
      deltaOf([ prompt(`feed it\n\n${ mail('🐦‍⬛ crow', NOTE) }\n\nand go`) ]),
    ).toBe(packetOf([ say('on it'), prompt('feed it\n\nand go') ]));
  });

  test('a message of hers under his head, with no word of his, goes', () => {
    expect(deltaOf([ prompt(mail('🐦‍⬛ crow', NOTE)) ])).toContain(
      '## clio\non it\n\n## receipts',
    );
  });

  test("another notice and dima's words beside a notice of hers stay", () => {
    const notice = (body: string) =>
      `<task-notification>\n${ body }\n</task-notification>`;
    const build = notice('the build ended '.repeat(200));
    expect(
      deltaOf([ prompt(`${ build }\n\nfeed it\n\n${ mail('🐦‍⬛ crow', NOTE) }`) ]),
    ).toBe(packetOf([ say('on it'), prompt(`${ build }\n\nfeed it`) ]));
    expect(
      deltaOf([ prompt(`${ notice('red') }\n\n${ notice(`vet id: ${ VET_ID }`) }`) ]),
    ).toBe(packetOf([ say('on it'), prompt(notice('red')) ]));
  });

  test('a command with no vet keeps its last sign', () => {
    const packet = packetOf([
      prompt('go'),
      ...call('a', 'Bash', { command: 'find . -exec ls {} \\;' }),
    ]);
    expect(cleanPacket(packet)).toBe(packet);
  });

  test('a search for the vet verb is no receipt of a vet', () => {
    const packet = packetOf([
      prompt('go'),
      ...call('a', 'Bash', { command: 'rg crow:note-vet home' }),
    ]);
    expect(cleanPacket(packet)).toBe(packet);
  });
});

describe('the leaves', () => {
  test('a packet names the leaves it carries and the ones it lists', () => {
    expect(leafPathsOf(packetOf([ say('## leaf · /not/one') ]))).toEqual([
      LEAF,
      '/a/habits.md',
    ]);
  });

  test('a leaf the packet carries whole is not sent twice', () => {
    const packet = packetOf([]);
    const text = readFileSync(LEAF, 'utf8');
    expect(
      leavesBlock(packet, [
        { path: LEAF, text },
        { path: '/a/habits.md', text: 'one\n\ntwo\n' },
      ]),
    ).toBe('## leaf · /a/habits.md\n\none\n\ntwo');
  });
});

describe('readerPrompt', () => {
  const charter = readFileSync(
    join(import.meta.dirname, '../SKILL.md'),
    'utf8',
  );

  test('it carries the hunts and the silence bar of SKILL.md, and no other step', () => {
    const text = readerPrompt(packetOf([]), []);
    const wake = charter.split('\n## a wake\n')[ 1 ] ?? '';
    const stepOf = (n: number) =>
      wake.split(`\n${ n }. `)[ 1 ]?.split(/\n\n###|\n\d\. /)[ 0 ] ?? '?';
    expect(text).toContain(`\n3. ${ stepOf(3) }\n`);
    expect(text).toContain(`\n4. ${ stepOf(4) }\n`);
    expect(text).not.toMatch(/verdicts\.jsonl|status block/);
  });

  test("the packet goes in cleaned, a leaf it only lists whole, and tilde's packet names her", () => {
    const rows = [ say('on it'), peer(mail('🐦‍⬛ crow', NOTE)) ];
    const text = readerPrompt(packetOf(rows, { thread: 'tilde' }), [
      { path: '/a/habits.md', text: 'whole habits\n' },
    ]);
    expect(text).not.toContain(VET_ID);
    expect(text).toContain('## leaf · /a/habits.md\n\nwhole habits');
    expect(text).toContain("say what tilde can't see");
  });

  test('a changed hunt changes the prompt', () => {
    const changed = charter.replace('- a dropped ask:', '- a lost ask:');
    expect(readerPrompt('x\n', [], changed)).toContain('- a lost ask:');
  });

  test('a charter that lost a heading is refused', () => {
    expect(() =>
      readerPrompt('x\n', [], charter.replace('### the hunts', '')),
    ).toThrow('the hunts');
  });
});

describe('askOnce', () => {
  const bin = mkdtempSync(join(tmpdir(), 'crow-reader-bin-'));
  const path = process.env.PATH;
  // the prompt picks the stub's answer, so one stub serves every case
  beforeAll(() => {
    writeFileSync(
      join(bin, 'claude'),
      `#!/bin/sh
printf '%s\\n' "$@" > '${ bin }/argv'
ls -A > '${ bin }/cwd'
cat > '${ bin }/stdin'
case "$(cat '${ bin }/stdin')" in
  slow) exec sleep 5 ;;
  broken) echo oops; exit 3 ;;
  refused) echo '{"is_error":true,"result":"limit reached"}' ;;
  empty) echo '{"result":"  "}' ;;
  ended) echo '{"result":"half a note"}'; exit 1 ;;
  *) echo '{"result":" a note ","session_id":"s1","usage":{"input_tokens":5,"cache_read_input_tokens":7,"output_tokens":2}}' ;;
esac
`,
    );
    chmodSync(join(bin, 'claude'), 0o755);
    process.env.PATH = `${ bin }:${ path }`;
  });
  afterAll(() => {
    process.env.PATH = path;
  });

  test('the prompt goes over stdin into an empty folder, with no tool', async () => {
    const answer = await askOnce({
      prompt:    'private words',
      timeoutMs: 5000,
    });
    expect(answer).toMatchObject({
      status: 'ok',
      text:   'a note',
      usage:  {
        cache_read_input_tokens: 7,
        input_tokens:            5,
        output_tokens:           2,
      },
    });
    expect(readFileSync(join(bin, 'stdin'), 'utf8')).toBe('private words');
    expect(readFileSync(join(bin, 'cwd'), 'utf8')).toBe('');
    const argv = readFileSync(join(bin, 'argv'), 'utf8');
    expect(argv).not.toContain('private words');
    expect(argv).toMatch(/--tools\n\n--safe-mode\n--strict-mcp-config\n/);
  });

  test('a mark that comes back as plain words is no answer', async () => {
    expect(
      await askOnce({ prompt: 'x', schema: {}, timeoutMs: 5000 }),
    ).toMatchObject({ reason: 'no structured answer', status: 'failed' });
  });

  test.each([
    [ 'broken', /no json \(exit 3\): oops/ ],
    [ 'refused', /limit reached/ ],
    [ 'empty', /empty text/ ],
    [ 'ended', /error \(exit 1\): half a note/ ],
    [ 'slow', /too slow/ ],
  ])('a call that comes back %s says why', async (kind, reason) => {
    const answer = await askOnce({
      prompt:    kind,
      timeoutMs: kind === 'slow' ? 300 : 5000,
    });
    expect(answer).toMatchObject({
      reason: expect.stringMatching(reason),
      status: 'failed',
    });
    expect(
      readdirSync(tmpdir()).filter((name) => /^crow-reader-\w{6}$/.test(name)),
    ).toEqual([]);
  });
});

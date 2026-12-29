import { expect, test } from 'vitest';

import { blockOf, detailsOf, stretchOf } from './handoff-details.ts';

const sha = 'ab12cd34'.repeat(5);
const commits = [
  { files: [ 'src/a.ts', 'src/b.ts' ], sha, subject: '🔧 kiwi: ripe' },
  { files: [ 'src/c.ts' ], sha: 'ffff0000'.repeat(5), subject: 'a wing did it' },
];
const says = (text: string) => ({
  message: { content: [{ text, type: 'text' }] },
  type:    'assistant',
});
const hears = (text: string) => ({ message: { content: text }, type: 'user' });
const calls = (
  name: string,
  input: Record<string, unknown>,
  answer: string,
) => [
  {
    message: { content: [{ id: answer, input, name, type: 'tool_use' }] },
    type:    'assistant',
  },
  {
    message: {
      content: [{ content: answer, tool_use_id: answer, type: 'tool_result' }],
    },
    type: 'user',
  },
];
const block = (...entries: Parameters<typeof detailsOf>[ 0 ]) =>
  blockOf(detailsOf(entries, commits));

test('a commit this thread was shown brings its sha, subject and files; one it never saw does not', () => {
  const text = block(
    ...calls(
      'Bash',
      { command: 'sh commit.sh' },
      `exit 0\n${ sha.slice(0, 8) } ok`,
    ),
  );

  expect(text).toContain('- commits: ab12cd34 🔧 kiwi: ripe\n');
  expect(text).toContain('- files: src/b.ts | src/a.ts');
});

test('only a task still running is live', () => {
  const start = (id: string) =>
    calls(
      'Bash',
      { description: `watch ${ id }` },
      `Command running in background with ID: ${ id }.`,
    );
  const text = block(
    ...start('aaa'),
    ...start('bbb'),
    ...start('ccc'),
    hears('<task-id>aaa</task-id><status>completed</status>'),
    hears('<task-id>ccc</task-id><event>a line</event>'),
    ...calls('TaskStop', { task_id: 'bbb' }, 'stopped'),
  );

  expect(text).toContain('- live tasks: ccc watch ccc');
  expect(text).not.toMatch(/watch (aaa|bbb)/);
});

test('newest first, each once, a socket under its name, a url without its query', () => {
  const text = block(
    says('FRM-1 and FRM-2, see https://a.dev/x?token=1.'),
    says('FRM-1 again, 99 fps at most'),
    ...calls('SendMessage', { to: 'uds:/tmp/7.sock' }, 'sent'),
    hears('<m from="uds:/tmp/7.sock" from-name="🪼 tilde">'),
  );

  expect(text).toContain('- ids: FRM-1 | FRM-2\n');
  expect(text).toContain('- sockets: 🪼 tilde uds:/tmp/7.sock\n');
  expect(text).toContain('- urls: https://a.dev/x\n');
  expect(text).toContain('- numbers: FRM-1 again, 99 fps at most');
});

test('a secret never prints, in a url or beside a number', () => {
  const key = [ 'sk', 'ant', 'api03', 'abcdefgh' ].join('-');
  const text = block(
    says(`took 5 ms with ${ key }`),
    says(`https://a.dev/${ key }`),
    says('api_key=abcdefgh12 after 9 min'),
  );

  expect(text.split('\n')).toHaveLength(1);
});

test('the block stays under its cap and says how many it left out', () => {
  const text = block(
    ...Array.from({ length: 400 }, (_, i) =>
      calls(
        'Write',
        { file_path: `/repo/some/long/folder/file-${ i }.ts` },
        `ok${ i }`,
      ),
    ).flat(),
  );

  expect(Buffer.byteLength(text)).toBeLessThanOrEqual(3000);
  expect(text).toContain('file-399.ts');
  expect(text).toMatch(/ \| \+\d+$/);
});

test('the stretch opens after the last compaction before its end', () => {
  const at = (hour: number, subtype?: string) => ({
    subtype,
    timestamp: `2026-01-01T0${ hour }:00:00.000Z`,
    type:      'system',
  });
  const all = [
    at(1),
    at(2, 'compact_boundary'),
    at(3),
    at(4, 'compact_boundary'),
    at(5),
  ];

  expect(stretchOf(all)).toEqual([ at(5) ]);
  expect(stretchOf(all, undefined, '2026-01-01T03:30:00.000Z')).toEqual([
    at(3),
  ]);
  expect(stretchOf(all, '2026-01-01T03:00:00.000Z')).toHaveLength(3);
});

test('a task started before the stretch still counts', () => {
  const early = calls(
    'Bash',
    { description: 'the pr watch' },
    'Command running in background with ID: ddd.',
  );

  expect(blockOf(detailsOf([ says('hi') ], [], early))).toContain(
    '- live tasks: ddd the pr watch',
  );
});

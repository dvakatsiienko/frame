import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { expect, onTestFinished, test, vi } from 'vitest';

const exec = vi.fn();
vi.mock('herdr', () => ({ exec }));
const { linesOfHis, linesWith } = await import('./join-io.js');

test.each([
  [ 'the lines that hold the words', { code: 0, stdout: 'a\nb\n' }, [ 'a', 'b' ]],
  [ 'none: no line', { code: 1, stdout: '' }, []],
  [ 'a search error: could not be made', { code: 2, stdout: '' }, null ],
])('a transcript search, %s', async (_what, out, lines) => {
  exec.mockResolvedValueOnce(out);
  expect(await linesWith('/t/a.jsonl', 'words')).toEqual(lines);
});

test('a search that never ran could not be made', async () => {
  exec.mockRejectedValueOnce(new Error('no grep'));
  expect(await linesWith('/t/a.jsonl', 'words')).toBeNull();
});

// the shell itself is run: a wrong filter would call words delivered, or lost, with no other sign
test('his lines are the ones since then, never a tool’s answer, and none without a transcript', async () => {
  const dir = mkdtempSync(`${ tmpdir() }/his-lines.`);
  onTestFinished(() => rmSync(dir, { recursive: true }));
  const line = (type: string, content: unknown, timestamp: string) =>
    JSON.stringify({ message: { content }, timestamp, type });
  const mine = line('user', 'say \\ «ok»', '2026-01-02T00:00:00.000Z');
  writeFileSync(
    `${ dir }/a.jsonl`,
    [
      line('user', 'say \\ «ok»', '2026-01-01T00:00:00.000Z'),
      mine,
      line('assistant', 'say \\ «ok»', '2026-01-02T00:00:00.000Z'),
      line(
        'user',
        [{ content: 'say \\ «ok»', type: 'tool_result' }],
        '2026-01-02T00:00:00.000Z',
      ),
      line('user', 'other', '2026-01-02T00:00:00.000Z'),
    ].join('\n'),
  );
  exec.mockImplementation(async (command: string, args: string[]) => ({
    code:   0,
    stdout: execFileSync(command, args, { encoding: 'utf8', timeout: 10_000 }),
  }));
  const words = JSON.stringify('say \\ «ok»').slice(1, -1);
  const since = Date.parse('2026-01-01T12:00:00Z');
  expect([
    await linesOfHis(`${ dir }/a.jsonl`, words, since),
    await linesOfHis(`${ dir }/none.jsonl`, words, since),
  ]).toEqual([[ mine ], []]);
});

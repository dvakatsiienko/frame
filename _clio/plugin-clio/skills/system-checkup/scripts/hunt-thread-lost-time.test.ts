import { expect, test } from 'vitest';

import { commandHead, sumByName } from './hunt-thread-lost-time.ts';

test.each([
  [ 'cd ~/frame && x lane commit msg.txt -- a.ts', 'x lane commit' ],
  [ 'cd ~/frame; rg -n foo | head', 'cd' ],
  [ "cat > a.py <<'E'\nimport sleep\nE\npython3 a.py", 'python3' ],
  [ 'for i in 1 2; do curl -sf x && break; sleep 5; done', 'sleep' ],
  [ '# note\nFOO=1 bun run lint', 'bun lint' ],
  [ 'echo "x; git push"', 'echo' ],
])('%s is named %s', (command, name) => {
  expect(commandHead(command)).toBe(name);
});

test('a name sums its time, its failures and its middle call', () => {
  const calls = [ 10, 20, 90 ].map((ms) => ({
    isError: ms === 90,
    ms,
    name:    'git push',
  }));

  expect(sumByName(calls)).toEqual([
    {
      failed:   1,
      failedMs: 90,
      median:   20,
      n:        3,
      name:     'git push',
      p95:      20,
      total:    120,
    },
  ]);
});

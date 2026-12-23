// `vitest run [--bail=1] [-t <name>] [--root=<dir>] <file>` in the words vitest 5.1.2 prints: frame has no vitest, and `x verify red`
// starts bytes' one. it writes a cache where vitest does, so a run that reaches the real node_modules shows
// 📌 a missing export is a file that did not load here, by node's own imports; vitest throws a TypeError inside the test. no row may rest on it
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
if (args.shift() !== 'run') throw new Error('the stand-in knows `run` alone');
let root = process.cwd();
let only = '';
let file = '';

while (args.length) {
  const arg = args.shift();
  if (arg === '-t') only = args.shift();
  else if (arg.startsWith('--root=')) root = arg.slice('--root='.length);
  else if (arg.startsWith('--bail=')) continue;
  else if (arg.startsWith('-') || file)
    throw new Error(`the stand-in knows no ${ arg }`);
  else file = arg;
}

console.log(`\n RUN  v5.1.2 ${ root }\n`);

for (const cache of [ '.vite', '.vite-temp' ]) {
  mkdirSync(join(root, 'node_modules', cache), { recursive: true });
  writeFileSync(
    join(root, 'node_modules', cache, 'stand-in'),
    String(Date.now()),
  );
}

const end = (state, code) => {
  console.log(`\n Test Files  1 ${ state } (1)\n      Tests  1 ${ state } (1)`);
  process.exit(code);
};
const fail = (row, error) => {
  console.log(
    `\n FAIL  ${ row }\n${ error.name }: ${ error.message }\n ❯ ${ file }:1:1`,
  );
  end('failed', 1);
};

try {
  await import(pathToFileURL(resolve(root, file)).href);
} catch (error) {
  fail(`${ file } [ ${ file } ]`, error);
}

const picked = globalThis.standInTests.filter(({ name }) =>
  name.includes(only),
);
if (!picked.length) end('skipped', 0);

for (const { body, name, timeout } of picked) {
  let timer;
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const error = new Error(`Test timed out in ${ timeout }ms.`);
      error.name = 'TestTimeoutError';
      reject(error);
    }, timeout);
  });
  try {
    await Promise.race([ body(), late ]);
  } catch (error) {
    fail(`${ file } > ${ name }`, error);
  }
  clearTimeout(timer);
}
end('passed', 0);

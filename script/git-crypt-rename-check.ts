// pre-commit: a git-crypt file moved to a path no `filter=git-crypt` line covers ships as plaintext —
// d1bddfb5 put one on public main (2026-10-07). git pairs that move only as a delete plus an add
// (ciphertext and plaintext share nothing), so a crypt delete beside any plaintext add is refused too.
// a file edited in place is judged by its stored bytes: ciphertext at HEAD and plaintext staged is refused.
// old paths are read against HEAD's attributes, so a commit that also drops the pattern hides nothing
import { $ } from 'bun';

// git's stderr on the terminal and a throw on a non-zero exit, so a refused commit says why
const git = (args: string[], input = '') => {
  const run = Bun.spawnSync([ 'git', ...args ], {
    stderr: 'inherit',
    stdin:  Buffer.from(input),
  });
  if (!run.success) throw new Error(`Command failed: git ${ args.join(' ') }`);

  return run.stdout.toString();
};

async function cryptPaths(source: string[], paths: string[]) {
  if (paths.length === 0) return new Set<string>();
  const out = (
    await git(
      [ 'check-attr', ...source, '--stdin', '-z', 'filter' ],
      `${ paths.join('\0') }\0`,
    )
  ).split('\0');
  const crypted = new Set<string>();

  for (let i = 0; i + 2 < out.length; i += 3)
    if (out[ i + 2 ] === 'git-crypt') crypted.add(out[ i ] ?? '');

  return crypted;
}

function isCiphertext(blob: string) {
  const run = Bun.spawnSync([ 'git', 'cat-file', 'blob', blob ], {
    stderr: 'ignore',
  });

  return (
    run.success &&
    run.stdout.subarray(0, 10).toString('latin1') === '\0GITCRYPT\0'
  );
}

if ((await $`git rev-parse --verify -q HEAD`.nothrow().quiet()).exitCode !== 0)
  process.exit(0);

// -z name-status: a rename or copy is `R100\0old\0new`, any other change `A\0path`
const fields = (
  await git([ 'diff', '--cached', '--name-status', '-M', '-C', '-z' ])
).split('\0');
const moves: { from: string; to: string }[] = [];
const deleted: string[] = [];
const added: string[] = [];
const edited: string[] = [];

for (let i = 0; i < fields.length;) {
  const status = fields[ i ] ?? '';
  if (/^[RC]/.test(status)) {
    moves.push({ from: fields[ i + 1 ] ?? '', to: fields[ i + 2 ] ?? '' });
    i += 3;
    continue;
  }
  if (status === 'D') deleted.push(fields[ i + 1 ] ?? '');
  if (status === 'A') added.push(fields[ i + 1 ] ?? '');
  if (status === 'M' || status === 'T') edited.push(fields[ i + 1 ] ?? '');
  i += 2;
}

const wasCrypted = await cryptPaths(
  [ '--source', 'HEAD' ],
  [ ...moves.map((m) => m.from), ...deleted ],
);
const isCrypted = await cryptPaths(
  [ '--cached' ],
  [ ...moves.map((m) => m.to), ...added ],
);
const leaks = moves.filter(
  (m) => wasCrypted.has(m.from) && !isCrypted.has(m.to),
);
// a file whose attribute line went in an earlier commit still holds ciphertext at HEAD, so the bytes answer, not the attributes
const decrypted = edited.filter(
  (p) => isCiphertext(`HEAD:${ p }`) && !isCiphertext(`:${ p }`),
);
const cryptDeletes = deleted.filter((p) => wasCrypted.has(p));
const plainAdds = added.filter((p) => !isCrypted.has(p));

for (const { from, to } of leaks)
  console.error(
    `${ from } → ${ to }: git-crypt at the old path, plaintext at the new one`,
  );

for (const path of decrypted)
  console.error(`${ path }: ciphertext at HEAD, plaintext in this commit`);
if (cryptDeletes.length && plainAdds.length)
  console.error(
    `deletes git-crypt ${ cryptDeletes.join(', ') } and adds plaintext ${ plainAdds.join(', ') }: a move git cannot see`,
  );
if (
  leaks.length ||
  decrypted.length ||
  (cryptDeletes.length && plainAdds.length)
) {
  console.error(
    'git-crypt-rename-check: give each path a `filter=git-crypt diff=git-crypt` line in .gitattributes, or commit the delete on its own when nothing moved',
  );
  process.exit(1);
}

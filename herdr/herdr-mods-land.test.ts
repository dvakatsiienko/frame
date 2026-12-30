import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';

const SCRIPT = join(import.meta.dirname, 'herdr-mods-land.ts');
const GOOD =
  'import { View, div } from "gpui-kit";\nexport default class P extends View { render() { return div().child("ok"); } }\n';

// a fixture frame source and a fixture herdr home, never dima's live folder; `herdr-app check` is stubbed, since the
// real one takes ~7 s through the window and no ci runner has it
function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'herdr-mods-land-'));
  const source = join(root, 'source');
  const home = join(root, 'home');
  const bin = join(root, 'bin');
  mkdirSync(join(source, 'probe'), { recursive: true });
  mkdirSync(join(home, 'mods'), { recursive: true });
  mkdirSync(bin);
  writeFileSync(
    join(bin, 'herdr-app'),
    '#!/bin/sh\nif grep -q "not js" "$2/main.js"; then echo "syntax error"; exit 1; fi\n',
    { mode: 0o755 },
  );
  writeFileSync(join(source, 'probe/mod.json'), '{ "place": "none" }\n');
  writeFileSync(join(source, 'probe/main.js'), GOOD);
  writeFileSync(join(source, 'probe/main.test.ts'), 'test\n');
  const env = {
    ...process.env,
    HERDR_APP_HOME:    home,
    HERDR_LAND_RECORD: join(root, 'record'),
    HERDR_MODS_SOURCE: source,
    PATH:              `${ bin }:${ process.env.PATH }`,
  };

  return { env, landed: join(home, 'mods/probe'), source };
}

const run = (env: NodeJS.ProcessEnv, ...args: string[]) =>
  spawnSync(process.execPath, [ SCRIPT, ...args ], {
    encoding: 'utf8',
    env,
    timeout:  10_000,
  });

describe('a land copies a mod into herdr', () => {
  test('a first land copies what herdr reads and leaves the tests in frame', () => {
    const { env, landed } = fixture();
    const out = run(env, 'probe');
    expect(out.status).toBe(0);
    expect(readFileSync(join(landed, 'main.js'), 'utf8')).toBe(GOOD);
    expect(existsSync(join(landed, 'main.test.ts'))).toBe(false);
  });

  test('main.js lands after a new file it imports', () => {
    const { env, source } = fixture();
    writeFileSync(join(source, 'probe/order.js'), 'export const x = 1;\n');
    const lines = run(env, 'probe')
      .stdout.split('\n')
      .filter((l) => l.includes('copy '));
    expect(lines.at(-1)).toContain('copy main.js');
  });

  test('a second land with nothing changed writes nothing', () => {
    const { env } = fixture();
    run(env, 'probe');
    expect(run(env, 'probe').stdout).toContain('nothing to write');
  });

  test('a dry land names the copy and writes nothing', () => {
    const { env, landed } = fixture();
    expect(run(env, 'probe', '--dry').stdout).toContain('would copy main.js');
    expect(existsSync(landed)).toBe(false);
  });
});

// FRM-659: `herdr-app check` writes herdr's type files into the folder it checks, so the land checks a staged copy
// itself, and a check run on a frame folder never has to happen
describe('a land checks a staged copy first', () => {
  test('a mod that fails the check lands nothing and says why', () => {
    const { env, landed, source } = fixture();
    writeFileSync(join(source, 'probe/main.js'), 'this is not js (\n');
    const out = run(env, 'probe');
    expect(out.status).toBe(1);
    expect(out.stderr).toContain('check failed: syntax error');
    expect(existsSync(landed)).toBe(false);
  });

  test('a dry land runs the check too', () => {
    const { env, source } = fixture();
    writeFileSync(join(source, 'probe/main.js'), 'this is not js (\n');
    expect(run(env, 'probe', '--dry').status).toBe(1);
  });
});

// FRM-659: a mod folder holding herdr's type files kept drifted copies beside the code; the check reads herdr's own
describe('a mod folder keeping its own herdr type file is refused', () => {
  test.each([ 'gpui-kit.d.ts', 'herdr.d.ts' ])('%s', (name) => {
    const { env, landed, source } = fixture();
    writeFileSync(join(source, 'probe', name), 'declare const x: 1;\n');
    const out = run(env, 'probe');
    expect(out.status).toBe(1);
    expect(out.stderr).toContain(`probe/${ name }`);
    expect(existsSync(join(landed, 'main.js'))).toBe(false);
  });
});

describe('the watcher lands a save only when herdr-app check passes', () => {
  let child: ChildProcess | undefined;
  afterEach(() => child?.kill());

  const watching = (env: NodeJS.ProcessEnv) => {
    child = spawn(process.execPath, [ SCRIPT, '--watch', 'probe' ], { env });
    let out = '';
    child.stdout?.on('data', (b) => {
      out += b;
    });
    const until = async (text: string, ms: number) => {
      for (let t = 0; t < ms && !out.includes(text); t += 50)
        await new Promise((r) => setTimeout(r, 50));

      return out;
    };

    return until;
  };

  test('a save that passes the check lands once', async () => {
    const { env, landed, source } = fixture();
    run(env, 'probe');
    const until = watching(env);
    await until('watching', 5000);
    const next = GOOD.replace('"ok"', '"saved"');
    writeFileSync(join(source, 'probe/main.js'), next);
    expect(await until('landed', 8000)).toContain('probe landed, 1 file(s)');
    expect(readFileSync(join(landed, 'main.js'), 'utf8')).toBe(next);
  });

  test('a save renamed over the file lands', async () => {
    const { env, landed, source } = fixture();
    run(env, 'probe');
    const until = watching(env);
    await until('watching', 5000);
    const next = GOOD.replace('"ok"', '"renamed"');
    writeFileSync(join(source, 'probe/.main.js.tmp'), next);
    renameSync(
      join(source, 'probe/.main.js.tmp'),
      join(source, 'probe/main.js'),
    );
    expect(await until('landed', 8000)).toContain('probe landed, 1 file(s)');
    expect(readFileSync(join(landed, 'main.js'), 'utf8')).toBe(next);
  });

  // macroscope's find (FRM-617 lane): a mod.json caught mid-save threw out of the watcher and ended it
  test('a broken mod.json is held, and the watch lands the next good save', async () => {
    const { env, landed, source } = fixture();
    run(env, 'probe');
    const until = watching(env);
    await until('watching', 5000);
    writeFileSync(join(source, 'probe/mod.json'), '{ "place": ');
    expect(await until('held', 8000)).toContain('mod.json');
    writeFileSync(join(source, 'probe/mod.json'), '{ "place": "none" }\n');
    const next = GOOD.replace('"ok"', '"after"');
    writeFileSync(join(source, 'probe/main.js'), next);
    expect(await until('landed', 8000)).toContain('probe landed');
    expect(readFileSync(join(landed, 'main.js'), 'utf8')).toBe(next);
  });

  test('a broken save is held and never reaches herdr', async () => {
    const { env, landed, source } = fixture();
    const until = watching(env);
    await until('watching', 5000);
    writeFileSync(join(source, 'probe/main.js'), 'this is not js (\n');
    expect(await until('held', 8000)).toContain('probe held, check failed');
    expect(existsSync(join(landed, 'main.js'))).toBe(false);
  });
});

// FRM-648: code two mods share lives once in `_shared/`; a mod lists what it takes in its mod.json `shared`
describe('a mod takes its shared files from _shared/', () => {
  const KEYS = 'export const key = 1;\n';
  function withShared() {
    const made = fixture();
    mkdirSync(join(made.source, '_shared'));
    writeFileSync(join(made.source, '_shared/keypress.js'), KEYS);
    writeFileSync(
      join(made.source, 'probe/mod.json'),
      '{ "place": "none", "shared": ["keypress.js"] }\n',
    );

    return made;
  }

  test('a land copies each shared file the mod lists', () => {
    const { env, landed } = withShared();
    expect(run(env, 'probe').status).toBe(0);
    expect(readFileSync(join(landed, 'keypress.js'), 'utf8')).toBe(KEYS);
  });

  test('a change in _shared/ lands again', () => {
    const { env, landed, source } = withShared();
    run(env, 'probe');
    writeFileSync(
      join(source, '_shared/keypress.js'),
      'export const key = 2;\n',
    );
    expect(run(env, 'probe').stdout).toContain('copy keypress.js');
    expect(readFileSync(join(landed, 'keypress.js'), 'utf8')).toContain('2');
  });

  test('a listed file missing from _shared/ is refused, nothing landed', () => {
    const { env, landed, source } = withShared();
    writeFileSync(
      join(source, 'probe/mod.json'),
      '{ "place": "none", "shared": ["gone.js"] }\n',
    );
    const out = run(env, 'probe');
    expect(out.status).toBe(1);
    expect(out.stderr).toContain('gone.js');
    expect(existsSync(join(landed, 'main.js'))).toBe(false);
  });

  test('a mod keeping its own copy of a shared file is refused: the copy would drift', () => {
    const { env, source } = withShared();
    writeFileSync(join(source, 'probe/keypress.js'), KEYS);
    const out = run(env, 'probe');
    expect(out.status).toBe(1);
    expect(out.stderr).toContain('keypress.js');
  });
});

describe('a land of a layout writes one new file', () => {
  const layouts = () => {
    const { env, source } = fixture();
    const his = join(env.HERDR_APP_HOME ?? '', 'layouts');

    for (const dir of [ join(source, '../layouts'), his ]) mkdirSync(dir);

    for (const name of [ 'playground', 'itrout', 'itrout-light' ])
      writeFileSync(join(source, `../layouts/${ name }.json`), '{"a":1}');

    return { env, his };
  };

  test('the playground lands once, and again writes nothing', () => {
    const { env, his } = layouts();
    expect(run(env, '--layout', 'playground').status).toBe(0);
    const landed = join(his, 'playground.json');
    expect(readFileSync(landed, 'utf8')).toBe('{"a":1}');
    const again = run(env, '--layout', 'playground');
    expect(again.stdout).toContain('already landed');
  });

  test('a file frame wrote last is replaced by the next land', () => {
    const { env, his } = layouts();
    expect(run(env, '--layout', 'itrout').status).toBe(0);
    const source = join(env.HERDR_MODS_SOURCE ?? '', '../layouts/itrout.json');
    writeFileSync(source, '{"a":2}');
    expect(run(env, '--layout', 'itrout').status).toBe(0);
    expect(readFileSync(join(his, 'itrout.json'), 'utf8')).toBe('{"a":2}');
  });

  test('a file he changed after the last land is left as it is', () => {
    const { env, his } = layouts();
    expect(run(env, '--layout', 'itrout').status).toBe(0);
    const landed = join(his, 'itrout.json');
    writeFileSync(landed, '{"his":1}');
    const source = join(env.HERDR_MODS_SOURCE ?? '', '../layouts/itrout.json');
    writeFileSync(source, '{"a":2}');
    expect(run(env, '--layout', 'itrout').status).toBe(1);
    expect(readFileSync(landed, 'utf8')).toBe('{"his":1}');
  });

  test('a theme lands into themes/, a layout name is no theme', () => {
    const { env } = layouts();
    const source = join(env.HERDR_MODS_SOURCE ?? '', '../themes');
    mkdirSync(source);
    writeFileSync(join(source, 'itrout-dark.json'), '{"t":1}');
    expect(run(env, '--theme', 'itrout-dark').status).toBe(0);
    const home = env.HERDR_APP_HOME ?? '';
    expect(readFileSync(join(home, 'themes/itrout-dark.json'), 'utf8')).toBe(
      '{"t":1}',
    );
    expect(run(env, '--theme', 'itrout').status).toBe(1);
  });

  test('a file there with other content is left as it is', () => {
    const { env, his } = layouts();
    const landed = join(his, 'playground.json');
    writeFileSync(landed, '{"his":1}');
    expect(run(env, '--layout', 'playground').status).toBe(1);
    expect(readFileSync(landed, 'utf8')).toBe('{"his":1}');
  });

  test('a dry land and any other name write nothing', () => {
    const { env, his } = layouts();
    expect(run(env, '--layout', 'playground', '--dry').status).toBe(0);
    expect(run(env, '--layout', 'itrout-light').status).toBe(1);
    expect(run(env, '--layout', '../mods/x').status).toBe(1);
    expect(readdirSync(his)).toEqual([]);
  });
});

// FRM-723: a restart of the chat with no copy of his unsent words is refused, whoever starts it
describe('a land of the chat keeps his unsent words first', () => {
  function chat(store: string | null) {
    const made = fixture();
    const home = made.env.HERDR_APP_HOME ?? '';
    const data = join(home, 'data/x-herdr-chat');
    const live = join(home, 'mods/x-herdr-chat');
    mkdirSync(join(made.source, 'x-herdr-chat'));
    writeFileSync(join(made.source, 'x-herdr-chat/mod.json'), '{}\n');
    writeFileSync(join(made.source, 'x-herdr-chat/main.js'), GOOD);
    mkdirSync(live);
    writeFileSync(join(live, 'main.js'), 'old');
    mkdirSync(data, { recursive: true });
    // a draw after any land, so nothing waits for one
    writeFileSync(join(data, 'drawn.json'), '{"at":9999999999999}');
    if (store !== null) writeFileSync(join(data, 'store-1a.json'), store);

    return {
      copies: join(made.env.HERDR_LAND_RECORD, 'chat-words'),
      env:    made.env,
      live:   join(live, 'main.js'),
    };
  }

  test('they are copied, then said to stand', () => {
    const { copies, env, live } = chat('{"draft:/t.jsonl":"half a line"}');
    const out = run(env, 'x-herdr-chat', '--now');
    expect(out.stderr).toBe('');
    expect(out.status).toBe(0);
    expect(out.stdout).toContain('all there');
    expect(readFileSync(live, 'utf8')).toBe(GOOD);
    const [ copy = '' ] = readdirSync(copies);
    expect(readFileSync(join(copies, copy), 'utf8')).toContain('half a line');
  });

  const CUT = '{"draft:/t.jsonl":"half';
  test.each([
    [ 'no store', null, 'x-herdr-chat', 'no copy' ],
    [ 'a store cut short', CUT, 'x-herdr-chat', 'no copy' ],
    [ 'a name the shell completed', CUT, 'x-herdr-chat/', 'no copy' ],
    // this disk opens it too
    [ 'a name in other letters', CUT, 'X-herdr-chat', 'no mod.json' ],
    [ 'a path', CUT, './x-herdr-chat', 'no mod.json' ],
  ])('with %s nothing lands', (_, store, name, why) => {
    const { env, live } = chat(store);
    const out = run(env, name, '--now');
    expect(out.status).toBe(1);
    expect(out.stderr).toContain(why);
    expect(readFileSync(live, 'utf8')).toBe('old');
  });
});

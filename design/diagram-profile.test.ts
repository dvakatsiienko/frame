import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { runScript } from './lib/run.ts';

// the two files of diagram-design 2.6.279 the script reads, as the plugin ships them
const plugin = join(import.meta.dirname, 'fixtures/diagram-design');

describe('design:diagram-profile', () => {
  const setup = () => {
    const root = mkdtempSync(join(tmpdir(), 'diagram-profile-test-'));
    const appDir = join(root, 'chords');
    cpSync(join(import.meta.dirname, 'fixtures', 'chords'), appDir, {
      recursive: true,
    });
    const profilesDir = join(root, 'profiles');
    const run = (...extra: string[]) =>
      runScript('diagram-profile', [
        appDir,
        '--profiles-dir',
        profilesDir,
        '--plugin-dir',
        plugin,
        ...extra,
      ]);

    return { appDir, profilePath: join(profilesDir, 'chords.md'), run };
  };

  it("writes the app's colours and fonts as a profile, and the marker that selects it", () => {
    const { appDir, profilePath, run } = setup();

    const { status } = run();

    const profile = readFileSync(profilePath, 'utf8');
    expect(status).toBe(0);
    expect(profile.match(/<!-- diagram-design-profile/g)).toHaveLength(1);
    expect(rolesOf(profile)).toEqual([
      'accent #1753d9 #3b7bff',
      'accent-tint rgba(23,83,217,0.08) rgba(59,123,255,0.1)',
      'ink #171a20 #f8f9fb',
      'ink-strong #ffffff #ffffff',
      'link #1753d9 #3b7bff',
      'muted #5b6170 #7c8496',
      'paper #f8f9fb #171a20',
      'paper-2 #eceef2 #25272d',
      'rule rgba(23,26,32,0.12) rgba(248,249,251,0.12)',
      'rule-solid rgba(23,26,32,0.25) rgba(248,249,251,0.25)',
      'soft #5b6170 #7c8496',
    ]);
    expect(profile).toMatch(/\| `sublabel` \| IBM Plex Mono \|/);
    expect(readFileSync(join(appDir, '.diagram-design'), 'utf8')).toBe(
      'profile: chords\n',
    );
  });

  it('follows a token that changed in design.json on the next run', () => {
    const { appDir, profilePath, run } = setup();
    run();
    const sidecar = join(appDir, '.impeccable', 'design.json');
    writeFileSync(
      sidecar,
      readFileSync(sidecar, 'utf8').replaceAll('#f8f9fb', '#fcfdff'),
    );

    run();

    expect(readFileSync(profilePath, 'utf8')).toMatch(
      /\| `paper` \|.*`#fcfdff`/,
    );
  });

  it('reads unquoted font families too and skips a serif stack', () => {
    const { appDir, profilePath, run } = setup();
    const sidecar = join(appDir, '.impeccable', 'design.json');
    const tree = JSON.parse(readFileSync(sidecar, 'utf8'));
    tree.components = [
      {
        css: '.a{font-family:Karla,sans-serif}.b{font-family:Menlo,monospace}.c{font-family:"Lora",serif}.c2{font-family:"Lora",serif}.c3{font-family:"Lora",serif}',
      },
    ];
    writeFileSync(sidecar, JSON.stringify(tree));

    run();

    const profile = readFileSync(profilePath, 'utf8');
    expect(profile).toMatch(/\| `node-name` \| Karla \(sans\) \|/);
    expect(profile).toMatch(/\| `sublabel` \| Menlo \|/);
  });

  it('names a role that fails the contrast contract and writes nothing', () => {
    const { appDir, profilePath, run } = setup();

    const { status, stderr } = run('--set', 'light.ink=#f8f9fb');

    expect(status).toBe(1);
    expect(stderr).toContain('FAIL light ink');
    expect(existsSync(profilePath)).toBe(false);
    expect(existsSync(join(appDir, '.diagram-design'))).toBe(false);
  });

  it('refuses a profile named default', () => {
    const { run } = setup();

    expect(run('--slug', 'default').status).toBe(2);
  });
});

// each role with its light and its dark value
function rolesOf(profile: string) {
  return [
    ...profile.matchAll(
      /^\| `([a-z0-9-]+)` \|[^|]*\| `([^`]+)`[^|]*\| `([^`]+)`/gm,
    ),
  ]
    .map(([ , ...cells ]) => cells.join(' '))
    .sort();
}

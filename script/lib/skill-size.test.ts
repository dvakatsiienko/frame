/**
 * ? claude code re-attaches a loaded skill after a compaction cut at 19,995 chars (probe
 * ? 2026-09-30, cc 2.1.285) — a longer SKILL.md loses its tail in every compacted session.
 */

/* Core */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from 'vitest';

const reattachCap = 19_995;
const margin = 1_000;
const root = path.resolve(import.meta.dirname, '../..');
const skillDirs = [ 'home/.claude/plugin-x/skills', '_clio/plugin-clio/skills' ];

const skills = skillDirs.flatMap((dir) =>
  readdirSync(path.join(root, dir), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(dir, entry.name, 'SKILL.md')),
);

// crew-dna rides every member's step 0, so the dna and the role skills it slimmed hold tighter caps
const crewCaps = {
  'crew-adviser':     12_000,
  // +150: the stray mode branch, FRM-627, dima o90; +150: notes ride its «final» to the sixth sense (dima, 2026-11-23)
  'crew-codie':       12_300,
  'crew-designer':    12_000,
  // +600: the messaging contract's one home, moved in from four files (dima, 2026-11-23); +70: a state-changing chain joins with && (his o14, 2026-11-26); +90: Cua for native windows, every member (his o9, 2027-01-01)
  'crew-dna':         7_760,
  'crew-lead':        12_000,
  // +150: the size-cap grade line, FRM-629, dima o3; +150: its exit message is the one clean report and hands on codie's notes (dima, 2026-11-23)
  'crew-sixth-sense': 12_300,
} as const satisfies Record<string, number>;

const countChars = (file: string) =>
  [ ...readFileSync(path.join(root, file), 'utf8') ].length;

test.each(skills)('%s fits the compaction re-attach cap', (file) => {
  const chars = countChars(file);
  expect(
    chars,
    `${ file }: ${ chars } chars, cap ${ reattachCap } − ${ margin } margin`,
  ).toBeLessThan(reattachCap - margin);
});

test.each(Object.entries(crewCaps))('%s fits its crew cap', (name, cap) => {
  const file = `home/.claude/plugin-x/skills/${ name }/SKILL.md`;
  const chars = countChars(file);
  expect(chars, `${ file }: ${ chars } chars, crew cap ${ cap }`).toBeLessThanOrEqual(
    cap,
  );
});

import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';

const root = join(import.meta.dirname, '..', '..');
const instructions = globSync(
    [
        'home/.claude/rules/*.md',
        'home/.claude/plugin-x/skills/**/*.md',
        '_clio/memory/*.md',
        '_clio/plugin-clio/skills/**/*.md',
        '_tilde/AGENTS.md',
        '_crow/*.md',
        '_duet/AGENTS.md',
        '_clio/AGENTS.md',
        'AGENTS.md',
        'home/.claude/CLAUDE.md',
        'home/.claude/plugin-x/mods/x-mod-stash/GLOSSARY.md',
    ],
    { cwd: root },
);
// his quotes keep their numbers: «…» is history; ~20–25 % is the lane reuse rule's own line (crew-lead models.md)
const holdsWindNumber = (line: string) => {
    const ours = line.replaceAll(/«[^»]*»|~20–25 %/g, '');
    return /second[- ]wind|\bwinds?\b/i.test(ours) && /\d ?%/.test(ours);
};

test('the second wind thresholds live in the mod settings, never in an instruction file', () => {
    expect(instructions.length).toBeGreaterThan(50);
    expect(
        instructions.flatMap((file) =>
            readFileSync(join(root, file), 'utf8')
                .split('\n')
                .flatMap((line, index, lines) =>
                    // a sentence wrapped after its number says «wind» on the next line
                    holdsWindNumber(
                        /\d ?%$/.test(line)
                            ? `${line} ${lines[index + 1] ?? ''}`
                            : line,
                    )
                        ? [`${file}:${index + 1}`]
                        : [],
                ),
        ),
    ).toEqual([]);
});

test('a line with a number of its own is caught, a quoted one is not', () => {
    expect(holdsWindNumber('at your 55 % notice → the wind')).toBe(true);
    expect(holdsWindNumber('dima: «second wind before 60%»; no number')).toBe(
        false,
    );
});

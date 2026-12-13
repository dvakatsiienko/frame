import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// a kept terminal's argv[0] is what herdr starts again after a lost core or a reboot: a door that hands it one
// string (`'claude --model …'`) or drops the program (`-- -n …`) leaves a record that can never start (FRM-730,
// holder.log after the 13 Dec reboot)
const FRAME = join(import.meta.dirname, '../../../../../..');
const DOORS = [
    '_clio/script/clio-start.sh',
    '_clio/script/clio-revive.sh',
    'home/.config/zsh-custom/aliases.zsh',
    'home/.claude/plugin-x/skills/herdr/SKILL.md',
];

describe('every herdr start door hands herdr a program it can start', () => {
    for (const door of DOORS) {
        const lines = hcRunLines(
            readFileSync(join(FRAME, door), 'utf8'),
        ).filter((line) => line.includes('--keep'));
        it(`${door} starts claude, env-wrapped or bare`, () => {
            expect(lines.length).toBeGreaterThan(0);
            for (const line of lines)
                expect(startedProgram(line), line).toBe('claude');
        });
    }
});

describe('the broken shapes read as no program', () => {
    it.each([
        "hc run --bg --no-parent 'claude --model claude-haiku-5-5'",
        "hc run --bg --keep -- 'claude --model claude-haiku-5-5'",
        "hc run --bg --keep -- -n 'x' --model haiku",
        "hc run --keep -- env HERDR_RESUME_FLAGS='' -n 'x'",
    ])('%s', (line) => {
        expect(startedProgram(line)).not.toBe('claude');
    });
});

function hcRunLines(text: string) {
    return text
        .replaceAll(/\\\n\s*/g, ' ')
        .split('\n')
        .flatMap((line) => line.match(/hc run .*/g) ?? []);
}

// the program word after `--`, past an `env` wrapper's `-u NAME` pairs and `NAME=value` words
function startedProgram(line: string) {
    const words = shellWords(line);
    const dashes = words.indexOf('--');
    if (dashes < 0) return undefined;
    let i = dashes + 1;
    if (words[i] === 'env') {
        i++;
        while (words[i] === '-u' || /^[A-Za-z_]\w*=/.test(words[i] ?? ''))
            i += words[i] === '-u' ? 2 : 1;
    }
    return words[i];
}

// quotes group, an unquoted `)` or `|` ends the command; enough for a start line, never a full shell parser
function shellWords(line: string) {
    const words: string[] = [];
    for (const [word] of line.matchAll(
        /(?:'[^']*'|"[^"]*"|[^\s'")|])+|[)|]/g,
    )) {
        if (word === ')' || word === '|') break;
        words.push(word.replaceAll(/'([^']*)'|"([^"]*)"/g, '$1$2'));
    }
    return words;
}

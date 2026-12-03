import { describe, expect, test } from 'vitest';

import { missingQuantities, specSection } from './seal-numbers.ts';

const body = [
    '## wish',
    '* a wish line, 99 s here never counts',
    '## decided',
    '* the read starts within 30 seconds',
    '## 🎯 done test',
    '* given a reply, then the bubble opens in 200 ms',
    '## out',
    '* 500 ms is out',
].join('\n');

const spec = (section: string) =>
    `## FRM-1 — a chunk\n${section}\n## FRM-2 — the next\n* 45 seconds`;

describe('a sealed spec keeps the signed numbers', () => {
    test('a spec holding every signed number passes', () => {
        const section = specSection(
            spec('* within 30 seconds\n* opens in 200 ms'),
            'FRM-1',
        );
        expect(missingQuantities(body, section)).toEqual([]);
    });

    test('a loosened number is named', () => {
        const section = specSection(
            spec('* within 45 seconds\n* opens in 200 ms'),
            'FRM-1',
        );
        expect(missingQuantities(body, section)).toEqual(['30seconds']);
    });

    test('a number only the next section holds does not count', () => {
        const section = specSection(spec('* opens in 200 ms'), 'FRM-1');
        expect(section).not.toContain('45 seconds');
        expect(missingQuantities(body, section)).toEqual(['30seconds']);
    });
});

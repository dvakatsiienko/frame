import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// x reads x-mod-holds' holds files from its own fixture; the mod's test pins the bytes its writer emits as `WRITTEN`, so
// the fixture is the writer's output only while the two read the same
const HERE = import.meta.dirname;
const WRITTEN = /^const WRITTEN =\s*'(.*)';$/m;

describe('the holds file x reads', () => {
    it("is byte for byte what x-mod-holds' writer emits", () => {
        const test = readFileSync(
            join(HERE, 'x-mod-holds/tests/holds.test.ts'),
            'utf8',
        );
        const written = WRITTEN.exec(test)?.[1]?.replaceAll('\\n', '\n');
        const fixture = readFileSync(
            join(HERE, '../../../../x/go/testdata/holds/session.json'),
            'utf8',
        );
        expect(written).toBeDefined();
        expect(fixture).toBe(written);
    });
});

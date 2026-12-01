import { describe, expect, test, vi } from 'vitest';

vi.mock('gpui-base', () => ({ TextView: {} }));
vi.mock('gpui-kit', () => ({ div: () => ({}) }));
vi.mock('herdr', () => ({ settings: () => ({}) }));

import { literalAngles } from './look.js';

describe('ask text draws as typed', () => {
    test('angle brackets outside code survive markdown', () => {
        expect(literalAngles('prefills «ok <target>»')).toBe(
            'prefills «ok \\<target>»',
        );
    });

    test('angle brackets inside a code span stay as written', () => {
        expect(literalAngles('run `x lane commit <msg>` now')).toBe(
            'run `x lane commit <msg>` now',
        );
    });
});

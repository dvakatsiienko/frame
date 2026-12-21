import { expect, test } from 'vitest';

import { typedOf } from './chat-lines.ts';

const queued = (origin: object) => ({
    attachment: {
        origin,
        prompt: 'ship the kiwi page',
        type: 'queued_command',
    },
    type: 'attachment',
});
test.each([
    ['he queued', { kind: 'human' }, 'ship the kiwi page'],
    [
        'x-mod-stash sent as his (FRM-764)',
        { asUser: true, kind: 'plugin', name: 'x-mod-stash' },
        'ship the kiwi page',
    ],
    [
        'x-mod-stash sent as its own',
        { kind: 'plugin', name: 'x-mod-stash' },
        '',
    ],
    [
        'another plugin sent as his',
        { asUser: true, kind: 'plugin', name: 'x-other' },
        '',
    ],
    ['a peer sent', { kind: 'peer' }, ''],
])('a line %s', (_who, origin, said) => {
    expect(typedOf(queued(origin))).toBe(said);
});

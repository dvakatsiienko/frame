import { describe, expect, it } from 'vitest';

import { report, unreadOf } from './watch-unread.ts';

const watch = (url: string, last_changed: number, viewed: boolean) => ({
  last_changed,
  last_error: false as const,
  title:      `${ url } — why: r`,
  url,
  viewed,
});

const change = {
  changes:           2,
  diff:              '+new release',
  no_net_difference: false,
  uuid:              'a',
};

describe('unreadOf', () => {
  it('takes only a watch that changed and is not viewed', () => {
    const list = {
      a: watch('u1', 5, false),
      b: watch('u2', 5, true),
      c: watch('u3', 0, false),
    };
    expect(unreadOf(list).map(([ uuid ]) => uuid)).toEqual([ 'a' ]);
  });
});

describe('report', () => {
  const unread: [string, ReturnType<typeof watch>][] = [
    [ 'a', watch('https://x.dev/?a=1&b=2', 5, false) ],
    [ 'b', watch("https://x.dev/it's", 5, false) ],
  ];

  it('prints reason, diff, broken ones and the mark command', () => {
    const out = report({
      broken:       [[ 'c', { ...watch('u3', 0, false), last_error: '403' }]],
      changes:      [ change ],
      isIncomplete: false,
      to:           90,
      unread,
    });
    expect(out).toContain('— why: r');
    expect(out).toContain('+new release');
    expect(out).toContain('u3 · 403');
    expect(out).toContain(
      `watch-viewed --to 90 'https://x.dev/?a=1&b=2' 'https://x.dev/it'\\''s'`,
    );
  });

  it('leaves a watch the server never reached out of the mark', () => {
    const out = report({
      broken:       [],
      changes:      [ change ],
      isIncomplete: true,
      to:           90,
      unread,
    });
    expect(out.split('\n').at(-1)).toBe(
      "mark them: bun run x-changedetector:watch-viewed --to 90 'https://x.dev/?a=1&b=2'",
    );
  });

  it('prints no command when nothing is unread', () => {
    expect(
      report({
        broken:       [],
        changes:      [],
        isIncomplete: false,
        to:           90,
        unread:       [],
      }),
    ).toBe('read to 90 · unread 0 · broken 0');
  });
});

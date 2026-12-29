import { describe, expect, it } from 'vitest';

import { parseViewed } from './watch-viewed.ts';

const url = 'https://example.com/a';

describe('parseViewed', () => {
  it('marks up to now without --to', () => {
    expect(parseViewed([ url ], 100)).toEqual({ to: 100, urls: [ url ] });
  });

  it('marks up to the time of the read with --to', () => {
    expect(parseViewed([ '--to', '90', url ], 100)).toEqual({
      to:   90,
      urls: [ url ],
    });
  });

  it('refuses a bad time, no url and a stray flag', () => {
    for (const argv of [
      [],
      [ '--to', '90' ],
      [ '--to' ],
      [ '--to', url ],
      [ '--to', '', url ],
      [ '--to', '0', url ],
      [ '--to', '9.5', url ],
      [ '--to', '101', url ],
      [ '--to=90', url ],
      [ url, '--to', '90' ],
    ])
      expect(parseViewed(argv, 100)).toBeUndefined();
  });
});

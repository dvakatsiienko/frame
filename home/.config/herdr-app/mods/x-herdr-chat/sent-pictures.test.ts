import { describe, expect, test, vi } from 'vitest';

import { askTwice } from './lost-reads.js';
import { createSentPictures, decodeBase64, SENT_DIR } from './sent-pictures.js';

const logged = vi.hoisted(() => [] as string[][]);
vi.mock('herdr', () => ({
  exec: async (_program: string, args: string[]) => {
    logged.push(args.slice(-2));
  },
  home: () => '/h',
}));
// the wait runs out a macrotask later, past every answer that comes
const cx = { sleep: () => new Promise((done) => setTimeout(done, 0)) };

const inline = (id: string, data: string) => ({
  data,
  id,
  media: 'image/jpeg',
  path:  null,
});

function rig(names: string[] = []) {
  const io = {
    home:  '/app',
    list:  vi.fn(async () => names),
    thumb: vi.fn(
      async (path: string): Promise<string | null> =>
        `thumbs/${ path.length }.png`,
    ),
    write: vi.fn(async (_rel: string, _bytes: Uint8Array) => true),
  };

  const pictures = createSentPictures(io);
  const drawn = vi.fn();
  logged.length = 0;

  return {
    drawn,
    io,
    sent: {
      ...pictures,
      make: (list: Parameters<typeof pictures.make>[ 0 ]) =>
        pictures.make(
          list,
          (path, ask) => askTwice(cx as never, 'a picture', path, ask),
          drawn,
        ),
    },
  };
}

describe('base64 decodes to the bytes herdr writes', () => {
  test.each([
    [ '', []],
    [ 'TQ==', [ 77 ]],
    [ 'TWE=', [ 77, 97 ]],
    [ 'TWFu', [ 77, 97, 110 ]],
    [ 'TWFu\nTWE=', [ 77, 97, 110, 77, 97 ]],
    [ '/+8=', [ 255, 239 ]],
  ])('%j', (text, bytes) => {
    expect([ ...decodeBase64(text) ]).toEqual(bytes);
  });
});

describe('each sent picture gets one file image() can draw (FRM-638 slice 5)', () => {
  test('an inline picture is written once from its bytes, then drawn from its file', async () => {
    const { drawn, io, sent } = rig();
    const picture = inline('u-1-0', 'TWFu');
    expect(sent.relOf(picture)).toBeNull();
    await sent.make([ picture ]);
    expect(sent.pathOf(picture)).toBe(`/app/${ SENT_DIR }/u-1-0.jpg`);
    expect(io.thumb).toHaveBeenCalledWith(`/app/${ SENT_DIR }/u-1-0.jpg`);
    expect(sent.relOf(picture)).toBe(
      `thumbs/${ `/app/${ SENT_DIR }/u-1-0.jpg`.length }.png`,
    );
    await sent.make([ picture ]);
    expect(drawn).toHaveBeenCalledTimes(1);
    expect(io.write).toHaveBeenCalledTimes(1);
    expect([ ...(io.write.mock.calls[ 0 ]?.[ 1 ] ?? []) ]).toEqual([ 77, 97, 110 ]);
  });

  test('after a reload, a picture already written is never written again', async () => {
    const { io, sent } = rig([ 'u-1-0.jpg' ]);
    await sent.make([ inline('u-1-0', 'TWFu') ]);
    expect(io.write).not.toHaveBeenCalled();
    expect(sent.pathOf(inline('u-1-0', ''))).toBe(`/app/${ SENT_DIR }/u-1-0.jpg`);
  });

  test('a picture sent by path gets its square from the file itself', async () => {
    const { io, sent } = rig();
    const picture = {
      data:  null,
      id:    'u-2-0',
      media: null,
      path:  '/a.png',
    };
    await sent.make([ picture ]);
    expect(io.thumb).toHaveBeenCalledWith('/a.png');
    expect(sent.relOf(picture)).toBe('thumbs/6.png');
    expect(sent.pathOf(picture)).toBe('/a.png');
  });

  test('a write that fails leaves the picture undrawn, and the next one still made', async () => {
    const { io, sent } = rig();
    io.write.mockResolvedValueOnce(false);
    const [ a, b ] = [ inline('u-3-0', 'TQ=='), inline('u-3-1', 'TQ==') ];
    await sent.make([ a, b ]);
    expect(sent.relOf(a)).toBeNull();
    expect(sent.relOf(b)).not.toBeNull();
  });
});

describe('a picture that failed is asked for once an opening (macroscope, slice 5; FRM-768)', () => {
  const gone = { data: null, id: 'u-4-0', media: null, path: '/c.png' };

  test('its file gone: no look asks again, and its thread opened again does', async () => {
    const { io, sent } = rig();
    io.thumb.mockResolvedValueOnce(null);

    for (let look = 0; look < 3; look++) await sent.make([ gone ]);
    expect(io.thumb).toHaveBeenCalledTimes(1);
    sent.forgetFailed();
    await sent.make([ gone ]);
    expect(sent.relOf(gone)).toBe('thumbs/6.png');
  });

  test('its write refused: the same', async () => {
    const { io, sent } = rig();
    const picture = inline('u-4-1', 'TQ==');
    io.write.mockResolvedValue(false);

    for (let look = 0; look < 3; look++) await sent.make([ picture ]);
    expect(io.write).toHaveBeenCalledTimes(1);
  });
});

describe('a picture herdr never answers for is asked again (FRM-768:W12)', () => {
  const never = () => new Promise<never>(() => {});
  const [ a, b ] = [ inline('u-5-0', 'TQ=='), inline('u-5-1', 'TQ==') ];
  const file = (name: string) => `/app/${ SENT_DIR }/${ name }`;

  test.each([
    [ 'list', `/app/${ SENT_DIR }` ],
    [ 'write', file('u-5-0.jpg') ],
    [ 'thumb', file('u-5-0.jpg') ],
  ] as const)(
    'one lost %s: both are drawn, and the log names it',
    async (step, path) => {
      const { drawn, io, sent } = rig();
      io[ step ].mockImplementationOnce(never);
      await sent.make([ a, b ]);
      expect([ sent.relOf(a), sent.relOf(b) ]).not.toContain(null);
      expect(drawn).toHaveBeenCalledTimes(2);
      expect(logged).toEqual([[ 'a picture', path ]]);
    },
  );

  test('lost twice, the next is still drawn, and a later pass draws it', async () => {
    const { io, sent } = rig();
    io.write.mockImplementationOnce(never).mockImplementationOnce(never);
    await sent.make([ a, b ]);
    expect(sent.relOf(a)).toBeNull();
    expect(sent.relOf(b)).not.toBeNull();
    await sent.make([ a, b ]);
    expect(sent.relOf(a)).not.toBeNull();
  });

  test('names lost twice: the picture is written again, and the next pass asks for them once more', async () => {
    const { io, sent } = rig([ 'u-5-1.jpg' ]);
    io.list.mockImplementationOnce(never).mockImplementationOnce(never);
    await sent.make([ a ]);
    expect(sent.relOf(a)).not.toBeNull();
    await sent.make([ b ]);
    expect(io.write).toHaveBeenCalledTimes(1);
  });
});

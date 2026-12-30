import { exec, readTextFile, writeTextFile } from 'herdr';
import { beforeEach, describe, expect, test, vi } from 'vitest';

vi.mock('herdr', () => ({
  exec:          vi.fn(),
  hc:            vi.fn(async () => ({ code: 0, stderr: '', stdout: '' })),
  home:          () => '/h',
  readTextFile:  vi.fn(),
  writeTextFile: vi.fn(),
}));

import { createHandedBack } from './handed-back.js';
import { joinFiles } from './join-file-world.ts';
import { JOIN_TAKE_MS } from './joins.js';
import { passage } from './notes-world.ts';
import { createNotes } from './notes.js';
import { createQuills } from './quill.js';
import { createSendPath } from './send-path.js';
import { createTabPlaces, wayBackOf } from './way-back.js';
import '../_shared/emoji-fixture.ts';

const DIR = '/h/.claude/shelf/board/herdr-joins';
const A = '/t/a.jsonl';
const B = '/t/b.jsonl';
const JOINS = `${ DIR }/a.jsonl`;
const BACK = `${ DIR }/back/a.jsonl`;
const NONE = { joined: [], taken: [], waiting: [] };
const NOTE = 'on "the retry is cheap": is it?';

/** the chat over one store and one disk, the stash played by hand; `load` is the mod loaded, anew after a reload */
function world() {
  const disk = joinFiles({ now: 1_000_000 });
  const transcript: string[] = [];
  const kept = new Map<string, string>();
  const store = {
    getItem:    (key: string) => kept.get(key) ?? null,
    removeItem: (key: string) => kept.delete(key),
    setItem:    (key: string, text: string) => {
      if (at.isStoreFull && key.startsWith('draft:')) return;
      kept.set(key, text);
    },
  };
  const at = {
    file:            A,
    /** its Claude is still on its way out */
    isEnding:        false,
    isLive:          true,
    isSearchRefused: false,
    isStoreFull:     false,
    /** the files' own list never reached the disk */
    isFileSaveCut:   false,
    /** the transcript that holds the quill of the thread he pressed in */
    movedTo:         null as string | null,
    /** the tab of thread A stands no more */
    isTabGone:       false,
  };
  const files = new Map<string, string[]>();
  let ids = 0;
  vi.mocked(readTextFile).mockImplementation(
    async (path) => (await disk.io.read(path)) as never,
  );
  vi.mocked(writeTextFile).mockImplementation(
    async (path, text, expected) =>
      (await disk.io.write(path, text, expected ?? null)) as never,
  );
  vi.mocked(exec).mockImplementation(async (command, args = []) => {
    const answer = (isOk: boolean, stdout = '') =>
      ({ code: isOk ? 0 : 1, stderr: '', stdout }) as never;
    if (command === 'mkdir') return answer(await disk.io.lock(args[ 0 ] ?? ''));
    if (command === 'rmdir') {
      await disk.io.unlock(args[ 0 ] ?? '');

      return answer(true);
    }
    if (command === 'sleep') vi.setSystemTime(Date.now() + 100);
    if (command === '/bin/sh' && args[ 3 ]?.startsWith('/t/'))
      return answer(
        !at.isSearchRefused,
        transcript.filter((line) => line.includes(args[ 4 ] ?? '')).join('\n'),
      );

    return answer(command === 'sleep');
  });

  const load = () => {
    const cx = {
      notify: () => {},
      spawn:  (run: (cx: unknown) => unknown) => run(cx),
      timer:  { after: () => {} },
    } as never;
    const quills = createQuills(store);
    const path = createSendPath({
      attachments: {
        add: (thread: string, paths: string[]) =>
          files.set(thread, [ ...(files.get(thread) ?? []), ...paths ]),
        of: (thread: string) =>
          (files.get(thread) ?? []).map((path) => ({ path })),
        remove: () => {},
        saved:  async () => !at.isFileSaveCut,
        take:   (thread: string) => files.delete(thread),
      } as never,
      editorMode:   () => null,
      fileNow:      (file) => file,
      notePulled:   () => false,
      picturesLeft: () => {},
      pushed:       () => {},
      quillBox:     () => null,
      quills,
      say:          () => {},
      sending:      () => {},
      sendingInto:  new Set() as never,
      shownAddress: () => 't1',
      shownFile:    () => at.file,
      store,
      typerOf:      () => null,
      typingInto:   new Set() as never,
    });
    path.takeJoins(NONE);
    let joins: typeof NONE | null = NONE;
    const notes = createNotes({
      dir:       DIR,
      io:        disk.io,
      joinsOf:   () => joins,
      keepGrade: async () => true,
      linesWith: async (_thread, words) =>
        at.isSearchRefused
          ? null
          : transcript.filter((line) => line.includes(words)),
      logTrial: () => {},
      movedOn:  () => {},
      newId:    () => `n-${ ++ids }`,
      store,
    });
    const back = createHandedBack({
      dir:     DIR,
      fileNow: (file: string) => at.movedTo ?? file,
      give:    path.handBack,
      heldRow: (_sid, id) => path.heldRow(id) ?? notes.heldRow(A, id),
      io:      disk.io,
      isLive:  () => at.isLive,
      list:    async () => [
        ...new Set(
          [ ...disk.files.keys() ].flatMap(
            (file) => /\/back\/(.+)\.jsonl$/.exec(file)?.[ 1 ] ?? [],
          ),
        ),
      ],
      store,
      wayBack: () =>
        at.isEnding
          ? 'wait'
          : at.isTabGone
            ? 'gone'
            : at.file === A
              ? { file: A }
              : 'wait',
    });
    const box = { value: () => quills.get(at.file).text } as never;

    return {
      back,
      /** ⌥Enter */
      leave: async (text: string) => {
        quills.apply(at.file, { text, type: 'typed' });
        path.unload(box, cx);
        await idle();
      },
      line: () => back.line()?.said,
      look: async () => {
        await back.look();
        await idle();
      },
      /** a click on send */
      mark: async (text: string) => {
        quills.apply(at.file, { text, type: 'typed' });
        path.click(box, cx);
        await idle();
      },
      note: async (text = 'is it?') => {
        const { id } = notes.open(A, passage('the retry is cheap'));
        notes.typed(A, id, text);
        await notes.join(A, id, 0);
      },
      notes,
      /** its thread's state lists the words nowhere for a minute */
      settle: async () => {
        for (let i = 0; i < 2; i++) {
          path.settle(cx);
          await idle();
          vi.setSystemTime(Date.now() + 2 * JOIN_TAKE_MS);
        }
      },
      /** its thread ended over a minute after he wrote them, and the stash dropped its state */
      settleEnded: async () => {
        vi.setSystemTime(Date.now() + JOIN_TAKE_MS);
        disk.at.now += JOIN_TAKE_MS;
        joins = null;
        path.takeJoins(null);

        for (let i = 0; i < 2; i++) {
          path.settle(cx);
          await notes.settle(A);
          await idle();
          vi.setSystemTime(Date.now() + 2 * JOIN_TAKE_MS);
        }
      },
      restore: () => path.restore(cx),
      /** the thread's state says a turn took every row */
      take:    () => {
        const { id = '' } = quills.markOf(A) ?? {};
        path.takeJoins({ ...NONE, taken: [ id ] });
        path.settle(cx);
      },
      text:    (file = at.file) => quills.get(file).text,
      type:    (text: string) => quills.apply(at.file, { text, type: 'typed' }),
      waiting: () => path.unloaded().length,
    };
  };

  return {
    at,
    disk,
    /** the thread ends: the stash moves what no turn took */
    end() {
      const rows = disk.files.get(JOINS) ?? '';
      disk.files.delete(JOINS);
      disk.files.set(BACK, `${ disk.files.get(BACK) ?? '' }${ rows }`);
    },
    files,
    kept,
    load,
    /** a chat whose first look is over */
    started: async () => {
      const chat = load();
      await chat.look();

      return chat;
    },
    transcript,
  };
}
const idle = () => vi.advanceTimersByTimeAsync(0);
/** his prompt with the words folded on top, as a turn gets them */
const prompt = (content: string) =>
  JSON.stringify({
    parentUuid: null,
    message:    { content, role: 'user' },
    timestamp:  new Date(Date.now() + 1).toISOString(),
    type:       'user',
    uuid:       `p-${ content }`,
  });

// no older test lets a thread end with his words in its join file: each break here loses or doubles them without a sign
describe('words no turn took before their thread ended are his again', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: 1_000_000 });

    return () => vi.useRealTimers();
  });

  test('a note comes back with the words it stood on, below what he had typed', async () => {
    const w = world();
    const chat = await w.started();
    await chat.note();
    w.end();
    chat.type('half a thought');
    await chat.look();
    expect([ chat.text(), w.disk.files.get(BACK), chat.notes.of(A) ]).toEqual([
      `half a thought\n\n${ NOTE }`,
      '',
      [],
    ]);
  });

  test('unloaded words with a file and notes come back in the order he sent them', async () => {
    const w = world();
    const chat = await w.started();
    await chat.note();
    w.files.set(A, [ '/p/one.png' ]);
    await chat.leave('look at this');
    await chat.leave('and this');
    w.end();
    await chat.look();
    expect([ chat.text(), w.files.get(A), chat.waiting() ]).toEqual([
      `${ NOTE }\n\nlook at this\n\nand this`,
      [ '/p/one.png' ],
      0,
    ]);
  });

  test('words marked in the quill stand there once, their mark off', async () => {
    const w = world();
    const chat = await w.started();
    await chat.mark('marked');
    w.end();
    await chat.look();
    expect([
      chat.text(),
      w.disk.files.get(BACK),
      w.kept.get('joins:marks'),
    ]).toEqual([ 'marked', '', undefined ]);
  });

  describe('with its tab gone', () => {
    const gone = async () => {
      const w = world();
      const chat = await w.started();
      await chat.note();
      await chat.leave('and this');
      await chat.mark('marked');
      w.end();
      w.at.isTabGone = true;
      w.at.file = B;
      await chat.look();

      return { chat, w };
    };
    const ALL = [ NOTE, 'and this', 'marked' ];

    test('a line tells them, and no quill changes before a press', async () => {
      const { chat } = await gone();
      expect([ chat.line(), chat.text(), chat.text(A) ]).toEqual([
        ALL,
        '',
        'marked',
      ]);
    });

    test('a press puts them whole into the quill he has open, out of the old one', async () => {
      const { chat, w } = await gone();
      await chat.back.press('a', B);
      await chat.look();
      expect([
        chat.text(),
        chat.text(A),
        chat.line(),
        w.disk.files.get(BACK),
      ]).toEqual([ ALL.join('\n\n'), '', undefined, '' ]);
    });

    test('the other press drops them for good', async () => {
      const { chat, w } = await gone();
      await chat.back.press('a', null);
      const next = w.load();
      await next.look();
      expect([ next.text(), next.text(A), next.line() ]).toEqual([
        '',
        '',
        undefined,
      ]);
    });
  });

  // the chat's own owners of the words call them his again after a minute, and here the row stands in back/ already
  test.each([ false, true ])(
    'words that waited over a minute come back like new ones, its tab gone: %p',
    async (isTabGone) => {
      const w = world();
      const chat = await w.started();
      await chat.note();
      await chat.leave('and this');
      await chat.mark('marked');
      w.end();
      w.at.isEnding = true;
      await chat.look();
      await chat.settleEnded();
      expect(w.disk.files.get(BACK)?.split('\n')).toHaveLength(4);
      Object.assign(w.at, { isEnding: false, isTabGone });
      await chat.look();
      expect([ chat.line(), chat.text() ]).toEqual(
        isTabGone
          ? [[ NOTE, 'and this', 'marked' ], 'marked' ]
          : [ undefined, `marked\n\n${ NOTE }\n\nand this` ],
      );
    },
  );

  test('words go where he is once the lock is had: a /clear moved the quill he pressed in', async () => {
    const w = world();
    const chat = await w.started();
    await chat.leave('and this');
    w.end();
    Object.assign(w.at, { file: B, isTabGone: true });
    await chat.look();
    w.disk.at.locking = async () => {
      w.at.movedTo = '/t/c.jsonl';
    };
    await chat.back.press('a', B);
    expect([ chat.text(B), chat.text('/t/c.jsonl') ]).toEqual([ '', 'and this' ]);
  });

  test('a tab he left while the lock was waited for keeps the words in the file', async () => {
    const w = world();
    const chat = await w.started();
    await chat.leave('and this');
    w.end();
    w.disk.at.locking = async () => {
      w.at.file = B;
    };
    await chat.look();
    expect([ chat.text(A), chat.back.isPending() ]).toEqual([ '', true ]);
    expect(w.disk.files.get(BACK)).toContain('and this');
  });

  test('a last line that reaches the transcript after the first look proves the words read', async () => {
    const w = world();
    const chat = await w.started();
    await chat.leave('read late');
    w.end();
    w.at.isEnding = true;
    await chat.look();
    w.transcript.push(prompt('read late\n\nhi'));
    w.at.isEnding = false;
    await chat.look();
    expect([ chat.text(), w.disk.files.get(BACK) ]).toEqual([ '', '' ]);
  });

  test.each([
    [
      'a paragraph of a prompt he typed is no proof',
      'first\n\nok\n\nmore',
      'ok',
    ],
    [
      'on top of a prompt behind other words of his is one',
      'go on\n\nok\n\nhi',
      '',
    ],
  ])('%s', async (_which, typed, left) => {
    const w = world();
    const chat = await w.started();
    await chat.leave('go on');
    await chat.leave('ok');
    w.transcript.push(prompt('go on\n\nhi'), prompt(typed));
    w.end();
    await chat.look();
    expect(chat.text()).toBe(left);
  });

  test('a lock that stays held never pushes out what he dropped', async () => {
    const w = world();
    const chat = await w.started();
    w.kept.set('back:ended', JSON.stringify([ 'dropped', 'r1' ]));
    w.disk.files.set(BACK, '{"id":"r1","text":"one"}\n');
    w.disk.at.isHeld = true;

    for (let i = 0; i < 200; i++) await chat.back.look();
    w.disk.at.isHeld = false;
    w.disk.files.set(BACK, '{"id":"dropped","text":"dropped words"}\n');
    await chat.look();
    expect(chat.text()).toBe('');
  });

  test('a reload before the files of the words are saved brings the files again', async () => {
    const w = world();
    const chat = await w.started();
    w.files.set(A, [ '/p/one.png' ]);
    await chat.leave('look at this');
    w.end();
    w.at.isFileSaveCut = true;
    await chat.look();
    w.files.clear();
    w.at.isFileSaveCut = false;
    const next = w.load();
    next.restore();
    await idle();
    w.load().restore();
    expect(w.files.get(A)).toEqual([ '/p/one.png' ]);
  });

  test('marked words whose row was taken by a turn that never got them come back, once', async () => {
    const w = world();
    const chat = await w.started();
    await chat.mark('go on');
    chat.take();
    expect(chat.text()).toBe('');
    w.end();
    await chat.look();
    await chat.look();
    expect([ chat.text(), w.disk.files.get(BACK) ]).toEqual([ 'go on', '' ]);
  });

  test('marked words whose row was taken and that a turn read never come back', async () => {
    const w = world();
    const chat = await w.started();
    await chat.mark('go on');
    chat.take();
    w.transcript.push(prompt('go on\n\nhi'));
    w.end();
    await chat.look();
    expect([ chat.text(), w.disk.files.get(BACK) ]).toEqual([ '', '' ]);
  });

  test('a file that did not read once is read again with no change of the folder', async () => {
    const w = world();
    const chat = await w.started();
    await chat.leave('and this');
    w.end();
    const { read } = w.disk.io;
    w.disk.io.read = () => Promise.reject(new Error('no answer'));
    await chat.look();
    expect(chat.back.isPending()).toBe(true);
    w.disk.io.read = read;
    await chat.look();
    expect(chat.text()).toBe('and this');
  });

  test('what a turn read never comes back', async () => {
    const w = world();
    const chat = await w.started();
    await chat.note();
    await chat.leave('read');
    const lines = (w.disk.files.get(JOINS) ?? '')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line).text as string);
    w.transcript.push(
      JSON.stringify({
        attachment: {
          content: [
            `🍕 dima wrote this in herdr while you worked; it joins this turn as his own words:\n«${ lines[ 0 ] }»`,
          ],
          type: 'hook_additional_context',
        },
        timestamp: new Date(Date.now() + 1).toISOString(),
        type:      'attachment',
      }),
      prompt('read\n\nhi'),
    );
    w.end();
    await chat.look();
    expect([ chat.text(), w.disk.files.get(BACK) ]).toEqual([ '', '' ]);
  });

  test('a row another owner of the words gave back already only leaves the file', async () => {
    const w = world();
    const chat = await w.started();
    await chat.leave('once');
    const rows = w.disk.files.get(JOINS) ?? '';
    w.disk.files.delete(JOINS);
    await chat.settle();
    w.disk.files.set(BACK, rows);
    const next = w.load();
    await next.look();
    expect([ next.text(), w.disk.files.get(BACK) ]).toEqual([ 'once', '' ]);
  });

  test('one given back while the lock is waited for is not given twice', async () => {
    const w = world();
    const chat = await w.started();
    await chat.leave('once');
    const { id } = JSON.parse(w.disk.files.get(JOINS) ?? '');
    w.end();
    w.disk.at.locking = async () => {
      w.kept.set('back:ended', JSON.stringify([ id ]));
    };
    await chat.look();
    expect([ chat.text(), w.disk.files.get(BACK) ]).toEqual([ '', '' ]);
  });

  test('words beside some that can not be judged yet wait with them, in his order', async () => {
    const w = world();
    const chat = await w.started();
    await chat.leave('first');
    w.end();
    w.disk.files.set(
      BACK,
      `${ w.disk.files.get(BACK) }{"id":"x","text":"second"}\n`,
    );
    w.at.isSearchRefused = true;
    await chat.look();
    expect(chat.text()).toBe('');
    w.at.isSearchRefused = false;
    await chat.look();
    expect(chat.text()).toBe('first\n\nsecond');
  });

  // exit 5: at each step of the way back the words are in the file, the store or the quill
  test.each([
    [ 'a lock held by another', (w: World) => (w.disk.at.isHeld = true) ],
    [ 'a write herdr refuses', (w: World) => (w.disk.at.isWriteRefused = true) ],
    [ 'a draft the store refuses', (w: World) => (w.at.isStoreFull = true) ],
    [
      'a transcript that can not be searched',
      (w: World) => (w.at.isSearchRefused = true),
    ],
    [ 'a build a reload replaced', (w: World) => (w.at.isLive = false) ],
  ])(
    '%s loses nothing, and the next look brings each once',
    async (_why, breakIt) => {
      const w = world();
      const chat = await w.started();
      await chat.note();
      await chat.leave('and this');
      w.end();
      breakIt(w);
      await chat.look();
      expect(w.disk.files.get(BACK)).toContain('and this');
      Object.assign(w.disk.at, { isHeld: false, isWriteRefused: false });
      Object.assign(w.at, {
        isLive:          true,
        isSearchRefused: false,
        isStoreFull:     false,
      });
      const next = w.load();
      await next.look();
      expect([ next.text(), w.disk.files.get(BACK) ]).toEqual([
        `${ NOTE }\n\nand this`,
        '',
      ]);
    },
  );

  test('a row it can not read stays in the file beside those that leave', async () => {
    const w = world();
    const chat = await w.started();
    await chat.leave('fine');
    w.end();
    w.disk.files.set(BACK, `{"id":"x","te\n${ w.disk.files.get(BACK) }`);
    await chat.look();
    expect([ chat.text(), w.disk.files.get(BACK) ]).toEqual([
      'fine',
      '{"id":"x","te\n',
    ]);
  });

  test('files from before the first start are never shown nor touched, a later row beside them comes back', async () => {
    const w = world();
    const old = '{"id":"o","text":"weeks old"}\n';
    w.disk.files.set(BACK, old);
    const chat = await w.started();
    await chat.look();
    expect([ chat.text(), w.disk.files.get(BACK) ]).toEqual([ '', old ]);
    await chat.leave('new');
    w.end();
    await chat.look();
    expect([ chat.text(), w.disk.files.get(BACK) ]).toEqual([ 'new', old ]);
  });

  test('a file from before that did not read at the first start holds back no other thread', async () => {
    const w = world();
    const old = '{"id":"o","text":"weeks old"}\n';
    const OLD = `${ DIR }/back/o.jsonl`;
    w.disk.files.set(OLD, old);
    const { read } = w.disk.io;
    w.disk.io.read = (path) =>
      path === OLD ? Promise.reject(new Error('no answer')) : read(path);
    const chat = await w.started();
    expect(chat.back.isPending()).toBe(true);
    await chat.leave('new');
    w.end();
    await chat.look();
    w.disk.io.read = read;
    await chat.look();
    expect([ chat.text(), w.disk.files.get(OLD) ]).toEqual([ 'new', old ]);
  });
});
type World = ReturnType<typeof world>;

describe('the quill that stands for an ended thread', () => {
  const now = {
    claudes:      [{ address: 't1', tab: 'tab-a' }],
    isEnding:     false,
    isShown:      false,
    place:        { address: 't1', name: 'clio', tab: 'tab-a' },
    shownAddress: 't1',
    shownFile:    B,
    tabs:         [ 'tab-a', 'tab-b' ],
  };
  test.each([
    [ 'the thread itself, resumed', { isShown: true }, { file: B }],
    [
      'the thread shown, its Claude on its way out',
      { isEnding: true, isShown: true },
      'wait',
    ],
    [
      'the same, seen in no tab yet',
      { isEnding: true, isShown: true, place: null },
      'wait',
    ],
    [
      'the same, its tab closed',
      { isEnding: true, isShown: true, tabs: [ 'tab-b' ] },
      'gone',
    ],
    [ 'the next Claude in its terminal', {}, { file: B }],
    [
      'a Claude in another terminal of its split tab, whenever it started',
      { place: { ...now.place, address: 't0' } },
      'gone',
    ],
    [ 'its tab, not looked at', { shownAddress: 't2' }, 'wait' ],
    [ 'its tab, with no Claude', { claudes: [], shownFile: null }, 'wait' ],
    [ 'its tab, closed', { tabs: [ 'tab-b' ] }, 'gone' ],
    [ 'a tab nobody kept', { place: null }, 'gone' ],
    [ 'a herdr that names no tab yet', { tabs: [] }, 'wait' ],
  ] as const)('%s', (_which, change, way) => {
    expect(wayBackOf({ ...now, ...change } as never)).toEqual(way);
  });

  test('a thread is kept where it was seen last', () => {
    const kept = new Map<string, string>();
    const store = {
      getItem:    (key: string) => kept.get(key) ?? null,
      removeItem: (key: string) => kept.delete(key),
      setItem:    (key: string, text: string) => kept.set(key, text),
    };
    const seen = { address: 't1', name: 'clio 2', tab: 'two' };
    createTabPlaces(store).see('a', { ...seen, name: 'clio', tab: 'one' });
    createTabPlaces(store).see('a', seen);
    expect(createTabPlaces(store).of('a')).toEqual(seen);
  });
});

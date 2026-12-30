import { exec, readTextFile, writeTextFile } from 'herdr';
import { beforeEach, describe, expect, test, vi } from 'vitest';

vi.mock('herdr', () => ({
  exec:          vi.fn(),
  hc:            vi.fn(async () => ({ code: 0, stderr: '', stdout: '' })),
  home:          () => '/h',
  readTextFile:  vi.fn(),
  writeTextFile: vi.fn(),
}));

import { joinFiles } from './join-file-world.ts';
import { JOIN_TAKE_MS } from './joins.js';
import { createQuills } from './quill.js';
import { createSendPath } from './send-path.js';

const A = '/t/a.jsonl';
const B = '/t/b.jsonl';
const JOINS = '/h/.claude/shelf/board/herdr-joins/a.jsonl';
const NONE = { joined: [], taken: [], waiting: [] };
type Joins = { joined: string[]; taken: string[]; waiting: string[] };

/** a chat over one store and one disk; `load` is the mod loaded, anew after a reload */
function world() {
  const disk = joinFiles();
  const transcript: string[] = [];
  const kept = new Map<string, string>();
  const store = {
    getItem:    (key: string) => kept.get(key) ?? null,
    removeItem: (key: string) => kept.delete(key),
    setItem:    (key: string, text: string) => kept.set(key, text),
  };
  const at = {
    file:            A,
    isSearchRefused: false,
    moved:           new Map<string, string>(),
  };
  const files = new Map<string, string[]>();
  const said: (string | null)[] = [];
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
    // the transcript's search
    if (command === '/bin/sh' && args[ 3 ]?.startsWith('/t/'))
      return answer(
        !at.isSearchRefused,
        transcript.filter((line) => line.includes(args[ 4 ] ?? '')).join('\n'),
      );

    return answer(command === 'sleep');
  });

  const load = () => {
    let isGone = false;
    const cx = {
      notify: () => {
        if (isGone) throw new TypeError('cx is no longer valid');
      },
      spawn: (run: (cx: unknown) => unknown) => run(cx),
      timer: { after: () => {} },
    };
    const quills = createQuills(store);
    const path = createSendPath({
      attachments: {
        add: (thread: string, paths: string[]) =>
          files.set(thread, [ ...(files.get(thread) ?? []), ...paths ]),
        of: (thread: string) =>
          (files.get(thread) ?? []).map((path) => ({ path })),
        saved: async () => true,
        take:  (thread: string) => files.delete(thread),
      } as never,
      editorMode:   () => null,
      fileNow:      (file) => at.moved.get(file) ?? file,
      notePulled:   () => false,
      picturesLeft: () => {},
      pushed:       () => {},
      quillBox:     () => null,
      quills,
      say:          (note) => said.push(note),
      sending:      () => {},
      sendingInto:  new Set() as never,
      shownAddress: () => 't1',
      shownFile:    () => at.file,
      store,
      typerOf:      () => null,
      typingInto:   new Set() as never,
    });
    path.takeJoins(NONE);
    const box = { value: () => quills.get(at.file).text } as never;

    return {
      cut: () => {
        isGone = true;
      },
      cx:    cx as never,
      path,
      press: (text: string) => {
        quills.apply(at.file, { text, type: 'typed' });
        path.unload(box, cx as never);
      },
      settle: async (joins: Joins | null) => {
        path.takeJoins(joins);
        path.settle(cx as never);
        await idle();
      },
      text:    (file = at.file) => quills.get(file).text,
      type:    (text: string) => quills.apply(at.file, { text, type: 'typed' }),
      waiting: () => path.unloaded().map((r) => r.text),
    };
  };

  return { at, disk, files, kept, load, said, transcript };
}
const idle = () => vi.advanceTimersByTimeAsync(0);
const rowsOf = (w: ReturnType<typeof world>) =>
  (w.disk.files.get(JOINS) ?? '')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { id: string; text: string });
/** a prompt of his with the words folded on top, as the stash hands them to an idle thread */
const prompt = (content: string) =>
  JSON.stringify({
    parentUuid: null,
    message:    { content, role: 'user' },
    timestamp:  new Date(Date.now() + 1).toISOString(),
    type:       'user',
    uuid:       `p-${ content }`,
  });

// FRM-768:W14: words that left the quill live only here, so each break below would lose them without a sign
describe('words unloaded into the chat are never lost', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: 1_000_000 });

    return () => vi.useRealTimers();
  });

  test('two unloads wait in his order with their files, the quill empty', async () => {
    const w = world();
    const chat = w.load();
    w.files.set(A, [ '/p/one.png' ]);
    chat.press('first');
    chat.press('second');
    await idle();
    expect({
      files:   w.files.get(A),
      quill:   chat.text(),
      rows:    rowsOf(w).map((r) => r.text),
      waiting: chat.waiting(),
    }).toEqual({
      files:   undefined,
      quill:   '',
      rows:    [ 'first\n/p/one.png', 'second' ],
      waiting: [ 'first', 'second' ],
    });
  });

  test('a store that refuses the record leaves the words in the quill', async () => {
    const w = world();
    const chat = w.load();
    const { set } = w.kept;
    w.kept.set = function (key, text) {
      if (key.startsWith('joins:')) throw new Error('full');

      return set.call(this, key, text);
    };
    chat.press('kept');
    await idle();
    expect([ chat.text(), rowsOf(w), w.said ]).toEqual([
      'kept',
      [],
      [ 'not kept, still in the box' ],
    ]);
  });

  test('a join file held by another writer brings words and files back, before what he typed since', async () => {
    const w = world();
    const chat = w.load();
    w.disk.at.isHeld = true;
    w.files.set(A, [ '/p/one.png' ]);
    chat.press('went');
    chat.type('typed since');
    await vi.advanceTimersByTimeAsync(0);
    await vi.waitFor(() => expect(chat.waiting()).toEqual([]));
    expect([ chat.text(), w.files.get(A), w.said.at(-1) ]).toEqual([
      'went\n\ntyped since',
      [ '/p/one.png' ],
      'not joined, back in your quill',
    ]);
  });

  test('a reload in the middle of the write leaves one row and one waiting bubble', async () => {
    const w = world();
    const old = w.load();
    const next: { chat?: ReturnType<typeof w.load> } = {};
    w.disk.at.writing = () => {
      w.disk.at.writing = () => {};
      old.cut();
      next.chat = w.load();
      next.chat.path.restore(next.chat.cx);
    };
    old.press('mid-write');
    await vi.waitFor(async () => {
      await idle();
      expect(w.kept.get('joins:waiting-words')).toContain('isWritten');
    });
    expect([
      rowsOf(w).map((r) => r.text),
      next.chat?.waiting(),
      next.chat?.text(),
    ]).toEqual([[ 'mid-write' ], [ 'mid-write' ], '' ]);
  });

  test('a turn that takes only the first leaves the second waiting', async () => {
    const w = world();
    const chat = w.load();
    chat.press('one');
    chat.press('two');
    await idle();
    const [ one, two ] = rowsOf(w).map((r) => r.id) as [string, string];
    await chat.settle({ joined: [ one ], taken: [], waiting: [ two ] });
    vi.setSystemTime(Date.now() + 10 * JOIN_TAKE_MS);
    await chat.settle({ joined: [ one ], taken: [], waiting: [ two ] });
    expect([ chat.waiting(), chat.text() ]).toEqual([[ 'two' ], '' ]);
  });

  test('↩️ puts the words before the new ones in the quill, the row out of the file', async () => {
    const w = world();
    const chat = w.load();
    chat.press('back please');
    chat.type('new words');
    await idle();
    const [ row ] = rowsOf(w);
    chat.path.takeBackWaiting(row?.id ?? '', chat.cx, () => {});
    await idle();
    expect([ chat.text(), rowsOf(w), chat.waiting() ]).toEqual([
      'back please\n\nnew words',
      [],
      [],
    ]);
  });

  test('↩️ into a store that refuses the draft leaves the words waiting, their row in the file', async () => {
    const w = world();
    const chat = w.load();
    chat.press('back please');
    await idle();
    const { set } = w.kept;
    w.kept.set = function (key, text) {
      if (key.startsWith('draft:')) throw new Error('full');

      return set.call(this, key, text);
    };
    chat.path.takeBackWaiting(rowsOf(w)[ 0 ]?.id ?? '', chat.cx, () => {});
    await idle();
    const next = w.load();
    expect([
      chat.text(),
      next.text(),
      next.waiting(),
      rowsOf(w).map((r) => r.text),
      w.said.at(-1),
    ]).toEqual([
      '',
      '',
      [ 'back please' ],
      [ 'back please' ],
      'not kept, still waiting here',
    ]);
  });

  test('a message of the same words that was another’s hides a waiting bubble for a minute at most', async () => {
    const w = world();
    const chat = w.load();
    chat.press('ok');
    await idle();
    const id = rowsOf(w)[ 0 ]?.id ?? '';
    chat.path.waitingArrived(
      A,
      [
        {
          at:     new Date(Date.now() + 1).toISOString(),
          isJoin: true,
          text:   'ok',
        },
      ],
      chat.cx,
    );
    const waits = { joined: [], taken: [], waiting: [ id ] };
    await chat.settle(waits);
    const atOnce = chat.waiting();
    vi.setSystemTime(Date.now() + JOIN_TAKE_MS + 1);
    await chat.settle(waits);
    expect([ atOnce, chat.waiting() ]).toEqual([[], [ 'ok' ]]);
  });

  test('↩️ on words a turn is taking leaves them with the turn', async () => {
    const w = world();
    const chat = w.load();
    chat.press('taken');
    await idle();
    const id = rowsOf(w)[ 0 ]?.id ?? '';
    chat.path.takeJoins({ joined: [], taken: [ id ], waiting: [ id ] });
    chat.path.takeBackWaiting(id, chat.cx, () => {});
    await idle();
    expect([ chat.text(), w.said.at(-1) ]).toEqual([
      '',
      'it joined the turn first',
    ]);
  });

  describe('a thread that ended takes the join file with it', () => {
    async function ended() {
      const w = world();
      const chat = w.load();
      chat.press('one');
      chat.press('two');
      await idle();
      w.disk.files.delete(JOINS);
      await chat.settle(null);
      vi.setSystemTime(Date.now() + JOIN_TAKE_MS + 1);

      return { chat, w };
    }

    test('words no turn had are in the quill in his order after a minute', async () => {
      const { chat } = await ended();
      await chat.settle(null);
      expect([ chat.text(), chat.waiting() ]).toEqual([ 'one\n\ntwo', []]);
    });

    test('words the transcript holds folded on a prompt never come back to be sent twice', async () => {
      const { chat, w } = await ended();
      w.transcript.push(prompt('one\n\nhis own prompt'));
      await chat.settle(null);
      expect([ chat.text(), chat.waiting() ]).toEqual([ 'two', []]);
    });

    test.each([
      [
        'a tool result',
        { content: [{ content: 'x\n\none\n\ny', type: 'tool_result' }] },
        {},
      ],
      [ 'a summary', { content: 'x\n\none\n\ny' }, { isCompactSummary: true }],
      [ 'a meta line', { content: 'x\n\none\n\ny' }, { isMeta: true }],
      [
        'a message between threads',
        {
          content:
            '<cross-session-message from="uds:/a" from-name="tilde">\nx\n\none\n\ny\n</cross-session-message>',
        },
        { origin: { kind: 'peer' } },
      ],
      [ 'a prompt he typed himself', { content: 'one' }, {}],
    ])(
      'the same words in %s are no proof a turn had them',
      async (_what, message, more) => {
        const { chat, w } = await ended();
        w.transcript.push(
          JSON.stringify({
            parentUuid: null,
            message:    { role: 'user', ...message },
            timestamp:  new Date().toISOString(),
            type:       'user',
            uuid:       'u1',
            ...more,
          }),
        );
        await chat.settle(null);
        expect(chat.text()).toBe('one\n\ntwo');
      },
    );

    test('a transcript that cannot be searched keeps them waiting in sight', async () => {
      const { chat, w } = await ended();
      w.at.isSearchRefused = true;
      await chat.settle(null);
      expect([ chat.text(), chat.waiting() ]).toEqual([ '', [ 'one', 'two' ]]);
    });
  });

  test('one message in the transcript proves one of two waiting with its words', async () => {
    const w = world();
    const chat = w.load();
    chat.press('ok');
    chat.press('ok');
    await idle();
    w.disk.files.delete(JOINS);
    await chat.settle(null);
    vi.setSystemTime(Date.now() + JOIN_TAKE_MS + 1);
    w.transcript.push(prompt('ok\n\nhis own prompt'));
    await chat.settle(null);
    expect([ chat.text(), chat.waiting() ]).toEqual([ 'ok', []]);
  });

  test('a reload in the middle of ↩️ leaves the words to the new build', async () => {
    const w = world();
    const old = w.load();
    old.press('mine');
    await idle();
    const id = rowsOf(w)[ 0 ]?.id ?? '';
    w.disk.at.writing = () => old.cut();
    old.path.takeBackWaiting(id, old.cx, () => {});
    await idle();
    const next = w.load();
    expect(next.waiting()).toEqual([ 'mine' ]);
    await next.settle(NONE);
    vi.setSystemTime(Date.now() + JOIN_TAKE_MS + 1);
    await next.settle(NONE);
    expect([ next.text(), next.waiting() ]).toEqual([ 'mine', []]);
  });

  test('a write asked for again after a reload never gives back words whose row is in the file', async () => {
    const w = world();
    const old = w.load();
    old.press('written once');
    await idle();
    w.kept.set(
      'joins:waiting-words',
      (w.kept.get('joins:waiting-words') ?? '').replace(
        '"isWritten":true',
        '"isWritten":false',
      ),
    );
    w.disk.at.isHeld = true;
    const next = w.load();
    next.path.restore(next.cx);
    await vi.advanceTimersByTimeAsync(3000);
    expect([ next.text(), next.waiting() ]).toEqual([ '', [ 'written once' ]]);
  });

  test('words an Esc gave back to the join file are a bubble again', async () => {
    const w = world();
    const chat = w.load();
    chat.press('again');
    await idle();
    const id = rowsOf(w)[ 0 ]?.id ?? '';
    await chat.settle({ joined: [], taken: [ id ], waiting: [ id ] });
    chat.path.waitingArrived(
      A,
      [
        {
          at:     new Date(Date.now() + 1).toISOString(),
          isJoin: true,
          text:   'again',
        },
      ],
      chat.cx,
    );
    expect(chat.waiting()).toEqual([]);
    await chat.settle({ joined: [], taken: [], waiting: [ id ] });
    expect(chat.waiting()).toEqual([ 'again' ]);
  });

  test('a /clear brings the waiting words to the quill of the new conversation', async () => {
    const w = world();
    const chat = w.load();
    chat.press('for the next turn');
    await idle();
    w.at.moved.set(A, B);
    w.at.file = B;
    await chat.settle(NONE);
    // the file the stash hands back goes first, in his order with the notes
    expect(chat.text(B)).toBe('');
    vi.setSystemTime(Date.now() + JOIN_TAKE_MS);
    await chat.settle(NONE);
    expect([ chat.text(B), rowsOf(w) ]).toEqual([ 'for the next turn', []]);
  });

  test('a minute counted while another thread was open says nothing of this one', async () => {
    const w = world();
    const chat = w.load();
    chat.press('still waiting');
    await idle();
    await chat.settle(NONE);
    chat.path.leave(chat.cx);
    vi.setSystemTime(Date.now() + JOIN_TAKE_MS + 1);
    await chat.settle(NONE);
    expect([ chat.text(), chat.waiting() ]).toEqual([ '', [ 'still waiting' ]]);
  });

  test('words marked 🍕 and then unloaded stand in the join file once', async () => {
    const w = world();
    const chat = w.load();
    chat.type('marked');
    chat.path.click({ value: () => 'marked' } as never, chat.cx);
    await idle();
    chat.press('marked');
    await vi.waitFor(() => expect(chat.waiting()).toEqual([ 'marked' ]));
    await idle();
    expect(rowsOf(w).map((r) => r.text)).toEqual([ 'marked' ]);
  });

  test('two waiting messages of the same words need two messages in the transcript', async () => {
    const w = world();
    const chat = w.load();
    chat.press('ok');
    chat.press('ok');
    await idle();
    const row = {
      at:     new Date(Date.now() + 1).toISOString(),
      isJoin: true,
      text:   'ok',
    };
    chat.path.waitingArrived(A, [ row ], chat.cx);
    expect(chat.waiting()).toEqual([ 'ok' ]);
  });
});

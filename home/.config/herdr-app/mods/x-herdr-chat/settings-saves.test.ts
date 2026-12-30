import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { byId } from '../_shared/herdr-fakes.ts';

const SETTINGS = '/Users/me/.claude/shelf/board/herdr-settings/settings.json';
const KEYS = '/app/keys.json';
const SOUNDS_OFF = '/Users/me/.local/state/x/sounds-off';
const { beat, boxes, files, hud, said, refusal } = vi.hoisted(() => ({
  /** the open window's next look at the files */
  beat:  { run: async () => {} },
  boxes: [] as {
    fire:        (event: string) => void;
    placeholder: string;
    text:        string;
  }[],
  files:   new Map<string, string>(),
  /** Metal HUD's writes as they landed, and the ones held on their way */
  hud:     { landed: [] as string[], waits: [] as (() => void)[] },
  refusal: { now: '' },
  said:    [] as string[],
}));
vi.mock('gpui-base', async () => {
  const { element } = await import('../_shared/herdr-fakes.ts');

  return {
    HoverCard:  { new: element },
    Input:      { new: element },
    InputState: {
      new: ({ placeholder }: { placeholder: string }) => {
        const on = new Map<string, (e: unknown, cx: unknown) => void>();
        const box = {
          fire:      (event: string) => on.get(event)?.({}, cx),
          focus:     () => {},
          on:        (event: string, run: never) => on.set(event, run),
          placeholder,
          set_value: (text: string) => {
            box.text = text;
          },
          text:  '',
          value: () => box.text,
        };
        boxes.push(box);

        return box;
      },
    },
    ScrollHandle:  { new: () => ({ scroll_to_item: () => {} }) },
    Textarea:      { new: element },
    TextareaState: {
      new: () => ({
        on:            () => {},
        set_auto_grow: () => {},
        set_value:     () => {},
        value:         () => '',
      }),
    },
    h_flex: element,
    v_flex: element,
  };
});
vi.mock('gpui-kit', async () => {
  const { element } = await import('../_shared/herdr-fakes.ts');

  return { PathBuilder: element, div: element, image: element, svg: element };
});
vi.mock('herdr', () => ({
  agents:       () => [{}],
  appHome:      () => '/app',
  closeOverlay: () => {},
  exec:         async (command: string, args: string[]) => {
    if (command.endsWith('/sounds-toggle')) {
      if (args[ 0 ] === 'off')
        files.set('/Users/me/.local/state/x/sounds-off', '');
      else files.delete('/Users/me/.local/state/x/sounds-off');
    }

    if (args[ 0 ] === 'write') {
      await new Promise<void>((done) => hud.waits.push(done));
      hud.landed.push(String(args.at(-1)));
    }

    return { code: 0, stderr: '', stdout: '' };
  },
  home:          () => '/Users/me',
  keys:          () => [],
  notify:        ({ title }: { title: string }) => said.push(title),
  readTextFile:  async (path: string) => files.get(path) ?? null,
  settings:      () => ({}),
  shared:        () => null,
  theme:         () => new Proxy({}, { get: (_t, name) => `#${ String(name) }` }),
  watchFolder:   () => new Promise(() => {}),
  writeTextFile: async (path: string, next: string) => {
    if (refusal.now) throw new Error(refusal.now);
    files.set(path, next);
  },
}));
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });

const { pressCx } = await import('./send-kit.ts');
const { createSettingsWindow } = await import('./settings-window.js');
const { settingRows } = await import('./settings-model.js');

const cx: Record<string, unknown> = {
  bind_keys:        () => {},
  focus_handle:     () => ({ focus: () => {}, is_focused: () => false }),
  notify:           () => {},
  spawn:            (run: (c: unknown) => unknown) => run(cx),
  stop_propagation: () => {},
  timer:            {
    after: (ms: number, run: () => Promise<void>) => {
      if (ms === 2000) beat.run = run;
    },
  },
};
const settled = async () => {
  for (let i = 0; i < 200; i++) await Promise.resolve();
};
const open = async (page: string) => {
  const made = createSettingsWindow({ overlay: 'o1', page }, cx);
  await settled();

  return made;
};

beforeEach(() => {
  boxes.length = 0;
  files.clear();
  said.length = 0;
  refusal.now = '';
});
afterEach(() => vi.clearAllMocks());

describe('the Keys page changes the row he pressed', () => {
  const OURS = 'x-herdr-status.quill';
  const rebound = async (id: string, keystroke: string) => {
    const w = await open('keys');
    const drawn = () => w.render();
    // a recording cap hangs under its hint card, off the tree the ids are looked up in
    const caps = () =>
      [ OURS, 'app.palette', 'app.help' ].flatMap((action) =>
        [ 'cmd-k', 'cmd-/', 'cmd-shift-/' ]
          .map((key) => `chat-settings-key-${ key }-${ action }`)
          .filter((row) => {
            try {
              return byId(drawn(), row).has('on_click');
            } catch {
              return false;
            }
          }),
      );
    const before = caps();
    byId(drawn(), id).handler('on_click')?.({}, cx);
    const after = caps();
    const lit = before.filter((row) => !after.includes(row));
    byId(drawn(), 'chat-settings-keys').handler('on_key_down')?.(
      { keystroke },
      cx,
    );
    await settled();

    return { global: JSON.parse(files.get(KEYS) ?? '{}').global, lit };
  };

  // the hunt's architect-quill 39: both rows showed ⌘K, and the new chord went to herdr's
  test('ours, refused ⌘K by herdr’s own: ours takes the new key, herdr’s stays', async () => {
    files.set(KEYS, JSON.stringify({ global: { 'cmd-k': 'app.palette' } }));
    expect(await rebound(`chat-settings-key-cmd-k-${ OURS }`, 'cmd-j')).toEqual({
      global: { 'cmd-j': OURS, 'cmd-k': 'app.palette' },
      lit:    [ `chat-settings-key-cmd-k-${ OURS }` ],
    });
  });

  test('one action on two chords: only the chord he pressed moves', async () => {
    const global = { 'cmd-/': 'app.help', 'cmd-shift-/': 'app.help' };
    files.set(KEYS, JSON.stringify({ global }));
    expect(
      await rebound('chat-settings-key-cmd-shift-/-app.help', 'f1'),
    ).toEqual({
      global: { 'cmd-/': 'app.help', f1: 'app.help' },
      lit:    [ 'chat-settings-key-cmd-shift-/-app.help' ],
    });
  });

  test('⌘Enter is the quill’s own: its cap takes no press', async () => {
    const w = await open('keys');
    const cap = byId(
      w.render(),
      'chat-settings-key-cmd-enter-x-herdr-chat.send',
    );
    expect(cap.has('on_click')).toBe(false);
  });
});

// the hunt's architect-quill 15: a word box saved past the row's other changes
test('a word changed back while its save is still on its way ends as he left it', async () => {
  const row = settingRows.find((r) => r.control.kind === 'word');
  if (!row) throw new Error('no word row');
  await open('general');
  const box = boxes.find((b) => b.placeholder === String(row.default));
  if (!box) throw new Error('no word box');
  box.text = 'another';
  box.fire('submit');
  box.text = String(row.default);
  box.fire('submit');
  await settled();
  expect(JSON.parse(files.get(SETTINGS) ?? '{}').rows[ row.key ]).toBe(
    row.default,
  );
  expect(said).toEqual([]);
});

test('two quick Metal HUD presses save in his order, however long the first takes', async () => {
  const w = await open('general');

  for (const _press of [ 1, 2 ])
    byId(w.render(), 'chat-settings-chatter.metalHud').handler('on_click')?.(
      {},
      cx,
    );
  await settled();

  // the newest write on its way lands first, as a process may
  while (hud.waits.length) {
    hud.waits.pop()?.();
    await settled();
  }
  expect(hud.landed).toEqual([ 'YES', 'NO' ]);
  expect(JSON.parse(files.get(SETTINGS) ?? '{}').rows[ 'chatter.metalHud' ]).toBe(
    false,
  );
});

// FRM-784 exit 7: one switch, whoever flips it last
test('a press on the sounds row flips the switch alone, and a flip made in a shell before the next look shows', async () => {
  const w = await open('general');
  const row = () => byId(w.render(), 'chat-settings-sounds.on');
  const on = JSON.stringify(row().calls);
  row().handler('on_click')?.({}, cx);
  await settled();
  expect(files.has(SOUNDS_OFF)).toBe(true);
  expect(JSON.stringify(row().calls)).not.toBe(on);
  files.delete(SOUNDS_OFF);
  await beat.run();
  expect(JSON.stringify(row().calls)).toBe(on);
  expect(files.get(SETTINGS)).not.toContain('sounds.on');
});

// the press's cx is dead by the time a write fails: the row stayed on what he pressed, and nothing told herdr to draw
test('a setting that could not be saved shows the stored value again', async () => {
  const w = await open('chatter');
  const row = () => byId(w.render(), 'chat-settings-chatter.showMore');
  const before = JSON.stringify(row().calls);
  refusal.now = 'read-only';
  const unhandled = vi.fn();
  process.on('unhandledRejection', unhandled);
  pressCx((press) => row().handler('on_click')?.({}, press));
  expect(JSON.stringify(row().calls)).not.toBe(before);
  await new Promise((done) => setTimeout(done, 0));
  process.off('unhandledRejection', unhandled);
  expect(JSON.stringify(row().calls)).toBe(before);
  expect([ said, unhandled.mock.calls ]).toEqual([
    [ 'the setting was not saved' ],
    [],
  ]);
});

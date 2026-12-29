import { describe, expect, test } from 'vitest';

import {
  DRAW_MS,
  holdReason,
  seeChatDraw,
  WAIT_MS,
  waitForChat,
} from './herdr-chat-land.ts';

const MIC =
  '   pid 538(coreaudiod): PreventUserIdleSystemSleep\n\tResources: audio-in BuiltInMicrophoneDevice \n';
const MUSIC =
  '   pid 538(coreaudiod): PreventUserIdleSystemSleep\n\tResources: audio-out 30-0E-43-3F-B5-5A:output \n';
// macOS's own lines of 29 Dec 02:37, word for word, while he watched the Mac from his iPad; `ps` named 61120 replayd
const SCREEN = `   pid 734(coreaudiod): [0x000400430001882f] 00:06:22 PreventUserIdleSystemSleep named: "com.apple.audio.AudioTap-7A849713-4461-4A5F-80F2-866CF55D4CB2.context.preventuseridlesleep"  
\tCreated for PID: 61120. 
\tResources: audio-in F98688E0-B6DF-405B-9E4F-8155A710290A 
`;
const programOf = (pid: string) =>
  pid === '61120' ? '/usr/libexec/replayd' : null;
const afk = (on: boolean, by: string) =>
  JSON.stringify({ afk: { at: 1, by, on } });
const calm = {
  assertions: MUSIC,
  fleet:      afk(false, 'hand'),
  load:       5,
  programOf,
};

/** a clock that only a sleep moves */
function clock() {
  let at = 1000;

  return {
    now:   () => at,
    sleep: async (ms: number) => {
      at += ms;
    },
  };
}

describe('what holds a land of the chat', () => {
  test.each([
    [ 'a calm Mac, music on', calm, null ],
    [ 'he dictates', { ...calm, assertions: MIC }, 'you are dictating' ],
    [
      'he watches the Mac from his iPad',
      { ...calm, assertions: MUSIC + SCREEN },
      null,
    ],
    [
      'he dictates while he watches',
      { ...calm, assertions: SCREEN + MIC },
      'you are dictating',
    ],
    [
      'he watches after he began to dictate',
      { ...calm, assertions: MIC + SCREEN },
      'you are dictating',
    ],
    [
      'the same tap of another program',
      { ...calm, assertions: SCREEN, programOf: () => '/Applications/Wispr' },
      'you are dictating',
    ],
    [
      'a tap whose program is gone',
      { ...calm, assertions: SCREEN, programOf: () => null },
      'you are dictating',
    ],
    [
      'the recorder on a real microphone',
      {
        ...calm,
        assertions: SCREEN.replace(/AudioTap-[^.]+/, 'BuiltInMicrophoneDevice'),
      },
      'you are dictating',
    ],
    [
      'a tap that names a microphone',
      {
        ...calm,
        assertions: SCREEN.replace(/F98688E0\S+/, 'BuiltInMicrophoneDevice'),
      },
      'you are dictating',
    ],
    [
      'a tap with no program named',
      { ...calm, assertions: SCREEN.replace(/.*Created for.*\n/, '') },
      'you are dictating',
    ],
    [ 'load over 15', { ...calm, load: 18.4 }, 'the Mac is busy (load 18)' ],
    [
      '💨 by his press, whatever else',
      { ...calm, assertions: MIC, fleet: afk(true, 'hand'), load: 30 },
      null,
    ],
    [
      '💨 by the clock is no yes',
      { ...calm, fleet: afk(true, 'clock'), load: 30 },
      'the Mac is busy (load 30)',
    ],
    [
      'nothing readable, calm',
      { ...calm, assertions: null, fleet: null },
      null,
    ],
  ])('%s', (_name, seen, why) => {
    expect(holdReason(seen)).toBe(why);
  });
});

describe('the wait', () => {
  test('ends the moment nothing holds it', async () => {
    const time = clock();
    const see = () => ({
      ...calm,
      assertions: time.now() < 9000 ? MIC : MUSIC,
    });
    expect(await waitForChat({ ...time, see })).toBeNull();
    expect(time.now()).toBeLessThan(12_000);
  });

  test('gives up after a minute and says what held it', async () => {
    const time = clock();
    const see = () => ({ ...calm, load: 24 });
    expect(await waitForChat({ ...time, see })).toBe(
      'the Mac is busy (load 24)',
    );
    expect(time.now()).toBeLessThanOrEqual(1000 + WAIT_MS + 2000);
  });
});

describe('the look after the copy', () => {
  /** a chat whose nth start draws, or none does */
  function chat(drawsAtStart: number, isThreadShown = true) {
    const time = clock();
    let starts = 1;
    // a stamp of the build before this land
    let drawn = 500;
    const draw = () => {
      if (starts === drawsAtStart) drawn = time.now();
    };
    draw();

    return {
      ...time,
      drawnAt:       () => drawn,
      isThreadShown: () => isThreadShown,
      landedAt:      1000,
      reload:        () => {
        starts++;
        draw();
      },
      starts: () => starts,
    };
  }

  test.each([
    [ 'a drawn chat is left alone', 1, true, 'drawn', 1 ],
    [ 'a cut first draw is reloaded once', 2, true, 'reloaded', 2 ],
    [
      'one that never draws is reloaded once, never in a loop',
      9,
      true,
      'bare',
      2,
    ],
    [ 'no thread shown: nothing to draw, no reload', 9, false, 'no thread', 1 ],
  ])('%s', async (_name, drawsAt, isShown, said, starts) => {
    const world = chat(drawsAt, isShown);
    expect(await seeChatDraw(world)).toBe(said);
    expect(world.starts()).toBe(starts);
    expect(world.now() - 1000).toBeLessThan(2 * DRAW_MS + 500);
  });
});

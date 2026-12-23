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
const afk = (on: boolean, by: string) =>
  JSON.stringify({ afk: { at: 1, by, on } });
const calm = { assertions: MUSIC, fleet: afk(false, 'hand'), load: 5 };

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
    [ 'load over 15', { ...calm, load: 18.4 }, 'the Mac is busy (load 18)' ],
    [
      '💨 by his press, whatever else',
      { assertions: MIC, fleet: afk(true, 'hand'), load: 30 },
      null,
    ],
    [
      '💨 by the clock is no yes',
      { ...calm, fleet: afk(true, 'clock'), load: 30 },
      'the Mac is busy (load 30)',
    ],
    [
      'nothing readable, calm',
      { assertions: null, fleet: null, load: 5 },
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

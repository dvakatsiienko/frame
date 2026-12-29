// what a land of the chat needs round its copy: when it may go, and a look that the new chat drew. dima writes in the
// chat all day, so no agent parks on it and none writes a wait of its own (FRM-784:W10, W11)

/** over this load a reload stood on the opening screen for half a minute (23 Dec, load 24) */
export const BUSY_LOAD = 15;
export const WAIT_MS = 60_000;
export const LOOK_MS = 2000;
/** a calm reload draws in ~160 ms; two of these and the copy stay inside the 10 s he may see a bare chat */
export const DRAW_MS = 4500;
const DRAW_LOOK_MS = 100;

/**
 * why the chat can't land now, in words that fit the ask, or null
 * @param fleet `herdr-state/fleet.json`, where 💨 stands: by his own press he is away, by the Mac's clock he may not be
 * @param assertions what `pmset -g assertions` prints: an open microphone holds `audio-in`, as Wispr's does while he talks
 * @param programOf the program a pid runs, as `ps` names it
 */
export function holdReason({ assertions, fleet, load, programOf }: Seen) {
  if (isAwayByHand(fleet)) return null;
  if (isMicrophoneHeld(assertions ?? '', programOf)) return 'you are dictating';

  return load > BUSY_LOAD ? `the Mac is busy (load ${ Math.round(load) })` : null;
}

/**
 * a holder of `audio-in` that nothing here can name counts as his voice. one is known not to be: macOS's screen recorder,
 * which taps the Mac's own sound while he watches it from another screen (29 Dec, his iPad)
 */
function isMicrophoneHeld(assertions: string, programOf: Seen[ 'programOf' ]) {
  return assertions
    .split(/^(?=\s*pid \d+\()/m)
    .filter((held) => /^\s*Resources:.*\baudio-in\b/m.test(held))
    .some((held) => {
      const pid = /^\s*Created for PID: (\d+)\./m.exec(held)?.[ 1 ];

      return !(
        held.includes('named: "com.apple.audio.AudioTap-') &&
        /^\s*Resources: audio-in [\dA-F-]{36}\s*$/m.test(held) &&
        pid &&
        programOf(pid) === '/usr/libexec/replayd'
      );
    });
}

function isAwayByHand(fleet: string | null) {
  try {
    const { afk } = JSON.parse(fleet ?? '') as {
      afk?: { by?: unknown; on?: unknown };
    };

    return afk?.on === true && afk.by === 'hand';
  } catch {
    return false;
  }
}

/** waits while something holds the land, a minute at most: null once it may go, else what still holds it */
export async function waitForChat(world: Clock & { see: () => Seen }) {
  const until = world.now() + WAIT_MS;

  for (;;) {
    const why = holdReason(world.see());
    if (!why || world.now() >= until) return why;
    await world.sleep(LOOK_MS);
  }
}

/** the orbit ask a held land leaves its codie, who goes on with the next step */
export const askText = (why: string) =>
  [
    'title: 💬 a chat change can land?',
    `body: the chat's new build is ready, but **${ why }**. it reloads once and may stand blank for some seconds; your words, cursor and open note come back.`,
    'pick: land the chat change now',
  ].join('\n');

/**
 * looks that the new chat drew the thread, and reloads it once when it did not
 * @returns `drawn`, `reloaded` when the reload brought it, `bare` when neither did, `no thread` when none is shown
 */
export async function seeChatDraw(world: Clock & ChatWindow) {
  const isDrawnSince = async (since: number) => {
    for (const until = world.now() + DRAW_MS; ;) {
      if ((world.drawnAt() ?? 0) >= since) return true;
      if (world.now() >= until) return false;
      await world.sleep(DRAW_LOOK_MS);
    }
  };
  if (await isDrawnSince(world.landedAt)) return 'drawn';
  if (!world.isThreadShown()) return 'no thread';
  const again = world.now();
  world.reload();

  return (await isDrawnSince(again)) ? 'reloaded' : 'bare';
}

type Seen = {
  assertions: string | null;
  fleet:      string | null;
  load:       number;
  programOf:  (pid: string) => string | null;
};
type Clock = { now: () => number; sleep: (ms: number) => Promise<unknown> };
type ChatWindow = {
  /** when the chat last drew a thread whole after a start, by its own stamp */
  drawnAt:       () => number | null;
  isThreadShown: () => boolean;
  landedAt:      number;
  reload:        () => void;
};

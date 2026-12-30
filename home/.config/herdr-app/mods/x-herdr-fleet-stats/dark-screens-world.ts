// the dark screens over fake ones: the panels, the kept file and the beat outlive a herdr, as they do on the Mac
import {
  createDarkScreens,
  type Dark,
  DARK_ROW,
  DARK_TICK_MS,
} from './dark-screens.js';
import { touchedAtOf } from './idle-clock.js';
import { HOLD_ROW } from './mac-hold.js';

export const FROM = 1_000_000;
export const ROWS = { [ DARK_ROW ]: true, [ HOLD_ROW ]: true };
type Screen = Dark[ 'screens' ][ number ];
/** `soft` for a screen that is no part of the Mac: it has no room control, and its own zero is still seen */
export type Panel = { auto: string; light: number | null; soft?: number };

/** the module over fake screens; `world` is what outlives a herdr: the panels, the kept file, the beat */
export function rig(
  world = {
    beat:   null as string | null,
    kept:   null as 'broken' | Dark | null,
    panels: {} as Record<string, Panel>,
  },
) {
  const at = {
    afk: {
      at:   FROM - 30_000,
      by:   'hand' as const,
      from: FROM as number | null,
      on:   true,
    },
    fails:       (_args: string[]) => false,
    /** the clock with no thread alive, its off pressed */
    isAtRest:    false,
    isPower:     true,
    now:         FROM,
    /** the one command that lights the screens has not said which yet */
    isLightSlow: false,
    /** the command writes its own first word only after a look read the last one's */
    isLightLate: false,
    saysLit:     () => {},
    /** the end of a call is heard only after this */
    heardAfter:  null as Promise<void> | null,
    /** a read of the listener's file, held back with what it read */
    touchSays:   null as Promise<void> | null,
    /** the read of the power, held back as behind a game */
    powerSays:   null as Promise<void> | null,
    rows:        ROWS as Record<string, unknown> | null,
    touched:     FROM - 1,
    /** the key listener down, deaf or its file gone */
    unheard:     false,
  };
  const calls: string[] = [];
  const logs: string[] = [];
  /** each read of the listener's file */
  const reads: number[] = [];
  /** each read of the kept file */
  const keptReads: number[] = [];
  const ways: string[][] = [];
  /** a's light as each way back started */
  const lightsAtWay: unknown[] = [];
  /** the screens each touch lit by one command */
  const now: string[][] = [];
  const done = (stdout: string) => ({ code: 0, stdout });
  const cli = async (args: string[]) => {
    calls.push(args.join(' '));
    const failed = { code: 1, stdout: 'Failed.' };
    if (at.fails(args)) return failed;
    await at.heardAfter;
    if (args[ 1 ] === '--identifiers')
      return done(
        [
          ...Object.keys(world.panels).map((UUID) =>
            JSON.stringify({ deviceType: 'Display', UUID }),
          ),
          '{"deviceType":"DisplayGroup","tagID":"-1"}',
        ].join(','),
      );
    const [ , id = '' ] = args.at(-1)?.split('=') ?? [];
    const panel = world.panels[ id ];
    const [ what, value ] = args[ 1 ]?.split('=') ?? [];
    if (!panel || panel.light === null) return failed;
    if (what === '--softwareBrightness') {
      if (panel.soft === undefined) return failed;
      if (args[ 0 ] === 'get') return done(String(panel.soft));
      panel.soft = Number(value);

      return done('');
    }
    if (what === '--autoBrightness' && panel.soft !== undefined) return failed;
    if (args[ 0 ] === 'get')
      return done(
        what === '--autoBrightness' ? panel.auto : String(panel.light),
      );
    if (what === '--autoBrightness') panel.auto = String(value);
    else panel.light = Number(value);

    return done('');
  };
  /** a program's own event moves `hearsAt` alone */
  const touchedAt = async () => {
    reads.push(at.now);
    const file = {
      hearsAt:   at.unheard ? at.now - 20_000 : at.now,
      touchedAt: at.touched,
    };

    const { touchSays } = at;
    await touchSays;

    return touchedAtOf(JSON.stringify(file), at.now);
  };
  const { lookForTouch, tick } = createDarkScreens({
    afk:  async () => at.afk,
    beat: {
      clear: async () => {
        world.beat = null;
      },
      read: async () => world.beat,
    },
    cli,
    clock: {
      isAtRest:   () => at.isAtRest,
      isOffAsked: () => at.isAtRest,
      isOnNear:   () => true,
    },
    file:      async () => (at.rows ? { rows: at.rows } : null),
    isOnPower: async () => {
      await at.powerSays;

      return at.isPower;
    },
    kept: {
      read: async () => {
        keptReads.push(at.now);

        return structuredClone(world.kept);
      },
      write: async (to) => {
        world.kept = structuredClone(to);
      },
    },
    log:     (reason) => logs.push(reason),
    now:     () => at.now,
    touchedAt,
    wayBack: (screens, waitS) => {
      if (waitS === 0) {
        now.push(screens.map((s) => s.id));
        // as the command itself does it: the room control of each, then the light of a black one, a refused set changing nothing
        const black: Screen[] = [];
        const isSet = (what: string, id: string) =>
          !at.fails([ 'set', what, `--UUID=${ id }` ]);

        for (const screen of screens) {
          const { auto, id, light, soft } = screen;
          const panel = world.panels[ id ];
          if (!panel) continue;
          if (soft !== undefined && isSet(`--softwareBrightness=${ soft }`, id))
            panel.soft = soft;
          if (light === null) {
            black.push(screen);
            continue;
          }
          if (auto && isSet('--autoBrightness=on', id)) panel.auto = 'on';
          if (panel.light !== 0 || !isSet(`--hardwareBrightness=${ light }`, id))
            continue;
          panel.light = light;
          black.push(screen);
        }
        const before = world.beat?.startsWith('lit')
          ? world.beat.trim()
          : 'lit';
        const start = () => {
          world.beat = '1-1';
        };
        if (at.isLightLate) void Promise.resolve().then(start);
        else start();
        // its last word comes once each screen was asked
        at.saysLit = () => {
          world.beat = [ before, 'now', ...black.map((s) => s.id) ].join(' ');
        };
        if (!at.isLightSlow) at.saysLit();

        return;
      }
      ways.push(screens.map((s) => s.id));
      lightsAtWay.push(world.panels.a?.light);
    },
  });
  const pass = async (ticks = 1) => {
    for (let i = 0; i < ticks; i += 1) {
      await tick();
      at.now += DARK_TICK_MS;
    }
  };
  const off = () => {
    at.afk = { ...at.afk, from: null, on: false };
  };

  const keptDark = () => (world.kept === 'broken' ? null : world.kept);

  return {
    keptReads,
    at,
    calls,
    keptDark,
    lightsAtWay,
    logs,
    lookForTouch,
    now,
    off,
    pass,
    reads,
    ways,
    world,
  };
}
/** his touch comes in the middle of one call, and the next look finds it */
export function touchAt(r: ReturnType<typeof rig>, call: string) {
  let isTouched = false;
  r.at.fails = (args) => {
    if (!isTouched && args.join(' ') === call) {
      isTouched = true;
      r.at.touched = r.at.now;
      r.at.heardAfter = r.lookForTouch();
    }

    return false;
  };
}
export const lit = (light = 0.063, auto = 'on'): Panel => ({ auto, light });
export const dark = (): Panel => ({ auto: 'off', light: 0 });

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { parseArgs } from 'node:util';

import {
  liveCrow,
  liveThreads,
  MAIN_THREAD,
  pad,
  readState,
  sendLine,
  spawnHarvest,
  STATE_DIR,
  takesSocketLines,
  type Wake,
  wakeIdOf,
  wakeLine,
  writeState,
} from './lib.ts';

const usage = `wake-lane.ts --lane <name> --coordinator <owner label> --event <text>

  asks crow who can feed a lane that stands, run by \`x hang-heal tick\`. exit 0 once she has the line;
  exit 1 with the reason as the last line when she has not.`;

const LANE_FILE_CHARS = 8000;
const OPEN_STEPS = 40;
const STEP_CHARS = 240;

const { values } = parseArgs({
  options: {
    coordinator: { type: 'string' },
    event:       { type: 'string' },
    help:        { short: 'h', type: 'boolean' },
    lane:        { type: 'string' },
  },
});
if (values.help) {
  console.log(usage);
  process.exit(0);
}
const { coordinator, event, lane } = values;
if (!lane || !coordinator || !event) {
  console.error(usage);
  process.exit(2);
}

try {
  console.log(`woke ${ await wakeForLane(lane, coordinator, event) }`);
} catch (error) {
  const reason = error instanceof Error ? error.message : String(error);
  writeFileSync(
    join(STATE_DIR, 'harvest.log'),
    `${ new Date().toISOString() } ${ MAIN_THREAD } skipped: lane ${ lane }: ${ reason }\n`,
    { flag: 'a' },
  );
  console.error(reason);
  process.exit(1);
}

async function wakeForLane(name: string, label: string, text: string) {
  const live = liveCrow();
  if ('skip' in live) throw new Error(live.skip);
  // a tab's line waits for a turn of clio's, and at night she takes none
  if (!takesSocketLines(live.crow))
    throw new Error(
      'crow sits in a desktop tab, which takes no line from here',
    );

  const now = new Date();
  const threads = liveThreads();
  const main = threads.find((t) => t.role === 'coordinator');
  const runner = threads.find((t) => labelOf(t) === label);
  const wake: Wake = {
    // two lanes can stand in one second
    id:     `${ wakeIdOf(now) }l${ pad(now.getSeconds()) }${ String(now.getMilliseconds()).padStart(3, '0') }`,
    mode:   'lane',
    phase:  'live',
    thread: { id: MAIN_THREAD, name: main?.display ?? '🦉 clio' },
  };
  const dir = join(STATE_DIR, 'packets', wake.id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'packet.md'), packetOf(name, text));

  const alsoTo =
    runner?.display && runner !== main ? ` · also to «${ runner.display }»` : '';
  await sendLine(
    live.crow.messagingSocketPath,
    `${ wakeLine(wake) } · lane ${ name }${ alsoTo }`,
  );
  // it stands in place of main's next wake by the clock; her transcript's offset stays, so that delta comes with the one after
  const state = readState();
  writeState({
    ...state,
    lastWakeAt: { ...state.lastWakeAt, [ MAIN_THREAD ]: now.getTime() },
  });
  spawnHarvest(wake);

  return wake.id;
}

function labelOf({ role, wing }: { role?: string; wing?: number }) {
  if (role === 'coordinator') return 'clio-main';

  return role === 'wing' ? `clio-wing-${ wing }` : role;
}

function packetOf(name: string, text: string) {
  const dir = join(homedir(), '.local/state/x/lanes', basename(name));
  const laneFile = readOr(join(dir, 'lane.md'));
  const openSteps = readOr(join(dir, 'lane-plan.md'))
    .split('\n')
    .filter((line) => /^\s*- \[ \]/.test(line));
  const steps = openSteps
    .slice(0, OPEN_STEPS)
    .map((line) => line.slice(0, STEP_CHARS));

  return [
    `# a lane that stands: ${ name }`,
    text,
    'who can feed this lane, and with what?',
    `## the lane file · ${ join(dir, 'lane.md') }`,
    laneFile.slice(0, LANE_FILE_CHARS) || 'none',
    ...(laneFile.length > LANE_FILE_CHARS
      ? [ `cut: ${ laneFile.length - LANE_FILE_CHARS } more chars in the file` ]
      : []),
    `## its plan's open steps, ${ steps.length } of ${ openSteps.length } · ${ join(dir, 'lane-plan.md') }`,
    steps.join('\n') || 'none',
    '',
  ].join('\n\n');
}

function readOr(path: string) {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return '';
  }
}

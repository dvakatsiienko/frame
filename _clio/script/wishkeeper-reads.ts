// per day, main and wings: hours of work, wishkeeper's reads, the longest work she had not read, the longest a due siesta waited
// usage: bun _clio/script/wishkeeper-reads.ts [days, 7 by default]; the trial it measures: docs/test-drive/wishkeeper-pace.md
import { createReadStream, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';

type Kind = 'call' | 'read' | 'due' | 'open';
type Event = { at: number; kind: Kind };

const minute = 60_000;
// a gap this long between two tool calls is a pause, not work
const pause = 10 * minute;

export function dayTable(events: Event[]) {
  const days = new Map<
    string,
    { work: number; reads: number; unread: number; waited: number }
  >();
  let unread = 0;
  let waited: number | undefined;
  let last: number | undefined;

  for (const { at, kind } of events.toSorted((a, b) => a.at - b.at)) {
    const key = new Date(at).toLocaleDateString('sv');
    const day = days.get(key) ?? { work: 0, reads: 0, unread: 0, waited: 0 };
    days.set(key, day);
    const gap = last === undefined ? 0 : at - last;
    const worked = gap < pause ? gap / minute : 0;
    last = at;
    day.work += worked;
    unread += worked;
    day.unread = Math.max(day.unread, unread);
    if (waited !== undefined) {
      waited += worked;
      day.waited = Math.max(day.waited, waited);
    }
    if (kind === 'read') {
      day.reads += 1;
      unread = 0;
    }
    if (kind === 'due') waited ??= 0;
    if (kind === 'open') waited = undefined;
  }

  return days;
}

async function eventsOf(file: string, since: number) {
  const events: Event[] = [];

  for await (const line of createInterface({ input: createReadStream(file) })) {
    const isCall = line.includes('"type":"tool_use"');
    const isDue =
      line.includes('🌤️ siesta due') && line.includes('"type":"attachment"');
    if (!isCall && !isDue) continue;
    let row;
    try {
      row = JSON.parse(line);
    } catch {
      continue;
    }
    const at = Date.parse(row.timestamp);
    if (!(at >= since)) continue;
    if (isDue && row.type === 'attachment') events.push({ at, kind: 'due' });
    if (row.type !== 'assistant') continue;

    for (const { type, input } of row.message.content) {
      if (type !== 'tool_use') continue;
      if (input.subagent_type === 'wishkeeper')
        events.push({ at, kind: 'read' });
      else if (/siesta-gate\.ts (open|skip)/.test(input.command ?? ''))
        events.push({ at, kind: 'open' });
      else events.push({ at, kind: 'call' });
    }
  }

  return events;
}

if (import.meta.main) {
  const since = Date.now() - Number(process.argv[ 2 ] ?? 7) * 24 * 60 * minute;
  const dir = path.join(homedir(), '.claude/projects/-Users-dima-frame--clio');
  const files = readdirSync(dir)
    .filter((name) => name.endsWith('.jsonl'))
    .map((name) => path.join(dir, name))
    .filter((file) => statSync(file).mtimeMs >= since);
  const events = (
    await Promise.all(files.map((file) => eventsOf(file, since)))
  ).flat();
  const hours = (minutes: number) => (minutes / 60).toFixed(1);

  for (const [ day, d ] of dayTable(events))
    console.log(
      `${ day } · work ${ hours(d.work) } h · reads ${ d.reads } · longest unread ${ hours(d.unread) } h${ d.unread > 120 ? ' 🔴' : '' } · longest due siesta ${ hours(d.waited) } h${ d.waited > 60 ? ' 🔴' : '' }`,
    );
}

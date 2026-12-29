// the glide cards as the deck reads them from `~/.claude/shelf/fleet/lanes.json`, which x-mod-stash writes; both sides test
// one fixture (x-mod-stash/tests/lanes-shelf.ts, FRM-659)

import { freshThreads } from './thread-facts.js';

/** @typedef {{ text: string, isDone?: boolean, ticket?: string }} LaneItem */
/** @typedef {{ id?: string, title: string, ticket?: string, items?: LaneItem[], current?: number, done?: number, endedAt?: number | null, plan?: string, linkedIds?: { codie?: string } }} Lane */

/** a card's lane: its codie and its title's first word («mods», «speak»); a card linked to none is a lane of its own @param {Lane} l */
export const laneOf = (l) =>
  l.linkedIds?.codie
    ? `${ l.linkedIds.codie } ${ /[a-z0-9]+/i.exec(l.title)?.[ 0 ]?.toLowerCase() }`
    : (l.id ?? l.title);

/** @param {Lane} l */
const isFinished = (l) =>
  Boolean(l.items?.length && l.items.every((item) => item.isDone));

/**
 * the lanes a deck shows: every one the file holds that has not ended, one card each. of two live cards of one lane the
 * one that moves is drawn: one not finished over one that is, then one that follows its plan, then the newest
 * @param {any} body the parsed file, or null when it could not be read
 * @returns {Lane[]}
 */
export function lanesShown(body) {
  /** @type {Lane[]} */
  const all = Array.isArray(body?.lanes) ? body.lanes : [];
  const live = all.filter((l) => !l.endedAt);
  /** @type {Map<string, Lane>} */
  const shown = new Map();

  for (const l of live) {
    const had = shown.get(laneOf(l));
    const isBetter =
      !had ||
      (isFinished(had) !== isFinished(l)
        ? isFinished(had)
        : Boolean(l.plan) || !had.plan);
    if (isBetter) shown.set(laneOf(l), l);
  }

  return live.filter((l) => shown.get(laneOf(l)) === l);
}

/**
 * the ticket a card's pill names: its own, else its step's. a step that names none is read as part of the one before it,
 * the steps before the first named one as part of that
 * @param {Lane} lane
 * @returns {string | undefined}
 */
export function laneTicket(lane) {
  const items = lane.items ?? [];
  const upTo = items.slice(0, (lane.current ?? 0) + 1);

  return (
    lane.ticket ??
    upTo.reverse().find((item) => item.ticket)?.ticket ??
    items.find((item) => item.ticket)?.ticket
  );
}

/**
 * a step's mark on an opened card: ✓ for a step ticked done, ▸ for the one the lane is on, · for the rest; the tick is
 * the step's own, never «before the pointer», so the marks agree with the card's done count (FRM-656)
 * @param {LaneItem} item @param {number} i @param {number} current
 * @returns {'✓' | '▸' | '·'}
 */
export const stepMark = (item, i, current) =>
  item.isDone ? '✓' : i === current ? '▸' : '·';

/**
 * T11's wait line of a lane whose linked codie waits on someone: who in bold, since when by the clock; null for a lane
 * with no linked codie, or one whose codie is not waiting
 * @param {unknown} published what `shared(THREADS_KEY)` holds @param {string | undefined} sid the lane's linked codie
 * @param {number} now a deck that stopped publishing is no longer believed
 * @returns {string | null}
 */
export function waitLine(published, sid, now) {
  if (!sid) return null;
  const facts = Object.values(freshThreads(published, now) ?? {}).find(
    (f) => f?.sid === sid,
  );
  if (facts?.state !== 'waiting' || typeof facts.wait !== 'string') return null;
  // the state file writes it as markdown already, «waiting on **🦉 clio**»
  const who = facts.wait
    .replace(/^waiting on\s*/i, '')
    .replaceAll('**', '')
    .trim();
  if (!who) return null;
  const at = new Date(facts.since);
  const clock = `${ String(at.getHours()).padStart(2, '0') }:${ String(at.getMinutes()).padStart(2, '0') }`;

  return `waiting on **${ who }** since ${ clock }`;
}

/**
 * the title a card draws: x writes «<scope> — <ticket> <what>», the pill beside it already says the ticket, and a what that
 * opens with the scope says it twice, so both leave their room to the card's app
 * @param {string} title @param {string | undefined} ticket the pill's
 */
export function titleShown(title, ticket) {
  const cut = title.indexOf(' — ');
  if (cut < 0) return title;
  const scope = title.slice(0, cut);
  const rest = title.slice(cut + 3);
  const words =
    ticket && rest.startsWith(`${ ticket } `)
      ? rest.slice(ticket.length + 1)
      : rest;
  const after = words.slice(scope.length);

  return words.toLowerCase().startsWith(scope.toLowerCase()) &&
    /^(?![\p{L}\d-])/u.test(after)
    ? words
    : `${ scope } — ${ words }`;
}

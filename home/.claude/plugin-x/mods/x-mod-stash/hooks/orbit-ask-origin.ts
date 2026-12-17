// ask origin (FRM-670): what an ask says beside its text — the area it is about, why it exists, and who started it when
// that is not the thread posting it; pure rules, the reads of the list and the poster are orbit-tool.ts's

import type { AskFrom, OrbitAsk } from '../types/stash.d.ts';
import type { ThreadRecord } from './session-identity.ts';
import { ORBIT_TEXT_MAX, oneLine } from './util.ts';

// the areas an ask may name, «word emoji» a line, read at every add, so clio's edit is live with no reload (FRM-670:W23)
export const AREAS_FILE = '~/.claude/shelf/orbit-areas.txt';
export type AskArea = { emoji?: string; word: string };
export const areasOf = (text: string): AskArea[] =>
    text.split('\n').flatMap((line) => {
        const [word, emoji] = line.trim().split(/\s+/);
        return !word || word.startsWith('#')
            ? []
            : [{ word: word.toLowerCase(), ...(emoji ? { emoji } : {}) }];
    });
// with no list to read: one plain word
const ANY_AREA = /^[\p{L}\p{N}-]{1,20}$/u;
export const areaWords = (areas: AskArea[]) =>
    areas.map((a) => a.word).join(', ');

// what a check knows beside the call: the list as it stands, and the poster's thread record; none, it cannot be placed
export type OriginRead = { areas: AskArea[]; self?: ThreadRecord };

// a badge's room when a from line is measured: the widest badge is three code points (🐦‍⬛)
const BADGE_ROOM = () => 'xxx';

// each starter to its badge's name in the fleet's emoji store (FRM-753 exit 8)
const STARTERS = {
    codie: 'codie',
    crow: 'crow',
    designer: 'designer',
    "dima's rule": 'dima',
    'fresh-eyes': 'fresh-eyes',
    helper: 'helper',
    'helper-lite': 'helper-lite',
    'main clio': 'clio',
    messhunter: 'messhunter',
    'plain cc': 'plain-cc',
    researcher: 'researcher',
    retro: 'retro',
    scout: 'scout',
    'sixth sense': 'sixth-sense',
    starry: 'starry',
    wishkeeper: 'wishkeeper',
    wisphunter: 'wisphunter',
} as const;
type Starter = keyof typeof STARTERS;
const WING = /^wing (\d+)$/;
// the order the tool's text and a refusal print them in
export const STARTER_WORDS =
    "crow, wishkeeper, codie, sixth sense, wing N, main clio, designer, dima's rule, plain cc, starry, a card";
// the cards a refusal spells out; the tool's text names them only as «a card», its 4096 chars being full
const CARD_WORDS =
    'researcher, retro, scout, wisphunter, messhunter, helper, helper-lite, fresh-eyes';
const isStarter = (who: string): who is Starter => Object.hasOwn(STARTERS, who);
// the two a relay must say which one of
const isMember = (who: string) => who === 'codie' || who === 'sixth sense';
// a starter's role in the thread records; wishkeeper is a card with no session of its own, and a plain cc, as a member
// with a topic, always means another session
const ROLES: Readonly<Partial<Record<string, string>>> = {
    codie: 'codie',
    crow: 'adviser',
    designer: 'designer',
    'main clio': 'coordinator',
    'sixth sense': 'sixth-sense',
};

function isPoster(from: AskFrom, self: ThreadRecord | undefined) {
    if (!self?.role) return false;
    const wing = from.who.match(WING);
    if (wing) return self.role === 'wing' && self.wing === Number(wing[1]);
    if (self.role !== ROLES[from.who]) return false;
    if (!isMember(from.who)) return true;
    // a topic always means another session of its role; one ticket has one member of a role, so however its lane is
    // spelled the ticket decides: the record's, else the one the thread's name ends in, else the lane word alone
    if (from.lane === undefined) return false;
    const ticket = self.ticket ?? self.name?.match(/ \| ([A-Z]+-\d+)$/)?.[1];
    return ticket
        ? ticket === from.ticket
        : [self.area, self.lane].includes(from.lane.toLowerCase());
}

// a session on the schema from before this field sends a bare `null` as the word
const isCleared = (v: unknown) => v === null || v === 'null';

function fromOf(
    v: unknown,
    self: ThreadRecord | undefined,
): AskFrom | { deny: string } {
    if (typeof v !== 'object' || !v || Array.isArray(v))
        return {
            deny: `from is an object, { who, lane and ticket, or topic }; who is ${STARTER_WORDS} (${CARD_WORDS})`,
        };
    const raw = v as Record<string, unknown>;
    const who = oneLine(raw.who).toLowerCase().replaceAll('’', "'");
    if (!isStarter(who) && !WING.test(who))
        return {
            deny: `from has who «${who.slice(0, 40)}»; use ${STARTER_WORDS} (${CARD_WORDS})`,
        };
    const lane = oneLine(raw.lane);
    const ticket = oneLine(raw.ticket).toUpperCase();
    const topic = oneLine(raw.topic);
    if (isMember(who)) {
        if (topic ? lane || ticket : !(lane && ticket))
            return {
                deny: `from ${who} names which one: lane and ticket, or a topic, never both`,
            };
    } else if (lane || ticket)
        return { deny: `from ${who} takes a topic, no lane or ticket` };
    const from = {
        who,
        ...(lane ? { lane, ticket } : {}),
        ...(topic ? { topic } : {}),
    } as AskFrom;
    const drawn = [...fromLine(from, BADGE_ROOM)].length;
    if (drawn > ORBIT_TEXT_MAX)
        return {
            deny: `from draws ${drawn} chars; keep it ≤${ORBIT_TEXT_MAX}`,
        };
    if (isPoster(from, self))
        return {
            deny: `from names you, the poster; leave it out, the ask is already yours${isMember(who) ? `; for another ${who}, give its topic` : ''}`,
        };
    return from;
}

// the fields an add or a follow carries, checked together so one retry lands; a follow keeps what it leaves out
export function askOrigin(
    input: Record<string, unknown>,
    { areas, self }: OriginRead,
    isFollow: boolean,
): { origin: Partial<OrbitAsk> } | { deny: string } {
    const wrong: string[] = [];
    const origin: Partial<OrbitAsk> = {};
    if (!isFollow || input.area !== undefined) {
        const word = oneLine(input.area).toLowerCase();
        const area = areas.find((a) => a.word === word);
        if (area || (!areas.length && ANY_AREA.test(word))) {
            origin.area = word;
            origin.areaEmoji = area?.emoji;
        } else
            wrong.push(
                areas.length
                    ? `${word ? `area «${word.slice(0, 40)}» is off the list` : 'it has no area'}, one of ${areaWords(areas)} (${AREAS_FILE})`
                    : 'its area is one plain word, letters and digits',
            );
    }
    if (!isFollow || input.why !== undefined) {
        const why = oneLine(input.why);
        const words = why.split(' ').filter((x) => /[\p{L}\p{N}]/u.test(x));
        if ([...why].length > ORBIT_TEXT_MAX)
            wrong.push(
                `its why is ${[...why].length} chars; keep it ≤${ORBIT_TEXT_MAX}`,
            );
        else if (words.length > 1) origin.why = why;
        else
            wrong.push(
                `${why ? `why «${why.slice(0, 40)}» is one word` : 'it has no why'}; add why, a short clause of two words or more on why the ask exists`,
            );
    }
    if (isCleared(input.from)) origin.from = undefined;
    else if (input.from !== undefined) {
        const from = fromOf(input.from, self);
        if ('deny' in from) wrong.push(from.deny);
        else origin.from = from;
    }
    return wrong.length ? { deny: wrong.join('; ') } : { origin };
}

// who started it, as every surface draws it: «🔧 mods | FRM-662», «🔎 the pill», «🪽 wing 2», «🐦‍⬛ crow: the pill»
export function fromLine(
    { lane, ticket, topic, who }: AskFrom,
    badgeOf: (name: string) => string,
) {
    // a wing's badge only on a wing: a retired starter kept in an old ask (helga) draws bare
    const badge = isStarter(who)
        ? badgeOf(STARTERS[who])
        : WING.test(who)
          ? '🪽'
          : '';
    if (isMember(who)) return `${badge} ${topic ?? `${lane} | ${ticket}`}`;
    const name = who.replace(/^(?:main|plain) /, '');
    return `${badge ? `${badge} ` : ''}${name}${topic ? `: ${topic}` : ''}`;
}

// the muted line under the pick names only who started it, never the why; an ask with no `from` draws none (dima's o4, 26 Nov)
export const originLine = (
    { from }: Pick<OrbitAsk, 'from'>,
    badgeOf: (name: string) => string,
) => (from ? fromLine(from, badgeOf) : '');

export const areaLine = ({ area, areaEmoji }: OrbitAsk) =>
    [areaEmoji, area].filter(Boolean).join(' ');

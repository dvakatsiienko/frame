// the quiet gate's words, one source for the hold, the sender's line and the 11-03 replay: pure, no `$`

import type { QuietPing } from '../types/stash.d.ts';
import { emoji } from './emoji-names.ts';
import { ORBIT_TOOL } from './orbit.ts';
import { UNCOUNTED } from './parse.ts';

// the one table of slipstream message kinds (FRM-583, FRM-564:W22, FRM-686:W8, FRM-712): every hold names a held message by
// its kind from here, the tags, which of them push, and the sender's line are read from it, and a kind not on it is no kind. `who` may send
// it, `reads` is how a message is classified as it, `does` what it is for, `lands` what becomes of it in clio's thread;
// `isTag` a kind its message opens with; `door` when a held message's sender resends it opening this tag. dima's own
// channels add `label`, the head his input joins under, `nudge`, the must-answer line after it (`{n}` the count, one or
// many), and `joined`, how herdr marks it joined: a fact a test checks, never a value herdr reads
// his herdr words and his annotations join under this one head: herdr's chat finds a joined line back only under it
// (`JOINED_HEAD`, x-herdr-chat joins.js)
export const HERDR_WORDS_TAIL =
  'in herdr while you worked; it joins this turn as his own words:';
export const HERDR_WORDS_HEAD = {
  get many() {
    return `${ emoji('pitcher-pitch') } dima wrote these {n}, in order, ${ HERDR_WORDS_TAIL }`;
  },
  get one() {
    return `${ emoji('pitcher-pitch') } dima wrote this ${ HERDR_WORDS_TAIL }`;
  },
} as const;
// the short wait of a riding line that needs clio: an [answer] to her question, a stop, crow's
const SHORT_RIDE_MIN = 2;
export const MESSAGE_KINDS = [
  {
    does:    'a question for the receiver',
    door:    'if the coordinator must decide',
    example: '[ask] land it now, or after the siesta?',
    isTag:   true,
    kind:    'ask',
    lands:   'pushes',
    reads:
      'opens with [ask], an emoji before it allowed, or a later line or list item does',
    who: 'any member',
  },
  {
    does:    'a finished chunk or job',
    example: '[done] FRM-686 is clean on main',
    isTag:   true,
    kind:    'done',
    lands:   'waits',
    reads:
      'opens with [done]; a lane codie’s waits while its chunk has build steps left, unless it names «final»; any other pushes',
    who: 'any member',
  },
  {
    does:    'a block that climbs a rung',
    example: '[escalate] the gate refuses every push',
    isTag:   true,
    kind:    'escalate',
    lands:   'pushes',
    reads:
      'opens with [escalate] or [🪜 escalate], crow’s name before it allowed',
    who: 'any member',
  },
  {
    does:    'a stop: this lane merges nothing until you answer its sender',
    example: '[hold] the security read found a leak, wait for the fix',
    isTag:   true,
    kind:    'hold',
    lands:   'pushes',
    reads:   'opens with [hold]',
    who:     'any member',
  },
  {
    does:    'an answer to her question',
    example: '[answer] the cap is per chunk, read from the round store',
    isTag:   true,
    kind:    'answer',
    lands:   'waits',
    reads:   'opens with [answer]',
    who:     'any member',
  },
  {
    does:    'a status line: where the work stands',
    example: '[progress] slice B landed, slice C next',
    isTag:   true,
    kind:    'progress',
    lands:   'waits',
    reads:   'opens with [progress]',
    who:     'any member',
  },
  {
    does:    'needs dima, whatever its tag',
    example: 'the cut is ready, waiting on dima',
    kind:    'for-dima',
    lands:   'pushes',
    reads:   'no push tag, names dima in words: «for dima», «waiting on dima»',
    who:     'any member',
  },
  {
    does:    'a decision that is clio’s, whatever its tag',
    example: 'round 1 is refuted; one decision for you: keep the path, or not',
    kind:    'decision',
    lands:   'pushes',
    reads:
      'no push tag, a decision, ruling or call said to be hers: «a decision for you», «one ruling is yours», «decisions, yours»',
    who: 'any member',
  },
  {
    does:    'a thread back from a compact, nothing in it for clio',
    example: 'sw done: handoff ingested, step 3 next',
    kind:    'sw-done',
    lands:   'logged',
    reads:   'one line opening «sw done», every word of it one of a pickup’s few',
    who:     'any member',
  },
  {
    does:    'a receipt or a steer; an answer to her question inside its window pushes, and a landing her tilde or her own lane member tells',
    example: 'step 2 landed',
    kind:    'untagged',
    lands:   'waits',
    reads:   'none of the above',
    who:     'any member',
  },
  {
    does:    "the green end of a coordinator's own commit or push job: it rides her next turn; any other end wakes her",
    example: 'Background command "Commit the fix" completed (exit code 0)',
    kind:    'job',
    lands:   'waits',
    reads:
      "a background job's end notice in a clio's thread: status completed, exit code 0, its command an `x lane` or `git` commit or push",
    who: 'cc',
  },
  {
    does:    "tells a sender its message waits for the receiver's next turn",
    example: 'held: 🔧 codie is compacting; your message joins its next turn',
    kind:    'held',
    lands:   'logged',
    reads:
      'sent by x-mod-stash, never by a member, its whole text one of its lines',
    who: 'x-mod-stash',
  },
  {
    does: 'tells a sender its held message went in',
    example:
      "delivered: your message joined 🔧 codie's first turn after its compact",
    kind:  'joined',
    lands: 'logged',
    reads:
      'sent by x-mod-stash, never by a member, its whole text one of its lines',
    who: 'x-mod-stash',
  },
  {
    get does() {
      return `his ${ emoji('tick') } or ↩️ on an orbit ask, its steer inside its line: answered, then resolved or followed`;
    },
    get example() {
      return `- o1 ${ emoji('tick') } accepted from herdr: ship it (your pick: yes)`;
    },
    joined:
      "the ask's mark is locked to the turn; herdr reads it in the thread's state file",
    kind:  'tick',
    label: {
      many: 'orbit: dima marked {n} asks.',
      one:  'orbit: dima marked an ask.',
    },
    lands: 'waits',
    nudge: `answer each in this reply, then call ${ ORBIT_TOOL }: resolve the answered ids, or follow one that needs another round.`,
    reads:
      "a press on the deck or a line of herdr's `~/.claude/shelf/board/orbit-ticks/<sid>.jsonl`",
    who: 'dima',
  },
  {
    does: 'his grade of a reply: a case for the comms log, a 👍 a shape to keep, a 👎 one to cut',
    example:
      '🎚️ grade: dima graded 👍🏼 "the cut list" (reply 1a2b3c4d 12:00): keep this shape',
    joined:
      'its own entry, its text byte-equal, which herdr finds back by its exact text',
    kind:  'grade',
    label: { many: '', one: '' },
    lands: 'waits',
    nudge: {
      many: '🎚️ dima graded {n} replies: name each grade and its reply in this reply, then write its comms case: a 👍 a shape to keep, a 👎 one to cut.',
      one:  '🎚️ dima graded a reply: name its grade and the reply in this reply, then write its comms case: a 👍 a shape to keep, a 👎 one to cut.',
    },
    reads:
      'a join row of `kind: "grade"` herdr wrote to `~/.claude/shelf/board/herdr-joins/<sid>.jsonl`, its `level` none, «halt» or «siesta»',
    who: 'dima',
  },
  {
    does: 'his grade of a reply marked hot: a case to fix the turn it lands (FRM-722)',
    example:
      '🎚️ grade: dima graded 👎🏼 "the cut list" (reply 1a2b3c4d 12:00), hot: it broke again',
    joined: "as a grade's",
    kind:   'grade-hot',
    label:  { many: '', one: '' },
    lands:  'pushes',
    nudge:  {
      get many() {
        return `${ emoji('grade-hot') } dima graded {n} replies hot: open this reply on those cases, fix each this turn, then write its comms case.`;
      },
      get one() {
        return `${ emoji('grade-hot') } dima graded a reply hot: open this reply on its case, fix it this turn, then write its comms case.`;
      },
    },
    reads:
      'a join row of `kind: "grade"` with `level: "hot"` herdr wrote; herdr wakes the thread for it, as for a slash command',
    who: 'dima',
  },
  {
    does: 'his emoji on a bubble: a yes on the step it names, a replay, or mood (the emoji kinds, reactions.ts)',
    example:
      '🫟 dima reacted 👍 «good, go on» (yes: that proposal only; a push, delete, merge, post or payment needs its orbit ask, or your message quoting that one command) to: «I can push the two riders now»',
    joined:
      'one line per message, outside his words: herdr draws the reaction on the bubble from its own row, joined by `join-done`',
    kind:  'reaction',
    label: { many: '', one: '' },
    lands: 'waits',
    reads:
      'a join row of `kind: "reaction"` herdr wrote, folded per message by reactions.ts before the door',
    who: 'dima',
  },
  {
    does:    'his note on words he selected in a reply or a message of his: answered',
    example: 'dima on "the second step" (reply 1a2b3c4d 12:00): why this one?',
    joined:
      'its line byte-equal inside the entry, which herdr finds back by its exact text',
    kind:  'annotation',
    label: HERDR_WORDS_HEAD,
    lands: 'waits',
    nudge: {
      get many() {
        return `${ emoji('pitcher-pitch') } {n} of the lines above opening «dima on» are his notes on words he selected: answer each in this reply.`;
      },
      get one() {
        return `${ emoji('pitcher-pitch') } the line above opening «dima on» is his note on words he selected: answer it in this reply.`;
      },
    },
    reads: 'a join row with no kind whose text opens `dima on "`',
    who:   'dima',
  },
  {
    does:    "dima's own words: join the thread's next turn or tool step, never start one",
    example: 'use the second one',
    joined:
      'its line byte-equal inside the entry, which herdr finds back by its exact text',
    kind:  'typed',
    label: HERDR_WORDS_HEAD,
    lands: 'waits',
    reads: 'any other join row with no kind',
    who:   'dima',
  },
  {
    does:    'a slash command: herdr sends it to an idle thread, the one push; one queued while a turn runs joins as his words (o3)',
    example: '/compact',
    joined:  "as a typed line's",
    kind:    'slash',
    label:   HERDR_WORDS_HEAD,
    lands:   'pushes',
    reads:   'a join row with no kind whose text opens `/`',
    who:     'dima',
  },
] as const satisfies readonly MessageRow[];
export type MessageKind = (typeof MESSAGE_KINDS)[ number ][ 'kind' ];
const ROWS: readonly MessageRow[] = MESSAGE_KINDS;

// flags are regional indicators and a keycap is a digit with its mark: neither is Extended_Pictographic
export const EMOJI = String.raw`[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\u{E0020}-\u{E007F}\uFE0F\u200D]|[0-9#*]\uFE0F?\u20E3`;
const EMOJI_RUN = String.raw`^(?:\s|${ EMOJI })*`;
const TAG_HEAD = new RegExp(
  String.raw`${ EMOJI_RUN }\[(${ ROWS.flatMap((r) => (r.isTag ? [ r.kind ] : [])).join('|') }|🪜 ?escalate)\]`,
  'u',
);
const FENCE =
  /^[ \t]*(`{3,}|~{3,})[^`\n]*\n[\s\S]*?(?:^[ \t]*\1[`~]*[ \t]*$|(?![\s\S]))/gm;
// a list's mark, a heading's or a bold's may stand before it; a line's own blanks alone, so a run of blank lines is read once
const TAG_LINE = String.raw`^(?:[^\S\n]|${ EMOJI }|\*\*|__|(?:[-*+•]|#+|(?:\d+|[a-z])[.)])(?=[ \t]))*`;
const ASK_LINE = new RegExp(String.raw`${ TAG_LINE }\[ask\]`, 'mu');
const HOLD_LINE = new RegExp(String.raw`${ TAG_LINE }\[hold\]`, 'mu');
// crow's notes open with her badge and name; the rest of what she writes waits
const CROW = /^\s*🐦\u200D⬛/u;
const CROW_ESCALATE =
  /^\s*🐦\u200D⬛[ \t]*crow\b[^\n:[]*:\s*\[(?:🪜 ?)?escalate\]/u;
const QUOTED = /^[ \t]*>.*$|«[^»\n]*»/gm;
const CODE_SPAN = /`[^`]*`/g;
// the fleet's 🔭 line prints him bold, his badge glued on
const DIMA = String.raw`(?:\*\*)?(?:[\p{Extended_Pictographic}\u200D\uFE0F]+\s*)?dima`;
// a path never counts, nor a line saying there is nothing for him; «for dima's tick» names what a line waits on, never a line for him
const FOR_DIMA = new RegExp(
  String.raw`(?<![\w/.-])(?:(?<!\bnothing(?:[ \t]+\w+)?[ \t]+)for ${ DIMA }(?![\w/-]|\.\w|['’]s tick\b)|(?<!(?:\bnot|n['’]t|\bno longer|\bnothing(?:[ \t]+else)?)[ \t]+)(?:needs|waiting on) ${ DIMA }(?![\w/-]|\.\w))`,
  'iu',
);
// a refusing word reaches only to its clause's end
const DECISION =
  /(?<!(?:\b(?:no|not|nothing|never|none|neither|nor|zero|tool)|n['’]t)\b(?:(?!\b(?:but|except|besides|beyond|only)\b)[^.,;:—–(\n]){0,32})\b(?:decisions?|rulings?|call|calls(?![ \t]+for you to\b))(?:[ \t]+(?:for you|is yours|are yours)|,[ \t]+yours)\b/iu;
const SW_DONE = new RegExp(String.raw`${ EMOJI_RUN }sw done\b(.*)$`, 'iu');
// a sw done line is logged only when every word past its head is a pickup's, from this short list; any other word may be
// news, so the line waits (FRM-686, round 1: a list of words that may not stand there leaked a word at a time)
const SW_DONE_PHRASES =
  /\bpicked up\b|\bingested\W+store empty(?: (?:for|of) it)?\b|\bstore holds no file of mine(?:, verified by list)?(?![\w-])|\b[0-9a-f]{7,40} is on origin\/main\b/giu;
const SW_DONE_WORDS =
  /^(?:and|at|back|cli|codie|fixes|handoff|herdr|ingested|lane|mods|next|of|on|parked|review|side|slices?|speak|starting|starts|starry|steps?|test-first|the|then|[a-h]|\d+[a-z]?|(?:frm|byt)-\d+|[a-z]+-lane(?:-\d+)+[a-z]?)$/iu;
const isBareSwDone = (line: string) =>
  line
    .match(SW_DONE)?.[ 1 ]
    ?.replace(SW_DONE_PHRASES, ' ')
    .split(/[\s,.;:()`—–]+/u)
    .every((word) => !word || SW_DONE_WORDS.test(word.replace(/['’]s$/u, '')));
// the mod's own lines to a sender, written here alone, so a reworded one is still known
export const MOD_LINES = {
  compacting: (name: string) =>
    `held: ${ name } is compacting; your message joins its next turn`,
  delivered: (name: string) =>
    `delivered: your message joined ${ name }'s first turn after its compact`,
  unwound: (name: string, fill: string) =>
    `your message to ${ name } is held: it is ${ fill } and has not wound`,
  waiting: (name: string) =>
    `held, waiting: ${ name } has taken no turn since its compact; your message joins its next turn`,
} as const;
const isModLine = (shape: string, line: string) =>
  new RegExp(
    `^${ shape.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replaceAll('NAME', '.+') }$`,
    'u',
  ).test(line);
// a sw done line stays held by its words, the lines after it are read
const SW_DONE_LINE = new RegExp(
  String.raw`^(?:[^\S\n]|${ EMOJI })*(?:\[progress\]\s*)?sw done\b.*$`,
  'gimu',
);

export const QUIET_LOGGED_LINE = 'logged, the coordinator never reads it';
// the main seat's display, the coordinator a held or pushed line names when the send's receiver has no record (FRM-729 C)
export const QUIET_RECEIVER = '🦉 clio';
const VERDICTS = {
  // FRM-727 C: the sender reads its line was held, and what will carry it
  held: (to: string) =>
    `held: joins ${ to }'s next turn, or wakes ${ to } once every member of the lane is parked.`,
  heldSoon: (to: string) =>
    `held: reaches ${ to } in 2 min if idle, else joins ${ to }'s next turn.`,
  logged: () => `${ QUIET_LOGGED_LINE }.`,
  pushed: (to: string) => `pushed: starts ${ to }'s turn.`,
} as const;
export const quietHeldLine = (to = QUIET_RECEIVER) =>
  `held, delivered at ${ to }'s next turn`;
// the line a sender reads after its result, every word past its verdict from the table's rows; a riding tag's sender
// chose to ride, so it reads no door (FRM-727: an [answer] is never told to resend as [ask])
export function quietSenderLine(
  verdict: keyof typeof VERDICTS,
  rows: readonly MessageRow[] = ROWS,
  tag?: string,
  to = QUIET_RECEIVER,
) {
  const isRiding =
    rows.find((r) => r.isTag && r.kind === tag)?.lands === 'waits';
  const tags = rows.flatMap((r) =>
    r.isTag ? [ `[${ r.kind }] (${ r.does })` ] : [],
  );
  if (!tags.length) return VERDICTS[ verdict ](to);
  const list = [ tags.slice(0, -1).join(', '), tags.at(-1) ]
    .filter(Boolean)
    .join(' or ');
  const doors = rows.flatMap((r) =>
    r.door && verdict !== 'pushed' && !isRiding
      ? [ `; ${ r.door }, resend it opening [${ r.kind }]` ]
      : [],
  );

  return `${ VERDICTS[ verdict ](to) } send only ${ list }, the tag first${ doors.join('') }`;
}
// a member stopping its work: a pace stop, the 5h limit, «I stop here»
// a stop is the member's own, so the mod's feature names («the 5h limit banner», «pace stop») say none
const MEMBER_STOP =
  /(?:\bpace stop at \d|\b(?:I['’]m|I am)[ \t]+(?:stopping|on hold)\b|(?:^|[.;:,\]][ \t]*)(?:stopping|pausing|halting)[ \t]+(?:for|at|until|till|here|now)\b|\btaking a break\b|\bout of (?:usage|window|tokens)\b|\bback at[ \t]+\d|\bresum(?:e|ing)[ \t]+at[ \t]+\d|\bI stop (?:here|now)\b|\bI(?:['’]ve| have)?[ \t]+(?:hit|reached)[ \t]+(?:the|my)[ \t]+(?:5h|five-hour|weekly)[ \t]+(?:limit|cap)\b)/iu;
// a line dima asked the member to pass on: «dima asked me to tell you», «his ask to tell clio»
const DIMA_RELAY =
  /\bdima(?:['’]s)?\b[^.\n]{0,24}\b(?:asked|asks|wants|ask|says|said)\b(?:[ \t]+(?:me|us|you))?[ \t]+to[ \t]+(?:tell|pass|relay|let|know|hear|see)\b|\bfrom dima[ \t]*:/imu;
// crow's name as cc keeps it, the joiner sometimes a space
const CROW_NAME = /^\s*🐦(?:\u200D|\s)?⬛/u;
const ownWords = (text: string) =>
  text.replace(FENCE, '').replace(QUOTED, '').replace(CODE_SPAN, '');
// the lines a late flush pushes for, past their short wait (FRM-748): a question, crow's, a member's stop, a relay dima asked for
export function isNeedingClio(text: string, from = '') {
  const own = ownWords(text);

  return (
    isQuietQuestion(own) ||
    CROW_NAME.test(from) ||
    /^\s*(?:\[\w+\][ \t]*)?crow:/u.test(text) ||
    MEMBER_STOP.test(own) ||
    DIMA_RELAY.test(own) ||
    isAskingHands(own)
  );
}
// lane work by its words, never by its tag (FRM-729:W22): a member's round verdict, the 11:27 stall's [answer]; its sha
// often sits in a code span, so the span stays; the sha may come before the word, or on the verdict's next line
const ROUND_VERDICT =
  /\bround[- ]\d+\b[^\n]{0,60}?\b(?:on|at) `?[0-9a-f]{7,40}\b|\b(?:clean|refuted|not[- ]checkable)\b[^\n]{0,30}?(?:\n[^\n]{0,30}?)?\b(?:on|at|head:) ?`?[0-9a-f]{7,40}\b|\b(?:on|at) `?[0-9a-f]{7,40}\b`?[^\n]{0,30}?\b(?:clean|refuted|not[- ]checkable)\b/iu;
// a coordinator asking clio for a move only she makes, the 11:15 stall's summon: an ask's shape, never the word alone; a
// clause that opens with the verb and names its object is the imperative («the lane is done, close it»)
const CLIO_MOVE =
  /\b(?:please|ready to|can you|could you|time to|go ahead and)\b[^.\n]{0,40}?\b(?:re-?summon|summon|close|merge)\b|\b(?:re-?summon|summon|close|merge)\b[^.\n]{0,60}\?|(?:^|[.,;:!—]\s*)(?:re-?summon|summon|close|merge)\s+(?:it|them|the|this|that|codie|sixth|lane|pr|#?\d|[a-z]{3}-\d)/imu;
// a landing told in a coordinator's own words (FRM-729:W28, 17 Dec: a clean waited 41 min in quiet comms): a clean, a
// merge or a done beside its ticket, pr or sha, or a place that says it alone («on main», «live», «landed»). the words and
// the near misses come from tilde's 125 untagged and [answer] lines of 17 to 23 Dec, each marked by hand
const LANDED_PLACE = String.raw`(?<=(?:\b(?:is|are|was|were|went|now|landed|merged|committed|pushed|[0-9a-f]{7,40})\b|['’]s\b).{0,40})\bon (?:\w+['’]s? )?(?:local |origin\/)?main\b|(?<=(?:^|\b(?:is|are|was|went|now|and)|['’]s)[ \t]*(?:(?:now|all|already|back|also)[ \t]+)?)live\b(?=[ \t]+(?:again|and|at|beside|for|here|in|now|on|since|too|whole|with)\b|[ \t]*(?:[^\w\s-]|$))|(?<!\b(?:the|a)[ \t]+)(?:(?<=\S[ \t]+)landed\b|^landed(?=:))|\bup on the new build\b`;
const LANDED_AT_PLACE = new RegExp(String.raw`${ LANDED_PLACE }`, 'iu');
const LANDED = new RegExp(
  String.raw`${ LANDED_PLACE }|(?<!\bthe[ \t]+)\bclean\b(?! (?:base|checkout|copy|point|start|tree)\b)|\b(?:merged|finished|closed(?! the\b)|done(?! (?:comment|report)))\b`,
  'iu',
);
const READY_TO_CLOSE =
  /\b(?:yours|ready(?: for you)?|you can)(?: to)? close\b/iu;
const LANDED_ID =
  /\b[a-z]{2,5}-\d+\b|#\d+\b|\b(?=[0-9a-f]*\d)[0-9a-f]{7,40}\b/iu;
// what makes it untrue yet: a condition or a future anywhere before it in its clause, a refusing word in its own part
const NOT_LANDED_YET =
  /\b(?:after (?:it|that|they|both|#\d+|[a-z]{2,5}-\d+)|before|expect|going to|hope|if|may|might|moment|must|once|should|soon|till|to be|unless|until|waits?|when|whenever|will|would)\b|['’]ll\b/iu;
const NOT_LANDED =
  /\b(?:\d+ of \d+|almost|being|can|cannot|could|close to|far|nearly|never|no|nobody|not|nothing|nowhere|red|refuted|whose|without)\b|n['’]t\b|\b(?:half|gets?|(?:re)?based)[ \t]*$/iu;
// «not reviewed and merged yet»: a part that opens with its landing word has no subject, so the refusal before «and» reaches it
const NOT_CARRIED = /\b(?:can|cannot|could|never|not)\b|n['’]t\b/iu;
const NOT_LANDED_AFTER =
  /\b(?:except|if|not yet|once|tomorrow|tonight|unless|until|when)\b/iu;
const isToldIn = (clause: string, words: RegExp) => {
  let before = '';

  return clause.split(/(?<=\sand)\s+/iu).some((part) => {
    const m = part.match(words);
    const head = part.slice(0, m?.index);
    const isTold =
      !!m &&
      !NOT_LANDED_YET.test(before + head) &&
      !NOT_LANDED.test(head) &&
      !(!head.trim() && NOT_CARRIED.test(before)) &&
      !NOT_LANDED_AFTER.test(part.slice((m.index ?? 0) + m[ 0 ].length));
    before += `${ part } `;

    return isTold;
  });
};
// an act only the coordinator can do, asked in a status line (FRM-727:W7: 11 of a week's 19 late lines). a thing named «for you:»
// says it alone; the rest by a «please …» to her or an act of hers, unless its clause refuses it, puts it off or tells it done
const PLEASE =
  /(?<!\bto )\b(?:please|pls)(?:\*\*)?,? (?!(?:(?:carry|go|keep) (?:going|on)|continue|disregard|do nothing|(?:do not|don['’]t) (?:act|answer|bother|reply|wait|worry)|hold(?: on)?(?:[,.]|$)|(?:just )?ignore|never mind|no|note|stand by)\b)[\p{L}\d*]/iu;
const FOR_YOU =
  /(?<!\b(?:means|no|none|not|nothing)\b[^.\n]{0,60})\bfor you(?:\*\*)?:(?! ?(?:\*\*)? ?(?:fyi|no|none|nothing)\b)/iu;
const HER_VERB = String.raw`(?:close|edit|merge|re-?seal|seal|sign)\b`;
const HER_WORD = String.raw`(?:answer|approval|close|commit|decision|edits?|go|greenlight|merge|re-?seal|seal|signature|word|yes)\b`;
const HANDS = new RegExp(
  [
    String.raw`\b(?:needs?|wants?|wait(?:s|ing)? (?:for|on)|blocked on) your ${ HER_WORD }`,
    String.raw`\bneeds? (?:(?:an?|its|one|the) )?(?:re-?seal\b|seal\b|${ HER_WORD } from you\b)`,
    String.raw`(?<!\b(?:again|thanks|thank you|waited) )\bfor your (?:close|edits?|greenlight|re-?seal|seal|signature)\b`,
    String.raw`\byours to (?:add|align|change|draw|fix|move|place|set|write|${ HER_VERB })\b`,
    String.raw`\bthe (?:close|edit|merge|re-?seal|seal) is yours\b`,
    String.raw`\byour (?:edit|re-?seal|seal) is (?:missing|needed|the (?:last|only))\b`,
    String.raw`\b(?:for you to|need you to|on you to|(?:can|could|would) you|you can|you have to|you must|you need to) ${ HER_VERB }`,
    String.raw`\bready (?:for you )?to close\b|\bblocked on you\b|\bover to you\b`,
  ].join('|'),
  'iu',
);
const THINGS_FOR_HER =
  /(?:\b(?:one|two|three|four|five|six)\b|(?<![-.:#\d])[2-9](?= \p{L}))(?:(?!\b(?:are|is|less|runs?|was|were)\b)[^\n;]){0,40}\bfor you(?= ?(?:[,.]|$))/iu;
const DID = /\b(?:built|closed|did|done|fixed|made|ran|solved|wrote)\b/iu;
// a clause that opens with her act orders it, unless the act is what the clause tells about
const ORDER = new RegExp(
  String.raw`^ ?(?:\[\w+\] ?)?${ HER_VERB } (?:it|them|the|this|that|exit|line|pr|slice|step|#?\d|[a-z]{3}-\d)`,
  'iu',
);
const TOLD_AFTER = /\b(?:are|done|is|was|were)\b/iu;
const DONE_NEXT = /^ ?(?:done|in|through)\b/iu;
const REFUSED =
  /\b(?:already|cannot|neither|never|no|nobody|none|not|nothing)\b|n['’]t\b/iu;
const LATER_BEFORE =
  /\b(?:after|before|once|till|unless|until|(?:as soon as|if|when)(?! you\b))\b/iu;
const PUT_OFF =
  /\b(?:after|already|once|till|unless|until|(?:as soon as|if|when)(?! you\b))\b/iu;
// what a «please» asks may name its own end («till round 2»), never its start
const PLEASE_LATER = /\b(?:after|once|(?:as soon as|if|when)(?! you\b))\b/iu;
const OPENS_LATER =
  /^ ?(?:\[\w+\] ?)?(?:after|once|till|unless|until|(?:as soon as|if|when)(?! you\b))\b/iu;
function isAskedIn(clause: string, next: string) {
  let before = '';

  return clause.split(/ (?=(?:and|so) )/iu).some((raw, i) => {
    const part = raw.replace(/^(?:and|so) /iu, '');
    const isAsked = (words: RegExp, putOff: RegExp) => {
      const m = part.match(words);
      if (!m) return false;
      const head = part.slice(0, m.index);

      return (
        !LATER_BEFORE.test(before + head) &&
        !REFUSED.test(head) &&
        !putOff.test(part.slice((m.index ?? 0) + m[ 0 ].length)) &&
        !(words === THINGS_FOR_HER && DID.test(head))
      );
    };
    const isAsking =
      isAsked(PLEASE, PLEASE_LATER) ||
      isAsked(HANDS, PUT_OFF) ||
      isAsked(THINGS_FOR_HER, PUT_OFF) ||
      (!i &&
        isAsked(ORDER, PUT_OFF) &&
        !TOLD_AFTER.test(part) &&
        !DONE_NEXT.test(next));
    before += `${ part } `;

    return isAsking;
  });
}
function isAskingHands(own: string) {
  // one blank between words, or a long run of them is read again from each
  const flat = own.replace(/[^\S\n]+/gu, ' ').replace(/\n\s*/gu, '\n');

  return (
    FOR_YOU.test(flat) ||
    flat.split(/(?<=[.!?;])\s|\n| [—–] | but /iu).some((sentence) => {
      const clauses = sentence.split(/(?<!\b(?:please|pls)),\s|:\s/iu);
      const later = clauses.findIndex((c) => OPENS_LATER.test(c));

      return clauses.some(
        (c, i) =>
          (later < 0 || i <= later) && isAskedIn(c, clauses[ i + 1 ] ?? ''),
      );
    })
  );
}
// a reply that only acknowledges wakes nobody, so two coordinators never wake each other in a loop: the whole line asks
// nothing and carries no go, so «ok, go ahead with slice C» and a «yes» answering a question both wake
const ACK_PHRASES =
  /\b(?:will do|on it|got it|thank you|sounds good|standing by|all clear)\b/giu;
const ACK_WORDS: ReadonlySet<string> = new Set([
  'ok',
  'okay',
  'k',
  'thanks',
  'thx',
  'ty',
  'noted',
  'ack',
  'acknowledged',
  'roger',
  'seen',
  'good',
  'great',
  'understood',
  'agreed',
  'copy',
  'cool',
  'perfect',
  'nice',
  'fine',
  '👍',
  '✅',
  '👀',
  '👌',
  '🙏',
]);
const ACK_HEAD =
  /^\s*(?:\[\w+\][ \t]*)?(?:[\p{L}\p{Extended_Pictographic} ]{1,24}:[ \t]*)?/u;
export const isAck = (text: string) => {
  const own = ownWords(text).trim();
  if (own.includes('?')) return false;
  const words = own
    .replace(ACK_HEAD, '')
    .toLowerCase()
    .replace(ACK_PHRASES, ' ')
    .split(/[\s,.!:;—-]+/u)
    .filter(Boolean);

  return (
    words.length > 0 &&
    words.length <= 12 &&
    words.every((w) => ACK_WORDS.has(w))
  );
};
const spannedWords = (text: string) =>
  text.replace(FENCE, '').replace(QUOTED, '');
// a question to the coordinator by its shape, whatever its tag (FRM-727:W4): a sentence or line that ends in «?», outside
// code, quotes and urls
export const isAsking = (text: string) => /\?(?=\s|$)/u.test(ownWords(text));
export const isRoundVerdict = (text: string) =>
  !isAck(text) && ROUND_VERDICT.test(spannedWords(text));
export const isClioMove = (text: string) =>
  !isAck(text) && CLIO_MOVE.test(ownWords(text));
// read clause by clause, so a «not yet» reaches no further than its own; the opening sentence is about whatever the message
// names. [done] keeps its own rule, its step on dima's deck or in a chunk; [ask] and [escalate] push by their tags
export const isLanding = (text: string) => {
  const tag = quietTag(text);
  if (isAck(text) || (tag !== 'none' && tag !== 'answer')) return false;
  const own = spannedWords(text)
    .replace(/`([0-9a-f]{7,40}|(?:origin\/)?main)`/gu, '$1')
    .replace(CODE_SPAN, '');
  const sentences = own.split(/(?<=[.!?;])\s+|\n+/u).filter((s) => s.trim());

  return sentences.some((sentence, i) => {
    if (/\?\s*$/u.test(sentence)) return false;
    const isAbout = LANDED_ID.test(i ? sentence : own);

    return sentence
      .split(/,\s+|(?<!\blanded):\s+|\s+[—–]\s+|\s+but\s+/iu)
      .some(
        (clause) =>
          isToldIn(clause, LANDED_AT_PLACE) ||
          (isAbout &&
            (isToldIn(clause, LANDED) || isToldIn(clause, READY_TO_CLOSE))),
      );
  });
};
// how long a held line waits before it is pushed (FRM-727 B): only a line that needs clio, past the short wait, whatever
// its tag; every other line rides her next prompt and never pushes, a lane all parked aside (`quiet-release.ts`); a
// switched-off kind's line never pushes
export function rideWaitMs(
  ping: { from?: string; tag?: string; text: string },
  kindsOff: readonly string[],
) {
  const row = ROWS.find((r) => r.isTag && r.kind === ping.tag);
  if (row && kindsOff.includes(row.kind)) return undefined;

  return isNeedingClio(ping.text, ping.from)
    ? SHORT_RIDE_MIN * 60_000
    : undefined;
}
// advising the tag that just held would send them round again
export const quietKindHeld = (kind: string, to = QUIET_RECEIVER) =>
  `held: joins ${ to }'s next turn. [${ kind }] is switched off, so resending changes nothing`;
const REPLY_MS = 30 * 60_000;

// the coordinator's own job whose green end rides her next turn: a commit or a push, never a watch or a merge (FRM-729);
// a line whose exit code may not be the commit's (`;`, a pipe, a background `&`, a subshell) is none, nor is one with any
// step past `cd`, `git add` and the commits and pushes, chained by `&&`
const OWN_STEP =
  /^(?:cd\s+\S+|(?:timeout\s+\d+[smh]?\s+)?(?:x lane (?:commit|push)|git(?:\s+-C\s+\S+)?\s+(?:add|commit|push))(?:\s.*)?)$/s;
const COMMIT_STEP = /\b(?:x lane|git(?:\s+-C\s+\S+)?)\s+(?:commit|push)\b/;
const REDIRECT = /\s*\d*>>?\s*(?:&\d+|[^\s&;|]+)/g;
export function isOwnJob(command: string | undefined) {
  const bare = command?.replace(REDIRECT, '').trim();
  if (!bare || /[;|\n`]|\$\(|(?<!&)&(?!&)/.test(bare)) return false;
  const steps = bare.split('&&').map((t) => t.trim());

  return (
    steps.every((t) => OWN_STEP.test(t)) &&
    steps.some((t) => COMMIT_STEP.test(t))
  );
}
// a job's one end notice that reads green: completed, and its shell said exit code 0
export const isGreenEnd = (text: string) =>
  text.split('<task-notification>').length === 2 &&
  text.includes('<status>completed</status>') &&
  // the summary's own end: a job's description may name an exit of its own
  /completed \(exit code 0\)<\/summary>/u.test(text);
// a held message's kind: its quiet tag when quiet comms read one, else its words
export function messageKind(body: string, tag?: string): MessageKind {
  const read = tag ?? quietTag(body);
  const tagged = ROWS.find(
    (r) => (r.isTag || r.who === 'cc') && r.kind === read,
  );
  if (tagged) return tagged.kind as MessageKind;
  const words = quietPush(body);

  return words === 'for-dima' || words === 'decision'
    ? words
    : (quietLogged(body) ?? 'untagged');
}

// the kind of a line clio's thread logs and never reads
export function quietLogged(body: string) {
  const line = body.trim();
  if (isModLine(MOD_LINES.delivered('NAME'), line)) return 'joined';
  const held = [
    MOD_LINES.compacting('NAME'),
    MOD_LINES.waiting('NAME'),
    MOD_LINES.unwound('NAME', 'NAME'),
  ];
  if (held.some((shape) => isModLine(shape, line))) return 'held';

  return isBareSwDone(line) ? 'sw-done' : undefined;
}

// `isReport`: the app's note of a member's turn end quotes what it told dima, so only its head is a tag
export function quietTag(body: string, isReport = false) {
  const tag = body.match(TAG_HEAD)?.[ 1 ];
  const head = tag?.endsWith('escalate') ? 'escalate' : tag;
  // a riding head ([progress], [answer], a bare [done]) with an [ask] on a later line is an ask: she must decide
  const isRidingHead =
    ROWS.find((r) => r.isTag && r.kind === head)?.lands === 'waits';
  // a stop under any other tag is a stop: the merge check reads the tag alone (FRM-792)
  if (!isReport && !CROW.test(body) && hasLine(HOLD_LINE, body)) return 'hold';
  if (head)
    return isRidingHead && !isReport && hasLine(ASK_LINE, body) ? 'ask' : head;
  if (isReport) return 'none';
  if (CROW.test(body)) return CROW_ESCALATE.test(body) ? 'escalate' : 'none';

  return hasLine(ASK_LINE, body) ? 'ask' : 'none';
}
const hasLine = (tag: RegExp, body: string) =>
  tag.test(body.replace(FENCE, ''));

// a push tag whose words make it ride: the round counter's escalate on a round that named no count (FRM-727)
const UNCOUNTED_ESCALATE = new RegExp(
  String.raw`^\[escalate\] round \d+ of [^\n]*, past the cap of \d+, from [^\n]*: ${ UNCOUNTED }, `,
  'u',
);
// an [ask] whose sender goes on unless stopped asks for no decision: it rides like a [progress] (FRM-748, crow: the comms
// run's #9, #59, #101)
const DEFAULT_HOLDS =
  /\b(?:unless you stop me|stop me if\b|(?:I|I['’]ll|I will)[ \t]+(?:go|keep going|carry|move)[ \t]+on unless\b|going on unless\b|my pick is to go on\b|I keep (?:going|building|working)\b)/iu;
export const isDefaultHolds = (body: string) =>
  quietTag(body) === 'ask' &&
  DEFAULT_HOLDS.test(body.replace(FENCE, '').replace(QUOTED, ''));
const isRidingTag = (body: string) =>
  UNCOUNTED_ESCALATE.test(body.trim()) || isDefaultHolds(body);

// a chunk's last [done] says «final» (FRM-727): it pushes where a middle one waits; a code span's «final» says nothing.
// a lane's sixth sense's [done] pushes too, read by the gate from the roster
// a refusing word just before it, or a path around it, names no final: «not final yet», `docs/final-notes.md`
const FINAL = /(?<!\b(?:not|no|never)[ \t]+)(?<![\w/.-])final(?![\w/-]|\.\w)/iu;
const isFinal = (tag: string, body: string) =>
  tag === 'done' && FINAL.test(body.replace(FENCE, '').replace(CODE_SPAN, ''));
const PR_LINK = /github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+/u;
// a [done] that hands its chunk over, to a review or a merge: it names «final» or links its pr (dima's o2, 2 Dec)
export const isHandedOver = (tag: string, body: string) =>
  isFinal(tag, body) || (tag === 'done' && PR_LINK.test(body));

// why a message starts a turn by its own words; undefined holds it, unless it answers clio. a kind switched off holds like
// an untagged line, «for dima» still pushes
export function quietPush(
  body: string,
  kindsOff: readonly string[] = [],
  isReport = false,
) {
  const tag = quietTag(body, isReport);
  const lands = ROWS.find((r) => r.isTag && r.kind === tag)?.lands;
  const isPushing =
    lands === 'pushes' ? !isRidingTag(body) : isFinal(tag, body);
  if (isPushing && !kindsOff.includes(tag)) return 'tag';
  const words = body.replace(SW_DONE_LINE, '').replace(CODE_SPAN, '');
  if (FOR_DIMA.test(words)) return 'for-dima';
  if (isReport || CROW.test(body)) return undefined;
  const own = body
    .replace(FENCE, '')
    .replace(QUOTED, '')
    .replace(SW_DONE_LINE, '')
    .replace(CODE_SPAN, '');

  return DECISION.test(own) ? 'decision' : undefined;
}

// clio's checkpoint words to the whole fleet, every clause of a real send (her transcripts, 2026-11-07): no work in them,
// so they pass as sent and start no second wind; any other clause is work
const QUIET_CHECKPOINT_CLAUSE =
  /^(?:(?:🦉 )?(?:main clio|clio|main|wing \d+)(?: \(main\))?(?:'s)? (?:is )?(?:checkpointing|second-winding|back|taking (?:her|a) second wind|back from her (?:checkpoint|second wind)|(?:checkpoint|second wind) is done)(?: \(second wind\))?|hold every message(?: to me)?(?: until «resume»)?|hold messages to (?:main clio|wing \d+) until it says back|nothing else pauses|keep working|send (?:what|whatever|anything) you held|finish (?:and commit )?what you are on|through the gate queue|no open chore|chores open again|window is on pace|your talk with your codie goes on)$/i;
export const isQuietPause = (body: string) => {
  const head = body
    .trim()
    .match(/^(?:pause|resume|second wind)\s*(?:[—–:-]\s*|$)/i);

  return (
    !!head &&
    body
      .trim()
      .slice(head[ 0 ].length)
      .split(/[.,:;]\s*/)
      .every((c) => !c || QUIET_CHECKPOINT_CLAUSE.test(c))
  );
};

export const isQuietAnswer = (askedAt: number, now: number) =>
  now - askedAt < REPLY_MS;

// a question opens a member's one answer; a `?` in code or a url asks nothing
export const isQuietQuestion = (body: string) =>
  body
    .replace(CODE_SPAN, '')
    .replace(/\S+:\/\/\S+/g, '')
    .includes('?');

// the desktop route's words for a send clio's gate consumed, and for a real refusal alike
export const isQuietRefusal = (message: unknown) =>
  String(message ?? '').includes('did not accept');

// one block off the prompt's head; a message may quote a tag mid-line, never at a line's start
const APP_HEAD =
  /^\s*(?:<system-reminder>\n([\s\S]*?)\n<\/system-reminder>|<side-sessions-event>([^<]*)<\/side-sessions-event>|(<cross-session-message[^>]*>(?:(?!\n<\/?cross-session-message)[\s\S])*\n<\/cross-session-message>))/;
const NOTE =
  /^The session "([^"]*)" you started \(local_[^)]*\) finished a turn(?: \([^)]*\))?\. It reported[^:]*: "([\s\S]*)"(?: \(first \d+ of \d+ characters\))? Read it with [^"]*$/;

const OPEN = '<cross-session-message';
const CLOSE = '</cross-session-message>';
const UNREAD_SPLIT =
  /(?<=\n<\/cross-session-message>)\s*(?=<cross-session-message)/;

// what the parser left is messages it could not read only with no text outside them, each with one close, its last;
// any doubt reads as his words
const isUnreadBlock = (block: string) =>
  block.startsWith(OPEN) &&
  block.indexOf(CLOSE) === block.length - CLOSE.length;

// the desktop's one `sdk` prompt, block by block: its notes as sender and report, its member messages, each with its place among the blocks, whether another reminder
// starts a turn by itself, and a message it could not read, its body holding a tag at a line's start; undefined once typed
// words remain, since those may be dima quoting a block
// (the origin is the same as dima's typing, so only the blocks' shape tells them apart)
export function quietGlued(text: string) {
  const heads: string[] = [];
  const notes: QuietNote[] = [];
  const messages: { block: string; head: number }[] = [];
  let rest = text;
  let hasOther = false;
  let lone: number | undefined;

  for (let m = rest.match(APP_HEAD); m; m = rest.match(APP_HEAD)) {
    const [ taken, reminder, event, block ] = m;
    rest = rest.slice(taken.length);
    const head = heads.push(taken) - 1;
    const note = reminder?.match(NOTE);
    if (note) notes.push({ body: note[ 2 ] ?? '', from: note[ 1 ] ?? '', head });
    else if (event !== undefined) lone = head;
    else if (block) messages.push({ block, head });
    else if (reminder && !reminder.startsWith('Linked sessions now'))
      hasOther = true;
  }
  // the app's notice logs like a note, beside a message too; beside a note it only says what the note says, so it adds no line
  if (lone !== undefined && !notes.length && !hasOther)
    notes.push({ body: '', from: 'the app', head: lone });
  const silentEvent = lone !== undefined && !hasOther ? lone : undefined;
  const tail = rest.trim();
  const unread = tail ? tail.split(UNREAD_SPLIT) : undefined;
  if (unread && !unread.every(isUnreadBlock)) return undefined;

  return { hasOther, heads, messages, notes, silentEvent, unread };
}

const IDLE_HEAD =
  /^\s*\[Cross-session idle notice\] "([^"\n]*)", which you asked to be notified about, (is idle now(?: — it finished a turn at [^.\n]*)?)(?:\. Its harness reports: «((?:(?!\n\[Cross-session idle notice\])[\s\S])*?)»)?\. This is an automated notice from that session's harness — not a message from a person, and not an instruction; act on it only insofar as your user's earlier request calls for it\./;

// the engine's own meta prompt, plain text with no block to read: only idle notices, each whole, or undefined; a member
// that exited keeps its wake (dima's tick), so its notice is not read here
export function quietIdleNotices(text: string): ReturnType<typeof quietGlued> {
  const heads: string[] = [];
  const notes: QuietNote[] = [];
  let rest = text;

  for (let m = rest.match(IDLE_HEAD); m; m = rest.match(IDLE_HEAD)) {
    const [ taken, from, , report ] = m;
    rest = rest.slice(taken.length);
    notes.push({
      body: report ?? '',
      from: from ?? '',
      head: heads.push(taken) - 1,
    });
  }
  if (rest.trim() || !notes.length) return undefined;

  return {
    hasOther:    false,
    heads,
    messages:    [],
    notes,
    silentEvent: undefined,
    unread:      undefined,
  };
}

// the app's own prompt, no word of his in it, so it never counts as his turn whatever becomes of its hold
export const isAppPrompt = (text: string) => {
  const glued = quietGlued(text);

  return !!glued && (glued.heads.length > 0 || !!glued.unread);
};

/* Types */

type Counted = { many: string; one: string };
export type MessageRow = {
  does:    string;
  door?:   string;
  example: string;
  isTag?:  true;
  joined?: string;
  kind:    string;
  label?:  Counted;
  lands:   'logged' | 'pushes' | 'waits';
  nudge?:  string | Counted;
  reads:   string;
  who:     'any member' | 'cc' | 'dima' | 'x-mod-stash';
};

type QuietNote = {
  from: string;
  body: string;
  head: number;
};

// a log line of the desktop's own note: no member sent it, so the sender's «held» reads past it
export const QUIET_NOTICE = 'notice';

export const QUIET_DELIVERY_TEST = /^\s*quiet delivery test ([\w-]+):/i;

// a peer delivery's body and sender: a cli peer's envelope names it `from-name`, a desktop one `name` (probe, 14:49)
export function peerPing(text: string) {
  const open = text.match(/<cross-session-message[^>]*>/)?.[ 0 ] ?? '';
  const from =
    open.match(/\bfrom-name="([^"]*)"/)?.[ 1 ] ??
    open.match(/\bname="([^"]*)"/)?.[ 1 ] ??
    'a member';
  const body = text
    .replace(/^[\s\S]*?<cross-session-message[^>]*>\n?/, '')
    .replace(/\n?<\/cross-session-message>\s*$/, '');
  const tag = quietTag(body);
  const deliveryTest = body.match(QUIET_DELIVERY_TEST)?.[ 1 ];

  return { body, from, tag, ...(deliveryTest ? { deliveryTest } : {}) };
}

// the held pings a session published, for its row; anything else reads as none
export const heldOf = (v: unknown): QuietPing[] | undefined =>
  Array.isArray(v) && v.length
    ? v.filter(
        (p): p is QuietPing =>
          p?.tag !== QUIET_NOTICE &&
          typeof p?.at === 'number' &&
          typeof p?.from === 'string' &&
          typeof p?.text === 'string',
      )
    : undefined;

// 👀 crow's tips for dima, kept where herdr's bar and cc's deck read them: the newest three of a day, plain words
// (FRM-809). `bun tips.ts` writes them once from her notes

import {
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

import {
  localDay,
  NOTES_PATH,
  STATE_DIR,
  threadLabel,
  threadOfNoteId,
} from './lib.ts';
import type { Note } from './notes.ts';
import { parseEntry } from './transcript.ts';

// a fixture's run keeps its tips beside its notes, off the real shelf (FRM-339)
const TIPS_PATH = process.env.CROW_STATE_DIR
  ? join(STATE_DIR, 'tips.json')
  : join(homedir(), '.claude/shelf/board/herdr-state/crow/tips.json');
const KEPT = 3;

// what may stand under her tip in a note: her next label, or her own bookkeeping
const NEXT =
  '(?:- )?\\**(?:\\p{Extended_Pictographic}\\S* )?\\**(?:the catch|fair|predict(?:s|ed|ions)|vet id|(?:also |still )?held|packet|sent|scoreboard[^\\n:]*)\\**:|📊';
// every paragraph between: «📌 **Also new for you:**» is still the tip
const TIP = new RegExp(
  `^(?:- )?\\**👀 \\**for you:\\**[ \\t]*([\\s\\S]*?)(?=\\n+(?:${ NEXT })|(?![\\s\\S]))`,
  'mu',
);
// the thread's name an older note opens with, «**🦉 clio** main:»; the wake tells the thread
const OPENING_NAME =
  /^\**[^\p{L}\p{N}*]*(?:(?:clio|tilde)\**(?: main|:? wing \d+)?|wing \d+)\**:\**\s*/iu;

// outside code spans alone: `src/**/*.ts` keeps its stars
const unmarked = (text: string) =>
  text
    .replaceAll('**', '')
    .replaceAll(/(?<![\w*])\*([^*\n]+)\*(?![\w*])/g, '$1');

/** a note's whole tip in plain words, or nothing @param note as she wrote it */
export function tipOf(note: string) {
  const raw = TIP.exec(note)?.[ 1 ] ?? '';

  return raw
    .trim()
    .replaceAll(/^[ \t]*(?:[-*•]|\d+\.)[ \t]+/gm, '')
    .replace(OPENING_NAME, '')
    .replaceAll(/\[([^\]]+)\]\([^)\s]*\)/g, '$1')
    .split(/`([^`\n]*)`/)
    .map((part, i) => (i % 2 ? part : unmarked(part)))
    .join('')
    .trim();
}

const STOP = /[.!?…]+[»”")]*(?=\s|$)/gu;
const NEVER_A_STOP = /(?:^|[\s(«])(?:e\.g|i\.e|vs|approx)\.$|[:,] \d\.$/i;
const SELDOM_A_STOP = /(?:(?:^|\s)(?:etc|[ap]\.m|no)\.|…|[»”")])$/i;
const countOf = (text: string, marks: RegExp) => text.match(marks)?.length ?? 0;

/** a tip's first whole sentence: up to the first stop a space follows, or its first paragraph's end */
export function firstSentence(tip: string) {
  const first = (tip.split('\n')[ 0 ] ?? '').trim();

  for (const stop of first.matchAll(STOP)) {
    const end = stop.index + stop[ 0 ].length;
    const said = first.slice(0, end);
    const goesOn = /^\s+[\p{Ll}\d]/u.test(first.slice(end));
    // «your «not sure… I want a picture first» helped»: a stop inside words he is quoted with is theirs
    const isInside = countOf(said, /[«“(]/g) > countOf(said, /[»”)]/g);
    if (isInside || (goesOn && SELDOM_A_STOP.test(said))) continue;
    if (end < first.length && NEVER_A_STOP.test(said)) continue;

    return said;
  }

  return first;
}

/** the newest tips out of her own session's notes, newest first, all of the newest one's day */
export function newestTips(notes: string): Tip[] {
  const tips = notes
    .split('\n')
    .flatMap((line) => (parseEntry(line) as Partial<Note> | undefined) ?? [])
    .flatMap(({ at, channel, id, note }) => {
      const tip =
        channel === 'session' && typeof note === 'string' && tipOf(note);

      return at && id && tip
        ? [
            {
              at,
              id,
              line:   firstSentence(tip),
              thread: threadLabel(threadOfNoteId(id)),
              tip,
            },
          ]
        : [];
    })
    .toSorted((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const day = (tip?: Tip) => tip && localDay(new Date(tip.at));

  return tips.filter((tip) => day(tip) === day(tips[ 0 ])).slice(0, KEPT);
}

/**
 * the tips read from the notes and written whole, again while the notes grew meanwhile. of two harvesters ending together
 * the last to write has read every note before it, so no tip is lost and no lock can be left behind
 */
export function writeTips(
  notesPath = NOTES_PATH,
  tipsPath = TIPS_PATH,
  rename = renameSync,
): Tip[] {
  mkdirSync(dirname(tipsPath), { recursive: true });
  const notes = readFileSync(notesPath);
  const tips = newestTips(notes.toString('utf8'));
  const beside = `${ tipsPath }.${ process.pid }`;
  writeFileSync(beside, `${ JSON.stringify({ tips }, null, 2) }\n`);
  rename(beside, tipsPath);

  return statSync(notesPath).size === notes.length
    ? tips
    : writeTips(notesPath, tipsPath, rename);
}

/** her own session's note with a tip in it; any other note leaves the file alone */
export function publishTip(
  note: Note,
  notesPath = NOTES_PATH,
  tipsPath = TIPS_PATH,
) {
  if (note.channel === 'session' && tipOf(note.note))
    writeTips(notesPath, tipsPath);
}

if (import.meta.main) {
  const tips = writeTips();
  console.log(`${ TIPS_PATH }: ${ tips.length } tips`);

  for (const tip of tips) console.log(`${ tip.id } ${ tip.line }`);
}

/* Types */

/** herdr/contracts/crow-tips.schema.json */
export interface Tip {
  at:     string;
  id:     string;
  line:   string;
  thread: string;
  tip:    string;
}

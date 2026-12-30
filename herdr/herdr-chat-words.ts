// his words the chat holds and no thread has yet, copied before a land restarts the chat and looked for after it: with no
// copy there is no restart (FRM-723)
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** the chat's own store files, by name: one per place it stands in */
type Stores = Record<string, Record<string, string>>;

const MARKS = 'joins:marks';
/** what still waits to reach a thread, and lives in the store alone */
const UNSENT_KEYS = [
  'draft:',
  MARKS,
  'joins:waiting-words',
  // handed to a turn that may end before it has them
  'back:taken',
  'sends:going',
];
const NOTES = 'notes:';
const UNSENT_NOTES = [ 'draft', 'waiting', 'taken', 'sending' ];

const FEW_LETTERS = 12;
/** where a text stood that was found already */
const TAKEN = '\0';

/** the chat's stores as they are now; throws when there is none or one does not read, so nothing is taken for «no words» */
export function readChatStores(dir: string): Stores {
  const names = readdirSync(dir).filter((name) =>
    /^store(-\w+)?\.json$/.test(name),
  );
  if (!names.length) throw new Error(`no store of the chat in ${ dir }`);

  return Object.fromEntries(
    names.map((name) => {
      const store: unknown = JSON.parse(readFileSync(join(dir, name), 'utf8'));
      if (typeof store !== 'object' || !store || Array.isArray(store))
        throw new Error(`${ name } is no store`);

      return [ name, store as Record<string, string> ];
    }),
  );
}

/** the entries that hold unsent words, a thread's notes cut to those it has not */
export function unsentIn(stores: Stores): Stores {
  return Object.fromEntries(
    Object.entries(stores).map(([ name, store ]) => [
      name,
      Object.fromEntries(
        Object.entries(store).flatMap(([ key, value ]) => {
          if (UNSENT_KEYS.some((start) => key.startsWith(start)))
            return [[ key, value ]];
          if (!key.startsWith(NOTES)) return [];
          const notes = recordsIn(value);
          // one that does not read is copied as it stands
          if (!notes) return [[ key, value ]];
          const unsent = notes.filter(({ state }) =>
            UNSENT_NOTES.includes(String(state)),
          );

          return unsent.length ? [[ key, JSON.stringify(unsent) ]] : [];
        }),
      ),
    ]),
  );
}

/** the copy on disk, read back; throws when it does not hold what was read */
export function keepUnsent(unsent: Stores, dir: string, at: Date) {
  const path = join(dir, `${ at.toISOString().replaceAll(':', '-') }.json`);
  const text = JSON.stringify(unsent, null, 2);
  mkdirSync(dir, { recursive: true });
  // his private words
  writeFileSync(path, text, { mode: 0o600 });
  if (readFileSync(path, 'utf8') !== text)
    throw new Error(`${ path } does not hold his words`);

  return path;
}

/**
 * his words of before that no unsent text of the same place holds now: one a thread had long ago, or one of another
 * place, does not stand for them, and each text now stands for one of before. words that moved, from the quill into a
 * note or a join, are found; few letters stand in many a text, so they count only as a whole one or a paragraph
 */
export function lostWords(before: Stores, now: Stores): string[] {
  const unsentNow = unsentIn(now);

  return Object.entries(before).flatMap(([ place, store ]) => {
    const left = wordsOfHis(unsentNow[ place ] ?? {}, store);
    // the longest first, so a short one never takes the text a long one stands in
    const wanted = wordsOfHis(store, store).toSorted(
      (a, b) => b.length - a.length,
    );

    return wanted.filter((words) => {
      const whole = left.indexOf(words);
      const at =
        whole < 0
          ? left.findIndex((text) =>
              words.length < FEW_LETTERS
                ? text.split('\n\n').includes(words)
                : text.includes(words),
            )
          : whole;
      if (at < 0) return true;
      left[ at ] = (left[ at ] ?? '').replace(words, () => TAKEN);

      return false;
    });
  });
}

/**
 * a draft whole; a note's text, what any other record says; an entry that does not read, as it stands. words marked to
 * join stand in the quill of before until a turn takes them: they are that one text, and a mark alone holds none of it
 */
function wordsOfHis(
  store: Record<string, string>,
  before: Record<string, string>,
) {
  return Object.entries(store)
    .flatMap(([ key, value ]) => {
      const records = key.startsWith('draft:') ? null : recordsIn(value);
      if (!records) return [ value ];

      return records
        .filter(
          ({ said, thread }) =>
            key !== MARKS || !before[ `draft:${ thread }` ]?.includes(String(said)),
        )
        .map(({ said, text }) => text ?? said);
    })
    .filter((words): words is string => typeof words === 'string')
    .filter((words) => words.trim());
}

function recordsIn(value: string): Record<string, unknown>[] | null {
  try {
    const records: unknown = JSON.parse(value);

    return Array.isArray(records) &&
      records.every((record) => typeof record === 'object' && record)
      ? records
      : null;
  } catch {
    return null;
  }
}

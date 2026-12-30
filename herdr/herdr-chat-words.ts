// his words the chat holds and no thread has yet, copied before a land restarts the chat and looked for after it: with no
// copy there is no restart (FRM-723)
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** the chat's own store files, by name: one per place it stands in */
type Stores = Record<string, Record<string, string>>;

/** what still waits to reach a thread, and lives in the store alone */
const UNSENT_KEYS = [
  'draft:',
  'joins:marks',
  'joins:waiting-words',
  // handed to a turn that may end before it has them
  'back:taken',
  'sends:going',
];
const NOTES = 'notes:';
const UNSENT_NOTES = [ 'draft', 'waiting', 'taken', 'sending' ];

const FEW_LETTERS = 12;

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
 * his words of before that stand nowhere now. words that moved, from the quill into a note or a join, are found; few
 * letters stand in many a text, so they count only as a whole one
 */
export function lostWords(before: Stores, now: Stores): string[] {
  const all = wordsOfHis(now);

  return wordsOfHis(before).filter(
    (words) =>
      !all.some(
        (text) =>
          text === words ||
          (words.length >= FEW_LETTERS && text.includes(words)),
      ),
  );
}

/** a draft whole; of a record, the fields he wrote */
function wordsOfHis(stores: Stores) {
  return Object.values(stores)
    .flatMap(Object.entries<string>)
    .flatMap(([ key, value ]) => {
      if (key.startsWith('draft:')) return [ value ];
      if (![ ...UNSENT_KEYS, NOTES ].some((start) => key.startsWith(start)))
        return [];

      return (recordsIn(value) ?? []).flatMap(({ said, text }) => [
        text,
        // a note keeps each line written for it
        ...(Array.isArray(said) ? said.map((line) => line?.text) : [ said ]),
      ]);
    })
    .filter((words): words is string => typeof words === 'string')
    .filter((words) => words.trim());
}

function recordsIn(value: string): Record<string, unknown>[] | null {
  try {
    const records: unknown = JSON.parse(value);

    return Array.isArray(records)
      ? records.filter((record) => typeof record === 'object' && record)
      : null;
  } catch {
    return null;
  }
}

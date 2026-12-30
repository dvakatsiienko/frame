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
  'sends:going',
];
const NOTES = 'notes:';
const UNSENT_NOTES = [ 'draft', 'waiting', 'sending' ];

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
          const notes = (JSON.parse(value) as { state: string }[]).filter(
            ({ state }) => UNSENT_NOTES.includes(state),
          );

          return notes.length ? [[ key, JSON.stringify(notes) ]] : [];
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

/** his words of before that stand nowhere in the stores now; words that moved, from the quill into a note or a join, are found */
export function lostWords(before: Stores, now: Stores): string[] {
  const all = wordsIn(now);

  return wordsOfHis(before).filter(
    (words) => !all.some((text) => text.includes(words)),
  );
}

/** a draft whole; of a record, only the fields he wrote */
function wordsOfHis(unsent: Stores) {
  return Object.values(unsent)
    .flatMap(Object.entries<string>)
    .flatMap(([ key, value ]) =>
      key.startsWith('draft:')
        ? [ value ]
        : (JSON.parse(value) as { said?: unknown; text?: unknown }[]).flatMap(
            ({ said, text }) =>
              [ said, text ].filter((words) => typeof words === 'string'),
          ),
    )
    .filter((words) => words.trim());
}

function wordsIn(stores: Stores) {
  const strings = (value: unknown): string[] =>
    typeof value === 'string'
      ? [ value ]
      : typeof value === 'object' && value
        ? Object.values(value).flatMap(strings)
        : [];

  return Object.values(stores)
    .flatMap((store) => Object.values(store))
    .flatMap((value) => {
      try {
        // a draft that happens to read as json is still his words
        return [ value, ...strings(JSON.parse(value)) ];
      } catch {
        return [ value ];
      }
    });
}

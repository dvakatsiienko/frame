import { holdEmoji } from '../hooks/emoji-names.ts';

// the fleet's emoji store as frame holds it (home/.claude/plugin-x/mods/emoji.json), served to every world's `$.fs.read`
export const EMOJI_STORE = JSON.stringify({
  afk:                 '💨',
  'badge-clio':        '🦉',
  'badge-cloud-chat':  '☁️',
  'badge-codie':       '🔧',
  'badge-crow':        '🐦‍⬛',
  'badge-designer':    '🎨',
  'badge-dima':        '🙋‍♂️',
  'badge-helga':       '🎀',
  'badge-helper':      '🐜',
  'badge-helper-lite': '🪶',
  'badge-messhunter':  '🦝',
  'badge-plain-cc':    '💻',
  'badge-researcher':  '🐝',
  'badge-retro':       '🦡',
  'badge-scout':       '🦅',
  'badge-sixth-sense': '🔎',
  'badge-starry':      '⭐',
  'badge-uxhunter':    '🐣',
  'badge-wishkeeper':  '🐬',
  'badge-wisphunter':  '🐆',
  'board-colour':      '🎨',
  busy:                '🐆',
  'cold-cache':        '❄️',
  'deck-colour':       '🎨',
  'grade-hot':         '🔥',
  'keep-hot':          '🔥',
  'pitcher-catch':     '😋',
  'pitcher-midturn':   '💨',
  'pitcher-pitch':     '🍕',
  'pitcher-push':      '💥',
  'pitcher-ready':     '🛎️',
  'second-wind':       '🐦‍🔥',
  tick:                '🛎️',
  'usage-5h':          '🔥',
  'wind-by-mod':       '🐣',
  'wind-by-thread':    '🪶',
});

// every name on a glyph neither mod tree holds, so a drawn one can only have come from the store (FRM-759 exit 1)
const UNUSED = [
  ...'🍇🍈🍉🍊🍋🍌🍍🥭🍎🍏🍐🍑🍒🍓🫐🥝🥥🥑🍆🥔🥕🌽🥒🥬🥦🧄🧅🥜🌰🍞🥐🥖🥨🥯🥞',
];
export const SWAPPED: Record<string, string> = Object.fromEntries(
  Object.keys(JSON.parse(EMOJI_STORE)).map((name, i) => [
    name,
    UNUSED[ i ] ?? '',
  ]),
);

// what the worlds serve: a row that swaps an emoji puts its own store here through `withStore`
const served = { text: EMOJI_STORE };

/** runs a row on a store saved with this text, a broken one too */
export async function withStoreText(text: string, row: () => Promise<void>) {
  served.text = text;
  try {
    await row();
  } finally {
    served.text = EMOJI_STORE;
  }
}

/** runs a row on the live store with these names swapped */
export const withStore = (
  swaps: Record<string, string>,
  row: () => Promise<void>,
) =>
  withStoreText(JSON.stringify({ ...JSON.parse(EMOJI_STORE), ...swaps }), row);

const isEmojiStore = (path: string) =>
  path.endsWith('/plugin-x/mods/emoji.json');

/** a world's answer for a file it does not hold: the store, or none */
export const storeRead = (path: string) =>
  isEmojiStore(path) ? { value: served.text } : { deny: 'no such file' };

/** the store as read, for a row that asks a pure rule with no session started */
export const holdStore = (store = EMOJI_STORE) =>
  holdEmoji(JSON.parse(store), () => undefined);

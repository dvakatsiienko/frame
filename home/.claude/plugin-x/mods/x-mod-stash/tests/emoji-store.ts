// the fleet's emoji store as frame holds it (home/.claude/plugin-x/mods/emoji.json), served to every world's `$.fs.read`
export const EMOJI_STORE = JSON.stringify({
    'badge-clio': '🦉',
    'badge-cloud-chat': '☁️',
    'badge-codie': '🔧',
    'badge-crow': '🐦‍⬛',
    'badge-designer': '🎨',
    'badge-dima': '🙋‍♂️',
    'badge-fresh-eyes': '🐣',
    'badge-helga': '🎀',
    'badge-helper': '🐜',
    'badge-helper-lite': '🪶',
    'badge-messhunter': '🦝',
    'badge-plain-cc': '💻',
    'badge-researcher': '🐝',
    'badge-retro': '🦡',
    'badge-scout': '🦅',
    'badge-sixth-sense': '🔎',
    'badge-starry': '⭐',
    'badge-wishkeeper': '🐬',
    'badge-wisphunter': '🐆',
    'keep-hot': '🔥',
    'second-wind': '🐦‍🔥',
});

export const isEmojiStore = (path: string) =>
    path.endsWith('/plugin-x/mods/emoji.json');

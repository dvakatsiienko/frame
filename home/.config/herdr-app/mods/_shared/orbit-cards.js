// a look card and a test card as he set them (FRM-654 B): each kind's emoji and colour, read from his settings rows;
// a missing or unfit row is the kind's default, so an untouched settings file draws today's cards. x-mod-stash reads
// the same emoji rows for its own board

/** @typedef {'look' | 'test'} CardKind */
/** @typedef {'ansi1' | 'ansi2' | 'ansi3' | 'ansi4' | 'ansi5' | 'ansi6'} CardColor */
/** @typedef {Record<CardKind, { emoji: string, color: CardColor }>} CardLooks */

/** @type {readonly CardKind[]} */
export const CARD_KINDS = ['look', 'test'];

/** @type {CardLooks} */
export const CARD_DEFAULTS = {
    look: { color: 'ansi5', emoji: '👀' },
    test: { color: 'ansi6', emoji: '🧪' },
};

// the theme's six coloured slots, by the names a terminal gives them
/** @type {{ value: CardColor, label: string }[]} */
export const CARD_COLORS = [
    { label: 'red', value: 'ansi1' },
    { label: 'green', value: 'ansi2' },
    { label: 'yellow', value: 'ansi3' },
    { label: 'blue', value: 'ansi4' },
    { label: 'magenta', value: 'ansi5' },
    { label: 'cyan', value: 'ansi6' },
];

/** @param {CardKind} kind */
export const cardEmojiRow = (kind) => `stash.orbit.${kind}.emoji`;
/** @param {CardKind} kind */
export const cardColorRow = (kind) => `orbit.${kind}.color`;

// one emoji, a joined, skin-toned or flag one included; herdr's js has no `Intl.Segmenter`, so the shape is spelled out
const ONE_EMOJI =
    /^(?:\p{Regional_Indicator}{2}|[#*0-9]️?⃣|\p{Extended_Pictographic}️?\p{Emoji_Modifier}?(?:‍\p{Extended_Pictographic}️?\p{Emoji_Modifier}?)*)$/u;

/** @param {unknown} text @returns {text is string} */
export const isOneEmoji = (text) =>
    typeof text === 'string' && ONE_EMOJI.test(text);

/** each kind's emoji and colour from his rows @param {Record<string, unknown> | null | undefined} rows @returns {CardLooks} */
export function cardLooks(rows) {
    /** @param {CardKind} kind */
    const looks = (kind) => {
        const emoji = rows?.[cardEmojiRow(kind)];
        const color = CARD_COLORS.find(
            (c) => c.value === rows?.[cardColorRow(kind)],
        )?.value;
        return {
            color: color ?? CARD_DEFAULTS[kind].color,
            emoji: isOneEmoji(emoji) ? emoji : CARD_DEFAULTS[kind].emoji,
        };
    };
    return { look: looks('look'), test: looks('test') };
}

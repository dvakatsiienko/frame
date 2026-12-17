// the popover's rows, in the order it draws them: each names the look value it sets and the choices it offers. a
// look value joins as a row only once the chat acts on it: accent, his messages, background, system lines and earlier
// replies wait for theirs (FRM-638)
// arrays, never objects, so a formatter's key sort never moves a row or a choice.

/**
 * @typedef {object} Row
 * @property {keyof import('./look.js').Look} key the look value the row sets
 * @property {string} label
 * @property {'step' | 'pills' | 'colors'} kind `step`: − and + around the number; `pills`: one word per choice;
 *   `colors`: round colours and a box for any `#rrggbb`
 * @property {[string, string][]} [choices] each choice and its label, or its colour and its name
 */
/**
 * a colour as herdr takes it
 * @typedef {import('gpui-kit').Color} Color
 */

/** @type {[string, string][]} */
const TEXTS = [
    ['theme', "theme's"],
    ['#e6edf3', 'soft white'],
    ['#c9d1d9', 'gray'],
    ['#f0dfbf', 'cream'],
    ['#24292f', 'ink'],
    ['#000000', 'black'],
];

/** @type {Row[]} */
export const ROWS = [
    { key: 'size', kind: 'step', label: 'text size' },
    {
        choices: [
            ['ui', 'sans'],
            ['mono', 'mono'],
        ],
        key: 'font',
        kind: 'pills',
        label: 'font',
    },
    {
        choices: [
            ['full', 'full'],
            ['narrow', 'narrow'],
        ],
        key: 'width',
        kind: 'pills',
        label: 'width',
    },
    {
        choices: [
            ['strip', 'strip'],
            ['bubble', 'bubble'],
        ],
        key: 'replyLook',
        kind: 'pills',
        label: 'replies',
    },
    {
        choices: [
            ['show', 'show'],
            ['hide', 'hide'],
        ],
        key: 'tools',
        kind: 'pills',
        label: 'tool calls',
    },
    {
        choices: [
            ['hover', 'hover'],
            ['inline', 'inline'],
        ],
        key: 'notes',
        kind: 'pills',
        label: 'notes',
    },
    {
        choices: TEXTS,
        key: 'fg',
        kind: 'colors',
        label: 'text (all of herdr)',
    },
    {
        choices: [
            ['tight', 'tight'],
            ['normal', 'normal'],
            ['roomy', 'roomy'],
        ],
        key: 'space',
        kind: 'pills',
        label: 'spacing',
    },
];

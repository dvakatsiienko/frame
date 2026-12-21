// every settings row as data: key, title, a control, a default, and a why only where the title leaves a question, short
// enough for one line (dima, 10 Dec 10:37: «most of them tooooo wordy»). a herdr mod cannot import a sibling
// mod's file, so this chat holds every page its window shows; settings-store.js keeps their values, settings-window.js
// draws them. a row joins only once its mod acts on it

import { emoji } from './emoji-names.js';
import {
    CARD_COLORS,
    CARD_DEFAULTS,
    CARD_KINDS,
    cardColorRow,
    cardEmojiRow,
} from './orbit-cards.js';

/** @typedef {{ kind: 'toggle' } | { kind: 'emoji' } | { kind: 'choice', options: { value: unknown, label: string, swatch?: string }[] } | { kind: 'checks', options: { value: string, label: string, isLocked?: boolean }[] } | { kind: 'stepper', min: number, max: number, step: number, unit: string, holds?: { min: number, max: number } } | { kind: 'number', min: number, max: number, unit: string } | { kind: 'text', needs: string[] } | { kind: 'word' }} Control */
/** @typedef {{ key: string, title: string, why?: string, control: Control, default: unknown }} Row */
/** @typedef {{ heading: string, rows: Row[] }} Group */
/** @typedef {{ id: string, icon: string, title: string, groups: Group[] }} Page */

// his words for the pinned seven (FRM-582 C), his drafts as the defaults; x-mod-stash shows each beside its kind, fixed
// there (its reactions.ts `reactionKinds`): a word never changes what a reaction allows
/** @type {[string, string, string][]} */
const REACT_WORDS = [
    ['🚄', 'go', 'yes'],
    ['👍', 'good, go on', 'yes'],
    ['👎', 'no, ask me why', 'another round'],
    ['✅', 'agreed, nothing to answer', 'yes'],
    ['👀', 'seen and moving', 'mood'],
    ['🤔', 'unsure', 'mood'],
    ['🎉', 'good news', 'mood'],
];
// a look card and a test card (FRM-654 B): the emoji both orbit and every thread's board draw, the colour orbit tints
// it with, and how a thread writes one, read from its next prompt on
/** @param {import('./orbit-cards.js').CardKind} kind @returns {Row[]} */
const cardRows = (kind) => [
    {
        control: { kind: 'emoji' },
        default: CARD_DEFAULTS[kind].emoji,
        key: cardEmojiRow(kind),
        title: `${kind} card emoji`,
    },
    {
        control: {
            kind: 'choice',
            options: CARD_COLORS.map((c) => ({ ...c, swatch: c.value })),
        },
        default: CARD_DEFAULTS[kind].color,
        key: cardColorRow(kind),
        title: `{at:${cardEmojiRow(kind)}} ${kind} card colour`,
    },
    {
        control: { kind: 'text', needs: [] },
        default: '',
        key: `stash.orbit.${kind}.how`,
        title: `{at:${cardEmojiRow(kind)}} how a ${kind} ask is written`,
    },
];

// cc's 🎛️ takes any number here (x-mod-stash `WAKER_SETTINGS`): the rows hold it, so they can equal the pair that fires
const WIND_HOLDS = { max: 90, min: 40 };
// the words a second wind note must keep, or a thread may never compact: the op's name and the handoff step
const WIND_WORDS = ['second-wind', 'handoff'];

/** @type {Page[]} */
export const pages = [
    {
        groups: [
            {
                heading: 'look',
                rows: [
                    {
                        control: {
                            kind: 'choice',
                            options: [
                                { label: 'barlow', value: 'Barlow' },
                                { label: 'inter', value: 'Inter' },
                                { label: 'work sans', value: 'Work Sans' },
                                // the brew cask's variable file: the static bold calls itself regular, so all text drew bold
                                {
                                    label: 'ia quattro',
                                    value: 'iA Writer Quattro V',
                                },
                            ],
                        },
                        default: 'Barlow',
                        key: 'ui.font',
                        title: 'font',
                        why: 'herdr’s own menus keep the layout’s font',
                    },
                    {
                        control: {
                            kind: 'choice',
                            options: [
                                { label: 'visible', value: 'visible' },
                                { label: 'hidden', value: 'hidden' },
                            ],
                        },
                        default: 'visible',
                        key: 'tabs.status',
                        title: 'tab status',
                        why: 'the program icon and state dot on each tab',
                    },
                    {
                        control: {
                            kind: 'choice',
                            options: [
                                { label: 'pills', value: 'pills' },
                                { label: 'cards', value: 'cards' },
                            ],
                        },
                        default: 'cards',
                        key: 'tabs.look',
                        title: 'tabs',
                        why: 'the wide pills, or the new white cards being tried',
                    },
                    {
                        control: {
                            kind: 'choice',
                            options: [
                                { label: 'as drawn', value: 'drawn' },
                                { label: 'larger', value: 'larger' },
                            ],
                        },
                        default: 'drawn',
                        key: 'tabs.emoji',
                        title: 'tab emoji',
                        why: 'a card’s emoji at the design’s size, or a step bigger',
                    },
                    {
                        control: {
                            kind: 'choice',
                            options: [
                                { label: 'compact', value: 'hug' },
                                { label: 'roomy', value: 'wide' },
                                { label: 'fill', value: 'fill' },
                            ],
                        },
                        default: 'hug',
                        key: 'tabs.size',
                        title: 'tab size',
                        why: 'a card hugs its name, stands wider, or the cards share the whole strip',
                    },
                    {
                        control: {
                            kind: 'choice',
                            options: [
                                { label: 'top', value: 'top' },
                                { label: 'bottom', value: 'bottom' },
                            ],
                        },
                        default: 'top',
                        key: 'orbit.pin',
                        title: 'look and test cards',
                        why: 'where they sit in orbit',
                    },
                ],
            },
            {
                heading: 'opening files',
                rows: [
                    {
                        // a boolean in the file, as the old chat reads it: true is CleanShot
                        control: {
                            kind: 'choice',
                            options: [
                                { label: 'cleanshot', value: true },
                                { label: 'macos preview', value: false },
                            ],
                        },
                        default: true,
                        key: 'chatter.pictures.cleanshot',
                        title: 'open pictures in',
                    },
                    {
                        control: {
                            kind: 'choice',
                            options: [
                                { label: 'iina', value: 'IINA' },
                                {
                                    label: 'quicktime',
                                    value: 'QuickTime Player',
                                },
                                { label: 'vlc', value: 'VLC' },
                                { label: 'macos default', value: '' },
                            ],
                        },
                        default: 'IINA',
                        key: 'chatter.audio.app',
                        title: 'open audio in',
                    },
                ],
            },
            {
                heading: 'numbers',
                rows: [
                    {
                        control: { kind: 'toggle' },
                        default: false,
                        key: 'chatter.metalHud',
                        title: 'metal hud',
                        why: 'apple’s frame-rate meter over herdr',
                    },
                    {
                        control: { kind: 'word' },
                        default: 'crow',
                        key: 'fleetStats.skip',
                        title: 'leave out of parked',
                        why: 'threads with these words in their name, comma-separated',
                    },
                ],
            },
        ],
        icon: '⚙️',
        id: 'general',
        title: 'general',
    },
    {
        groups: [
            {
                heading: 'meters',
                rows: [
                    {
                        control: {
                            kind: 'choice',
                            options: [
                                { label: 'stacked', value: 'stacked' },
                                { label: 'side by side', value: 'side' },
                            ],
                        },
                        default: 'stacked',
                        key: 'chatter.meters',
                        title: 'meters',
                        why: 'the band over the quill: three rows, or one',
                    },
                    {
                        control: {
                            kind: 'stepper',
                            max: 95,
                            min: 30,
                            step: 5,
                            unit: '%',
                        },
                        default: 80,
                        key: 'chatter.meter.week.warn',
                        title: '🫙 week number turns red at',
                        why: '🧠 turns at the second wind’s lines, ⛽ past the pace',
                    },
                ],
            },
            {
                heading: 'magic send',
                rows: [
                    {
                        control: {
                            kind: 'stepper',
                            max: 500,
                            min: 50,
                            step: 50,
                            unit: 'ms',
                        },
                        default: 100,
                        key: 'chatter.send.holdDelay',
                        title: 'hold starts after',
                        why: 'let go sooner and the message joins the turn',
                    },
                    {
                        control: {
                            kind: 'stepper',
                            max: 3000,
                            min: 500,
                            step: 250,
                            unit: 'ms',
                        },
                        default: 1000,
                        key: 'chatter.send.holdPush',
                        title: 'hold to send',
                        why: 'then the message goes at once',
                    },
                ],
            },
        ],
        icon: '⚓',
        id: 'dock',
        title: 'dock',
    },
    {
        groups: [
            {
                heading: 'replies',
                rows: [
                    {
                        control: { kind: 'toggle' },
                        default: true,
                        key: 'chatter.showMore',
                        title: 'show more',
                        why: 'folds long replies of earlier turns',
                    },
                ],
            },
            {
                heading: '🫟 reactions',
                rows: [
                    ...REACT_WORDS.map(([emoji, word, kind]) => ({
                        control: { kind: /** @type {const} */ ('word') },
                        default: word,
                        key: `react.${emoji}.label`,
                        title: `${emoji} ${kind}`,
                    })),
                    {
                        control: { kind: 'toggle' },
                        default: false,
                        key: 'react.fullPicker',
                        title: 'every emoji',
                        why: 'off: only these seven',
                    },
                ],
            },
        ],
        icon: '💬',
        id: 'chatter',
        title: 'chat',
    },
    {
        groups: [
            {
                get heading() {
                    return `${emoji('second-wind')} second wind`;
                },
                rows: [
                    {
                        control: { kind: 'toggle' },
                        default: true,
                        key: 'stash.second-wind',
                        title: 'second wind',
                        why: 'threads refresh their own context',
                    },
                    {
                        control: { kind: 'toggle' },
                        default: true,
                        key: 'stash.second-wind-auto',
                        title: 'auto second wind',
                        why: 'a thread’s 🍃 opts it out',
                    },
                    {
                        control: {
                            holds: WIND_HOLDS,
                            kind: 'stepper',
                            max: 85,
                            min: 40,
                            step: 5,
                            unit: '%',
                        },
                        default: 55,
                        key: 'stash.wind.notice',
                        title: 'heads-up at',
                    },
                    {
                        control: {
                            holds: WIND_HOLDS,
                            kind: 'stepper',
                            max: 90,
                            min: 45,
                            step: 5,
                            unit: '%',
                        },
                        default: 65,
                        key: 'stash.wind.must',
                        title: 'second wind at',
                    },
                    {
                        control: { kind: 'text', needs: WIND_WORDS },
                        default: '',
                        key: 'stash.wind.text.notice',
                        title: 'at {at:stash.wind.notice} % context: the heads-up',
                        why: '{fill} = context now, {wind} = the {at:stash.wind.must} % line',
                    },
                    {
                        control: { kind: 'text', needs: WIND_WORDS },
                        default: '',
                        key: 'stash.wind.text.at',
                        title: 'at {at:stash.wind.must} % context: the must',
                    },
                    {
                        control: { kind: 'text', needs: WIND_WORDS },
                        default: '',
                        key: 'stash.wind.text.at.coordinator',
                        title: 'at {at:stash.wind.must} % context: the must, for Clio',
                    },
                    {
                        control: { kind: 'text', needs: [] },
                        default: '',
                        key: 'stash.wind.text.propose',
                        title: 'past {at:stash.wind.must} % with a thread’s 🍃 off',
                        why: 'the thread proposes it to you; {fill} and {wind} as above',
                    },
                    {
                        control: { kind: 'text', needs: WIND_WORDS },
                        default: '',
                        key: 'stash.wind.text.press',
                        get title() {
                            return `when you press ${emoji('second-wind')}`;
                        },
                    },
                ],
            },
            {
                get heading() {
                    return `${emoji('afk')} afk`;
                },
                rows: [
                    {
                        control: {
                            kind: 'stepper',
                            max: 600,
                            min: 5,
                            step: 5,
                            unit: 's',
                        },
                        default: 30,
                        key: 'stash.afk.grace',
                        title: 'AFK grace',
                        why: 'your own press starts AFK after this long with no line typed; one restarts it',
                    },
                    {
                        control: { kind: 'toggle' },
                        default: false,
                        key: 'stash.afk.clock.on',
                        title: 'turns on by itself',
                        why: 'once nobody has touched the Mac for the minutes below',
                    },
                    {
                        control: {
                            kind: 'number',
                            max: 120,
                            min: 1,
                            unit: 'min',
                        },
                        default: 10,
                        key: 'stash.afk.clock.minutes',
                        title: 'turns on after',
                    },
                    {
                        control: { kind: 'toggle' },
                        default: true,
                        key: 'stash.afk.clock.off',
                        title: 'turns off by itself',
                        why: 'at your first key or mouse move; a line you send ends it either way',
                    },
                ],
            },
            {
                get heading() {
                    return `${emoji('keep-hot')} keep hot`;
                },
                rows: [
                    {
                        control: {
                            kind: 'stepper',
                            max: 168,
                            min: 1,
                            step: 1,
                            unit: 'h',
                        },
                        default: 5,
                        key: 'stash.hot.hours',
                        title: 'stop pinging after',
                        why: 'hours of pings only; Clio stays 24 h, a thread’s own menu sets its own',
                    },
                ],
            },
            {
                heading: '🪐 orbit',
                rows: [
                    {
                        control: { kind: 'text', needs: [] },
                        default: '',
                        key: 'stash.orbit.text.tick',
                        title: 'when you tick or steer an ask',
                        why: '{n} = how many asks, {tool} = the orbit tool',
                    },
                    {
                        control: { kind: 'text', needs: [] },
                        default: '',
                        key: 'stash.orbit.text.plan-stale',
                        title: 'when a thread’s plan goes stale',
                        why: '{n} = turns since it was set',
                    },
                    {
                        control: { kind: 'text', needs: [] },
                        default: '',
                        key: 'stash.orbit.text.lane-stale',
                        title: 'when a lane goes stale',
                        why: '{id} and {title} = the lane, {n} = the turns, {tool} = the orbit tool',
                    },
                ],
            },
            { heading: '🪐 orbit cards', rows: CARD_KINDS.flatMap(cardRows) },
            {
                heading: 'lanes',
                rows: [
                    {
                        control: {
                            kind: 'stepper',
                            max: 60,
                            min: 5,
                            step: 5,
                            unit: 'min',
                        },
                        default: 10,
                        key: 'stash.park.after',
                        title: 'lane idle alarm after',
                        why: 'then its coordinator hears about it',
                    },
                ],
            },
        ],
        icon: '🧩',
        id: 'cc',
        title: 'claude code mods',
    },
    {
        groups: [],
        icon: '⌨️',
        id: 'keys',
        title: 'keys',
    },
];

// what an orbit note box shows while its row is empty: x-mod-stash's built-in line, copied here since that mod writes
// no file of defaults for these; an empty row always means the mod's own text, whatever this copy says
/** @type {Record<string, string>} */
export const orbitNoteDefaults = {
    'stash.orbit.look.how': 'say where he looks and the one thing to judge',
    'stash.orbit.test.how':
        'say what he presses and what he should see, its link opening the place, ≤3 steps in the body, his answer typed in its box',
    'stash.orbit.text.lane-stale':
        'lane {id} «{title}» moved nothing for {n} of your turns, stale: step it or end it through {tool} op glide.',
    'stash.orbit.text.plan-stale': 'stale: set it again',
    'stash.orbit.text.tick':
        'answer each in this reply, then call {tool}: resolve the answered ids, or follow one that needs another round.',
};

/** @type {Row[]} */
export const settingRows = pages.flatMap((p) =>
    p.groups.flatMap((g) => g.rows),
);

/**
 * a row's title and its why, when it has one, as he reads them: `{at:<key>}` becomes that row's value now, so a title can say
 * «At 55 % context» and follow its stepper
 * @param {Row} row
 * @param {Record<string, unknown>} values the stored values by key
 * @returns {{ title: string, why?: string }}
 */
export function rowWords(row, values) {
    const rows = pages.flatMap((page) => page.groups.flatMap((g) => g.rows));
    /** @param {string} text */
    const fill = (text) =>
        text.replace(/\{at:([\w.-]+)\}/g, (_all, key) =>
            String(
                values[key] ?? rows.find((r) => r.key === key)?.default ?? '?',
            ),
        );
    return {
        title: fill(row.title),
        ...(row.why && { why: fill(row.why) }),
    };
}

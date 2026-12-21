import { hisMessages } from '../hooks/his-messages.ts';
import { statusOf } from '../hooks/look.ts';
import { PARTS } from '../hooks/settings-store.ts';
import { slipstreamNotes } from '../hooks/slipstream.ts';
import { WAKER_SETTINGS } from '../hooks/waker.ts';
import { SWAPPED, holdStore } from './emoji-store.ts';
import { SENT_TEXTS } from './fixtures/sent-texts.ts';
import { sentTexts } from './sent-texts.ts';
import { expect, test } from './shared-boot.ts';

// FRM-759 exits 2 and 4, the cc half, with no session started; the drawn rows sit in band.test.ts, on its host start

const typed = [{ at: 0, id: 'r1', kind: 'grade-hot', text: 'a case' }];
const lookOf = () => [
    PARTS.find((p) => p.key === 'stash.hot')?.label,
    PARTS.find((p) => p.key === 'stash.5h')?.label,
    WAKER_SETTINGS['hot-minutes'].label,
    slipstreamNotes({ rows: typed as never })[1]?.slice(0, 7),
    statusOf('busy').emoji,
];
// every name as itself, so a row sees which one was asked, with these swapped
const holdNames = (swaps: Record<string, string>) =>
    holdStore(
        JSON.stringify({
            ...Object.fromEntries(
                Object.keys(SWAPPED).map((n) => [n, `«${n}»`]),
            ),
            ...swaps,
        }),
    );

test('two meanings of one emoji move apart: keep hot from the 5h meter and a hot grade, a working row from wisphunter', () => {
    holdStore();
    const before = lookOf();
    expect(before.slice(0, 4)).toEqual([
        '🔥 keep-hot',
        '🔥 5h bar (desktop)',
        '🔥 ping every, min',
        '🔥 dima',
    ]);
    holdNames({ 'badge-wisphunter': '🍇', 'keep-hot': '🌶️' });
    expect(lookOf()).toEqual([
        '🌶️ keep-hot',
        '«usage-5h» 5h bar (desktop)',
        '🌶️ ping every, min',
        '«grade-',
        '«busy»',
    ]);
    holdStore();
});

const transcript = (head: string) =>
    JSON.stringify({
        attachment: {
            content: [
                `${head} dima wrote this in herdr while you worked; it joins this turn as his own words:\n«ship it»`,
            ],
            type: 'hook_additional_context',
        },
        type: 'attachment',
        uuid: 'u1',
    });

test('a line joined under an old emoji is still found after a swap', () => {
    holdNames({ 'pitcher-pitch': '🍇' });
    expect(
        ['🍕', '💨', '🍇', '🇺🇦', '🐦‍🔥', '1️⃣', '?'].map((e) =>
            hisMessages(transcript(e)),
        ),
    ).toEqual(Array(7).fill([{ id: 'u1', text: 'ship it' }]));
    expect(hisMessages(transcript('so'))).toEqual([]);
    holdStore();
});

test('every text a thread is sent and every settings row reads as it did before the emoji store', () => {
    expect(sentTexts()).toEqual(SENT_TEXTS);
});

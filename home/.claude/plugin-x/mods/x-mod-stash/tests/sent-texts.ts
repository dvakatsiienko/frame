// every text the stash writes for a thread, and every 🎛️ row's words, as this code builds them now (FRM-759 exit 4):
// `fixtures/sent-texts.ts` holds what they read before the emoji came from the store; a text changed on purpose moves its
// line there
import { steerHoldNote, steerLines } from '../hooks/held.ts';
import { PING } from '../hooks/keep-warm.ts';
import { planText, tickLines } from '../hooks/orbit.ts';
import { orbitAbout } from '../hooks/orbit-tool.ts';
import { PACE_NEW_WINDOW, PACE_SETTINGS, paceLine } from '../hooks/pace.ts';
import { backgroundWait } from '../hooks/parse.ts';
import { MESSAGE_KINDS, type MessageRow } from '../hooks/quiet.ts';
import { PARTS } from '../hooks/settings-store.ts';
import { slipstreamNotes } from '../hooks/slipstream.ts';
import {
    WIND_DEFAULTS,
    WIND_LINES,
    WIND_NOTE_OWNER,
} from '../hooks/wind-run.ts';
import { holdStore } from './emoji-store.ts';

const HOUR = 3600_000;
const METER = { now: HOUR, resetsAt: 5 * HOUR, used: 31, writtenAt: HOUR };
const RUNGS = ['burn', 'park-over', 'park-used', 'resume', 'stop'] as const;
const CARDS = [
    'helper',
    'helper-lite',
    'researcher',
    'retro',
    'scout',
    'wishkeeper',
];
const HERDR_KINDS = ['typed', 'annotation', 'grade-hot'] as const;

export function sentTexts(): Record<string, string> {
    holdStore();
    const ask = { at: 0, id: 'o1', pick: 'yes', text: 'ship it' };
    const held = { at: 0, from: 'clio', id: 'h1', text: '[ask] land it?' };
    const rows: readonly MessageRow[] = MESSAGE_KINDS;
    return {
        ...Object.fromEntries(
            rows.map((r) => [
                `kind ${r.kind}`,
                JSON.stringify([r.does, r.example, r.label, r.nudge]),
            ]),
        ),
        ...Object.fromEntries(
            HERDR_KINDS.flatMap((kind) =>
                [1, 2].map((n) => [
                    `joined ${n} ${kind}`,
                    slipstreamNotes({
                        rows: Array.from({ length: n }, (_, i) => ({
                            at: i,
                            id: `r${i}`,
                            kind,
                            text: `line ${i}`,
                        })) as never,
                    }).join('\n'),
                ]),
            ),
        ),
        ...Object.fromEntries(
            RUNGS.map((r) => [`pace ${r}`, paceLine(r, METER)]),
        ),
        ...Object.fromEntries(
            Object.entries(PACE_SETTINGS).map(([k, v]) => [
                `setting ${k}`,
                v.label,
            ]),
        ),
        ...Object.fromEntries(PARTS.map((p) => [`part ${p.key}`, p.label])),
        ...Object.fromEntries(
            CARDS.map((c) => [
                `wait ${c}`,
                backgroundWait([
                    { agent_type: c, description: 'a look', id: 'b1' },
                ] as never) ?? '',
            ]),
        ),
        ...Object.fromEntries(
            Object.entries(WIND_DEFAULTS).map(([k, v]) => [`wind ${k}`, v]),
        ),
        ...Object.fromEntries(
            Object.entries(WIND_LINES).map(([k, line]) => [
                `wind line ${k}`,
                (line as (...a: string[]) => string)('one', 'two', 'three'),
            ]),
        ),
        held: steerLines([held] as never).join('\n'),
        'held past the wind': steerHoldNote('clio', 57),
        'keep-hot ping': PING,
        'orbit tool': orbitAbout([]),
        'pace new window': PACE_NEW_WINDOW,
        'phases ticked': planText({ at: 0, lines: ['a'], mark: 'accepted' }),
        'press clio': WIND_NOTE_OWNER(),
        'tick accepted': tickLines([
            { ...ask, mark: 'accepted' },
        ] as never).join('\n'),
        'tick rejected': tickLines([
            { ...ask, mark: 'rejected' },
        ] as never).join('\n'),
    };
}

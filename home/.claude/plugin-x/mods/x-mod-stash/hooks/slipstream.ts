// dima's slipstream into a turn (FRM-712): the one door every channel of his joins through, from herdr's join file and
// from orbit's own store, each entry headed and nudged from its row of the kinds table (`MESSAGE_KINDS`, quiet.ts); the
// stores stay their owners', and a dima kind's own lines stay byte for byte, since herdr finds a joined line back by its
// exact text
import type { OrbitAsk, OrbitAssumption } from '../types/stash.d.ts';
import { type JoinRow, tickLines, wrongLines } from './orbit.ts';
import { MESSAGE_KINDS, type MessageRow } from './quiet.ts';

type DimaKind = JoinRow['kind'] | 'steer' | 'tick';
const ROWS: readonly MessageRow[] = MESSAGE_KINDS;
const rowOf = (kind: DimaKind) => ROWS.find((r) => r.kind === kind);
const counted = (
    words: string | { many: string; one: string } | undefined,
    n: number,
) =>
    words === undefined
        ? ''
        : typeof words === 'string'
          ? words
          : (n === 1 ? words.one : words.many).replaceAll('{n}', String(n));
const headOf = (kind: DimaKind, n: number) => counted(rowOf(kind)?.label, n);
const nudgeOf = (kind: DimaKind, n: number) => counted(rowOf(kind)?.nudge, n);
// his words in herdr, under one head: the typed lines and the slash commands a turn queued, in the order written
const WORDS = ['typed', 'slash'] as const satisfies readonly DimaKind[];
const quoted = (rows: JoinRow[]) => rows.map((r) => `«${r.text}»`);

// the entries one turn carries: his ticks and sent-back assumptions first, then his herdr rows by kind. `tickSentence`
// is his own reword of the tick's nudge (herdr's settings), the table's when he set none
export function slipstreamNotes({
    asks = [],
    rows = [],
    tickSentence,
    wrong = [],
}: {
    asks?: OrbitAsk[];
    rows?: JoinRow[];
    tickSentence?: string;
    wrong?: OrbitAssumption[];
}) {
    const words = rows.filter((r) =>
        (WORDS as readonly DimaKind[]).includes(r.kind),
    );
    const notes = rows.filter((r) => r.kind === 'annotation');
    const grades = rows.filter((r) => r.kind === 'grade');
    const entry = (head: string, nudge: string, lines: string[]) =>
        [[head, nudge].filter(Boolean).join(' '), ...lines].join('\n');
    return [
        ...(asks.length
            ? [
                  entry(
                      headOf('tick', asks.length),
                      tickSentence ?? nudgeOf('tick', asks.length),
                      tickLines(asks),
                  ),
              ]
            : []),
        ...(wrong.length
            ? [
                  entry(
                      headOf('steer', wrong.length),
                      nudgeOf('steer', wrong.length),
                      wrongLines(wrong),
                  ),
              ]
            : []),
        ...(words.length
            ? [entry(headOf('typed', words.length), '', quoted(words))]
            : []),
        // the nudge is its own entry: herdr reads every line under the head as his words
        ...(notes.length
            ? [
                  entry(headOf('annotation', notes.length), '', quoted(notes)),
                  nudgeOf('annotation', notes.length),
              ]
            : []),
        // a grade is its own entry, its text whole, never led by a head: herdr reads the text back to mark it joined
        ...grades.map((r) => r.text),
        ...(grades.length ? [nudgeOf('grade', grades.length)] : []),
    ];
}

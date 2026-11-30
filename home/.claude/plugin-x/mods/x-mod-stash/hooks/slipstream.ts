// dima's slipstream into a turn (FRM-712): the one door every channel of his joins through, from herdr's join file and
// from orbit's own store, each entry headed and nudged from its row of the kinds table (`MESSAGE_KINDS`, quiet.ts); the
// stores stay their owners', and a dima kind's own lines stay byte for byte, since herdr finds a joined line back by its
// exact text
import type { OrbitAsk, OrbitAssumption } from '../types/stash.d.ts';
import { type JoinRow, tickLines, wrongLines } from './orbit.ts';
import { MESSAGE_KINDS, type MessageRow } from './quiet.ts';

type Words = MessageRow['label'] | MessageRow['nudge'];
const counted = (words: Words, n: number) =>
    words === undefined
        ? ''
        : typeof words === 'string'
          ? words
          : (n === 1 ? words.one : words.many).replaceAll('{n}', String(n));
const quoted = (rows: JoinRow[]) => rows.map((r) => `«${r.text}»`);
const entry = (head: string, nudge: string, lines: string[]) =>
    [[head, nudge].filter(Boolean).join(' '), ...lines].join('\n');
// a kind no row names fails loud: never the typed words' head, which herdr would read back as joined
const unknownHead = (kind: string, n: number) =>
    `❓ unknown kind «${kind}»: ${n === 1 ? 'a row' : `${n} rows`} from herdr no row of the kinds table names, joined as herdr wrote ${n === 1 ? 'it' : 'them'}; say so in this reply:`;

// the dima rows herdr's join file may carry: orbit's own tick and steer never come from it
const ORBIT_KINDS = ['steer', 'tick'] as const;
const herdrRows = (kinds: readonly MessageRow[]) =>
    kinds.filter(
        (r) =>
            r.who === 'dima' &&
            !(ORBIT_KINDS as readonly string[]).includes(r.kind),
    );
// the herdr rows whose kind no herdr row of the table names, for the caller to log
export const unknownKinds = (
    rows: JoinRow[],
    kinds: readonly MessageRow[] = MESSAGE_KINDS,
) => [
    ...new Set(
        rows
            .map((r) => r.kind)
            .filter((k) => !herdrRows(kinds).some((r) => r.kind === k)),
    ),
];

// the entries one turn carries: his ticks and sent-back assumptions first, then his herdr rows in the table's order,
// the kinds that share a head under one entry, in the order written, each kind's nudge its own line after (herdr reads
// every line under a head as his words), a kind with no head its text whole; `tickSentence` is his own reword of the
// tick's nudge (herdr's settings), the table's when he set none; `kinds` is the table, a test's extended one included
export function slipstreamNotes({
    asks = [],
    kinds = MESSAGE_KINDS,
    rows = [],
    tickSentence,
    wrong = [],
}: {
    asks?: OrbitAsk[];
    kinds?: readonly MessageRow[];
    rows?: JoinRow[];
    tickSentence?: string;
    wrong?: OrbitAssumption[];
}) {
    const dima = kinds.filter((r) => r.who === 'dima');
    const rowOf = (kind: string) => dima.find((r) => r.kind === kind);
    const headOf = (kind: string, n: number) => counted(rowOf(kind)?.label, n);
    const nudgeOf = (kind: string, n: number) => counted(rowOf(kind)?.nudge, n);
    const ofKind = (kind: string) => rows.filter((r) => r.kind === kind);
    const known = herdrRows(kinds).filter((r) => ofKind(r.kind).length);
    // the kinds read under a head first, the whole-text ones (a grade) after, as main joined them
    const heads = [...new Set(known.map((r) => r.label))].sort(
        (x, y) => Number(!counted(x, 1)) - Number(!counted(y, 1)),
    );
    const herdr = heads.flatMap((label) => {
        const group = known.filter((r) => r.label === label);
        const said = rows.filter((r) => group.some((g) => g.kind === r.kind));
        const head = counted(label, said.length);
        return [
            ...(head
                ? [entry(head, '', quoted(said))]
                : said.map((r) => r.text)),
            ...group
                .map((r) => nudgeOf(r.kind, ofKind(r.kind).length))
                .filter(Boolean),
        ];
    });
    const unknown = unknownKinds(rows, kinds).map((kind) =>
        entry(unknownHead(kind, ofKind(kind).length), '', quoted(ofKind(kind))),
    );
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
        ...herdr,
        ...unknown,
    ];
}

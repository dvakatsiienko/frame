const LOOK_BACK = 7;

// where each home keeps its date; group 1 is everything before it
const DATE_AT = {
    flyway: /^(- \[ \].*— on: )(\d{4}-\d{2}-\d{2})/,
    reminder: /^(⏰.*due: )(\d{4}-\d{2}-\d{2})/,
    ticket: /(⏰ due.*\b(?:by|on) |⏰ due: )(\d{4}-\d{2}-\d{2})/,
    // a kill-read date with text after it was read already; its next one follows «next read»
    trial: /^(until: |kill-read: (?=\S+$)|kill-read: .*next read )(\d{4}-\d{2}-\d{2})/,
} as const;

export function addDays(day: string, count: number) {
    const date = new Date(`${day}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + count);
    return date.toISOString().slice(0, 10);
}

// a rest day is a past day with no prompt of dima's, inside the last week
export function findIdleDays({ closed, prompted, today }: IdleInput) {
    return Array.from({ length: LOOK_BACK }, (_, i) =>
        addDays(today, i - LOOK_BACK),
    ).filter((day) => !prompted.includes(day) && !closed.includes(day));
}

// a date moves one day per rest day after the day it was set; one already past before the rest is a missed one, left red
export function moveLine({ idle, kind, line, setDay }: LineInput) {
    if (/🧾|· calendar\b/.test(line)) return null;
    const match = line.match(DATE_AT[kind]);
    const from = match?.[2];
    if (!match || !from) return null;
    const writtenDay = line.match(/— set (\d{4}-\d{2}-\d{2})/)?.[1] ?? setDay;
    const days = idle.filter((day) => day > writtenDay && day <= from).length;
    if (!days) return null;
    const to = addDays(from, days);
    const at = (match.index ?? 0) + (match[1]?.length ?? 0);
    return {
        from,
        line: line.slice(0, at) + to + line.slice(at + from.length),
        to,
    };
}

export type LineKind = keyof typeof DATE_AT;
type IdleInput = { closed: string[]; prompted: string[]; today: string };
type LineInput = {
    idle: string[];
    kind: LineKind;
    line: string;
    setDay: string;
};

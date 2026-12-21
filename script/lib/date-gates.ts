// where each home keeps its dates; group 1 is everything before one
const DATE_AT = {
    flyway: /^(- \[ \].*— on: )(\d{4}-\d{2}-\d{2})/g,
    reminder: /^(⏰.*due: )(\d{4}-\d{2}-\d{2})/g,
    ticket: /(\b(?:by|on) |⏰ due: )(\d{4}-\d{2}-\d{2})/g,
    // a kill-read date with text after it was read already; its next one follows «next read»
    trial: /^(until: |kill-read: (?=\S+$)|kill-read: .*next read )(\d{4}-\d{2}-\d{2})/g,
} as const;

export function addDays(day: string, count: number) {
    const date = new Date(`${day}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + count);
    return date.toISOString().slice(0, 10);
}

// the rest days since the newest day already closed, or since his newest worked week: past days with no prompt of dima's
export function findIdleDays({ closed, prompted, today }: IdleInput) {
    const days: string[] = [];
    let workedDays = 0;
    // a week of worked days back is far enough: a rest day older than that was asked about at an earlier boot
    for (
        let day = addDays(today, -1);
        workedDays < 5 && day > addDays(today, -60);
        day = addDays(day, -1)
    ) {
        if (prompted.includes(day)) workedDays += 1;
        else if (closed.includes(day)) break;
        else days.unshift(day);
    }
    return days;
}

// a date moves one day per rest day after the day it was set; one already past before the rest is a missed one, left red
export function moveLine({ idle, kind, line, setDay }: LineInput) {
    if (/🧾|· calendar\b/.test(line)) return null;
    const writtenDay = line.match(/— set (\d{4}-\d{2}-\d{2})/)?.[1] ?? setDay;
    let first: { from: string; to: string } | undefined;
    const moved = line.replace(DATE_AT[kind], (all, before, from) => {
        const days = idle.filter(
            (day) => day > writtenDay && day <= from,
        ).length;
        if (!days) return all;
        const to = addDays(from, days);
        first ??= { from, to };
        return before + to;
    });
    return first ? { ...first, line: moved } : null;
}

export type LineKind = keyof typeof DATE_AT;
type IdleInput = { closed: string[]; prompted: string[]; today: string };
type LineInput = {
    idle: string[];
    kind: LineKind;
    line: string;
    setDay: string;
};

// bun outdated prints only a table, no json: | Package | Current | Update | Latest | Workspace |
// a name may carry « (dev)», a latest « *» (the newest past the release age, not the true latest)
const SEPARATOR = /^\|[-|]+\|$/;
const NAME_KIND = /\s+\((?:dev|peer|optional)\)$/;
const AGE_MARK = /\s+\*$/;
// red, yellow, green: the first changed part is the major, the minor, the patch
const CHANGE_COLOURS = [31, 33, 32] as const;

export function parseOutdated(text: string): OutdatedRow[] {
    const [header, ...body] = text
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line.startsWith('|') && !SEPARATOR.test(line))
        .map(cellsOf);
    if (!header) return [];
    const at = (cells: string[], name: string) =>
        cells[header.indexOf(name)] ?? '';
    return body.map((cells) => {
        const label = at(cells, 'Package');
        const latest = at(cells, 'Latest');
        return {
            current: at(cells, 'Current'),
            isAgeHeld: AGE_MARK.test(latest),
            label,
            latest: latest.replace(AGE_MARK, ''),
            name: label.replace(NAME_KIND, ''),
            workspace: at(cells, 'Workspace'),
        };
    });
}

// a row whose latest equals current only waits on the release age; one package behind in many
// workspaces folds to one line
export function foldOutdated(rows: OutdatedRow[]): FoldedRow[] {
    const folded = new Map<string, FoldedRow>();
    for (const row of rows) {
        if (row.latest === row.current) continue;
        const key = `${row.label} ${row.current} ${row.latest}`;
        const seen = folded.get(key);
        if (seen) {
            if (row.workspace) seen.workspaces.push(row.workspace);
            continue;
        }
        folded.set(key, {
            current: row.current,
            isAgeHeld: row.isAgeHeld,
            label: row.label,
            latest: row.latest,
            workspaces: row.workspace ? [row.workspace] : [],
        });
    }
    return [...folded.values()];
}

// exact pins make Update always equal Current, so the column is dropped; with colour, the changed
// part of latest is red for a major, yellow for a minor, green for a patch
export function formatOutdated(rows: FoldedRow[], isColor = false): string[] {
    if (rows.length === 0) return ['all current'];
    const versions = rows.map(
        (row) => `${row.current} → ${row.latest}${row.isAgeHeld ? ' *' : ''}`,
    );
    const labelWidth = Math.max(...rows.map((row) => row.label.length));
    const versionWidth = Math.max(...versions.map((text) => text.length));
    const lines = rows.map((row, index) => {
        const version = versions[index] ?? '';
        const painted = isColor
            ? `${row.current} → ${paintChange(row.current, row.latest)}${row.isAgeHeld ? ' *' : ''}`
            : version;
        return [
            row.label.padEnd(labelWidth),
            painted + ' '.repeat(versionWidth - version.length),
            row.workspaces.join(', '),
        ]
            .join('  ')
            .trimEnd();
    });
    if (rows.some((row) => row.isAgeHeld))
        lines.push(
            '',
            '* a newer release exists, younger than the release age',
        );
    return lines;
}

function paintChange(current: string, latest: string) {
    const was = current.split('.');
    const now = latest.split('.');
    const first = now.findIndex((part, index) => part !== was[index]);
    if (first === -1) return latest;
    const colour = CHANGE_COLOURS[Math.min(first, 2)];
    const kept = now.slice(0, first).join('.');
    const changed = now.slice(first).join('.');
    return `${kept}${first > 0 ? '.' : ''}\x1b[${colour}m${changed}\x1b[0m`;
}

function cellsOf(line: string) {
    return line
        .slice(1, -1)
        .split('|')
        .map((cell) => cell.trim());
}

/* Types */

export interface OutdatedRow {
    current: string;
    isAgeHeld: boolean;
    /** the name as bun prints it, `vite (dev)` */
    label: string;
    latest: string;
    name: string;
    workspace: string;
}

export interface FoldedRow {
    current: string;
    isAgeHeld: boolean;
    label: string;
    latest: string;
    workspaces: string[];
}

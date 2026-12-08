// bun outdated prints only a table, no json: | Package | Current | Update | Latest | Workspace |
// a name may carry « (dev)», a latest « *» (the newest past the release age, not the true latest)
const SEPARATOR = /^\|[-|]+\|$/;
const NAME_KIND = /\s+\((?:dev|peer|optional)\)$/;
const AGE_MARK = /\s+\*$/;
// red, yellow, green: the first changed part is the major, the minor, the patch
const HEADER_PACKAGE = 'Package';
const HEADER_CURRENT = 'Current';
const HEADER_LATEST = 'Latest';
const HEADER_WORKSPACES = 'Workspaces';
const CHANGE_COLOURS = [31, 33, 32] as const;
// ⭐ draws two columns wide, so a starred version pads one less
const WAIT_MARK = ' ⭐';
const WAIT_HINT = '⭐ waits: under 3 days since its release';
const widthOf = (text: string) =>
    text.length + (text.endsWith(WAIT_MARK) ? 1 : 0);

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
        const key = `${row.name} ${row.current} ${row.latest}`;
        const seen = folded.get(key);
        if (seen) {
            if (row.workspace) seen.workspaces.push(row.workspace);
            // a dev dependency in one workspace and a plain one in another: the bare name
            if (seen.label !== row.label) seen.label = row.name;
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

// our repos pin exact (bunfig's install.exact), so Update always equals Current and the column is
// dropped; with colour, the changed part of latest is red for a breaking change, yellow for a
// minor, green for a patch; current is padded to its widest, so every arrow sits in one column
export function formatOutdated(
    rows: FoldedRow[],
    isColor = false,
    hiddenWaiting = 0,
): string[] {
    const waitingLine = `${hiddenWaiting} more wait out the release age: bno --all`;
    if (rows.length === 0)
        return hiddenWaiting
            ? ['all current', '', waitingLine]
            : ['all current'];
    const currentWidth = Math.max(
        HEADER_CURRENT.length,
        ...rows.map((row) => row.current.length),
    );
    const arrowed = (current: string, latest: string) =>
        `${current.padEnd(currentWidth)} → ${latest}`;
    const headerVersion = arrowed(HEADER_CURRENT, HEADER_LATEST);
    const versions = rows.map(
        (row) =>
            `${arrowed(row.current, row.latest)}${row.isAgeHeld ? WAIT_MARK : ''}`,
    );
    const labelWidth = Math.max(
        HEADER_PACKAGE.length,
        ...rows.map((row) => row.label.length),
    );
    const versionWidth = Math.max(
        headerVersion.length,
        ...versions.map(widthOf),
    );
    const line = (
        label: string,
        version: string,
        plainVersion: string,
        workspaces: string,
    ) =>
        [
            label.padEnd(labelWidth),
            version + ' '.repeat(versionWidth - widthOf(plainVersion)),
            workspaces,
        ]
            .join('  ')
            .trimEnd();
    const hasWorkspaces = rows.some((row) => row.workspaces.length > 0);
    const headerLine = line(
        HEADER_PACKAGE,
        headerVersion,
        headerVersion,
        hasWorkspaces ? HEADER_WORKSPACES : '',
    );
    const lines = [isColor ? `\x1b[2m${headerLine}\x1b[0m` : headerLine];
    rows.forEach((row, index) => {
        const version = versions[index] ?? '';
        const painted = isColor
            ? `${arrowed(row.current, paintChange(row.current, row.latest))}${row.isAgeHeld ? WAIT_MARK : ''}`
            : version;
        lines.push(
            line(row.label, painted, version, row.workspaces.join(', ')),
        );
    });
    if (rows.some((row) => row.isAgeHeld)) lines.push('', WAIT_HINT);
    if (hiddenWaiting) lines.push('', waitingLine);
    return lines;
}

function paintChange(current: string, latest: string) {
    const was = current.split('.');
    const now = latest.split('.');
    const first = now.findIndex((part, index) => part !== was[index]);
    if (first === -1) return latest;
    // under 1.0 every part counts one level higher, a minor bump breaks; under 0.1 any bump breaks
    const zeros = now.findIndex((part) => part !== '0');
    const level = Math.max(0, first - Math.max(0, Math.min(zeros, 2)));
    const colour = CHANGE_COLOURS[Math.min(level, 2)];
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

// usage: node script/wish-cover.ts --audit-week   the weekly wish-loss audit: every grill, brief and spec under a .scratch of frame and bytes touched in 7 days, checked against each home its wish: line names; exits 1 on a red
//        node script/wish-cover.ts <PK-N|FRM-N|BYT-N> [--all] <draft…> — an FRM id resolves to the ticket's «## wish» block (x linear read), else to the one pocket item whose «ticket:» or «moved to linear:» line names it; a block with no W-lines exits 2; reds every cited W-line whose text no draft carries; --all also reds a W-line no draft cites; --since <YYYY-MM-DD> instead prints one «• not in the draft: <ids>» line for the uncited, unsettled W-lines stamped «(YYYY-MM-DD» on or after the date, and exits 0
import { execFileSync, spawnSync } from 'node:child_process';
import {
    existsSync,
    globSync,
    mkdtempSync,
    readFileSync,
    readdirSync,
    rmSync,
    statSync,
    writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';

import { readArchive } from './flyway-notes.ts';
import { TICKET_LINE } from './pocket-check.ts';

// backlog 2.0 files a done item in completed/, an unfinished one in archive/tasks/
const pocketDirs = ['pocket/tasks', 'pocket/completed', 'pocket/archive/tasks'];

// the same line after its bare head gained this home's prefix; another home's prefix is never the same line
export function prefixWish(line: string, home: string) {
    return line.replace(/^(\s*(?:[*-]\s+)?)(W\d+\b)/, `$1${home}:$2`);
}

// a markdown link around an id, directly before «:W4», is the plain id: linear may autolink an id it stores
export function unwrapIds(text: string) {
    return text.replace(/\[([^\]]*)\]\(<?[^)>\s]+>?\)(?=:W\d)/g, '$1');
}

// a head carrying another home's prefix is a quote of that home's line, never this one's
function isForeign(prefix: string | undefined, homes: string[]) {
    return (
        Boolean(prefix) &&
        homes.length > 0 &&
        !homes.some((home) => home.toUpperCase() === prefix?.toUpperCase())
    );
}

// a ticket's block may hold lines joined from other homes, each keeping its prefix: those are this ticket's wish, and their
// id is the whole «PK-424:W1», so two homes' W1 never collide. `joined` names such prefixes; a line of a home in `homes`
// keeps its bare id, as ever
const keyOf = (prefix: string | undefined, id: string, joined: string[]) =>
    prefix && joined.includes(prefix.toUpperCase())
        ? `${prefix.toUpperCase()}:${id}`
        : id;

export function wishLines(
    item: string,
    homes: string[] = [],
    joined: string[] = [],
) {
    // a leading «(Q1)» or «(band 4)» is clio's source tag, never his words
    return new Map(
        [...wishRaw(item, homes, joined)].map(([key, raw]) => [
            key,
            raw.replace(/^\(.*?\)\s*:?\s*/, '').trim(),
        ]),
    );
}

// each line's first text as written, its leading «(YYYY-MM-DD …)» stamp still on
function wishRaw(item: string, homes: string[], joined: string[]) {
    const lines = new Map<string, string>();
    for (const match of item.matchAll(
        /^\s*[-*]?\s*(?:((?:PK|FRM|BYT)-\d+):)?(W\d+)\b[ \t]*(.*)$/gm,
    )) {
        const [, prefix, id, text] = match;
        if (
            !id ||
            (!joined.includes(prefix?.toUpperCase() ?? '') &&
                isForeign(prefix, homes))
        )
            continue;
        const key = keyOf(prefix, id, joined);
        if (!lines.has(key)) lines.set(key, text ?? '');
    }
    return lines;
}

// the prefixes a block's own lines carry beyond its homes: lines folded in from the pocket, «PK-424:W1». another ticket's
// prefix is a quote of that ticket's line, never this one's, and stays skipped
export function joinedPrefixes(item: string, homes: string[] = []) {
    const own = homes.map((home) => home.toUpperCase());
    return [
        ...new Set(
            [...item.matchAll(/^\s*[-*]?\s*((?:PK|FRM|BYT)-\d+):W\d+\b/gm)]
                .map((m) => m[1]?.toUpperCase() ?? '')
                .filter(
                    (prefix) =>
                        prefix.startsWith('PK-') && !own.includes(prefix),
                ),
        ),
    ];
}

// a wish joining an old block that restarts at W1 hides its lines behind the first of each number
export function repeatedIds(
    item: string,
    homes: string[] = [],
    joined: string[] = [],
) {
    // a twin under the same stamp is one prompt recorded twice (a typo'd copy kept by append-only notes), not two wishes
    const entries = [
        ...item.matchAll(
            /^\s*[-*]?\s*(?:((?:PK|FRM|BYT)-\d+):)?(W\d+)\b(?:\s*(\([^)]*\)))?/gm,
        ),
    ]
        .filter(
            (m) =>
                joined.includes(m[1]?.toUpperCase() ?? '') ||
                !isForeign(m[1], homes),
        )
        .map(
            (m) =>
                `${keyOf(m[1], m[2] ?? '', joined)} ${m[3] ?? `#${m.index}`}`,
        );
    const ids = [...new Set(entries)].map((entry) => entry.split(' ')[0]);
    return [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
}

// the «## wish» block of a ticket body, up to the next heading
export function wishBlock(body: string) {
    return unwrapIds(
        /^## wish\s*$([\s\S]*?)(?=^## |(?![\s\S]))/im.exec(body)?.[1] ?? '',
    );
}

// a single id, bare or «PK-159:W3»; the ends of a range like «W1–W3» cite nothing, and a range never spans a line break;
// a bare cite is this home's, a prefixed one counts only when its home is in homes, else it is another item's
export function citedIds(
    draft: string,
    homes: string[] = [],
    joined: string[] = [],
) {
    const own = homes.map((home) => home.toUpperCase());
    const ids = new Set<string>();
    for (const [, home, id] of unwrapIds(draft).matchAll(
        /(?<!W?\d+[ \t]*[–-][ \t]*)(?:\b((?:PK|FRM|BYT|pk|frm|byt)-\d+):|(?<!:))\b(W\d+)\b(?![ \t]*[–-][ \t]*(?:(?:PK|FRM|BYT)-\d+:)?W?\d)/g,
    )) {
        if (!id) continue;
        if (home && joined.includes(home.toUpperCase()))
            ids.add(keyOf(home, id, joined));
        else if (!home || own.includes(home.toUpperCase())) ids.add(id);
    }
    return ids;
}

// a lane spec holds one section per chunk, each opening with its own «wish: <id>» line:
// the parts of the draft under this id's wish lines (the text above the first one joins the first part); a draft with none of them is whole
export function sectionsFor(draft: string, id: string) {
    // the id may be a ticket link: «wish: [FRM-4](https://…)»
    const parts = draft.split(/^(?=wish: *\[?(?:PK|FRM|BYT)-\d+)/im);
    const head = /^wish:/i.test(parts[0] ?? '') ? '' : (parts.shift() ?? '');
    if (parts.length === 0) return draft;
    const mine = new RegExp(`^wish: *\\[?${id}\\b`, 'i');
    const picked = parts
        .map((part, at) =>
            mine.test(part) ? (at === 0 ? head : '') + part : '',
        )
        .filter(Boolean);
    return picked.length > 0 ? picked.join('\n') : draft;
}

export function normalize(text: string) {
    return (
        text
            // linear escapes markdown it would otherwise render: \[ \] \_ \* \` \~ and the rest
            .replace(/\\([[\]_*`#~<>|+.!-])/g, '$1')
            // linear autolinks a bare id, url or domain as [text](<url>): its text is what was written
            .replace(/\[([^\]]*)\]\(<?[^)>\s]+>?\)|<(https?:[^>\s]+)>/g, '$1$2')
            // linear rewrites a bare issue url into [ID](url): both read as the id
            .replace(
                /https:\/\/linear\.app\/[\w-]+\/issue\/([A-Z]+-\d+)[^\s)]*/g,
                '$1',
            )
            .toLowerCase()
            .replace(/[«»“”]/g, '"')
            .replace(/[‘’]/g, "'")
            .replace(/\s+/g, ' ')
            .trim()
    );
}

// cited W-lines whose own text no draft carries
export function missingText(
    item: string,
    drafts: string[],
    homes: string[] = [],
    joined: string[] = [],
) {
    const text = drafts.join('\n');
    const body = normalize(text);
    const lines = wishLines(item, homes, joined);
    // an id a W-line's own words mention («moved here as its W14») rides the verbatim copy, never cites
    const quoted = citedIds([...lines.values()].join('\n'));
    return [...citedIds(text, homes, joined)].flatMap(
        (id): [string, string][] => {
            const words = lines.get(id);
            if (words === undefined)
                return quoted.has(id)
                    ? []
                    : [[id, '(no such W-line in the item)']];
            if (words === '') return [[id, '']];
            return body.includes(normalize(words)) ? [] : [[id, words]];
        },
    );
}

// the stub a wish keeps where a line moved: «moved → FRM-585:W19», the new home and its line
export function movedStub(text: string) {
    const match = /^moved\s*(?:→|->|to)\s*((?:PK|FRM|BYT)-\d+):(W\d+)\b/i.exec(
        text,
    );
    return match?.[1] && match[2]
        ? { home: match[1].toUpperCase(), id: match[2] }
        : null;
}

// a pocket item closed whole as «close: … PK-363:W1–W1166 moved to FRM-616»: the new home, which no line-by-line check follows
export function movedWhole(item: string, id: string) {
    const own = id.replace(/[^\w-]/g, '');
    return new RegExp(
        `^close:.*\\b${own}:W\\d+\\s*[–-]\\s*W\\d+ moved to ((?:PK|FRM|BYT)-\\d+)`,
        'im',
    )
        .exec(item)?.[1]
        ?.toUpperCase();
}

// one hop: a cited line that is a stub is checked at its new home; a home or line that cannot be matched is «not re-checked»
export function followMoved(
    missing: [string, string][],
    draft: string,
    lookup: (home: string, lineId: string) => string | undefined,
) {
    const body = normalize(draft);
    const rest: [string, string][] = [];
    const unchecked = new Set<string>();
    for (const [id, text] of missing) {
        const stub = movedStub(text);
        if (!stub) {
            rest.push([id, text]);
            continue;
        }
        const there = lookup(stub.home, stub.id);
        if (!there || movedStub(there)) unchecked.add(stub.home);
        else if (!body.includes(normalize(there)))
            rest.push([id, `${stub.home}:${stub.id} ${there}`]);
    }
    return { rest, unchecked: [...unchecked] };
}

// a line he settled elsewhere says so: «→ FRM-585» or «→ moved to FRM-585» (moved, answered, dropped on his word) is no loss for --all to red;
// the note sits outside his quote, so an arrow inside «…» or "…" is his words, never the note
const settledElsewhere = /→\s*(?:moved to\s+)?(?:PK|FRM|BYT)-\d+/;
const quotedWords = /«[^»]*»|“[^”]*”|"[^"]*"/g;
const isSettledElsewhere = (text: string) =>
    settledElsewhere.test(text.replace(quotedWords, ''));

export function uncovered(
    item: string,
    drafts: string[],
    homes: string[] = [],
    joined: string[] = [],
) {
    const cited = citedIds(drafts.join('\n'), homes, joined);
    return [...wishLines(item, homes, joined)].filter(
        ([id, text]) => !cited.has(id) && !isSettledElsewhere(text),
    );
}

// the uncovered ids whose own stamp «(YYYY-MM-DD» is on or after the date; a line with no stamp is no recent wish
export function uncoveredSince(
    since: string,
    item: string,
    drafts: string[],
    homes: string[] = [],
    joined: string[] = [],
) {
    const raw = wishRaw(item, homes, joined);
    return uncovered(item, drafts, homes, joined)
        .map(([id]) => id)
        .filter(
            (id) =>
                (raw.get(id)?.match(/^\((\d{4}-\d{2}-\d{2})/)?.[1] ?? '') >=
                since,
        );
}

// a flyway's old notes sit in its archive: the item reads with them
function pocketItems(root: string) {
    return pocketDirs.flatMap((dir) => {
        const abs = path.join(root, dir);
        if (!existsSync(abs)) return [];
        return readdirSync(abs).map((file): [string, string] => [
            file,
            `${readFileSync(path.join(abs, file), 'utf8')}\n${readArchive(path.join(root, 'pocket'), file.match(/^pk-\d+/i)?.[0] ?? '')}`,
        ]);
    });
}

// the PK ids of the pocket items whose «ticket:» or «moved to linear:» line names this FRM id
export function itemsForTicket(items: [string, string][], ticket: string) {
    return items
        .filter(([, text]) =>
            [...text.matchAll(TICKET_LINE)].some(
                ([, id]) => id?.toUpperCase() === ticket.toUpperCase(),
            ),
        )
        .map(([file]) => file.split(' - ')[0]?.toUpperCase() ?? file);
}

// a ticket's wish block read through x, undefined when the read fails
function linearWish(id: string) {
    try {
        const read = JSON.parse(
            execFileSync('x', ['linear', 'read', id], {
                encoding: 'utf8',
                timeout: 15_000,
            }),
        );
        return wishBlock(read.data.tickets[0].description ?? '');
    } catch {
        return undefined;
    }
}

function readItem(items: [string, string][], id: string) {
    return items.find(([file]) =>
        file.toLowerCase().startsWith(`${id.toLowerCase()} - `),
    )?.[1];
}

// a first use of a wish: a grill round, a brief or a spec, under any .scratch of frame, its worktrees or bytes
const FIRST_USE = /(?:^|\/)(?:grill-[\w-]*proposal|[\w-]*brief|spec)\.md$/;

export function weekDrafts(roots: string[], now = Date.now()) {
    const since = now - 7 * 24 * 60 * 60 * 1000;
    return roots
        .filter((root) => existsSync(root))
        .flatMap((root) =>
            globSync('**/.scratch/**/*.md', {
                cwd: root,
                exclude: (name) => name === 'node_modules' || name === '.git',
            }).map((rel) => path.join(root, rel)),
        )
        .filter(
            (file) => FIRST_USE.test(file) && statSync(file).mtimeMs >= since,
        )
        .sort();
}

const WISH_ID_LINE = /^wish: *\[?((?:PK|FRM|BYT)-\d+)/i;

// each home a draft's wish lines name, with its section, read the way wish-cover-on-write.sh reads it: the lines above
// the first wish line join its section, an id beside another on one line gets the whole draft; `none` only while no id
// line exists anywhere and a `wish: none` sits in the first 10 lines; undefined for neither
export function draftSections(text: string) {
    const lines = text.split('\n');
    const idLines = lines.filter((line) => WISH_ID_LINE.test(line));
    if (idLines.length === 0) {
        return lines.slice(0, 10).some((line) => /^wish: *none/i.test(line))
            ? ('none' as const)
            : undefined;
    }
    const sections = new Map<string, string>();
    let current = '';
    let pre = '';
    for (const line of lines) {
        current = WISH_ID_LINE.exec(line)?.[1]?.toUpperCase() ?? current;
        if (!current) {
            pre += `${line}\n`;
            continue;
        }
        sections.set(current, `${sections.get(current) ?? pre}${line}\n`);
    }
    for (const id of idLines.flatMap(
        (line) => line.toUpperCase().match(/\b(?:PK|FRM|BYT)-\d+\b/g) ?? [],
    ))
        if (!sections.has(id)) sections.set(id, text);
    return sections;
}

function auditWeek() {
    const home = homedir();
    const roots = [path.join(home, 'frame'), path.join(home, 'projects/bytes')];
    const scratch = mkdtempSync(path.join(tmpdir(), 'wish-audit-'));
    const rows = weekDrafts(roots).flatMap((file) => {
        const sections = draftSections(readFileSync(file, 'utf8'));
        if (sections === undefined) return [[file, '-', 'no wish line']];
        if (sections === 'none') return [[file, 'none', 'wish: none']];
        return [...sections].map(([id, section], i) => {
            const draft = path.join(scratch, `${i}-${id}.md`);
            writeFileSync(draft, section);
            const spec = path.join(path.dirname(file), 'spec.md');
            const drafts =
                file !== spec && existsSync(spec) ? [draft, spec] : [draft];
            const run = spawnSync(
                process.execPath,
                [import.meta.filename, id, ...drafts],
                { encoding: 'utf8', timeout: 60_000 },
            );
            const home = /moved, not re-checked: (\S+)/.exec(run.stdout)?.[1];
            if (run.status === 3 && home)
                return [file, id, `moved, not re-checked: ${home}`];
            return [file, id, run.status === 0 ? 'green' : 'red'];
        });
    });
    rmSync(scratch, { recursive: true });
    for (const row of rows) console.log(row.join('\t'));
    const red = rows.filter((row) => row[2] === 'red').length;
    console.log(
        `${rows.length} checked · ${rows.filter((row) => row[2] === 'green').length} green · ${red} red · ${rows.filter((row) => row[2]?.startsWith('moved, not re-checked')).length} moved, not re-checked · ${rows.filter((row) => row[1] === 'none').length} wish: none · ${rows.filter((row) => row[1] === '-').length} no wish line`,
    );
    process.exit(red > 0 ? 1 : 0);
}

if (import.meta.main) {
    const args = process.argv.slice(2);
    if (args[0] === '--audit-week') auditWeek();
    const all = args.includes('--all');
    const sinceAt = args.indexOf('--since');
    const since = sinceAt < 0 ? undefined : args[sinceAt + 1];
    const [id, ...draftPaths] = args.filter(
        (arg, at) =>
            arg !== '--all' &&
            at !== sinceAt &&
            (sinceAt < 0 || at !== sinceAt + 1),
    );
    if (!id || draftPaths.length === 0) {
        console.error(
            'usage: node script/wish-cover.ts <PK-N|FRM-N> [--all] [--since <YYYY-MM-DD>] <draft…>',
        );
        process.exit(2);
    }
    const items = pocketItems(path.resolve(import.meta.dirname, '..'));
    let item: string | undefined;
    const homes = [id];
    let joined: string[] = [];
    const isTicket = /^(FRM|BYT)-\d+$/i.test(id);
    if (isTicket) {
        try {
            const read = JSON.parse(
                execFileSync('x', ['linear', 'read', id], {
                    encoding: 'utf8',
                    timeout: 15_000,
                }),
            );
            const ticket = read.data.tickets[0];
            // a closed chunk's section in a lane spec is history: its wish was graded when it landed
            if (
                ['completed', 'canceled', 'duplicate'].includes(
                    ticket.stateType,
                )
            ) {
                if (since === undefined)
                    console.log(`✓ ${id}: ${ticket.state}, skipped`);
                process.exit(0);
            }
            item = wishBlock(ticket.description ?? '');
            // lines joined into the block keep their home's prefix and count as this ticket's, each by its whole id; a
            // pocket item standing in for an empty block quotes other homes' lines, which stay quotes
            joined = joinedPrefixes(item, homes);
        } catch (error) {
            if (since !== undefined) process.exit(0);
            console.error(`${id}: x linear read failed — ${error}`);
            process.exit(2);
        }
        // the ticket's block is the wish's home; one pocket item that carries it stands in only for a block with no W-lines
        if (wishLines(item, homes, joined).size === 0) {
            const owners = itemsForTicket(items, id);
            const owned =
                owners.length === 1 && owners[0]
                    ? readItem(items, owners[0])
                    : undefined;
            item = owned ?? item;
            if (owned && owners[0]) homes.push(owners[0]);
            if (owned) joined = [];
        }
    } else {
        item = readItem(items, id);
    }
    if (item === undefined) {
        if (since !== undefined) process.exit(0);
        console.error(`${id}: no pocket item`);
        process.exit(2);
    }
    const drafts = draftPaths.map((p) =>
        sectionsFor(readFileSync(p, 'utf8'), id),
    );
    // the since mode only flags: the hook reds nothing from it
    if (since !== undefined) {
        const left = uncoveredSince(since, item, drafts, homes, joined);
        if (left.length > 0)
            console.log(`• not in the draft: ${left.join(', ')}`);
        process.exit(0);
    }
    // a moved item replaces a red only: a check that still passes stays green
    const movedHome = movedWhole(item, id);
    const stopIfMoved = () => {
        if (!movedHome) return;
        console.log(`${id}: moved, not re-checked: ${movedHome}`);
        process.exit(3);
    };
    if (wishLines(item, homes, joined).size === 0) {
        console.error(
            isTicket
                ? `${id}: number the ticket's wish block into ${id}:W1… lines first`
                : `${id}: no W-lines — fold the wish into numbered ${id}:W1… lines first`,
        );
        process.exit(2);
    }
    const repeated = repeatedIds(item, homes, joined);
    if (repeated.length > 0) {
        stopIfMoved();
        console.log(
            `✗ ${id}: ${repeated.join(', ')} numbered twice — renumber the joined lines from the block's next free W`,
        );
        process.exit(1);
    }
    if (citedIds(drafts.join('\n'), homes, joined).size === 0) {
        stopIfMoved();
        console.log(`✗ ${id}: cites no W-line`);
        process.exit(1);
    }
    const linearHomes = new Map<string, string | undefined>();
    const { rest: missing, unchecked } = followMoved(
        missingText(item, drafts, homes, joined),
        drafts.join('\n'),
        (home, lineId) => {
            if (!/^(FRM|BYT)-/i.test(home))
                return wishLines(readItem(items, home) ?? '', [home]).get(
                    lineId,
                );
            if (!linearHomes.has(home)) linearHomes.set(home, linearWish(home));
            return wishLines(linearHomes.get(home) ?? '', [home]).get(lineId);
        },
    );
    const uncited = all ? uncovered(item, drafts, homes, joined) : [];
    if (missing.length + uncited.length > 0) stopIfMoved();
    const named = (lineId: string) =>
        lineId.includes(':') ? lineId : `${id}:${lineId}`;
    for (const [lineId, text] of missing)
        console.log(
            text === ''
                ? `✗ ${named(lineId)} has no text`
                : `✗ ${named(lineId)} text missing: ${text.slice(0, 60)}`,
        );
    for (const [lineId, text] of uncited)
        console.log(`✗ ${named(lineId)} uncited: ${text.slice(0, 60)}`);
    if (missing.length + uncited.length === 0) {
        if (unchecked.length > 0) {
            console.log(
                `${id}: moved, not re-checked: ${unchecked.join(', ')}`,
            );
            process.exit(3);
        }
        console.log(`${id}: every cited W-line's text is in the drafts`);
        process.exit(0);
    }
    console.log(
        `${id}: ${missing.length} W-line(s) reworded or dropped, ${uncited.length} uncited — copy the wish's words verbatim`,
    );
    process.exit(1);
}

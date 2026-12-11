// a live member whose thread name points at a closed or canceled ticket, or a merged or closed pr, is a stale name
// (FRM-744): one reader for the siesta's cheap pass and the lanes radar, red lines naming the rename door, never a rename
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const TICKET = /^(?:FRM|BYT|PK)-\d+$/;
const PR = /^#(\d+)$/;
const CLOSED_TICKET_TYPES = ['completed', 'canceled'];
const CLOSED_PR_STATES = ['MERGED', 'CLOSED'];
const READ_TIMEOUT_MS = 4000;

// the lines to print, one per live member with a stale name; none when every name is true. `claudeDir` holds `sessions/`.
// a state this cannot read is no line: a stale name is named only on a read that said closed
export function staleNameLines(claudeDir: string, states = readStates()) {
    const members = liveMembers(claudeDir).flatMap((member) => {
        const tail = member.name.split(' | ').at(-1)?.trim() ?? '';
        const pr = PR.exec(tail)?.[1];
        return TICKET.test(tail) || pr
            ? [{ ...member, pr, ticket: TICKET.test(tail) ? tail : undefined }]
            : [];
    });
    const tickets = states.tickets(members.flatMap((m) => m.ticket ?? []));
    return members.flatMap((member) => {
        const why = member.ticket
            ? closedTicket(member.ticket, tickets)
            : closedPr(member.pr ?? '', member.cwd, states);
        return why
            ? [
                  `🔴 «${member.name}» (pid ${member.pid}): ${why}; rename it: x thread rename '${member.name}' '<new name>'`,
              ]
            : [];
    });
}

const closedTicket = (id: string, tickets: Map<string, string>) =>
    CLOSED_TICKET_TYPES.includes(tickets.get(id) ?? '')
        ? `${id} is ${tickets.get(id)}`
        : undefined;
const closedPr = (number: string, cwd: string | undefined, states: States) => {
    const state = states.pr(number, cwd);
    return CLOSED_PR_STATES.includes(state ?? '')
        ? `pr #${number} is ${state?.toLowerCase()}`
        : undefined;
};

// the sessions file rows of a live process: its name and pid, the cwd a pr number is read in
function liveMembers(claudeDir: string) {
    const dir = join(claudeDir, 'sessions');
    if (!existsSync(dir)) return [];
    return readdirSync(dir)
        .filter((file) => file.endsWith('.json'))
        .flatMap((file) => {
            try {
                const row = JSON.parse(readFileSync(join(dir, file), 'utf8'));
                return typeof row.name === 'string' &&
                    typeof row.pid === 'number' &&
                    isAlive(row.pid)
                    ? [
                          {
                              cwd:
                                  typeof row.cwd === 'string'
                                      ? row.cwd
                                      : undefined,
                              name: row.name as string,
                              pid: row.pid as number,
                          },
                      ]
                    : [];
            } catch {
                return [];
            }
        });
}

function isAlive(pid: number) {
    try {
        process.kill(pid, 0);
        return true;
    } catch {
        return false;
    }
}

// the real reads: one `x linear read` for every ticket, `gh pr view` in the member's own folder; a fixture file named by
// THREAD_NAMES_STATES stands in for both: {"tickets": {"FRM-1": "completed"}, "prs": {"12": "MERGED"}}
function readStates(): States {
    const file = process.env.THREAD_NAMES_STATES;
    if (file) {
        const fixture = JSON.parse(readFileSync(file, 'utf8')) as {
            prs?: Record<string, string>;
            tickets?: Record<string, string>;
        };
        return {
            pr: (number) => fixture.prs?.[number],
            tickets: (ids) =>
                new Map(ids.map((id) => [id, fixture.tickets?.[id] ?? ''])),
        };
    }
    return {
        pr: (number, cwd) => {
            const out = spawnSync(
                'gh',
                ['pr', 'view', number, '--json', 'state', '--jq', '.state'],
                { cwd, encoding: 'utf8', timeout: READ_TIMEOUT_MS },
            );
            return out.status === 0 ? out.stdout.trim() : undefined;
        },
        tickets: (ids) => {
            if (!ids.length) return new Map();
            const out = spawnSync(
                'x',
                ['linear', 'read', ...new Set(ids), '--json'],
                {
                    encoding: 'utf8',
                    timeout: READ_TIMEOUT_MS,
                },
            );
            try {
                const read = JSON.parse(out.stdout) as {
                    data?: { tickets?: { id: string; stateType: string }[] };
                };
                return new Map(
                    (read.data?.tickets ?? []).map((t) => [t.id, t.stateType]),
                );
            } catch {
                return new Map();
            }
        },
    };
}

/* Types */
type States = {
    pr: (number: string, cwd: string | undefined) => string | undefined;
    tickets: (ids: string[]) => Map<string, string>;
};

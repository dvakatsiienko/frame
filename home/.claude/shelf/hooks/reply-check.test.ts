import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';

const HOOK = join(import.meta.dirname, 'reply-check.py');
let REMIND = '';
const SESSION = 'rc-test';

// the line the next prompt carries after a style miss; reading it consumes it, as the real prompt does
const nextPrompt = () =>
    execFileSync('python3', [HOOK, '--prompt'], { timeout: 10_000, 
        encoding: 'utf8',
        env: { ...process.env, REPLY_CHECK_REMIND: REMIND },
        input: JSON.stringify({ session_id: SESSION }),
    });

// the hook's stdout for one ended reply: empty when it lets the stop through
const stop = (reply: string) =>
    execFileSync('python3', [HOOK], { timeout: 10_000, 
        encoding: 'utf8',
        env: {
            ...process.env,
            REPLY_CHECK_LOG: join(mkdtempSync(join(tmpdir(), 'rc-')), 'log.tsv'),
            REPLY_CHECK_REMIND: REMIND,
        },
        input: JSON.stringify({
            last_assistant_message: reply,
            session_id: SESSION,
        }),
    });

// a line one test left unread is the next prompt's in another
beforeEach(() => {
    REMIND = mkdtempSync(join(tmpdir(), 'rc-remind-'));
});

describe('a wait named on a crow wake', () => {
    it('never blocks a 🔭 line on a crow wake, and reminds at the next prompt, once', () => {
        expect(stop('done.\n\n🔭 waiting on 🐦‍⬛ crow’s 22:16 wake')).toBe('');
        expect(nextPrompt()).toContain('a wake never holds the session');
        expect(nextPrompt()).toBe('');
    });

    it('passes prose that mentions the 🔭 rule and crow', () => {
        expect(stop('🔔 crow: my 🔭 line named its wake, and a wake holds nothing.')).toBe('');
    });

    it('passes a 🔭 line that waits on a real block', () => {
        expect(stop('done.\n\n🔭 waiting on ci for the pushed head')).toBe('');
    });

    it('passes an id in brackets after its meaning', () => {
        expect(stop('the trash ask (o56) is closed.')).toBe('');
        expect(nextPrompt()).toBe('');
    });

});

const stopAfter = (reply: string, transcript: string) =>
    execFileSync('python3', [HOOK], { timeout: 10_000, 
        encoding: 'utf8',
        env: {
            ...process.env,
            REPLY_CHECK_LOG: join(mkdtempSync(join(tmpdir(), 'rc-')), 'log.tsv'),
            REPLY_CHECK_REMIND: REMIND,
        },
        input: JSON.stringify({ last_assistant_message: reply, session_id: SESSION, transcript_path: transcript }),
    });

describe('a can’t about a signed-in page', () => {
    it('reminds the fleet Chrome at the next prompt', () => {
        expect(stop("I can't read the Console without your login.")).toBe('');
        expect(nextPrompt()).toContain('try the fleet Chrome first');
    });

    it.each([
        "the fleet Chrome failed too, so I can't read the billing page",
        "I can't merge it yet, ci is red",
    ])('passes «%s»', (reply) => {
        expect(stop(reply)).toBe('');
        expect(nextPrompt()).not.toContain('try the fleet Chrome first');
    });
});

describe('a step postponed with no blocker named', () => {
    it.each([
        'the two seals run at boot',
        "speak's seals: tomorrow",
    ])('reminds at the next prompt on «%s»', (reply) => {
        expect(stop(reply)).toBe('');
        expect(nextPrompt()).toContain('a step postponed with no blocker named');
    });

    it('known false positive: «At Boot the digest prints», a statement of fact with no «when », still reminds', () => {
        expect(stop('At Boot the digest prints')).toBe('');
        expect(nextPrompt()).toContain('a step postponed with no blocker named («At Boot»)');
    });

    it.each([
        'the seal waits for his three answers, tomorrow',
        'emoji reactions: tomorrow, as you said',
        "tomorrow's lanes are ready",
        'done.\n\n🔭 waiting on ci, the rest tomorrow',
        'run:\n\n```\nthe seals run at boot\n```',
    ])('passes «%s»', (reply) => {
        expect(stop(reply)).toBe('');
        expect(nextPrompt()).not.toContain('postponed with no blocker');
    });
});

// the log line for one ended reply, with the session's folder as cwd
const logged = (reply: string, cwd: string) => {
    const log = join(mkdtempSync(join(tmpdir(), 'rc-')), 'log.tsv');
    execFileSync('python3', [HOOK], { timeout: 10_000, 
        encoding: 'utf8',
        env: { ...process.env, REPLY_CHECK_LOG: log },
        input: JSON.stringify({ cwd, last_assistant_message: reply }),
    });
    try {
        return readFileSync(log, 'utf8');
    } catch {
        return '';
    }
};

// a turn as transcript lines: the prompt, then one assistant message per call list, each with its result
const turnWith = (...messages: { id: string; calls: { name: string; card?: string; input?: object }[] }[]) => {
    const path = join(mkdtempSync(join(tmpdir(), 'rc-')), 't.jsonl');
    const lines: unknown[] = [{ message: { content: 'proceed', role: 'user' }, type: 'user' }];
    for (const { id, calls } of messages) {
        lines.push({
            message: {
                content: calls.map(({ name, card, input }) => ({
                    input: input ?? (card ? { subagent_type: card } : {}),
                    name,
                    type: 'tool_use',
                })),
                id,
            },
            type: 'assistant',
        });
        lines.push({ message: { content: [{ type: 'tool_result' }] }, type: 'user' });
    }
    writeFileSync(path, `${lines.map((l) => JSON.stringify(l)).join('\n')}\n`);
    return path;
};
const wishkeeper = { card: 'wishkeeper', name: 'Agent' };

// a turn whose first assistant message prints text before a tool call, then the final reply
const turnWithText = (midText: string) => {
    const path = join(mkdtempSync(join(tmpdir(), 'rc-')), 't.jsonl');
    const lines: unknown[] = [
        { message: { content: 'proceed', role: 'user' }, type: 'user' },
        { message: { content: [{ text: midText, type: 'text' }, { input: {}, name: 'Bash', type: 'tool_use' }], id: 'm1' }, type: 'assistant' },
        { message: { content: [{ type: 'tool_result' }] }, type: 'user' },
    ];
    writeFileSync(path, `${lines.map((l) => JSON.stringify(l)).join('\n')}\n`);
    return path;
};
const longList = ['1. the first step of the plan, spelled out', '2. the second step of the plan, spelled out', '3. the third step of the plan, spelled out', 'x'.repeat(200)].join('\n');

describe('the never-reached text', () => {
    it('reminds when a long mid-turn block is missing from the last message', () => {
        stopAfter('done, all steps ran.', turnWithText(longList));
        expect(nextPrompt()).toContain('never reached dima');
    });

    it('passes when the last message repeats a line of it', () => {
        stopAfter('done:\n- the second step of the plan, spelled out', turnWithText(longList));
        expect(nextPrompt()).not.toContain('never reached dima');
    });

    it('passes a reply that closed its turn before a stop hook opened it again', () => {
        const path = turnWithText(longList);
        const lines = readFileSync(path, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
        lines.splice(1, 1, { message: { content: [{ text: longList, type: 'text' }], id: 'm1', stop_reason: 'end_turn' }, type: 'assistant' }, { message: { content: [{ input: {}, name: 'Bash', type: 'tool_use' }], id: 'm2' }, type: 'assistant' });
        writeFileSync(path, `${lines.map((l) => JSON.stringify(l)).join('\n')}\n`);
        stopAfter('reminders saved.', path);
        expect(nextPrompt()).not.toContain('never reached dima');
    });

    it('passes a short mid-turn update', () => {
        stopAfter('done.', turnWithText('checking the gate now, then the commit.'));
        expect(nextPrompt()).not.toContain('never reached dima');
    });
});

// a home whose thread record gives this session its role
const homeOf = (role: string) => {
    const home = mkdtempSync(join(tmpdir(), 'rc-home-'));
    mkdirSync(join(home, '.claude/shelf/fleet'), { recursive: true });
    writeFileSync(join(home, '.claude/shelf/fleet/threads.json'), JSON.stringify({ at: 1, threads: [{ role, sessionId: SESSION }], v: 1 }));
    return home;
};

// the log a reply leaves when its turn's transcript is known
const loggedAfter = (reply: string, transcript: string, extraEnv: Record<string, string> = {}) => {
    const log = join(mkdtempSync(join(tmpdir(), 'rc-')), 'log.tsv');
    execFileSync('python3', [HOOK], { timeout: 10_000,
        encoding: 'utf8',
        env: { ...process.env, REPLY_CHECK_LOG: log, REPLY_CHECK_REMIND: REMIND, ...extraEnv },
        input: JSON.stringify({ last_assistant_message: reply, session_id: SESSION, transcript_path: transcript }),
    });
    try {
        return readFileSync(log, 'utf8');
    } catch {
        return '';
    }
};
const loggedAs = (role: string, reply: string, transcript: string) => loggedAfter(reply, transcript, { REPLY_CHECK_HOME: homeOf(role) });
const noCalls = turnWith();

// clio's two replies dima caught on 2026-11-02 (transcript e1ac9b71), the claim paragraphs verbatim, a name cut
const caughtOnlyPath =
    'So the only path is Rockstar Support unlinking Steam, and both requests are with them. While you wait:\n- close this screen without «Resend code», so the quota doesn\'t run out again';
const caughtOneDoor =
    '**Every new-ticket form is down for you tonight**, so the 500 isn\'t tied to the linking form. Most likely it\'s the «maximum submissions» limit, which the site shows as a server error (inference). That leaves one door that works now: **reply to Rockstar\'s 11:44 email.** The reply text from my 19:27 message already says their form is broken.';

describe('the dead-end claim with no check (FRM-487)', () => {
    it.each([
        'the only door is the support form.',
        'so the only path is support.',
        'the only way in is a reinstall.',
        'that leaves one door left: the email.',
        'there is no other way to relink it.',
        'every form is down tonight.',
        'all the forms are down tonight.',
        'nothing works from here.',
        'that leaves one door: the email reply.',
    ])('logs «%s» and names it at the next prompt', (reply) => {
        expect(logged(reply, mkdtempSync(join(tmpdir(), 'rc-')))).toContain('dead-end\t');
        stop(reply);
        expect(nextPrompt()).toContain('no check in its sentence');
    });

    it.each([
        'I tried the reinstall, and the only path left is support.',
        'the only path is support: `x linear read FRM-1` shows both requests closed.',
        'the only path is support (inference).',
        'every form is down tonight, tested on three forms.',
    ])('passes «%s», the check inside the claim’s sentence', (reply) => {
        expect(logged(reply, mkdtempSync(join(tmpdir(), 'rc-')))).toBe('');
    });

    it.each([
        'the guard reads `rules.ts`. so the only path is support.',
        'see [the form](https://example.com/form). so the only path is support.',
        'the cause is the limit (inference). so the only path is support.',
    ])('logs «%s», the clear in another sentence', (reply) => {
        expect(logged(reply, mkdtempSync(join(tmpdir(), 'rc-')))).toContain('dead-end\t');
    });

    it.each([
        '**the only path is support.** I tried the reinstall.',
        'the only path is support.) I tried the reinstall.',
        'the only path is support.» I tried the reinstall.',
        'the only path is support, not tested.',
        'the only path is support, never tested.',
        'everything is down tonight.',
    ])('logs «%s», no check of its own', (reply) => {
        expect(logged(reply, mkdtempSync(join(tmpdir(), 'rc-')))).toContain('dead-end\t');
    });

    it.each([
        'that is not the only way in.',
        'it isn\'t the only path.',
        'replies saying «only door» or «nothing works» get flagged.',
        'the only path is support: `x linear read a. b` shows both closed.',
        'the only way is a cli call, e.g. `x linear read FRM-1` returns 500.',
        '- the only path is support,\n  `x linear read FRM-1` shows both closed',
    ])('passes «%s»', (reply) => {
        expect(logged(reply, mkdtempSync(join(tmpdir(), 'rc-')))).toBe('');
    });

    it('logs a claim whose only backtick names no command', () => {
        expect(logged('the only path is `support`.', mkdtempSync(join(tmpdir(), 'rc-')))).toContain('dead-end\t');
    });

    it.each([
        ['15:18 «only path»', caughtOnlyPath, 'only path'],
        ['19:35 «one door left»', caughtOneDoor, 'leaves one door'],
    ])('flags the caught %s reply', (_, reply, claim) => {
        expect(logged(reply, mkdtempSync(join(tmpdir(), 'rc-')))).toContain(`dead-end\t${claim}`);
    });
});

describe('a done-state claim with no read', () => {
    it.each(['I sent you both screenshots.', 'the 8 gaps are now fixed.', 'Both servers are already stopped.', "I've queued it for Monday.", 'the two pings were sent.'])(
        'logs «%s» in a turn with no read',
        (reply) => {
            expect(loggedAfter(reply, noCalls)).toContain('state-unread\t');
        },
    );

    it.each(['Bash', 'Read', 'mcp__linear__get_issue'])('passes the claim in a turn with a %s call', (name) => {
        expect(loggedAfter('Both servers are already stopped.', turnWith({ calls: [{ name }], id: 'm1' }))).toBe('');
    });

    it.each(['the ping was not sent.', 'nothing is fixed yet.', 'a fixed date stays.', 'it stopped raining.', 'the `stopped` state.'])('passes «%s»', (reply) => {
        expect(loggedAfter(reply, noCalls)).toBe('');
    });
});

describe('a landed claim with no git read (o185)', () => {
    const gitRead = (command: string) => turnWith({ calls: [{ input: { command }, name: 'Bash' }], id: 'm1' });

    it.each([
        'everything is saved.',
        'both are pushed now.',
        'it was committed and pushed.',
        'the fix is pushed.',
        'the fix is on origin/main.',
        'it landed on main.',
        'The three new rules are on main.',
        'the fix is on `origin/main`.',
        'it landed on `main`.',
    ])('logs «%s» in a turn with no git read', (reply) => {
        expect(loggedAfter(reply, noCalls)).toContain('landed-unread\t');
    });

    it.each(['git log --oneline -1', 'git status -sb', 'git branch -r --contains 710bff96', 'x lane push --apply', 'x lane commit m.txt a.ts'])(
        'passes the claim in a turn that ran «%s»',
        (command) => {
            expect(loggedAfter('everything is pushed.', gitRead(command))).toBe('');
        },
    );

    it('counts a Bash call that is not a git read as no read', () => {
        expect(loggedAfter('everything is pushed.', gitRead('ls -la'))).toContain('landed-unread\t');
    });

    it('passes the claim inside a fence or inline code', () => {
        expect(loggedAfter('```\neverything is pushed\n```\nsee `it is pushed`.', noCalls)).toBe('');
    });

    it.each(['it is not pushed yet.', 'nothing is committed.', 'it was never pushed.'])('passes the negated «%s»', (reply) => {
        expect(loggedAfter(reply, noCalls)).toBe('');
    });

    describe('a commit or push said to be waiting', () => {
        const sent = (message: string) => turnWith({ calls: [{ input: { message, to: 'codie' }, name: 'SendMessage' }], id: 'm1' });
        const read = (name: string, input: object) => turnWith({ calls: [{ input, name }], id: 'm1' });

        it.each(['my commit is waiting in the queue.', 'the push is still running.', 'my commit waits in the gate queue.', 'the commit is queued.'])(
            'logs «%s» in the reply with no read',
            (reply) => {
                expect(loggedAfter(reply, noCalls)).toContain('landed-unread\t');
            },
        );

        it('logs the phrase lowercased', () => {
            expect(loggedAfter('My Commit is waiting in the queue.', noCalls)).toContain('landed-unread\tmy commit is waiting');
        });

        it('logs the claim in a SendMessage text', () => {
            expect(loggedAfter('sent.', sent('my commit is waiting in the queue, then the push.'))).toContain('landed-unread\tmy commit is waiting');
        });

        it.each([
            ['Read', { file_path: '/private/tmp/claude/x/tasks/x.output' }],
            ['Bash', { command: 'tail -5 /private/tmp/claude/x/tasks/x.output' }],
            ['Read', { file_path: '/tmp/gate.log' }],
            ['Bash', { command: 'git log --oneline -1' }],
        ])('passes the claim after a %s read of %j', (name, input) => {
            expect(loggedAfter('my commit is waiting in the queue.', read(name, input))).toBe('');
            const both = turnWith({ calls: [{ input, name }, { input: { message: 'the push is still running' }, name: 'SendMessage' }], id: 'm1' });
            expect(loggedAfter('sent.', both)).toBe('');
        });

        it('counts a Read of a file that is no job output as no read', () => {
            expect(loggedAfter('my commit is waiting in the queue.', read('Read', { file_path: '/tmp/tasks/x.txt' }))).toContain('landed-unread\t');
        });

        it('logs the real line of 25 Nov 18:41, a comma before «waiting»', () => {
            expect(loggedAfter('sent.', sent('both files are in my commit, waiting in the gate queue since 18:39.'))).toContain('landed-unread\tmy commit, waiting');
        });

        it.each([
            { command: 'timeout 900 x lane commit /tmp/m.txt -- a.md > /tmp/c.log 2>&1' },
            { command: 'trash /tmp/c.log' },
            { command: 'x lane push --apply' },
        ])('counts %j as no read of the wait', (input) => {
            expect(loggedAfter('my commit is waiting in the queue.', read('Bash', input))).toContain('landed-unread\t');
        });

        it('keeps the old claim flagged after a job read, only git clears it', () => {
            expect(loggedAfter('everything is pushed.', read('Read', { file_path: '/tmp/tasks/x.output' }))).toContain('landed-unread\t');
        });

        it.each([
            'waiting on the herdr lane.',
            "the codie's commit is waiting in the queue.",
            'a commit is waiting in the queue.',
            'the commit hook is running.',
            'the push is not running.',
        ])('passes «%s», no my or the right before commit or push', (reply) => {
            expect(loggedAfter(reply, noCalls)).toBe('');
        });

        it('passes the claim inside a fence or inline code, and a SendMessage that holds no claim', () => {
            expect(loggedAfter('```\nmy commit is waiting\n```\nsee `the push is running`.', noCalls)).toBe('');
            expect(loggedAfter('sent.', sent('waiting on the herdr lane'))).toBe('');
        });
    });
});

describe('an ask that points at a reply not written yet', () => {
    const ask = (op: object) => turnWith({ calls: [{ input: op, name: 'mcp__x-mod-stash__orbit' }], id: 'm1' });

    it.each([
        { asks: [{ pick: 'a', text: 'close it?', why: 'its nine questions are printed now' }], op: 'add' },
        { id: 'o2', op: 'follow', pick: 'a', text: 'close it, leftovers homed as in my reply?', why: 'asked' },
    ])('logs the ask', (op) => {
        expect(loggedAfter('asked.', ask(op))).toContain('printed-early\t');
    });

    it('passes an ask that points at nothing', () => {
        expect(loggedAfter('asked.', ask({ asks: [{ pick: 'a', text: 'close it?', why: 'built and live' }], op: 'add' }))).toBe('');
    });
});

describe('a printed grill question with no ask', () => {
    const grillAdd = (text: string) => turnWith({ calls: [{ input: { asks: [{ pick: 'a', text }], op: 'add' }, name: 'mcp__x-mod-stash__orbit' }], id: 'm1' });

    it('logs a printed ❓ **Q1** with no orbit ask that turn', () => {
        expect(loggedAfter('🔥 grill:\n❓ **Q1, what starts it**: closes?', grillAdd('push FRM-1?'))).toContain('grill-unasked\t');
    });

    it('passes a printed ❓ **Q1** beside its Q1 ask', () => {
        expect(loggedAfter('🔥 grill:\n❓ **Q1, what starts it**: closes?', grillAdd('Q1 what starts it'))).not.toContain('grill-unasked\t');
    });

});

describe('the siesta freebie', () => {
    it('reminds when the wishkeeper spawn is followed only by orbit and wrap-up', () => {
        const t = turnWith({ calls: [wishkeeper], id: 'm1' }, { calls: [{ name: 'mcp__x-mod-stash__orbit' }, { name: 'mcp__ccd_turn__wrap_up' }], id: 'm2' });
        stopAfter('siesta running.', t);
        expect(nextPrompt()).toContain('start the siesta freebie');
    });

    it('passes a freebie started in the same message as the spawn', () => {
        const t = turnWith({ calls: [{ name: 'Bash' }, wishkeeper], id: 'm1' }, { calls: [{ name: 'mcp__ccd_turn__wrap_up' }], id: 'm2' });
        stopAfter('siesta running.', t);
        expect(nextPrompt()).not.toContain('siesta freebie');
    });

    it('passes a freebie started after the spawn', () => {
        const t = turnWith({ calls: [wishkeeper], id: 'm1' }, { calls: [{ name: 'Edit' }], id: 'm2' });
        stopAfter('siesta running.', t);
        expect(nextPrompt()).not.toContain('siesta freebie');
    });

    it('passes a turn with no wishkeeper, and a helper spawn alone', () => {
        stopAfter('done.', turnWith({ calls: [{ card: 'helper-lite', name: 'Agent' }], id: 'm1' }));
        expect(nextPrompt()).not.toContain('siesta freebie');
    });
});

// a turn that printed `midText` before a tool call and sent `asks` to orbit, then ended on the reply under test
const turnWithRound = (midText: string, asks: string[] = []) => {
    const path = join(mkdtempSync(join(tmpdir(), 'rc-')), 't.jsonl');
    const lines: unknown[] = [
        { message: { content: 'proceed', role: 'user' }, type: 'user' },
        {
            message: {
                content: [
                    { text: midText, type: 'text' },
                    { input: { asks: asks.map((text) => ({ pick: 'yes', text })), op: 'add' }, name: 'mcp__x-mod-stash__orbit', type: 'tool_use' },
                ],
                id: 'm1',
            },
            type: 'assistant',
        },
        { message: { content: [{ type: 'tool_result' }] }, type: 'user' },
    ];
    writeFileSync(path, `${lines.map((l) => JSON.stringify(l)).join('\n')}\n`);
    return path;
};
const stopEvent = (reply: string, transcript: string, again = false) =>
    execFileSync('python3', [HOOK], {
        encoding: 'utf8',
        env: { ...process.env, REPLY_CHECK_LOG: join(mkdtempSync(join(tmpdir(), 'rc-')), 'log.tsv'), REPLY_CHECK_REMIND: REMIND },
        input: JSON.stringify({ last_assistant_message: reply, session_id: SESSION, stop_hook_active: again, transcript_path: transcript }),
        timeout: 10_000,
    });
const round = '❓ **Q1** - **the name**: which one?\n\n➡️ the first\n\n---\n\n❓ **Q2** - **the order**: mods first?\n\n➡️ yes';
const topSeven = [1, 2, 3, 4, 5, 6, 7].map((n) => `${n}. ⭐ 🐋 — **name-${n}**: reads well`).join('\n');

describe('a round left out of the closing message (FRM-495)', () => {
    it('refuses the turn end when a grill round sat only between tool calls', () => {
        const out = stopEvent('the round is on your deck.', turnWithRound(round));
        expect(JSON.parse(out)).toMatchObject({ decision: 'block' });
        expect(out).toContain('Q1');
        expect(out).toContain('Q2');
    });

    it('refuses when the round reached only orbit, and names the question the reply dropped', () => {
        const out = stopEvent('❓ **Q1** - **the name**: which one?\n\n➡️ the first', turnWithRound('working.', ['Q1 the name', 'Q2 the order']));
        expect(JSON.parse(out).reason).toContain('Q2');
        expect(JSON.parse(out).reason).not.toContain('Q1,');
    });

    it('refuses a top 7 shown mid-turn or asked in orbit and missing from the reply', () => {
        expect(stopEvent('seven names are up.', turnWithRound(topSeven))).toContain('the top 7');
        expect(stopEvent('seven names are up.', turnWithRound('working.', ['top 7 names for the seat folder']))).toContain('the top 7');
    });

    it('ends clean when the closing message carries the whole round', () => {
        expect(stopEvent(round, turnWithRound(round, ['Q1 the name', 'Q2 the order']))).toBe('');
        expect(stopEvent(topSeven, turnWithRound('working.', ['top 7 names for the seat folder']))).toBe('');
    });

    it('refuses once only: the re-stop passes, so a turn never loops', () => {
        expect(stopEvent('the round is on your deck.', turnWithRound(round), true)).toBe('');
    });

    it('stays silent on a turn with no round', () => {
        expect(stopEvent('done.', turnWithRound('checking the gate.', ['close FRM-1: landed']))).toBe('');
    });
});

describe('a verdict word printed plain (FRM-495)', () => {
    it('reminds on an unbolded badge and on a bare clean beside sixth sense', () => {
        stop('sixth sense said 🌼 clean on round 2.');
        expect(nextPrompt()).toContain('verdict word printed plain');
        stop('sixth sense is clean at 2 rounds.');
        expect(nextPrompt()).toContain('verdict word printed plain');
    });

    it('passes the bold form, a typecheck clean and a clean tree', () => {
        stop('sixth sense said **🌼 clean** on round 2.');
        expect(nextPrompt()).not.toContain('verdict word');
        stop('typecheck clean, and sixth sense starts its read; the tree is clean.');
        expect(nextPrompt()).not.toContain('verdict word');
    });
});

// a turn opened by `opener` (dima's prompt or a peer's wake) that added one orbit ask carrying `note`
const turnOpenedBy = (opener: string, note = '') => {
    const path = join(mkdtempSync(join(tmpdir(), 'rc-')), 't.jsonl');
    const lines: unknown[] = [
        { message: { content: opener, role: 'user' }, type: 'user' },
        {
            message: {
                content: [{ input: { asks: [{ hiddenNote: note, pick: 'yes', text: 're-sign FRM-1: the flyway fix' }], op: 'add' }, name: 'mcp__x-mod-stash__orbit', type: 'tool_use' }],
                id: 'm1',
            },
            type: 'assistant',
        },
        { message: { content: [{ type: 'tool_result' }] }, type: 'user' },
    ];
    writeFileSync(path, `${lines.map((l) => JSON.stringify(l)).join('\n')}\n`);
    return path;
};
const peerWake = 'Another Claude session sent a message: <cross-session-message from="x">[done]</cross-session-message>';

describe('an estimate with no member read', () => {
    it.each(['about an hour left on the lane.', '~35 min to go.', 'the lane needs 3 hours.', 'it lands by 22:10.', 'earliest tomorrow.'])('logs «%s» and hints', (reply) => {
        expect(loggedAfter(reply, noCalls)).toContain('estimate-unread\t');
        expect(nextPrompt()).toContain('an estimate with no member read');
    });

    it('passes an estimate in a turn a member message opened', () => {
        expect(loggedAfter('about an hour left on the lane.', turnOpenedBy(peerWake))).toBe('');
    });

    it('passes an estimate in a turn that asked a member', () => {
        expect(loggedAfter('about an hour left on the lane.', turnWith({ calls: [{ input: { message: 'your count?', to: 'codie' }, name: 'SendMessage' }], id: 'm1' }))).toBe('');
    });

    it('passes an estimate labelled «my guess»', () => {
        expect(loggedAfter('my guess: about an hour left on the lane.', noCalls)).toBe('');
    });
});

describe('a round or a proposal dima never sees (FRM-495)', () => {
    it('reminds when a round closes a turn a peer started, and stays silent in a turn dima started', () => {
        expect(stopEvent(round, turnOpenedBy(peerWake))).toBe('');
        expect(nextPrompt()).toContain('reprint it whole');
        stopEvent(round, turnOpenedBy('grill me on the flyways'));
        expect(nextPrompt()).not.toContain('reprint it whole');
    });

    it.each(['board', 'deck'])('reminds when the reply points at the %s and the proposal sits only in a hidden note', (name) => {
        stopEvent(`the re-sign is on the ${name}.`, turnOpenedBy('propose how to fix flyways', 'n'.repeat(320)));
        expect(nextPrompt()).toContain('hidden note');
    });

    it('passes a short hidden note, and a reply that prints its proposal at length', () => {
        stopEvent('the re-sign is on the deck.', turnOpenedBy('propose how to fix flyways', 'a tick = his sign'));
        expect(nextPrompt()).not.toContain('hidden note');
        stopEvent(`the fix, whole: ${'a flyway line ticks the turn it finishes. '.repeat(20)} it is on the deck.`, turnOpenedBy('propose how to fix flyways', 'n'.repeat(320)));
        expect(nextPrompt()).not.toContain('hidden note');
    });
});

const taskWake = '<task-notification><task-id>b1</task-id><status>completed</status></task-notification>';

describe('a wake that only reports a commit or push (dima o154)', () => {
    const quiet = 'committed and pushed: main matches origin';

    it('logs the line and reminds at the next prompt when a wake only reports the push', () => {
        expect(loggedAs('coordinator', quiet, turnOpenedBy(taskWake))).toContain('quiet-wake');
        expect(nextPrompt()).toContain('prints nothing, now or later');
    });

    it('stays silent when a finding sits beside the push', () => {
        const found = 'pushed, but the gate refused the first commit on a red test; fixed in the second.';
        expect(loggedAs('coordinator', found, turnOpenedBy(taskWake))).not.toContain('quiet-wake');
        expect(nextPrompt()).not.toContain('prints nothing, now or later');
    });

    it.each([
        'couldn’t push: the hook exited 1',
        'the push did not go through',
        'push denied by the pre-push gate',
        'the commit gate timed out',
    ])('stays silent when the push failed: %s', (failed) => {
        expect(loggedAs('coordinator', failed, turnOpenedBy(taskWake))).not.toContain('quiet-wake');
    });

    it('stays silent in a turn dima started', () => {
        expect(loggedAs('coordinator', quiet, turnOpenedBy('push it'))).not.toContain('quiet-wake');
        expect(nextPrompt()).not.toContain('prints nothing, now or later');
    });

    it('stays silent on a wake reply that says more than 450 characters', () => {
        const long = `pushed. ${'the batch landed in order, each commit on origin. '.repeat(10)}`;
        expect(loggedAs('coordinator', long, turnOpenedBy(taskWake))).not.toContain('quiet-wake');
    });

    it('stays silent on a wake reply with no commit or push in it', () => {
        expect(loggedAs('coordinator', 'the tests pass on the second try.', turnOpenedBy(taskWake))).not.toContain('quiet-wake');
    });
});

describe('the woken-turn line, before the reply (FRM-721)', () => {
    const promptOf = (prompt: string) =>
        execFileSync('python3', [HOOK, '--prompt'], {
            timeout: 10_000,
            encoding: 'utf8',
            env: { ...process.env, REPLY_CHECK_REMIND: mkdtempSync(join(tmpdir(), 'rc-wake-')) },
            input: JSON.stringify({ prompt, session_id: 'rc-wake' }),
        });

    it('opens a woken turn with the one-line rule', () => {
        expect(promptOf('<task-notification>\n<task-id>b1</task-id>')).toContain('woken turn: nothing for him');
    });

    it('opens a parked-lane or quiet notice from the plugin with it too', () => {
        expect(
            promptOf('The x-mod-stash plugin sent a message:\n🅿️ parked lane: «mods — safer, quieter mods» has open steps'),
        ).toContain('woken turn: nothing for him');
        expect(promptOf('The x-mod-stash plugin sent a message:\n🤫 quiet: one ping held')).toContain(
            'woken turn: nothing for him',
        );
    });

    it('stays silent on his orbit tick carried by the plugin', () => {
        expect(
            promptOf('The x-mod-stash plugin sent a message:\norbit: dima marked an ask. answer each in this reply'),
        ).toBe('');
    });

    // any emoji may head it after a swap in the emoji store, «?» when the store did not read (FRM-759)
    it.each(['🍕', '💨', '🍇', '🐦‍🔥', '🇺🇦', '1️⃣', '?'])('stays silent on his %s words joined through the plugin', (mark) => {
        expect(
            promptOf(`The x-mod-stash plugin sent a message:\n${mark} dima wrote this in herdr while you worked`),
        ).toBe('');
    });

    it('stays silent on several of his words joined at once', () => {
        expect(
            promptOf('The x-mod-stash plugin sent a message:\n🍕 dima wrote these 2, in order, in herdr while you worked'),
        ).toBe('');
    });

    it.each(['📌 dima wrote «go» on the pr', '? dima wrote it, not me', 'so dima wrote this in herdr while you worked'])(
        'a member quoting him keeps the turn woken: %s',
        (line) => {
            expect(promptOf(`Another Claude session sent a message:\n${line}`)).toContain('woken turn: nothing for him');
        },
    );

    it('stays silent on a prompt dima typed', () => {
        expect(promptOf('empty your message box first')).toBe('');
    });
});

describe('the comms batch hints (FRM-721)', () => {
    const chatter = `the lane moved on. ${'the member read its spec and started the next slice. '.repeat(8)}`;

    it('logs a long woken-turn reply with nothing for him (P1)', () => {
        expect(loggedAs('wing', chatter, turnOpenedBy(peerWake))).toContain('woken-noise');
        expect(nextPrompt()).toContain('a turn dima did not start');
    });

    it('passes the same reply with a question for him, and in a turn he started (P1)', () => {
        expect(loggedAs('wing', `${chatter} go on?`, turnOpenedBy(peerWake))).not.toContain('woken-noise');
        expect(loggedAs('wing', chatter, turnOpenedBy('how is the lane?'))).not.toContain('woken-noise');
    });

    // his tick or herdr line rides a plugin message: the answer he asked for may be long
    it.each(['orbit: dima marked an ask. answer each in this reply', '🍕 dima wrote this in herdr while you worked'])(
        'passes the same reply to his own words carried by the plugin: %s (P1)',
        (line) => {
            expect(loggedAs('wing', chatter, turnOpenedBy(`The x-mod-stash plugin sent a message:\n${line}`))).not.toContain('woken-noise');
        },
    );

    it('logs a done list of own steps, and passes one status line or a line for him (P2)', () => {
        expect(loggedAfter('- committed the fix\n- pushed main', turnOpenedBy('go'))).toContain('chore-news');
        expect(loggedAfter('pushed main.', turnOpenedBy('go'))).not.toContain('chore-news');
        expect(loggedAfter('- committed the fix\n- pushed, so you can try it', turnOpenedBy('go'))).not.toContain('chore-news');
    });

    // dima's prompt, then two woken turns in a row, opened by `first` and `last`
    const pile = (first = taskWake, last = peerWake) => {
        const path = join(mkdtempSync(join(tmpdir(), 'rc-')), 't.jsonl');
        const lines = [
            { message: { content: 'how are the lanes?', role: 'user' }, type: 'user' },
            { message: { content: [{ text: 'all three run.', type: 'text' }], id: 'a1' }, type: 'assistant' },
            { message: { content: first, role: 'user' }, type: 'user' },
            { message: { content: [{ text: 'the deploy is ready.', type: 'text' }], id: 'a2' }, type: 'assistant' },
            { message: { content: last, role: 'user' }, type: 'user' },
        ];
        writeFileSync(path, `${lines.map((l) => JSON.stringify(l)).join('\n')}\n`);
        return path;
    };

    it('logs a second long woken-turn reply before his answer, and passes the first or one short line (P4)', () => {
        const long = 'the round is clean and the next one starts. '.repeat(5);
        expect(loggedAs('wing', long, pile())).toContain('woken-pile');
        expect(loggedAs('wing', 'the round is clean.', pile())).not.toContain('woken-pile');
        expect(loggedAs('wing', long, turnOpenedBy(peerWake))).not.toContain('woken-pile');
    });

    it('starts the pile over at his tick carried by the plugin (P4)', () => {
        const ticked = 'The x-mod-stash plugin sent a message:\norbit: dima marked an ask. answer each in this reply';
        expect(loggedAs('wing', 'the round is clean and the next one starts. '.repeat(5), pile(ticked))).not.toContain('woken-pile');
    });

    // the third woken turn in a row since dima's prompt, its one reply breaking two woken rules
    it.each([
        ['coordinator', 1],
        ['codie', 0],
    ])('gives one reply of a %s that breaks two woken rules %i flag', (role, flags) => {
        expect(loggedAs(role, chatter, pile()).split('\n').filter((line) => /woken-|quiet-wake/.test(line))).toHaveLength(flags);
    });

    it('names the first of the three woken rules a reply breaks: quiet-wake, then woken-noise', () => {
        const rule = (reply: string, last: string) => /woken-\w+|quiet-wake/.exec(loggedAs('wing', reply, pile(taskWake, last)))?.[0];
        const commitNews = `committed and pushed. ${'the member read its spec and went on. '.repeat(8)}`;
        expect([rule(commitNews, taskWake), rule(chatter, peerWake)]).toEqual(['quiet-wake', 'woken-noise']);
    });
});

describe('a codie parked on a promise (FRM-745)', () => {
    const asRole = (role: string) => {
        const home = homeOf(role);
        return (reply: string, calls: { name: string; input?: object }[] = [{ name: 'Edit' }], again = false) =>
            execFileSync('python3', [HOOK], {
                encoding: 'utf8',
                env: { ...process.env, REPLY_CHECK_HOME: home, REPLY_CHECK_LOG: join(home, 'log.tsv'), REPLY_CHECK_REMIND: REMIND },
                input: JSON.stringify({ last_assistant_message: reply, session_id: SESSION, stop_hook_active: again, transcript_path: turnWith({ calls, id: 'm1' }) }),
                timeout: 10_000,
            });
    };
    const promise = 'the ticket read is done.\n\nmeanwhile I\'m fixing the second test.';

    it('hints once and lets the turn go on when the last message promises work and names no wait', () => {
        const out = asRole('codie')(promise);
        expect(JSON.parse(out)).toMatchObject({ decision: 'block' });
        expect(JSON.parse(out).reason).toContain('names no wait');
    });

    it('hints on the real miss of 11 Dec, where «the reviewer» is no wait', () => {
        const real = "I'll get the close-question shot another way, without needing your hands. Meanwhile I'm fixing what the reviewer found in the new antenna rows. The main one: in folded rows, dragging a thread past one that needs you lands in the wrong place.";
        expect(asRole('codie')(real)).toContain('block');
    });

    it('hints on «next I\'ll» too', () => {
        expect(asRole('codie')('red proof done. next I\'ll commit it.')).toContain('block');
    });

    it('hints once only: the re-stop passes', () => {
        expect(asRole('codie')(promise, [{ name: 'Edit' }], true)).toBe('');
    });

    it('passes a last line that names a wait', () => {
        const stopAs = asRole('codie');
        expect(stopAs('meanwhile I\'m fixing the test, waiting on sixth sense for round 2.')).toBe('');
        expect(stopAs('next I\'ll push.\n\n🔭 waiting on **🙋‍♂️ dima**')).toBe('');
        expect(stopAs('next I\'ll rerun it, once the ci run on the head ends.')).toBe('');
    });

    it('passes a message with no promise, and a promise only quoted', () => {
        const stopAs = asRole('codie');
        expect(stopAs('done: the hook hints once.')).toBe('');
        expect(stopAs('the hook hints on «meanwhile I\'m fixing» and `next I\'ll commit`.')).toBe('');
        expect(stopAs('next I\'ll fix it.\n\nfixed in the last commit: the gate is green.')).toBe('');
    });

    it('passes a promise backed by a monitor or a background job armed that turn', () => {
        const stopAs = asRole('codie');
        expect(stopAs(promise, [{ name: 'Monitor' }])).toBe('');
        expect(stopAs(promise, [{ input: { run_in_background: true }, name: 'Bash' }])).toBe('');
    });

    it('passes a session that is not a codie', () => {
        expect(asRole('coordinator')(promise)).toBe('');
        expect(asRole('sixth-sense')(promise)).toBe('');
    });

    it('passes a session with no thread record', () => {
        expect(stopEvent(promise, turnWith({ calls: [{ name: 'Edit' }], id: 'm1' }))).toBe('');
    });
});

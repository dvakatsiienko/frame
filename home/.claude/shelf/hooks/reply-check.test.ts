import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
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
            REPLY_CHECK_NOW: '15:10',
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

describe('the · rule', () => {
    it('lets a ·-joined list through and reminds at the next prompt, once', () => {
        expect(stop('the crew: 🐜 chores · 🐝 researcher · 🦡 retro')).toBe('');
        expect(nextPrompt()).toContain('one bullet per item');
        expect(nextPrompt()).toBe('');
    });

    it('passes the same items as bullets', () => {
        expect(stop('the crew:\n- 🐜 chores\n- 🐝 researcher\n- 🦡 retro')).toBe('');
    });

    it('passes a · inside a fence, inline code or the 📄 line', () => {
        const reply = [
            'done.',
            '```\nlane\n1. a · b ➡️ yes\n```',
            'the hook printed `a · b` as asked.',
            '📄 last report: **mods** · 15:09',
        ].join('\n\n');
        expect(stop(reply)).toBe('');
    });

    it('never blocks a 🔭 line on a crow wake, and reminds at the next prompt', () => {
        expect(stop('done.\n\n🔭 waiting on 🐦‍⬛ crow’s 22:16 wake')).toBe('');
        expect(nextPrompt()).toContain('a wake never holds the session');
    });

    it('passes prose that mentions the 🔭 rule and crow', () => {
        expect(stop('🔔 crow: my 🔭 line named its wake, and a wake holds nothing.')).toBe('');
    });

    it('passes a 🔭 line that waits on a real block', () => {
        expect(stop('done.\n\n🔭 waiting on ci for the pushed head')).toBe('');
    });

    it('passes a measure told as a plain sentence', () => {
        expect(stop('the trial: 61 of 68 rounds found a high.')).toBe('');
        expect(nextPrompt()).toBe('');
    });

    it('passes a claim whose check is told in plain words, and an id in brackets after its meaning', () => {
        expect(stop('I tried it twice and the fetch cannot reach the page. the trash ask (o56) is closed.')).toBe('');
        expect(nextPrompt()).toBe('');
    });

    it('never blocks a markdown table, and reminds at the next prompt', () => {
        expect(stop('| a | b |\n| --- | --- |\n| 1 | 2 |')).toBe('');
        expect(nextPrompt()).toContain('a markdown table');
    });

    it('never blocks a reply holding only the stamp and the 🔭 line, and reminds', () => {
        expect(stop('📄 last report: **mods**, 15:09\n🔭 waiting on ci')).toBe('');
        expect(nextPrompt()).toContain('mid-turn block');
    });
});

// a transcript whose last prompt carried the prompt hook's clock
const promptedAt = (now: string) => {
    const path = join(mkdtempSync(join(tmpdir(), 'rc-')), 't.jsonl');
    const line = {
        attachment: { hookEvent: 'UserPromptSubmit' },
        rendered: [{ content: `prompt.submit hook additional context: now ${now}` }],
        type: 'attachment',
    };
    writeFileSync(path, `${JSON.stringify(line)}\n`);
    return path;
};

const stopAfter = (reply: string, transcript: string) =>
    execFileSync('python3', [HOOK], { timeout: 10_000, 
        encoding: 'utf8',
        env: {
            ...process.env,
            REPLY_CHECK_LOG: join(mkdtempSync(join(tmpdir(), 'rc-')), 'log.tsv'),
            REPLY_CHECK_NOW: '15:10',
            REPLY_CHECK_REMIND: REMIND,
        },
        input: JSON.stringify({ last_assistant_message: reply, session_id: SESSION, transcript_path: transcript }),
    });

describe('the composed clock', () => {
    it('reminds of a 📄 stamp more than 2 minutes before the prompt hook’s now', () => {
        expect(stopAfter('done.\n\n📄 last report: **mods**, 14:58', promptedAt('15:06'))).toBe('');
        expect(nextPrompt()).toContain('📄 stamp 14:58 was off the clock');
    });

    it('passes a 📄 stamp copied from the prompt hook’s now', () => {
        expect(stopAfter('done.\n\n📄 last report: **mods**, 15:06', promptedAt('15:06'))).toBe('');
    });

    it('passes a rewind reprint of an old report', () => {
        const transcript = promptedAt('15:06');
        writeFileSync(
            transcript,
            `${JSON.stringify({ message: { content: 'rewind', role: 'user' }, type: 'user' })}\n`,
            { flag: 'a' },
        );
        expect(stopAfter('the report.\n\n📄 last report: **mods**, 14:22', transcript)).toBe('');
    });

    it('passes a past time quoted in prose', () => {
        expect(stopAfter('the reset landed at 14:40, the commit at 14:11.', promptedAt('15:06'))).toBe('');
    });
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

describe('the grill answer fence', () => {
    it('reminds of a fence pre-filled with grill answers', () => {
        expect(stop('round 1.\n\n```\nQ1 b\nQ2 a\nQ3 a\n```')).toBe('');
        expect(nextPrompt()).toContain('grill picks go to orbit');
    });

    it('passes a Q line in prose between two command fences', () => {
        expect(stop('run:\n\n```\npnpm a\n```\n\nQ1 a settings file wins\n\n```\npnpm b\n```')).toBe('');
    });

    it('passes a fence that only quotes a command', () => {
        expect(stop('run:\n\n```\npnpm mods:test\n```')).toBe('');
    });
});

// the log line for one ended reply, with the session's folder as cwd
const logged = (reply: string, cwd: string) => {
    const log = join(mkdtempSync(join(tmpdir(), 'rc-')), 'log.tsv');
    execFileSync('python3', [HOOK], { timeout: 10_000, 
        encoding: 'utf8',
        env: { ...process.env, REPLY_CHECK_LOG: log, REPLY_CHECK_NOW: '15:10' },
        input: JSON.stringify({ cwd, last_assistant_message: reply }),
    });
    try {
        return readFileSync(log, 'utf8');
    } catch {
        return '';
    }
};

describe('the dead-link rule, log-only', () => {
    const home = mkdtempSync(join(tmpdir(), 'rc-home-'));
    writeFileSync(join(home, 'real.md'), 'x');

    it('logs a relative link that does not resolve from the session folder', () => {
        expect(logged('see [list](recipes/last/groom-list.md)', home)).toContain(
            'dead-link\trecipes/last/groom-list.md',
        );
    });

    it('passes a link that resolves, with or without a :line suffix, an absolute one, and a url', () => {
        const reply = [
            '[a](real.md)',
            '[b](real.md:12)',
            `[c](${join(home, 'real.md')})`,
            '[d](https://linear.app/x-com/issue/FRM-1)',
            '[e](#terminal/3)',
        ].join('\n');
        expect(logged(reply, home)).toBe('');
    });
});

describe('the unproven can’t, log-only', () => {
    it('logs a can’t with no command in its paragraph', () => {
        expect(logged('the hook cannot see that tool.', mkdtempSync(join(tmpdir(), 'rc-')))).toContain(
            'unproven-cant\tcannot',
        );
    });

    it('passes a can’t that names its command', () => {
        expect(logged('it cannot: `claude --bare` fails on our login.', mkdtempSync(join(tmpdir(), 'rc-')))).toBe('');
    });
});

describe('the wide claim, log-only', () => {
    it('logs an «every … kept» with no command in its paragraph', () => {
        expect(logged('every quote is kept whole.', mkdtempSync(join(tmpdir(), 'rc-')))).toContain('wide-claim');
    });

    it('passes a claim that names its command', () => {
        expect(logged('every quote is kept: `quote-diff.py HEAD` printed 0 gone.', mkdtempSync(join(tmpdir(), 'rc-')))).toBe('');
    });
});

describe('the grill-drift rule', () => {
    const withAsks = (texts: string[], title?: string) => {
        const home = mkdtempSync(join(tmpdir(), 'rc-home-'));
        mkdirSync(join(home, '.claude/plugins/store'), { recursive: true });
        const items = texts.map((text, i) => ({ id: `o${i}`, pick: 'p', text, ...(title ? { title } : {}) }));
        writeFileSync(
            join(home, '.claude/plugins/store/x-mod-stash_a.json'),
            JSON.stringify({ [`asks:${SESSION}`]: { at: Date.now(), items } }),
        );
        return (reply: string) =>
            execFileSync('python3', [HOOK], { timeout: 10_000, 
                encoding: 'utf8',
                env: { ...process.env, REPLY_CHECK_HOME: home, REPLY_CHECK_LOG: join(home, 'log.tsv'), REPLY_CHECK_REMIND: REMIND },
                input: JSON.stringify({ last_assistant_message: reply, session_id: SESSION }),
            });
    };
    const grill = '🔥 grill: x\n1. **a?** one\n2. **b?** two\n\n🔭 waiting on **🙋‍♂️ dima**';

    it('reminds when orbit holds a question the reply does not', () => {
        withAsks(['x Q1 a', 'x Q2 b', 'x Q3 c'])(grill);
        expect(nextPrompt()).toContain('the grill drifted from orbit');
    });

    it('reads the number from a titled ask, never its body', () => {
        withAsks(['Q1 a\n\nafter Q3 answer'], 'Q1 a')('🔥 grill: x\n1. **a?** one\n\n🔭 waiting on **🙋‍♂️ dima**');
        expect(nextPrompt()).not.toContain('the grill drifted from orbit');
    });

    it('passes when the numbers match', () => {
        withAsks(['x Q1 a', 'x Q2 b'])(grill);
        expect(nextPrompt()).not.toContain('grill drifted');
    });

    it('passes a reply with no grill', () => {
        withAsks(['x Q1 a', 'x Q2 b', 'x Q3 c'])('plain answer\n\n🔭 waiting on **🙋‍♂️ dima**');
        expect(nextPrompt()).not.toContain('grill drifted');
    });
});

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

// the log a reply leaves when its turn's transcript is known
const loggedAfter = (reply: string, transcript: string, extraEnv: Record<string, string> = {}) => {
    const log = join(mkdtempSync(join(tmpdir(), 'rc-')), 'log.tsv');
    execFileSync('python3', [HOOK], { timeout: 10_000,
        encoding: 'utf8',
        env: { ...process.env, REPLY_CHECK_LOG: log, REPLY_CHECK_NOW: '15:10', REPLY_CHECK_REMIND: REMIND, ...extraEnv },
        input: JSON.stringify({ last_assistant_message: reply, session_id: SESSION, transcript_path: transcript }),
    });
    try {
        return readFileSync(log, 'utf8');
    } catch {
        return '';
    }
};
const noCalls = turnWith();

describe('the door claim with no source (PK-224)', () => {
    it('logs a claim of how a door works with nothing beside it', () => {
        expect(logged('the async api takes no commit message, so the squash keeps the title.', mkdtempSync(join(tmpdir(), 'rc-')))).toContain('door-claim\t');
    });

    it('passes the same claim with a file, command or link beside it', () => {
        for (const source of ['(`x/go/gh.go:42`)', '[the docs](https://docs.github.com/x)', 'https://docs.github.com/x']) {
            expect(logged(`the async api takes no commit message ${source}.`, mkdtempSync(join(tmpdir(), 'rc-')))).toBe('');
        }
    });

    it('passes prose that only names a door', () => {
        expect(logged('the cli lists every family; the plugin loads at start.', mkdtempSync(join(tmpdir(), 'rc-')))).toBe('');
    });
});

describe('a check in the claim’s own sentence, never its paragraph (FRM-487 3b)', () => {
    it('logs a can’t whose paragraph holds a backtick only in another sentence', () => {
        expect(logged('the hook cannot see that tool. the log sits in `~/.claude/shelf`.', mkdtempSync(join(tmpdir(), 'rc-')))).toContain(
            'unproven-cant\tcannot',
        );
    });

    it('logs a can’t whose sentence backticks only a bare name', () => {
        expect(logged('`firecrawl` is down, so I can\'t fetch it.', mkdtempSync(join(tmpdir(), 'rc-')))).toContain('unproven-cant\t');
    });

    it('logs a door claim whose sentence backticks only a bare name', () => {
        expect(logged('the `x` cli has no door for it.', mkdtempSync(join(tmpdir(), 'rc-')))).toContain('door-claim\t');
    });

    it('logs a door claim whose paragraph holds a link only in another sentence', () => {
        const reply = 'the async api takes no commit message. the squash is in [the docs](https://docs.github.com/x).';
        expect(logged(reply, mkdtempSync(join(tmpdir(), 'rc-')))).toContain('door-claim\t');
    });
});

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

    it('keeps a wrapped bullet’s source on its can’t', () => {
        expect(logged('- the hook cannot see it,\n  `rg foo` shows none', mkdtempSync(join(tmpdir(), 'rc-')))).toBe('');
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

describe('a checked claim with no evidence call (FRM-429)', () => {
    it.each(['the files are copied whole.', 'I checked the files.', 'I verified the files.', 'proven: the files match.', 'the table is verified by read-back.'])(
        'logs «%s» in a turn with no evidence call',
        (reply) => {
            expect(loggedAfter(reply, noCalls)).toContain('unevidenced\t');
        },
    );

    it.each(['Bash', 'Read', 'Grep', 'mcp__linear__get_issue'])('passes the same word in a turn with a %s call', (name) => {
        expect(loggedAfter('I verified the files.', turnWith({ calls: [{ name }], id: 'm1' }))).toBe('');
    });

    it('does not count an MCP write named with «get» in its server as evidence', () => {
        expect(loggedAfter('I verified the files.', turnWith({ calls: [{ name: 'mcp__getting_started__post_thread' }], id: 'm1' }))).toContain('unevidenced\t');
    });

    it('passes «unverified», «verifier» and a disclosure like «not checked»', () => {
        for (const reply of ['the claim is unverified.', 'the verifier ran.', 'not checked: the desktop look.', 'never verified live.', 'the verifier passed it, so it is verified clean.', 'a parse proven on one build fails on the other.']) {
            expect(loggedAfter(reply, noCalls)).toBe('');
        }
    });

    it.each([
        'the rule was briefed and proven by me.',
        'it went out as checked with no command.',
        'Checked: the desktop look.',
        'Verified — the parse.',
        'I proved nothing yet.',
        'the build was checked against the spec.',
    ])('passes «%s», a form outside the claim list', (reply) => {
        expect(loggedAfter(reply, noCalls)).toBe('');
    });

    it('still logs «I checked nothing broke», a claim with a negative object', () => {
        expect(loggedAfter('I checked nothing broke.', noCalls)).toContain('unevidenced\t');
        expect(loggedAfter('I tried it twice and the fetch cannot reach the page.', noCalls)).toContain('unevidenced\t');
    });

    it('passes the word inside a fence or inline code', () => {
        expect(loggedAfter('run `x verified`.\n```\nchecked\n```', noCalls)).toBe('');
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

describe('a grill ask with no printed question (dima o18)', () => {
    const grillAdd = (text: string) => turnWith({ calls: [{ input: { asks: [{ pick: 'a', text }], op: 'add' }, name: 'mcp__x-mod-stash__orbit' }], id: 'm1' });

    const titledAdd = (title: string, body: string) => turnWith({ calls: [{ input: { asks: [{ body, pick: 'a', title }], op: 'add' }, name: 'mcp__x-mod-stash__orbit' }], id: 'm1' });

    it('logs a grill ask by its title', () => {
        expect(loggedAfter('asked in orbit.', titledAdd('🚀 Q3 the first lane', 'which lane first?'))).toContain('grill-unprinted\t');
    });

    it('passes a body that only names an older question', () => {
        expect(loggedAfter('asked in orbit.', titledAdd('🚀 the first lane', 'your Q3 of yesterday settled it'))).not.toContain('grill-unprinted\t');
    });

    it.each(['Q3 which lane first?', 'grill round 2: keep the card?'])('logs an orbit ask «%s» added with no ❓ **Q<n>** line', (text) => {
        expect(loggedAfter('asked in orbit.', grillAdd(text))).toContain('grill-unprinted\t');
    });

    it.each(['❓ **Q3** which lane first?', '❓ **Q3, lane order**: which first?', '❓ **Q3 - lane order**: which first?'])(
        'passes the same ask beside a printed «%s» line',
        (line) => {
            expect(loggedAfter(`🔥 grill:\n${line}`, grillAdd('Q3 which lane first?'))).toBe('');
        },
    );

    it('logs an ask naming Q3 when the reply prints only ❓ **Q4**', () => {
        expect(loggedAfter('🔥 grill:\n❓ **Q4** which lane first?', grillAdd('Q3 which lane first?'))).toContain('grill-unprinted\t');
    });

    it('logs a lowercase «q3» ask when the reply prints only ❓ **Q4**', () => {
        expect(loggedAfter('🔥 grill:\n❓ **Q4** which lane first?', grillAdd('q3 which lane first?'))).toContain('grill-unprinted\t');
    });

    it('logs a printed ❓ **Q1** with no orbit ask that turn', () => {
        expect(loggedAfter('🔥 grill:\n❓ **Q1, what starts it**: closes?', grillAdd('push FRM-1?'))).toContain('grill-unasked\t');
    });

    it('passes a printed ❓ **Q1** beside its Q1 ask', () => {
        expect(loggedAfter('🔥 grill:\n❓ **Q1, what starts it**: closes?', grillAdd('Q1 what starts it'))).not.toContain('grill-unasked\t');
    });

    it('passes an orbit ask that names no grill round or Q number, a verifier round included', () => {
        expect(loggedAfter('asked.', grillAdd('push FRM-1?'))).toBe('');
        expect(loggedAfter('asked.', grillAdd('close round 6 as the last of slice (a)?'))).toBe('');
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

// FRM-427's rider (10-25): a promise lands with its call — «proposed in orbit» needs an orbit add that turn, «now reds» a command
describe('a promise lands with its call', () => {
    const ORBIT = 'mcp__x-mod-stash__orbit';
    it('reminds when «proposed in orbit» rides a turn with no orbit add', () => {
        stopAfter('the rename is proposed in orbit.', turnWith({ calls: [{ input: { op: 'plan' }, name: ORBIT }], id: 'm1' }));
        expect(nextPrompt()).toContain('proposed in orbit');
    });

    it('passes «proposed in orbit» beside an add, alone or inside ops', () => {
        for (const input of [{ op: 'add' }, { ops: [{ op: 'plan' }, { op: 'add' }] }]) {
            stopAfter('the rename is proposed in orbit.', turnWith({ calls: [{ input, name: ORBIT }], id: 'm1' }));
            expect(nextPrompt()).not.toContain('proposed in orbit');
        }
    });

    it('reminds when «now reds» rides a turn that ran no command', () => {
        stopAfter('the gate now reds on it.', turnWith({ calls: [{ name: 'Edit' }], id: 'm1' }));
        expect(nextPrompt()).toContain('now reds');
    });

    it('passes «now reds» beside a Bash call', () => {
        stopAfter('the gate now reds on it.', turnWith({ calls: [{ name: 'Bash' }], id: 'm1' }));
        expect(nextPrompt()).not.toContain('now reds');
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
        env: { ...process.env, REPLY_CHECK_LOG: join(mkdtempSync(join(tmpdir(), 'rc-')), 'log.tsv'), REPLY_CHECK_NOW: '15:10', REPLY_CHECK_REMIND: REMIND },
        input: JSON.stringify({ last_assistant_message: reply, session_id: SESSION, stop_hook_active: again, transcript_path: transcript }),
        timeout: 10_000,
    });
const round = '❓ **Q1** - **the name**: which one?\n\n➡️ the first\n\n---\n\n❓ **Q2** - **the order**: mods first?\n\n➡️ yes';
const topSeven = [1, 2, 3, 4, 5, 6, 7].map((n) => `${n}. ⭐ 🐋 — **name-${n}**: reads well`).join('\n');

describe('a round left out of the closing message (FRM-495)', () => {
    it('refuses the turn end when a grill round sat only between tool calls', () => {
        const out = stopEvent('the round is on your board.', turnWithRound(round));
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
        expect(stopEvent('the round is on your board.', turnWithRound(round), true)).toBe('');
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

    it('reminds when the reply points at the board and the proposal sits only in a hidden note', () => {
        stopEvent('the re-sign is on the board.', turnOpenedBy('propose how to fix flyways', 'n'.repeat(320)));
        expect(nextPrompt()).toContain('hidden note');
    });

    it('passes a short hidden note, and a reply that prints its proposal at length', () => {
        stopEvent('the re-sign is on the board.', turnOpenedBy('propose how to fix flyways', 'a tick = his sign'));
        expect(nextPrompt()).not.toContain('hidden note');
        stopEvent(`the fix, whole: ${'a flyway line ticks the turn it finishes. '.repeat(20)} it is on the board.`, turnOpenedBy('propose how to fix flyways', 'n'.repeat(320)));
        expect(nextPrompt()).not.toContain('hidden note');
    });
});

const taskWake = '<task-notification><task-id>b1</task-id><status>completed</status></task-notification>';

describe('a wake that only reports a commit or push (dima o154)', () => {
    const quiet = 'committed and pushed: main matches origin';

    it('logs the line and reminds at the next prompt when a wake only reports the push', () => {
        expect(loggedAfter(quiet, turnOpenedBy(taskWake))).toContain('quiet-wake');
        expect(nextPrompt()).toContain('prints nothing; it rides the next reply');
    });

    it('stays silent when a finding sits beside the push', () => {
        const found = 'pushed, but the gate refused the first commit on a red test; fixed in the second.';
        expect(loggedAfter(found, turnOpenedBy(taskWake))).not.toContain('quiet-wake');
        expect(nextPrompt()).not.toContain('rides the next reply');
    });

    it.each([
        'couldn’t push: the hook exited 1',
        'the push did not go through',
        'push denied by the pre-push gate',
        'the commit gate timed out',
    ])('stays silent when the push failed: %s', (failed) => {
        expect(loggedAfter(failed, turnOpenedBy(taskWake))).not.toContain('quiet-wake');
    });

    it('stays silent in a turn dima started', () => {
        expect(loggedAfter(quiet, turnOpenedBy('push it'))).not.toContain('quiet-wake');
        expect(nextPrompt()).not.toContain('rides the next reply');
    });

    it('stays silent on a wake reply that says more than 450 characters', () => {
        const long = `pushed. ${'the batch landed in order, each commit on origin. '.repeat(10)}`;
        expect(loggedAfter(long, turnOpenedBy(taskWake))).not.toContain('quiet-wake');
    });

    it('stays silent on a wake reply with no commit or push in it', () => {
        expect(loggedAfter('the tests pass on the second try.', turnOpenedBy(taskWake))).not.toContain('quiet-wake');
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
        expect(loggedAfter(chatter, turnOpenedBy(peerWake))).toContain('woken-noise');
        expect(nextPrompt()).toContain('a turn dima did not start');
    });

    it('passes the same reply with a question for him, and in a turn he started (P1)', () => {
        expect(loggedAfter(`${chatter} go on?`, turnOpenedBy(peerWake))).not.toContain('woken-noise');
        expect(loggedAfter(chatter, turnOpenedBy('how is the lane?'))).not.toContain('woken-noise');
    });

    it('logs a done list of own steps, and passes one status line or a line for him (P2)', () => {
        expect(loggedAfter('- committed the fix\n- pushed main', turnOpenedBy('go'))).toContain('chore-news');
        expect(loggedAfter('pushed main.', turnOpenedBy('go'))).not.toContain('chore-news');
        expect(loggedAfter('- committed the fix\n- pushed, so you can try it', turnOpenedBy('go'))).not.toContain('chore-news');
    });

    // dima's prompt, then two woken turns in a row
    const pile = () => {
        const path = join(mkdtempSync(join(tmpdir(), 'rc-')), 't.jsonl');
        const lines = [
            { message: { content: 'how are the lanes?', role: 'user' }, type: 'user' },
            { message: { content: [{ text: 'all three run.', type: 'text' }], id: 'a1' }, type: 'assistant' },
            { message: { content: taskWake, role: 'user' }, type: 'user' },
            { message: { content: [{ text: 'the deploy is ready.', type: 'text' }], id: 'a2' }, type: 'assistant' },
            { message: { content: peerWake, role: 'user' }, type: 'user' },
        ];
        writeFileSync(path, `${lines.map((l) => JSON.stringify(l)).join('\n')}\n`);
        return path;
    };

    it('logs a second long woken-turn reply before his answer, and passes the first or one short line (P4)', () => {
        const long = 'the round is clean and the next one starts. '.repeat(5);
        expect(loggedAfter(long, pile())).toContain('woken-pile');
        expect(loggedAfter('the round is clean.', pile())).not.toContain('woken-pile');
        expect(loggedAfter(long, turnOpenedBy(peerWake))).not.toContain('woken-pile');
    });
});

describe('a queue-run reply with no next item (dima, 2026-11-20)', () => {
    const done = '✅ **done:** FRM-1 fixed and closed.';
    // a queue-run dir with the flag set for this session, its mtime `ageS` seconds old
    const queueDir = (ageS = 0) => {
        const dir = mkdtempSync(join(tmpdir(), 'rc-queue-'));
        const flag = join(dir, SESSION);
        writeFileSync(flag, '');
        const at = new Date(Date.now() - ageS * 1000);
        utimesSync(flag, at, at);
        return { CLIO_QUEUE_RUN: dir };
    };

    it('logs a done report with no «next catch:» in a turn dima started', () => {
        expect(loggedAfter(done, turnOpenedBy('go on'), queueDir())).toContain('no-next-item');
        expect(nextPrompt()).toContain('a queue-run done report with no «next catch:»');
    });

    it('passes a done report that ends with the next item', () => {
        expect(loggedAfter(`${done}\n\nnext catch: FRM-2, the flyway fix.\nmy take: rename it.`, turnOpenedBy('go on'), queueDir())).not.toContain('no-next-item');
    });

    it('passes a reply mid-item, no done line in it', () => {
        expect(loggedAfter('The helpers still read; the list comes next.', turnOpenedBy('go on'), queueDir())).not.toContain('no-next-item');
    });

    it('passes a turn a task-notification opened', () => {
        expect(loggedAfter(done, turnOpenedBy(taskWake), queueDir())).not.toContain('no-next-item');
    });

    it('passes a run with no flag', () => {
        expect(loggedAfter(done, turnOpenedBy('go on'), { CLIO_QUEUE_RUN: mkdtempSync(join(tmpdir(), 'rc-queue-')) })).not.toContain('no-next-item');
    });

    it('passes a flag older than 12 h', () => {
        expect(loggedAfter(done, turnOpenedBy('go on'), queueDir(12 * 3600 + 60))).not.toContain('no-next-item');
    });
});

describe('a codie parked on a promise (FRM-745)', () => {
    const asRole = (role: string) => {
        const home = mkdtempSync(join(tmpdir(), 'rc-home-'));
        mkdirSync(join(home, '.claude/shelf'), { recursive: true });
        writeFileSync(join(home, '.claude/shelf/threads.json'), JSON.stringify({ at: 1, threads: [{ role, sessionId: SESSION }], v: 1 }));
        return (reply: string, calls: { name: string; input?: object }[] = [{ name: 'Edit' }], again = false) =>
            execFileSync('python3', [HOOK], {
                encoding: 'utf8',
                env: { ...process.env, REPLY_CHECK_HOME: home, REPLY_CHECK_LOG: join(home, 'log.tsv'), REPLY_CHECK_NOW: '15:10', REPLY_CHECK_REMIND: REMIND },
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

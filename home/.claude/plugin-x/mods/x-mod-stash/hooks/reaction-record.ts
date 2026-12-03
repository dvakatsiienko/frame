import type { EngineInterface } from 'claude-code';

import { type HisMessage, hisMessages } from './his-messages.ts';
import { joinsOf } from './joins.ts';
import {
    myReactionsOf,
    myReactionsText,
    reactCall,
    reactionLegend,
    reactionsOn,
    withoutLooks,
} from './reactions.ts';
import { currentId, homeDir, identity } from './session-identity.ts';
import { herdrRows, partsShown } from './settings-store.ts';
import { serial, writeWhole } from './util.ts';

// an agent's own reactions on dima's messages (FRM-582): `~/.claude/shelf/reactions/<sid>.jsonl`, one file per writer,
// one row a reaction, which herdr draws on his bubble; the only code that writes it, through `react` and `unreact`

export const REACT_TOOL = 'mcp__x-mod-stash__react';
export const UNREACT_TOOL = 'mcp__x-mod-stash__unreact';
const recordFile = (home: string, sid: string) =>
    `${home}/.claude/shelf/reactions/${sid}.jsonl`;
// the lines his messages can sit on, from the newest transcript of that id (two project dirs may hold one), read since its
// last compact boundary: a session's transcript passes the engine's 4 MiB `$.fs.read` cap (clio's 28 MB refused, so
// react found none of his words, 3 Dec 18:36); a tool's answer and the model's turns are left out, and the newest
// 3.5 MB kept under `$.process.run`'s 4 MiB stdout cap, where a cut first line reads past
export const HIS_LINES = [
    'f=$(ls -t "$1"/.claude/projects/*/"$2".jsonl 2>/dev/null | head -n 1)',
    '[ -n "$f" ] || exit 0',
    'n=$(grep -n \'"subtype":"compact_boundary"\' "$f" | tail -n 1 | cut -d: -f1)',
    'tail -n +"${n:-1}" "$f" | grep -E \'"type":"(user|attachment|system)"\' | grep -v \'"toolUseResult":\' | tail -c 3500000',
].join('\n');

async function readMine($: EngineInterface, home: string, sid: string) {
    return myReactionsOf(
        await $.fs.read(recordFile(home, sid)).catch(() => ''),
    );
}
async function writeMine(
    $: EngineInterface,
    home: string,
    sid: string,
    text: string,
) {
    await $.process.run(['mkdir', '-p', `${home}/.claude/shelf/reactions`]);
    await writeWhole($, identity.proc?.pid ?? 0, recordFile(home, sid), text);
}

// one `react` or `unreact` call: the record after it, and that message's reactions now, his and the caller's
export async function reactToolCall(
    $: EngineInterface,
    tool: string,
    input: Record<string, unknown>,
): Promise<{ result: string } | { deny: string }> {
    const isOff = tool === UNREACT_TOOL;
    if (!(await partsShown($))('stash.reactions'))
        return {
            deny: `${isOff ? 'unreact' : 'react'} is switched off in 🎛️ settings (🫟 reactions)`,
        };
    const sid = await currentId($);
    const home = await homeDir($).catch(() => undefined);
    if (!sid || !home) return { deny: 'react: this session has no id yet' };
    const his = hisMessages(
        (await $.process.run(['sh', '-c', HIS_LINES, 'sh', home, sid])).stdout,
    );
    const r = await recordLocked(() =>
        reactWrite($, home, sid, his, input, isOff),
    );
    if ('deny' in r) return r;
    const { rows } = await joinsOf($, home, sid);
    return {
        result: `on «${r.target.text.trim().slice(0, 60)}» (${r.target.id}): ${reactionsOn(rows, r.mine, r.target.id)}`,
    };
}

// the record's read-change-write: parallel calls of one message, and a turn end's clear, wait their turn
const recordLocked = serial();
async function reactWrite(
    $: EngineInterface,
    home: string,
    sid: string,
    his: HisMessage[],
    input: Record<string, unknown>,
    isOff: boolean,
) {
    const mine = await readMine($, home, sid);
    const r = reactCall(mine, his, input, isOff, await $.clock.now());
    if (!('deny' in r)) await writeMine($, home, sid, myReactionsText(r.mine));
    return r;
}

// 👀 is «started on it»: a turn's end takes it off, whatever the end
export async function clearLooks($: EngineInterface) {
    const sid = await currentId($);
    const home = await homeDir($).catch(() => undefined);
    if (sid && home) await recordLocked(() => clearLooksOf($, home, sid));
}
// a killed or crashed session runs no turn end: the sweep takes its 👀 off once its pid is gone
export async function clearLooksOf(
    $: EngineInterface,
    home: string,
    sid: string,
) {
    const mine = await readMine($, home, sid);
    const kept = withoutLooks(mine);
    if (kept.length !== mine.length)
        await writeMine($, home, sid, myReactionsText(kept));
}

const REACT_PROPS = {
    emoji: { description: 'one of the pinned seven', type: 'string' },
    firstWords: {
        description:
            'the first words of the message of his to react on; refused when two of his open with them',
        type: 'string',
    },
    messageId: {
        description:
            'the message of his to react on, its transcript uuid; his latest when neither this nor firstWords is given',
        type: 'string',
    },
} as const;
const reactAbout = (isOff: boolean, legend: string) =>
    isOff
        ? "Take one of your own reactions off a message of dima's. Returns that message's reactions now, his and yours."
        : [
              "React to a message of dima's with an emoji, in place of a reply line: one reaction a message, a second swaps it. Returns that message's reactions now, his and yours.",
              `the pinned seven, each with his words for it and its kind: ${legend}.`,
              "when: 👀 as you start on his message, in place of a «got it» reply (it leaves at your turn's end); ✅ on a line of his that needs no answer.",
              'his yes on a bubble of yours that offered a step is go on that step; on any other bubble it is mood; unclear, ask him.',
              'a reaction never wakes him; his reaction reaches you at your next turn, a yes only on the proposal it names. a delete, push, merge, public post or payment keeps its own orbit ask quoting the target.',
          ].join('\n');

// the legend is rebuilt from his settings rows at each register: his words are his, the kind stays the mod's
export async function registerReactTools($: EngineInterface) {
    const home = await homeDir($).catch(() => undefined);
    const legend = reactionLegend(home ? await herdrRows($, home) : {});
    for (const isOff of [false, true])
        await $.tool
            .register({
                description: reactAbout(isOff, legend),
                inputSchema: {
                    properties: REACT_PROPS,
                    required: ['emoji'],
                    type: 'object',
                },
                isDeferred: false,
                name: isOff ? 'unreact' : 'react',
            })
            .catch(() =>
                $.ui.log(
                    `x-mod-stash: the ${isOff ? 'unreact' : 'react'} tool was not registered`,
                ),
            );
}

export function resetReactionRecord() {
    recordLocked.reset();
}

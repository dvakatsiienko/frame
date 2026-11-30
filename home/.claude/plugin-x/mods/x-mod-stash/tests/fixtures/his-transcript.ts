// FRM-582: a thread's transcript as cc writes it, each line's shape copied from a real one (30 Nov, its words made up):
// two messages of his (one with the `human` origin, one from before cc wrote it), a reply, then a tool result, a peer's
// message, a command's output and a plugin's prompt, none of them his
const line = (entry: Record<string, unknown>) =>
    `${JSON.stringify({ isSidechain: false, parentUuid: null, ...entry })}\n`;
export const HIS_FIRST = 'h1h1h1h1-1111-4111-8111-111111111111';
export const HIS_LATEST = 'h2h2h2h2-2222-4222-8222-222222222222';
export const REPLY = 'a1a1a1a1-3333-4333-8333-333333333333';
export const HIS_TRANSCRIPT = [
    line({
        message: { content: 'ok so push the riders now', role: 'user' },
        origin: { kind: 'human' },
        type: 'user',
        uuid: HIS_FIRST,
    }),
    line({
        message: {
            content: [{ text: 'I can push the two riders now.', type: 'text' }],
            role: 'assistant',
        },
        type: 'assistant',
        uuid: REPLY,
    }),
    line({
        message: { content: 'ok so wait, the docs first', role: 'user' },
        type: 'user',
        uuid: HIS_LATEST,
    }),
    line({
        message: {
            content: [
                {
                    content: 'done',
                    tool_use_id: 'toolu_1',
                    type: 'tool_result',
                },
            ],
            role: 'user',
        },
        toolUseResult: { stdout: 'done' },
        type: 'user',
        uuid: 't1t1t1t1-4444-4444-8444-444444444444',
    }),
    line({
        message: {
            content: [
                { content: 'ran', tool_use_id: 'toolu_2', type: 'tool_result' },
                { text: 'ok so a hook said this', type: 'text' },
            ],
            role: 'user',
        },
        toolUseResult: { stdout: 'ran' },
        type: 'user',
        uuid: 't2t2t2t2-8888-4888-8888-888888888888',
    }),
    line({
        isMeta: true,
        message: {
            content:
                'Another Claude session sent a message:\n<cross-session-message from="🦉 clio">[ask] go?</cross-session-message>',
            role: 'user',
        },
        origin: { kind: 'peer', name: '🦉 clio' },
        type: 'user',
        uuid: 'p1p1p1p1-5555-4555-8555-555555555555',
    }),
    line({
        message: {
            content:
                '<local-command-stdout>Compacted (ctrl+o to see full summary)</local-command-stdout>',
            role: 'user',
        },
        type: 'user',
        uuid: 'l1l1l1l1-7777-4777-8777-777777777777',
    }),
    line({
        message: { content: 'resume', role: 'user' },
        origin: { kind: 'plugin', name: 'x-mod-stash' },
        type: 'user',
        uuid: 'g1g1g1g1-6666-4666-8666-666666666666',
    }),
].join('');

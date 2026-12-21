// FRM-582: a thread's transcript as cc writes it, each line's shape copied from a real one (30 Nov, its words made up):
// two messages of his (one with the `human` origin, one from before cc wrote it), a reply, then a tool result, a peer's
// message, a command's output and a plugin's prompt, none of them his
const line = (entry: Record<string, unknown>) =>
    `${JSON.stringify({ isSidechain: false, parentUuid: null, ...entry })}\n`;
export const HIS_FIRST = 'h1h1h1h1-1111-4111-8111-111111111111';
export const HIS_LATEST = 'h2h2h2h2-2222-4222-8222-222222222222';
export const REPLY = 'a1a1a1a1-3333-4333-8333-333333333333';
// his words reaching a running turn, each line's shape copied from a real one (3 Dec, its words made up): his herdr
// words joined by the stash's hook context, a grade's line among them, and a prompt he queued; a peer's queued message
// is not his
export const JOINED = 'j1j1j1j1-9999-4999-8999-999999999999';
export const QUEUED = 'q1q1q1q1-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
// a waiting herdr message this mod sent into the turn as his (FRM-764, a real row of 21 Dec, its words made up)
export const SENT = 's1s1s1s1-dddd-4ddd-8ddd-dddddddddddd';
const sent = (prompt: string, name: string, uuid: string) =>
    line({
        attachment: {
            commandMode: 'prompt',
            delivery_id: '849b1647-04fc-4c10-acf0-5e328f845715',
            origin: { asUser: true, kind: 'plugin', name },
            prompt,
            sentAs: 'system',
            source_uuid: '6b99a419-a856-40a1-9961-f7598ee09525',
            type: 'queued_command',
        },
        type: 'attachment',
        uuid,
    });
export const SENT_TRANSCRIPT = [
    sent('then ship the kiwi page', 'x-mod-stash', SENT),
    sent(
        'dima on "the kiwi page": why green?',
        'x-mod-stash',
        's2s2s2s2-dddd-4ddd-8ddd-dddddddddddd',
    ),
    sent(
        'a word of another mod',
        'x-other',
        's3s3s3s3-dddd-4ddd-8ddd-dddddddddddd',
    ),
].join('');
export const JOINED_TRANSCRIPT = [
    line({
        attachment: {
            content: [
                '💨 dima wrote these 2, in order, in herdr while you worked; it joins this turn as his own words:\n«ship the docs first»\n«and the readme too»',
                '🎚️ grade: dima graded 👍🏼 "the cut list" (reply 1a2b3c4d 12:00): keep this shape',
                '💨 dima wrote this in herdr while you worked; it joins this turn as his own words:\n«one more thing»',
                '💨 the line above opening «dima on» is his note on words he selected: answer it in this reply.',
            ],
            hookEvent: 'PostToolUse',
            hookName: 'tool.call',
            type: 'hook_additional_context',
        },
        type: 'attachment',
        uuid: JOINED,
    }),
    line({
        attachment: {
            commandMode: 'prompt',
            origin: { kind: 'human' },
            prompt: 'go on while it runs',
            source_uuid: '166d8735-9170-4dd2-9b27-2c7f185a0261',
            type: 'queued_command',
        },
        type: 'attachment',
        uuid: QUEUED,
    }),
    line({
        attachment: {
            commandMode: 'prompt',
            origin: { kind: 'peer', name: '🦉 clio' },
            prompt: '<cross-session-message from="🦉 clio">go on, says clio</cross-session-message>',
            source_uuid: 'abf49a11-eb7b-480b-bbec-e46277dafc14',
            type: 'queued_command',
        },
        type: 'attachment',
        uuid: 'q2q2q2q2-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    }),
].join('');
// his note on words he selected joins as a line of its own, then a message he typed (3 Dec 18:36, clio's thread)
// under 🍕, the head since FRM-758; the one above keeps the old 💨
export const ANNOTATED = 'n1n1n1n1-cccc-4ccc-8ccc-cccccccccccc';
export const ANNOTATED_TRANSCRIPT = line({
    attachment: {
        content: [
            '🍕 dima wrote these 2, in order, in herdr while you worked; it joins this turn as his own words:\n«dima on "Needs you: one row of the dispatch check": do now»\n«o1: lets grill it first»',
            '🍕 the line above opening «dima on» is his note on words he selected: answer it in this reply.',
        ],
        hookEvent: 'UserPromptSubmit',
        hookName: 'prompt.submit',
        type: 'hook_additional_context',
    },
    type: 'attachment',
    uuid: ANNOTATED,
});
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

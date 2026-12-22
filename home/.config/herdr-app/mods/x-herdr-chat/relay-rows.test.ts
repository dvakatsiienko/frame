import { describe, expect, test, vi } from 'vitest';

const gpui = vi.hoisted(() => {
    /** the plain words handed to an element as a child */
    const words: string[] = [];
    /** every style an element was given, by name */
    const styles: string[] = [];
    const make = (): unknown => {
        const self: unknown = new Proxy(
            {},
            {
                get:
                    (_target, name) =>
                    (...args: unknown[]) => {
                        styles.push(String(name));
                        if (name === 'child' && typeof args[0] === 'string')
                            words.push(args[0]);
                        if (name === 'when' && args[0])
                            (args[1] as (el: unknown) => unknown)(self);
                        return self;
                    },
            },
        );
        return self;
    };
    return { make, styles, words };
});
vi.mock('herdr', () => ({ home: () => '/Users/me' }));
vi.mock('gpui-kit', () => ({
    div: () => gpui.make(),
    image: () => gpui.make(),
    svg: () => gpui.make(),
}));
vi.mock('gpui-base', () => ({
    TextView: { markdown: () => gpui.make() },
    h_flex: () => gpui.make(),
    v_flex: () => gpui.make(),
}));

const { createFind } = await import('./find.js');
const { createMessageRows, RELAY_FOLD } = await import('./message-row.js');
const { createRowModel } = await import('./row-model.js');
const { clockOf } = await import('./relay.js');

// real lines of a codie's transcript (3 Dec), long text cut: clio's message at a turn's start and one queued mid-turn,
// a send clio took, a send no thread took, and a send that only asks to hear when a thread goes idle
const IN_AT_START =
    '{"parentUuid":"445ce415-4812-471b-bb03-bc43d04d63f4","type":"user","isMeta":true,"uuid":"7df5605b-2e4d-4a87-8a22-578a52493b3a","timestamp":"2026-12-03T12:08:54.837Z","origin":{"kind":"peer","from":"uds:/tmp/cc-socks/22604.sock","msg_id":"c2f05dd2-7b3a-4196-966e-dbcfb8941324","name":"🦉 clio","body":"[steer] two things, both in the spec now; put each under your lane plan\'s «## not greenlit"},"message":{"role":"user","content":"Another Claude session sent a message:\\n<cross-session-message from=\\"uds:/tmp/cc-socks/2260"}}';
const IN_QUEUED =
    '{"parentUuid":"339d51b8-258f-49ce-b9f9-ee5969ee69b8","type":"attachment","uuid":"b1d452d8-a95e-41b1-a03e-5d6c2b4da1ca","timestamp":"2026-12-03T11:58:35.860Z","attachment":{"type":"queued_command","prompt":"<cross-session-message from=\\"uds:/tmp/cc-socks/22604.sock\\" from-name=\\"🦉 clio\\" from-mode=\\"b","origin":{"kind":"peer","from":"uds:/tmp/cc-socks/22604.sock","msg_id":"d43b2ed4-a770-4465-ba84-f1334e3b973a","name":"🦉 clio","body":"[greenlight] FRM-654 A: a) — the copy press is a click target with its «copy» tooltip and "}}}';
const OUT_CALL =
    '{"parentUuid":"aabd0624-5191-48b0-a4b9-f8a0c259bedd","type":"assistant","uuid":"fe4e7844-a851-4c95-b410-6ee699711fdf","timestamp":"2026-12-03T11:58:31.197Z","message":{"id":"msg_011ChekdEpB6XDvsxKuSP883","role":"assistant","content":[{"type":"tool_use","id":"toolu_012c8AeXMPbvxX5WcMnUnSG3","name":"SendMessage","input":{"to":"🦉 clio","summary":"ask: copy press tab stop in FRM-654 A","message":"[ask] FRM-654 A: the spec\'s «the copy press is a real button: a tab stop» meets orbit\'s Ta"}}]}}';
const OUT_RESULT =
    '{"parentUuid":"fe4e7844-a851-4c95-b410-6ee699711fdf","type":"user","uuid":"4801ca12-62e0-4fa8-bbc7-1df65eb74f7e","timestamp":"2026-12-03T11:58:31.390Z","message":{"role":"user","content":[{"type":"tool_result","tool_use_id":"toolu_012c8AeXMPbvxX5WcMnUnSG3","content":[{"type":"text","text":"{\\"success\\":true,\\"message\\":\\"“ask: copy press tab stop in FRM-654 A” → 🦉 clio (another Claud"}]}]},"toolUseResult":{"success":true,"message":"“ask: copy press tab stop in FRM-654 A” → 🦉 clio (another Claude session on this machine; "}}';
const REFUSED_CALL =
    '{"parentUuid":"f2315c83-deec-4a1d-ab8b-7e814eb12206","type":"assistant","uuid":"008b771f-8dab-4c44-bfb8-a8908a429a73","timestamp":"2026-12-03T15:29:59.090Z","message":{"id":"msg_011Chf2kanmM3W2HPQjYfQvr","role":"assistant","content":[{"type":"tool_use","id":"toolu_011wVfbFK2tYLUBrpnpS8gfm","name":"SendMessage","input":{"to":"⚡ 🔎 herdr | FRM-654","summary":"FRM-582 live pick read, key dropped on his word","message":"FRM-582, the last two pending items:\\n- exit 2 live, his own click on clio\'s thread (sid 96"}}]}}';
const REFUSED_RESULT =
    '{"parentUuid":"008b771f-8dab-4c44-bfb8-a8908a429a73","type":"user","uuid":"596ea8ee-96bb-428b-9b5d-eaddd8221d3c","timestamp":"2026-12-03T15:29:59.409Z","message":{"role":"user","content":[{"type":"tool_result","tool_use_id":"toolu_011wVfbFK2tYLUBrpnpS8gfm","content":[{"type":"text","text":"{\\"success\\":false,\\"message\\":\\"No agent named \'⚡ 🔎 herdr | FRM-654\' is reachable.\\\\nUse ListAg"}]}]},"toolUseResult":{"success":false,"message":"No agent named \'⚡ 🔎 herdr | FRM-654\' is reachable.\\nUse ListAgents to see everyone you can "}}';
// its input is a real one (a mods lane's transcript); the line around it is cut to the keys the model reads
const SUBSCRIPTION =
    '{"parentUuid":"596ea8ee-96bb-428b-9b5d-eaddd8221d3c","type":"assistant","uuid":"9a1d3c55-1111-4c2a-9d11-1b2b3c4d5e6f","timestamp":"2026-12-03T15:30:10.000Z","message":{"id":"msg_011Chf2kanmM3W2HPQjYfQvs","role":"assistant","content":[{"type":"tool_use","id":"toolu_01SubscribeOnly","name":"SendMessage","input":{"to":"⚡ 🔎 mods | FRM-645","message":"","notify_when_idle":true,"type":"message","recipient":"⚡ 🔎 mods | FRM-645","recipient_kind":"name","content":""}}]}}';
// the FRM-580 probe's thread (3 Dec 18:54): a message from this codie, and its reply, which names the codie's address
const PROBE_IN =
    '{"parentUuid":"83a64122-aa27-4146-a020-fac88b009cdc","type":"user","isMeta":true,"uuid":"6f03a928-eedb-4e2b-9d90-afee2a76c599","timestamp":"2026-12-03T16:54:00.749Z","origin":{"kind":"peer","from":"uds:/tmp/cc-socks/30272.sock","msg_id":"a29dc918-af3f-4de2-a936-fa891215c297","name":"⚡ 🔧 herdr | FRM-582","body":"probe in: the inbound relay bubble, sent by the herdr codie.\\n\\n**A second paragraph** with "},"message":{"role":"user","content":"Another Claude session sent a message:\\n<cross-session-message from=\\"uds:/tmp/cc-socks/3027"}}';
const PROBE_REPLY =
    '{"parentUuid":"496dc580-da21-49a1-82e2-e9d70aafbd69","type":"assistant","uuid":"0c9d835b-9bf2-47af-ab2d-124aed405a46","timestamp":"2026-12-03T16:54:03.267Z","message":{"id":"msg_011Chf9AgMza7fjr2rFuWFBb","role":"assistant","content":[{"type":"tool_use","id":"toolu_01PNP1EGbfEVFQGDPTxdzosk","name":"SendMessage","input":{"to":"uds:/tmp/cc-socks/30272.sock","summary":null,"message":"got"}}]}}';
// the same socket earlier in the day under the codie's old name (clio's transcript: «…FRM-654» at 11:58)
const PROBE_IN_EARLIER = PROBE_IN.replace(
    '⚡ 🔧 herdr | FRM-582',
    '⚡ 🔧 herdr | FRM-654',
)
    .replace(
        '6f03a928-eedb-4e2b-9d90-afee2a76c599',
        '6f03a928-0000-4e2b-9d90-afee2a76c599',
    )
    .replace(
        'a29dc918-af3f-4de2-a936-fa891215c297',
        'a29dc918-0000-4de2-a936-fa891215c297',
    )
    .replace('2026-12-03T16:54:00.749Z', '2026-12-03T11:58:00.000Z');
// its input a real one (a clio transcript, 3 Dec): a message to one of the thread's own subagents
const TO_SUBAGENT =
    '{"parentUuid":"0c9d835b-9bf2-47af-ab2d-124aed405a46","type":"assistant","uuid":"1b2c3d4e-0000-4c2a-9d11-1b2b3c4d5e6f","timestamp":"2026-12-03T16:55:00.000Z","message":{"id":"msg_011Chf9AgMza7fjr2rFuWFBc","role":"assistant","content":[{"type":"tool_use","id":"toolu_01ToSubagent","name":"SendMessage","input":{"to":"afaa789b745f0d9ee","message":"the brief file now exists at the path in your prompt (it was","summary":"brief file now written","type":"message","recipient":"afaa789b745f0d9ee","recipient_kind":"agent","content":"the brief file now e"}}]}}';
const HC_SENT =
    '{"parentUuid":"a5cacfec-188b-42b1-9dd7-61a737b54994","type":"user","uuid":"5433c1e9-9e54-4576-bddc-ebd28af514a9","timestamp":"2026-12-03T16:14:40.696Z","promptId":"847f7888-da1a-4009-bbdd-3fc3f4f4005c","origin":{"kind":"human"},"message":{"id":null,"role":"user","content":"<hc from=\\"t1dh herdr-codie\\">Run this exact command and paste its output, nothing else: claude plugin</hc>"}}';

function rowsOf(lines: string[]) {
    const model = createRowModel();
    model.add(lines);
    return [...model.rows];
}
const relays = (lines: string[]) =>
    rowsOf(lines).filter((r) => r.kind === 'relay');
const stateOf = (row: { relay?: unknown } | undefined) =>
    (row?.relay as { state?: string } | undefined)?.state;

describe("a message between threads is one relay row, read from Claude Code's own record (FRM-580)", () => {
    test('a peer message at a turn start and one queued mid-turn each draw an inbound relay', () => {
        const rows = relays([IN_QUEUED, IN_AT_START]);
        expect(rows.map((r) => [r.relay, r.text.slice(0, 13), r.at])).toEqual([
            [
                {
                    address: 'uds:/tmp/cc-socks/22604.sock',
                    dir: 'in',
                    from: '🦉 clio',
                    isTurnStart: false,
                    key: 'd43b2ed4-a770-4465-ba84-f1334e3b973a',
                },
                '[greenlight] ',
                '2026-12-03T11:58:35.860Z',
            ],
            [
                {
                    address: 'uds:/tmp/cc-socks/22604.sock',
                    dir: 'in',
                    from: '🦉 clio',
                    isTurnStart: true,
                    key: 'c2f05dd2-7b3a-4196-966e-dbcfb8941324',
                },
                '[steer] two t',
                '2026-12-03T12:08:54.837Z',
            ],
        ]);
    });

    test('a send this thread made draws an outbound relay to its receiver, sent once its result says so', () => {
        const [out] = relays([OUT_CALL, OUT_RESULT]);
        expect(out?.relay).toEqual({
            address: '🦉 clio',
            dir: 'out',
            key: 'toolu_012c8AeXMPbvxX5WcMnUnSG3',
            state: 'sent',
            to: '🦉 clio',
        });
        expect(out?.text.startsWith('[ask] FRM-654 A')).toBe(true);
    });

    test('another thread’s message starts a turn, one a running turn took in starts none', () => {
        const model = createRowModel();
        expect(model.turnBy()).toBeNull();
        model.add([IN_AT_START]);
        const by = model.turnBy();
        model.add([IN_QUEUED, OUT_CALL]);
        expect([by, model.turnBy()]).toEqual([model.rows[0]?.id, by]);
    });

    test('a reply naming the address it answers reads the sender it came from', () => {
        const [, reply] = relays([PROBE_IN, PROBE_REPLY]);
        expect(reply?.relay).toMatchObject({ to: '⚡ 🔧 herdr | FRM-582' });
    });

    test('a reply read before the message it answers takes its name when that page loads', () => {
        const model = createRowModel();
        model.add([PROBE_REPLY]);
        const [reply] = model.rows;
        expect(reply?.relay).toMatchObject({ to: 'another thread' });
        model.addEarlier([PROBE_IN]);
        expect(reply?.relay).toMatchObject({ to: '⚡ 🔧 herdr | FRM-582' });
    });

    test('a page from earlier in the day, under the old name of that address, never renames a later reply', () => {
        const model = createRowModel();
        model.add([PROBE_IN, PROBE_REPLY]);
        model.addEarlier([PROBE_IN_EARLIER]);
        const reply = model.rows.find((r) => r.relay?.dir === 'out');
        expect(reply?.relay).toMatchObject({ to: '⚡ 🔧 herdr | FRM-582' });
    });

    test('a reply sent before the address took its new name keeps the name it had then', () => {
        const early = PROBE_REPLY.replace(
            '0c9d835b-9bf2-47af-ab2d-124aed405a46',
            '0c9d835b-0000-47af-ab2d-124aed405a46',
        )
            .replace('toolu_01PNP1EGbfEVFQGDPTxdzosk', 'toolu_01EarlyReply')
            .replace('2026-12-03T16:54:03.267Z', '2026-12-03T12:00:00.000Z');
        const [, reply] = relays([PROBE_IN_EARLIER, early, PROBE_IN]);
        expect(reply?.relay).toMatchObject({ to: '⚡ 🔧 herdr | FRM-654' });
    });

    test("a message to the thread's own subagent stays a tool call", () => {
        expect(rowsOf([TO_SUBAGENT]).map((r) => r.kind)).toEqual(['tool']);
    });

    test('the same peer message written twice is one bubble', () => {
        const twin = IN_QUEUED.replace(
            'd43b2ed4-a770-4465-ba84-f1334e3b973a',
            'c2f05dd2-7b3a-4196-966e-dbcfb8941324',
        );
        expect(relays([twin, IN_AT_START])).toHaveLength(1);
    });
});

describe('a send says whether it arrived', () => {
    test('a send no thread took says not delivered', () => {
        expect(stateOf(relays([REFUSED_CALL, REFUSED_RESULT])[0])).toBe(
            'failed',
        );
    });

    test('a call that failed as a call says not delivered', () => {
        const errored = OUT_RESULT.replace(
            '"type":"tool_result",',
            '"type":"tool_result","is_error":true,',
        ).replace('"toolUseResult":{"success":true,', '"toolUseResult":{');
        expect(stateOf(relays([OUT_CALL, errored])[0])).toBe('failed');
    });

    test('a call with no result yet is sending, and turns sent when its result lands', () => {
        const model = createRowModel();
        model.add([OUT_CALL]);
        const [row] = model.rows;
        expect(stateOf(row)).toBe('sending');
        expect(model.add([OUT_RESULT]).changed).toEqual([row?.id]);
        expect(stateOf(row)).toBe('sent');
    });

    test('a result read on a later page than its call still settles it', () => {
        const model = createRowModel();
        model.add([REFUSED_RESULT]);
        model.addEarlier([REFUSED_CALL]);
        expect(stateOf(model.rows[0])).toBe('failed');
    });
});

describe('what is not a relay stays as it was', () => {
    test('a send that only asks to hear when a thread goes idle draws no row', () => {
        expect(rowsOf([SUBSCRIPTION])).toEqual([]);
    });

    test('a message typed in with hc send keeps its «↪ who: words» line', () => {
        const [row] = rowsOf([HC_SENT]);
        expect(row?.kind).toBe('mine');
        expect(row?.text).toBe(
            '↪ herdr-codie: Run this exact command and paste its output, nothing else: claude plugin',
        );
    });
});

function chatWith(lines: string[], again = lines) {
    let model = createRowModel();
    model.add(lines);
    const find = createFind();
    const view = createMessageRows({
        column: () => 700,
        find: () => find,
        heldIn: () => [],
        hisReactionsOn: () => [],
        idNow: (id: string) => id,
        isShowMore: () => true,
        look: () => ({ space: 'normal', tools: 'show' }),
        noteOf: () => null,
        notesOn: () => [],
        reactionsOn: () => [],
        room: () => 700,
        sent: { pathOf: () => null, relOf: () => null },
        sideNotes: () => [],
        withoutNotes: (row: { text: string }) => row.text,
    } as never);
    const shown = () =>
        view.shown(model.rows, { space: 'normal', tools: 'show' } as never);
    const reload = () => {
        model = createRowModel();
        model.add(again);
    };
    return { reload, shown, view };
}
const THEME = new Proxy({}, { get: () => '#336699' }) as never;

// his pick c (3 Dec 19:15): words say the direction, and a sent one sits on the right like his own bubbles
describe('a relay draws folded, in and out told apart by its words and its side', () => {
    const drawn = (lines: string[]) => {
        const { shown, view } = chatWith(lines);
        gpui.words.length = 0;
        gpui.styles.length = 0;
        view.row(shown()[0] as never, THEME, '');
        return { styles: [...gpui.styles], words: [...gpui.words] };
    };

    test('a received one reads «from» its sender, the first words and the time, on the left', () => {
        const { styles, words } = drawn([IN_AT_START]);
        expect(words).toEqual([
            'from',
            '🦉 clio',
            '[steer] two things, both in the spec now; put each under your lane…',
            clockOf('2026-12-03T12:08:54.837Z'),
        ]);
        expect(styles).not.toContain('justify_end');
    });

    test('a sent one reads «to» its receiver, on the right, and says when no thread took it', () => {
        const { styles, words } = drawn([REFUSED_CALL, REFUSED_RESULT]);
        expect(words).toEqual(
            expect.arrayContaining([
                'to',
                '⚡ 🔎 herdr | FRM-654',
                'not delivered',
            ]),
        );
        expect(styles).toContain('justify_end');
    });
});

describe('a press opens a relay, its head folds it, and an open one stays open', () => {
    test('a press opens it to its whole message', () => {
        const { shown, view } = chatWith([IN_AT_START]);
        expect(view.press(shown(), shown()[0]?.id ?? '')).toEqual({
            kind: 'redraw',
        });
        const open = shown()[0];
        expect(open?.look).toBeUndefined();
        expect(view.hasBody(open as never)).toBe(true);
    });

    test('a press in its words leaves it open, a press on its head folds it', () => {
        const { shown, view } = chatWith([IN_AT_START]);
        const id = shown()[0]?.id ?? '';
        view.press(shown(), id);
        expect(view.press(shown(), id)).toBeNull();
        expect(view.press(shown(), id, RELAY_FOLD)).toEqual({
            kind: 'redraw',
        });
        expect(shown()[0]?.look).toBe('fold');
    });

    test('an opened one stays open when its page is read again', () => {
        const { reload, shown, view } = chatWith([OUT_CALL, OUT_RESULT]);
        view.press(shown(), shown()[0]?.id ?? '');
        reload();
        expect(shown()[0]?.look).toBeUndefined();
    });

    test('it stays open by its message, when the page read again draws it from another line', () => {
        const twin = IN_QUEUED.replace(
            'd43b2ed4-a770-4465-ba84-f1334e3b973a',
            'c2f05dd2-7b3a-4196-966e-dbcfb8941324',
        );
        const { reload, shown, view } = chatWith([IN_AT_START], [twin]);
        view.press(shown(), shown()[0]?.id ?? '');
        reload();
        expect(shown()[0]?.id).not.toBe('7df5605b-2e4d-4a87-8a22-578a52493b3a');
        expect(shown()[0]?.look).toBeUndefined();
    });
});

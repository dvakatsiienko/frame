// opens a fleet Chrome tab in the background and prints its target id: `/json/new` and agent-browser's
// `tab new` bring Chrome to the front and take dima's focus (measured 2026-12-03); `background: true` does not
const port = process.env.FLEET_CHROME_PORT ?? '9333';
const url = process.argv[2] ?? 'about:blank';
const version = (await (
    await fetch(`http://127.0.0.1:${port}/json/version`)
).json()) as Version;
const ws = new WebSocket(version.webSocketDebuggerUrl);
const timer = setTimeout(() => fail('no answer in 10 s'), 10_000);

ws.onopen = () =>
    ws.send(
        JSON.stringify({
            id: 1,
            method: 'Target.createTarget',
            params: { background: true, url },
        }),
    );
ws.onmessage = (event) => {
    const reply = JSON.parse(String(event.data)) as Reply;
    clearTimeout(timer);
    ws.close();
    if (!reply.result) fail(reply.error?.message ?? 'no target');
    console.log(reply.result.targetId);
};

function fail(why: string): never {
    console.error(`fleet chrome: ${why}`);
    process.exit(1);
}

/* Types */
type Version = { webSocketDebuggerUrl: string };
type Reply = { result?: { targetId: string }; error?: { message: string } };

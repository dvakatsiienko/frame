// usage: bun run x-changedetector:watch-viewed <url…>   — marks each watch read once its change was read, so the next boot
// lists only what moved since (PK-349:W2936)
import { apiKey, watchApi, watchFor } from './watch-add.ts';

async function main(inputs: string[]) {
    if (!inputs.length) {
        console.error('usage: bun run x-changedetector:watch-viewed <url…>');
        process.exit(2);
    }
    const headers = { 'x-api-key': apiKey() };
    const list = (await (await fetch(watchApi, { headers })).json()) as Record<
        string,
        { url: string }
    >;
    const now = Math.floor(Date.now() / 1000);
    let failed = 0;
    for (const input of inputs) {
        const { url } = watchFor(input);
        const uuid = Object.entries(list).find(([, w]) => w.url === url)?.[0];
        if (!uuid) {
            console.error(`not watched: ${url}`);
            failed++;
            continue;
        }
        const res = await fetch(`${watchApi}/${uuid}`, {
            body: JSON.stringify({ last_viewed: now }),
            headers: { ...headers, 'content-type': 'application/json' },
            method: 'PUT',
        });
        if (res.ok) console.log(`read: ${url}`);
        else {
            console.error(`x-changedetector refused ${url}: ${res.status}`);
            failed++;
        }
    }
    if (failed) process.exit(1);
}

if (import.meta.main) await main(process.argv.slice(2));

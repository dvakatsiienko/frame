// usage: bun run x-changedetector:watch-viewed [--to <unix>] <url…>   — marks each watch read once its change was read, so the next
// boot lists only what moved since (PK-349:W2936); --to marks it read up to the time of that read, so a later change still shows
import { apiKey, watchApi, watchFor } from './watch-add.ts';

export function parseViewed(argv: string[], now: number) {
  const hasTo = argv[ 0 ] === '--to';
  const urls = hasTo ? argv.slice(2) : argv;
  const at = hasTo ? (argv[ 1 ] ?? '') : String(now);
  if (!urls.length || urls.some((u) => u.startsWith('--'))) return undefined;
  // a time past now (milliseconds, a typo) would hide changes still to come
  if (!/^[1-9]\d*$/.test(at) || Number(at) > now) return undefined;

  return { to: Number(at), urls };
}

async function main(argv: string[]) {
  const command = parseViewed(argv, Math.floor(Date.now() / 1000));
  if (!command) {
    console.error(
      'usage: bun run x-changedetector:watch-viewed [--to <unix>] <url…>',
    );
    process.exit(2);
  }
  const headers = { 'x-api-key': apiKey() };
  const list = (await (await fetch(watchApi, { headers })).json()) as Record<
    string,
    { url: string }
  >;
  let failed = 0;

  for (const input of command.urls) {
    const { url } = watchFor(input);
    const uuid = Object.entries(list).find(([ , w ]) => w.url === url)?.[ 0 ];
    if (!uuid) {
      console.error(`not watched: ${ url }`);
      failed++;
      continue;
    }
    const res = await fetch(`${ watchApi }/${ uuid }`, {
      body:    JSON.stringify({ last_viewed: command.to }),
      headers: { ...headers, 'content-type': 'application/json' },
      method:  'PUT',
    });
    if (res.ok) console.log(`read: ${ url }`);
    else {
      console.error(`x-changedetector refused ${ url }: ${ res.status }`);
      failed++;
    }
  }
  if (failed) process.exit(1);
}

if (import.meta.main) await main(process.argv.slice(2));

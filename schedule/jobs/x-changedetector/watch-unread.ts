// usage: bun run x-changedetector:watch-unread   — prints every unread changed watch with its reason and its diff, then the broken
// ones, then the time of this read with the watch-viewed command that marks them read up to it
import { apiKey, watchApi } from './watch-add.ts';

const changesApi = watchApi.replace(/watch$/, 'changes');
const maxLines = 40;

export function unreadOf(list: WatchList) {
  return Object.entries(list).filter(([ , w ]) => w.last_changed && !w.viewed);
}

export function report({ broken, changes, isIncomplete, to, unread }: Read) {
  const lines: string[] = [];
  const marked: string[] = [];

  for (const [ uuid, watch ] of unread) {
    const change = changes.find((c) => c.uuid === uuid);
    lines.push(`### ${ watch.title || watch.url }`, watch.url);
    if (change) {
      const net = change.no_net_difference ? ', no net difference' : '';
      lines.push(`uuid ${ uuid } · changes: ${ change.changes }${ net }`);
      if (change.diff) lines.push(change.diff);
    } else lines.push(`uuid ${ uuid } · no diff in this read`);
    lines.push('');
    // a watch the server ran out of time for was never shown, so it stays unread
    if (change || !isIncomplete) marked.push(watch.url);
  }

  if (broken.length) lines.push('## broken');

  for (const [ , watch ] of broken)
    lines.push(
      `- ${ watch.title || watch.url } · ${ watch.url } · ${ watch.last_error }`,
    );
  if (isIncomplete)
    lines.push(
      'incomplete: the server hit its time limit, run again after the mark',
    );

  lines.push(
    `read to ${ to } · unread ${ unread.length } · broken ${ broken.length }`,
  );
  if (marked.length) {
    const urls = marked.map((url) => `'${ url.replaceAll("'", `'\\''`) }'`);
    lines.push(
      `mark them: bun run x-changedetector:watch-viewed --to ${ to } ${ urls.join(' ') }`,
    );
  }

  return lines.join('\n');
}

async function main() {
  const headers = { 'x-api-key': apiKey() };
  const get = async <T>(url: string) => {
    const res = await fetch(url, { headers });
    if (!res.ok)
      throw new Error(
        `x-changedetector refused: ${ res.status } ${ await res.text() }`,
      );

    return (await res.json()) as T;
  };
  // taken before the list, so a change that lands during the read stays unread
  const to = Math.floor(Date.now() / 1000);
  const list = await get<WatchList>(watchApi);
  const unread = unreadOf(list);

  // one call per last-read time: a shared `from` would repeat changes already read
  const since = new Map<number, string[]>();

  for (const [ uuid ] of unread) {
    const watch = await get<{ last_viewed: number }>(`${ watchApi }/${ uuid }`);
    since.set(watch.last_viewed, [
      ...(since.get(watch.last_viewed) ?? []),
      uuid,
    ]);
  }

  const changes: Change[] = [];
  let isIncomplete = false;

  for (const [ from, uuids ] of since) {
    const query = new URLSearchParams({
      context:             '0',
      format:              'json',
      from:                String(from),
      limit:               '1000',
      max_lines_per_watch: String(maxLines),
      mode:                'net_change',
      to:                  String(to),
      uuids:               uuids.join(','),
    });
    const page = await get<{ incomplete: boolean; watches: Change[] }>(
      `${ changesApi }?${ query }`,
    );
    changes.push(...page.watches);
    isIncomplete ||= page.incomplete;
  }

  const broken = Object.entries(list).filter(([ , w ]) => w.last_error);
  console.log(report({ broken, changes, isIncomplete, to, unread }));
}

if (import.meta.main) await main();

/* Types */

interface Change {
  changes:           number;
  diff:              string;
  no_net_difference: boolean;
  uuid:              string;
}

interface Watch {
  last_changed: number;
  last_error:   string | false;
  title?:       string;
  url:          string;
  viewed:       boolean;
}

type WatchList = Record<string, Watch>;

interface Read {
  broken:       [string, Watch][];
  changes:      Change[];
  isIncomplete: boolean;
  to:           number;
  unread:       [string, Watch][];
}

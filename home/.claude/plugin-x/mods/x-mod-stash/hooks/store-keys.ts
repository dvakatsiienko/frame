// the store keys more than one layer writes, below them all so none imports upward; each names why it stays here:
// `reply:` is written at a turn's end (register.tsx), by a settled task (reply-fix.ts) and a held tell (held.ts), and read
// by the view, the rows and the shelf; `model:` and `herdr-read:` are read by session-record.ts, which every writer sits above
import type { BackgroundTask } from './parse.ts';

// a session's last reply: when it ended, its 🔭 wait; `ended` once the session itself exited
// waits: every background task's own name when the reply set no 🔭, so the board can list them all
export type Reply = {
  at:        number;
  // when a turn that was no keep-hot ping ended, an aborted or failed one too, which fires no Stop
  turnAt?:   number;
  // a keep-hot ping's reply end: it warms the cache without being a reply dima reads
  pingedAt?: number;
  name?:     string;
  wait?:     string;
  waits?:    string[];
  // the background tasks the wait came from, so an end notice can settle one
  tasks?:    BackgroundTask[];
  // the watches still running at that Stop, kept beside a 🔭 line, which drops `tasks`
  watches?:  { id?: string; name: string }[];
  ended?:    number;
};
// when a session's prompt cache was last read, by the record its own mod wrote: the one clock ❄️ and a cold send read
export const warmSinceOf = (reply: Partial<Reply> | undefined) =>
  reply?.at === undefined
    ? undefined
    : Math.max(reply.at, reply.turnAt ?? 0, reply.pingedAt ?? 0);
// a codie's round out at its sixth sense, unanswered: written at the send (round-wait.ts), read by session-record.ts below it
export const ROUND_WAIT = 'round-wait:';
export type RoundWait = { at?: number; name: string; sid: string };
// how far this session read herdr's ticks file for it: the `at` of the newest press taken, one key per session id
export const HERDR_READ = 'herdr-read:';
// how far this session read the band's presses: the `at` of the newest line taken, from its start on; written by
// band-presses.ts, published by session-record.ts below it
export const BAND_READ = 'band-read:';
export const REPLY = 'reply:';
// the model and effort of a session's main loop, as its last model request named them
export const MODEL = 'model:';

import type { On } from 'claude-code';

// a row's wait of `ms` mock time in two polls, not one a minute: the poll due next, then one at the wait's end. hooked
// above the row's `mock.clock`, or the clock takes the wait first
export function pollSkip(on: On, poll: number) {
  let wait: number | undefined;
  on('clock.after', { ms: poll }, (_$, e, next) => {
    const ms = wait ?? e.ms;
    wait = undefined;

    return next({ ...e, ms });
  });

  return (clock: { advance: (ms: number) => Promise<void> }, ms: number) => {
    wait = ms > poll ? ms - poll : undefined;

    return clock.advance(ms);
  };
}

// a row that only crosses the poll asks for a slower one; hooked above the row's own `env.get`, or that one answers first
export function slowPoll(on: On, ms: number) {
  on('env.get', { name: 'X_STASH_POLL_MS' }, () => ({ value: String(ms) }));
}

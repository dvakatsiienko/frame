// what a fixture's test imports from `vitest`; run.js runs what lands here
import { isDeepStrictEqual } from 'node:util';

globalThis.standInTests ??= [];

export const test = (name, body, timeout = 5000) =>
  globalThis.standInTests.push({ body, name, timeout });

const check = (isSame, got, want, how) => {
  if (isSame) return;
  const error = new Error(
    `expected ${ JSON.stringify(got) } to ${ how } ${ JSON.stringify(want) }`,
  );
  error.name = 'AssertionError';
  throw error;
};

export const expect = (got) => ({
  toBe:    (want) => check(Object.is(got, want), got, want, 'be'),
  toEqual: (want) =>
    check(isDeepStrictEqual(got, want), got, want, 'deeply equal'),
});

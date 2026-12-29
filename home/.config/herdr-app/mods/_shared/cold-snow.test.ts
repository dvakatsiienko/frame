import { existsSync } from 'node:fs';
import { expect, test, vi } from 'vitest';

const { all, element } = await vi.hoisted(() => import('./herdr-fakes.ts'));
vi.mock('gpui-kit', () => ({ div: element, image: element }));
const { coldSnow } = await import('./cold-snow.js');

// FRM-806: herdr draws a missing picture as nothing, with no error
test.each([
  [ 'tile', '#101418', 'mods/x-herdr-antenna/snow-tile-night.png' ],
  [ 'tile', '#f5f8f7', 'mods/x-herdr-antenna/snow-tile-day.png' ],
  [ 'tab', '#101418', 'mods/x-herdr-tab-pills/snow-tab-night.png' ],
  [ 'tab', '#f5f8f7', 'mods/x-herdr-tab-pills/snow-tab-day.png' ],
] as const)(
  'the snow of a %s on %s is a picture its mod ships',
  (part, background, path) => {
    const [ picture ] = all(coldSnow({ background }, part)).flatMap(
      (d) => d.made,
    );
    expect(picture).toBe(path);
    expect(existsSync(`${ import.meta.dirname }/../../${ path }`)).toBe(true);
  },
);

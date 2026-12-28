import { describe, expect, test } from 'vitest';

import { bannerIn, CARD_WIDTHS, tabSizeIn, tabStatusIn } from './tab-status.js';

// FRM-664:W6: the top tabs' status tile shows unless he hid it in x-herdr-settings
const file = (rows: Record<string, unknown>) => JSON.stringify({ rows, v: 1 });

describe('tab status from the settings file', () => {
  test('no file, or no row, shows the tile, as before the setting', () => {
    expect(tabStatusIn(null)).toBe('visible');
    expect(tabStatusIn(file({ 'chatter.metalHud': true }))).toBe('visible');
  });

  test('his «hidden» hides it', () => {
    expect(tabStatusIn(file({ 'tabs.status': 'hidden' }))).toBe('hidden');
  });

  test('a file mid-write or a value no choice offers shows the tile', () => {
    expect(tabStatusIn('{"rows": {"tabs.st')).toBe('visible');
    expect(tabStatusIn(file({ 'tabs.status': 'off' }))).toBe('visible');
  });
});

// FRM-753:W3: the cards hug their names unless he picked them wider, toward the pills' 260 px
describe('tab size from the settings file', () => {
  test('no row, a value no choice offers or a file mid-write hugs the name', () => {
    expect([
      tabSizeIn(null),
      tabSizeIn(file({ 'tabs.size': 'huge' })),
      tabSizeIn('{"rows":'),
    ]).toEqual([ 'hug', 'hug', 'hug' ]);
  });

  test('his «roomy» widens a closed card up to the pills, «fill» sets no most', () => {
    const widths = [ 'wide', 'fill' ].map(
      (size) => CARD_WIDTHS[ tabSizeIn(file({ 'tabs.size': size })) ],
    );
    expect(widths).toEqual([
      { max: 260, min: 180 },
      { max: null, min: 0 },
    ]);
  });
});

// FRM-807: Blender's harbour stands until he picks today's drawing; anything unsure falls back to today's
describe('the logo from the settings file', () => {
  test('no file or no row is Blender, «today» and a value no choice offers are today', () => {
    expect([
      bannerIn(null),
      bannerIn(file({ 'tabs.size': 'wide' })),
      bannerIn(file({ 'tabs.banner': 'blender' })),
      bannerIn(file({ 'tabs.banner': 'today' })),
      bannerIn(file({ 'tabs.banner': 'clay' })),
    ]).toEqual([ 'blender', 'blender', 'blender', 'today', 'today' ]);
  });
});

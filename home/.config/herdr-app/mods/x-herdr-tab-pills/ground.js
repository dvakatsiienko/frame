// the window's ground picture follows light and dark: herdr ties a layout's background picture to the layout, never to
// the theme (herdrdev/herdr-app#1950), and keeps a picture by its path, so a file swapped under the same path never
// shows until a restart. layout.set refuses the whole tree (a host argument nests at most 16 levels), so the swap
// rewrites the picture's one line in the shown layout's file, which herdr reloads live (all probed 15 Dec)
import { appHome, readTextFile, shared, writeTextFile } from 'herdr';

const DAY = 'backgrounds/ground-day.svg';
const NIGHT = 'backgrounds/ground-night.svg';

/**
 * the layout's text with its ground turned to the picture `isDark` wants, or null when it already shows it or its
 * picture is not one of ours
 * @param {string} text @param {boolean} isDark
 */
export function groundTurned(text, isDark) {
    const [from, to] = isDark ? [DAY, NIGHT] : [NIGHT, DAY];
    const line = new RegExp(`("image":\\s*)"${from}"`);
    return line.test(text) ? text.replace(line, `$1"${to}"`) : null;
}

/** @param {boolean} isDark */
export async function groundFollow(isDark) {
    const name = shared('layout');
    if (typeof name !== 'string') return;
    const path = `${appHome()}/layouts/${name}.json`;
    const text = await readTextFile(path);
    const turned = text && groundTurned(text, isDark);
    // a write that lost a race with another edit is dropped: the next flip turns it again
    if (turned) await writeTextFile(path, turned, text).catch(() => null);
}

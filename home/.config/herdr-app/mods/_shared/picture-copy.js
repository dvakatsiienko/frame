// a picture's copies under the app dir, the only place herdr's image() reads: their names, sizes and cuts, made by sips

import { exec } from 'herdr';

/** what no other path's copies start with: two 32-bit hashes, since one alone let `Aa` and `BB` share a file @param {string} path */
export function copyPrefix(path) {
    let h = 0;
    let f = 0x811c9dc5;
    for (const c of path) {
        const code = c.codePointAt(0) ?? 0;
        h = (h * 31 + code) >>> 0;
        f = Math.imul(f ^ code, 0x01000193) >>> 0;
    }
    return `${h.toString(36)}-${f.toString(36)}`;
}

/**
 * a copy's name, by its path and change time: herdr keeps a file it drew by its name, so a picture shot again at one path
 * shows only under a new one
 * @param {string} path @param {string} time as `changeTime` answers it @param {string} [ext]
 */
export const copyName = (path, time, ext = '.png') =>
    `${copyPrefix(path)}-${time}${ext}`;

/** @param {string} command @param {string[]} args @returns {Promise<string | null>} what it said, null when it failed */
const said = async (command, args) => {
    const r = await exec(command, args).catch(
        /** @returns {null} */ () => null,
    );
    return r?.code === 0 ? r.stdout : null;
};

/** when a file last changed, in seconds; null when it is not there, or a link to none @param {string} path @returns {Promise<string | null>} */
export async function changeTime(path) {
    const answer = await said('stat', ['-L', '-f', '%m %HT', path]);
    // -L reads a link's target; a link to none it reads as the link itself
    const [, time, kind] = /^(\d+) (.+)/.exec(answer ?? '') ?? [];
    return time && kind !== 'Symbolic Link' ? time : null;
}

/** a picture's size in pixels; null for a file sips can't read @param {string} path @returns {Promise<{ w: number, h: number } | null>} */
export async function pictureSize(path) {
    const got = await said('sips', [
        '-g',
        'pixelWidth',
        '-g',
        'pixelHeight',
        path,
    ]);
    const w = Number(/pixelWidth: (\d+)/.exec(got ?? '')?.[1]);
    const h = Number(/pixelHeight: (\d+)/.exec(got ?? '')?.[1]);
    return w && h ? { h, w } : null;
}

/** the whole picture as a png, its longer side `px` at most @param {string} from @param {string} out @param {number} px */
export const scaleToFit = async (from, out, px) =>
    (await said('sips', [
        '-Z',
        String(px),
        '-s',
        'format',
        'png',
        from,
        '--out',
        out,
    ])) !== null;

/**
 * the picture as a png that fills a box of `w` × `h` pixels: scaled until both sides cover it, then cut from the middle
 * @param {string} from @param {string} out @param {{ w: number, h: number }} box @param {{ w: number, h: number }} size the picture's own
 */
export async function cutToFill(from, out, box, size) {
    const isWide = size.w / size.h > box.w / box.h;
    const scaled = await said('sips', [
        '-s',
        'format',
        'png',
        isWide ? '--resampleHeight' : '--resampleWidth',
        String(isWide ? box.h : box.w),
        from,
        '--out',
        out,
    ]);
    if (scaled === null) return false;
    return (
        (await said('sips', ['-c', String(box.h), String(box.w), out])) !== null
    );
}

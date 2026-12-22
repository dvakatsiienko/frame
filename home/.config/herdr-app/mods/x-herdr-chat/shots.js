// Pictures waiting over the quill until sent. A pasted screenshot is saved here as a png and goes the way a dropped
// picture does, by its path (FRM-613): never into Claude's own prompt, so × edits only our list. The png is its own
// preview, kept per thread in shots.json, so a chat reload still shows what waits.
import { mkdir, readFile, readdir, unlink, writeFile } from 'fs/promises';
import { appHome, exec } from 'herdr';

import {
    changeTime,
    copyName,
    copyPrefix,
    cutToFill,
    pictureSize,
    scaleToFit,
} from './picture-copy.js';

// image() loads from the app's own directory, so the previews live under it
export const SHOTS_DIR = 'data/x-herdr-chat/shots';
const storePath = () => `${appHome()}/data/x-herdr-chat/shots.json`;

/** @typedef {Record<string, string[]>} ShotStore thread (its transcript file) → preview paths under the app dir */

/** @param {string | null} text @returns {ShotStore} */
export function parseShots(text) {
    try {
        const parsed = JSON.parse(text ?? '{}');
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
            ? Object.fromEntries(
                  Object.entries(parsed).filter(
                      ([, list]) =>
                          Array.isArray(list) &&
                          list.every((p) => typeof p === 'string'),
                  ),
              )
            : {};
    } catch {
        return {};
    }
}

/**
 * the store after a thread's waiting files change, under `<thread> files`, so a reload brings them back: ours (a
 * pasted png) by its place under the app dir, a file dropped or picked from elsewhere by its own path
 * @param {ShotStore} store @param {string} thread @param {string[]} files @param {string} home
 * @returns {ShotStore}
 */
export function withWaitingFiles(store, thread, files, home) {
    // ours by its place under the app dir, a file from elsewhere by its own path: both come back after a reload
    const own = `${home}/`;
    const kept = files.map((p) =>
        p.startsWith(own) ? p.slice(own.length) : p,
    );
    const key = `${thread} files`;
    const { [key]: _old, ...rest } = store;
    return kept.length ? { ...rest, [key]: kept } : rest;
}

/**
 * each thread's waiting files as paths, read back from the store
 * @param {ShotStore} store @param {string} home @returns {[string, string[]][]}
 */
export const waitingFiles = (store, home) =>
    Object.entries(store)
        .filter(([key]) => key.endsWith(' files'))
        .map(([key, rels]) => [
            key.slice(0, -' files'.length),
            rels.map((r) => (r.startsWith('/') ? r : `${home}/${r}`)),
        ]);

// a picture's square thumb under the app dir
export const THUMBS_DIR = 'data/x-herdr-chat/thumbs';
// a square is drawn at 96 points: three pixels a point keep it sharp on a retina screen, zoomed too
export const SQUARE_PX = 288;

/**
 * a picture as a sharp square that fills its frame: scaled so its short side fits, the middle cut out
 * @param {string} path @returns {Promise<string | null>} its rel under the app dir
 */
export async function saveSquareThumb(path) {
    const time = await changeTime(path);
    const size = time && (await pictureSize(path));
    if (!size) return null;
    const rel = `${THUMBS_DIR}/sq-${copyName(path, time)}`;
    await mkdir(`${appHome()}/${THUMBS_DIR}`, { recursive: true });
    const box = { h: SQUARE_PX, w: SQUARE_PX };
    return (await cutToFill(path, `${appHome()}/${rel}`, box, size))
        ? rel
        : null;
}

// a dropped picture's preview, scaled down under the app dir (image() reads only there): its path, or null
/** @param {string} path @param {number} at a stamp no other preview has @returns {Promise<string | null>} */
export async function saveFileShot(path, at) {
    const rel = `${SHOTS_DIR}/shot-${at}.png`;
    await mkdir(`${appHome()}/${SHOTS_DIR}`, { recursive: true });
    return (await scaleToFit(path, `${appHome()}/${rel}`, 224)) ? rel : null;
}

/**
 * the previews that are copies this chat made, safe to remove: a dropped picture's scaled copy. a pasted picture is its
 * own preview, the only file of a shot he took, and is never among them: it stays until his word (five of his shots
 * were lost on 2026-11-16 to a sweep that removed them at each load of the mod)
 * @param {{ path: string, rel: string | null | undefined }[]} pictures each picture waiting in a box and its preview
 * @param {string} home the app dir
 * @returns {string[]}
 */
export function previewCopies(pictures, home) {
    return pictures.flatMap(({ path, rel }) =>
        rel && path !== `${home}/${rel}` ? [rel] : [],
    );
}

// removes preview copies this chat made (see previewCopies): never anything outside SHOTS_DIR
/** @param {string[]} rels */
export async function deletePreviewCopies(rels) {
    await Promise.all(
        rels
            .filter((rel) => rel.startsWith(`${SHOTS_DIR}/shot-`))
            .map((rel) => unlink(`${appHome()}/${rel}`).catch(() => {})),
    );
}

/** @returns {Promise<ShotStore>} */
export async function loadShots() {
    return parseShots(await readFile(storePath(), 'utf8').catch(() => null));
}

/** @param {ShotStore} store */
export async function saveShots(store) {
    await mkdir(`${appHome()}/${SHOTS_DIR}`, { recursive: true });
    await writeFile(storePath(), `${JSON.stringify(store, null, 2)}\n`);
}

// a picture the viewer shows, whole: image() reads only under the app dir, so one from elsewhere is copied there once
export const VIEW_DIR = 'data/x-herdr-chat/view';

// two openings of one picture each copy into their own part
let parts = 0;

/** the copies earlier openings left of a path, the newest first; one from before their names held a time is the oldest @param {string} path */
async function earlierCopies(path) {
    const prefix = copyPrefix(path);
    const names = await readdir(`${appHome()}/${VIEW_DIR}`).catch(
        /** @returns {string[]} */ () => [],
    );
    /** @param {string} name */
    const timeOf = (name) =>
        Number(/^-(\d+)/.exec(name.slice(prefix.length))?.[1] ?? 0);
    return names
        .filter(
            (name) =>
                name.startsWith(prefix) &&
                /^[-.]/.test(name.slice(prefix.length)),
        )
        .sort((a, b) => timeOf(b) - timeOf(a));
}

/**
 * a file gone since (a thread's scratchpad is cleared) shows from the copy an earlier opening left; one on disk never does
 * @param {string} path
 * @returns {Promise<{ rel: string, w: number, h: number, isEarlier: boolean } | null>} null: gone and never opened here, or not readable
 */
export async function viewCopy(path) {
    const own = `${appHome()}/`;
    const time = await changeTime(path);
    if (path.startsWith(own) || !time) {
        const [earlier] = time ? [] : await earlierCopies(path);
        const rel = path.startsWith(own)
            ? path.slice(own.length)
            : `${VIEW_DIR}/${earlier}`;
        const size = await pictureSize(`${own}${rel}`);
        return size ? { ...size, isEarlier: !time, rel } : null;
    }
    await mkdir(`${own}${VIEW_DIR}`, { recursive: true });
    const ext = /\.\w+$/.exec(path)?.[0] ?? '.png';
    const name = copyName(path, time, ext);
    // a copy cut short never takes the place of a whole one
    const part = `${own}${VIEW_DIR}/part-${++parts}${ext}`;
    const size = (await ran('cp', path, part)) ? await pictureSize(part) : null;
    if (!size || !(await ran('mv', part, `${own}${VIEW_DIR}/${name}`))) {
        await unlink(part).catch(() => {});
        return null;
    }
    for (const old of await earlierCopies(path))
        if (old !== name)
            await unlink(`${own}${VIEW_DIR}/${old}`).catch(() => {});
    return { ...size, isEarlier: false, rel: `${VIEW_DIR}/${name}` };
}

/** @param {string} command @param {string} from @param {string} to */
const ran = async (command, from, to) =>
    (await exec(command, [from, to]).catch(/** @returns {null} */ () => null))
        ?.code === 0;

// a picture onto the clipboard as an image, the way CleanShot's copy puts one (JXA, read only from the file)
const MAC_COPY_IMAGE = `ObjC.import("AppKit");
function run(argv) {
  const image = $.NSImage.alloc.initWithContentsOfFile(argv[0]);
  if (!image || image.isNil()) return "";
  const pb = $.NSPasteboard.generalPasteboard;
  pb.clearContents;
  return pb.writeObjects($([image])) ? "copied" : "";
}`;

/** @param {string} path @returns {Promise<boolean>} */
export async function copyPicture(path) {
    const r = await exec('osascript', [
        '-l',
        'JavaScript',
        '-e',
        MAC_COPY_IMAGE,
        path,
    ]).catch(/** @returns {null} */ () => null);
    return r?.code === 0 && r.stdout.trim() === 'copied';
}

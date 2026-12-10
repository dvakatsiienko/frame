// an orbit card's files, drawn (FRM-676): a picture previews from a scaled copy under the app dir (image() reads only
// there) and a click opens the chat's viewer, a file is a row that opens it, a missing one says «not found»; the
// rules live in pictures.js

import { mkdir, unlink } from 'fs/promises';
import { h_flex, v_flex } from 'gpui-base';
import { div, image } from 'gpui-kit';
import { appHome, exec, home, layout, run, setShared } from 'herdr';

import { CHAT_VIEW, chatSelectArgs } from './chat-asks.js';
import { SIZE, drawnSize } from './look.js';
import { openPath } from './open-path.js';
import {
    attachmentsOf,
    cardFiles,
    isPictureName,
    pressPicture,
    previewSize,
    spanFiles,
} from './pictures.js';
import { filesListed, repoFilesArgs } from './span-files.js';

const PREVIEW_DIR = 'data/x-herdr-orbit/previews';
// a preview is drawn at most 104 points tall: three pixels a point keep it sharp on a retina screen
const COPY_PX = 480;
// the card's inner width before it is measured
const ROOM_GUESS = 240;

/** a copy's name no other path shares @param {string} path */
function copyName(path) {
    let h = 0;
    let f = 0x811c9dc5;
    for (const c of path) {
        const code = c.codePointAt(0) ?? 0;
        h = (h * 31 + code) >>> 0;
        f = Math.imul(f ^ code, 0x01000193) >>> 0;
    }
    return `${h.toString(36)}-${f.toString(36)}.png`;
}

/** @param {string[]} args @returns {Promise<string | null>} */
const sips = async (args) => {
    const r = await exec('sips', args).catch(/** @returns {null} */ () => null);
    return r?.code === 0 ? r.stdout : null;
};

/**
 * a picture's preview copy, the whole picture scaled down; named by its change time too, so a picture shot again at
 * the same path gets a new copy (herdr's image() keeps a file it drew by its name); a file sips can't read is a plain
 * file, its row, never «not found»
 * @param {string} path @param {string} time
 */
async function previewCopy(path, time) {
    const rel = `${PREVIEW_DIR}/${copyName(`${path}@${time}`)}`;
    const out = `${appHome()}/${rel}`;
    await mkdir(`${appHome()}/${PREVIEW_DIR}`, { recursive: true });
    const made = await sips([
        '-Z',
        String(COPY_PX),
        '-s',
        'format',
        'png',
        path,
        '--out',
        out,
    ]);
    if (made === null) return true;
    const size = await sips(['-g', 'pixelWidth', '-g', 'pixelHeight', out]);
    const w = Number(/pixelWidth: (\d+)/.exec(size ?? '')?.[1]);
    const h = Number(/pixelHeight: (\d+)/.exec(size ?? '')?.[1]);
    return w && h ? { h, rel, w } : true;
}

/** removes a copy this deck made, never anything outside its own folder @param {unknown} got */
async function dropCopy(got) {
    const rel = /** @type {{ rel?: unknown }} */ (got)?.rel;
    if (typeof rel === 'string' && rel.startsWith(`${PREVIEW_DIR}/`))
        await unlink(`${appHome()}/${rel}`).catch(() => {});
}

/** what git answers, null when it refuses @param {string[]} args */
const git = async (args) => {
    const r = await exec('git', args).catch(/** @returns {null} */ () => null);
    return r?.code === 0 ? r.stdout : null;
};

/**
 * each path's change time and whether it is a folder, by path; a path that does not exist, or a link to none, is absent
 * @param {string[]} paths @returns {Promise<Map<string, { time: string, isFolder: boolean }>>}
 */
async function changeTimes(paths) {
    const r = await exec('stat', ['-L', '-f', '%m\t%HT\t%N', ...paths]).catch(
        /** @returns {null} */ () => null,
    );
    const times = new Map();
    for (const line of (r?.stdout ?? '').split('\n')) {
        const [, time, kind, path] = /^(\d+)\t([^\t]+)\t(.+)$/.exec(line) ?? [];
        // -L reads a link's target; a link to none it reads as the link itself
        if (time && path && kind !== 'Symbolic Link')
            times.set(path, { isFolder: kind === 'Directory', time });
    }
    return times;
}

const chatDoors = {
    askView: (/** @type {unknown} */ ask) => setShared(CHAT_VIEW, ask),
    selectChat: () => {
        const chat = chatSelectArgs(layout());
        if (chat) run('layout.select', chat);
    },
};

/** @param {{ audioApp: () => string | null }} deps `audioApp`: the app his settings open audio in, null: the system's choice */
export function createCardFiles(deps) {
    /** what each path was found as: a tile copy, true for a file, false for none @type {Map<string, unknown>} */
    const found = new Map();
    /** each path's change time when it was looked at @type {Map<string, string>} */
    const seen = new Map();
    /** the one file of a name in a thread's repo, by `<cwd>\0<name>`, null for several: asked of git at each look, so a new file or a moved one counts @type {Map<string, string | null>} */
    const inRepo = new Map();
    let room = ROOM_GUESS;
    /** a look runs alone: one asked meanwhile runs after it, with the newest rows */
    let isLooking = false;
    /** @type {[Rows, string[]] | null} */
    let queued = null;

    /** where an ask's paths are read from @param {string | null | undefined} cwd its thread's folder */
    const where = (cwd) => ({
        cwd: cwd ?? null,
        home: home(),
        inRepo: (/** @type {string} */ cwd, /** @type {string} */ name) =>
            inRepo.get(`${cwd}\0${name}`) ?? null,
    });

    /**
     * each bare file name a code span holds, looked for in its thread's repo; one no repo has may stand in the thread's
     * own folder
     * @param {Rows} rows @returns {Promise<boolean>} whether any name's file changed
     */
    async function lookInRepos(rows) {
        /** @type {Map<string, { cwd: string, bare: string, own: string }>} */
        const names = new Map();
        for (const { asks, cwd } of rows) {
            if (!cwd) continue;
            const here = {
                ...where(cwd),
                inRepo: (/** @type {string} */ dir, /** @type {string} */ n) =>
                    `${dir}/${n}`,
            };
            for (const { bare, path } of asks.flatMap((a) =>
                spanFiles(a, here),
            ))
                if (bare)
                    names.set(`${cwd}\0${bare}`, { bare, cwd, own: path });
        }
        let isChanged = false;
        for (const [key, { bare, cwd, own }] of names) {
            const top = await git(['-C', cwd, 'rev-parse', '--show-toplevel']);
            const listed = top && (await git(repoFilesArgs(cwd, bare)));
            const files = filesListed(listed || '');
            const file =
                files.length > 1
                    ? null
                    : top && files[0]
                      ? `${top.trim()}/${files[0]}`
                      : own;
            if (inRepo.get(key) === file) continue;
            inRepo.set(key, file);
            isChanged = true;
        }
        return isChanged;
    }

    /** @param {Rows} rows @param {string[]} steered the files waiting in steer boxes, a picture's thumb drawn from its copy */
    async function lookOnce(rows, steered) {
        let isChanged = await lookInRepos(rows);
        /** @type {Map<string, boolean>} each path, and whether it is a picture */
        const named = new Map([
            ...rows
                .flatMap((r) =>
                    r.asks.flatMap((a) => attachmentsOf(a, where(r.cwd))),
                )
                .map(
                    (f) =>
                        /** @type {[string, boolean]} */ ([
                            f.path,
                            f.isPicture,
                        ]),
                ),
            ...steered.map(
                (p) => /** @type {[string, boolean]} */ ([p, isPictureName(p)]),
            ),
        ]);
        if (!named.size) return isChanged;
        const times = await changeTimes([...named.keys()]);
        for (const [path, isPicture] of named) {
            const { isFolder = false, time } = times.get(path) ?? {};
            if (found.has(path) && seen.get(path) === time) continue;
            const got = !time
                ? false
                : isFolder
                  ? 'folder'
                  : isPicture
                    ? await previewCopy(path, time)
                    : true;
            await dropCopy(found.get(path));
            found.set(path, got);
            if (time) seen.set(path, time);
            else seen.delete(path);
            isChanged = true;
        }
        return isChanged;
    }

    /**
     * looks again at the files the asks name and the steer boxes hold, a copy redone when its file changed: whether
     * any changed
     * @param {Rows} rows @param {string[]} [steered]
     */
    async function look(rows, steered = []) {
        if (isLooking) {
            queued = [rows, steered];
            return false;
        }
        isLooking = true;
        try {
            let isChanged = await lookOnce(rows, steered);
            while (queued) {
                const next = queued;
                queued = null;
                isChanged = (await lookOnce(...next)) || isChanged;
            }
            return isChanged;
        } finally {
            isLooking = false;
        }
    }

    /**
     * the card's file lines, or none
     * @param {import('./deck-types.js').Theme} t @param {Asked} ask @param {string} key
     * @param {string | null} [cwd] its thread's folder
     */
    function view(t, ask, key, cwd) {
        const shown = cardFiles(attachmentsOf(ask, where(cwd)), found);
        if (!shown.length) return [];
        const pictures = shown.filter(
            (f) =>
                f.kind === 'picture' ||
                (f.kind === 'reading' && isPictureName(f.name)),
        );
        const rest = shown.filter((f) => !pictures.includes(f));
        /** @param {import('./pictures.js').CardFile} f @param {number} i */
        const tile = (f, i) => {
            const size =
                f.kind === 'picture'
                    ? previewSize(f.w, f.h, room)
                    : { h: 104, w: 104 };
            const frame = div()
                .id(`tile-${key}-${i}`)
                .tab_stop(false)
                .w(size.w)
                .h(size.h)
                .flex_none()
                .rounded(8)
                .overflow_hidden()
                .border_1()
                .border_color(t.border)
                .bg(t.background);
            if (f.kind !== 'picture') return frame;
            return frame
                .cursor_pointer()
                .hover((st) => st.border_color(t.accent))
                .tooltip(`view ${f.name}, ⌘-click opens your app`)
                .on_click((e, _cx) =>
                    pressPicture(
                        shown,
                        f.path,
                        Boolean(e.modifiers.platform),
                        Date.now(),
                        chatDoors,
                    ),
                )
                .child(image(f.rel).size_full());
        };
        /** @param {import('./pictures.js').CardFile} f @param {number} i */
        const chip = (f, i) => {
            const id = `chip-${key}-${i}`;
            const base = h_flex()
                .id(id)
                .tab_stop(false)
                .gap(6)
                .items_center()
                .px(10)
                .py(4)
                .rounded(8)
                .border_1()
                .border_color(t.border)
                .bg(t.background)
                .text_size(SIZE.secondary);
            if (f.kind === 'file' || f.kind === 'folder')
                return base
                    .text_color(t.foreground)
                    .cursor_pointer()
                    .hover((st) => st.border_color(t.accent))
                    .on_click((_e, cx) => openFile(f.path, cx))
                    .child(f.kind === 'folder' ? '📁' : '📄')
                    .child(f.name);
            return base
                .text_color(t.dim)
                .child(
                    f.kind === 'missing'
                        ? `not found: ${f.name}`
                        : `reading ${f.name}…`,
                );
        };
        return [
            v_flex()
                .gap(8)
                .w_full()
                .on_size_change((size, cx) => {
                    const next = Math.round(drawnSize(size.width));
                    if (next > 0 && next !== room) {
                        room = next;
                        cx.notify();
                    }
                })
                .when(pictures.length > 0, (el) =>
                    el.child(
                        h_flex()
                            .flex_wrap()
                            .gap(8)
                            .children(pictures.map(tile)),
                    ),
                )
                .when(rest.length > 0, (el) =>
                    el.child(
                        h_flex().flex_wrap().gap(6).children(rest.map(chip)),
                    ),
                ),
        ];
    }

    /** a file or folder he clicked; one gone since reads «not found» @param {string} path @param {import('./deck-types.js').Context} cx */
    function openFile(path, cx) {
        cx.spawn(async (cx) => {
            if (await openPath(path, deps.audioApp(), exec)) return;
            found.set(path, false);
            seen.delete(path);
            cx.notify();
        });
    }

    /** a picture's preview copy under the app dir, once looked at @param {string} path @returns {string | null} */
    function previewOf(path) {
        const got = /** @type {{ rel?: unknown } | undefined} */ (
            found.get(path)
        );
        return typeof got?.rel === 'string' ? got.rel : null;
    }

    /** a steer box's picture opens in the chat's viewer, the box's other pictures a step away @param {string[]} pictures @param {string} path */
    function openPicture(pictures, path) {
        chatDoors.selectChat();
        chatDoors.askView({
            at: Math.max(0, pictures.indexOf(path)),
            files: pictures,
            isDesktop: false,
            time: Date.now(),
        });
    }

    /** the code spans of an ask a file row opens, so they need no copy press @param {Asked} ask @param {string | null} [cwd] its thread's folder */
    const openedSpans = (ask, cwd) =>
        new Set(
            spanFiles(ask, where(cwd))
                .filter((f) => found.get(f.path))
                .map((f) => f.span),
        );

    return { look, openPicture, openedSpans, previewOf, view };
}

/* Types */

/** @typedef {{ text: string, link: string | null, pick?: string | null }} Asked */
/** @typedef {{ asks: Asked[], cwd?: string | null }[]} Rows */

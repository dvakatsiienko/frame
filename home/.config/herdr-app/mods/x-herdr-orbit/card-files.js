// an orbit card's files, drawn (FRM-676) as T20 draws what a message carries: pictures on one row, two of them and
// «+N» for the rest, files and links on the next; a picture previews from a copy under the app dir (image() reads only
// there) and a click opens the chat's viewer, a file is a pill that opens it, one gone since struck through, one never
// there none (FRM-753:W12); the rules
// live in pictures.js

import { mkdir, unlink } from 'fs/promises';
import { h_flex, v_flex } from 'gpui-base';
import { div, image } from 'gpui-kit';
import { appHome, exec, home, layout, run, setShared } from 'herdr';

import { PILL } from './ask-card.js';
import { CHAT_VIEW, chatSelectArgs } from './chat-asks.js';
import { hinted } from './hint.js';
import { SIZE } from './look.js';
import { openPath } from './open-path.js';
import {
    attachmentsOf,
    cardFiles,
    isPictureName,
    pressPicture,
    spanFiles,
} from './pictures.js';
import {
    fileKinds,
    filesListed,
    isFileShaped,
    repoFilesArgs,
    repoKindsArgs,
    spanPlace,
} from './span-files.js';
import { tint } from './tint.js';

const PREVIEW_DIR = 'data/x-herdr-orbit/previews';
// the whole picture's copy, for the steer box's thumb and the viewer
const COPY_PX = 480;
// T20: a card's picture is 132 × 75, cut to fill; its copy at three pixels a point keeps it sharp on a retina screen
const THUMB = { h: 75, w: 132 };
const THUMB_PX = 3;
// T20: two pictures show, «+N» opens the rest
const FOLD_AT = 2;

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
 * a picture's preview copies: the whole picture scaled down, and the card's thumb cut from it to fill 132 × 75; named by
 * its change time too, so a picture shot again at the same path gets new copies (herdr's image() keeps a file it drew by
 * its name); a file sips can't read is a plain file, its pill, never missing
 * @param {string} path @param {string} time
 */
async function previewCopy(path, time) {
    const name = copyName(`${path}@${time}`);
    const rel = `${PREVIEW_DIR}/${name}`;
    const thumb = `${PREVIEW_DIR}/thumb-${name}`;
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
    if (!w || !h) return true;
    // scaled until both sides cover the thumb, then cut from the middle
    const isWide = w / h > THUMB.w / THUMB.h;
    const cut = await sips([
        isWide ? '--resampleHeight' : '--resampleWidth',
        String((isWide ? THUMB.h : THUMB.w) * THUMB_PX),
        out,
        '--out',
        `${appHome()}/${thumb}`,
    ]);
    const isCut =
        cut !== null &&
        (await sips([
            '-c',
            String(THUMB.h * THUMB_PX),
            String(THUMB.w * THUMB_PX),
            `${appHome()}/${thumb}`,
        ])) !== null;
    return { rel, thumb: isCut ? thumb : rel };
}

/** removes the copies this deck made, never anything outside its own folder @param {unknown} got */
async function dropCopy(got) {
    const { rel, thumb } = /** @type {{ rel?: unknown, thumb?: unknown }} */ (
        got ?? {}
    );
    for (const copy of new Set([rel, thumb]))
        if (typeof copy === 'string' && copy.startsWith(`${PREVIEW_DIR}/`))
            await unlink(`${appHome()}/${copy}`).catch(() => {});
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

/** a theme colour by its name, our own `ask_*` ones included @param {import('./deck-types.js').Theme} t @param {string} name */
const paintOf = (t, name) =>
    /** @type {Record<string, import('gpui-kit').Color>} */ (t)[name] ??
    t.border;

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
    /** the file extensions each thread folder's repo holds, asked of git once a folder @type {Map<string, Set<string>>} */
    const kinds = new Map();
    /** the cards whose pictures he opened past the fold, by card key @type {Set<string>} */
    const unfolded = new Set();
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
        for (const { cwd } of rows) {
            if (!cwd || kinds.has(cwd)) continue;
            kinds.set(cwd, fileKinds((await git(repoKindsArgs(cwd))) || ''));
            isChanged = true;
        }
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
            // a file seen once and gone since keeps its pill, struck; one never there draws nothing
            const got = !time
                ? found.get(path)
                    ? 'gone'
                    : false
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
     * the card's attachments as T20 draws them: its pictures on one row, its files and its link on the next; none
     * when it has neither
     * @param {import('./deck-types.js').Theme} t @param {Asked} ask @param {string} key
     * @param {string | null} [cwd] its thread's folder
     * @param {ReturnType<typeof h_flex>[]} [links] the ask's link, on the files' row
     */
    function view(t, ask, key, cwd, links = []) {
        const shown = cardFiles(attachmentsOf(ask, where(cwd)), found);
        if (!shown.length && !links.length) return [];
        const pictures = shown.filter(
            (f) =>
                f.kind === 'picture' ||
                (f.kind === 'reading' && isPictureName(f.name)),
        );
        const rest = shown.filter((f) => !pictures.includes(f));
        const isOpen = unfolded.has(key);
        const folded = pictures.length - FOLD_AT;
        const drawn =
            folded > 0 && !isOpen ? pictures.slice(0, FOLD_AT) : pictures;
        /** @param {import('./pictures.js').CardFile} f @param {number} i */
        const tile = (f, i) => {
            // T20's ring is a 1 px shadow outside the picture: here a 1 px edge around it, so the box is 2 px wider
            const frame = div()
                .id(`tile-${key}-${i}`)
                .tab_stop(false)
                .w(THUMB.w + 2)
                .h(THUMB.h + 2)
                .flex_none()
                .rounded(9)
                .overflow_hidden()
                .border_1()
                // ink 14 % over the card's own ground, as T20's ring; a picture still being read gets the ground's fill
                .border_color(tint(t.foreground, '24'));
            if (f.kind !== 'picture') return frame.bg(t.background);
            const tile = frame
                .cursor_pointer()
                .hover((st) => st.border_color(t.accent))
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
            return hinted(t, `tile-${key}-${i}-hint`, tile, [
                `view ${f.name} ·`,
                ['⌘'],
                'click opens your app',
            ]);
        };
        const fold = div()
            .id(`fold-${key}`)
            .tab_stop(false)
            .w(44)
            .h(THUMB.h)
            // the pictures' edges sit 1 px out: the press lines up with the pictures themselves
            .mt(1)
            .ml(1)
            .flex_none()
            .flex()
            .items_center()
            .justify_center()
            .rounded(8)
            .bg(tint(t.foreground, '0f'))
            .text_size(SIZE.secondary)
            .text_color(t.muted)
            .cursor_pointer()
            .hover((st) => st.text_color(t.foreground))
            .tooltip(
                isOpen
                    ? 'show fewer pictures'
                    : `show ${folded} more picture${folded === 1 ? '' : 's'}`,
            )
            .on_click((_e, cx) => {
                if (isOpen) unfolded.delete(key);
                else unfolded.add(key);
                cx.notify();
            })
            .child(isOpen ? 'less' : `+${folded}`);
        /** T20's file pill: 20 px tall, 6 px in, 5 px round @param {string} id */
        const pill = (id) =>
            h_flex()
                .id(id)
                .tab_stop(false)
                .flex_none()
                .h(20)
                .px(6)
                .gap(4)
                .items_center()
                .rounded(5)
                .border_1()
                .whitespace_nowrap()
                .text_size(SIZE.small);
        /** @param {import('./pictures.js').CardFile} f @param {number} i */
        const chip = (f, i) => {
            const id = `chip-${key}-${i}`;
            if (f.kind === 'file' || f.kind === 'folder')
                return pill(id)
                    .border_color(paintOf(t, 'ask_pill_edge'))
                    .bg(paintOf(t, 'ask_pill'))
                    .text_color(t.muted)
                    .cursor_pointer()
                    .hover((st) => st.border_color(t.accent))
                    .tooltip(`open ${f.name}`)
                    .on_click((_e, cx) => openFile(f.path, cx))
                    .child(
                        div()
                            .text_size(PILL.emoji)
                            .child(f.kind === 'folder' ? '📁' : '📄'),
                    )
                    .child(f.name);
            const isMissing = f.kind === 'missing';
            return pill(id)
                .border_color(t.input ?? t.border)
                .when(isMissing, (el) => el.border_dashed().line_through())
                .text_color(t.dim)
                .when(isMissing, (el) => el.tooltip('not found'))
                .child(isMissing ? f.name : `reading ${f.name}…`);
        };
        return [
            v_flex()
                .gap(8)
                .w_full()
                .when(pictures.length > 0, (el) =>
                    el.child(
                        h_flex()
                            .flex_wrap()
                            .gap(6)
                            .ml(-1)
                            .mt(-1)
                            .items_start()
                            .children(drawn.map(tile))
                            .when(folded > 0, (row) => row.child(fold)),
                    ),
                )
                .when(rest.length + links.length > 0, (el) =>
                    el.child(
                        h_flex()
                            .flex_wrap()
                            .gap(8)
                            .items_center()
                            .children(rest.map(chip))
                            .children(links),
                    ),
                ),
        ];
    }

    /** a file or folder he clicked; one gone since reads «not found» @param {string} path @param {import('./deck-types.js').Context} cx */
    function openFile(path, cx) {
        cx.spawn(async (cx) => {
            if (await openPath(path, deps.audioApp(), exec)) return;
            found.set(path, 'gone');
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

    /**
     * whether a code span names a file, so it is never a copy press (FRM-753:W13, W16): one found on disk, whose row
     * opens it, or one shaped like a file of its repo that is not there, which draws nothing. every other span copies:
     * a slash command, a domain, a ref, a range, a key path
     * @param {string} span @param {string | null} [cwd] its thread's folder
     */
    const isFileSpan = (span, cwd) => {
        const place = spanPlace(span, home(), cwd ?? null);
        const path =
            place?.bare && cwd
                ? where(cwd).inRepo(cwd, place.bare)
                : place?.path;
        return (
            Boolean(path && found.get(path)) ||
            (place !== null && isFileShaped(span, kinds.get(cwd ?? '')))
        );
    };

    return { isFileSpan, look, openPicture, previewOf, view };
}

/* Types */

/** @typedef {{ text: string, link: string | null, pick?: string | null }} Asked */
/** @typedef {{ asks: Asked[], cwd?: string | null }[]} Rows */

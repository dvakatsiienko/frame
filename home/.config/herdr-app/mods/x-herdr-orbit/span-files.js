// what a code span of an ask may name on disk, as pure steps: a path, or a bare file name looked for in the asking
// thread's repo (FRM-723:W23). whether it is there is card-files.js's to say; a span that is not stays a copy press

// a `path:line` reference's line, its column or its range
const LINE = /(?::\d+)+(?:-\d+)?$/;

/**
 * the place a code span may name; null for a command, a value or a plain word, so a command named like a folder stays
 * one he copies
 * @param {string} span @param {string} home his home, for a `~` path @param {string | null} cwd the asking thread's folder
 * @returns {{ path: string, bare: string | null } | null} `bare`: a file name alone, which may stand anywhere in the repo
 */
export function spanPlace(span, home, cwd) {
    const text = span.trim().replace(LINE, '');
    if (/[\n*?]/.test(text) || !/[^./~]/.test(text)) return null;
    const path = text.replace(/(?<=.)\/+$/, '');
    if (path.startsWith('/')) return { bare: null, path };
    if (path.startsWith('~/'))
        return { bare: null, path: `${home}${path.slice(1)}` };
    if (!cwd || /\s/.test(path) || !/[./]/.test(text)) return null;
    return {
        bare: text.includes('/') ? null : path,
        path: `${cwd}/${path.replace(/^\.\//, '')}`,
    };
}

/** the `git` arguments that list every file of one name in a folder's repo, each from the repo's top @param {string} cwd @param {string} name */
export const repoFilesArgs = (cwd, name) => [
    '-C',
    cwd,
    'ls-files',
    '-z',
    '--full-name',
    '--',
    `:(top,glob)**/${name.replace(/[[\]\\]/g, '\\$&')}`,
];

/** the one file `git ls-files -z` listed, null for none or several @param {string} listed */
export function onlyFile(listed) {
    const files = listed.split('\0').filter(Boolean);
    return files.length === 1 ? (files[0] ?? null) : null;
}

// what a code span of an ask may name on disk, as pure steps: a path, or a bare file name looked for in the asking
// thread's repo (FRM-723:W23). whether it is there is card-files.js's to say; a span that is not stays a copy press

// a `path:line` reference's line, its column or its range
const LINE = /(?::\d+)+(?:-\d+)?$/;

/** a whole path with its `.` and `..` steps taken, so one file named two ways is one path @param {string} path */
const straight = (path) => {
    /** @type {string[]} */
    const steps = [];
    for (const step of path.split('/')) {
        if (step === '..') steps.pop();
        else if (step && step !== '.') steps.push(step);
    }
    return `/${steps.join('/')}`;
};

/**
 * the place a code span may name; null for a command, a value or a plain word, so a command named like a folder stays
 * one he copies
 * @param {string} span @param {string} home his home, for a `~` path @param {string | null} cwd the asking thread's folder
 * @returns {{ path: string, bare: string | null } | null} `bare`: a file name alone, which may stand anywhere in the repo
 */
export function spanPlace(span, home, cwd) {
    const text = span.trim().replace(LINE, '');
    if (/[\n*?]/.test(text) || !/[^./~]/.test(text)) return null;
    // a space a shell would need escaped
    const path = text.replace(/\\ /g, ' ');
    if (path.startsWith('/')) return { bare: null, path: straight(path) };
    if (path.startsWith('~/'))
        return { bare: null, path: straight(`${home}${path.slice(1)}`) };
    if (!cwd || /\s/.test(path) || !/[./]/.test(text)) return null;
    return {
        bare: text.includes('/') ? null : path,
        path: straight(`${cwd}/${path}`),
    };
}

/** the `git` arguments that list every file of one name in a folder's repo, each from the repo's top: one just written too, an ignored one never @param {string} cwd @param {string} name */
export const repoFilesArgs = (cwd, name) => [
    '-C',
    cwd,
    'ls-files',
    '-z',
    '--full-name',
    '--cached',
    '--others',
    '--exclude-standard',
    '--deduplicate',
    '--',
    `:(top,glob)**/${name.replace(/[[\]\\]/g, '\\$&')}`,
];

/** the files `git ls-files -z` listed @param {string} listed */
export const filesListed = (listed) => listed.split('\0').filter(Boolean);

// one band press appended to the press file the stash reads (FRM-568), its folder an argument so a test writes a fixture

import { exec, readTextFile, writeTextFile } from 'herdr';

import { withBandPress } from './band-press.js';
import { createFileEdits } from './file-edits.js';

const inFile = createFileEdits();

/**
 * one press appended to `<dir>/band.jsonl`, in the order he pressed, with herdr's compare-and-swap write: a file changed
 * since the read is read again, so no other press is lost
 * @param {string} dir the press folder, whole @param {import('./band-press.js').PressLine} line
 */
export async function appendPress(dir, line) {
    const path = `${dir}/band.jsonl`;
    await inFile(
        {
            async read() {
                const made = await exec('mkdir', ['-p', dir]);
                if (made.code !== 0)
                    throw new Error(made.stderr.trim() || 'mkdir failed');
                return readTextFile(path).catch(() => null);
            },
            write: (text, expected) => writeTextFile(path, text, expected),
        },
        (text) => withBandPress(text, line, line.at),
        line.at,
    );
}

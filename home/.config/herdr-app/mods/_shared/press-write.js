// one band press appended to the press file the stash reads (FRM-568), its folder an argument so a test writes a fixture

import { exec, readTextFile, writeTextFile } from 'herdr';

import { withBandPress } from './band-press.js';

/**
 * one press appended to `<dir>/band.jsonl` with herdr's compare-and-swap write: a file changed since the read is read
 * again, so no other press is lost
 * @param {string} dir the press folder, whole @param {import('./band-press.js').PressLine} line
 */
export async function appendPress(dir, line) {
    const made = await exec('mkdir', ['-p', dir]);
    if (made.code !== 0) throw new Error(made.stderr.trim() || 'mkdir failed');
    const path = `${dir}/band.jsonl`;
    for (let tries = 2; ; tries--) {
        const text = await readTextFile(path).catch(() => null);
        try {
            return await writeTextFile(
                path,
                withBandPress(text, line, line.at),
                text,
            );
        } catch (error) {
            if (tries <= 1) throw error;
        }
    }
}

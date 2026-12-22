// the models the picker lists, read from Claude Code's own catalog, so a new model shows with no change here (dima,
// 2026-12-22 07:12). nobody documents that file: whatever will not read as one falls back to the list in picker.js

import { readFile, readdir } from 'fs/promises';
import { home } from 'herdr';

import { MODELS } from './picker.js';

/** the cli's own lists, one per login; `-ccd.json` beside them are the desktop app's */
const IS_CLI = /-cc\.json$/;
const FAMILY = /^claude-([a-z]+)-/;

/** Claude Code's catalog folder */
export const catalogDir = () => `${home()}/.claude/cache/model-catalog`;

/** biggest family first, one we do not know last @param {string} family */
const rankOf = (family) => {
    const at = MODELS.findIndex(([alias]) => alias === family);
    return at < 0 ? MODELS.length : at;
};

/**
 * the models Claude's own /model list shows first, from the catalog read last by Claude; the saved list when no file
 * holds one
 * @param {readonly string[]} files each catalog's text
 * @returns {string[][]} [family, name] pairs, as MODELS
 */
export function modelsIn(files) {
    let newest = { at: Number.NEGATIVE_INFINITY, models: MODELS };
    for (const text of files) {
        /** @type {any} */
        let file;
        try {
            file = JSON.parse(text);
        } catch {
            continue;
        }
        const listed = file?.catalog?.config?.models;
        if (!Array.isArray(listed) || !(file.fetchedAt > newest.at)) continue;
        const models = listed.flatMap((m) => {
            const family = FAMILY.exec(m?.id ?? '')?.[1];
            const name = typeof m?.name === 'string' ? m.name.trim() : '';
            return m?.section === 'main' && family && name
                ? [[family, name]]
                : [];
        });
        if (models.length)
            newest = {
                at: file.fetchedAt,
                models: models.sort(
                    ([a = ''], [b = '']) => rankOf(a) - rankOf(b),
                ),
            };
    }
    return newest.models;
}

/** the list as the catalog holds it now @param {string} [dir] */
export async function readModels(dir = catalogDir()) {
    const names = await readdir(dir).catch(() => []);
    const files = await Promise.all(
        names
            .filter((name) => IS_CLI.test(name))
            .map((name) => readFile(`${dir}/${name}`, 'utf8').catch(() => '')),
    );
    return modelsIn(files);
}

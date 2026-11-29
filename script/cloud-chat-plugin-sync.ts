// the repo's plugin-x-cloud-chat against the copy the desktop app installed, by sha256 per file (symlinks followed);
// a «Refresh plugin» never pressed left the desktop 4 days behind (FRM-719). exit 1 on drift or no installed copy
import { createHash } from 'node:crypto';
import { globSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';

const PLUGIN = 'x-cloud-chat';
const RPM_MANIFESTS =
    'Library/Application Support/Claude/local-agent-mode-sessions/*/*/rpm/manifest.json';

const { values } = parseArgs({
    options: { installed: { type: 'string' }, repo: { type: 'string' } },
});
const repo =
    values.repo ??
    join(import.meta.dirname, '../home/.claude/plugin-x-cloud-chat');
const installed = values.installed ?? installedCopy();

if (!installed) {
    console.log(`no installed copy of ${PLUGIN} under ~/${RPM_MANIFESTS}`);
    process.exit(1);
}

const want = digests(repo);
const have = digests(installed);
const lines = [
    ...[...want]
        .filter(([path]) => !have.has(path))
        .map(([path]) => `missing ${path}`),
    ...[...want]
        .filter(([path, sha]) => have.has(path) && have.get(path) !== sha)
        .map(([path]) => `drifted ${path}`),
    ...[...have.keys()]
        .filter((path) => !want.has(path))
        .map((path) => `extra   ${path}`),
];
for (const line of lines) console.log(line);
console.log(
    lines.length
        ? `${lines.length} out of sync, ${want.size} files in the repo: press «Refresh plugin» in the desktop app`
        : `in sync: ${want.size} files`,
);
process.exit(lines.length ? 1 : 0);

/** the newest desktop install of the plugin: each session's rpm manifest names its plugin dirs */
function installedCopy() {
    const found = globSync(RPM_MANIFESTS, { cwd: homedir() })
        .map((path) => join(homedir(), path))
        .flatMap((manifest) => {
            const { lastUpdated, plugins } = JSON.parse(
                readFileSync(manifest, 'utf8'),
            ) as Manifest;
            const plugin = plugins.find((p) => p.name === PLUGIN);
            return plugin
                ? [{ dir: join(dirname(manifest), plugin.id), lastUpdated }]
                : [];
        })
        .sort((a, b) => b.lastUpdated - a.lastUpdated);
    return found[0]?.dir ?? null;
}

/** each file under the dir by its path, as its sha256 */
function digests(root: string, dir = root, out = new Map<string, string>()) {
    for (const name of readdirSync(dir)) {
        if (name === '.DS_Store' || name === '__pycache__') continue;
        const path = join(dir, name);
        if (statSync(path).isDirectory()) digests(root, path, out);
        else
            out.set(
                path.slice(root.length + 1),
                createHash('sha256').update(readFileSync(path)).digest('hex'),
            );
    }
    return out;
}

/* Types */

type Manifest = {
    lastUpdated: number;
    plugins: { id: string; name: string }[];
};

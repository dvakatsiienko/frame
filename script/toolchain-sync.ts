/**
 * toolchain-sync — the installed node and bun are the source of truth for every
 * repo's runtime pins: `.node-version` (major only, so fnm resolves whatever patch is
 * installed), `packageManager`, `engines` and `devEngines.runtime` (the installed node's minor
 * version, so `bun outdated` lists no node row) and trophy-sys's two
 * node pins in bytes. Renovate is told to leave those alone.
 * `--check` reports drift and exits 1, and also reads each Vercel project's node version
 * (the logged-in vercel cli); without it the files are rewritten and each lockfile refreshed,
 * and every fnm node but the default is uninstalled (`--check` only says which).
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// a pin outside the manifest: only the number moves, the capture groups keep the rest
const pins = [
    {
        file: 'apps/trophy-sys/package.json',
        pattern: /(--target=node)\d+()/,
    },
    {
        file: 'apps/trophy-sys/script/vercel-output.ts',
        pattern: /(runtime: 'nodejs)\d+(\.x')/,
    },
] as const;

export function toolchainSync(check: boolean, deps: Deps) {
    const { bunVersion, nodeInstalled, nodeMajor } = deps;
    // github's runners carry a new patch days after brew, and npm refuses one below this floor (the 19 Dec deploy)
    const nodeFloor = `>=${nodeInstalled.replace(/\d+$/, '0')}`;
    const want = {
        devEngines: nodeFloor,
        engines: { node: nodeFloor },
        nodeVersion: `${nodeMajor}\n`,
        packageManager: `bun@${bunVersion}`,
    };

    let drift = 0;
    for (const repo of deps.repos) {
        const nodeFile = join(repo, '.node-version');
        const manifestFile = join(repo, 'package.json');
        const manifestText = readFileSync(manifestFile, 'utf8');
        const manifest = JSON.parse(manifestText);
        const indent = manifestText.match(/\n( +)"/)?.[1] ?? '  ';
        const diffs: string[] = [];
        const writes: (() => void)[] = [];

        const nodeNow = readFileSync(nodeFile, 'utf8');
        if (nodeNow !== want.nodeVersion)
            diffs.push(`.node-version: ${nodeNow.trim()} → ${nodeMajor}`);
        if (manifest.packageManager !== want.packageManager)
            diffs.push(
                `packageManager: ${manifest.packageManager} → ${want.packageManager}`,
            );
        if (JSON.stringify(manifest.engines) !== JSON.stringify(want.engines))
            diffs.push(
                `engines: ${JSON.stringify(manifest.engines)} → ${JSON.stringify(want.engines)}`,
            );
        if (manifest.devEngines?.runtime?.version !== want.devEngines)
            diffs.push(
                `devEngines.runtime.version: ${manifest.devEngines?.runtime?.version} → ${want.devEngines}`,
            );

        for (const pin of pins) {
            const pinFile = join(repo, pin.file);
            if (!existsSync(pinFile)) continue;
            const pinText = readFileSync(pinFile, 'utf8');
            const found = pinText.match(pin.pattern)?.[0];
            const fixed = pinText.replace(pin.pattern, `$1${nodeMajor}$2`);
            if (!found) diffs.push(`${pin.file}: node pin not found`);
            else if (fixed !== pinText) {
                diffs.push(
                    `${pin.file}: ${found} → ${fixed.match(pin.pattern)?.[0]}`,
                );
                writes.push(() => writeFileSync(pinFile, fixed));
            }
        }

        const name = repo.split('/').at(-1);
        const appsDir = join(repo, 'apps');
        const projects =
            check && existsSync(appsDir)
                ? readdirSync(appsDir).filter((app) =>
                      existsSync(join(appsDir, app, 'vercel.json')),
                  )
                : [];
        if (projects.length > 0) {
            let versions: Record<string, string> = {};
            let failure = '';
            try {
                versions = deps.readVercel();
            } catch (error) {
                failure = String(error);
            }
            for (const project of projects) {
                const version = versions[project];
                if (version === `${nodeMajor}.x`) continue;
                diffs.push(
                    `vercel ${project}: ${failure ? `read failed (${failure})` : `${version ?? 'not listed'} → ${nodeMajor}.x`}`,
                );
            }
        }

        if (diffs.length === 0) {
            console.log(
                `${name}: in sync (node ${nodeMajor}, bun ${bunVersion})`,
            );
            continue;
        }
        drift += diffs.length;
        for (const d of diffs)
            console.log(`${name}: ${check ? 'drift' : 'fix'} ${d}`);
        if (check) continue;
        writeFileSync(nodeFile, want.nodeVersion);
        // the tech zone reads engines · devEngines · packageManager (bytes' package-json-shape gate)
        const {
            devEngines,
            engines: _e,
            packageManager: _p,
            ...rest
        } = manifest;
        // entries, not a literal: biome sorts a literal's keys and the gate wants this order
        const sorted = Object.fromEntries([
            ...Object.entries(rest),
            ['engines', want.engines],
            [
                'devEngines',
                {
                    ...devEngines,
                    runtime: {
                        name: 'node',
                        ...devEngines?.runtime,
                        version: want.devEngines,
                    },
                },
            ],
            ['packageManager', want.packageManager],
        ]);
        writeFileSync(
            manifestFile,
            `${JSON.stringify(sorted, null, indent)}\n`,
        );
        for (const write of writes) write();
        deps.install(repo);
    }
    // fnm keeps its default and the node this run executes on (it just pinned it); with no default named nothing is known safe
    const { default: keep, versions } = deps.fnm.installed();
    if (!keep) console.log('fnm: no default, nothing removed');
    for (const version of keep
        ? versions.filter((v) => v !== keep && v !== deps.fnm.current)
        : []) {
        try {
            if (!check) deps.fnm.uninstall(version);
            console.log(
                `fnm: ${check ? 'would remove' : 'removed'} ${version}`,
            );
        } catch (error) {
            // the sync itself is done; a node that will not go is a warning, never a failed run
            console.warn(
                `fnm: could not remove ${version} (${error instanceof Error ? error.message : String(error)})`,
            );
        }
    }
    return check && drift > 0 ? 1 : 0;
}

// `fnm list` prints one row per node, `* v26.13.1 lts-latest, default` (the default word anywhere after the version), and `* system`
export function parseFnmList(text: string) {
    const rows = text.split('\n').flatMap((row) => {
        const match = row.match(/^\*?\s*(v\d[\w.-]*)(.*)$/);
        return match?.[1]
            ? [
                  {
                      isDefault: /\bdefault\b/.test(match[2] ?? ''),
                      version: match[1],
                  },
              ]
            : [];
    });
    return {
        default: rows.find((row) => row.isDefault)?.version ?? '',
        versions: rows.map((row) => row.version),
    };
}

// a step whose failure stops the sync, printing as it runs
function runOrThrow(
    command: string[],
    options: { cwd?: string; env?: Record<string, string | undefined> } = {},
) {
    const run = Bun.spawnSync(command, {
        ...options,
        stderr: 'inherit',
        stdout: 'inherit',
    });
    if (!run.success)
        throw new Error(`${command.join(' ')} exit ${run.exitCode}`);
}

// no fnm reads as nothing installed
function readFnm() {
    return parseFnmList(
        Bun.which('fnm')
            ? Bun.spawnSync(['fnm', 'list']).stdout.toString()
            : '',
    );
}

// `vercel project ls` prints one row per project, its node version the last column; the cli writes the table to stderr
function readVercelNodes() {
    const ls = Bun.spawnSync(['vercel', 'project', 'ls'], { cwd: tmpdir() });
    if (!ls.success) throw new Error(`vercel project ls exit ${ls.exitCode}`);
    const versions: Record<string, string> = {};
    for (const row of `${ls.stdout}${ls.stderr}`.split('\n')) {
        const match = row.match(/^\s*(\S+)\s.*?(\d+\.x)\s*$/);
        if (match?.[1] && match[2]) versions[match[1]] = match[2];
    }
    return versions;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    // asked of node itself: under bun, process.version is the node release bun mimics
    const node = Bun.spawnSync(['node', '--version'], { stderr: 'inherit' });
    if (!node.success) throw new Error(`node --version exit ${node.exitCode}`);
    const nodeVersion = node.stdout.toString().trim();
    process.exit(
        toolchainSync(process.argv.includes('--check'), {
            bunVersion: Bun.version,
            fnm: {
                current: nodeVersion,
                installed: readFnm,
                uninstall: (version) =>
                    runOrThrow(['fnm', 'uninstall', version]),
            },
            // a pin bump alone reds ci's frozen install; CI=1 keeps the hook shims where they are
            install: (repo) =>
                runOrThrow([process.execPath, 'install', '--lockfile-only'], {
                    cwd: repo,
                    env: { ...process.env, CI: '1' },
                }),
            nodeInstalled: nodeVersion.slice(1),
            nodeMajor: nodeVersion.slice(1).split('.')[0] ?? '',
            readVercel: readVercelNodes,
            repos: [
                join(homedir(), 'frame'),
                join(homedir(), 'projects/bytes'),
            ],
        }),
    );
}

/* Types */

/** everything the sync reads from outside: a test hands in fixtures, the script hands in the machine */
export interface Deps {
    install: (repo: string) => void;
    nodeMajor: string;
    /** the installed node, `26.13.1`: its minor is the engines floor, so `bun outdated` has nothing to list for node */
    nodeInstalled: string;
    bunVersion: string;
    /** the fnm-installed node versions (`v26.13.1`, never `system`) and the default one; the removal of one */
    fnm: {
        /** the node this run executes on, which is also the one it pins: never removed */
        current: string;
        installed: () => { default: string; versions: string[] };
        uninstall: (version: string) => void;
    };
    /** project name → node version like `26.x`; throws when the read fails */
    readVercel: () => Record<string, string>;
    repos: string[];
}

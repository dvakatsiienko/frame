import {
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    readdirSync,
    writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import Color from 'colorjs.io';

const usage = `design:diagram-profile <app dir> — an app's diagram-design profile, generated from its impeccable design.json

  reads <app dir>/.impeccable/design.json (colours from extensions.colorMeta, fonts from the
  components' css; never the DESIGN.md prose), fills diagram-design's shipped style guide with them,
  runs its verify-contrast.py on the result, and only then writes
    <profiles dir>/<slug>.md   and   <app dir>/.diagram-design  (profile: <slug>)
  a role that fails the contrast contract is named and nothing is written.

  how a role is picked, per skin (light paper = lightest opaque neutral, dark paper = darkest):
    ink       the neutral with the most contrast on paper
    muted     the weakest neutral still at 4.5:1; soft is the same pick
    accent    the most saturated primary at 4.5:1 (else the best one, its lightness moved until it passes)
    link      another primary hue at 4.5:1, else the accent
    paper-2, ink-strong, rule, rule-solid, accent-tint are derived

  --slug <slug>             the profile name, default the app dir's name
  --set <skin>.<role>=<v>   force one role: skin light|dark, v a colorMeta token name or a #hex
  --profiles-dir <dir>      default ~/.diagram-design/profiles
  --plugin-dir <dir>        a diagram-design install, default the newest one in ~/.claude/plugins/cache`;

const roleList = [
    'paper',
    'paper-2',
    'ink',
    'ink-strong',
    'muted',
    'soft',
    'rule',
    'rule-solid',
    'accent',
    'accent-tint',
    'link',
] as const;
const skinList = ['light', 'dark'] as const;
const genericFamily =
    /^(?:serif|sans-serif|monospace|system-ui|ui-[\w-]+|-apple-system|inherit|initial)$/i;
const slugPattern = /^[a-z0-9][a-z0-9-]{0,63}$/;
const guideRelPath = 'skills/diagram-design/references/style-guide.md';

const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
        help: { short: 'h', type: 'boolean' },
        'plugin-dir': { type: 'string' },
        'profiles-dir': { type: 'string' },
        set: { multiple: true, type: 'string' },
        slug: { type: 'string' },
    },
});
const [appArg] = positionals;
if (values.help || !appArg) {
    console.log(usage);
    process.exit(values.help ? 0 : 2);
}

const appDir = resolve(appArg);
const slug = values.slug ?? basename(appDir).toLowerCase();
if (!slugPattern.test(slug) || slug === 'default') {
    exit(
        `slug "${slug}" is not a valid profile name (a-z, 0-9, -, not "default")`,
    );
}
const sidecarPath = join(appDir, '.impeccable', 'design.json');
if (!existsSync(sidecarPath)) exit(`no ${sidecarPath}`);
const pluginDir = values['plugin-dir'] ?? newestPluginDir();
const profilesDir =
    values['profiles-dir'] ?? join(homedir(), '.diagram-design', 'profiles');

const sidecar: unknown = JSON.parse(readFileSync(sidecarPath, 'utf8'));
const palette = readPalette(sidecar);
const fonts = readFonts(sidecar);
const overrides = readOverrides(values.set ?? [], palette);

const picks = Object.fromEntries(
    skinList.map((skin) => [skin, pickSkin(skin, palette, overrides)]),
) as Record<Skin, Picks>;

const guide = fillGuide(
    readFileSync(join(pluginDir, guideRelPath), 'utf8'),
    picks,
    fonts,
);
const staged = join(
    mkdtempSync(join(tmpdir(), 'diagram-profile-')),
    'guide.md',
);
writeFileSync(staged, guide);
const check = Bun.spawnSync([
    'python3',
    join(pluginDir, 'scripts', 'verify-contrast.py'),
    '--style-guide',
    staged,
]);

printPicks(picks);
if (check.exitCode !== 0) {
    console.error(
        `\nverify-contrast failed, nothing written:\n${check.stdout.toString()}${check.stderr.toString()}`,
    );
    process.exit(1);
}

const profilePath = join(profilesDir, `${slug}.md`);
const today = new Date().toISOString().slice(0, 10);
const created = existsSync(profilePath)
    ? (readFileSync(profilePath, 'utf8').match(/^created: (\S+)$/m)?.[1] ??
      today)
    : today;
const header = [
    '<!-- diagram-design-profile',
    `name: ${basename(appDir)}`,
    `slug: ${slug}`,
    'source-url: none',
    `created: ${created}`,
    `updated: ${today}`,
    `notes: generated from the app's .impeccable/design.json by design:diagram-profile, rerun it when the tokens change`,
    '-->',
].join('\n');
mkdirSync(profilesDir, { recursive: true });
writeFileSync(profilePath, `${header}\n${guide}`);
writeFileSync(join(appDir, '.diagram-design'), `profile: ${slug}\n`);
console.log(`\nwrote ${profilePath}\nwrote ${join(appDir, '.diagram-design')}`);

function exit(problem: string): never {
    console.error(`${problem}\n\n${usage}`);
    process.exit(2);
}

function newestPluginDir(): string {
    const root = join(
        homedir(),
        '.claude/plugins/cache/diagram-design/diagram-design',
    );
    if (!existsSync(root)) exit(`diagram-design is not installed (${root})`);
    const [newest] = readdirSync(root).sort((a, b) =>
        b.localeCompare(a, undefined, { numeric: true }),
    );
    if (!newest) exit(`${root} holds no version`);
    return join(root, newest);
}

function readPalette(tree: unknown): Swatch[] {
    const colorMeta = (tree as Sidecar).extensions?.colorMeta;
    if (!colorMeta) exit(`${sidecarPath} has no extensions.colorMeta`);
    const swatchList: Swatch[] = [];
    for (const [name, entry] of Object.entries(colorMeta)) {
        const color = new Color(entry.canonical);
        if ((color.alpha ?? 1) < 1) continue;
        swatchList.push({
            color: color.to('srgb').toGamut(),
            isNeutral: entry.role === 'neutral',
            isPrimary: entry.role === 'primary',
            name,
        });
    }
    return swatchList;
}

function readFonts(tree: unknown): Fonts {
    const tally = {
        mono: new Map<string, number>(),
        sans: new Map<string, number>(),
    };
    for (const component of (tree as Sidecar).components ?? []) {
        for (const match of component.css.matchAll(
            /font(-family)?\s*:([^;}]*)/g,
        )) {
            const stack = match[2] ?? '';
            const family = match[1]
                ? (stack.split(',')[0] ?? '').trim().replace(/^['"]|['"]$/g, '')
                : stack.match(/['"]([^'"]+)['"]/)?.[1];
            if (!family || genericFamily.test(family)) continue;
            if (/serif/i.test(stack) && !/sans/i.test(stack)) continue;
            const kind = /mono/i.test(stack) ? 'mono' : 'sans';
            const name = family.replace(/ Variable$/, '');
            tally[kind].set(name, (tally[kind].get(name) ?? 0) + 1);
        }
    }
    const top = (counts: Map<string, number>) =>
        [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
    return { mono: top(tally.mono), sans: top(tally.sans) };
}

function readOverrides(
    flags: string[],
    swatchList: Swatch[],
): Partial<Record<string, Color>> {
    const forced: Partial<Record<string, Color>> = {};
    for (const flag of flags) {
        const [key = '', value = ''] = flag.split('=');
        const [skin, role] = key.split('.');
        if (
            !skinList.includes(skin as Skin) ||
            !roleList.includes(role as Role)
        ) {
            exit(`--set ${flag}: expected <light|dark>.<role>=<token or #hex>`);
        }
        const swatch = swatchList.find((entry) => entry.name === value);
        if (!swatch && !/^#[0-9a-f]{6}$/i.test(value)) {
            exit(`--set ${flag}: "${value}" is no colorMeta token and no #hex`);
        }
        forced[key] = swatch ? swatch.color : new Color(value);
    }
    return forced;
}

function ratio(background: Color, foreground: Color): number {
    return background.contrast(foreground, 'WCAG21');
}

function hex(color: Color): string {
    return color
        .to('srgb')
        .toGamut()
        .toString({ collapse: false, format: 'hex' });
}

function rgba(color: Color, alpha: number): string {
    const [r = 0, g = 0, b = 0] = color
        .to('srgb')
        .coords.map((channel) => Math.round((channel ?? 0) * 255));
    return `rgba(${r},${g},${b},${alpha})`;
}

function chroma(color: Color): number {
    return color.to('oklch').coords[1] ?? 0;
}

function hue(color: Color): number {
    return color.to('oklch').coords[2] ?? 0;
}

function hueGap(a: Color, b: Color): number {
    const gap = Math.abs(hue(a) - hue(b)) % 360;
    return Math.min(gap, 360 - gap);
}

function moveUntil(
    color: Color,
    paper: Color,
    fits: (candidate: Color) => boolean,
): Color {
    const isDarkPaper = lightness(paper) < 0.5;
    const moved = color.to('oklch');
    const inGamut = () => moved.clone().to('srgb').toGamut();
    for (let step = 0; step < 50 && !fits(inGamut()); step++) {
        moved.coords[0] = (moved.coords[0] ?? 0) + (isDarkPaper ? 0.02 : -0.02);
    }
    return inGamut();
}

function bestStrong(accent: Color, paper: Color): Color {
    const fill = Color.mix(paper, accent, 0.85, { space: 'srgb' });
    const dark = new Color('#111111');
    const light = new Color('#ffffff');
    return ratio(fill, light) > ratio(fill, dark) ? light : dark;
}

function strongRatio(accent: Color, paper: Color): number {
    const fill = Color.mix(paper, accent, 0.85, { space: 'srgb' });
    return ratio(fill, bestStrong(accent, paper));
}

function pickSkin(
    skin: Skin,
    swatchList: Swatch[],
    forced: Partial<Record<string, Color>>,
): Picks {
    const force = (role: Role) => forced[`${skin}.${role}`];
    const pick = (role: Role, color: Color, source: string): Pick => {
        const label = force(role) ? 'set by hand' : source;
        return {
            source: label,
            value: `\`${hex(force(role) ?? color)}\` (${label})`,
        };
    };

    const neutrals = swatchList
        .filter((entry) => entry.isNeutral)
        .sort((a, b) => lightness(b.color) - lightness(a.color));
    const paperSwatch = skin === 'light' ? neutrals[0] : neutrals.at(-1);
    if (!paperSwatch)
        exit('design.json holds no opaque neutral colour to use as paper');
    const paper = force('paper') ?? paperSwatch.color;
    const others = neutrals
        .filter((entry) => entry.name !== paperSwatch.name)
        .sort((a, b) => ratio(paper, b.color) - ratio(paper, a.color));
    const inkSwatch = others[0];
    if (!inkSwatch) exit('design.json holds only one opaque neutral colour');
    const ink = force('ink') ?? inkSwatch.color;
    const weakestAt = (floor: number) =>
        [...others]
            .reverse()
            .find((entry) => ratio(paper, entry.color) >= floor);
    const mutedSwatch = weakestAt(4.5) ?? inkSwatch;
    const paper2Swatch = others
        .filter(
            (entry) =>
                ratio(paper, entry.color) >= 1.03 &&
                ratio(paper, entry.color) < 1.6,
        )
        .sort((a, b) => ratio(paper, a.color) - ratio(paper, b.color))[0];

    const chromatic = swatchList.filter((entry) => !entry.isNeutral);
    const primaries = chromatic.filter((entry) => entry.isPrimary);
    const isReadable = (color: Color) => ratio(paper, color) >= 4.5;
    const fits = (color: Color) =>
        isReadable(color) && strongRatio(color, paper) >= 4.5;
    const bySaturation = (a: Swatch, b: Swatch) =>
        chroma(b.color) - chroma(a.color);
    const pool = primaries.length ? primaries : chromatic;
    const topChroma = Math.max(...pool.map((entry) => chroma(entry.color)));
    const saturated = pool.filter(
        (entry) => topChroma < 0.04 || chroma(entry.color) >= 0.5 * topChroma,
    );
    const accentSwatch =
        saturated.filter((entry) => fits(entry.color)).sort(bySaturation)[0] ??
        saturated.sort(bySaturation)[0];
    if (!accentSwatch)
        exit('design.json holds no chromatic colour for the accent');
    const isMoved = !fits(accentSwatch.color);
    const accent =
        force('accent') ??
        (isMoved
            ? moveUntil(accentSwatch.color, paper, fits)
            : accentSwatch.color);
    const linkSwatch = saturated
        .filter(
            (entry) =>
                entry.name !== accentSwatch.name &&
                isReadable(entry.color) &&
                chroma(entry.color) >= 0.04 &&
                hueGap(entry.color, accent) >= 25,
        )
        .sort(bySaturation)[0];

    const strong = bestStrong(accent, paper);
    const derive = (role: Role, value: string): Pick => {
        const forcedColor = force(role);
        const label = forcedColor ? 'set by hand' : 'derived';
        return {
            source: label,
            value: `\`${forcedColor ? hex(forcedColor) : value}\` (${label})`,
        };
    };

    return {
        accent: pick(
            'accent',
            accent,
            isMoved
                ? `${accentSwatch.name}, lightness moved`
                : accentSwatch.name,
        ),
        'accent-tint': derive(
            'accent-tint',
            rgba(accent, skin === 'light' ? 0.08 : 0.1),
        ),
        ink: pick('ink', ink, inkSwatch.name),
        'ink-strong': derive('ink-strong', hex(strong)),
        link: pick(
            'link',
            linkSwatch?.color ?? accent,
            linkSwatch?.name ?? 'the accent',
        ),
        muted: pick('muted', mutedSwatch.color, mutedSwatch.name),
        paper: pick('paper', paper, paperSwatch.name),
        'paper-2': paper2Swatch
            ? pick('paper-2', paper2Swatch.color, paper2Swatch.name)
            : derive(
                  'paper-2',
                  hex(Color.mix(paper, ink, 0.06, { space: 'srgb' })),
              ),
        rule: derive('rule', rgba(ink, 0.12)),
        'rule-solid': derive('rule-solid', rgba(ink, 0.25)),
        soft: pick('soft', mutedSwatch.color, mutedSwatch.name),
    };
}

function lightness(color: Color): number {
    return color.to('oklch').coords[0] ?? 0;
}

function fillGuide(
    template: string,
    chosen: Record<Skin, Picks>,
    fontPair: Fonts,
): string {
    const rolesStart = template.indexOf('### Semantic roles');
    if (rolesStart < 0) exit('the style guide has no "### Semantic roles"');
    const lines = template.split('\n');
    const seen = new Set<string>();
    let inTable = false;
    let hasStarted = false;
    let section = '';
    const filled = lines.map((line, index) => {
        if (line.startsWith('## ') || line.startsWith('### ')) section = line;
        const offset = lines.slice(0, index).join('\n').length;
        if (offset >= rolesStart && section === '### Semantic roles') {
            if (line.startsWith('|')) {
                hasStarted = true;
                inTable = true;
            } else if (hasStarted) inTable = false;
        }
        if (inTable && section === '### Semantic roles') {
            const role = line.match(/^\|\s*`([a-z0-9-]+)`\s*\|/)?.[1] as
                | Role
                | undefined;
            if (role && chosen.light[role]) {
                const cells = line.split('|').slice(1, -1);
                seen.add(role);
                return `|${cells[0]}|${cells[1]}| ${chosen.light[role].value} | ${chosen.dark[role].value} |`;
            }
        }
        if (section === '## Typography' && line.startsWith('| `')) {
            let row = line;
            if (fontPair.mono) row = row.replace('Geist Mono', fontPair.mono);
            if (fontPair.sans)
                row = row.replace('Geist (sans)', `${fontPair.sans} (sans)`);
            return row;
        }
        return line;
    });
    const missing = roleList.filter((role) => !seen.has(role));
    if (missing.length) {
        exit(
            `the style guide's role table lacks ${missing.join(', ')}: the plugin schema moved`,
        );
    }
    let text = filled.join('\n');
    const families = [
        ['family=Geist:', fontPair.sans, ':'],
        ['family=Geist+Mono:', fontPair.mono, ':'],
    ] as const;
    for (const [anchor, family] of families) {
        if (!family) continue;
        if (!text.includes(anchor))
            exit(`the style guide's font link lacks ${anchor}`);
        text = text.replace(anchor, `family=${family.replaceAll(' ', '+')}:`);
    }
    return text;
}

function printPicks(chosen: Record<Skin, Picks>): void {
    for (const skin of skinList) {
        for (const role of roleList) {
            console.log(
                `${skin.padEnd(5)} ${role.padEnd(12)} ${chosen[skin][role].value}`,
            );
        }
    }
}

/* Types */
type Skin = (typeof skinList)[number];
type Role = (typeof roleList)[number];
type Pick = { source: string; value: string };
type Picks = Record<Role, Pick>;
type Swatch = {
    color: Color;
    isNeutral: boolean;
    isPrimary: boolean;
    name: string;
};
type Fonts = { mono: string | undefined; sans: string | undefined };
type Sidecar = {
    components?: { css: string }[];
    extensions?: {
        colorMeta?: Record<string, { canonical: string; role: string }>;
    };
};

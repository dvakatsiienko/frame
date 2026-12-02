// the shapes a live credential takes; a 1Password `op://` reference is not one
// a key starts where no letter or digit sits before it: `\b` misses one glued after `_` (`KEY_sk-ant-…`)
const SECRETS = [
    /(?<![A-Za-z0-9])sk-(?:ant-)?[A-Za-z0-9_-]{20,}/g,
    /(?<![A-Za-z0-9])[sr]k_(?:live|test)_[A-Za-z0-9]{20,}/g,
    /(?<![A-Za-z0-9])gh[pousr]_[A-Za-z0-9]{30,}/g,
    /(?<![A-Za-z0-9])github_pat_[A-Za-z0-9_]{40,}/g,
    /(?<![A-Za-z0-9])xox[abprs]-[A-Za-z0-9-]{10,}/g,
    /(?<![A-Za-z0-9])xapp-\d-[A-Za-z0-9-]{10,}/g,
    /(?<![A-Za-z0-9])(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
    /(?<=(?:aws_secret_access_key|SecretAccessKey)["']?\s*[=:]\s*["']?)[A-Za-z0-9/+]{40}(?![A-Za-z0-9/+])/gi,
    /(?<![A-Za-z0-9])lin_api_[A-Za-z0-9]{30,}/g,
    /(?<![A-Za-z0-9])ops_[A-Za-z0-9_-]{40,}/g,
    /(?<![A-Za-z0-9])npm_[A-Za-z0-9]{36}(?![A-Za-z0-9])/g,
    /(?<![A-Za-z0-9])AIza[0-9A-Za-z_-]{35}(?![0-9A-Za-z_-])/g,
];
// an ssh, pem or pgp private key, armour to armour; one cut short (`head -5 ~/.ssh/id_rsa`, a Read with a limit) masks
// to the end of the output, whatever prefix its lines carry (a Read's line numbers, grep's, yaml's indent, a json `\n`),
// once key material (40+ base64 chars) follows within two lines; a lone header (a grep hit, a parser's source) hides
// nothing after it
const PRIVATE_KEY =
    /-----BEGIN [A-Z ]*PRIVATE KEY(?: BLOCK)?-----(?:(?=(?:[^\n]*\n){0,2}[^\n]*?[A-Za-z0-9+/]{40})[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY(?: BLOCK)?-----|$)|[\s\S]*?-----END [A-Z ]*PRIVATE KEY(?: BLOCK)?-----)?/g;
const PLACEHOLDER = /‹[^‹›\n]{1,6}…[0-9a-f]{8}›/g;

// placeholder → secret, for one session
export type Vault = Record<string, string>;

function fnv1a(text: string) {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(16).padStart(8, '0');
}

// no glob characters: the model writes a placeholder into shell commands (`[redacted]` broke a zsh echo in the live probe)
export const placeholderOf = (secret: string) =>
    `‹${secret.slice(0, 6)}…${fnv1a(secret)}›`;

// A text with every secret masked one way: its first six characters and `…‹redacted›`.
export function maskText(text: string): string {
    let out = text.replace(PRIVATE_KEY, '‹redacted private key›');
    for (const re of SECRETS)
        out = out.replace(re, (m) => `${m.slice(0, 6)}…‹redacted›`);
    return out;
}

// A text with every secret swapped for its placeholder, each new one added to `vault`; a placeholder taken by another value masks one way.
export function redactText(text: string, vault: Vault): string {
    const swap = (secret: string) => {
        const tag = placeholderOf(secret);
        const held = vault[tag];
        if (held !== undefined && held !== secret)
            return `${secret.slice(0, 6)}…‹redacted›`;
        vault[tag] = secret;
        return tag;
    };
    let out = text.replace(PRIVATE_KEY, swap);
    for (const re of SECRETS) out = out.replace(re, swap);
    return out;
}

// a tool's line prefix: a Read's number with its arrow or tab, grep's `-n` with or without a file name
const TOOL_PREFIXES = [/^\s*\d+(?:→|\t)/, /^(?:[^\n:]*[-:])?\d+[-:]/];

// A key block as a tool printed it, back to the file's bytes, or undefined when the result is no whole key: a display
// the restore does not know (a diff's `+`, grep's `--` between files, a key cut short) keeps its placeholder, which shows,
// over a corrupt key that reads as written (the sixth sense's rounds 5 and 6 on FRM-703).
export function keyAsWritten(block: string): string | undefined {
    const bytes = withoutToolPrefix(block);
    return isWholeKey(bytes) ? bytes : undefined;
}

// the armour, then base64 lines (a yaml indent, a json `\n` and an encrypted key's `Proc-Type:` headers allowed), then
// the closing armour
const KEY_LINE = /^\s*(?:[A-Za-z0-9+/=]*|[A-Za-z-]+: [A-Za-z0-9 ,-]+)\s*$/;
function isWholeKey(block: string) {
    const lines = block.split(/\r?\n|\\n/);
    const last = lines.at(-1) ?? '';
    const body = lines.slice(1, -1).filter((line) => line.trim());
    // every body line opening with `+` is a diff's added lines between unchanged armour, not key text (dima's o6, 2 Dec):
    // `+` is base64, so only the whole run tells
    const isDiff =
        body.length > 1 &&
        body.every((line) => line.trimStart().startsWith('+'));
    return (
        !isDiff &&
        lines.length > 2 &&
        /^-----BEGIN [A-Z ]*PRIVATE KEY(?: BLOCK)?-----\s*$/.test(
            lines[0] ?? '',
        ) &&
        /^\s*-----END [A-Z ]*PRIVATE KEY(?: BLOCK)?-----\s*$/.test(last) &&
        lines.slice(1, -1).every((line) => KEY_LINE.test(line))
    );
}

// the one tool prefix a key's every line carries, off; a first line's too
function withoutToolPrefix(block: string): string {
    const lines = block.split('\n');
    // the vault's value starts at the armour, so its first line lost the prefix the rest carry
    const rest = lines.slice(1);
    for (const prefix of TOOL_PREFIXES)
        if (rest.length && rest.every((line) => prefix.test(line)))
            return [lines[0], ...rest.map((l) => l.replace(prefix, ''))].join(
                '\n',
            );
    // grep's file name with no `-n` (`keys/deploy.pem-`): the one text every line opens with, up to its last `-` or `:`;
    // key material holds neither, so the cut never reaches it
    const shared = sharedPrefix(rest).replace(/[^-:]*$/, '');
    if (rest.length > 1 && shared && !shared.startsWith('-----'))
        return [lines[0], ...rest.map((l) => l.slice(shared.length))].join(
            '\n',
        );
    return block;
}

function sharedPrefix(lines: string[]) {
    let prefix = lines[0] ?? '';
    for (const line of lines)
        while (!line.startsWith(prefix)) prefix = prefix.slice(0, -1);
    return prefix;
}

// A text with every placeholder the vault holds swapped back for its secret; one it does not hold stays as written.
export const restoreText = (text: string, vault: Vault) =>
    text.replace(PLACEHOLDER, (tag) => vault[tag] ?? tag);

// Every string in a value passed through `fn`; the same reference back when nothing changed.
export function mapStrings<T>(value: T, fn: (text: string) => string): T {
    if (typeof value === 'string') {
        const next = fn(value);
        return (next === value ? value : next) as T;
    }
    if (Array.isArray(value)) {
        const next = value.map((v) => mapStrings(v, fn));
        return (next.some((v, i) => v !== value[i]) ? next : value) as T;
    }
    if (value && typeof value === 'object') {
        let changed = false;
        const next: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(value)) {
            next[k] = mapStrings(v, fn);
            if (next[k] !== v) changed = true;
        }
        return (changed ? next : value) as T;
    }
    return value;
}

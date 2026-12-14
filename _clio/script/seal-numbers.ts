// a sealed spec keeps every number the signed ticket set: a fold that loosens «30 s» to «45 s» or drops a Tab stop's count is
// caught before the seal (3 Dec: twice in a day, FRM-654 and FRM-705)
// usage: node seal-numbers.ts <FRM-N> <spec.md>   exit 0 every number kept, 1 a number missing, 2 a read failed
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const QUANTITY =
    /\b\d+(?:[.,]\d+)?\s?(?:ms|s|sec|seconds?|min|minutes?|h|hours?|%|px|days?|weeks?|lines?|files?|rounds?|times?)\b/gi;
const SIGNED_PARTS = /^## (?:decided|🎯 done test)\b/;

export function signedQuantities(body: string) {
    const lines = body.split('\n');
    const kept: string[] = [];
    let isSigned = false;
    for (const line of lines) {
        if (line.startsWith('## ')) isSigned = SIGNED_PARTS.test(line);
        else if (isSigned) kept.push(...(line.match(QUANTITY) ?? []));
    }
    return [...new Set(kept.map(normalize))];
}

export function specSection(spec: string, id: string) {
    const start = spec.search(new RegExp(`^## ${id}\\b`, 'm'));
    if (start < 0) return '';
    const next = spec.slice(start + 3).search(/^## /m);
    return next < 0 ? spec.slice(start) : spec.slice(start, start + 3 + next);
}

export function missingQuantities(body: string, section: string) {
    const inSpec = new Set((section.match(QUANTITY) ?? []).map(normalize));
    return signedQuantities(body).filter((q) => !inSpec.has(q));
}

function normalize(quantity: string) {
    return quantity.toLowerCase().replace(/\s+/g, '').replace(',', '.');
}

if (import.meta.url === `file://${process.argv[1]}`) {
    const [id, specPath] = process.argv.slice(2);
    if (!id || !specPath) {
        console.error('usage: node seal-numbers.ts <FRM-N> <spec.md>');
        process.exit(2);
    }
    let body = '';
    let spec = '';
    try {
        const read = JSON.parse(
            execFileSync('x', ['linear', 'read', id, '--json'], {
                encoding: 'utf8',
            }),
        );
        body =
            read.data?.tickets?.[0]?.description ??
            read.data?.[0]?.description ??
            '';
        spec = readFileSync(specPath, 'utf8');
    } catch (error) {
        console.error(`seal-numbers: ${(error as Error).message}`);
        process.exit(2);
    }
    const section = specSection(spec, id);
    if (!section) {
        console.error(`seal-numbers: no «## ${id}» section in ${specPath}`);
        process.exit(2);
    }
    const missing = missingQuantities(body, section);
    if (missing.length) {
        console.log(
            `🔴 ${id}: the spec drops or changes ${missing.length} signed number(s): ${missing.join(', ')} — keep them, or ask dima before the seal`,
        );
        process.exit(1);
    }
    console.log(`🟢 ${id}: every signed number is in the spec`);
}

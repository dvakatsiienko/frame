/// <reference types="node" />
// herdr/contracts read by the tests: what a value breaks in a schema there, by the few keywords those files use

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(import.meta.dirname, '../../../../..');

export type Schema = {
    enum?: unknown[];
    items?: Schema;
    properties?: Record<string, Schema>;
    required?: string[];
    type?: string | string[];
};

export const contract = (name: string) =>
    JSON.parse(readFileSync(join(REPO, 'herdr/contracts', name), 'utf8'));

const typeOf = (value: unknown) =>
    value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;

/** every place the value breaks the schema, a field it does not name included; none: it fits */
export function breaks(schema: Schema, value: unknown, at = ''): string[] {
    if (schema.enum && !schema.enum.includes(value))
        return [`${at}: ${JSON.stringify(value)} is not in its list`];
    const type = typeOf(value);
    if (schema.type && ![schema.type].flat().includes(type))
        return [`${at}: a ${type}`];
    if (Array.isArray(value))
        return value.flatMap((item, i) =>
            breaks(schema.items ?? {}, item, `${at}[${i}]`),
        );
    if (type !== 'object') return [];
    const fields = value as Record<string, unknown>;
    return [
        ...(schema.required ?? [])
            .filter((name) => fields[name] === undefined)
            .map((name) => `${at}.${name}: missing`),
        ...Object.entries(fields).flatMap(([name, field]) => {
            const own = schema.properties?.[name];
            if (field === undefined) return [];
            return own
                ? breaks(own, field, `${at}.${name}`)
                : [`${at}.${name}: not in the schema`];
        }),
    ];
}

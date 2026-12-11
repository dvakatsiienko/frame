import type { On } from 'claude-code';

// from `isOn`, every file write lands its first half and fails, as a full disk or a kill does: a file written in place
// is left half done for a reader, one written aside and moved over its name is not. registered before a world's own
// `fs.write`, which it falls through to while off
export function halfWrites(on: On, files: Record<string, string>) {
    const half = { isOn: false };
    on('fs.write', (_$, e, next) => {
        if (!half.isOn) return next(e);
        files[e.path] = e.text.slice(0, Math.ceil(e.text.length / 2));
        return { deny: 'disk full' };
    });
    return half;
}

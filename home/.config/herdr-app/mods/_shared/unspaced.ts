/** a source as text with the look's own spacing out, so a test that reads code holds in any look: `key:   v`, `[ x ]`, `${ x }` */
export const unspaced = (source: string) =>
    source
        .replace(/(\w\??): {2,}/g, '$1: ')
        .replace(/\[ (?=\S)/g, '[')
        .replace(/(?<=\S) \]/g, ']')
        .replace(/\$\{ ([^{}\n]*) \}/g, '${$1}');

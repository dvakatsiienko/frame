// his message as markdown that draws it exactly as typed: punctuation escaped, every line break kept, an address a link

// an address, less the punctuation that ends his sentence; a bracket it opened itself is its own. herdr links one by
// itself and drew our escapes in it, so it goes as an autolink, which takes none
const URL =
    /https?:\/\/(?:[^\s<>()]|\([^\s<>()]*\))*(?:\([^\s<>()]*\)|[^\s<>().,;:!?'"»\]}*_~`|\\])/;
const MARK = /[\\`*_{}[\]()<>#+\-.!|~&]/;
const URL_OR_MARK = new RegExp(`(${URL.source})|${MARK.source}`, 'g');

/** @param {string} text */
export function typedMarkdown(text) {
    return text
        .replace(/\r/g, '')
        .split(/\n\s*\n/)
        .map((paragraph) =>
            paragraph
                .replace(URL_OR_MARK, (mark, url) =>
                    url ? `<${url}>` : `\\${mark}`,
                )
                .replace(/\n/g, '\\\n'),
        )
        .join('\n\n');
}

// an ask's link and a glide card's ticket as the cards draw them

import { isWebLink, linkPath } from './open-path.js';

/**
 * an ask's link as the card draws it: a web page by its host, an app link by its app (its scheme), a file by its name;
 * any other draws nothing, as no click would open it
 * @param {string | null} link
 * @returns {{ kind: 'web' | 'file', label: string } | null}
 */
export function linkOf(link) {
    const text = link?.trim() ?? '';
    const path = linkPath(text, '~');
    if (path)
        return { kind: 'file', label: path.slice(path.lastIndexOf('/') + 1) };
    const url = /^([a-z][a-z0-9+.-]*):\/\/([^/?#]*)/i.exec(text);
    if (!url || !isWebLink(text)) return null;
    const scheme = (url[1] ?? '').toLowerCase();
    return {
        kind: 'web',
        label: /^https?$/.test(scheme) && url[2] ? url[2] : scheme,
    };
}

/**
 * a glide card's running ticket as its linear page; a ticket in any other shape draws nothing (FRM-649:W39)
 * @param {unknown} ticket the card's `ticket`, which x-mod-stash derives from its title
 * @returns {string | null}
 */
export function ticketUrl(ticket) {
    return typeof ticket === 'string' && /^[A-Z]+-\d+$/.test(ticket)
        ? `https://linear.app/x-com/issue/${ticket}`
        : null;
}

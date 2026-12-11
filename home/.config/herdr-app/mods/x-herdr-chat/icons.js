// every emoji and glyph the chat draws, in one place: a swap is one line here (FRM-638)
export const ICONS = {
    /** his message sent, waiting for a turn: T7's single check */
    checkSent: 'mods/x-herdr-chat/check-sent.svg',
    /** his message a turn took, on its dim line: T7's double check */
    checkTaken: 'mods/x-herdr-chat/check-taken.svg',
    /** a file a reply names, under the reply */
    file: '📂',
    /** back to the newest message */
    newest: '↓',
    /** a picture a reply names, under the reply */
    picture: '🖼️',
    /** a bubble's add-a-reaction button on its dim line: T7's smile */
    react: 'mods/x-herdr-chat/smile.svg',
    /** the send button while the quill's words are marked to join a turn */
    sendReady: '🍕',
    /** the send button at rest */
    sendRest: '🛎️',
    /** the send button for a moment after a turn took the words */
    sendTaken: '😋',
    /** a run of tool calls, folded (PK-432:W3) */
    tools: '🛠️',
};

// every emoji and glyph the chat draws, in one place: a swap is one line here (FRM-638)
export const ICONS = {
    /** a file a reply names, under the reply */
    file: '📂',
    /** back to the newest message */
    newest: '↓',
    /** a picture a reply names, under the reply */
    picture: '🖼️',
    /** a bubble's react icon on its dim line: lucide's smile-plus, as herdr's own chat draws it (FRM-582 B) */
    react: 'mods/x-herdr-chat/smile-plus.svg',
    /** the send button while the quill's words are marked to join a turn */
    sendReady: '🍕',
    /** the send button at rest */
    sendRest: '🛎️',
    /** the send button for a moment after a turn took the words */
    sendTaken: '😋',
    /** a run of tool calls, folded (PK-432:W3) */
    tools: '🛠️',
};

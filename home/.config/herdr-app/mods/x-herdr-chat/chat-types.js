// the types every view module of the chat shares; no module imports main.js, so they live here

/** @typedef {import('gpui-kit').Color} Color */
/** @typedef {import('gpui-kit').Context} Context */
// the theme colours the chat reads: herdr's own in every theme; mine, marks, note strips and reply_strip only in the
// itrout themes, so every read of those has a fallback
/** @typedef {Record<'accent' | 'accent_foreground' | 'ansi1' | 'ansi2' | 'ansi4' | 'ansi5' | 'background' | 'blocked' | 'border' | 'dim' | 'done' | 'foreground' | 'hover' | 'mark_parked' | 'mark_taken' | 'mark_waits' | 'mine' | 'mine_edge' | 'muted' | 'note_parked' | 'note_waits' | 'popover' | 'raised' | 'reply_strip' | 'selected' | 'solid' | 'solid_foreground' | 'working', Color>} Theme */

export {};

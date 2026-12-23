// the types every view module of the chat shares; no module imports main.js, so they live here

/** @typedef {import('gpui-kit').Color} Color */
/** @typedef {import('gpui-kit').Context} Context */
// the theme colours the chat reads: herdr's own in every theme; mine, marks, note strips and reply_strip only in the
// itrout themes, so every read of those has a fallback (band_ground and band_edge too)
/** @typedef {Record<'accent' | 'accent_foreground' | 'ansi1' | 'ansi2' | 'ansi4' | 'ansi5' | 'background' | 'band_edge' | 'band_ground' | 'bar_top_light' | 'blocked' | 'border' | 'chip_ground' | 'code_function' | 'code_keyword' | 'code_string' | 'dim' | 'done' | 'foreground' | 'found' | 'hover' | 'idle' | 'input' | 'mark_parked' | 'mark_taken' | 'mark_waits' | 'meter_amber' | 'meter_amber_soft' | 'meter_coral' | 'meter_coral_soft' | 'meter_lilac' | 'meter_lilac_soft' | 'meter_mint' | 'meter_mint_soft' | 'meter_sea' | 'meter_sea_soft' | 'mine' | 'message_in_edge' | 'message_in_ground' | 'mine_edge' | 'muted' | 'needs_you' | 'note_parked' | 'note_waits' | 'override_on' | 'popover' | 'raised' | 'reply_strip' | 'selected' | 'solid' | 'solid_foreground' | 'solid_hover' | 'start_edge' | 'working', Color>} Theme */

export {};

// the one look of keyboard focus across our herdr mods (FRM-620 slice 5c): a text box holding the keyboard draws its
// border in the boards' held edge (`start_edge`: ink in light, a softer grey in dark), else its own; a focus change
// repaints nothing by itself, so the owner reads its box's focus and blur events and repaints

/**
 * @param {boolean} isFocused @param {{ accent: `#${string}`, start_edge?: `#${string}` }} t
 * @param {`#${string}`} rest the border when unfocused
 * @returns {`#${string}`}
 */
export const focusBorder = (isFocused, t, rest) =>
    isFocused ? (t.start_edge ?? t.accent) : rest;

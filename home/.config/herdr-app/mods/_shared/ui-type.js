import { settings, shared } from 'herdr';

// his «general › font» pick (FRM-723:W28), published by the chat from the settings file; herdr keeps it over a restart
export const UI_FONT = 'ui.font';

// the one font of every panel of ours: his pick, else the layout's. a font's bold is real only with its own files: Geist's
// sit in herdr's fonts folder, since herdr's bundled one has a single face and drew **bold** flat
export const sans = () =>
  String(shared(UI_FONT) ?? settings().ui_font_family ?? 'Geist');

// the terminal's font, the boards' mono: commands, code and the / list's names
export const mono = () => String(settings().font_family ?? 'JetBrains Mono');

// every column opens with a head this tall, its hairline under it, so the three columns' lines meet in one row: T7's
// 40 px head plus its 1 px line, which herdr draws inside the box
export const HEADER_HEIGHT = 41;

// the one type scale: a block's heading, a name or title, secondary lines, times and counts, caps labels; no size between them
export const SIZE = {
  heading:   17,
  label:     11,
  main:      15,
  secondary: 13,
  small:     12,
};

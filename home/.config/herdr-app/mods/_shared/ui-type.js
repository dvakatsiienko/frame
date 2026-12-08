import { settings } from 'herdr';

// the layout's ui font; herdr's bundled Geist ships one face, so markdown's **bold** drew flat in it: the system font stands in
export const sans = () => {
    const font = String(settings().ui_font_family ?? 'Geist');
    return font === 'Geist' ? '.AppleSystemUIFont' : font;
};

// every column opens with a head this tall, its hairline under it, so the three columns' lines meet in one row
export const HEADER_HEIGHT = 40;

// the one type scale: a block's heading, a name or title, secondary lines, times and counts, caps labels; no size between them
export const SIZE = {
    heading: 17,
    label: 11,
    main: 15,
    secondary: 13,
    small: 12,
};

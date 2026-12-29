# STYLE.md: iTrout, the one look of dima's herdr

the live look since 8 Dec; panel heads, meters and buttons come from `panel-header.js`, `meter-fill.js` and `press-button.js` beside `look.js`; six mods still draw without `look.js` and drift (x-herdr-status, tab-pills, fleet-stats, chat-header, terminal-header, antenna), so a touch to one of them moves it onto this guide. every panel we draw takes its fonts, sizes, colours and words from here, through `home/.config/herdr-app/mods/_shared/look.js`; a new mod starts from that module.

## fonts

- one ui family at a time, his pick in settings › general › font, **Barlow** by default, in four weights, its files ours in `home/.config/herdr-app/fonts/` (OFL, linked to herdr's home `fonts/`), so no mod's removal takes it; herdr's own chrome gets it through the layout's `ui_font`, our panels through `ui-type.js`'s `sans()`, which follows his pick
- terminal and code: `settings.font` (Hack Nerd Font), never touched here
- open: chat prose in Barlow too, or the system font for long reading

## type scale — five sizes, nothing between (`SIZE` in `_shared/ui-type.js`)

- `heading` 17 — a column's or block's head, bold caps: bigger than any name under it
- `main` 15 — a row's name, a block's main line
- `secondary` 13 — secondary lines, ask text, phases
- `small` 12 — times, counts, the band
- `label` 11 — signage labels, caps, semibold

## layout

- every column opens with a head `HEADER_HEIGHT` (30) tall, its hairline under it, so the lines of all columns meet in one row (`panelHeader` in `look.js`)
- the side columns and the tab bar share one colour, `chrome`, a white glass (66 % in light, 5 % in dark) over the layout's ground; the chat between them is white

## weights

- regular for text, semibold for names and titles, bold only inside a count badge; no medium

## colours

- from `theme()` only, never a hex in a mod
- the status colours are the theme's `working`, `blocked` and `idle_strip`, a calm moonlight yellow for a parked thread, honey gold in light (his pick by eye, about 2.3:1 on white, over an olive that read 3:1: «too brownish/swampy»), seen to finish or not, the same in every panel; `done` stays for what is no thread's strip (FRM-808)
- the palette is aperture's, crisp and neutral: white for the chat, the white glass `chrome` for the side columns and the tab bar, ink for text, badges and the accent (the contract's «accent = ink»), orange only for a thread that needs him (`blocked`); a held or focused box takes `start_edge` (ink in light, a softer grey in dark), a picked row `row_picked`, a small chip `chip_ground`, a bar's top light `bar_top_light`, all in both themes (FRM-753 G); the light half lives in `themes/itrout-light.json`; pastel tints and salmon were tried and turned down

## shapes

- corners: 4 on a row and a pill, 6 on a card or window
- a row's or a tab card's state is a strip at its left edge, 4 px in its state colour, moonlight while parked, 2 px grey with no thread, and on the chat's ledge while its thread waits or is blocked, whose words tell it; `working` alone breathes (`stateStrip` in `_shared/parts.js`)
- a cold thread's whole row and its tab card wear settled snow, a still see-through picture a theme behind the words, clear of every letter (`_shared/cold-snow.js`, FRM-806)
- a count is an ink badge: dark fill, light text, bold, two digits
- a hairline is 1 px `border`; sections split by a hairline, never a box

## words

- a block title: its emoji, then its name in caps signage (`📡 ANTENNA`)
- one state word per state, shared by every panel: working, needs you, done, idle
- times read `10m`, `2h 5m`; a clock reads `23:09`
- text a thread wrote stays as written; our own labels are plain words a newcomer reads without a manual

# herdr — what it can draw, and what it cannot

for the designer, before the first drawing. every part here was drawn in herdr-app 0.1.21 and shot from the playground, the herdr layout where dima sees and presses the same parts in the same order. anything that is not on this page: ask the herdr **🔧 codie** before drawing it.

the parts come with their behaviour (a press, a keyboard, on and off) and with no look: every edge, fill, size and gap is ours to draw. the plain look in the shots is nobody's proposal.

how a line reads: the part, its shot, what can be changed, its limit, the version it was read on.

## text and type

- **size** ([shot](parts/size.png)) — any size and any line height; the five shown are what our panels use. limit: no letter spacing, so spaced-out caps cannot be drawn (0.1.21)
- **weight** ([shot](parts/weight.png)) — nine weights and italics. limit: only those the font has; Barlow has no italics (0.1.21)
- **font** ([shot](parts/font.png)) — any font on the mac or in herdr's fonts folder, one per piece of text. limit: a file added while herdr runs shows after the next layout switch (0.1.21)
- **colour and lines** ([shot](parts/colour-and-lines.png)) — the letters' colour, a colour behind them, a straight or wavy line under them, a line through them. limit: one colour per piece of text, no gradient in letters, no shadow on letters (0.1.21)
- **cut to fit** ([shot](parts/cut-to-fit.png)) — «…» at the end, in the middle or at the start of a long line. limit: the width must be known to the box around it (0.1.21)
- **side** ([shot](parts/side.png)) — left, centre or right. limit: no justified text (0.1.21)
- **rich text** ([shot](parts/rich-text.png)) — a whole reply laid out by herdr: headings, lists, quotes, code, tables, links; he can select and copy it. the text's size, font and colour are ours. limit: a link's letters are always the accent colour, code is one colour, and the shapes of a quote, a table and a code box are herdr's (0.1.21)
- **marked words** ([shot](parts/marked-words.png)) — any colour behind chosen words of a rich text; this is how annotations are drawn. limit: a flat mark only, no line under the words and no new letter colour; a mark over a link keeps the link's accent letters (0.1.21)
- **html text** ([shot](parts/html-text.png)) — the plain tags of text. limit: no css, no scripts, so never a page (0.1.21)

## colours and surfaces

- **theme colours** ([shot](parts/theme-colours.png)) — the names every panel takes its colours from, in a light and a dark set; a new look changes them in one place. limit: herdr's own panels know only these names; a new name of ours lives in our panels alone (0.1.21)
- **gradient** ([shot](parts/gradient.png)) — two colours in a straight line at any angle, each see-through or not. limit: two colours, never round, and it is a drawn shape laid inside a box, so its corners are square unless the shape itself is drawn round (a meter's fill with round ends is one such shape); the layout's own background of a block or of the whole window takes a gradient too, round corners included (0.1.21)
- **pattern** ([shot](parts/pattern.png)) — slanted stripes or a checkerboard, their size and one colour. limit: the same as a gradient; any other texture is a picture (0.1.21)
- **corners** ([shot](parts/corners.png)) — any radius, each corner on its own. limit: a round box does not round a picture inside it, the picture takes the radius itself (0.1.21)
- **border** ([shot](parts/border.png)) — any width and colour, solid or dashed, on all sides or some. limit: one colour for all sides of a box; a second colour is a second box (0.1.21)
- **shadow** ([shot](parts/shadow.png)) — seven ready sizes. limit: its colour, blur and direction are fixed, so no glow and no inner shadow (0.1.21)
- **see-through** ([shot](parts/see-through.png)) — a fill can be see-through alone, or a whole part fades with its words. limit: what shows through is sharp, never blurred; a coloured edge along one side of a see-through card is drawn as a shape (0.1.21)
- **picture behind** ([shot](parts/picture-behind.png)) — a picture as a surface, anything laid over it. limit: inside a block the picture keeps its shape, there is no «fill and crop»; behind a whole block or the whole window it fills and crops by itself, one layer with no seams (0.1.21)

## buttons and toggles

each can look different at rest, under the pointer, while pressed, on and switched off. the only change that takes time is one from the motion group.

- **button** ([shot](parts/button.png)) — everything: words, icon or emoji, fill, edge, size, the pointer's shape. limit: a switched-off look is ours to draw, herdr only stops the press (0.1.21)
- **checkbox** ([shot](parts/checkbox.png)) — the box, the mark, the words beside it. limit: ticked or not; a half-ticked look is ours to build (0.1.21)
- **switch** ([shot](parts/switch.png)) — the track, the knob, how the knob moves. limit: the track's colour jumps while the knob slides, a colour cannot be animated (0.1.21)
- **radio group** ([shot](parts/radio-group.png)) — the marks and the words, in a row or stacked. limit: one picked at a time (0.1.21)
- **toggle group** ([shot](parts/toggle-group.png)) — buttons that stay down, any number at once, joined or apart. limit: none met (0.1.21)
- **link** ([shot](parts/link.png)) — words or a whole card that open a web page; unlike in rich text, its colour is ours. limit: the page opens in the browser (0.1.21)

## inputs

- **text field** ([shot](parts/text-field.png)) — the box, its edge while it holds the keyboard, the font, the faint words of an empty field. limit: one look for all typed words (0.1.21)
- **secret field** ([shot](parts/secret-field.png)) — the same field, its letters shown as dots. limit: the dots are herdr's (0.1.21)
- **number field** ([shot](parts/number-field.png)) — the field and its two step buttons, the step and the limits. limit: none met (0.1.21)
- **text box** ([shot](parts/text-box.png)) — several lines, growing between a least and a most height; his quill is one. limit: plain words with small tokens inside, no bold or headings while he types (0.1.21)
- **slider** ([shot](parts/slider.png)) — the track, the filled part, the knob. limit: ticks on the track are ours to draw (0.1.21)
- **range slider** ([shot](parts/range-slider.png)) — the same with two knobs. limit: as the slider (0.1.21)
- **code field** ([shot](parts/code-field.png)) — a short code, the look of each box and of the one being typed. limit: none met (0.1.21)
- **code editor** ([shot](parts/code-editor.png)) — code in colours with line numbers and folding; the font, the size, the colour of each kind of word, read-only or not. limit: the only part that colours code (0.1.21)

## lists, tables and panes

- **long list** ([shot](parts/long-list.png)) — thousands of rows, only those on screen drawn. limit: each row's height is known ahead; a row is one press target, and buttons inside it are a build of their own, as in our chat (0.1.21)
- **feed** ([shot](parts/feed.png)) — rows as tall as their words, as a page of cards. limit: the scroll bar's length is a guess until the rows were seen; buttons as in the long list (0.1.21)
- **even list** ([shot](parts/even-list.png)) — rows all as tall as the first. limit: as the long list (0.1.21)
- **sideways list** ([shot](parts/sideways-list.png)) — a long row of tiles. limit: each tile's width is known ahead (0.1.21)
- **table** ([shot](parts/table.png)) — head, rows, cells and a line under them. limit: columns do not size themselves to their words, each gets a width or a share; sorting is ours to build (0.1.21)
- **tabs** ([shot](parts/tabs.png)) — one of a few views, any look for the open one. limit: none met (0.1.21)
- **pages** ([shot](parts/pages.png)) — page numbers with the far ones folded. limit: none met (0.1.21)
- **accordion** ([shot](parts/accordion.png)) — headings that open their words, one or several at once. limit: it opens at once; a slide needs a known height (0.1.21)
- **fold** ([shot](parts/fold.png)) — one part that opens and shuts. limit: as the accordion (0.1.21)
- **panes** ([shot](parts/panes.png)) — side by side or stacked, the line between them dragged. limit: a pane is at least 100 px unless it is given its own range (0.1.21)
- **dock** ([shot](parts/dock.png)) — panes with tabs he drags from one place to another; the tab's look and the mark where it will drop are ours. limit: none met (0.1.21)

## menus and popovers

what opens over the page stays inside the window.

- **hint** ([shot](parts/hint.png)) — a few plain words beside the pointer. limit: only the words are ours, its look is herdr's (0.1.21)
- **popover** ([shot](parts/popover.png)) — any content on a surface held to a button, shut by Esc or a press outside. limit: no arrow pointing at the button unless drawn (0.1.21)
- **hover card** ([shot](parts/hover-card.png)) — any content, opened by a resting pointer, which can move into it; both waits are ours. limit: none met (0.1.21)
- **menu** ([shot](parts/menu.png)) — a popover holding a list of actions, by a left or a right press. limit: composed by us, so is a menu inside a menu (0.1.21)
- **select** ([shot](parts/select.png)) — one value from a list. limit: moving through it with the arrow keys is ours to build (0.1.21)
- **search and pick** ([shot](parts/search-and-pick.png)) — a field that narrows its list as he types. limit: the matching and the keys are ours to build (0.1.21)
- **date picker** ([shot](parts/date-picker.png)) — a month to pick a day from, every day drawn by us. limit: Enter and Esc do nothing in it unless built (0.1.21)
- **dialog and window** ([shot](parts/dialog-and-window.png)) — a dialog dims the page until it shuts; a window stays and can be moved. the content is ours. limit: the dimming is herdr's; Esc shuts a dialog, never a window (0.1.21)
- **notice** ([shot](parts/notice.png)) — a title, a line and a level, in the corner. limit: its look and place are herdr's (0.1.21)

## charts and meters

herdr has no chart of its own. each is built from boxes or drawn lines, so any simple chart works and each one is built by hand.

- **progress bar** ([shot](parts/progress-bar.png)) — height, corners, colours; its width can slide. limit: its colour cannot fade to another (0.1.21)
- **meter** ([shot](parts/meter.png)) — a thin bar whose colour says how close a limit is, with marks on it if wanted. limit: as the progress bar (0.1.21)
- **bar chart** ([shot](parts/bar-chart.png)) — every bar is a box and can answer the pointer. limit: axes and labels are placed by hand (0.1.21)
- **line and area chart** ([shot](parts/line-and-area-chart.png)) — a drawn line, straight or curved, the area under it filled. limit: a drawn line does not know which point the pointer is on; boxes over it can (0.1.21)
- **ring** ([shot](parts/ring.png)) — an arc of any width, for a share of a whole. limit: it cannot be animated from one share to another; a filled arc at 14 px drew only its outline, so a tiny one is a thick line or a picture (0.1.21)
- **heat squares** ([shot](parts/heat-squares.png)) — a grid of small boxes in steps of one colour. limit: none met (0.1.21)

## icons and pictures

- **icon** ([shot](parts/icon.png)) — an svg file in one colour, any size. limit: one colour; the file sits in herdr's folder (0.1.21)
- **emoji** ([shot](parts/emoji.png)) — any emoji, as text. limit: the mac's own drawing, no recolouring (0.1.21)
- **picture** ([shot](parts/picture.png)) — png, jpeg or svg in its own colours, with round corners; an svg's own gradients, blur, masks and clip paths draw right; a box around it can cut it at any width. limit: the file sits in herdr's folder; it keeps its shape; words inside an svg lose their font, and an svg shown bigger than its own width and height goes rough, so save it at its biggest size (0.1.21)
- **picture laid into a row or a tab** ([shot](parts/picture-in-a-row-or-tab.png)) — a see-through png under the words, there only while it means something: the settled snow of a cold thread, made in Blender (FRM-806, built, not in his window yet on 29 Dec). limit: it must leave free every place a word can stand, and it never stretches (0.1.21)
  - **how it sits**: one picture a card, at one fixed size, hung from the lower right corner. a narrower card cuts its left end, a lower one its top, so the drawing is thickest in that corner and thins out to the left and up
  - **round corners**: herdr cuts it square, so the card's own curve is cut into the file: 8 px on a row, 9 on a tab
  - **order**: ground, faint edge, the picture, the state strip, then every word, number and button on top; a press on it is meant for the row or the tab (read in the code, not pressed)
  - **files**: png with see-through, two px drawn for each px shown. row 628 × 158, shown at 314 × 79; tab 300 × 72, shown at 150 × 36; 2 to 4 KB each, four together 11 KB
  - **room in antenna's row**, from its edges: 11 px along the bottom, 10 px up the right side. in a tab: 9 px along the bottom, and the 15 px at the right end up to its top
  - **a one-line row and the narrow rail** have no room for a picture; they keep a small sign, there the ❄️
- **picture in the bar** ([shot](parts/picture-in-the-bar.png)) — a full picture that is a part of the bar itself, its words drawn in: the itrout logo, a harbour made in Blender (FRM-807, live). limit: one fixed size, 330 × 48, never stretched; the mac's three window buttons lie over its left end (0.1.21)
  - **files**: png with no see-through, 660 × 96, shown at half; day 70 KB, night 67 KB. its left corners are rounded by herdr, 12 px

for both:

  - **light and dark** are two files; the mod picks one by how light the theme's ground is, at each draw. with one of its two missing the logo goes back to its older drawing, the snow has nothing to go back to, so both are always handed over
  - **cost**: a still picture asks for no redraw of its own (read in the code). ten cold rows against ten warm ones: not measured yet
  - **what did not work**: frost as ferns read as a plant, cut crystals on needles as grass · white ice on a white row shows nothing, so by day it is blue · an even row of crystals along the edge read as a trim · a crystal under a long name's last letter, so it got smaller · rich, realistic scenes for the logo: dima found them too much and too realistic for a flat, calm window, some too dark, some noisy · an svg line of a quarter px, drawn as a picture, broke into dashes: 1 px at its shown size is the least
  - **hand over**, so nobody draws it again: the png files at two px for each px shown, day and night, on a see-through ground · the spot, its size in px and the corner it hangs from · what may be cut when the spot is smaller · the round corner already in the file · what lies over it, checked with the longest name, «100%», and the open row · what shows it, what hides it · its source (the Blender or svg file), for the next change

- **avatar** ([shot](parts/avatar.png)) — a round picture, or letters when there is none. limit: none met (0.1.21)
- **drawn shape** ([shot](parts/drawn-shape.png)) — lines, curves and filled outlines from points, whole or dashed, in a colour, a gradient or a pattern. limit: it holds nothing: words and buttons are laid over it, and a press lands on its box, not on its outline (0.1.21)

## motion

only five things can move: how see-through a part is, its width, its height, its left and its top. no colour, no turning or growing of a whole part, no blur.

- **slide** ([shot](parts/slide.png)) — a change takes a set time, with an even or a softened start and end. limit: the five things above (0.1.21)
- **spring** ([shot](parts/spring.png)) — the same change, overshooting and settling. limit: the five things above (0.1.21)
- **breathing** ([shot](parts/breathing.png)) — a fade or a size going back and forth while it shows, and a part's place too, left and top, so a picture can drift or bob (read in World of Codecraft's code, 28 Dec, not tried in ours). limit: at about 30 steps a second (0.1.21)
- **spinner** ([shot](parts/spinner.png)) — an icon that turns. limit: icons only, nothing else turns (0.1.21)
- **text frames** ([shot](parts/text-frames.png)) — a few texts shown in turn; two pictures flip without it: one over the other, their fades opposite (`.scratch/herdr-codecraft-2026-12-28.md`). limit: text only (0.1.21)

## looks

dima's question of 10 Dec: can herdr draw glass, and looks as free as LCARS? four small samples, each with its answer.

- **glass** ([shot](parts/glass.png)) — yes, with one limit: round see-through cards on one gap, over a picture. limit: a card never blurs what is under it, so the picture itself must be soft; a sharp one shows its lines through the words. the desktop behind the whole window can be blurred (0.1.21)
- **aperture panel** ([shot](parts/aperture-panel.png)) — yes: a light frame, ink number badges, a state bar at a row's edge, one orange. limit: none met (0.1.21)
- **hairline table** ([shot](parts/hairline-table.png)) — yes: square edges, one-pixel lines, columns that align. limit: each column's width is set by us (0.1.21)
- **free shape** ([shot](parts/free-shape.png)) — yes, with one limit: any outline, as freely as LCARS. limit: as the drawn shape, words and buttons are laid over it (0.1.21)

## cannot

what a designer may take for granted and herdr lacks. the source stands after each line: «guide» is herdr's own manual (`~/.config/herdr-app/AGENTS.md`), «types» its type file (`gpui-kit.d.ts`), «seen» a try in our window.

- no html page, no css, no web view, no react or any web library (guide, 0.1.21)
- nothing is drawn outside a block's own box, except what opens over the page (guide, 0.1.21)
- how a terminal draws its text: only its font, size, padding, colours and see-through are settings (guide, 0.1.21)
- herdr's own panels (the palette, the pickers, its settings) take the theme's colours and the layout's font, nothing more; the list is in [herdr-own.md](../ftr/herdr-own.md) (guide, 0.1.21)
- no blur inside the window: no frosted card, no blurred picture; only the desktop behind the whole window (types, 0.1.21)
- a link inside rich text takes no colour of its own, its letters stay the accent (types, 0.1.21)
- no letter spacing, no shadow on letters, no gradient in letters (types, 0.1.21)
- no shadow with a colour or a direction of our own, so no glow and no inner shadow (types, 0.1.21)
- no gradient or pattern as a box's own fill inside a block: it is a drawn shape laid inside the box; only a block's or the window's background in the layout takes a gradient (seen, 0.1.21)
- no turning, growing or skewing of a part; only an icon spins (types, 0.1.21)
- no animated colour, corner or shadow (types, 0.1.21)
- no «fill and crop» for a picture inside a block: crop the file itself; only a block's or the window's background in the layout does it (seen, 0.1.21)
- no chart part (types, 0.1.21)
- a scroll bar takes only the theme's colours, no shape of our own (types, 0.1.21)

## every name in herdr's files

for the **🔧 codie** and for the check beside this page (`capabilities.test.ts`), not for the designer. each name herdr offers, and which part above it draws.

### from `gpui-kit`

- `Background` — drawn: gradient, pattern
- `PathBuilder` — drawn: drawn shape, line and area chart, ring
- `View` — not a part: the frame a mod is written in
- `div` — drawn: border, corners, bar chart
- `image` — drawn: picture, picture behind, picture laid into a row or a tab, picture in the bar
- `list` — drawn: feed
- `svg` — drawn: icon
- `uniform_list` — drawn: even list

### from `gpui-base`

- `Accordion` — drawn: accordion
- `AccordionHeader` — drawn: accordion
- `AccordionItem` — drawn: accordion
- `AccordionPanel` — drawn: accordion
- `AccordionTrigger` — drawn: accordion
- `Avatar` — drawn: avatar
- `AvatarFallback` — drawn: avatar
- `AvatarImage` — drawn: avatar
- `Button` — drawn: button
- `CalendarState` — not a part: the date picker's memory
- `Checkbox` — drawn: checkbox
- `Collapsible` — drawn: fold
- `Combobox` — drawn: search and pick
- `DatePicker` — drawn: date picker
- `DockArea` — not a part: the dock's memory
- `Editor` — drawn: code editor
- `EditorState` — not a part: the code editor's memory
- `HoverCard` — drawn: hover card
- `Input` — drawn: text field, secret field
- `InputState` — not a part: a field's memory
- `Link` — drawn: link
- `NumberInput` — drawn: number field
- `OtpInput` — drawn: code field
- `OtpState` — not a part: the code field's memory
- `Pagination` — drawn: pages
- `Popover` — drawn: popover, menu
- `Popup` — drawn: select, search and pick
- `Progress` — drawn: progress bar
- `ProgressIndicator` — drawn: progress bar
- `ProgressTrack` — drawn: progress bar
- `Radio` — drawn: radio group
- `RadioGroup` — drawn: radio group
- `ScrollHandle` — not a part: reads and moves a scroll place
- `Scrollbar` — drawn: long list, feed, even list
- `Select` — drawn: select
- `Slider` — drawn: slider, range slider
- `SliderIndicator` — drawn: slider, range slider
- `SliderState` — not a part: a slider's memory
- `SliderThumb` — drawn: slider, range slider
- `SliderTrack` — drawn: slider, range slider
- `Switch` — drawn: switch
- `Tab` — drawn: tabs
- `Table` — drawn: table
- `TableBody` — drawn: table
- `TableCaption` — drawn: table
- `TableCell` — drawn: table
- `TableHead` — drawn: table
- `TableHeader` — drawn: table
- `TableRow` — drawn: table
- `Tabs` — drawn: tabs
- `TextView` — drawn: rich text, marked words, html text
- `Textarea` — drawn: text box
- `TextareaState` — not a part: the text box's memory
- `Toggle` — drawn: toggle group
- `ToggleGroup` — drawn: toggle group
- `VirtualListScrollHandle` — not a part: reads and moves a list's scroll place
- `dock_area` — drawn: dock
- `dock_content` — not a part: the place of a pane's content inside a frame drawn around the dock
- `h_flex` — not a part: puts parts in a row
- `h_resizable` — drawn: panes
- `h_virtual_list` — drawn: sideways list
- `pagination_items` — not a part: works out which page numbers to show
- `resizable_panel` — drawn: panes
- `set_theme` — not a part: sets the parts library's own colours; ours come from herdr's theme
- `v_flex` — not a part: stacks parts
- `v_resizable` — drawn: panes
- `v_virtual_list` — drawn: long list

### no name of their own, kept by hand

- `text size` — drawn: size
- `text weight` — drawn: weight
- `text font` — drawn: font
- `text colour and lines` — drawn: colour and lines
- `text cut` — drawn: cut to fit
- `text side` — drawn: side
- `theme colours` — drawn: theme colours
- `box corners` — drawn: corners
- `box border` — drawn: border
- `box shadow` — drawn: shadow
- `opacity` — drawn: see-through
- `tooltip` — drawn: hint
- `dialog and window overlays` — drawn: dialog and window
- `notice` — drawn: notice
- `menu` — drawn: menu
- `meter` — drawn: meter
- `bar chart` — drawn: bar chart
- `line chart` — drawn: line and area chart
- `ring chart` — drawn: ring
- `heat squares` — drawn: heat squares
- `emoji` — drawn: emoji
- `transition` — drawn: slide
- `spring` — drawn: spring
- `loop` — drawn: breathing
- `spin` — drawn: spinner
- `frames` — drawn: text frames
- `glass card` — drawn: glass
- `aperture panel` — drawn: aperture panel
- `hairline table` — drawn: hairline table
- `free shape` — drawn: free shape
- `blur inside the window` — not drawable: no part takes one; only the desktop behind the whole window
- `letter spacing` — not drawable: text has no such setting
- `text gradient` — not drawable: letters take one plain colour
- `shadow of our own colour` — not drawable: seven fixed shadows only
- `turning or growing a part` — not drawable: motion knows five things, none of these
- `colour motion` — not drawable: motion knows five things, none of these
- `picture crop` — not drawable: a picture has no fit setting
- `link colour in rich text` — not drawable: the letters stay the accent
- `web page` — not drawable: no web view, no css

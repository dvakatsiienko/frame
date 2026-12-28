---
name: guide-ui-ux
description: Load EVERY time you render anything a human looks at — html, react/jsx, an artifact page, a chart, a tui — before the first element is written or reviewed. Not for a question or an idea about a screen in chat.
---

# UI/UX floor

Binding on every rendered element, whatever the stack; a review flags each miss. From WCAG 2.2,
MDN and Material 3; `guide-react` sits on top.

- **ui work in an app with impeccable wired (a `.impeccable/` dir or a `DESIGN.md`) runs through
  impeccable, unasked**; an app without it gets one offer to set it up (`x:app-essentials-setup` step 5)
- **text ≥14px, dense data ≥12px, never below** — small AND dim is the failure pair; ≥4.5:1
  contrast for text, ≥3:1 for icons, chart marks, axis lines, focus rings
- **`user-select: none` only on chrome** — buttons, icons, chart marks, drag handles. Values,
  ids, code, errors stay selectable. Dark theme sets `::selection` explicitly (opaque bg)
- **the cursor says what the pointer will do** — tailwind 4 resets buttons to `default`, so every
  app restores it in `@layer base`, then each control picks its kind:
  - `pointer` — buttons, links, tabs, menu items, options, switches, checkboxes, selects, a
    slider's track (a click sets the value), anything that opens on click
  - `grab` → `grabbing` while held — slider thumbs, drag handles, a canvas that pans. base-ui lays
    a transparent `input` over each thumb: the rule reaches `[data-slot=slider-thumb] input` too
  - `col-resize` / `row-resize` — splitters (react-resizable-panels sets them itself)
  - `text` — inputs and editable text · `not-allowed` — disabled controls · `zoom-in` /
    `zoom-out` — an image that zooms on click · `progress` — the app works in the background and
    stays usable · `wait` — only when input is truly blocked · `copy` — a drag that copies ·
    `help` — an element whose hover explains it · `crosshair` — a picker
  - plain text and non-interactive cards keep `default`
- **one tab stop per widget** — a group (toggle group, radio group, tabs, toolbar, listbox) is one
  stop and arrows move inside it: build it from the base-ui composite, never hand-rolled
  `tabIndex`; positive `tabIndex` is banned. a splitter is a stop by default (arrows resize); an
  app opts out only with a reason in its verify recipe's `--deny` list
- **a text stays only when it helps with the next step** (`x:writing-for-humans` loaded): unclear →
  a better shape or name first, a sentence last; one state told once; «hours played against completion ·
  log scale · mark size is the trophy count · titles with no trophy earned are hidden» was the tell. by place: under a field nothing · where his answer
  stands one word («sent») · on hover the name and its key, no inner workings · a break stays told, short · the `?` list a word or two a key
- **text a person may read, copy or have read aloud stays selectable** — a sentence is plain text;
  the link or drag handle is a separate, smaller target (a header line, an icon), never a wrapper
  around the words. dima selects lines to read them aloud with F4
- **a key is added, moved or shown** → `x:guide-code`'s [hotkeys.md](../guide-code/references/hotkeys.md) first; a control that
  opens a list gets a single key, its hint on the control
- **a scroll box never clips a focus ring** — a ring on an element inside an overflow container
  is `ring-inset` / a negative `outline-offset`, or the container carries padding for it
- **an icon-only control names itself on hover, on keyboard focus and to a screen reader** — a short
  hint with its key when it has one («pause ⇧F4»), and the same words as its accessible name
- **every clickable is `<button>`/`<a>` with its cursor and a visible hover state** — the
  surface, border or underline shifts under the pointer; an image that opens a zoom is a
  clickable too. A `div` with onClick is a keyboard hole. Hit target ≥24×24 (44 touch); a dense
  chart gets a transparent padded hit rect per cell, empty cells included
- **a link that leaves the app opens in a new tab** — `target="_blank" rel="noopener"` on every http link
  to another site, a file like a PDF too, and `window.open` for a button; only the app's own routes change its tab
- **a small affordance gets a hit area ≥44 px, bigger than its glyph** — a drag handle, a reorder
  arrow, a resize grip, a close ✕, an expand chevron; a drag handle leads its row
- **the app's logo or name, top-left, is always a link to the app's root (`/`)** with
  `cursor: pointer`
- **state never by colour alone** — pair with weight, underline, border. `:focus-visible` ring
  ≥2px, never removed
- **honour `prefers-reduced-motion` and `prefers-color-scheme`** — both palettes as tokens
- **every action gets a visible reaction, sized to the app's kind** — a daily tool (chords, an
  admin) reacts quietly and fast; a showcase page earns more motion. a reaction that delays the
  next action is wrong at any size
- **leaving a view stops what it started** — autoplay, animation loops, audio, polling: a route
  change or a closed panel halts them, and coming back resumes from a still frame, never mid-play
- **a detail panel fills its reserved space with a useful default** — nothing selected shows the
  overview (top items, the last event, what is free), never blank
- **what stays stands still** — a part shown before and after a change (a page, a tab, a state, late
  data) keeps its pixels and line breaks: one component, one spacing, room kept for what loads, a
  control always drawn and disabled when idle, `scrollbar-gutter:
  stable`. proof: its box reads equal in both states, at each breakpoint
- **a refresh opens in place** — the first frame already stands where it ends, no slide; a near trip glides, a far one fades over
- **what folds or opens shows it before the click** — the hand, a change on hover — and opens over the rest, which never moves
- **a repeated control keeps its spot** — «edit» stands at the same place on every item, however long its text
- **a drag begins under the pointer** — the shape's corner is the press, from the first frame; a grid is never felt
- **two modes of one app share one frame** — header, sidebar, `?` and settings at the same place in both
- **a stretching element fills the free width of its row** — a track, a bar, a list or a preview,
  never a fixed share, so a long label beside it leaves no half-empty strip
- **`tabular-nums` on every numeric column**; truncated text carries the full value in a
  tooltip; tooltips are hoverable and Esc-dismissible
- **dark surface ≈ `#121212`, never `#000`** — elevation by lighter surface, accents
  desaturated
- **no new orange accent**: Claude's color; herdr keeps its own
- one spacing scale (4px base), never ad-hoc px
- **a structural change invalidates every layout measurement banked before it** — a landmark, a
  wrapper, a grid item added above the measured element re-runs the numbers
- **a control is measured in its enabled state** — the disabled one is grey on purpose and can
  hide a primary button at 1.16:1
- **a new visual style ships on one screen first** — it scales to the other screens only after
  dima approves that one, and each approved screen becomes a reference the next brief links, so the
  design language settles from refs, not re-steers
- **a visual fix is measured, never eyeballed** — before the change, read the computed geometry of
  the element and its container (bounding boxes, at 390 / 768 / 1280); state the delta in px; make
  ONE change that closes it; re-measure

**done** when `x:drive-browser`' essentials line is green on every touched view and each rule
above was read against it; a rule the essentials cannot prove (a caption, a reaction's size) is
named in the report as checked by eye.

A rule here grows only from a defect Dima saw.

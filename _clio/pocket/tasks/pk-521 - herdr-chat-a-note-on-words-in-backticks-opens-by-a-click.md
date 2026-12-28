---
id: PK-521
title: 'herdr chat: a note on words in backticks opens by a click'
status: done
assignee: []
created_date: '2026-12-28T09:18:53Z'
updated_date: '2026-12-28T09:20:29Z'
field_updated_at:
  content: '2026-12-28T09:20:29.476Z'
  status: '2026-12-28T09:20:29.787Z'
labels:
  - s
dependencies: []
priority: next
type: task
ordinal: 18000
workflow_history:
  - at: '2026-12-28T09:18:55Z'
    status: open
  - at: '2026-12-28T09:20:29Z'
    from: open
    status: done
---

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
PK-521:W1 (2026-12-28 inbox, dima): herdr chat: a note on words in `backticks` is not clickable, only its numbered dot under the message opens it, seen 27 Dec 00:17. To try: when the note covers a whole span, put the link around it.

raw drop (2026-12-28 inbox, dima): herdr chat: a note on words in `backticks` is not clickable, only its numbered dot under the message opens it. seen 27 dec 00:17 on `blueprint-add`; shot: /Users/dima/Library/Application Support/CleanShot/media/media_BqyXODbvMT/CleanShot 2026-12-27 at 00.17.23.jpg. cause: `x-herdr-chat/note-links.js` puts no link inside a code span on purpose (`HELD`). to try: when the note covers a whole span, put the link around it.

ticket: FRM-798

close: PK-521:W1 moved → FRM-798:W3
<!-- SECTION:NOTES:END -->

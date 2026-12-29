---
id: PK-519
title: 'cv: how a link reads, short for people and whole for the parsers'
status: done
assignee: []
created_date: '2026-12-28T09:18:35Z'
updated_date: '2026-12-28T09:41:29Z'
field_updated_at:
  content: '2026-12-28T09:41:29.937Z'
  status: '2026-12-28T09:41:29.937Z'
labels:
  - s
dependencies: []
priority: next
type: task
ordinal: 16000
workflow_history:
  - at: '2026-12-28T09:18:37Z'
    status: open
  - at: '2026-12-28T09:41:29Z'
    from: open
    status: done
---

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
PK-519:W1 (2026-12-28 inbox, dima): the links at the right of the /cv part have no `https://` at the start of the shown text. Earlier you told me that for agents and the ATS software recruiters use it is best to keep links full. I was planning to ask whether `https://` can go, because the links would read clearer, and now I see it is already gone, while on hover it is still there underneath. I'm confused: it is a full link, but the rendered text is half a link.

PK-519:W2 (2026-12-28 inbox, dima): believing your suggestion about full links for ATS support, I'd do it in one of two ways: keep the link full with https, or shorten the shown name so it is easy to read and keep the full link under the hood: github.com/dvakatsiienko turns into «github», linkedin into «linkedin», and the same for telegram. How to make it pretty and avoid unnecessary stuff? ❓

PK-519:W3 (2026-12-28 inbox, dima): I want my CV to be the cleanest, shortest and lightest possible, but I also want it parseable.

PK-519:W4 (2026-12-28 inbox, dima): an overall question: why do links open a website even without `https://`? ❓ In a browser I can type `github.com` and it opens properly, and the full link with the `https` prefix works the same. Why do both work?

raw drop (2026-12-28 inbox, dima): my cv website. so it has links in the /cv part to the right, and I spotted that they don't have https:// at the start of the lines that are rendered. Previously, you told me that for agents and for ATS software that recruiters use, for links, it's best to stay full. I was actually writing this note, and I was planning to ask if that https:// can be removed because it would make the reading of the links clearer. I would want that, but now I open the CV, and I already see that they are gone. When I hover, I see that under the hood, HTTPS is still present. Now I'm confused because previously you were saying that it is better to keep links full, but now they are kind of half full because, under the hood, HTTPS is present. It is a full link but the actual rendered text is half a link, kind of a link without HTTPS. In my mind, believing your suggestion about keeping links full for ATS software support, I would do this in two ways:

raw drop (2026-12-28 inbox, dima): - Keep the link full with HTTPS.

raw drop (2026-12-28 inbox, dima): - Actually without, like this, as you suggested, or fold/shorten the name so the link goes short, easy to read for a frontend (e.g., rendered mode), and have the full link under the hood.

raw drop (2026-12-28 inbox, dima): For example, github.com/davakatsiienko would turn into github, just one word, and linkedin.com/in/davakatsiienko would turn into linkedin, one word, and the same for Telegram. How to make it pretty and avoid unnecessary stuff? I want my CV to be the cleanest, shortest, and lightest possible but I also want parseability support.

raw drop (2026-12-28 inbox, dima): Also overall question: Why is it like this, where links can open a website even if `https://` is omitted? For example for GitHub, in a browser I can just type `github.com` and it will open a website properly. Same for a link without `https`: I can just click on `github.com` and it routes to the correct website. But the same works if the full link is typed with the `https` prefix. Why is it like this? Both modes work.

ticket: BYT-143
close: PK-519:W1 moved to BYT-143:W3, PK-519:W2 to W4, PK-519:W3 to W5, PK-519:W4 to W6 (answered in the boot reply, 28 Dec), his tick on o19
<!-- SECTION:NOTES:END -->

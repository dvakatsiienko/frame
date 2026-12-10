---
date: 2026-12-10
query: research: the best way to make a high-quality PDF from a web page (a two-page A4 cv)
wish: BYT-36
topics: pdf-from-web, print-css, cv
verdict: adopt Chrome's own print to pdf on a print page, static ttf fonts, a check after each export; typst stays until the new look is drawn
look-again-when: Chrome changes how it breaks pages, or the cv needs more than two pages
follows: none
---

three lanes (exa, parallel, a source lane) and our own test on a real two-page cv.

- all lanes pick Chrome's `printToPDF`, through Playwright or Puppeteer or its own command line: it is the same engine as the site, so every css the site uses works ([Page.printToPDF](https://chromedevtools.github.io/devtools-protocol/tot/Page/#method-printToPDF))
- agent browsers sit on the same call with fewer options (the source lane: us letter by default, no tags; not run by us)
- breaks: `break-before: page`, `break-inside: avoid`, `@page` with margin boxes and page counters all worked in our test on Chrome 159
- a full first page spills silently into a third: the export needs a check for the page count and the first line of page 2. ours went red on such a page
- stress test, 18 changed contents, each exported twice (ours): no job was ever cut in half unless it was longer than a page, and no text was lost. two faults: a full page 1 took one more line and spilled at the second; a line wider than its column (a long link, a long job title) made Chrome shrink every page to about 80 % or less, two pages still, so the page count stayed green. fixed by wrapping long words and titles, and the check now reads the size of the name too
- an otf font came out as Type 3, letters drawn one by one; the same page with static ttf files came out as real embedded TrueType (ours, `pdffonts`). the source lane says the same of variable fonts
- blur, shadows and backdrop filters turn into bitmaps or vanish in print: flatten them (source lane)
- size: 377 KB with a photo and 16 logos, against 334 KB from typst; the images are most of it
- the word set of both pdfs is equal, reading order included (`pdftotext -raw`)
- open: how commercial applicant systems parse either file; no lane found a primary source
- more control for money: [Prince](https://www.princexml.com/), the strongest at page breaking; it is its own engine, so the site's css would be matched twice
- runner-up: [Vivliostyle](https://vivliostyle.org/), Chrome plus paged-media extras, AGPL. avoid Paged.js, react-pdf; WeasyPrint has no js and a partial grid
- lanes: `.scratch/cv-web-pdf/lanes/`. the source lane reports measurements, though its run had no shell: only what our own test repeated is stated as fact here

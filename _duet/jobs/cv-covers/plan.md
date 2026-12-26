# covers for dima's CV site: the plan to finish without clio

⏸️ **parked by dima, 26 Dec 2026, 13:42**: he walks vellum with clio first. he resumes it himself, maybe 27 Dec, when clio may be out of weekly usage. nothing is drawn before his word.

## to resume, read in this order

1. this file, then [brief.md](brief.md): clio's whole brief, copied, his words inside
2. `clio-handoff.md` here, if it exists: dima will ask clio to send Duet full instructions. where it differs from the brief, the newer one wins. it arrives in the chat: save it here the same turn
3. `~/projects/studio/jobs/cv/takes/covers/trophy-sys/notes.md`: how the first cover was made
4. `_duet/duet-designer.md`, then `x:crew-designer`

dima wants the drawing in **a thread of its own**, not in the main chat (his words: «this drawing is too much better to do in a separate thread»). start one on his go, with this file as its brief.

## where it stands

- [x] **trophy-sys**, a first draft: a dark cup lit by four beams, bronze, silver, gold, platinum. picture: [trophy-sys-draft.png](trophy-sys-draft.png). board T40: https://claude.ai/artifact/PuoqHR4j7WGhAUq64XnQLP#artboard-t40-app-trophy-sys. **dima hasn't judged it yet**: ask him first, like / change
- [ ] **atelier**, a drawing by hand in svg, flat or inked
- [ ] **speak**, Blender, one step bolder than the four takes of 23 Dec
- [ ] the final report: the boards, minutes and dollars for each way, which way next and why, what was not checked. to `🦉 clio` if she runs, else to dima in the chat and into `report.md` here

one cover, then stop and show him the board. three rounds of fixes at most for each.

## money

- `get_project_settings`, the `usage_credit` line, gives the dollars used this week: Duet reads it, dima doesn't have to
- the brief's stop is **$480**, set for 26 Dec with $20 kept for his game. on another day, or after the credit's new week starts on Monday, ask him for the stop again
- read: $411 before the job (dima), $418 at 13:45 with the first cover and a soup talk in between

## the working files

- sources and notes: `~/projects/studio/jobs/cv/takes/covers/<app>/`, committed as `dbb426b` in studio, not pushed
- the board: `takes/covers/board.py` writes it into `takes/project/`, with `canvas.json` beside it
- the canvas «cv website v2», slug `b988968d-36ea-4e08-93ce-18d5f13098a8`, row «covers», y 46100, boards 600 x 447: T40 at x 0, next T41 at x 680, T42 at x 1360. read `project/canvas.json` fresh before each publish
- a picture gets there in three steps: `read_file` on the mac saves it in the cloud box, copy it into the session's own folder, `upload_asset`. its `/_blob/<id>` goes into the board
- a page behind claude.ai shows a human check to the mac's `agent-browser`: read it with the artifacts tools

## what clio did that Duet does now

- decides what the brief leaves open, says which way it went, and asks dima only for taste
- commits its own paths in studio; the push is his to ask for
- never touches the site's repo, `~/projects/bytes/apps/cv`: putting the covers on the live site is a job of its own, for clio

# covers for dima's CV site: the plan to finish without clio

⏸️ **parked by dima, 26 Dec 2026, 13:42**: he walks vellum with clio first. he resumes it himself, tonight or on Sunday 27 Dec, when clio may be out of weekly usage. nothing waits for her and nothing is sent to her before Monday 28 Dec. nothing is drawn before his word.

## to resume, read in this order

1. this file, then [brief.md](brief.md): clio's whole brief, copied, his words inside
2. [clio-handoff.md](clio-handoff.md): clio's full instructions of 26 Dec. it wins over the brief wherever the two differ
3. `~/projects/studio/jobs/cv/takes/covers/trophy-sys/notes.md`: how the first cover was made
4. `_duet/duet-designer.md`, then `x:crew-designer`

dima wants the drawing in **a thread of its own**, not in the main chat (his words: «this drawing is too much better to do in a separate thread»). start one on his go, with this file and `clio-handoff.md` as its brief.

then, before any drawing: read `usage_credit`, tell him the number, ask «where do I stop today?», and show him the cup.

## where it stands

- [x] **trophy-sys**, a first draft: a dark cup lit by four beams, bronze, silver, gold, platinum. picture: [trophy-sys-draft.png](trophy-sys-draft.png). board T40: https://claude.ai/artifact/PuoqHR4j7WGhAUq64XnQLP#artboard-t40-app-trophy-sys. **dima hasn't judged it yet**: ask him first, keep it or change what. clio's view for him to weigh: a little more edge light on the handles, they nearly vanish into the glass
- [ ] **atelier**, a drawing by hand in svg, flat or inked
- [ ] **speak**, Blender, one step bolder than the four takes of 23 Dec: text turning into a voice, never its screens, never its name
- [ ] **X-COM Chat**, new, the site's fourth app: several characters, one conversation, each with a light or a line of its own. no aliens, no faces, no game art. way: whichever of the three gave the best picture for its dollars. drawn last, first to drop when the credit runs short
- [ ] the final report: the boards, minutes and dollars for each way, which way next and why, what was not checked. always into `report.md` here, refreshed after every cover; clio reads it on Monday 28 Dec

one cover at a time: two cheap sketches, pick one and say why in a line, draw it, look at it at real size, show him the board. he answers like / change / drop, three rounds of changes at most, then he chooses: keep it so, or later. once two covers exist, put them side by side and say honestly if they look like strangers. after the four: the offers in `clio-handoff.md`, only what he picks.

## money

- `get_project_settings`, the `usage_credit` line, gives the dollars used this week: Duet reads it, dima doesn't have to
- the brief's stop is **$480**, set for 26 Dec with $20 kept for his game. ask him for the stop again when he resumes; no answer, and $480 stays. read the credit before and after each cover: he wants to learn what each way of drawing costs
- read: $411 before the job (dima), $418 at 13:45 with the first cover and a soup talk in between

## the working files

- sources and notes: `~/projects/studio/jobs/cv/takes/covers/<app>/`, committed as `dbb426b` in studio, not pushed
- the board: `takes/covers/board.py` writes it into `takes/project/`, with `canvas.json` beside it
- the canvas «cv website v2», slug `b988968d-36ea-4e08-93ce-18d5f13098a8`, row «covers», y 46100, boards 600 x 447: T40 at x 0, next T41 at x 680, T42 at x 1360, T43 (X-COM Chat) at x 2040. read `project/canvas.json` fresh before each publish
- a picture gets there in three steps: `read_file` on the mac saves it in the cloud box, copy it into the session's own folder, `upload_asset`. its `/_blob/<id>` goes into the board
- a page behind claude.ai shows a human check to the mac's `agent-browser`: read it with the artifacts tools

## what clio did that Duet does now

- decides what the brief leaves open, says which way it went, and asks dima only for taste
- commits its own paths in studio after each cover he says yes to; no push. his words on a cover go into its `notes.md`, with the time
- never touches the site's repo, `~/projects/bytes/apps/cv`: putting the covers on the live site is a job of its own, for clio

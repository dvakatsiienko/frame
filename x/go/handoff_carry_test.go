package main

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"
)

func (w handoffWorld) his(sid, role string, more ...string) (string, ran) {
	w.t.Helper()
	body, got := w.writes(sid, role, newCST, more...)
	if got.code != 0 {
		w.t.Fatalf("exit %d: %s", got.code, got.stdout)
	}
	return sectionText(body, hisLinesHeading), got
}

func (w handoffWorld) ingests(sid, role, file string) {
	w.t.Helper()
	if got := xStoreEnv(w.t, append(w.env, "CLAUDE_CODE_SESSION_ID="+sid), "", "handoff", "ingest", file, "--for", role); got.code != 0 {
		w.t.Fatalf("ingest: %s", got.stdout)
	}
}

// FRM-793 exit 17: a line stands in two handoffs, and the third write names it as it goes. the taker is the same thread after a cut, or
// another session on its seat
func TestALineOutlivesTwoRefreshesAndLeavesByName(t *testing.T) {
	t.Parallel()
	const limit = "build nothing for BYT-123"
	const nextSID = "c0d1e000-0000-4000-8000-0000000000bb"
	for name, sids := range map[string][3]string{
		"one session":      {codieSID, codieSID, codieSID},
		"a new one each":   {codieSID, nextSID, senseSID},
		"swapped at first": {codieSID, nextSID, nextSID},
	} {
		w := newHandoffWorld(t)
		write(t, filepath.Join(w.home, "threads.json"), fmt.Sprintf(`{"v":1,"threads":[{"sessionId":%q,"role":"codie","lane":"l1"},{"sessionId":%q,"role":"codie","lane":"l1"},{"sessionId":%q,"role":"codie","lane":"l1"}]}`, codieSID, nextSID, senseSID))
		w.says(sids[0], typedLine(1, limit))
		for i, sid := range sids {
			w.says(sid, typedLine(10+i, fmt.Sprint("later ", i)))
			his, got := w.his(sid, "codie")
			leaving, _ := got.data["leaving"].(string)
			if i < 2 {
				if strings.Count(his, limit) != 1 || leaving != "" {
					t.Errorf("%s, handoff %d holds it once:\n%s\n%s", name, i+1, his, leaving)
				}
				w.ingests(sids[i+1], "codie", fileOfHandoff(t, got))
				continue
			}
			if strings.Contains(his, limit) || !strings.Contains(his, "later 1") || !strings.Contains(his, "later 2") {
				t.Errorf("%s, the third:\n%s", name, his)
			}
			if !strings.Contains(leaving, limit) || strings.Contains(leaving, "later 1") || !strings.Contains(leaving, filepath.Join(w.state, "lanes", "l1", "limits-codie.md")) {
				t.Errorf("%s, the third names what leaves and where it belongs: %q", name, leaving)
			}
		}
	}
}

// a handoff rewritten while it waits makes nothing older, however often, and says each line once
func TestARewriteAgesNoLine(t *testing.T) {
	t.Parallel()
	w := newHandoffWorld(t)
	w.says(codieSID, typedLine(1, "one"))
	_, got := w.his(codieSID, "codie")
	w.says(codieSID, typedLine(2, "two"))
	_, got = w.his(codieSID, "codie")
	for i := range 3 {
		w.says(codieSID, typedLine(3+i, fmt.Sprint("later ", i)))
		sid, author := codieSID, "codie"
		if i == 1 {
			sid, author = clioSID, "clio"
		}
		var his string
		his, got = w.his(sid, "codie", "--author", author, "--replaces", fileOfHandoff(t, got))
		for _, said := range []string{": one", ": two", ": later 0", fmt.Sprint(": later ", i)} {
			if strings.Count(his, said) != 1 {
				t.Errorf("rewrite %d says «%s» %d times:\n%s", i, said, strings.Count(his, said), his)
			}
		}
		if got.data["leaving"] != nil {
			t.Errorf("rewrite %d lets a line go: %v", i, got.data["leaving"])
		}
	}

	// what stood new in it stands once more, only what it carried goes
	his, got := w.his(codieSID, "codie")
	leaving, _ := got.data["leaving"].(string)
	if !strings.Contains(leaving, ": one") || strings.Contains(leaving, ": two") || !strings.Contains(his, ": two") || !strings.Contains(his, ": later 2") {
		t.Errorf("after the rewrites:\n%s\n%s", his, leaving)
	}

	// past the room, the file named holds every line whole after each rewrite
	for i := range 20 {
		w.says(codieSID, typedLine(10+i, fmt.Sprintf("long %02d %s", i, strings.Repeat("word ", 130+i/19*1800))))
	}
	for range 3 {
		var his string
		his, got = w.his(clioSID, "codie", "--author", "clio", "--replaces", fileOfHandoff(t, got))
		whole := read(t, regexpFind(`/\S+\.md`, his))
		if strings.Count(whole, "\n- ")+1 != 24 || !strings.HasPrefix(his, "- all 24 of them") || strings.Count(whole, ": long 00 ") != 1 || strings.Contains(whole, "(cut, ") || strings.Contains(whole, "stand whole in") {
			t.Fatalf("%d lines in the file:\n%s", strings.Count(whole, "\n- ")+1, his)
		}
	}
	// a handoff no mark names any more is read by its own text, its file of whole lines too
	marks, _ := filepath.Glob(filepath.Join(w.state, "threads", "handoff-marks", "*.json"))
	for _, mark := range marks {
		if err := os.Remove(mark); err != nil {
			t.Fatal(err)
		}
	}
	his, _ = w.his(clioSID, "codie", "--author", "clio", "--replaces", fileOfHandoff(t, got))
	if whole := read(t, regexpFind(`/\S+\.md`, his)); strings.Count(whole, "\n- ")+1 != 24 || strings.Contains(whole, "(cut, ") {
		t.Errorf("by its text alone, %d lines", strings.Count(whole, "\n- ")+1)
	}
}

func TestAnUnreadTranscriptIsSaidOnceAndDoublesNothing(t *testing.T) {
	t.Parallel()
	w := newHandoffWorld(t)
	w.says(codieSID, typedLine(1, "one"))
	body, got := w.writes(codieSID, "codie", newCST)
	if err := os.Remove(w.transcript(codieSID)); err != nil {
		t.Fatal(err)
	}
	for i := range 2 {
		body, got = w.writes(codieSID, "codie", body, "--replaces", fileOfHandoff(t, got))
		his := sectionText(body, hisLinesHeading)
		if strings.Count(his, ": one") != 1 || strings.Count(his, notReadRow) != 1 || got.data["hisLines"] != float64(1) {
			t.Errorf("write %d, fed back whole:\n%s\n%v", i, his, got.data["hisLines"])
		}
	}
	// the mark names the newest though nothing was read, so another thread still finds whose it is
	limits := filepath.Join(w.state, "lanes", "l1", "limits-codie.md")
	write(t, limits, "- 24 Dec 14:26, dima: codie's own\n")
	body, _ = w.writes(clioSID, "codie", newCST, "--author", "clio", "--replaces", fileOfHandoff(t, got))
	if !strings.Contains(body, "codie's own") || strings.Count(body, ": one") != 1 {
		t.Errorf("clio's rewrite:\n%s", body)
	}
}

func TestAWriteForAnotherThreadFindsItAgain(t *testing.T) {
	t.Parallel()
	w := newHandoffWorld(t)
	write(t, filepath.Join(w.state, "lanes", "l1", "limits-codie.md"), "- 24 Dec 14:26, dima: codie's own\n")
	w.says(codieSID, typedLine(1, "to codie"))
	_, got := w.his(clioSID, "codie", "--author", "clio")
	// the seat is gone by now
	write(t, filepath.Join(w.home, "threads.json"), fmt.Sprintf(`{"v":1,"threads":[{"sessionId":%q,"role":"coordinator"}]}`, clioSID))
	body, got := w.writes(clioSID, "codie", newCST, "--author", "clio", "--replaces", fileOfHandoff(t, got))
	if !strings.Contains(body, "codie's own") || strings.Count(body, ": to codie") != 1 {
		t.Errorf("the first write told whose it is:\n%s\n%s", body, got.stdout)
	}
	// one that names nobody goes where the handoff it replaces belongs
	unnamed := xStoreEnv(t, append(w.env, "CLAUDE_CODE_SESSION_ID="+clioSID), newCST, "handoff", "write", "--slug", "unnamed", "--replaces", fileOfHandoff(t, got))
	if body := read(t, unnamed.data["path"].(string)); !strings.Contains(body, "codie's own") {
		t.Errorf("named nobody:\n%s", body)
	}

	// a thread with no role, rewritten by another
	w.says(noRoleSID, typedLine(1, "to a plain one"))
	_, got = w.his(noRoleSID, "cc")
	if _, got = w.his(clioSID, "cc", "--author", "clio", "--replaces", fileOfHandoff(t, got)); !strings.Contains(got.stdout, "no limits were joined") {
		t.Errorf("no word on the limits: %s", got.stdout)
	}
}

// that thread may write its own between the read and the end of a rewrite
func TestARewriteNeverRollsAMarkBack(t *testing.T) {
	t.Setenv("X_STATE", t.TempDir()) // serial: the state folder
	stale := joinedHandoff{session: codieSID, mark: handoffMark{Bytes: 1, New: []string{"- old"}, Limits: "l"}}
	if err := changeHandoffMark(codieSID, func(handoffMark) handoffMark {
		return handoffMark{Bytes: 9, Handoff: "own.md", New: []string{"- new"}}
	}); err != nil {
		t.Fatal(err)
	}
	stale.settle("theirs.md")
	mark, err := readHandoffMark(codieSID)
	if err != nil || mark.Bytes != 9 || !slices.Equal(mark.New, []string{"- new"}) || !mark.names("own.md") || !mark.names("theirs.md") {
		t.Errorf("%+v %v %v", mark, err, stale.Unread)
	}
}

func TestLimitsUnderALowerHeadingAreNamed(t *testing.T) {
	t.Parallel()
	w := newHandoffWorld(t)
	_, got := w.writes(codieSID, "codie", "# META\nx\n# limits that bind now\nnone\n## the vm\n- one suite\n### empty\n# doubts and dropped ways\nnone\n## why\n- slow\n")
	_, own := w.writes(codieSID, "codie", "# limits that bind now\nnone\n## "+hisLinesHeading+"\n- 24 Dec 9:00: x\n## doubts and dropped ways\nnone\n")
	if own.code != 0 || strings.Contains(own.stdout, "are not in") {
		t.Errorf("the handoff's own parts: %s", own.stdout)
	}
	if !strings.Contains(got.stdout, "under «the vm» are not in") || strings.Contains(got.stdout, "«empty»") || strings.Contains(got.stdout, "«why»") {
		t.Errorf("%s", got.stdout)
	}
}

func TestDuetNeverBindsALiftedLimitAgain(t *testing.T) {
	t.Parallel()
	w := newHandoffWorld(t)
	file := filepath.Join(w.state, "lanes", "l1", "limits-codie.md")
	write(t, file, "- ~~never push~~ lifted "+time.Now().Add(-40*time.Minute).Format("2 Jan 15:04")+", dima\n")
	w.says(codieSID, typedLine(50, "[ask] from Duet: never push, still so?"))
	if body, _ := w.writes(codieSID, "codie", cstWith("- never push")); sectionText(body, limitsHeading) != "none" {
		t.Errorf("%s", body)
	}
}

func TestTheOldOneThatStaysIsNeverOfferedForDeletionUnread(t *testing.T) {
	t.Parallel()
	joined := joinedHandoff{}
	read, _ := joined.failBothStand("new.md", "old.md", os.ErrPermission).(*Fail)
	joined.Unread, joined.leaving = []string{"his lines were not read"}, []string{"- 24 Dec 10:00: goes now"}
	unread, _ := joined.failBothStand("new.md", "old.md", os.ErrPermission).(*Fail)
	if read.Next != "x handoff delete old.md" || strings.Contains(unread.Next, "delete") || !strings.Contains(unread.Msg, "his lines were not read") || !strings.Contains(unread.Msg, "goes now") {
		t.Errorf("%+v\n%+v", read, unread)
	}
}

func (w handoffWorld) changesMark(sid string, change func(map[string]any)) {
	w.t.Helper()
	path := filepath.Join(w.state, "threads", "handoff-marks", sid+".json")
	var mark map[string]any
	if err := json.Unmarshal([]byte(read(w.t, path)), &mark); err != nil {
		w.t.Fatal(err)
	}
	change(mark)
	raw, _ := json.Marshal(mark)
	write(w.t, path, string(raw))
}

// two handoffs taken at the same moment, by a thread whose mark does not read
func TestTwoIngestsAtOnceKeepBothTheirLines(t *testing.T) {
	t.Parallel()
	w := newHandoffWorld(t)
	files := map[string]string{}
	for _, sid := range []string{clioSID, tildeSID, noRoleSID, senseSID} {
		w.says(sid, typedLine(1, "to "+sid))
		_, got := w.his(sid, handoffToken(map[string]string{clioSID: "coordinator", tildeSID: "tilde", senseSID: "sixth-sense"}[sid]))
		files[sid] = fileOfHandoff(t, got)
	}
	write(t, filepath.Join(w.state, "threads", "handoff-marks", codieSID+".json"), "{half")
	var all sync.WaitGroup
	for sid, role := range map[string]string{clioSID: "clio", tildeSID: "tilde", noRoleSID: "cc", senseSID: "sixth-sense"} {
		all.Go(func() { w.ingests(codieSID, role, files[sid]) })
	}
	all.Wait()
	w.says(codieSID, typedLine(2, "to codie"))
	his, _ := w.his(codieSID, "codie")
	for _, sid := range []string{clioSID, tildeSID, noRoleSID, senseSID, "codie"} {
		if strings.Count(his, ": to "+sid) != 1 {
			t.Errorf("to %s, %d times:\n%s", sid, strings.Count(his, ": to "+sid), his)
		}
	}
}

func TestALineGoesOnlyToWhoContinuesItsThread(t *testing.T) {
	t.Parallel()
	w := newHandoffWorld(t)
	const nextSID = "c0d1e000-0000-4000-8000-0000000000bb"
	write(t, filepath.Join(w.home, "threads.json"), fmt.Sprintf(`{"v":1,"threads":[{"sessionId":%q,"role":"coordinator"},{"sessionId":%q,"role":"codie","lane":"l1"},{"sessionId":%q,"role":"codie","lane":"l1"}]}`, clioSID, codieSID, nextSID))
	w.says(clioSID, typedLine(1, "to clio only"))
	w.says(codieSID, typedLine(1, "to codie"))
	_, h1 := w.his(codieSID, "codie", "--shared")
	_, hers := w.his(clioSID, "clio")
	w.ingests(codieSID, "clio", fileOfHandoff(t, hers))

	// what codie took later is not in the handoff it wrote before
	w.ingests(nextSID, "codie", fileOfHandoff(t, h1))
	if his, _ := w.his(nextSID, "codie"); strings.Contains(his, "to clio only") || strings.Count(his, ": to codie") != 1 {
		t.Errorf("the next codie's:\n%s", his)
	}
	// one clio pulls out of codie's name stays codie's
	w.ingests(clioSID, "clio", fileOfHandoff(t, h1))
	if his, _ := w.his(clioSID, "clio"); strings.Contains(his, "to codie") {
		t.Errorf("clio's:\n%s", his)
	}
	if his, _ := w.his(clioSID, "codie", "--author", "clio", "--replaces", fileOfHandoff(t, h1)); strings.Count(his, "to clio only") != 1 {
		t.Errorf("clio's rewrite for codie leaves out what codie took:\n%s", his)
	}
	if his, _ := w.his(codieSID, "codie"); strings.Count(his, "to clio only") != 1 {
		t.Errorf("codie's own next holds what it took:\n%s", his)
	}
}

// a mark from before marks held lines
func TestAMarkWithNoLinesIsFilledByTheIngest(t *testing.T) {
	t.Parallel()
	w := newHandoffWorld(t)
	w.says(codieSID, typedLine(1, "one"))
	_, got := w.his(codieSID, "codie")
	w.changesMark(codieSID, func(mark map[string]any) { delete(mark, "new") })
	w.ingests(codieSID, "codie", fileOfHandoff(t, got))
	if his, _ := w.his(codieSID, "codie"); strings.Count(his, ": one") != 1 {
		t.Errorf("%s", his)
	}
}

func TestTypedLinesAreNamedOrKeptNeverDropped(t *testing.T) {
	t.Parallel()
	w := newHandoffWorld(t)
	typed := newCST + "\n# " + hisLinesHeading + "\n- 24 Dec 9:00: typed by hand\n"
	w.says(codieSID, typedLine(1, "one"))
	body, got := w.writes(codieSID, "codie", typed)
	if strings.Contains(sectionText(body, hisLinesHeading), "by hand") || !strings.Contains(fmt.Sprint(got.data["notRead"]), "typed by hand") {
		t.Errorf("his words were read:\n%s\n%s", body, got.stdout)
	}
	stray := "codie--code--stray--by-codie--20261224T100000Z.md"
	write(t, filepath.Join(w.root, stray), "# META\n\n## "+hisLinesHeading+"\n- 24 Dec 10:00: held by the old one\n")
	body, got = w.writes(clioSID, "codie", typed, "--author", "clio", "--replaces", stray)
	if his := sectionText(body, hisLinesHeading); !strings.Contains(his, "typed by hand") || !strings.Contains(his, "held by the old one") {
		t.Errorf("a thread nobody knows:\n%s\n%s", body, got.stdout)
	}
}

// a seat is never guessed
func TestAWriteWithNoOneSeatToGoToJoinsNothing(t *testing.T) {
	t.Parallel()
	w := newHandoffWorld(t)
	write(t, filepath.Join(w.home, "threads.json"), fmt.Sprintf(`{"v":1,"threads":[{"sessionId":%q,"role":"codie","lane":"l1"},{"sessionId":%q,"role":"tilde"}]}`, codieSID, tildeSID))
	if _, got := w.writes(noRoleSID, "codie", newCST); !strings.Contains(got.stdout, "this one has no role, and says it is «codie»") {
		t.Errorf("a plain thread that calls itself codie: %s", got.stdout)
	}
	if _, got := w.writes(tildeSID, "tilde", newCST, "--author", "clio"); !strings.Contains(got.stdout, "0 live seats for «tilde»") {
		t.Errorf("tilde herself is not whom she writes for: %s", got.stdout)
	}
	write(t, filepath.Join(w.home, "threads.json"), fmt.Sprintf(`{"v":1,"threads":[{"sessionId":%q,"role":"codie","lane":"l1"},{"sessionId":%q,"role":"codie","lane":"l2"},{"sessionId":%q,"role":"coordinator"}]}`, codieSID, senseSID, clioSID))
	if _, got := w.writes(clioSID, "codie", newCST, "--author", "clio"); !strings.Contains(got.stdout, "2 live seats for «codie»") {
		t.Errorf("two codies: %s", got.stdout)
	}
}

func TestRefusedTextsKeepTheNewestTwenty(t *testing.T) {
	t.Parallel()
	dir := t.TempDir()
	last := ""
	for i := range refusedKept + 4 {
		var err error
		if last, err = keepRefused(dir, fmt.Sprint("text ", i)); err != nil {
			t.Fatal(err)
		}
	}
	kept, _ := os.ReadDir(dir)
	if len(kept) > refusedKept+1 || read(t, last) != fmt.Sprint("text ", refusedKept+3) {
		t.Errorf("%d kept", len(kept))
	}
}

func TestWhatAMarkHoldsIsReadFromNoCutText(t *testing.T) {
	state := t.TempDir()
	t.Setenv("X_STATE", state)                   // serial: the state folder
	t.Setenv("CLAUDE_CODE_SESSION_ID", codieSID) // and whose session it is
	mark := handoffMark{Handoff: "h.md", New: []string{"- one, whole and long"}}
	if err := changeHandoffMark(codieSID, func(handoffMark) handoffMark { return mark }); err != nil {
		t.Fatal(err)
	}
	gone := filepath.Join(state, "gone.md")
	body := "# " + hisLinesHeading + "\n- one, […] long (cut, 21 characters)\n- all 1 of them stand whole in " + gone
	if held, err := linesHeldIn("h.md", body); err == nil || !slices.Equal(slices.Concat(held.Carried, held.New), mark.New) {
		t.Errorf("the file of whole lines is gone: %q, %v", held, err)
	}

	// what the session holds already is not taken a second time
	body = "# " + hisLinesHeading + "\n- one, whole and long\n- two"
	if err := takeOverLines(stored{file: "other.md", name: name{Audience: "codie"}}, body, "codie"); err != nil {
		t.Fatal(err)
	}
	if now, err := readHandoffMark(codieSID); err != nil || !slices.Equal(now.Taken.New, []string{"- two"}) {
		t.Errorf("taken: %q, %v", now.Taken.New, err)
	}

	var all sync.WaitGroup
	for i := range 40 {
		all.Go(func() {
			if err := changeHandoffMark(senseSID, func(now handoffMark) handoffMark {
				now.New = append(now.New, fmt.Sprint("- ", i))
				return now
			}); err != nil {
				t.Error(err)
			}
		})
	}
	all.Wait()
	if now, err := readHandoffMark(senseSID); err != nil || len(now.New) != 40 {
		t.Errorf("40 changes at once left %d lines, %v", len(now.New), err)
	}
}

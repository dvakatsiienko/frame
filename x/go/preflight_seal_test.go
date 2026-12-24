package main

import (
	"strings"
	"testing"
)

const (
	sealStamp  = "⸻ 🪪 stamp — please keep 🙏\n\n"
	sealHeader = "lane: quick\n\n## want\n\na thing\n\n"
)

// FRM-700: the dispatch's own lines are no scope, so the hash leaves them out; every other line counts
func TestBodySignHashLeavesTheDispatchMarksOut(t *testing.T) {
	t.Parallel()
	plain := sealHeader + sealStamp + "## signed\n\n✍️ signed · body x\n"
	for _, c := range []struct {
		name, marks string
		same        bool
	}{
		{"a 🚀 line above the stamp", "🚀 dispatched 2026-11-24 — l, codie s, main:abc1234\n\n", true},
		{"a ↩️ line", "↩️ back to Todo 2026-11-24 — the lane moved · left: none\n\n", true},
		{"a bare ↩️ line with its date", "↩️ back to Todo 2026-11-24\n\n", true},
		{"a 🚀 line with a sixth sense", "🚀 dispatched 2026-11-24 — l, codie s, main:abc1234, sixth sense t\n\n", true},
		{"a 🚀 line with scope typed after its fields", "🚀 dispatched 2026-11-24 — l, codie s, and add the pill to the build\n\n", false},
		{"a 🚀 line with scope typed before codie", "🚀 dispatched 2026-11-24 — l, and add the pill, codie s\n\n", false},
		{"a 🚀 line whose lane is words, scope typed as one", "🚀 dispatched 2026-11-24 — l and add the pill, codie s\n\n", false},
		{"a 🚀 line with no date", "🚀 dispatched now — l, codie s\n\n", false},
		{"a ↩️ line of no fixed shape", "↩️ taken back, drop the cleaner\n\n", false},
		{"a ↩️ line with scope after its date", "↩️ back to Todo 2026-11-24 and add the pill\n\n", false},
		{"both", "🚀 dispatched 2026-11-23 — l, codie s\n\n↩️ back to Todo 2026-11-23\n\n🚀 dispatched 2026-11-24 — l2, codie s2\n\n", true},
		{"a 🚀 inside a sentence", "the 🚀 dispatched line is clio's\n\n", false},
		{"another line that opens with a rocket", "🚀 launched with the lane\n\n", false},
		{"a ↩️ inside a bullet", "- ↩️ the old way\n\n", false},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			with := sealHeader + c.marks + sealStamp + "## signed\n\n✍️ signed · body x\n"

			if same := bodySignHash(with) == bodySignHash(plain); same != c.same {
				t.Errorf("hash of %q equals the plain one: %v, want %v", c.marks, same, c.same)
			}
		})
	}
	// a mark mid-line is text: taking it out would leave «note: » in its place, which this hash must tell from the text with the mark
	midline := sealHeader + "note: 🚀 dispatched by hand\n\n" + sealStamp + "## signed\n\n✍️ signed · body x\n"
	if bodySignHash(midline) == bodySignHash(sealHeader+"note: "+sealStamp+"## signed\n\n✍️ signed · body x\n") {
		t.Error("a 🚀 mid-line was taken out of the hash")
	}
	if got, want := bodySignHash(plain), bodyHash(sealHeader+sealStamp); got != want {
		t.Errorf("the plain hash is %s, want the normalized text's %s", got, want)
	}
}

// the sign reader passes a stored hash of the raw, the normalized, the legacy or the stripped text
func TestBodySignReadsAHashOfTheStrippedTextAsAMatch(t *testing.T) {
	t.Parallel()
	mark := "🚀 dispatched 2026-11-24 — l, codie s\n\n"
	// the stamp is followed by two blank lines, so a text's raw and normalized hashes differ
	above := sealHeader + mark + sealStamp + "\n"
	stripped := sealHeader + sealStamp + "\n"
	for name, stored := range map[string]string{
		"the raw text":                  bodyHash(above),
		"the normalized text":           bodyHash(strings.TrimRight(above, "\n") + "\n\n"),
		"the stripped text, raw":        bodyHash(stripped),
		"the stripped text, normalized": bodyHash(strings.TrimRight(stripped, "\n") + "\n\n"),
	} {
		body := above + "## signed\n\n✍️ signed · body " + stored + "\n"

		if state, _, _ := bodySign(body); state != signMatch {
			t.Errorf("a hash of %s reads %s, want %s", name, state, signMatch)
		}
	}
}

// a quick ticket sealed, dispatched, then signed again: the stamp the re-sign writes is the hash the old seal holds
func TestAQuickTicketReSignedAfterItsDispatchLineKeepsItsSeal(t *testing.T) {
	t.Parallel()
	sealed := bodyHash(sealHeader + sealStamp)
	dispatched := sealHeader + "🚀 dispatched 2026-11-24 — l, codie s, main:abc1234\n\n" + sealStamp + "## signed\n\n✍️ re-signed 2026-11-24 · body 00000000\n"

	stamped := withSignHash(dispatched, bodySignHash(dispatched))

	if state, stored, _ := bodySign(stamped); state != signMatch || stored != sealed {
		t.Errorf("the re-signed body reads %s with %s, want a match on the seal's %s", state, stored, sealed)
	}
	if line, recorded, now := sealDrift("wish: FRM-1 · body "+sealed+"\n", "FRM-1", stamped); recorded != "" {
		t.Errorf("seal drift at line %d: %s against %s, want none", line, recorded, now)
	}
}

// FRM-700 review: the legacy stamp's hash (linear's escapes taken out, nothing normalized) of the text with the dispatch marks out
func TestBodySignReadsTheLegacyHashOfTheStrippedText(t *testing.T) {
	t.Parallel()
	// three newlines at the end, so the normalized form of the stripped text is another hash than the legacy one
	above := sealHeader + "cost \\~5\n\n🚀 dispatched 2026-11-24 — l, codie s\n\n" + sealStamp + "\n"
	legacy := bodyHash(sealHeader + "cost ~5\n\n" + sealStamp + "\n")

	if state, _, _ := bodySign(above + "## signed\n\n✍️ signed · body " + legacy + "\n"); state != signMatch {
		t.Errorf("the legacy hash of the stripped text reads %s, want %s", state, signMatch)
	}
}

// FRM-700 review: a joint heading's one section seals each ticket it names by that ticket's own hash
func TestASectionRecordsEachTicketsOwnHash(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		name, section string
		want          map[string]string
	}{
		{"both hashes on a joint section", "## FRM-1 + FRM-2 — both\n\nwish: FRM-1 · body aaaaaaaa · FRM-2 · body bbbbbbbb\n", map[string]string{"FRM-1": "aaaaaaaa", "FRM-2": "bbbbbbbb"}},
		{"one hash on a joint section", "## FRM-1 + FRM-2 — both\n\nwish: FRM-1 · body aaaaaaaa\n", map[string]string{"FRM-1": "aaaaaaaa", "FRM-2": ""}},
		{"an umbrella's hash on a joint section", "## FRM-1 + FRM-2 — both\n\nwish: FRM-9 · body cccccccc\n", map[string]string{"FRM-1": "", "FRM-2": ""}},
		{"an umbrella's hash on one ticket's section", "\n\n## FRM-1 — one\n\nwish: FRM-9 · body cccccccc\n", map[string]string{"FRM-1": "cccccccc"}},
		{"a wish line naming its lines and a joined ticket", "## FRM-1 — one\n\nwish: FRM-1:W3 W4, FRM-9 joined · FRM-1 · body aaaaaaaa · FRM-9 · body cccccccc\n", map[string]string{"FRM-1": "aaaaaaaa", "FRM-9": "cccccccc"}},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			for id, want := range c.want {
				if _, got := sealRecorded(c.section, id); got != want {
					t.Errorf("%s reads %q, want %q", id, got, want)
				}
			}
		})
	}
}

// an earlier ## signed heading sits in a quote or a fence: every reader and writer of a sign takes the last one
func TestEveryDoorTakesTheSameSignedBlock(t *testing.T) {
	t.Parallel()
	first := "want\n\n~~~\n## signed\n\n✍️ quoted · body 11111111\n~~~\n\n"
	for _, c := range []struct{ name, tail string }{{"the block closes the body", ""}, {"a heading follows", "\n## later\n\n· body 33333333\n"}, {"a run stamp follows", "\n⸻\nrun 4\n"}} {
		body := first + "## signed\n\n✍️ signed · body 22222222\n" + c.tail
		above, block, ok := signedBlock(body)
		if !ok || above != first || !strings.Contains(block, "22222222") || strings.Contains(block, "33333333") {
			t.Errorf("%s: read above %q, block %q", c.name, above, block)
		}
		if got, want := withSignHash(body, "abcdef01"), strings.Replace(body, "22222222", "abcdef01", 1); got != want {
			t.Errorf("%s: the hash went to\n%s", c.name, got)
		}
		if got, want := withSignLine(body, "🚀 sent"), strings.Replace(body, "22222222\n", "22222222\n🚀 sent\n", 1); got != want {
			t.Errorf("%s: the line went to\n%s", c.name, got)
		}
	}
}

package main

import (
	"fmt"
	"strings"
	"testing"
	"time"
)

// a log grown as x grows it, with no file: each text by whom it was made
func logOf(texts ...string) (log textLog) {
	for i, text := range texts {
		by, words, _ := strings.Cut(text, ":")
		session := map[string]string{"me": setterName(), "he": ""}[by]
		if i > 0 {
			log.Turns = log.turnsAfter(words, words, lineOwner{session, time.Now()})
		}
		log.Text, log.UpdatedAt = words, "2026-12-24T01:00:00.000Z"
	}
	return log
}

func TestAWriteNamesWhatItTurnedBack(t *testing.T) {
	t.Parallel()
	const nine, friday = "* call the school on Monday at nine", "* call the school on Friday at nine"
	for _, c := range []struct {
		name  string
		texts []string
		sent  string
		want  string
	}{
		{"his word goes back", []string{"me:one\n" + nine, "he:one\n" + friday}, "one\n" + nine, "[{reworded " + friday + " " + nine + "}]"},
		{"and another of mine with it", []string{"me:one\n" + nine, "he:one\n" + friday}, "one\n* call the school on Monday at ten", "[{reworded " + friday + " * call the school on Monday at ten}]"},
		{"his word kept, mine beside it", []string{"me:one\n" + nine, "he:one\n" + friday}, "one\n* call the school on Friday at ten", "[]"},
		{"a third word", []string{"me:one\n" + nine, "he:one\n" + friday}, "one\n* call the school on Sunday at nine", "[]"},
		{"both words", []string{"me:one\n" + nine, "he:one\n" + friday}, "one\n* call the school on Friday, not on Monday, at nine", "[]"},
		{"a short line", []string{"me:one\ncall mum\ntwo", "he:one\ncall dad\ntwo"}, "one\ncall mum\ntwo", "[{reworded call dad call mum}]"},
		{"over a wording of mine", []string{"me:one\n" + nine, "he:one\n" + friday, "me:one\n* call the school on Friday at ten"}, "one\n* call the school on Monday at ten", "[{reworded " + friday + " * call the school on Monday at ten}]"},
		{"he reworded twice, the first comes back", []string{"me:one\n" + nine, "he:one\n" + friday, "he:one\n* call the school on Sunday at nine"}, "one\n" + nine, "[{reworded * call the school on Sunday at nine " + nine + "}]"},
		{"he reworded twice, the second comes back", []string{"me:one\n" + nine, "he:one\n" + friday, "he:one\n* call the school on Sunday at nine"}, "one\n" + friday, "[{reworded * call the school on Sunday at nine " + friday + "}]"},
		{"he only added words", []string{"me:one\n" + nine, "he:one\n" + nine + " sharp"}, "one\n" + nine, "[{reworded " + nine + " sharp " + nine + "}]"},
		{"he wrote it anew", []string{"me:one\n" + nine + "\ntwo", "he:one\nask his teacher by mail instead\ntwo"}, "one\n" + nine + "\ntwo", "[{deleted  " + nine + "}]"},
		{"my own rewording back", []string{"he:one\n" + nine, "me:one\n" + friday}, "one\n" + nine, "[]"},
		{"named once", []string{"me:one\n" + nine, "he:one\n" + friday, "me:one\n" + nine}, "one\n" + nine, "[]"},
		{"once, by the write before", []string{"me:one\n" + nine, "he:one\n" + friday, "me:one\n* call the school on Monday at ten"}, "one\n" + nine, "[]"},
		{"a line he deleted", []string{"me:one\n" + nine + "\ntwo", "he:one\ntwo"}, "one\n" + nine + "\ntwo", "[{deleted  " + nine + "}]"},
		{"one he reworded, then deleted", []string{"me:one\n" + nine + "\ntwo", "he:one\n" + friday + "\ntwo", "he:one\ntwo"}, "one\n" + nine + "\ntwo", "[{deleted  " + nine + "}]"},
		{"deleted, back already", []string{"me:one\n" + nine + "\ntwo", "he:one\ntwo", "me:one\n" + nine + "\ntwo", "me:one\ntwo"}, "one\n" + nine + "\ntwo", "[]"},
		{"a line he moved", []string{"me:one\n" + nine + "\ntwo", "he:one\ntwo\n" + nine}, "one\n" + nine + "\ntwo", "[]"},
		{"the list starts where he says", []string{"me:one\n\n1. a\n2. b", "he:one\n\n4. a\n5. b"}, "one\n\n1. a\n2. b", "[{number 4. a 1. a}]"},
		{"a number his new item moved", []string{"me:one\n\n1. a\n2. b", "he:one\n\n1. new\n2. a\n3. b"}, "one\n\n1. a\n2. b", "[]"},
		{"a break he put in", []string{"me:one line\nand two", "he:one line\n\nand two"}, "one line\nand two", "[{break one line\n\nand two one line\nand two}]"},
		{"a break he took out", []string{"me:one line\n\nand two", "he:one line\nand two"}, "one line\n\nand two", "[{break one line\nand two one line\n\nand two}]"},
		{"a paragraph he split", []string{"me:one\n\nit rains. we stay in", "he:one\n\nit rains.\n\nwe stay in"}, "one\n\nit rains. we stay in", "[{split it rains.\n\nwe stay in it rains. we stay in}]"},
		{"two he joined", []string{"me:one\n\nit rains.\n\nwe stay in", "he:one\n\nit rains. we stay in"}, "one\n\nit rains.\n\nwe stay in", "[{split it rains. we stay in it rains.\n\nwe stay in}]"},
	} {
		if said := fmt.Sprint(logOf(c.texts...).turnedBack(strings.SplitN(c.texts[len(c.texts)-1], ":", 2)[1], c.sent)); said != c.want {
			t.Errorf("%s: %q, want %q", c.name, said, c.want)
		}
	}
}

// what linear's own save makes of a list or a blank line is nobody's change, a word it shows changed there is somebody's
func TestLinearsOwnSaveIsNobodysChange(t *testing.T) {
	t.Parallel()
	const sent = "one\n\n1. a\n1. b\n\nshut the door\nand sleep"
	for _, c := range []struct{ name, saved, again, want string }{
		{"numbered in order", "one\n\n1. a\n2. b\n\nshut the door\nand sleep", sent, "[]"},
		{"a blank line put in", "one\n\n1. a\n1. b\n\nshut the door\n\nand sleep", sent, "[]"},
		{"a word typed before the read", "one\n\n1. a\n1. b\n\nshut the window\nand sleep", sent, "[{reworded shut the window shut the door}]"},
		{"a number out of order", "one\n\n1. a\n7. b\n\nshut the door\nand sleep", sent, "[{number 7. b 1. b}]"},
	} {
		log := logOf("he:one")
		log.Turns = log.turnsAfter(sent, c.saved, lineOwner{setterName(), time.Now()})
		log.Text = c.saved
		if said := fmt.Sprint(log.turnedBack(c.saved, c.again)); said != c.want {
			t.Errorf("%s: %s, want %s", c.name, said, c.want)
		}
	}
}

// beside TestASetThatDropsSomebodyElsesLinesNamesThem: his word goes back by each door that takes a text from outside, named once
func TestEachDoorNamesTheWordItTurnedBack(t *testing.T) {
	t.Parallel()
	const monday, friday = "one\n* call the school on Monday at nine", "one\n* call the school on Friday at nine"
	for name, writes := range map[string]func(w pullWorld) map[string]any{
		"body --set": func(w pullWorld) map[string]any {
			write(t, w.cache(), monday)
			return w.must("--set", w.cache())
		},
		"patch-md": func(w pullWorld) map[string]any {
			old := w.at("old.md")
			write(t, old, "* call the school on Friday at nine\n")
			envelope, code := w.patch("* call the school on Monday at nine", "change-line", "FRM-1", "--from-file", old)
			if code != 0 {
				t.Fatalf("%d %v", code, envelope)
			}
			return envelope
		},
	} {
		w := newPullWorld(t, monday)
		w.must()
		w.move(friday)
		w.must()

		data, _ := writes(w)["data"].(map[string]any)

		said, _ := data["turnedBack"].([]any)
		if len(said) != 1 || w.body() != monday {
			t.Fatalf("%s: linear holds %q, the answer names %v", name, w.body(), said)
		}
		line, _ := said[0].(map[string]any)
		if line["his"] != strings.TrimPrefix(friday, "one\n") || line["written"] != strings.TrimPrefix(monday, "one\n") || !strings.HasPrefix(fmt.Sprint(data["putBack"]), "x linear body FRM-1") {
			t.Errorf("%s: %v, %v", name, line, data["putBack"])
		}
		if kept := fmt.Sprint(data["replaced"]); read(t, kept) != friday {
			t.Errorf("%s: %s holds %q, want his text", name, kept, read(t, kept))
		}
		w.must()
		write(t, w.cache(), monday+"\nmy line")
		if again, _ := w.must("--set", w.cache())["data"].(map[string]any); again["turnedBack"] != nil {
			t.Errorf("%s: named again, %v", name, again["turnedBack"])
		}
	}
}

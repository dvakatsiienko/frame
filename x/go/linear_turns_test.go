package main

import (
	"fmt"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// a log grown as x grows it, with no file: each text by whom it was made
func logOf(texts ...string) (log turnLog) {
	for i, text := range texts {
		by, words, _ := strings.Cut(text, ":")
		session := map[string]string{"me": setterName(), "he": "", "she": "another"}[by]
		if i > 0 {
			log.Turns = log.turnsAfter(words, words, lineOwner{session, time.Now()})
		}
		log.Text = words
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
		{"his word goes back", []string{"me:one\n" + nine, "he:one\n" + friday}, "one\n" + nine, "[{reworded somebody " + friday + " " + nine + "}]"},
		{"and another of mine with it", []string{"me:one\n" + nine, "he:one\n" + friday}, "one\n* call the school on Monday at ten", "[{reworded somebody " + friday + " * call the school on Monday at ten}]"},
		{"his word kept, mine beside it", []string{"me:one\n" + nine, "he:one\n" + friday}, "one\n* call the school on Friday at ten", "[]"},
		{"a third word", []string{"me:one\n" + nine, "he:one\n" + friday}, "one\n* call the school on Sunday at nine", "[]"},
		{"both words", []string{"me:one\n" + nine, "he:one\n" + friday}, "one\n* call the school on Friday, not on Monday, at nine", "[]"},
		{"a short line", []string{"me:one\ncall mum\ntwo", "he:one\ncall dad\ntwo"}, "one\ncall mum\ntwo", "[{reworded somebody call dad call mum}]"},
		{"over a wording of mine", []string{"me:one\n" + nine, "he:one\n" + friday, "me:one\n* call the school on Friday at ten"}, "one\n* call the school on Monday at ten", "[{reworded somebody " + friday + " * call the school on Monday at ten}]"},
		{"he reworded twice, the first comes back", []string{"me:one\n" + nine, "he:one\n" + friday, "he:one\n* call the school on Sunday at nine"}, "one\n" + nine, "[{reworded somebody * call the school on Sunday at nine " + nine + "}]"},
		{"he reworded twice, the second comes back", []string{"me:one\n" + nine, "he:one\n" + friday, "he:one\n* call the school on Sunday at nine"}, "one\n" + friday, "[{reworded somebody * call the school on Sunday at nine " + friday + "}]"},
		{"he reworded twice, the first comes back with a word of mine", []string{"me:one\n" + nine, "he:one\n" + friday, "he:one\n* call the school on Sunday at nine"}, "one\n* call the school on Monday at ten", "[{reworded somebody * call the school on Sunday at nine * call the school on Monday at ten}]"},
		{"he only added words", []string{"me:one\n" + nine, "he:one\n" + nine + " sharp"}, "one\n" + nine, "[{reworded somebody " + nine + " sharp " + nine + "}]"},
		{"he wrote it anew", []string{"me:one\n" + nine + "\ntwo", "he:one\nask his teacher by mail instead\ntwo"}, "one\n" + nine + "\ntwo", "[{deleted somebody  " + nine + "}]"},
		{"my own rewording back", []string{"he:one\n" + nine, "me:one\n" + friday}, "one\n" + nine, "[]"},
		{"named once", []string{"me:one\n" + nine, "he:one\n" + friday, "me:one\n" + nine}, "one\n" + nine, "[]"},
		{"once, by the write before", []string{"me:one\n" + nine, "he:one\n" + friday, "me:one\n* call the school on Monday at ten"}, "one\n" + nine, "[]"},
		{"a line he deleted", []string{"me:one\n" + nine + "\ntwo", "he:one\ntwo"}, "one\n" + nine + "\ntwo", "[{deleted somebody  " + nine + "}]"},
		{"one he reworded, then deleted", []string{"me:one\n" + nine + "\ntwo", "he:one\n" + friday + "\ntwo", "he:one\ntwo"}, "one\n" + nine + "\ntwo", "[{deleted somebody  " + nine + "}]"},
		{"deleted, back already", []string{"me:one\n" + nine + "\ntwo", "he:one\ntwo", "me:one\n" + nine + "\ntwo", "me:one\ntwo"}, "one\n" + nine + "\ntwo", "[]"},
		{"deleted, back already, then reworded by me", []string{"me:one\n" + nine + "\ntwo", "he:one\ntwo", "me:one\n" + nine + "\ntwo", "me:one\n" + friday + "\ntwo"}, "one\n" + nine + "\ntwo", "[]"},
		{"a short line he reworded, then deleted", []string{"me:one\ncall mum\ntwo", "he:one\ncall dad\ntwo", "he:one\ntwo"}, "one\ncall mum\ntwo", "[{deleted somebody  call mum}]"},
		{"a line he moved", []string{"me:one\n" + nine + "\ntwo", "he:one\ntwo\n" + nine}, "one\n" + nine + "\ntwo", "[]"},
		{"the list starts where he says", []string{"me:one\n\n1. a\n2. b", "he:one\n\n4. a\n5. b"}, "one\n\n1. a\n2. b", "[{number somebody 4. a 1. a}]"},
		{"a number his new item moved", []string{"me:one\n\n1. a\n2. b", "he:one\n\n1. new\n2. a\n3. b"}, "one\n\n1. a\n2. b", "[]"},
		{"a break he put in", []string{"me:one line\nand two", "he:one line\n\nand two"}, "one line\nand two", "[{break somebody one line\n\nand two one line\nand two}]"},
		{"a break he took out", []string{"me:one line\n\nand two", "he:one line\nand two"}, "one line\n\nand two", "[{break somebody one line\nand two one line\n\nand two}]"},
		{"a paragraph he split", []string{"me:one\n\nit rains. we stay in", "he:one\n\nit rains.\n\nwe stay in"}, "one\n\nit rains. we stay in", "[{split somebody it rains.\n\nwe stay in it rains. we stay in}]"},
		{"two he joined", []string{"me:one\n\nit rains.\n\nwe stay in", "he:one\n\nit rains. we stay in"}, "one\n\nit rains.\n\nwe stay in", "[{split somebody it rains. we stay in it rains.\n\nwe stay in}]"},
		{"he only took a word out", []string{"me:one\n* do not ship it on Friday", "he:one\n* do ship it on Friday"}, "one\n* do not ship it on Monday", "[{reworded somebody * do ship it on Friday * do not ship it on Monday}]"},
		{"his word goes back beside others", []string{"me:one\n" + nine, "he:one\n" + friday}, "one\n* call the school next Monday around nine", "[{reworded somebody " + friday + " * call the school next Monday around nine}]"},
		{"a comma at the word", []string{"me:one\n" + nine, "he:one\n" + friday}, "one\n* call the school on Monday, at ten", "[{reworded somebody " + friday + " * call the school on Monday, at ten}]"},
		{"a short word elsewhere", []string{"me:one\n* go to the shop by car", "he:one\n* go to the shop by bus"}, "one\n* go to the shop, a car waits", "[]"},
		{"a line he deleted, one like it since", []string{"me:one\n" + nine + "\ntwo", "he:one\ntwo", "me:one\ntwo\n* call the school on Monday about the trip"}, "one\n" + nine + "\ntwo\n* call the school on Monday about the trip", "[{deleted somebody  " + nine + "}]"},
		{"a line he deleted, over one like it", []string{"me:one\n" + nine + "\n" + friday, "he:one\n" + friday}, "one\n" + nine, "[{deleted somebody  " + nine + "}]"},
		{"a new line about the same thing", []string{"me:one\n" + nine + "\ntwo", "he:one\ntwo"}, "one\n* call the school about the trip on Monday morning\ntwo", "[]"},
		{"a split undone, a word of it mine", []string{"me:one\n\nit rains. we stay in", "he:one\n\nit rains.\n\nwe stay in"}, "one\n\nit rains. we stay home", "[{split somebody it rains.\n\nwe stay in it rains. we stay home}]"},
		{"a join undone, a word of it mine", []string{"me:one\n\nit rains.\n\nwe stay in", "he:one\n\nit rains. we stay in"}, "one\n\nit rains.\n\nwe stay home", "[{split somebody it rains. we stay in it rains.\n\nwe stay home}]"},
		{"a line he joined gone, two others in its place", []string{"me:one\n\nit rains.\n\nwe stay in", "he:one\n\nit rains. we stay in"}, "one\n\nbuy the milk\n\ncall mum", "[]"},
		{"both halves reworded", []string{"me:one\n\nit rains. we stay in", "he:one\n\nit rains.\n\nwe stay in"}, "one\n\nit rains hard.\n\nwe stay home", "[]"},
		{"a number, the first item new", []string{"me:one\n\n1. a\n2. b", "he:one\n\n4. a\n5. b"}, "one\n\n1. first\n2. b", "[{number somebody 4. a 1. first}]"},
		{"a paragraph in a list, his number kept", []string{"me:one\n\n1. a\n2. b\n3. c", "he:one\n\n1. a\n2. b\n\nstop\n\n3. c"}, "one\n\n1. a\n2. b\n3. c", "[]"},
		{"two lines he made equal", []string{"me:" + nine + "\n* call the school on Sunday at nine", "he:" + friday + "\n" + friday}, nine + "\n* call the school on Sunday at nine", "[{reworded somebody " + friday + " " + nine + "} {reworded somebody " + friday + " * call the school on Sunday at nine}]"},
		{"a split undone, a half he reworded since", []string{"me:one\n\nit rains. we stay in", "he:one\n\nit rains.\n\nwe stay in", "he:one\n\nit rains.\n\nwe stay home"}, "one\n\nit rains. we stay in", "[{split somebody it rains.\n\nwe stay home it rains. we stay in}]"},
		{"a split undone, a half he wrote anew since", []string{"me:one\n\nit rains. we stay in", "he:one\n\nit rains.\n\nwe stay in", "he:one\n\nit rains.\n\nwe go out"}, "one\n\nit rains. we go out", "[{split somebody it rains.\n\nwe go out it rains. we go out}]"},
		{"two lists he moved alike", []string{"me:1. a\n2. b\n\nstop\n\n1. c\n2. d", "he:4. a\n5. b\n\nstop\n\n4. c\n5. d"}, "1. a\n2. b\n\nstop\n\n1. c\n2. d", "[{number somebody 4. a 1. a} {number somebody 4. c 1. c}]"},
		{"the first number mine, the next his", []string{"me:1. a\n2. b", "me:4. a\n2. b", "he:4. a\n5. b"}, "1. a\n2. b", "[{number somebody 5. b 2. b}]"},
		{"a list he moved, one inside it", []string{"me:1. a\n   1. deep\n2. b", "he:4. a\n   1. deep\n5. b"}, "1. a\n   1. deep\n2. b", "[{number somebody 4. a 1. a}]"},
		{"a number, the paragraph above it gone", []string{"me:1. a\n2. b\n\nstop\n\n3. c", "he:1. a\n2. b\n\nstop\n\n5. c"}, "1. a\n2. b\n3. c", "[{number somebody 5. c 3. c}]"},
		{"a number on a line I reword", []string{"me:1. a\n2. go to the shop today", "he:1. a\n7. go to the shop today"}, "1. a\n2. go to the shop now", "[{number somebody 7. go to the shop today 2. go to the shop now}]"},
		{"a number, the line reworded since", []string{"me:1. a\n2. go to the shop today", "he:1. a\n7. go to the shop today", "me:1. a\n7. go to the shop now"}, "1. a\n2. go to the shop now", "[{number somebody 7. go to the shop now 2. go to the shop now}]"},
		{"a break under a line I reword", []string{"me:go to the shop today\nand two", "he:go to the shop today\n\nand two"}, "go to the shop now\nand two", "[{break somebody go to the shop today\n\nand two go to the shop now\nand two}]"},
		{"another session's word kept, his gone", []string{"me:one\n" + nine, "he:one\n" + friday, "she:one\n* call the school on Friday at ten"}, "one\n* call the school on Monday at ten", "[{reworded somebody " + friday + " * call the school on Monday at ten}]"},
		{"his item, reworded by me since", []string{"me:1. a\n2. call the school on Monday at nine", "he:1. a\n2. call the school on Friday at nine", "me:1. a\n2. call the school on Friday at ten"}, "1. a\n2. call the school on Monday at ten", "[{reworded somebody 2. call the school on Friday at nine 2. call the school on Monday at ten}]"},
		{"a line like his deleted one, of another id", []string{"me:one\n* FRM-12 waits on the review of dima\ntwo", "he:one\ntwo"}, "one\n* FRM-15 waits on the review of dima\ntwo", "[]"},
		{"nearly his deleted line, over one like it", []string{"me:one\n" + nine + "\n" + friday, "he:one\n" + friday}, "one\n* call the school on Monday at ten", "[{deleted somebody  * call the school on Monday at ten}]"},
		{"a box he ticked", []string{"me:one\n* [ ] buy the milk today", "he:one\n* [x] buy the milk today"}, "one\n* [ ] buy the milk tomorrow", "[{reworded somebody * [x] buy the milk today * [ ] buy the milk tomorrow}]"},
		{"a box he ticked, the line mine", []string{"me:one\n* [ ] buy the milk today", "he:one\n* [x] buy the milk today"}, "one\n* [x] buy the milk tomorrow", "[]"},
		{"a rule he deleted, one of mine", []string{"me:one\n\n---\n\ntwo", "he:one\n\ntwo"}, "one\n\ntwo\n\n---\n\nthree", "[]"},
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
		{"a word typed before the read", "one\n\n1. a\n1. b\n\nshut the window\nand sleep", sent, "[{reworded somebody shut the window shut the door}]"},
		{"a number out of order", "one\n\n1. a\n7. b\n\nshut the door\nand sleep", sent, "[{number somebody 7. b 1. b}]"},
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

// a lane tree's older x writes the text log and knows no turns: what it noted is still somebody's change, and the turns stay
func TestTurnsOutliveAnOlderX(t *testing.T) {
	// serial: t.Setenv moves the state dir and the session of this process
	t.Setenv("X_STATE", t.TempDir())
	t.Setenv("CLAUDE_CODE_SESSION_ID", "s")
	note := func(at, text, session string) {
		t.Helper()
		if err := noteText("FRM-1", "2026-12-24T01:0"+at+":00.000Z", text, session); err != nil {
			t.Fatal(err)
		}
	}
	note("0", "one\ncall mum\nbuy milk", "s")
	note("1", "one\ncall dad\nbuy milk", "")
	write(t, changesPath("FRM-1"), `{"text":"one\ncall dad\nbuy tea","updatedAt":"2026-12-24T01:02:00.000Z"}`)
	note("3", "one\ncall dad\nbuy tea\nmine", "s")

	log, err := readTurnLog("FRM-1")

	if err != nil || log == nil {
		t.Fatal(log, err)
	}
	const want = "[{reworded somebody call dad call mum} {reworded somebody buy tea buy milk}]"
	if said := fmt.Sprint(log.turnedBack(log.Text, "one\ncall mum\nbuy milk\nmine")); said != want {
		t.Errorf("%s, want %s", said, want)
	}
}

// after a /clear a thread's own older words are another session's, and a torn file says it was not looked at
func TestAWriteSaysWhoseWordsOrThatItCouldNotLook(t *testing.T) {
	t.Parallel()
	w := newPullWorld(t, "one\ncall mum\ntwo")
	w.must()
	turns := filepath.Join(w.state, "linear", "turns", "FRM-1.json")
	write(t, turns, `{"text":"one\ncall mum\ntwo","turns":[{"at":"`+time.Now().Format(time.RFC3339)+`","session":"older","kind":"reworded","was":["call dad"],"now":["call mum"]}]}`)
	write(t, w.cache(), "one\ncall dad\ntwo")
	data, _ := w.must("--set", w.cache())["data"].(map[string]any)
	if said := fmt.Sprint(data["turnedBack"]); said != "[map[by:another session his:call mum kind:reworded written:call dad]]" {
		t.Errorf("the answer names %s", said)
	}
	write(t, turns, "torn")
	w.must()
	write(t, w.cache(), "one\ncall mum\ntwo")
	data, _ = w.must("--set", w.cache())["data"].(map[string]any)
	if said := fmt.Sprint(data["turnedBackNotChecked"]); !strings.Contains(said, "does not read") || w.body() != "one\ncall mum\ntwo" {
		t.Errorf("said %s, linear holds %q", said, w.body())
	}
	if log := read(t, turns); !strings.HasPrefix(log, `{"text":"one\ncall mum\ntwo"`) || strings.Contains(log, "unread") {
		t.Errorf("the turns after it: %s", log)
	}
}

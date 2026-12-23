package main

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// FRM-784 exit 5: the link on a lane's card is the app one of its members serves, the pid read off the port
func TestLaneAppLinkTakesOnlyTheAppItsPortServes(t *testing.T) {
	t.Parallel()
	const page = "http://localhost:5180/board"
	for _, c := range []struct {
		name, lane, url, pids string
		code                  int
	}{
		{name: "a member's running app", lane: "cli 8", url: page, pids: "4242"},
		{name: "one server listening on two addresses", lane: "cli 8", url: page, pids: `4242\n4242`},
		{name: "nothing listens yet", lane: "cli 8", url: page, code: 1},
		{name: "two servers on one port", lane: "cli 8", url: page, pids: `4242\n4243`, code: 1},
		{name: "a thread in no lane", url: page, pids: "4242", code: 1},
		{name: "a page of another machine", lane: "cli 8", url: "http://localhost.evil.com:5180", pids: "4242", code: 2},
		{name: "an address of the home network", lane: "cli 8", url: "http://192.168.1.10:5180", pids: "4242", code: 2},
		{name: "no web page", lane: "cli 8", url: "file:///etc/hosts", pids: "4242", code: 2},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			sessions, bin, store := t.TempDir(), t.TempDir(), filepath.Join(t.TempDir(), "threads.json")
			write(t, filepath.Join(sessions, fmt.Sprint(os.Getpid())+".json"), fmt.Sprintf(`{"sessionId":"sid-codie","pid":%d}`, os.Getpid()))
			write(t, store, `{"v":1,"threads":[{"sessionId":"sid-codie","role":"codie","lane":"`+c.lane+`"}]}`)
			write(t, filepath.Join(bin, "lsof"), "#!/bin/sh\n[ -n '"+c.pids+"' ] || exit 1\nprintf '"+c.pids+"\\n'\n")
			env := []string{"X_SESSIONS=" + sessions, "X_THREADS=" + store, "PATH=" + bin + ":" + os.Getenv("PATH")}

			got := xIn(t, t.TempDir(), env, "lane", "app-link", "atelier", c.url)

			if got.code != c.code {
				t.Fatalf("exit %d, want %d:\n%s", got.code, c.code, got.stdout)
			}
			written, _ := os.ReadFile(store)
			if c.code != 0 {
				if strings.Contains(string(written), "app") {
					t.Errorf("a refused link was written:\n%s", written)
				}
				return
			}
			show := xIn(t, t.TempDir(), env, "lane", "show", c.lane)
			if app := fmt.Sprint(show.data["app"]); app != "map[name:atelier pid:4242 port:5180 url:"+page+"]" {
				t.Errorf("the lane's record holds %s:\n%s", app, show.stdout)
			}
		})
	}
}

// a dispatch rewrites a member's record: its app stays on its lane's card and never moves to the next lane's
func TestADispatchKeepsAnAppInItsOwnLane(t *testing.T) {
	// serial: t.Setenv names the store
	for _, c := range []struct {
		lane string
		kept bool
	}{{"", true}, {"cli 8", true}, {"mods 6", false}} {
		store := filepath.Join(t.TempDir(), "threads.json")
		t.Setenv("X_TEST", "1")
		t.Setenv("X_THREADS", store)
		write(t, store, `{"v":1,"threads":[{"sessionId":"sid-codie","role":"codie","lane":"cli 8","app":{"name":"atelier","url":"http://localhost:5180","port":5180,"pid":4242}}]}`)
		if err := writeThreadRecord(thread{SessionID: "sid-codie", Role: "codie", Lane: c.lane, Ticket: "FRM-2"}, time.Now(), false); err != nil {
			t.Fatal(err)
		}
		written, err := readThreadStore(store)
		if err != nil {
			t.Fatal(err)
		}
		if got := written.Threads[0].App != nil; got != c.kept {
			t.Errorf("a dispatch into %q kept the app: %t, want %t", c.lane, got, c.kept)
		}
	}
}

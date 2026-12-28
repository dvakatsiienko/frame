package main

import (
	"cmp"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"
)

func handoffWrite(r *Run, _ []string, flags Flags) (any, error) {
	audience := cmp.Or(flagString(flags, "audience"), "any")
	if !slices.Contains(audiences, audience) {
		return nil, usageFail("unknown audience "+audience+" — "+strings.Join(audiences, ", "), "x handoff write --help")
	}
	if strings.TrimSpace(flagString(flags, "slug")) == "" {
		return nil, usageFail("write needs --slug <topic>", "x handoff write --help")
	}
	body := readStdin()
	if strings.TrimSpace(body) == "" {
		return nil, usageFail("write takes the CST on stdin, and stdin was empty", "x handoff write --help")
	}
	if _, unclosed := shownRows(strings.Split(body, "\n")); unclosed >= 0 {
		return nil, refuseKept(body, fmt.Sprintf("nothing is written: the code fence on line %d is never closed, so no heading below it reads", unclosed+1), "close it there, ", flags)
	}
	body = withOneOfEach(body)
	if missing := missingSections(body); len(missing) > 0 {
		return nil, refuseWithoutSections(body, missing, flags)
	}
	n := name{Audience: audience, Author: flagString(flags, "author"), Lane: flagString(flags, "lane"),
		Shared: flags["shared"] == true, Slug: flagString(flags, "slug"), TS: utcStamp(time.Now())}
	root := storeRoot()

	var replaced *stored
	// the one it was to replace, when another thread took it before this write could
	taken := ""
	if err := r.Step("read", "reading the store", func() (string, error) {
		replaces := flagString(flags, "replaces")
		if replaces == "" {
			return "a new thread", nil
		}
		all, err := listStore(root)
		if err != nil {
			return "", err
		}
		target, err := pickEntry(replaces, all)
		if fail, ok := errors.AsType[*Fail](err); ok {
			return "", usageFail(fail.Msg+"\nnothing was replaced. drop --replaces to write this as a new handoff.", "x handoff list")
		}
		replaced = &target
		n.Shared = n.Shared || target.Shared
		return "replaces " + target.Slug, nil
	}); err != nil {
		return nil, err
	}

	file := buildName(n)
	path := filepath.Join(root, file)
	var joined joinedHandoff
	if err := r.Step("join", "joining what binds and what dima said", func() (string, error) {
		joined = joinHandoff(body, n, file, replaced, time.Now())
		return joined.said(), nil
	}); err != nil {
		return nil, err
	}
	if err := r.Step("write", "writing "+file, func() (string, error) {
		if err := os.MkdirAll(root, 0o700); err != nil {
			return "", &Fail{Msg: err.Error() + " — nothing was written", Next: "x handoff list"}
		}
		if err := landWhole(path, joined.Body); errors.Is(err, fs.ErrExist) {
			return "", &Fail{Msg: file + " is already pending — nothing was written; wait a second and write it again", Next: "x handoff list"}
		} else if err != nil {
			return "", &Fail{Msg: err.Error() + " — nothing was written", Next: "x handoff list"}
		}
		joined.settle(file)
		// the old one goes only once the new one stands: a write that dies in between leaves two, never none
		if replaced != nil {
			_, release, err := takeHandoff(replaced.path)
			defer release()
			if errors.Is(err, fs.ErrNotExist) {
				taken, replaced = replaced.file, nil
				return file + "; another thread took " + taken + " first", nil
			}
			// one that does not open was read by nobody, so it stays
			if err == nil {
				err = discardIfThere(replaced.path)
			}
			if err != nil {
				return "", joined.failBothStand(file, replaced.file, err)
			}
		}
		return file, nil
	}); err != nil {
		return nil, err
	}

	said, answer := writtenAnswer(n, path, replaced, taken, joined)
	r.Done(said, "x handoff list")
	return answer, nil
}

func writtenAnswer(n name, path string, replaced *stored, taken string, joined joinedHandoff) (string, ordered) {
	file := filepath.Base(path)
	var replacedName any
	if replaced != nil {
		replacedName = replaced.file
	}
	said, answer := "written "+file, ordered{{"name", file}, {"path", path}, {"replaced", replacedName}, {"slug", sanitize(n.Slug)}, {"limits", joined.answer()}, {"hisLines", joined.HisLines}}
	if leaving := joined.sayLeaving(file); leaving != "" {
		said += "; " + leaving
		answer = append(answer, kv{"leaving", leaving})
	}
	if taken != "" {
		said += "; it replaced nothing: another thread took " + taken + " first, and may go on from it"
		answer = append(answer, kv{"takenByAnother", taken})
	}
	if len(joined.Unread) > 0 {
		said += "; " + strings.Join(joined.Unread, "; ")
		answer = append(answer, kv{"notRead", joined.Unread})
	}
	return said, answer
}

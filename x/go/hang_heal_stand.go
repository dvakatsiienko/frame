package main

import (
	"cmp"
	"fmt"
	"slices"
	"strings"
	"time"
)

// a lane nobody works on (FRM-792): neither its builder nor its checker, and no reason stands that ends by itself. a member's own
// silence is hang_heal_lane.go's, told once; a lane's is told again every two hours, since the one who can feed it may sleep through one

// one lane whose members all rest, kept between ticks
type laneRest struct {
	Lane string `json:"lane"`
	// when the last of them stopped; a keep-hot ping's turn moves it for nobody
	Since int64 `json:"since"`
	// when it was last told, 0 for never
	ToldAt int64 `json:"toldAt,omitempty"`
	// told as waiting on dima: said once, until somebody works on it again
	OnDima bool `json:"onDima,omitempty"`
}

const (
	laneRestMin   = 20
	laneRepeatMin = 120
	// how long a reason that ends by itself is believed
	parkGraceMin = 20
	ciWaitMin    = 40
	jobWaitMin   = 90
)

// why a resting member may rest: its words, and the time they are believed until; `onDima` ends by his word alone
type restReason struct {
	words  string
	until  int64
	onDima bool
}

// a wait is what the member's last reply said it waits on, or what still runs in its background
func restReasonOf(r hangRow, says threadSays, since int64) (restReason, bool) {
	wait := strings.ToLower(strings.ReplaceAll(says.Wait, "**", ""))
	words := strings.FieldsFunc(wait, func(c rune) bool { return !(c >= 'a' && c <= 'z' || c >= '0' && c <= '9') })
	switch {
	case says.ParkedUntil >= since:
		return restReason{words: "a usage park until " + time.UnixMilli(says.ParkedUntil).Format("15:04"), until: says.ParkedUntil + parkGraceMin*minuteMs}, true
	case slices.Contains(words, "ci"):
		return restReason{words: wait, until: since + ciWaitMin*minuteMs}, true
	case strings.HasPrefix(wait, "waiting on a background run"):
		return restReason{words: wait, until: cmp.Or(says.JobSince, since) + jobWaitMin*minuteMs}, true
	case says.Round != "":
		return restReason{words: "a round out at its checker", until: cmp.Or(says.RoundSince, since) + jobWaitMin*minuteMs}, true
	case slices.Contains(words, "dima"):
		return restReason{words: wait, onDima: true}, true
	}
	return restReason{}, false
}

// the lanes at rest after this tick, each told when it is due; a lane with a row read torn, or a turn too young to be called work,
// stays as it was
func hangTellRests(prev hangStatus, next *hangStatus, f laneFacts, now int64, say func(string, bool, hangRow, string)) {
	var lanes []string
	pairs := map[string][]hangRow{}
	for _, r := range next.Rows {
		if r.Lane == "" || r.State == "crash" || r.Role != "codie" && r.Role != "sixth-sense" {
			continue
		}
		if pairs[r.Lane] == nil {
			lanes = append(lanes, r.Lane)
		}
		pairs[r.Lane] = append(pairs[r.Lane], r)
	}
	for _, lane := range lanes {
		rows := pairs[lane]
		rest := laneRest{Lane: lane}
		i := slices.IndexFunc(prev.Rests, func(l laneRest) bool { return l.Lane == lane })
		if i >= 0 {
			rest = prev.Rests[i]
		}
		if slices.ContainsFunc(rows, func(r hangRow) bool { return r.hasWorked }) {
			continue
		}
		if slices.ContainsFunc(rows, func(r hangRow) bool { return r.isTorn || r.State != "idle" }) {
			if i >= 0 {
				next.Rests = append(next.Rests, rest)
			}
			continue
		}
		last := slices.MaxFunc(rows, func(a, b hangRow) int { return cmp.Compare(a.Since, b.Since) })
		rest.Since = cmp.Or(rest.Since, last.Since)
		if due, words := restDue(rest, rows, f, next.Awake, now); due != nil {
			rest.ToldAt, rest.OnDima = now, due.onDima
			teller := last
			if due.onDima {
				teller.Coordinator = ownerMain
			}
			say("lane-rests", false, teller, fmt.Sprintf("%s: nobody has worked on it for %s, %s", lane, spanOf(now-rest.Since), words))
		}
		next.Rests = append(next.Rests, rest)
	}
}

// what a resting lane tells now, nil for nothing: no reason is young, and it was not told inside the repeat
func restDue(rest laneRest, rows []hangRow, f laneFacts, awake, now int64) (*restReason, string) {
	if now-max(rest.Since, awake) < laneRestMin*minuteMs || rest.ToldAt != 0 && (rest.OnDima || now-rest.ToldAt < laneRepeatMin*minuteMs) {
		return nil, ""
	}
	told := restReason{onDima: true}
	var said []string
	for _, r := range rows {
		reason, ok := restReasonOf(r, f.threads[r.SID], rest.Since)
		if ok && reason.until > now {
			return nil, ""
		}
		if ok {
			said = append(said, r.Name+": "+reason.words)
		}
		told.onDima = told.onDima && (!ok || reason.onDima)
	}
	told.onDima = told.onDima && len(said) > 0
	words := "nothing is queued and no reason is named"
	if len(said) > 0 {
		words = "the reason it named is old: " + strings.Join(said, "; ")
	}
	if told.onDima {
		words = "it waits on dima alone: " + strings.Join(said, "; ")
	}
	if card, ok := cardOf(rows[0], f.cards); ok && !card.isFinished() {
		words += fmt.Sprintf(". «%s» stands on step %d of %d", card.Title, card.Current+1, len(card.Items))
	}
	return &told, words
}

func spanOf(ms int64) string {
	minutes := ms / minuteMs
	if minutes < 60 {
		return fmt.Sprintf("%d min", minutes)
	}
	return fmt.Sprintf("%d h %02d min", minutes/60, minutes%60)
}

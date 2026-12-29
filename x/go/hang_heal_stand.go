package main

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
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
	// `Since` put aside while its lane.md names a rest: whoever reads `since` alone sees no standing lane
	PutAside int64 `json:"putAside,omitempty"`
	// when it was last told, 0 for never
	ToldAt int64 `json:"toldAt,omitempty"`
	// told as waiting on dima: said once, until somebody works on it again
	OnDima bool `json:"onDima,omitempty"`
	// when it was last told so, kept through the work after it: main hears it once a night
	DimaAt int64 `json:"dimaAt,omitempty"`
	// when crow was asked who can feed it, and the event as it was told: main hears it itself when she says nothing
	AskedAt int64  `json:"askedAt,omitempty"`
	Said    string `json:"said,omitempty"`
	// what each member waits on, and the tick that first read it: a short turn that names a new wait makes a young reason
	Waits map[string]laneWait `json:"waits,omitempty"`
}

type laneWait struct {
	Words string `json:"words"`
	At    int64  `json:"at"`
}

const (
	laneRestMin   = 20
	laneRepeatMin = 120
	crowAnswerMin = 10
	dimaNightMin  = 12 * 60
	// how long a reason that ends by itself is believed
	parkGraceMin = 20
	ciWaitMin    = 40
	jobWaitMin   = 90
	// a rest named further ahead is a slip or a line of another year
	restAheadMaxMin = 14 * 24 * 60
)

// why a resting member may rest: its words, and the time they are believed until; `onDima` ends by his word alone
type restReason struct {
	words  string
	until  int64
	onDima bool
}

// whom a wait names, how it is meant left out: «waiting on 🪼 tilde, 🙋‍♂️ dima — his word» names two
func holdersOf(wait string) []string {
	wait, _, _ = strings.Cut(strings.TrimPrefix(wait, "waiting on "), " — ")
	return slices.DeleteFunc(strings.Split(wait, ","), func(h string) bool { return strings.TrimSpace(h) == "" })
}

func holderWords(text string) []string {
	return strings.FieldsFunc(text, func(c rune) bool { return !(c >= 'a' && c <= 'z' || c >= '0' && c <= '9') })
}

func isDima(holder string) bool {
	words := holderWords(holder)
	return len(words) > 0 && words[0] == "dima"
}

// the other half of a pair, by its badge or its name
func isPartner(holder string) bool {
	words := holderWords(holder)
	return strings.ContainsAny(holder, "🔧🔎") || slices.Contains(words, "codie") || slices.Contains(words, "sense")
}

// is every holder of that kind, and is there one
func holdsOnly(wait string, is func(string) bool) bool {
	holders := holdersOf(wait)
	return len(holders) > 0 && !slices.ContainsFunc(holders, func(h string) bool { return !is(h) })
}

// a wait is what the member's last reply said it waits on, or what still runs in its background. of the reasons that end by
// themselves the one that stands longest counts; dima's comes once none is young; a wait no rule reads comes back with its words
// alone. `waitSince` is when that wait was first read
func restReasonOf(says threadSays, since, waitSince, now int64) (restReason, bool) {
	wait := strings.ToLower(strings.ReplaceAll(says.Wait, "**", ""))
	var ends []restReason
	if says.ParkedUntil >= since {
		ends = append(ends, restReason{words: "a usage park until " + time.UnixMilli(says.ParkedUntil).Format("15:04"), until: says.ParkedUntil + parkGraceMin*minuteMs})
	}
	if says.JobSince > 0 || strings.HasPrefix(wait, "waiting on a background run") {
		ends = append(ends, restReason{words: cmp.Or(wait, "a job of its own"), until: cmp.Or(says.JobSince, waitSince) + jobWaitMin*minuteMs})
	}
	if slices.ContainsFunc(holdersOf(wait), func(h string) bool { return slices.Contains(holderWords(h), "ci") }) {
		ends = append(ends, restReason{words: wait, until: waitSince + ciWaitMin*minuteMs})
	}
	if says.Round != "" {
		ends = append(ends, restReason{words: "a round out at its checker", until: cmp.Or(says.RoundSince, waitSince) + jobWaitMin*minuteMs})
	}
	last := restReason{}
	if len(ends) > 0 {
		last = slices.MaxFunc(ends, func(a, b restReason) int { return cmp.Compare(a.until, b.until) })
	}
	switch {
	case last.until > now:
		return last, true
	case holdsOnly(wait, isDima):
		return restReason{words: wait, onDima: true}, true
	case len(ends) > 0:
		return last, true
	}
	return restReason{words: wait}, false
}

var (
	restLine = regexp.MustCompile("(?im)^[^\\pL\n~]*rests until[*_`]*:(.*)$")
	restTime = regexp.MustCompile(`(?i)\b(\d{1,2} (?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)),? (\d{1,2}:\d{2})\b`)
)

// a lane with no file, or one that does not read, names no reason
func readLaneFile(lane string) string {
	raw, _ := os.ReadFile(filepath.Join(stateDir(), "lanes", lane, "lane.md"))
	return string(raw)
}

// the lane's own reason, a `rests until: 29 Dec 06:30, <what>` in its lane.md, the last such line: whether it names a time still
// ahead, else why it counts for nothing. an hour with no day is no time: it would be ahead again every morning
func laneFileRest(body string, now int64) (isAhead bool, why string) {
	lines := restLine.FindAllStringSubmatch(body, -1)
	if len(lines) == 0 {
		return false, ""
	}
	until, ok := restTimeIn(lines[len(lines)-1][1], now)
	switch {
	case !ok:
		return false, "its lane.md names no day and hour after «rests until:», like 29 Dec 06:30"
	case until <= now:
		return false, "the time its lane.md rests until is past"
	case until-now > restAheadMaxMin*minuteMs:
		return false, "the time its lane.md rests until is over 14 days ahead, too far to believe"
	}
	return true, ""
}

// the first day and hour named, in the year that puts it nearest to now
func restTimeIn(text string, now int64) (int64, bool) {
	named := restTime.FindStringSubmatch(text)
	if named == nil {
		return 0, false
	}
	var years []int64
	for _, step := range []int{-1, 0, 1} {
		year := time.UnixMilli(now).Year() + step
		if at, err := time.ParseInLocation("2 Jan 2006 15:04", fmt.Sprintf("%s %d %s", named[1], year, named[2]), time.Local); err == nil {
			years = append(years, at.UnixMilli())
		}
	}
	if len(years) == 0 {
		return 0, false
	}
	return slices.MinFunc(years, func(a, b int64) int { return cmp.Compare(max(a-now, now-a), max(b-now, now-b)) }), true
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
			if rest.DimaAt != 0 && now-rest.DimaAt < dimaNightMin*minuteMs {
				next.Rests = append(next.Rests, laneRest{Lane: lane, DimaAt: rest.DimaAt})
			}
			continue
		}
		if slices.ContainsFunc(rows, func(r hangRow) bool { return r.isTorn || r.State != "idle" }) {
			if i >= 0 {
				next.Rests = append(next.Rests, rest)
			}
			continue
		}
		last := slices.MaxFunc(rows, func(a, b hangRow) int { return cmp.Compare(a.Since, b.Since) })
		rest.Since, rest.PutAside = cmp.Or(rest.Since, rest.PutAside, last.Since), 0
		waits := map[string]laneWait{}
		for _, r := range rows {
			said := f.threads[r.SID]
			words := said.Wait + "|" + said.Round
			if waits[r.SID] = rest.Waits[r.SID]; waits[r.SID].Words != words {
				waits[r.SID] = laneWait{Words: words, At: now}
			}
		}
		rest.Waits = waits
		isAhead, why := false, ""
		if f.laneFile != nil {
			isAhead, why = laneFileRest(f.laneFile(lane), now)
		}
		if isAhead {
			// crow's silence is no news once whoever runs the lane has answered in its file
			rest.AskedAt, rest.Said = 0, ""
			rest.Since, rest.PutAside = 0, rest.Since
			next.Rests = append(next.Rests, rest)
			continue
		}
		if rest.AskedAt != 0 && now-max(rest.AskedAt, next.Awake) >= crowAnswerMin*minuteMs {
			if hangTo(last) != ownerMain && crowSpokeAt(next.Rows, f) <= rest.AskedAt {
				teller := last
				teller.Coordinator = ownerMain
				say("lane-rests", false, teller, fmt.Sprintf("%s. no word of crow's in %d min", rest.Said, crowAnswerMin))
			}
			rest.AskedAt, rest.Said = 0, ""
		}
		if due, words := restDue(rest, rows, f, next.Awake, now); due != nil {
			rest.ToldAt, rest.OnDima = now, due.onDima
			teller := last
			if due.onDima {
				rest.DimaAt = now
				teller.Coordinator = ownerMain
			}
			text := fmt.Sprintf("%s: nobody has worked on it for %s, %s", lane, spanOf(now-rest.Since), words)
			if why != "" {
				text += ". " + why
			}
			if !due.onDima && next.Deliver && f.wakeCrow != nil {
				if why := f.wakeCrow(lane, hangTo(teller), text); why != "" {
					text += ". crow was not asked: " + why
				} else {
					text += ". crow is asked who can feed it"
				}
				rest.AskedAt, rest.Said = now, text
			}
			say("lane-rests", false, teller, text)
		}
		next.Rests = append(next.Rests, rest)
	}
}

// when crow last reached main; the ledger holds no text, so any word of hers counts
func crowSpokeAt(rows []hangRow, f laneFacts) int64 {
	at := int64(0)
	for _, r := range rows {
		if r.Role == "coordinator" {
			at = max(at, f.spokeTo[r.SID][speakerCrow])
		}
	}
	return at
}

// a try never reaches the live crow: under X_TEST the script runs only from a fixture's own frame
func wakeCrowOf(lane, coordinator, event string) string {
	if os.Getenv("X_TEST") != "" && os.Getenv("X_FRAME_ROOT") == "" {
		return "a test asks nobody"
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	script := filepath.Join(frameRoot(), "home/.claude/plugin-x/skills/crew-adviser/scripts/wake-lane.ts")
	cmd := exec.CommandContext(ctx, "bun", script, "--lane", lane, "--coordinator", coordinator, "--event", event)
	cmd.WaitDelay = time.Second
	out, err := cmd.CombinedOutput()
	if err == nil || errors.Is(err, exec.ErrWaitDelay) {
		return ""
	}
	if ctx.Err() != nil {
		return "her wake did not answer in 10 s"
	}
	lines := strings.Split(strings.TrimSpace(string(out)), "\n")
	return cmp.Or(strings.TrimSpace(lines[len(lines)-1]), err.Error())
}

// what a resting lane tells now, nil for nothing: no reason is young, and it was not told inside the repeat
func restDue(rest laneRest, rows []hangRow, f laneFacts, awake, now int64) (*restReason, string) {
	if now-max(rest.Since, awake) < laneRestMin*minuteMs || rest.ToldAt != 0 && !rest.OnDima && now-rest.ToldAt < laneRepeatMin*minuteMs {
		return nil, ""
	}
	told := restReason{onDima: true}
	var said, unread []string
	for _, r := range rows {
		reason, ok := restReasonOf(f.threads[r.SID], rest.Since, rest.Waits[r.SID].At, now)
		if ok && reason.until > now {
			return nil, ""
		}
		if ok {
			said = append(said, r.Name+": "+reason.words)
		} else if reason.words != "" {
			unread = append(unread, r.Name+": "+reason.words)
		}
		told.onDima = told.onDima && (reason.onDima || !ok && (reason.words == "" || holdsOnly(reason.words, isPartner)))
	}
	told.onDima = told.onDima && len(said) > 0
	if told.onDima && rest.DimaAt != 0 && now-rest.DimaAt < dimaNightMin*minuteMs {
		return nil, ""
	}
	if told.onDima && rest.OnDima || rest.OnDima && now-rest.ToldAt < laneRepeatMin*minuteMs {
		return nil, ""
	}
	words := "nothing is queued and no reason is named"
	if len(unread) > 0 {
		words = "it names a wait with no end: " + strings.Join(unread, "; ")
	}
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

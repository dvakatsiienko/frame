package main

import (
	"cmp"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"time"
)

// the lane rules (FRM-750): a member that parked, fell silent inside a turn, or whose ping never reached its clio, read
// from the shelf. one waiting line an episode: every reason a member stands on is told, or counted as told, together

// a glide card as `lanes.json` keeps it: open while it has no end and steps past its current one
type laneCard struct {
	ID        string            `json:"id"`
	Title     string            `json:"title"`
	EndedAt   int64             `json:"endedAt"`
	Current   int               `json:"current"`
	Items     []json.RawMessage `json:"items"`
	Members   map[string]string `json:"members"`
	LinkedIDs map[string]string `json:"linkedIds"`
}

func (c laneCard) isFinished() bool { return c.Current >= len(c.Items) }

// one line of x-mod-stash's quiet log: a tagged ping to a clio, passed on or held, and later flushed into her turn
type quietLogLine struct {
	At   int64  `json:"at"`
	From string `json:"from"`
	SID  string `json:"sid"`
	// the clio whose thread wrote the line, its owner label
	To      string `json:"to"`
	Tag     string `json:"tag"`
	Verdict string `json:"verdict"`
	// a [done] whose chunk went to a review or a merge: its next move is someone else's
	HandedOver bool `json:"handedOver"`
	// a held line that waits on her act; a held line without it rides her next turn, however late
	NeedsHer bool `json:"needsHer"`
	// on a push-failed line, when the ping it names was held
	HeldAt int64 `json:"heldAt"`
}

// what the lane rules read beside the threads themselves
type laneFacts struct {
	cards []laneCard
	quiet []quietLogLine
	// what each thread says of itself, by session id
	threads map[string]threadSays
	// when each coordinator, by its owner label, and crow last reached a thread, by the thread's session id
	spokeTo map[string]map[string]int64
	// when `thread:stop` was told to end each thread, by session id
	stopped map[string]int64
	// asks crow who can feed a lane that stands: "" once she is woken, else why she was not; nil asks nobody
	wakeCrow func(lane, coordinator, event string) string
	// a lane's own file, `lane.md`, whole; nil reads none
	laneFile func(lane string) string
}

// a thread's own file for herdr (`herdr-state/<sid>.json`): what it waits on, and the sixth sense whose answer its last
// round waits for
type threadSays struct {
	Wait  string `json:"wait"`
	Round string `json:"round"`
	// when the park its coordinator called ends
	ParkedUntil int64 `json:"parkedUntil"`
	// when the youngest job still running in its background began, and when its round went out; 0 when not written
	JobSince   int64 `json:"jobSince"`
	RoundSince int64 `json:"roundSince"`
}

// the running card a row is a member of, by the session the card links or the name it shows; one with steps left wins over
// a finished one, whose members went on
func cardOf(r hangRow, cards []laneCard) (laneCard, bool) {
	found, isFound := laneCard{}, false
	for _, c := range cards {
		if c.EndedAt != 0 || len(c.Items) == 0 || roleOn(c, r) == "" {
			continue
		}
		if !c.isFinished() {
			return c, true
		}
		if !isFound {
			found, isFound = c, true
		}
	}
	return found, isFound
}

func roleOn(c laneCard, r hangRow) string {
	for role, name := range c.Members {
		if c.LinkedIDs[role] == r.SID || name == r.Name {
			return role
		}
	}
	return ""
}

// each sender's oldest held ping that waits on a clio's act, or whose own push failed; a flush delivers what the clio that
// wrote it held of a sender, oldest first
func stuckPings(lines []quietLogLine) []quietLogLine {
	lines = slices.Clone(lines)
	slices.SortStableFunc(lines, func(a, b quietLogLine) int { return cmp.Compare(a.At, b.At) })
	queue := map[string][]quietLogLine{}
	for _, l := range lines {
		key := l.From + "|" + l.To
		// a line written before the log named its clio
		if l.Verdict != "held" && len(queue[key]) == 0 {
			key = l.From + "|"
		}
		held := queue[key]
		switch l.Verdict {
		case "held":
			queue[key] = append(held, l)
		case "flushed":
			if len(held) > 0 {
				queue[key] = held[1:]
			}
		case "push-failed":
			for i := range held {
				if held[i].At == l.HeldAt {
					held[i].NeedsHer = true
				}
			}
		}
	}
	var stuck []quietLogLine
	for _, held := range queue {
		if i := slices.IndexFunc(held, func(l quietLogLine) bool { return l.NeedsHer }); i >= 0 {
			stuck = append(stuck, held[i])
		}
	}
	slices.SortFunc(stuck, func(a, b quietLogLine) int {
		return cmp.Or(cmp.Compare(a.At, b.At), strings.Compare(a.From, b.From))
	})
	return stuck
}

// a member's newest [ask] or [done], while it took no turn since and no word of its coordinator's reached it, which may
// start none; a reviewer's [done] is its clean, which nobody answers
func openPing(r hangRow, f laneFacts) (quietLogLine, bool) {
	var ping quietLogLine
	for _, l := range f.quiet {
		isPing := l.Tag == "ask" || l.Tag == "done" && r.Role != "sixth-sense"
		if l.SID == r.SID && isPing && l.At > ping.At && l.Verdict != "flushed" && l.Verdict != "push-failed" {
			ping = l
		}
	}
	// a [done] handed over to a review or a merge stands until real work follows it, never only a keep-hot ping
	if ping.HandedOver {
		return ping, r.Worked <= ping.At
	}
	// main speaks for every coordinator
	for _, owner := range []string{hangTo(r), ping.To, ownerMain} {
		if f.spokeTo[r.SID][owner] > ping.At {
			return ping, false
		}
	}
	return ping, ping.At > 0 && r.Began <= ping.At
}

// a wait on the thread that runs the member is hers to end, so it earns no longer line
func isWaitOnRunner(wait string) bool {
	said := strings.ToLower(wait)
	return strings.Contains(said, "clio") || strings.Contains(said, "tilde") || strings.Contains(said, "coordinator")
}

func isAtWork(r hangRow) bool { return r.State == "working" || r.State == "tool" || r.State == "hang" }

// what an idle member's lane says of it: the minutes its idle may last and the words told past them, no words, no alarm; bare is a park
// with nothing of its own unanswered
func parkOf(r hangRow, rows []hangRow, f laneFacts, k hangKnobs) (limit int, words string, isBare bool) {
	card, isCarded := cardOf(r, f.cards)
	if ping, isOpen := openPing(r, f); isOpen {
		if ping.HandedOver {
			return 0, "", false
		}
		return k.ParkedMin, fmt.Sprintf("its [%s] of %s unanswered", ping.Tag, time.UnixMilli(ping.At).Format("15:04")), false
	}
	if !isCarded {
		return 0, "", false
	}
	role, wait := roleOn(card, r), f.threads[r.SID].Wait
	other := map[string]string{"codie": "sixth-sense", "sixth-sense": "codie"}[role]
	i := slices.IndexFunc(rows, func(o hangRow) bool {
		return o.SID != r.SID && o.State != "crash" && other != "" && roleOn(card, o) == other
	})
	// of a pair one is told: the reviewer while its codie's round is out at it, else the codie
	if i >= 0 && role == "sixth-sense" {
		switch {
		case card.isFinished() || f.threads[rows[i].SID].Round != r.SID || rows[i].isTorn:
			return 0, "", false
		case isAtWork(rows[i]):
			return k.ReviewerMin, "its codie's round unanswered", false
		}
		return k.ParkedMin, "its codie's round unanswered, the codie idle too", false
	}
	if i >= 0 && !card.isFinished() && f.threads[r.SID].Round == rows[i].SID {
		return 0, "", false
	}
	limit, words = k.ParkedMin, "with its lane «"+card.Title+"» open"
	if card.isFinished() {
		return limit, "«" + card.Title + "» finished, nothing queued for it", true
	}
	if wait != "" {
		words += ", " + strings.ReplaceAll(wait, "**", "")
		if !isWaitOnRunner(wait) {
			limit = k.ReviewerMin
		}
	}
	return limit, words, true
}

// a line about a thread with no turn for an hour never asks to wake it: dima decides that (his word, 23 Dec 11:49)
func coldWords(r hangRow, now int64) string {
	if r.LastWrite > 0 && now-r.LastWrite >= hourMs {
		return "; cold, ask dima first"
	}
	return ""
}

// a told park's key: the member, when it was told, and the card and step it stood on
func parkKey(sid string, at int64, c laneCard) string {
	return fmt.Sprintf("parked|%s|%d|%s:%d", sid, at, c.ID, c.Current)
}

// what was told and still counts: a member's keys leave once it did real work, and its park once a turn of any length left
// it on another card or step; a turn that ended with the card unmoved (a keep-hot ping) counts no more. with no turn since,
// a step moved by hand moves the key along, and a new card leaves it as it was, so the next turn reads as taking that card
func toldStill(told []string, rows []hangRow, cards []laneCard, now int64) []string {
	var still []string
	for _, key := range told {
		part := strings.Split(key, "|")
		i := slices.IndexFunc(rows, func(r hangRow) bool { return r.SID == part[1] })
		if i >= 0 && (part[0] == "parked" || part[0] == "ping") {
			r := rows[i]
			if r.hasWorked {
				continue
			}
			if card, ok := cardOf(r, cards); part[0] == "parked" && ok {
				// a key of the days before it held a time stands as told now
				at := now
				if len(part) > 2 {
					at, _ = strconv.ParseInt(part[2], 10, 64)
				}
				isMoved, hasTurned := len(part) > 2 && parkKey(r.SID, at, card) != key, r.Began >= at
				if isMoved && hasTurned {
					continue
				}
				if hasTurned && r.State == "idle" {
					at = now
				}
				if len(part) < 4 || strings.HasPrefix(part[3], card.ID+":") {
					key = parkKey(r.SID, at, card)
				}
			}
		}
		still = append(still, key)
	}
	return still
}

// the lane rules of one tick: what stands is kept in `next.ToldRules`, so each is said once while it does, a keep-hot
// ping's blip read through
func hangTellLanes(prev hangStatus, next *hangStatus, f laneFacts, now int64, k hangKnobs, say func(string, bool, hangRow, string)) {
	told, standing := toldStill(prev.ToldRules, next.Rows, f.cards, now), []string{}
	isTold := func(key string) bool { return slices.Contains(told, key) }
	stand := func(keys ...string) {
		for _, key := range keys {
			if !slices.Contains(standing, key) {
				standing = append(standing, key)
			}
		}
	}
	stuck := stuckPings(f.quiet)
	heldKey := func(l quietLogLine) string {
		return "held|" + cmp.Or(l.SID, l.From) + "|" + strconv.FormatInt(l.At, 10)
	}
	isPast := func(at int64, minutes int) bool { return now-at >= int64(minutes)*minuteMs }
	// a member's standing reasons, whoever says them: its open ping first, since one sent after a park was told is news
	keysOf := func(r hangRow) []string {
		var keys []string
		if ping, ok := openPing(r, f); ok {
			keys = append(keys, fmt.Sprintf("ping|%s|%d", r.SID, ping.At))
		}
		if card, ok := cardOf(r, f.cards); ok {
			key := parkKey(r.SID, now, card)
			if i := slices.IndexFunc(told, func(k string) bool { return strings.HasPrefix(k, "parked|"+r.SID+"|") }); i >= 0 {
				key = told[i]
			}
			keys = append(keys, key)
		}
		return keys
	}
	today := "|" + time.UnixMilli(now).Format(time.DateOnly)
	stand(daysTold(told, f.cards)...)
	hasRow := map[string]bool{}
	for _, r := range next.Rows {
		// a torn row holds an earlier tick's facts: they judge nothing, what was told stands below
		if r.isTorn {
			continue
		}
		hasRow[r.SID] = true
		// a thread no clio runs (main, a wing, crow) sits idle between dima's messages
		if hangTo(r) == "dima" {
			continue
		}
		keys := keysOf(r)
		for _, key := range keys {
			if isTold(key) {
				stand(key)
			}
		}
		from := max(r.Since, next.Awake)
		// a called park is no idle to tell of, and its end starts the count; an [ask] it sent still waits
		if _, isAsking := openPing(r, f); !isAsking && r.State == "idle" {
			from = max(from, f.threads[r.SID].ParkedUntil)
		}
		limit, words, isBare := 0, "", false
		if r.State == "idle" {
			limit, words, isBare = parkOf(r, next.Rows, f, k)
		}
		card, isCarded := cardOf(r, f.cards)
		quietKey := "quiet|" + r.SID
		isSaid := len(keys) > 0 && isTold(keys[0]) || slices.ContainsFunc(stuck, func(l quietLogLine) bool { return l.SID == r.SID && isTold(heldKey(l)) })
		switch {
		case words != "" && isPast(from, limit):
			if isBare {
				isMuted := false
				if standing, isSaid, isMuted = parkOfDay(standing, card.ID, today, isSaid); isMuted {
					stand("muted|" + r.SID)
					break
				}
			}
			stand(keys...)
			if !isSaid {
				say("parked", false, r, fmt.Sprintf("%s idle %d min, %s%s", r.Name, (now-r.Since)/minuteMs, words, coldWords(r, now)))
			}
		case (r.State == "tool" || r.State == "working") && isCarded && !card.isFinished() && r.LastWrite > 0 && isPast(max(r.LastWrite, next.Awake), k.QuietMin):
			// a turn is news after a park told before it, so the one never mutes the other
			stand(quietKey)
			if !isTold(quietKey) {
				say("quiet", false, r, fmt.Sprintf("%s silent %d min inside a turn, on «%s»%s", r.Name, (now-r.LastWrite)/minuteMs, card.Title, coldWords(r, now)))
			}
		}
	}
	// a row one tick missed or read torn keeps what was told of it, for that tick
	for _, r := range prev.Rows {
		if !hasRow[r.SID] {
			stand(standingOf(told, r.SID)...)
		}
	}
	for _, l := range stuck {
		key := heldKey(l)
		if !isTold(key) && !isPast(max(l.At, next.Awake), k.HeldStuckMin) {
			continue
		}
		sender := hangRow{SID: l.SID, Name: l.From, Coordinator: ownerMain}
		if i := slices.IndexFunc(next.Rows, func(r hangRow) bool { return l.SID != "" && r.SID == l.SID }); i >= 0 {
			sender = next.Rows[i]
			sender.Coordinator = cmp.Or(sender.Coordinator, ownerMain)
		}
		// what else stands on a torn sender is an earlier tick's: a ping not told yet waits for the next whole read
		if sender.isTorn {
			if isTold(key) {
				stand(key)
			}
			continue
		}
		// a park told before it said nothing of the ping
		isSaid := isTold(key) || slices.ContainsFunc(standingOf(standing, sender.SID), func(key string) bool {
			return !strings.HasPrefix(key, "parked|") && !strings.HasPrefix(key, "muted|")
		})
		stand(key)
		if sender.State == "idle" {
			stand(keysOf(sender)...)
		}
		if !isSaid {
			say("held-ping", false, sender, fmt.Sprintf("%s's ping held %d min, never delivered", cmp.Or(sender.Name, l.From), (now-l.At)/minuteMs))
		}
	}
	next.ToldRules = standing
}

// parkOfDay tells a lane's bare park once a local day, whichever member stands, one that stands over midnight too; an unanswered ping or
// round comes each time and never here. a muted park stands under a name of its own: the mod sees who still stands, no lost ping hides
// behind it, and it is news again the next day
func parkOfDay(standing []string, card, today string, wasSaid bool) (kept []string, isSaid, isMuted bool) {
	day := "day|" + card + today
	isOther := func(key string) bool { return strings.HasPrefix(key, "day|"+card+"|") && key != day }
	if slices.Contains(standing, day) && !wasSaid {
		return standing, false, true
	}
	if wasSaid && !slices.ContainsFunc(standing, isOther) {
		return standing, true, false
	}
	return append(slices.DeleteFunc(standing, isOther), day), false, false
}

// daysTold keeps the day each open lane's park was last told on; an ended lane's goes
func daysTold(told []string, cards []laneCard) []string {
	return slices.DeleteFunc(slices.Clone(told), func(key string) bool {
		part := strings.Split(key, "|")
		return part[0] != "day" || !slices.ContainsFunc(cards, func(c laneCard) bool { return c.EndedAt == 0 && c.ID == part[1] })
	})
}

// the keys standing on one member, a held ping's left out
func standingOf(keys []string, sid string) []string {
	var found []string
	for _, key := range keys {
		if part := strings.Split(key, "|"); sid != "" && part[0] != "held" && part[1] == sid {
			found = append(found, key)
		}
	}
	return found
}

// crow among the speakers of the ledger; no owner label, since nothing is hers to run
const speakerCrow = "crow"

// the words of each coordinator, and crow's, that reached a thread, off the delivery ledger; one that restarted since is known by its
// name, and a held line reached nobody yet
func readSpokeTo(seen []hangSeen) map[string]map[string]int64 {
	dir := ledgerDir()
	if dir == "" {
		return nil
	}
	owners := map[string]string{}
	for _, s := range seen {
		if s.Record == nil {
			continue
		}
		label := ownerLabel(*s.Record)
		if s.Record.Role == "adviser" {
			label = speakerCrow
		}
		if label != "" {
			owners[s.SID], owners[nameKey(s.Name)], owners[nameKey(s.Record.Display)] = label, label, label
		}
	}
	delete(owners, "")
	spokeTo := map[string]map[string]int64{}
	for _, s := range seen {
		lines, _ := ledgerLines(filepath.Join(dir, s.SID+".jsonl"))
		last := map[string]int64{}
		for _, l := range lines {
			owner := cmp.Or(owners[l.FromSid], owners[nameKey(l.From)])
			if owner != "" && l.Verdict != "held" && l.Tag != "notice" {
				last[owner] = max(last[owner], l.At)
			}
		}
		spokeTo[s.SID] = last
	}
	return spokeTo
}

func readThreadSays(seen []hangSeen) map[string]threadSays {
	dir := storePath("X_HERDR_STATE", ".claude/shelf/board/herdr-state")
	says := map[string]threadSays{}
	for _, s := range seen {
		var one threadSays
		raw, err := os.ReadFile(filepath.Join(dir, s.SID+".json"))
		if dir != "" && err == nil && json.Unmarshal(raw, &one) == nil {
			says[s.SID] = one
		}
	}
	return says
}

// dima's «lane idle alarm after» in herdr's settings, over the knob file's own `parkedMin`
func readParkedRow(fallback int) int {
	path := storePath("X_HERDR_SETTINGS", ".claude/shelf/board/herdr-settings/settings.json")
	var file struct {
		Rows map[string]json.RawMessage `json:"rows"`
	}
	raw, err := os.ReadFile(path)
	if path == "" || err != nil || json.Unmarshal(raw, &file) != nil {
		return fallback
	}
	minutes, err := strconv.ParseFloat(strings.TrimSpace(strings.Trim(string(file.Rows["stash.park.after"]), `"`)), 64)
	if err != nil || minutes < 1 {
		return fallback
	}
	return int(minutes)
}

// no file is no cards; one that does not read stops the tick, or every standing park would be told anew
func readLaneCards() ([]laneCard, error) {
	path := storePath("X_LANES", ".claude/shelf/fleet/lanes.json")
	if path == "" {
		return nil, nil
	}
	var store struct {
		Lanes []laneCard `json:"lanes"`
	}
	raw, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return nil, nil
	}
	if err == nil {
		err = json.Unmarshal(raw, &store)
	}
	return store.Lanes, err
}

// today's and yesterday's quiet log, a file a UTC day: a ping held before midnight is flushed after it
func readQuietLog(now int64) []quietLogLine {
	dir := storePath("X_QUIET_LOG", ".claude/shelf/logs/quiet-log")
	if dir == "" {
		return nil
	}
	day := time.UnixMilli(now).UTC()
	var lines []quietLogLine
	for _, d := range []time.Time{day.AddDate(0, 0, -1), day} {
		raw, _ := os.ReadFile(filepath.Join(dir, d.Format(time.DateOnly)+".jsonl"))
		for line := range strings.Lines(string(raw)) {
			var l quietLogLine
			if json.Unmarshal([]byte(line), &l) == nil && l.At > 0 {
				lines = append(lines, l)
			}
		}
	}
	return lines
}

package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"
)

// the watcher's shadow rules (FRM-750): a parked lane member, a silent one and a held ping, read from the shelf and logged
// to `shadow.jsonl`, never delivered: the mod's parked wake and quiet books still raise these alarms until the hang-heal
// trial's adoption moves them here, so a week of both is diffed first and no alarm fires twice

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

// one line of x-mod-stash's quiet log: a member's ping to a clio, held, and later flushed into her turn
type quietLogLine struct {
	At      int64  `json:"at"`
	From    string `json:"from"`
	Verdict string `json:"verdict"`
}

// the open card a row is a member of, by the session the card links or the name it shows
func openCardOf(r hangRow, cards []laneCard) (laneCard, bool) {
	i := slices.IndexFunc(cards, func(c laneCard) bool {
		if c.EndedAt != 0 || c.Current >= len(c.Items) {
			return false
		}
		for role, name := range c.Members {
			if c.LinkedIDs[role] == r.SID || name == r.Name {
				return true
			}
		}
		return false
	})
	if i < 0 {
		return laneCard{}, false
	}
	return cards[i], true
}

// each sender's oldest ping still held: a flush delivers a sender's held lines oldest first
func heldPings(lines []quietLogLine) map[string]int64 {
	slices.SortStableFunc(lines, func(a, b quietLogLine) int { return int(a.At - b.At) })
	queue := map[string][]int64{}
	for _, l := range lines {
		switch l.Verdict {
		case "held":
			queue[l.From] = append(queue[l.From], l.At)
		case "flushed":
			if len(queue[l.From]) > 0 {
				queue[l.From] = queue[l.From][1:]
			}
		}
	}
	oldest := map[string]int64{}
	for from, ats := range queue {
		if len(ats) > 0 {
			oldest[from] = ats[0]
		}
	}
	return oldest
}

// the tick's shadow decision, no io: a park and a silence are told once per step of the member's card, standing while the
// member sits on that step, so a keep-hot ping's busy blip never tells one twice; the held ping once per oldest ping
func hangShadow(told []string, rows []hangRow, cards []laneCard, quiet []quietLogLine, now int64, k hangKnobs) ([]string, []hangEvent) {
	var standing []string
	var events []hangEvent
	say := func(key, kind string, r hangRow, to, text string) {
		standing = append(standing, key)
		if !slices.Contains(told, key) {
			events = append(events, hangEvent{At: now, Kind: kind, SID: r.SID, Name: r.Name, Role: r.Role, To: to, Text: text})
		}
	}
	keep := func(key string) {
		if slices.Contains(told, key) {
			standing = append(standing, key)
		}
	}
	for _, r := range rows {
		card, isOpen := openCardOf(r, cards)
		if !isOpen || r.State == "crash" {
			continue
		}
		step := fmt.Sprintf("%s|%s|%d", r.SID, card.ID, card.Current)
		if r.State == "idle" && now-r.Since >= int64(k.ParkedMin)*minuteMs {
			say("parked|"+step, "parked", r, hangTo(r),
				fmt.Sprintf("%s idle %d min with its lane «%s» open", r.Name, (now-r.Since)/minuteMs, card.Title))
		} else {
			keep("parked|" + step)
		}
		if r.State != "dialog" && r.LastWrite > 0 && now-r.LastWrite >= int64(k.QuietMin)*minuteMs {
			say("quiet|"+step, "quiet", r, hangTo(r),
				fmt.Sprintf("%s silent %d min on «%s»", r.Name, (now-r.LastWrite)/minuteMs, card.Title))
		} else {
			keep("quiet|" + step)
		}
	}
	// the mod's stuck-ping alarm reads one held list, so one row for the oldest ping still held
	from, at := "", int64(0)
	for f, a := range heldPings(quiet) {
		if at == 0 || a < at || a == at && f < from {
			from, at = f, a
		}
	}
	if at > 0 && now-at >= int64(k.HeldStuckMin)*minuteMs {
		say(fmt.Sprintf("held|%d", at), "held-ping", hangRow{Name: from}, ownerMain,
			fmt.Sprintf("%s's ping held %d min, never delivered", from, (now-at)/minuteMs))
	}
	return standing, events
}

func readLaneCards() []laneCard {
	path := storePath("X_LANES", ".claude/shelf/fleet/lanes.json")
	if path == "" {
		return nil
	}
	var store struct {
		Lanes []laneCard `json:"lanes"`
	}
	raw, err := os.ReadFile(path)
	if err != nil || json.Unmarshal(raw, &store) != nil {
		return nil
	}
	return store.Lanes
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

func appendHangShadow(dir string, events []hangEvent) error {
	if len(events) == 0 {
		return nil
	}
	var lines []byte
	for _, e := range events {
		line, _ := json.Marshal(e)
		lines = append(append(lines, line...), '\n')
	}
	log, err := os.OpenFile(filepath.Join(dir, "shadow.jsonl"), os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o644)
	if err != nil {
		return err
	}
	_, err = log.Write(lines)
	return errors.Join(err, log.Close())
}

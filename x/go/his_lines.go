package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"syscall"
	"time"
	"unicode/utf16"
)

// dima's own lines to one thread, word for word, since its last own handoff: what the next handoff and a compaction's print carry

// a compaction waits on the reader, so past this it answers with what it could not read
const hisLinesDeadline = 5 * time.Second

// a line too long for its room shows this much of each end
const cutLineEnd = 300

var (
	// what the board sends under his name for a press, the whole of it: with a word more it is his
	tickNotice = regexp.MustCompile(`^\s*[^\s\w]+ o\d+ (?:ticked|replay)\s*$`)
	// another app's hand on his keyboard: its lines open with a fleet tag
	fromDuet = regexp.MustCompile(`^\s*\[(?:ask|done|answer|progress|escalate)\]`)
)

// hisLines is what the reader found: his lines oldest first, and the byte the next read starts at
type hisLines struct {
	Rows []saidRow
	End  int64
	// the file's first prompt is the first of Rows: a member's is the brief that started it, typed by nobody
	HasOpening bool
	// the transcript's last line does not read: a write still under way, or a broken file
	IsCutShort bool
}

// where a thread's last own handoff left off. bytes, never a time: a line he typed while a turn ran is written up to half a
// minute after its own stamp, so a time would skip it
type handoffMark struct {
	Transcript string `json:"transcript"`
	Bytes      int64  `json:"bytes"`
	// what stood right before that byte, hashed: another transcript under the same path has other bytes there
	Before  string    `json:"before"`
	At      time.Time `json:"at"`
	Handoff string    `json:"handoff"`
	// the file of limits the handoff was joined with, for a later writer that knows the handoff alone
	Limits string `json:"limits,omitempty"`
	// the newest file another thread wrote for this one
	Rewritten string `json:"rewritten,omitempty"`
	// his lines as the last handoff held them: those that were new in it, and those it carried from the one before
	New     []string `json:"new,omitempty"`
	Carried []string `json:"carried,omitempty"`
	// the lines of handoffs this session ingested, till its own next one holds them: no handoff that stands has them by this mark
	Taken heldLines `json:"taken,omitzero"`
}

func (m handoffMark) names(file string) bool {
	return file != "" && (m.Handoff == file || m.Rewritten == file)
}

// a line of his may be written this long after its own stamp
const lateStamp = time.Minute

// start is the byte a read begins at; a mark of another file, or of bytes this one does not hold, leaves its time alone
func (m handoffMark) start(transcript string) (from int64, after time.Time) {
	switch {
	case m.Transcript == transcript && m.Before != "" && m.Before == bytesBefore(transcript, m.Bytes):
		return m.Bytes, after
	case m.Transcript != "":
		return 0, m.At.Add(-lateStamp)
	}
	return 0, after
}

// bytesBefore hashes what stands right before that byte, "" when the file does not reach it
func bytesBefore(path string, at int64) string {
	file, err := os.Open(path)
	if err != nil {
		return ""
	}
	defer file.Close()
	last := make([]byte, min(at, 512))
	if _, err := file.ReadAt(last, at-int64(len(last))); err != nil && (err != io.EOF || at > 0) {
		return ""
	}
	return fmt.Sprintf("%x", sha256.Sum256(last))[:16]
}

func handoffMarksDir() string { return filepath.Join(stateDir(), "threads", "handoff-marks") }

func readHandoffMark(session string) (handoffMark, error) {
	var mark handoffMark
	raw, err := os.ReadFile(filepath.Join(handoffMarksDir(), session+".json"))
	if errors.Is(err, os.ErrNotExist) {
		return mark, nil
	}
	if err == nil {
		err = json.Unmarshal(raw, &mark)
	}
	if err != nil {
		return handoffMark{}, err
	}
	return mark, nil
}

// changeHandoffMark reads and writes a mark under one lock: a thread may take two handoffs at once. one that does not read is written anew,
// since nothing can be told from it
func changeHandoffMark(session string, change func(handoffMark) handoffMark) error {
	if err := os.MkdirAll(handoffMarksDir(), 0o700); err != nil {
		return err
	}
	lock, err := os.OpenFile(filepath.Join(handoffMarksDir(), session+".lock"), os.O_CREATE|os.O_RDWR, 0o600)
	if err != nil {
		return err
	}
	defer lock.Close()
	if err := syscall.Flock(int(lock.Fd()), syscall.LOCK_EX); err != nil {
		return err
	}
	mark, _ := readHandoffMark(session)
	return writeWhole(filepath.Join(handoffMarksDir(), session+".json"), []byte(marshal(change(mark))))
}

// readHisLines reads a transcript back to the mark, or to its start when the mark is another file's
func readHisLines(transcript string, mark handoffMark, deadline time.Time) (hisLines, error) {
	var found hisLines
	info, err := os.Stat(transcript)
	if err != nil {
		return found, err
	}
	from, after := mark.start(transcript)
	if found.End, err = lastLineEnd(transcript, from, info.Size()); err != nil {
		return found, err
	}
	seen, isLast, isLate := map[string]bool{}, true, false
	var opening saidRow
	err = linesBackward(transcript, from, info.Size(), func(line []byte) bool {
		wasLast := isLast
		isLast = false
		if isLate = time.Now().After(deadline); isLate {
			return false
		}
		if !wasLast && !mayBeHis(line) {
			return true
		}
		var entry transcriptEntry
		if json.Unmarshal(line, &entry) != nil {
			found.IsCutShort = found.IsCutShort || wasLast
			return true
		}
		if wasLast {
			found.End = info.Size()
		}
		for _, row := range slices.Backward(saidIn(entry)) {
			if row.Who == "dima" || row.Who == "peer" {
				opening = row
			}
			moment := row.At.Format(time.RFC3339Nano) + " " + row.Text
			if !isHisLine(row) || row.At.Before(after) || seen[row.Key] || seen[moment] {
				continue
			}
			seen[row.Key], seen[moment] = true, true
			found.Rows = append(found.Rows, row)
		}
		return true
	})
	if isLate {
		return hisLines{}, fmt.Errorf("the transcript took longer than %s", hisLinesDeadline)
	}
	slices.Reverse(found.Rows)
	slices.SortStableFunc(found.Rows, func(a, b saidRow) int { return a.At.Compare(b.At) })
	found.HasOpening = from == 0 && len(found.Rows) > 0 && found.Rows[0].Key == opening.Key
	return found, err
}

// lastLineEnd is the byte after the last whole line, so a line half written now is read next time
func lastLineEnd(path string, from, size int64) (int64, error) {
	file, err := os.Open(path)
	if err != nil {
		return 0, err
	}
	defer file.Close()
	block := make([]byte, backwardBlock)
	for at := size; at > from; {
		part := block[:min(at-from, backwardBlock)]
		at -= int64(len(part))
		if _, err := file.ReadAt(part, at); err != nil && err != io.EOF {
			return 0, err
		}
		if cut := bytes.LastIndexByte(part, '\n'); cut >= 0 {
			return at + int64(cut) + 1, nil
		}
	}
	return from, nil
}

// the cheap look at a line's bytes before it is parsed: most of a transcript is tool results
func mayBeHis(line []byte) bool {
	if bytes.Contains(line, []byte(`"attachment"`)) {
		return bytes.Contains(line, []byte(`"queued_command"`)) || bytes.Contains(line, []byte("dima"))
	}
	return bytes.Contains(line, []byte(`"user"`)) && !bytes.Contains(line, []byte(`"tool_result"`))
}

// a mark on an ask with no words of his is no line
func isHisLine(row saidRow) bool {
	if row.Who != "dima" || tickNotice.MatchString(row.Text) {
		return false
	}
	return row.Via != "orbit" || row.Steer != ""
}

// hisLineTexts are the lines as a handoff and a print show them; the first prompt may be a brief or a handoff that started the thread, so
// it is named by that
func hisLineTexts(found hisLines) (lines []string) {
	for i, row := range found.Rows {
		if i == 0 && found.HasOpening {
			row.Via = "opening"
		}
		lines = append(lines, hisLineText(row))
	}
	return lines
}

// one line of his a row under the first is indented, so no heading of his ends a section
func hisLineText(row saidRow) string {
	head, text := row.At.Local().Format("2 Jan 15:04"), row.Text
	switch {
	case row.Via == "orbit":
		text = row.Steer
		head += ", on «" + oneLine(row.About) + "»"
	case row.Via == "opening":
		head += ", the prompt that started this thread"
	case fromDuet.MatchString(text):
		head += ", from Duet"
	}
	return "- " + head + ": " + strings.ReplaceAll(text, "\n", "\n  ")
}

// utf16Size counts as claude code does, an emoji for two
func utf16Size(text string) (size int) {
	for _, r := range text {
		size += utf16.RuneLen(r)
	}
	return size
}

// fitLines keeps the newest lines whole within the room, cuts one only when it alone passes what is left, and says whether any line is
// not whole
func fitLines(lines []string, room int) (shown []string, isAll bool) {
	isAll = true
	for _, line := range slices.Backward(lines) {
		size := utf16Size(line) + 1
		if size > room {
			isAll = false
			runes := []rune(line)
			if len(runes) <= 2*cutLineEnd {
				break
			}
			line = fmt.Sprintf("%s […] %s (cut, %d characters)", string(runes[:cutLineEnd]), string(runes[len(runes)-cutLineEnd:]), len(runes))
			if size = utf16Size(line) + 1; size > room {
				break
			}
		}
		room -= size
		shown = append(shown, line)
	}
	slices.Reverse(shown)
	return shown, isAll
}

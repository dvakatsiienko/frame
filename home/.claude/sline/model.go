package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

// Emoji rotation pool for the model segment
var modelEmojis = []string{
	"👽", "👻", "💫", "💨", "💭", "🐺", "🦊",
	"🐆", "🦄", "🦌", "🦬", "🐄", "🐖", "🐪", "🦙", "🦏", "🐇",
	"🦇", "🐻", "🦥", "🦨", "🦘", "🐓", "🐣", "🐥", "🦅", "🦢",
	"🦉", "🦩", "🐢", "🦎", "🦭", "🪸", "🐌", "🦂", "🌾", "🍀",
	"🍌", "🥭", "🥝", "🥥", "🍆", "🥕", "🌶️", "🧀", "🍕", "🎃",
	"🥋", "🔮", "🧸", "🪵", "🪂", "⛈️", "⚡️", "🌈", "🎹", "🕯️", "💡",
}

// SlineState persists the emoji rotation across renders in sline-state.json.
type SlineState struct {
	CurrentIndex   int   `json:"current_index"`
	LastUpdateTime int64 `json:"last_update_time"`
}

func loadState() SlineState {
	var state SlineState
	if data, err := os.ReadFile(slineStatePath()); err == nil {
		json.Unmarshal(data, &state)
	}
	return state
}

// saveState writes via temp file + rename so concurrent renders (multiple CC
// sessions share this file) can't interleave into a torn JSON.
func saveState(state SlineState) {
	path := slineStatePath()
	os.MkdirAll(filepath.Dir(path), 0755)
	data, err := json.Marshal(state)
	if err != nil {
		return
	}
	tmp := path + ".tmp"
	if os.WriteFile(tmp, data, 0644) == nil {
		os.Rename(tmp, path)
	}
}

// modelEmoji advances the rotation hourly; reports whether state changed.
func modelEmoji(state *SlineState) (string, bool) {
	now := time.Now().Unix()
	if now-state.LastUpdateTime >= 3600 {
		state.CurrentIndex = (state.CurrentIndex + 1) % len(modelEmojis)
		state.LastUpdateTime = now
		return modelEmojis[state.CurrentIndex], true
	}
	if state.CurrentIndex < 0 || state.CurrentIndex >= len(modelEmojis) {
		return modelEmojis[0], false
	}
	return modelEmojis[state.CurrentIndex], false
}

// =============================================================================
// MODEL NAME
// =============================================================================

// extractVersionFromModelID parses version from Claude model IDs.
// Handles dated ("claude-opus-4-7-20251001") and suffixed ("claude-opus-4-7[1m]") forms.
func extractVersionFromModelID(modelID string) string {
	re := regexp.MustCompile(`^claude-\w+-(\d+)(?:-(\d+))?`)
	matches := re.FindStringSubmatch(modelID)
	if len(matches) == 3 {
		if matches[2] != "" {
			return matches[1] + "." + matches[2]
		}
		return matches[1]
	}
	return ""
}

// extractVersionFromDisplayName parses "Opus 4.7 (1M context)" -> "4.7", "Sonnet 5" -> "5".
func extractVersionFromDisplayName(displayName string) string {
	re := regexp.MustCompile(`\d+(?:\.\d+)?`)
	return re.FindString(displayName)
}

// extractModelFamily removes version numbers from display name.
// Example: "Sonnet 4.5" -> "Sonnet", "Fable 5" -> "Fable"
func extractModelFamily(displayName string) string {
	re := regexp.MustCompile(`\s+\d+(?:\.\d+)?.*$`)
	return strings.TrimSpace(re.ReplaceAllString(displayName, ""))
}

// getModelFromSettings is the bare-terminal fallback when no stdin JSON exists.
func getModelFromSettings() string {
	data, err := os.ReadFile(settingsPath())
	if err != nil {
		return "sonnet"
	}
	var settings struct {
		Model string `json:"model"`
	}
	if json.Unmarshal(data, &settings) != nil || settings.Model == "" {
		return "sonnet"
	}
	return settings.Model
}

// getEffortFromSettings reads the persisted /effort default; the statusline
// stdin JSON doesn't carry effort, so settings.json is the source of truth.
// effortLevel prefers what CC reports for this render. settings.json only holds
// the launch value — /effort changes the dial without rewriting the file — so
// the file is the fallback for bare-terminal runs, never the primary source.
func effortLevel(claudeContext *ClaudeContext) string {
	if claudeContext.Effort != nil && claudeContext.Effort.Level != "" {
		return claudeContext.Effort.Level
	}
	return getEffortFromSettings()
}

func getEffortFromSettings() string {
	data, err := os.ReadFile(settingsPath())
	if err != nil {
		return ""
	}
	var settings struct {
		EffortLevel string `json:"effortLevel"`
	}
	if json.Unmarshal(data, &settings) != nil {
		return ""
	}
	return settings.EffortLevel
}

// Effort dial: one ramp glyph per level, colored cold→hot so the throttle
// position reads at a glance without spelling the word out loud.
var effortDial = map[string]struct{ glyph, color string }{
	"low":    {"▂", NodeColor},
	"medium": {"▄", UsageOkColor},
	"high":   {"▆", UsageWarnColor},
	"xhigh":  {"▇", UsageCritColor},
	"max":    {"█", UsageCritColor},
}

func effortBadge(level string) string {
	d, ok := effortDial[level]
	if !ok {
		return ""
	}
	return EffortTrackBg + d.color + d.glyph + Reset + " " + applyGradientStops(effortGradientStops, level)
}

func getModelDisplayName(claudeContext *ClaudeContext) string {
	lightGrayColor := VersionColor
	enSpace := "\u2002"

	var modelFamily, version string

	if claudeContext.Model.ID != "" {
		modelFamily = strings.ToLower(extractModelFamily(claudeContext.Model.DisplayName))
		version = extractVersionFromDisplayName(claudeContext.Model.DisplayName)
		if version == "" {
			version = extractVersionFromModelID(claudeContext.Model.ID)
		}
		if version == "" {
			version = "v.err"
		}
	} else {
		modelFamily = getModelFromSettings()
	}

	displayName := modelFamily
	if modelFamily == "opusplan" {
		displayName = "opus plan"
	}

	rendered := enSpace + applyGradient(displayName)
	if version != "" {
		rendered += lightGrayColor + " " + version + Reset
	}
	if badge := effortBadge(effortLevel(claudeContext)); badge != "" {
		rendered += " " + badge
	}
	if badge := outputStyleBadge(claudeContext); badge != "" {
		rendered += " " + badge
	}
	return rendered
}

// outputStyleBadge names the active output style, right after the effort dial:
// both describe how this model is being driven rather than what it is. Always
// rendered, "default" included — which style is loaded is never not worth
// knowing. The "output-" prefix is stripped; it is a filing convention. Casing
// of what remains is preserved — style names carry abbreviations (ELI5).
func outputStyleBadge(claudeContext *ClaudeContext) string {
	if claudeContext.OutputStyle == nil {
		return ""
	}
	name := claudeContext.OutputStyle.Name
	if name == "" {
		return ""
	}
	// CC reports the style's own name ("ELI5"), not its filename ("output-ELI5"),
	// so strip first and let outputStylePath put the filing prefix back. Doing it
	// the other way round produced a link to a file that does not exist.
	if len(name) >= len("output-") && strings.EqualFold(name[:len("output-")], "output-") {
		name = name[len("output-"):]
	}
	source := outputStylePath(name)
	// The name opens its own source — the file defining how this reply will be
	// written is the one thing you want when the badge catches your eye.
	// "default" is CC's built-in and has no file, so it stays unlinked.
	label := applyGradientStops(effortGradientStops, name)
	// Two targets, one click each: the name opens its own file, the 🪶 opens the
	// folder so the peer styles are visible beside it. A single OSC 8 link can
	// only carry one URL, so the badge is split rather than made to choose.
	// "default" is CC's built-in and has no file, so only the folder link applies.
	if !strings.EqualFold(name, "default") {
		label = hyperlink(editorURL(source), label)
	}
	// Bare emoji: no foreground color (it paints its own) and no track background
	// (the effort dial's background is one cell wide, and 🪶 occupies two — it
	// would tint only the left half of the glyph).
	return hyperlink(editorURL(outputStylesDir()), "🪶") + " " + label
}

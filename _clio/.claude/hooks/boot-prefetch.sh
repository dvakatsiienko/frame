#!/bin/bash
# clio boot digest — every check the boot ritual needs, one run, one status line per check.
# fires as the SessionStart hook AND by hand from /clio:boot when the last digest is stale.
# list-only, with one write: a clean main that is only behind origin gets an ff-only pull + install.
# never ingests, never deletes. a check that cannot run prints FAIL, never silence —
# an agent reading a digest cannot tell a skipped check from a passed one.
# BOOT_STRICT=1 → exit 1 on any FAIL (the by-hand mode); the hook mode always exits 0.

# BOOT_PROBE=1 marks the hook's own nested `claude -p` — that process skips the digest, or the probe recurses
[ -n "$BOOT_PROBE" ] && exit 0
# the go-test vm first, before any step of the boot can commit: a later start let the day's first go run find it down (FRM-551)
command -v limactl >/dev/null && (limactl start --tty=false vm-go-test >/dev/null 2>&1 &)
fails=0
fail() { echo "🚨 FAIL · $1"; fails=$((fails + 1)); }
STAMP="$HOME/.claude/shelf/seen/boot-digest.stamp"
mkdir -p "${STAMP%/*}" "$HOME/.claude/shelf/logs"
VAULT="$HOME/Library/Mobile Documents/iCloud~md~obsidian/Documents/Obsidian Dima's Vault/_hq"

echo "=== clio boot digest · $(date '+%Y-%m-%d %H:%M') ==="
# after a compaction (stdin source=compact) or `--compact` by hand: the day-opener checks stay out
in=$([ -t 0 ] || timeout 1 cat)
{ [ "$(printf %s "$in" | jq -r '.source // empty' 2>/dev/null)" = compact ] || [ "${1:-}" = --compact ]; } && COMPACT=1 && echo "(compact mode — the full digest: boot-prefetch.sh)"
# the slowest checks start now and are read at their own line: one after another they were 28 of a 59 s boot (22 dec)
EARLY=$(mktemp -d "${TMPDIR:-/tmp}/boot-early.XXXX") && trap 'rm -rf "$EARLY"' EXIT
probe_run() {
  (cd "$(dirname "$0")/../.." && BOOT_PROBE=1 timeout 60 claude -p 'reply with only the commit hash named in the sys-settings-drift memory leaf, or NONE' --model haiku --output-format json 2>/dev/null) \
    | jq -r '[(.result // "nothing"), ((.usage.input_tokens // 0) + (.usage.cache_read_input_tokens // 0) + (.usage.cache_creation_input_tokens // 0))] | @tsv'
}
if [ -z "$COMPACT" ]; then
  (cd "$HOME/frame" && bun "$HOME/frame/_clio/script/wish-cover.ts" --audit-week > "$EARLY/audit" 2>&1; echo $? > "$EARLY/audit-exit") & audit_pid=$!
  probe_run > "$EARLY/probe" & probe_pid=$!
  "$(dirname "$0")/watch-ci.sh" --boot > "$EARLY/ci" 2> "$EARLY/ci-err" & ci_pid=$!
fi

echo "-- pending handoffs (list-only; ingest via /x:handoff-ingest) --"
found=0
for f in "$HOME"/.claude/shelf/handoffs/*.md; do
  [ -e "$f" ] || continue
  base=$(basename "$f")
  stem=${base%.md}; stem=${stem%-shared}
  # `<for>--<lane>--<topic>--by-<author>--<stamp>`; a legacy name has no `--` at
  # all, and only its first field ever meant an audience.
  if [[ "$stem" == *--*--*--*--* ]]; then
    rest="$stem"
    audience=${rest%%--*}; rest=${rest#*--}
    lane=${rest%%--*};     rest=${rest#*--}
    topic=${rest%%--*};    rest=${rest#*--}
    author=${rest%%--*};   author=${author#by-}
    line="$lane lane · by $author · $topic"
  else
    audience=${stem%%-*}
    line="$base (legacy name — no lane, no author)"
  fi
  # A whitelist, so an unparsed field can never wrongly claim a file is someone
  # else's and get it left behind forever.
  case "$audience" in
    cloud-chat|cc|cw|ccli) tag=" [for $audience — leave it]" ;; # read-both: x keeps old-audience CSTs addressed
    *) tag="" ;;
  esac
  age_min=$(( ( $(date +%s) - $(stat -f %m "$f") ) / 60 ))
  echo "$line (${age_min}m old)$tag"
  found=1
done
[ "$found" = 0 ] && echo "none"

echo "-- inbox --"
if [ -r "$VAULT/inbox.md" ]; then
  # the template's own lines never count: its frontmatter, `## ` headers, `> ` hints, dash rules
  n=$(awk 'NR==1 && /^---$/ {fm=1; next} fm && /^---$/ {fm=0; next} fm {next} /^## |^> |^-+$|^[[:space:]]*$/ {next} {c++} END {print c+0}' "$VAULT/inbox.md")
  [ "$n" = 0 ] && echo "clean" || echo "$n content lines — parse into the pocket before any work"
  grep -q 'FROZEN' "$VAULT/inbox.md" && echo "FROZEN marker present — do not touch"
else
  fail "inbox unreadable (icloud not mounted?)"
fi

echo "-- news for dima: his return opens with \`x operator-updates --check\`, marked seen on his answer --"

# the resident roadmap outline, refreshed in both modes: memory/_roadmap.md rides the barrel import
"$HOME/frame/_clio/.claude/hooks/roadmap-prefetch.sh" --outline > /dev/null

if [ -z "${COMPACT:-}" ]; then
# jev is snoozed: its vet and health read return with it (until: FRM-681)
# echo "-- jev vet (bun run jev:vet ok|miss <flow> <note> records a verdict; a miss restarts the window) --"
# bun "$HOME/frame/script/jev-vet.ts" 2>/dev/null || fail "jev vet registry unreadable"
# health=$(timeout 15 "$HOME/frame/script/op-run.sh" bun "$HOME/frame/script/jev-report.ts" --health 2>&1) && echo "jev health: $health" || fail "jev: ${health:-probe did not run}"


roadmap=$("$HOME/frame/_clio/.claude/hooks/roadmap-prefetch.sh")
# the same board for dima in the pocket's Docs tab (PK-504)
board=$(printf '%s\n' "$roadmap" | sed -n '/^### 🧭 roadmap/,/^-- roadmap initiative/p' | sed '1d;/^-- /d;/^🧾/d;s/🧞‍♂️/🧞/g')
[ -n "$board" ] && printf '# 🧭 roadmap, as of the last boot (%s)\n\n%s\n' "$(date '+%-d %b %H:%M')" "$board" > "$HOME/frame/_clio/pocket/docs/roadmap.md"
if echo "$roadmap" | grep -q '^-- scope'; then
  echo "$roadmap"
else
  fail "tracker unreachable — roadmap prefetch returned nothing (linear auth or network)"
fi

fi

echo "-- stuck reminders (raise every one in the opening board) --"
reminders="${REMINDERS_FILE:-$HOME/frame/_clio/memory/_reminders.md}"
grep '^⏰📌' "$reminders" 2>/dev/null || echo "none"

echo "-- due reminders (a plain ⏰ line whose \`due:\` date has come; raise each in the opening board) --"
# a dated ⏰ line sat silent past its date until a groom read the file (NPSSO, 2026-10-11)
today=$(date +%F)
due_lines=$(grep '^⏰' "$reminders" 2>/dev/null | grep -v '^⏰📌' | while IFS= read -r line; do
  d=$(printf '%s' "$line" | grep -o 'due: [0-9]\{4\}-[0-9]\{2\}-[0-9]\{2\}' | head -1 | cut -c6-)
  [ -n "$d" ] && [[ ! "$d" > "$today" ]] && printf '%s\n' "${line:0:220}"
done)
[ -n "$due_lines" ] && echo "$due_lines" || echo "none"
# an undated ⏰ line was never raised again: tart sat from 28 Sep to 17 Dec (dima's o4 tick)
while IFS= read -r line; do
  grep -qE 'due: [0-9]{4}-[0-9]{2}-[0-9]{2}' <<<"$line" || fail "reminder with no due: review date (≤30 days out): ${line:0:80}"
done < <(grep '^⏰' "$reminders" 2>/dev/null | grep -v '^⏰📌')

echo "-- met reminders (a ⏰ line's \`check: \`<command>\`\` exited 0; ask dima once to drop each) --"
# a reminder whose change had landed sat 35 days until a stray chore proved it by hand (@types/react, FRM-715)
tmo=$(command -v timeout || echo /opt/homebrew/bin/timeout)
met=$(grep '^⏰' "$reminders" 2>/dev/null | while IFS= read -r line; do
  cmd=$(printf '%s' "$line" | grep -o 'check: `[^`]*`' | head -1 | sed 's/^check: `//; s/`$//')
  [ -n "$cmd" ] && printf '%s\0%s\0' "$cmd" "${line:0:120}"
done | (cd "$HOME" && xargs -0 -n2 -P8 bash -c '
  "$0" 10 bash -c "$1" >/dev/null 2>&1; rc=$?
  case $rc in
    0) printf "⏰✅ met: %s — drop it?\n" "$2" ;;
    124) printf "⏰⌛ check hung past 10 s: %s\n" "$2" ;;
  esac' "$tmo"))
[ -n "$met" ] && echo "$met" || echo "none"

echo "-- fleet: live sessions · worktrees · codie prs --"
# the name is what SendMessage and the board use; a cwd count alone hid a peer editing frame (2026-09-27)
# a lane codie's desktop thread (a mods codie) is clio's, archived at its lane's end; any other interactive non-clio session is dima's: 👤, never on a stop list.
# the rest of the fleet (codies, sixth senses, probes) is summoned with --bg; crow is a desktop tab the halt stops, matched by name
live=$(jq -r '"\(.cwd // "?") · \(.name // "unnamed") · \(.entrypoint // .kind // "?")\(if (.name // "") | test("crow") then " · the fleet'"'"'s — the halt stops her" elif (.name // "") | test("^(⚡️?|🌗|🌘) |tilde") then " · the fleet'"'"'s, clio summoned it — the halt stops it" elif .kind == "interactive" and ((.name // "") | test("clio") | not) then " · 👤 dima'"'"'s — never stop" else "" end)"' "$HOME"/.claude/sessions/*.json 2>/dev/null | sort)
[ -n "$live" ] && echo "$live" || echo "no live sessions registered"
# a full boot starts crow (clio:boot step 4); a whole day ran without her once (9 Dec), a plain hint was skipped twice (17 Dec)
printf '%s\n' "$live" | grep -q 'crow' || fail "🐦‍⬛ crow is not running: a full boot starts her before the board (bun --cwd ~/frame crow:start opus --pane); only a mini boot skips her"
wt=$(git -C "$HOME/projects/bytes" worktree list 2>/dev/null | grep -v '^/Users/dima/projects/bytes ' )
[ -n "$wt" ] && echo "$wt" || echo "no bytes worktrees"
# a compact skips the two gh reads (~1 s): the pr watch holds what they would say
if [ -z "${COMPACT:-}" ]; then for repo in bytes frame; do
  prs=$(gh pr list -R "dvakatsiienko/$repo" --limit 200 --json number,title,headRefName --jq '.[] | select(.headRefName | test("^(codie|coder)/")) | "#\(.number) \(.headRefName) — \(.title)"' 2>/dev/null) || { fail "gh unreachable for $repo"; continue; } # read-both
  [ -n "$prs" ] && echo "$repo codie prs: $prs" || echo "$repo: no open codie prs"
done; fi

if [ -z "${COMPACT:-}" ]; then
echo "-- renovate + the apps lane (clio:evergreen) --"
for repo in bytes frame; do
  prs=$(gh pr list -R "dvakatsiienko/$repo" --search 'author:app/x-renovate' --json number,createdAt 2>/dev/null) || { fail "gh unreachable for renovate/$repo"; continue; }
  printf '%s' "$prs" | jq -r --arg r "$repo" 'if length == 0 then "\($r): 0" else "\($r): \(length) open · oldest \(min_by(.createdAt).createdAt[:10])" end'
  # renovate asks for hourly runs, but github fires few (25 h apart on 2–3 Dec); n8n wakes it every 6 h,
  # so 36 h of a still dashboard means it stopped (Mend sat silent on bytes 10-13 → 10-28; dima o16, 3 Dec)
  dash=$(gh issue list -R "dvakatsiienko/$repo" --author app/x-renovate --search 'Dependency Dashboard' --json updatedAt 2>/dev/null | jq -r 'max_by(.updatedAt).updatedAt // empty')
  if [ -z "$dash" ]; then
    fail "renovate/$repo: no x-renovate dashboard — renovate never ran there"
  elif [[ "$dash" < "$(date -u -v-36H +%Y-%m-%dT%H:%M:%SZ)" ]]; then
    fail "renovate/$repo: dashboard last touched $dash — renovate stopped (gh run list -R dvakatsiienko/$repo -w renovate)"
  fi
done
apps_line=$(jq -r --arg today "$(date +%Y-%m-%d)" '(map(.markedAt) | max) as $m
  | ($today | strptime("%Y-%m-%d") | mktime) as $t
  | ((10 - ($t | strftime("%u") | tonumber)) % 7) as $days
  | ($t - 6 * 86400 | strftime("%Y-%m-%d")) as $weekAgo
  | "apps lane: \(length) apps · last marked \($m) · " + (if $days == 0 and $m < $weekAgo then "DUE today" else "next run wednesday \($t + (if $days == 0 then 7 else $days end) * 86400 | strftime("%Y-%m-%d"))" end)' \
  "$HOME/frame/_clio/evergreen/sources.json") || fail "apps lane index unreadable"
echo "$apps_line"
security=$(gh pr list -R dvakatsiienko/frame --search 'author:app/x-renovate SECURITY in:title' --json number --jq length 2>/dev/null)
security=$((security + $(gh pr list -R dvakatsiienko/bytes --search 'author:app/x-renovate SECURITY in:title' --json number --jq length 2>/dev/null || echo 0)))
# the board's order is the pocket's, so an evergreen day is the first pocket item under the flyways or it gets dropped (10-07, 10-14, 10-21)
# one evergreen run a week, whatever its day: a run dir from the last 6 days means the week is done; a security pr between runs is merged alone (dima, 11 Dec: «never propose it again in a redundant way»)
last_run=$(find "$HOME/.local/state/clio/evergreen" -maxdepth 1 -name '20*' -type d 2>/dev/null | sort | tail -1)
last_run=${last_run##*/}
week_done=$([[ "$last_run" > "$(date -v-6d +%Y-%m-%d)" ]] && echo yes)
if [[ "$security" -gt 0 ]]; then
  echo "🛡️ $security renovate security pr(s): merged alone, never an evergreen turn"
fi
if [[ -n "$week_done" ]]; then
  echo "🧬 evergreen: this week's run is done ($last_run), none proposed"
elif [[ "$apps_line" == *"DUE today"* ]]; then
  seeded() { BACKLOG_CWD="$HOME/frame/_clio" backlog task list --plain -s open 2>/dev/null | grep -q '🧬 evergreen turn'; }
  if seeded; then
    echo "🧬 evergreen turn: first under the flyways — turn 2 is evergreen (clio:evergreen)"
  else
    # pocket-add exits 1 when its trailing pocket-check is red for any item, so the seed is judged by the pocket
    bun "$HOME/frame/_clio/script/pocket-add.ts" "🧬 evergreen turn — $(date +%Y-%m-%d)" --priority now --top --size xs --due "$(date +%Y-%m-%d)" -d "seeded by the boot digest: the apps lane due. run clio:evergreen; done when its § the day completes." >/dev/null 2>&1
    seeded && echo "🧬 evergreen turn: seeded first under the flyways — turn 2 is evergreen (clio:evergreen)" || fail "evergreen turn: pocket-add wrote nothing"
  fi
fi

fi

if [ -z "${COMPACT:-}" ]; then
echo "-- go vulns in x/go (bun run x-go:vuln, ~3 s) --"
vuln=$(cd "$HOME/frame" && bun run --silent x-go:vuln 2>&1)
vulns=$(printf '%s\n' "$vuln" | grep -c '^Vulnerability #')
if [ "$vulns" = 0 ] && ! printf '%s\n' "$vuln" | grep -q '^No vulnerabilities found'; then fail "x/go vuln scan did not finish: $(printf '%s\n' "$vuln" | tail -1 | cut -c1-160)"
elif [ "$vulns" = 0 ]; then echo "x/go: no reachable vulns"; else echo "x/go: $vulns reachable vulns — fixed in: $(printf '%s\n' "$vuln" | sed -n 's/.*Fixed in: //p' | sort -u | tr '\n' ' ')"; fi
else
# a compact waits on this hook: the network rows took 12 of its 18.6 s (FRM-483), and the running watches hold what they'd say
echo "-- skipped on a compact: codie prs, go vulns, repo fetch, ci reds, n8n tables, linear queues, the wish audit (each write is checked already), init ctx; the whole digest: boot-prefetch.sh --"
fi

echo "-- usage (x-mod-stash writes rate_limits to shelf/fleet/cc-usage-window.json on every session.measure, terminal and desktop) --"
jq -r --argjson now "$(date +%s)" '
  def left(t): ((t - $now) / 3600 | floor | tostring) + " h";
  # dima paces a week at ~15 % a day (100 / 7): the window started 7 days before its reset
  (.rate_limits.seven_day.resets_at // null) as $r
  | (if $r then (($now - ($r - 604800)) / 86400 * 100 / 7 | floor) else null end) as $pace
  | "weekly \(.rate_limits.seven_day.used_percentage // "?") % · pace \($pace // "?") % · resets in \(left($r // $now))"
  + " · 5h \(.rate_limits.five_hour.used_percentage // "?") %"
  + " · read " + ((($now - .written_at) / 60 | floor) as $m | if $m < 60 then "\($m) min ago" else "\($m / 60 | floor) h ago" end)
  + (if ($now - .written_at) > 1800 then " (stale: x-mod-stash writes it on every session.measure — `get_usage` is live)" else "" end)' "$HOME/.claude/shelf/fleet/cc-usage-window.json" 2>/dev/null \
  || fail "no usage file — x-mod-stash has not measured yet (shelf/fleet/cc-usage-window.json)"
# spare usage: from the week's third day, 20 points or more under his pace, with a day left to use them
jq -r --argjson now "$(date +%s)" '
  .rate_limits.seven_day as $w | ($w.resets_at // $now) as $r | (($now - ($r - 604800)) / 86400) as $day
  | select($day >= 2 and $r - $now > 86400 and ($day * 100 / 7) - ($w.used_percentage // 100) >= 20)
  | "🧰 spare usage this week: offer him one procedure off clio:system-checkup § optimize, with its price"' "$HOME/.claude/shelf/fleet/cc-usage-window.json" 2>/dev/null

"$HOME/frame/script/credit-run.sh" status || fail "credit-run.sh status did not run"

# git skips its own cleanup in silence while a dead lock stands: frame grew from 70 MB to 1.2 GB between 6 Oct and 29 Dec
echo "-- git weight (a dead cleanup lock, or over 300 MB of loose files) --"
heavy=0
for store in "$HOME/frame/.git" "$HOME"/projects/*/.git; do
  [ -d "$store/objects" ] || continue
  name=$(basename "$(dirname "$store")")
  [ -z "$(find "$store/objects/maintenance.lock" "$store/gc.pid" -mmin +1440 2>/dev/null)" ] || { heavy=1; fail "git cleanup is stuck in $name: a dead lock in $store: no git runs there → trash the lock, then maintenance run --task=gc"; }
  loose=$(git -C "$(dirname "$store")" count-objects -v 2>/dev/null | awk '$1=="size:"{print int($2/1024)}')
  [ "${loose:-0}" -le 300 ] || { heavy=1; fail "git in $name holds $loose MB of loose files: git -C $(dirname "$store") maintenance run --task=gc"; }
done
[ "$heavy" = 1 ] || echo "every repo is light"

echo "-- repos vs origin (behind-only on a clean main → pulled here; anything else → the reason it was not) --"
for repo in "$HOME/frame" "$HOME/projects/bytes"; do
  name=$(basename "$repo")
  [ -n "${COMPACT:-}" ] || git -C "$repo" fetch -q 2>/dev/null || { fail "fetch failed in $name"; continue; }
  counts=$(git -C "$repo" rev-list --left-right --count HEAD...@{upstream} 2>/dev/null)
  ahead=${counts%%	*}; behind=${counts##*	}
  if [ "$behind" = 0 ]; then
    [ "$ahead" = 0 ] && echo "$name: in sync" || echo "$name: ahead $ahead, push pending"
    continue
  fi
  # a lane swaps its running apps on its own hour; a pull here put newer files under a live server (24 Dec)
  [ -n "${COMPACT:-}" ] && { echo "$name: behind $behind, NOT pulled — a compact never pulls"; continue; }
  branch=$(git -C "$repo" branch --show-current)
  if [ "$branch" != main ] || [ "$ahead" != 0 ] || [ -n "$(git -C "$repo" status --porcelain --untracked-files=no)" ]; then
    echo "$name: behind $behind, NOT pulled — branch $branch · ahead $ahead · tracked changes: $(git -C "$repo" status --porcelain --untracked-files=no | wc -l | tr -d ' ')"
    continue
  fi
  old=$(git -C "$repo" rev-parse HEAD)
  git -C "$repo" pull -q --ff-only 2>/dev/null || { fail "ff-only pull refused in $name"; continue; }
  echo "$name: pulled +$behind"
  git -C "$repo" log --format='  - %s' "$old..HEAD"
  git -C "$repo" diff --quiet "$old" HEAD -- bun.lock && continue
  (cd "$repo" && bun install --frozen-lockfile --silent >/dev/null 2>&1) || { fail "bun install failed in $name after the pull"; continue; }
  echo "  installed (lockfile moved)"
  # a vite dev server keeps a failed import until it restarts (bytes #102), so every job served from this repo restarts
  for plist in "$HOME"/Library/LaunchAgents/com.dima.*.plist; do
    wd=$(plutil -extract WorkingDirectory raw "$plist" 2>/dev/null) || continue
    [[ "$wd" == "$repo"/* ]] || continue
    label=$(basename "$plist" .plist)
    launchctl kickstart -k "gui/$(id -u)/$label" && echo "  restarted $label" || fail "kickstart $label failed"
  done
done

if [ -z "${COMPACT:-}" ]; then
echo "-- ci + vercel reds, 48 h (watch-ci.sh --boot; --watch is the in-session monitor) --"
# the FAIL names the call that failed — a bare «could not query» sat next to a working gh twice (FRM-261)
wait "$ci_pid"; ci_exit=$?
cat "$EARLY/ci"
[ "$ci_exit" = 0 ] || fail "watch-ci --boot exited $ci_exit: $(grep . "$EARLY/ci-err" | tail -1 || echo 'no stderr')"

echo "-- n8n tables (blueprints trial: 🔴 ci watch rows unseen) --"
# the ci watch polls frame + bytes main every 5 min under pm2 (x-n8n); its rows replace a watch the boot has to re-arm
if n8n_out=$(timeout 30 ~/frame/script/op-run.sh bash -c '
  set -eo pipefail
  get() { curl -sf -H "X-N8N-API-KEY: $N8N_API_KEY" "http://${N8N_HOST:-localhost:5678}/api/v1/data-tables/$1/rows"; }
  get vZqYjgJqtQTWc9s9 | jq -r ".data[] | select(.seen != true) | \"🔴 \(.repo) · \(.workflow) · \(.failed_at) · \(.url)\""
' 2>&1); then
  printf '%s\n' "${n8n_out:-no unseen ci reds}"
else
  fail "n8n tables unreadable (x-n8n down? pm2 ls): $(printf '%s' "$n8n_out" | tail -1)"
fi
fi

# a project-scope plugin starts no monitors (code.claude.com/docs/en/plugins/loading, «Background monitors do not load»), so the boot arms both every time; n8n's ci rows above are the record, watch-ci is the wake, until an n8n → mod bridge lands
watches=$(ps -ax -o command | grep -c '[w]atch-pr.sh --watch\|[w]atch-ci.sh --watch' || true)
echo "watches: $watches of 2 running — the boot arms the missing ones (watch-once.sh), as every boot does"
# the fleet Chrome starts only on a read's need (fleet-chrome:start), never here: a start at every boot and compact left its window on dima's screen
curl -sf -m 2 http://127.0.0.1:9333/json/version >/dev/null && echo "fleet chrome: up" || echo "fleet chrome: off, started on a read's need"

if [ -z "${COMPACT:-}" ]; then
echo "-- app essentials (bytes/script/apps-essentials.ts, BYT-111; 🔴 = a gap to fold into today) --"
ESS="$HOME/projects/bytes/script/apps-essentials.ts"
if [ -f "$ESS" ]; then
  (cd "$HOME/projects/bytes" && node "$ESS" 2>&1 | tail -20)
else
  echo "bytes checker not found — skipped"
fi

echo "-- gh watch (every github issue/pr link in _reminders.md and mods/workarounds.md + every issue dima filed outside his repos: an open one gets a changedetector watch) --"
CD_STORE="$HOME/.local/share/x-changedetector/data/changedetection.json"
cd_key=$(jq -r '.settings.application.api_access_token // empty' "$CD_STORE" 2>/dev/null)
cd_json=$(timeout 10 curl -sf -H "x-api-key: $cd_key" http://127.0.0.1:7390/api/v1/watch) || cd_json=""
cd_issue_urls=$(printf '%s' "$cd_json" | jq -r '.[]?.url | sub("api.github.com/repos/"; "github.com/")' 2>/dev/null | grep -o 'https://github.com/[^/]*/[^/]*/\(issues\|pull\)/[0-9]*' | sort -u)
if [ -z "$cd_json" ]; then
  fail "gh watch: changedetector did not answer, no link was checked"
else
  gh_fails=$fails
  authored=$(timeout 15 gh search issues --author dvakatsiienko --state open --limit 100 --json url \
    --jq '.[].url | select(test("github.com/dvakatsiienko/") | not)' 2>/dev/null) ||
    fail "gh watch: the search for dima's issues did not answer"
  # «url reason» per unwatched url; a /pull/ link is watched under its /issues/ form
  gh_want=$( {
    grep -o 'https://github.com/[^/)]*/[^/)]*/\(issues\|pull\)/[0-9]*' "$HOME/frame/_clio/memory/_reminders.md" "$HOME/frame/home/.claude/plugin-x/mods/workarounds.md" |
      sed -E 's#^.*/([^/:]+):(https:.*)$#\2 linked from \1#'
    printf '%s\n' "$authored" | sed '/./!d; s/$/ filed by dima/'
  } | awk 'NR == FNR { seen[$1] = 1; next } { key = $1; sub("/pull/", "/issues/", key) } !seen[key]++' <(printf '%s\n' "$cd_issue_urls" | sed 's#/pull/#/issues/#') -)
  # 8 at a time; only a linked url needs a state read, the search returned open ones; a closed one is silent
  gh_out=$(printf '%s\n' "$gh_want" | grep . | xargs -P 8 -I{} sh -c '
    url=${1%% *} why=${1#* }
    if [ "$why" != "filed by dima" ]; then
      api=$(printf "%s" "$url" | sed -E "s#https://github.com/([^/]+)/([^/]+)/(issues|pull)/([0-9]+)#repos/\1/\2/issues/\4#")
      state=$(timeout 10 gh api "$api" --jq .state 2>/dev/null) || { echo "no state from github: $url"; exit 0; }
      [ "$state" = open ] || exit 0
    fi
    if timeout 20 bun run --cwd "$HOME/frame" --silent x-changedetector:watch-add "$url" --why "$why" >/dev/null 2>&1; then
      echo "👀 watch added: $url"
    else
      echo "watch-add failed: $url"
    fi
  ' _ {})
  while read -r line; do
    case "$line" in
      "") ;;
      "👀 "*) echo "$line" ;;
      *) fail "gh watch: $line" ;;
    esac
  done <<< "$gh_out"
  if [ -z "$gh_out" ] && [ "$fails" = "$gh_fails" ]; then
    echo "every followed issue is in changedetector"
  fi
fi

echo "-- x-changedetector (changed since last viewed; the key is the app's own, read from its datastore) --"
if [ -n "$cd_json" ]; then
  # a watched issue fixed upstream (closed completed, or a merged pr) leaves the list, named once;
  # a duplicate or an unmerged close stays: the problem is not solved
  # the checks run 8 at a time, like the watch adds above
  printf '%s\n' "$cd_issue_urls" | grep . | xargs -P 8 -I{} sh -c '
    api=$(printf "%s" "$1" | sed -E "s#https://github.com/([^/]+)/([^/]+)/(issues|pull)/([0-9]+)#repos/\1/\2/issues/\4#")
    [ "$(timeout 10 gh api "$api" --jq "if .pull_request then (.pull_request.merged_at != null) else (.state_reason == \"completed\") end" 2>/dev/null)" = "true" ] &&
      bun run --cwd "$HOME/frame" --silent x-changedetector:watch-remove "$1" >/dev/null 2>&1 &&
      echo "🗑️ fixed upstream, watch removed: $1"
  ' _ {}
  # the list carries `viewed`, never `last_viewed`: read by the second, every page that ever changed was unread for good
  printf '%s' "$cd_json" | jq -r '[to_entries[].value] as $w
    | ($w | map(select((.viewed | not) and (.last_changed // 0) > 0))) as $c
    | ($c[] | "🔭 \((.title // "") | split(" — why:")[0][0:70]) \(.url | sub("https://(api.github.com/repos|github.com)/"; "gh:") | sub("https://"; ""))"),
      "\($w | length) watched, \($c | length) changed since last viewed"'
else
  fail "x-changedetector: GET /api/v1/watch failed (app down, or the key in $CD_STORE moved)"
fi

echo "-- settings.json symlink --"
if [ -L "$HOME/.claude/settings.json" ]; then
  echo "symlink OK"
else
  fail "REAL FILE where the symlink belongs — silent divergence"
fi

echo "-- lane sweep (daily 13:20, what finished lanes left; what stays, with why: ~/.local/state/x/lane-sweep.json) --"
jq -er '. as $all | ("frame", "projects/bytes") as $repo | (to_entries[] | select(.key | endswith("/" + $repo)) | .value) // null | . as $v
  | if $v == null then "🔴 \($repo): no record" else
    (now - ($v.at | fromdateiso8601)) as $age
    | (if $age > 172800 then "🔴 no run for \($age / 3600 | floor) h, " elif ($v.isGreen | not) then "🔴 \($v.reds | join("; ")), " else "" end) as $bad
    | "\($bad)\($repo | split("/") | last): \($v.gone | length) gone, \($v.stays | length) stay, last run \($v.at)",
      ($v.stays[] | select(test("stays: changes in|on no remote")) | "  " + (capture("(?<name>[^/ ]+) stays: (?<why>.{0,60})") | "\(.name): \(.why)"))
    end' "$HOME/.local/state/x/lane-sweep.json" 2>/dev/null || echo "🔴 lane-sweep.json does not read"

echo "-- git-slim (agent shells fall back to brew's git silently, at about 20 % more cpu) --"
if slim_check=$("$(dirname "$0")/../../../script/git-slim.sh" --check 2>&1); then
  echo "$slim_check"
else
  fail "$slim_check"
fi
# --check reads the build, these read the door: this hook's shell gets it through BASH_ENV, the Bash tool through git-slim-path.sh
slim_door=$(command -v git)
case "$slim_door" in
  */git-slim/*) echo "door OK" ;;
  *) fail "git-slim: this shell's git is $slim_door, the door is off: BASH_ENV in settings.json" ;;
esac
jq -e '[.hooks.SessionStart[]?.hooks[]?.command] | any(test("git-slim-path"))' "$HOME/.claude/settings.json" >/dev/null ||
  fail "git-slim: the git-slim-path hook left settings.json, the Bash tool falls back to brew's git"

echo "-- runtime (a parked session keeps its binary, plugins and feature gates until a restart) --"
pid=$$; born=""
for _ in 1 2 3 4 5 6; do
  pid=$(ps -o ppid= -p "$pid" 2>/dev/null | tr -d ' '); [ -z "$pid" ] || [ "$pid" = 1 ] && break
  args=$(ps -o args= -p "$pid" 2>/dev/null)
  case "$args" in claude\ *|*/bin/claude\ *|*/bin/claude|*/versions/[0-9]*|*/claude-code/[0-9]*) born=$(ps -o lstart= -p "$pid"); age=$(ps -o etime= -p "$pid" | tr -d ' '); break;; esac
done
# the running build, read from its own path: the desktop app bundles its own cc, so `claude --version` names the cli's, not this one
ver=$(printf '%s' "$args" | grep -oE '(claude-code|versions)/[0-9]+\.[0-9]+\.[0-9]+' | head -1 | cut -d/ -f2)
[ -n "$born" ] && echo "process $pid up ${age} (since ${born}) · cc ${ver:-unknown}" || echo "process: not found in the parent chain"
# a `--bg` codie claims the daemon's pre-warmed spare; a day-old spare booted one without the repo AGENTS.md (2026-09-22)
live_pids=$(jq -r '.pid // empty' "$HOME"/.claude/sessions/*.json 2>/dev/null)
spares=0
while read -r spid slstart; do
  [ -z "$spid" ] && continue
  echo "$live_pids" | grep -qx "$spid" && continue
  spares=$((spares + 1))
  born_s=$(date -j -f '%a %b %d %T %Y' "$slstart" +%s 2>/dev/null || echo 0)
  hours=$(( ( $(date +%s) - born_s ) / 3600 ))
  flag=""; [ "$hours" -gt 6 ] && flag="⚠️ stale spare — a --bg codie claimed now boots without the repo AGENTS.md; refresh before spawning · "
  echo "${flag}warm spare $spid · born $slstart · age ${hours}h"
done < <(ps -o pid=,lstart=,command= -ax | awk '/claude bg-spare/ && !/awk/ {print $1, $2, $3, $4, $5, $6}')
[ "$spares" = 0 ] && echo "no warm spare"
# measured 2026-09-21: the loaded chain spawns at ~75.6k prompt tokens, the same spawn with no clio
# barrel at ~46.5k (base prompt + global ~/.claude + plugins). 60k sits between them, so the logged
# ctx is what separates «the model whiffed» from «the import chain broke» on the next red.
for attempt in 1 2; do
  if [ "$attempt" = 1 ]; then wait "$probe_pid"; else probe_run > "$EARLY/probe"; fi
  IFS=$'\t' read -r probe ctx < "$EARLY/probe"
  printf '%s\tattempt=%s\tctx=%s\treply=%s\n' "$(date +%FT%T)" "$attempt" "${ctx:-0}" "${probe:-nothing}" >> "$HOME/.claude/shelf/logs/barrel-probe.log"
  case "$probe" in *d03f3da*) break;; esac
done
if case "$probe" in *d03f3da*) true;; *) false;; esac; then
  echo "barrel probe: a fresh process loads the chain (d03f3da)"
elif [ "${ctx:-0}" -ge 60000 ]; then
  fail "barrel probe: the chain LOADED (ctx ${ctx}) yet two fresh calls answered '${probe}' — a model miss, not a broken import"
else
  fail "barrel probe: a fresh process cannot name d03f3da (ctx ${ctx:-0}, got: ${probe:-nothing}) — the import chain is broken"
fi
echo "📌 this hook proves the FILE chain in a fresh process; the running session proves itself at init step 1 — a stale gate in a parked process only that step sees"

fi

if [ -z "${COMPACT:-}" ]; then
echo "-- wish-loss audit (wish-cover --audit-week, reds only; each red fixed today) --"
wait "$audit_pid"; audit_out=$(cat "$EARLY/audit"); audit_exit=$(cat "$EARLY/audit-exit")
audit=$(printf '%s\n' "$audit_out" | grep -E $'\tred$')
if [ "$audit_exit" != 0 ] && [ "$audit_exit" != 2 ] && [ -z "$audit" ]; then fail "wish-loss audit did not finish: $(printf '%s\n' "$audit_out" | tail -1 | cut -c1-160)"
elif [ "$audit_exit" = 2 ]; then fail "wish-loss audit: $(printf '%s\n' "$audit_out" | grep -cE $'\tnot checked$') draft(s) not checked, linear or the pocket did not answer"
elif [ -n "$audit" ]; then printf '%s\n' "$audit" | sed 's/^/🔴 /'; else echo "no reds"; fi
fi

echo "-- test drives (bun run test-drive:check; a red runs clio:shape-test-drive § 4) --"
if out=$(bun "$HOME/frame/script/test-drive-list.ts" --check 2>&1); then
  echo "$out"
elif printf '%s\n' "$out" | head -1 | grep -q '^test-drive:check:'; then
  printf '%s\n' "$out" | head -1
  echo "🔴 $(printf '%s\n' "$out" | grep -c '^🔴') off contract:"
  printf '%s\n' "$out" | grep '^🔴' | head -6
else
  fail "test-drive:check could not run: $(printf '%s' "$out" | head -1)"
fi

echo "-- rest days (his days with no prompt; our dates move past them here, by themselves: clio:boot step 5) --"
if out=$(bun "$HOME/frame/script/date-gates-push.ts" --all 2>&1); then echo "$out"; else fail "date-gates:push could not run: $(printf '%s' "$out" | head -1)"; fi

echo "-- pocket (Backlog.md, _clio/script/pocket-check.ts; a red is drift to fix today, not a broken boot) --"
# the halt archives the day's done items; one it missed, done before today, is archived here (PK-349:W1251)
today=$(date +%Y-%m-%d)
for f in "$HOME"/frame/_clio/pocket/tasks/pk-*.md; do
  grep -qs '^status: done' "$f" || continue
  stamp=$(sed -n "s/^updated_date: '\([^']*\)'.*/\1/p" "$f")
  day=$(date -r "$(TZ=UTC date -j -f '%Y-%m-%dT%H:%M:%SZ' "$stamp" +%s 2>/dev/null)" +%Y-%m-%d 2>/dev/null)
  [[ -n "$day" && "$day" < "$today" ]] || continue
  id=$(sed -n 's/^id: //p' "$f")
  (cd "$HOME/frame/_clio" && backlog task archive "$id" >/dev/null 2>&1) && echo "📦 $id archived: done $day, missed by the halt"
done
if out=$(bun "$HOME/frame/_clio/script/pocket-check.ts" 2>&1); then
  echo "$out"
elif [ -n "$out" ] && [ -z "$(printf '%s\n' "$out" | grep -vE '^(🔴|🟡) ')" ]; then
  # a 🟡 line is a note beside the reds (linear not read), never a red of its own
  echo "🔴 $(printf '%s\n' "$out" | grep -c '^🔴 ') items off contract — \`bun ~/frame/_clio/script/pocket-check.ts\` lists them"
  printf '%s\n' "$out" | head -5
else
  fail "pocket-check could not run: $(printf '%s' "$out" | head -1)"
fi
echo "now: $(BACKLOG_CWD="$HOME/frame/_clio" backlog task list --plain --priority now 2>/dev/null | grep -c 'PK-') · ready: $(BACKLOG_CWD="$HOME/frame/_clio" backlog task list --plain --ready 2>/dev/null | grep -c 'PK-')"
for f in "$HOME"/frame/_clio/pocket/tasks/*.md; do
  grep -q '^status: waiting' "$f" || continue
  awk '/^id: /{id=$2} /SECTION:DESCRIPTION:BEGIN/{getline; print "⏸️ " id " · " $0; exit}' "$f"
done

# a compact skips these four linear reads (~1.4 s): the queues move on a sign or a dispatch, which the thread itself did
if [ -z "${COMPACT:-}" ]; then
echo "-- linear queues (signed = waiting for a lane; the list JSON carries no updatedAt, so no age; to sign needs a body read per ticket: n/a) --"
dispatch=0 list_err=""
for team in FRM BYT; do
  if listed=$(timeout 20 x linear list --team "$team" --label signed 2>&1); then
    dispatch=$((dispatch + $(printf '%s' "$listed" | jq '[.data.tickets[] | select(.stateType != "completed" and .stateType != "canceled" and .stateType != "started")] | length' 2>/dev/null || echo 0)))
  else
    list_err="$team: $(printf '%s' "$listed" | tail -1 | cut -c1-120)"
  fi
done
[ -z "$list_err" ] && echo "✍️ to sign: n/a · 🚀 to dispatch: $dispatch" || fail "linear queues: could not read — $list_err"
if back=$(timeout 20 x linear api 'query { issues(filter:{state:{type:{in:["unstarted","backlog","triage"]}}, description:{contains:"↩️ back to Todo"}}) { nodes { identifier description } } }' 2>&1) && ids=$(printf '%s' "$back" | jq -r '.data.issues.nodes | map(select((.description | split("\n")) as $l | ([$l | to_entries[] | select(.value | contains("↩️ back to Todo")) | .key] | max) as $at | $l[$at + 1:] | any(.[]; test("✍️ (re-)?signed")) | not)) | map(.identifier) | join(", ")' 2>/dev/null); then
  echo "↩️ back to Todo: ${ids:-none}"
else
  fail "linear queues: could not read — back to Todo: $(printf '%s' "$back" | tail -1 | cut -c1-120)"
fi
# the plan's slot after the pocket: the main lane's open tickets (body opens `lane: main`), top milestone first
if main_lane=$(timeout 20 x linear api 'query { issues(first: 50, filter:{state:{type:{nin:["completed","canceled"]}}, description:{startsWith:"lane: main"}}) { nodes { identifier projectMilestone { name sortOrder } } } }' 2>&1) && main_ids=$(printf '%s' "$main_lane" | jq -r '.data.issues.nodes | sort_by(.projectMilestone.sortOrder // 1e9) | map("\(.identifier) (\(.projectMilestone.name // "no milestone"))") | join(", ")' 2>/dev/null); then
  echo "main lane: ${main_ids:-none}"
else
  fail "linear queues: could not read — main lane: $(printf '%s' "$main_lane" | tail -1 | cut -c1-120)"
fi

fi

echo "-- flawlog (the day's file; the 🥊 pair rides the CST) --"
today="$HOME/.claude/shelf/flawlog/$(date +%Y-%m-%d)"
ls "$today"-*.md >/dev/null 2>&1 && echo "today's file exists" || echo "no file for today yet — open one at step 8"

# the starting-context digest (FRM-408): a trace that cannot be read is a note beside it, never a red of its own
init_ctx_digest() {
  local out
  if out=$(timeout 3 bun "${INIT_CTX_SCRIPT:-$HOME/frame/script/ctx-init-trace.ts}" digest 2>&1); then
    printf '%s\n' "$out"
  else
    echo "🟡 init-ctx trace could not run (or took over 3 s): $(printf '%s\n' "$out" | grep -m1 -i error | cut -c1-120)"
  fi
}
[ -z "${COMPACT:-}" ] && echo "-- init ctx (each thread's starting context, net of its first message; bun run ctx-init:trace) --"
[ -z "${COMPACT:-}" ] && init_ctx_digest

date +%s > "$STAMP"
if [ "$fails" -gt 0 ]; then
  echo "=== $fails check(s) FAILED — report them first, before any work ==="
  [ -n "$BOOT_STRICT" ] && exit 1
else
  echo "=== all checks green ==="
fi
exit 0

#!/bin/bash
# watch-pr — every open non-renovate pr in frame + bytes, and every cloud/* report branch, as lines.
# a pr prints when it first appears, when its head moves (a new commit), once per head when github calls it mergeable
# (mergeStateStatus CLEAN — «ready to merge»), and once per head when its checks are green but a
# required one never ran (BLOCKED; #120 sat green 2026-10-02 while review:clean had no run; loud only on a stamped head), and once per head when
# it conflicts with its base (DIRTY or CONFLICTING; bytes#126 sat conflicted over an hour, FRM-363). a cloud/* branch prints when it gains a commit: a cloud session sends no idle
# notice, so its brief ends by pushing its report there (x:crew-cloud). silence is the normal state.
# a line starting «~ » is quiet: watch-once logs it and never wakes on it. clio wakes only on a stamped head that is green or blocked, a red check or a conflict (dima's o42: 14 bare replies in one afternoon); the rest reaches her through the member's own [done]. a loud line waits until its state stood 30 min.
# the watch belongs to the pr, never to the codie that opened it (2026-09-28: #112 sat green 30 min
# after its codie's watch was stopped). a «ready» needs sixth sense's clean on that very head: a pr whose
# verified sha (written by sixth sense, or clio on a solo lane: `--verified`) differs prints «unverified delta» instead (#82 merged
# two commits past its clean, FRM-380); a pr with no sixth sense record prints «ready» as before.

REPOS="dvakatsiienko/frame dvakatsiienko/bytes"
SEEN="$HOME/.claude/shelf/seen/watch-pr-seen.json"
VERIFIED="$HOME/.claude/shelf/fleet/pr-verified.json"
mkdir -p "${SEEN%/*}" "${VERIFIED%/*}"
[ -s "$SEEN" ] || echo '{}' > "$SEEN"
[ -s "$VERIFIED" ] || echo '{}' > "$VERIFIED"

seen() { jq -r --arg k "$1" '.[$k] // ""' "$SEEN"; }
mark() { jq --arg k "$1" --arg v "$2" '.[$k] = $v' "$SEEN" > "$SEEN.tmp" && mv "$SEEN.tmp" "$SEEN"; }
verified() { jq -r --arg k "$1" '.[$k] // ""' "$VERIFIED"; }

# clio's net for a lane whose coordinator sleeps: a state is loud only once it has stood half an hour, since tilde
# lands or fixes it within minutes (the 24/7 retro: 44 wakes, none of the 16 while he was away needed her)
stands() {
  local kept; kept=$(seen "$1:since")
  [ "${kept%@*}" = "$2" ] || { kept="$2@$(date +%s)"; mark "$1:since" "$kept"; }
  [ $(($(date +%s) - ${kept##*@})) -ge "${WATCH_PR_STANDS_S:-1800}" ]
}

pass() {
  for r in $REPOS; do
    gh pr list -R "$r" --state open --json number,title,url,headRefOid,author,statusCheckRollup,mergeStateStatus,mergeable \
      --jq '.[] | select(.author.login != "app/x-renovate") | .mergeStateStatus as $ms
        | [.number, .headRefOid[0:8], .url, .title,
           ([.statusCheckRollup | group_by([.workflowName, .name // .context])[] | max_by(.startedAt) | (.conclusion // .state // .status)] | if length == 0 then "none"
             elif all(. == "SUCCESS" or . == "SKIPPED" or . == "NEUTRAL") then
               (if $ms == "CLEAN" then "green" elif $ms == "BLOCKED" then "blocked" else "pending" end)
             elif any(. == "FAILURE" or . == "ERROR" or . == "TIMED_OUT" or . == "CANCELLED" or . == "STARTUP_FAILURE" or . == "ACTION_REQUIRED") then "red" else "pending" end),
           (if $ms == "DIRTY" or .mergeable == "CONFLICTING" then "conflict" else "-" end)]
        | @tsv' 2>/dev/null |
      while IFS=$'\t' read -r n sha url title state conflict; do
        key="$r#$n"
        if [ "$(seen "$key:head")" != "$sha" ]; then
          if [ -n "$(seen "$key:head")" ]; then echo "~ 🟡 ${r#*/}#$n new commit $sha · $title · $url"
          else echo "~ 🔵 ${r#*/}#$n opened on $sha · $title · $url"; fi
          mark "$key:head" "$sha"
        fi
        # keyed on head and verified sha both: a clean that lands after a delta line still prints «ready»
        v=$(verified "$key")
        if [ "$state" = green ] && [ "$(seen "$key:green")" != "$sha@$v" ]; then
          if [ -z "$v" ]; then
            echo "~ 🟢 ${r#*/}#$n green on $sha, no stamp yet · $title · $url"
          elif [ "${v:0:8}" = "$sha" ] && ! stands "$key:green" "$sha"; then
            continue
          elif [ "${v:0:8}" != "$sha" ]; then
            echo "~ 🟠 ${r#*/}#$n verified ${v:0:8}, head $sha: unverified delta — sixth sense never saw this head · $title · $url"
          else
            echo "🟢 ${r#*/}#$n green on $sha, ready to merge · $title · $url"
          fi
          mark "$key:green" "$sha@$v"
        fi
        if [ "$state" = red ] && [ "$(seen "$key:red")" != "$sha" ] && stands "$key:red" "$sha"; then
          echo "🔴 ${r#*/}#$n red check on $sha · $title · $url"
          mark "$key:red" "$sha"
        fi
        if [ "$conflict" = conflict ] && [ "$(seen "$key:conflict")" != "$sha" ] && stands "$key:conflict" "$sha"; then
          echo "🔴 ${r#*/}#$n conflict on $sha — it cannot merge until it is rebased onto its base · $title · $url"
          mark "$key:conflict" "$sha"
        fi
        if [ "$state" = blocked ] && [ "$(seen "$key:blocked")" != "$sha@$v" ]; then
          quiet="~ "; [ "${v:0:8}" = "$sha" ] && quiet=
          [ -z "$quiet" ] && ! stands "$key:blocked" "$sha" && continue
          echo "${quiet}🟠 ${r#*/}#$n checks green on $sha but merge BLOCKED — a required check never ran on this head · $title · $url"
          mark "$key:blocked" "$sha@$v"
        fi
      done
    gh api "repos/$r/branches?per_page=100" \
      --jq '.[] | select(.name | startswith("cloud/")) | [.name, .commit.sha[0:8]] | @tsv' 2>/dev/null |
      while IFS=$'\t' read -r b sha; do
        key="$r@$b"
        if [ "$(seen "$key")" != "$sha" ]; then
          echo "☁️ ${r#*/} $b → $sha · a cloud session pushed its report"
          mark "$key" "$sha"
        fi
      done
  done
}

case "${1:---watch}" in
  --verified)
    usage="usage: watch-pr.sh --verified <owner/repo> <pr> <head sha> [--security <sha>] [--by clio]"
    repo=$2 pr=$3 head=$4 by="" security=""
    [[ "$repo" == */* && "$pr" =~ ^[0-9]+$ && "$head" =~ ^[0-9a-f]{8,40}$ ]] || { echo "$usage" >&2; exit 2; }
    shift 4
    while [ $# -gt 0 ]; do
      case "$1" in
        --by) [ "${2:-}" = clio ] && [ -z "$by" ] || { echo "$usage" >&2; exit 2; }; by=clio; shift 2 ;;
        --security) [[ "${2:-}" =~ ^[0-9a-f]{8,40}$ ]] && [ -z "$security" ] || { echo "$usage" >&2; exit 2; }; security=$2; shift 2 ;;
        *) echo "$usage" >&2; exit 2 ;;
      esac
    done
    # no :by key means sixth sense; a later sixth sense clean drops clio's name.
    # :security is the sha the one /security-review ran on; a later clean without it keeps it, the pass is never rerun
    jq --arg k "$repo#$pr" --arg v "$head" --arg by "$by" --arg sec "$security" \
      '.[$k] = $v | (if $by == "" then del(.[$k + ":by"]) else .[$k + ":by"] = $by end)
        | (if $sec == "" then . else .[$k + ":security"] = $sec end)' \
      "$VERIFIED" > "$VERIFIED.tmp" && mv "$VERIFIED.tmp" "$VERIFIED" \
      && echo "verified: $head on $repo#$pr${by:+ by $by}${security:+, security on $security}" ;;
  # a stamp written in error goes whole: the clean, its :by and its :security, one pr only (FRM-414)
  --unverify)
    repo=$2 pr=$3
    [[ $# -eq 3 && "$repo" == */* && "$pr" =~ ^[0-9]+$ ]] || { echo "usage: watch-pr.sh --unverify <owner/repo> <pr>" >&2; exit 2; }
    jq -e --arg k "$repo#$pr" 'has($k) or has($k + ":by") or has($k + ":security")' "$VERIFIED" >/dev/null \
      || { echo "no stamp on $repo#$pr" >&2; exit 1; }
    jq --arg k "$repo#$pr" 'del(.[$k], .[$k + ":by"], .[$k + ":security"])' \
      "$VERIFIED" > "$VERIFIED.tmp" && mv "$VERIFIED.tmp" "$VERIFIED" \
      && echo "unverified: $repo#$pr" ;;
  --once) pass ;;
  --watch) while true; do pass; sleep 60; done ;;
esac

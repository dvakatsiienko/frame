#!/bin/sh
# runs the free research lanes on one brief, in parallel: an exa agent run and a parallel.ai core run.
# usage: bun run research:lanes <brief.md> [out-dir] — the opus lane is an Agent the caller spawns beside it.
# the papers lane (the neuroarxiv skill) is the caller's too: the brief says yes or no, and a yes stays owed in the log.
# writes <out>/exa.md and <out>/parallel.md, then prints one line per lane: status, seconds, chars, cost.
set -u
self=$(cd "$(dirname "$0")" && pwd)/$(basename "$0")
# x verify red sets it on both its runs: a mutant of this script, or of a test calling it, must never pay for a lane
if [ "${X_VERIFY:-}" = 1 ]; then
  echo "research-lanes: X_VERIFY is set, a verify run: no exa or parallel call, skipped"
  exit 0
fi

if [ "${1:-}" = "--lane" ]; then
  lane=$2 brief=$3 out=$4 s=$(date +%s)
  case $lane in
    exa)
      body=$(jq -n --rawfile q "$brief" '{query: $q, effort: "medium"}')
      id=$(curl -s https://api.exa.ai/agent/runs -H "x-api-key: $EXA_API_KEY" -H 'Content-Type: application/json' -d "$body" | jq -r '.id // empty')
      [ -n "$id" ] || { echo "exa: create failed"; exit 1; }
      while :; do
        sleep 15
        curl -s "https://api.exa.ai/agent/runs/$id" -H "x-api-key: $EXA_API_KEY" > "$out/exa.json"
        case $(jq -r .status "$out/exa.json") in queued|running) ;; *) break ;; esac
      done
      jq -r '.output.text // ""' "$out/exa.json" > "$out/exa.md"
      echo "exa: $(jq -r .status "$out/exa.json") · $(( $(date +%s) - s )) s · $(wc -c < "$out/exa.md" | tr -d ' ') chars · \$$(jq -r '.costDollars.total // "?"' "$out/exa.json")"
      ;;
    parallel)
      parallel-cli research run --processor core --text -o "$out/parallel" -f "$brief" > "$out/parallel.log" 2>&1
      code=$?
      echo "parallel: exit $code · $(( $(date +%s) - s )) s · $(wc -c < "$out/parallel.md" 2>/dev/null | tr -d ' ') chars · ¢ unsettled"
      exit $code
      ;;
  esac
  exit 0
fi

brief=${1:?usage: research-lanes <brief.md> [out-dir]}
[ -s "$brief" ] || { echo "research-lanes: no brief at $brief" >&2; exit 1; }
# a recipe's lanes launch only after dima's word on today's groom (clio:shape-recipe step 0)
brief_abs=$(cd "$(dirname "$brief")" && pwd)/$(basename "$brief")
case $brief_abs in
  */recipes/*/last/*)
    name=${brief_abs##*/recipes/}
    recipe=${brief_abs%/recipes/*}/recipes/${name%%/*}
    groomed=$(awk 'NR > 1 && /^---$/ { exit } /^groomed:/ { sub(/^groomed:[ \t]*/, ""); sub(/\r$/, ""); sub(/[ \t]+#.*$/, ""); sub(/[ \t]+$/, ""); gsub(/["'\''`]/, ""); print; exit }' "$recipe/recipe.md" 2>/dev/null)
    [ "$groomed" = "$(date +%F) (dima)" ] || {
      echo "research-lanes: recipe $(basename "$recipe") is groomed ${groomed:-never}, not today — groom it with dima first (clio:shape-recipe step 0)" >&2
      exit 2
    }
    # the shared vectors ride every recipe brief, built by recipe:brief and marked with their hash (dima o73)
    grep -Eq '^<!-- shared-vectors: [0-9a-f]{64} -->$' "$brief" || {
      echo "research-lanes: $brief carries no shared vectors — build it with bun run recipe:brief ${name%%/*}" >&2
      exit 2
    }
    # a recipe files no log entry, so its owed papers are kept beside the run: an earlier day's debt stops the next one
    owed_dir=$recipe/last
    for owed in "$owed_dir"/papers-owed-*; do
      [ -f "$owed" ] || continue
      case $owed in *papers-owed-"$(date +%F)"-*) continue ;; esac
      [ -s "$(cat "$owed")/papers.md" ] || {
        echo "research-lanes: recipe $(basename "$recipe") still owes the papers of its last run: run the neuroarxiv skill by name on that brief and write $(cat "$owed")/papers.md" >&2
        exit 2
      }
    done
    ;;
esac
# dima, 28 Dec: neuroarxiv was named in the skill and never ran, so the brief decides it out loud
grep -Eq '^papers: (yes$|no — .*[[:alnum:]])' "$brief" || {
  echo "research-lanes: $brief has no «papers: yes» or «papers: no — <why>» line. yes for how something is built or works (agents, coordination, memory, skills, testing, algorithms); no only for casual ones (cooking, games, picking an app); in doubt, yes" >&2
  exit 2
}
out=${2:-$(dirname "$brief")/lanes-$(date +%H%M%S)}
mkdir -p "$out"
op="$(dirname "$self")/op-run.sh"
# a one-off research reads the log's newest entries on its topics and files its own entry; a recipe keeps its own record
log="$(dirname "$self")/research-log.ts"
lane_brief=$brief
# a test's copy of this script runs without the log beside it
[ -f "$log" ] && case $brief_abs in
  */recipes/*/last/*) ;;
  *)
    bun "$log" check || exit 2
    # its own name: an out dir beside the brief would truncate the brief before cat reads it
    lane_brief="$out/lane-brief.md"
    { cat "$brief"; bun "$log" prior "$brief"; } > "$lane_brief" || exit 2
    entry=$(bun "$log" stub "$brief") || exit 2
    echo "research-log: $entry — fill its summary and verdict when the research lands"
    ;;
esac
papers_owed=
grep -q '^papers: yes$' "$brief" && papers_owed="papers: owed — run the neuroarxiv skill by name on this brief now (its explicit call, no self-judge) and write $out/papers.md; the research is not done without it"
[ -z "$papers_owed" ] || echo "$papers_owed"
[ -z "$papers_owed" ] || [ -z "${owed_dir:-}" ] || (cd "$out" && pwd) > "$owed_dir/papers-owed-$(date +%F)-$$"
timeout 1200 "$op" "$self" --lane exa "$lane_brief" "$out" > "$out/exa.status" 2>&1 &
exa=$!
timeout 900 "$op" "$self" --lane parallel "$lane_brief" "$out" > "$out/parallel.status" 2>&1 &
par=$!
failed=0
wait $exa || failed=1
wait $par || failed=1
cat "$out/exa.status" "$out/parallel.status"
echo "out: $out"
[ -z "$papers_owed" ] || [ -s "$out/papers.md" ] || echo "$papers_owed"
# a fan-out that ran nothing must not read green: any failed lane fails the run
exit $failed

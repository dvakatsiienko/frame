#!/bin/bash
# watch-ci — failed github actions runs + failed vercel and railway deploys, as lines.
# --boot   one pass over the last 48 h, prints every red (the boot digest calls it)
# --watch  loops every 5 min, prints only reds not seen before; silence is the normal state,
#          so a Monitor on it costs the session nothing until something is actually red.
# vercel webhooks are pro-only, so polling is the only door on this plan (measured 2026-09-18).
# a red counts only while it is the LATEST run of its branch+workflow (a fixed branch stops
# reporting the run it replaced); "no run at all" is NOT covered here.

MODE=${1:---boot}
SEEN="$HOME/.claude/shelf/seen/ci-seen.json"
REPOS="dvakatsiienko/frame dvakatsiienko/bytes"
mkdir -p "${SEEN%/*}"
[ -s "$SEEN" ] || echo '[]' > "$SEEN"

reds() {
  local since_iso since_ms
  since_iso=$(date -u -v-48H '+%Y-%m-%dT%H:%M:%SZ')
  since_ms=$(( ( $(date +%s) - 48 * 3600 ) * 1000 ))
  for r in $REPOS; do
    # every page: bytes alone runs about 270 in 48 h. a cancelled run never stands for the one it replaced
    { gh api --paginate "repos/$r/actions/runs?created=>$since_iso&per_page=100" --jq '.workflow_runs[]' 2>/dev/null || echo unreachable; } \
      | jq -rs '[.[] | select(.conclusion != null and .conclusion != "cancelled")] | group_by(.head_branch + "|" + .name) | map(max_by(.created_at)) | .[]
            | select(.conclusion != "success" and .conclusion != "skipped")
            | "gh:\(.id)\t\(.repository.name) · \(.name) · \(.head_branch) · \(.conclusion) · \(.html_url)"' 2>/dev/null \
      || printf 'fail:gh:%s\t🚨 gh unreachable for %s\n' "$r" "$r"
  done
  # railway tells github its deploy state, and no workflow reads it: three failed in a row on 2026-12-21, seen by dima first
  local id deployments deploys
  if deployments=$(gh api "repos/dvakatsiienko/bytes/deployments?per_page=40" 2>/dev/null); then
    for id in $(printf '%s' "$deployments" \
      | jq -r '[.[] | select(.creator.login == "railway-app[bot]")] | group_by(.environment) | map(max_by(.created_at)) | .[].id'); do
      gh api "repos/dvakatsiienko/bytes/deployments/$id/statuses?per_page=1" 2>/dev/null \
        | jq -r --arg id "$id" '.[] | select(.state == "failure" or .state == "error") | "rw:\($id)\t\(.environment) · railway · \(.state) · \(.log_url)"'
    done
  else
    printf 'fail:railway\t🚨 railway deploys unreadable\n'
  fi
  # vercel's answer is caught first: jq on an empty one exits 0 and read as green
  if deploys=$(timeout 30 vercel ls --all --limit 40 --json 2>/dev/null) && [ -n "$deploys" ]; then
    printf '%s' "$deploys" \
      | jq -r --argjson s "$since_ms" '[.deployments[] | select(.createdAt > $s)] | group_by(.name + "|" + (.target // "")) | map(max_by(.createdAt)) | .[]
          | select(.state == "ERROR")
          | "vc:\(.url)\t\(.name) · vercel \(.target) · ERROR · https://\(.url)"' 2>/dev/null \
      || printf 'fail:vercel\t🚨 vercel answer unreadable\n'
  else
    printf 'fail:vercel\t🚨 vercel unreachable\n'
  fi
}

case "$MODE" in
  --boot)
    out=$(reds); n=$(printf '%s' "$out" | grep -c .)
    [ "$n" -eq 0 ] && echo "ci + vercel: no reds in 48 h" || printf '%s\n' "$out" | cut -f2
    printf '%s' "$out" | grep -q '^fail:' && exit 1
    exit 0
    ;;
  --watch)
    while true; do
      out=$(reds)
      # an outage's id leaves the list once it is over, so the next one is said too
      jq --arg out "$out" 'map(select((startswith("fail:") | not) or (. as $id | $out | contains($id))))' "$SEEN" > "$SEEN.tmp" && mv "$SEEN.tmp" "$SEEN"
      printf '%s\n' "$out" | while IFS=$'\t' read -r id line; do
        [ -n "$id" ] || continue
        if ! jq -e --arg id "$id" 'index($id)' "$SEEN" >/dev/null; then
          # a member reads its own branch's run before it lands, so that red goes to the quiet log
          case $line in
            *" · CI · codie/"* | *" · review · codie/"*) echo "~ 🔴 $line" ;;
            *) echo "🔴 $line" ;;
          esac
          jq --arg id "$id" '. + [$id] | .[-200:]' "$SEEN" > "$SEEN.tmp" && mv "$SEEN.tmp" "$SEEN"
        fi
      done
      sleep 300
    done
    ;;
esac

# measure.sh [pairs, 1] [kiri's memory cap, 6g]: x's go suite on HEAD of ~/frame, in the vm and in kiri by turns.
# each run prints its wall, cpu, peak and after-run memory; a minute after the last one, what both hold at rest
cd "$(dirname "$0")" || exit 1
pairs=${1:-1} memory=${2:-6g}
lima_vz() { lsof -t ~/.lima/vm-go-test/disk 2>/dev/null | head -1; }
kiri_pids() { { pgrep -f "com.apple.Virtualization.VirtualMachine" | grep -vx "$(lima_vz)"; pgrep -f "/.kiri/|Kiri.app|kiri daemon"; } | sort -u | paste -sd, -; }
lima_pids() { echo "$(lima_vz),$(cat ~/.lima/vm-go-test/ha.pid)"; }
cpu() { ps -o time= -p "$1" | awk '{n=split($1,p,":");s=0;for(i=1;i<=n;i++)s=s*60+p[i];t+=s}END{printf "%.1f",t}'; }
rss() { ps -o rss= -p "$1" | awk '{t+=$1}END{printf "%d",t/1024}'; }
now() { perl -MTime::HiRes=time -e 'printf "%.2f",time'; }
export GIT_CONFIG_GLOBAL=/dev/null
sha=$(git -C ~/frame rev-parse HEAD)
git -C ~/frame merge-base --is-ancestor "$sha" main || { echo "HEAD is not on local main, the only branch kiri fetches" >&2; exit 2; }
[ -z "$(git -C ~/frame --no-optional-locks status --porcelain -- x/go)" ] || { echo "x/go has unsaved edits: the vm would test them, kiri would not" >&2; exit 2; }
logs=$(mktemp -d "${TMPDIR:-/tmp}/kiri-measure.XXXX")

# measured <vm|kiri> <n> <command…>: the pids are read at each sample, since kiri's engine starts with its run
measured() {
  local side=$1 n=$2 pids=lima_pids; shift 2
  [ "$side" = vm ] || pids=kiri_pids
  local cpu_before started code ended
  cpu_before=$(cpu "$($pids)"); started=$(now)
  echo 0 > "$logs/peak"
  while :; do
    held=$(rss "$($pids)"); [ "$held" -le "$(cat "$logs/peak")" ] || echo "$held" > "$logs/peak"
    sleep 1
  done &
  local sampler=$!
  "$@" > "$logs/$side-$n.log" 2>&1; code=$?
  ended=$(now); kill $sampler; wait $sampler 2>/dev/null
  held=$(rss "$($pids)"); peak=$(cat "$logs/peak"); [ "$held" -le "$peak" ] || peak=$held
  echo "$side $n exit $code wall $(echo "$ended-$started" | bc) cpu $(echo "$(cpu "$($pids)")-$cpu_before" | bc) peak $peak MB after $held MB | $(grep -E '^(ok|FAIL)' "$logs/$side-$n.log" | head -1)"
}
in_vm() { (cd ~/frame/x/go && TEST_VM_GO_REPORT=$logs/leg ../../script/test-vm-go.sh go test ./... -count=1); }

echo "${sha:0:8} on both sides, kiri capped at $memory, logs in $logs"; uptime
for i in $(seq "$pairs"); do
  measured vm "$i" in_vm
  echo "     ran on: $(cut -f1,3 "$logs/leg")"
  measured kiri "$i" bash run-kiri.sh "$sha" "$memory" go test ./... -count=1 -parallel 7
done
sleep 60
echo "at rest after 1 min: vm $(rss "$(lima_pids)") MB, kiri $(rss "$(kiri_pids)") MB ($(kiri engine status | head -1))"; uptime

lima_vz() { lsof -t ~/.lima/vm-go-test/disk 2>/dev/null | head -1; }
kiri_pids() { { pgrep -f "com.apple.Virtualization.VirtualMachine" | grep -vx "$(lima_vz)"; pgrep -f "/.kiri/|Kiri.app|kiri daemon"; } | sort -u | paste -sd, -; }
lima_pids() { echo "$(lima_vz),$(cat ~/.lima/vm-go-test/ha.pid)"; }
cpu() { ps -o time= -p "$1" | awk '{n=split($1,p,":");s=0;for(i=1;i<=n;i++)s=s*60+p[i];t+=s}END{printf "%.1f",t}'; }
rss() { ps -o rss= -p "$1" | awk '{t+=$1}END{printf "%d",t/1024}'; }
now() { perl -MTime::HiRes=time -e 'printf "%.2f",time'; }
export GIT_CONFIG_GLOBAL=/dev/null
echo "kiri pids $(kiri_pids) | lima pids $(lima_pids)"; uptime
for i in 1 2 3; do
  b=$(cpu "$(lima_pids)"); s=$(now)
  (cd ~/frame/x/go && TEST_VM_GO_REPORT=/tmp/kiri-vmrep ../../script/test-vm-go.sh go test ./... -count=1) > vm-$i.log 2>&1; c=$?
  e=$(now); a=$(cpu "$(lima_pids)"); echo "vm   $i exit $c wall $(echo "$e-$s"|bc) cpu $(echo "$a-$b"|bc) rss $(rss "$(lima_pids)") MB | $(grep -E '^(ok|FAIL)' vm-$i.log | head -1) | $(cut -f1,3 /tmp/kiri-vmrep)"
  b=$(cpu "$(kiri_pids)"); s=$(now)
  bash run-kiri.sh go test ./... -count=1 -parallel 7 > kiri-$i.log 2>&1; c=$?
  e=$(now); a=$(cpu "$(kiri_pids)"); echo "kiri $i exit $c wall $(echo "$e-$s"|bc) cpu $(echo "$a-$b"|bc) rss $(rss "$(kiri_pids)") MB | $(grep -E '^(ok|FAIL)' kiri-$i.log | head -1)"
done; uptime

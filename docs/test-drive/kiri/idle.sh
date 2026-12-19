. ./lib.sh
for m in 1 3 6; do sleep $([ $m = 1 ] && echo 60 || { [ $m = 3 ] && echo 120 || echo 180; }); echo "idle ${m} min: kiri $(rss "$(kiri_pids)") MB ($(kiri engine status | head -1)), vm $(rss "$(lima_pids)") MB"; done
export GIT_CONFIG_GLOBAL=/dev/null; s=$(now); bash run-kiri.sh go test ./... -count=1 -parallel 7 > kiri-cold.log 2>&1; echo "kiri from sleep exit $? wall $(echo "$(now)-$s"|bc)"

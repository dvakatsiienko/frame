# run-kiri.sh <sha> <memory cap, 6g> <command…>: runs the command in kiri on that commit of local main
sha=$1 memory=$2; shift 2
docker run --rm --cpus 4 --memory "$memory" -v "$HOME/frame:/src:ro" -v "$HOME/frame/docs/test-drive/kiri/inside.sh:/inside.sh:ro" -v kiri-go-home:/home/runner/work -e GOCACHE=/home/runner/work/gocache -e GOPATH=/home/runner/work/gopath -e GIT_CONFIG_COUNT=1 -e GIT_CONFIG_KEY_0=safe.directory -e 'GIT_CONFIG_VALUE_0=*' frame-go-test bash /inside.sh "$sha" "$@"

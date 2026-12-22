#!/bin/bash
# one piece task's go suite: x's in the vm `vm-go-test` through the cpu budget, which logs its row and its leg in x's own log,
# sline's on the mac in an empty HOME; extra args after the suite reach go test; refused with a version turbo keys on unset, so no run stores a green under none (FRM-740)
set -euo pipefail
for key in X_TURBO_GIT X_TURBO_GO X_TURBO_BUN X_TURBO_NODE X_TURBO_CLAUDE; do
    [ -n "${!key:-}" ] || {
        echo "turbo-go: $key unset; run through \`bun run turbo\`, which keys the cache on it" >&2
        exit 2
    }
done
root=$(cd "$(dirname "$0")/.." && pwd)
case ${1:-} in
x-go) cd "$root/x/go" && GIT_CONFIG_GLOBAL=/dev/null GOFLAGS=-buildvcs=false exec ../../script/test-cpu-budget.sh --log-only x-go go test -count=1 ./... ;;
sline)
    # an empty HOME, as every vitest task gets: a test that reads ~ would store a green the inputs never held. go's caches stay
    # where the real HOME keeps them, read before the swap, so nothing downloads or builds cold
    cd "$root/home/.claude/sline"
    GOCACHE=$(go env GOCACHE) GOMODCACHE=$(go env GOMODCACHE) GOPATH=$(go env GOPATH)
    export GOCACHE GOMODCACHE GOPATH
    home=$(mktemp -d "${TMPDIR:-/tmp}/turbo-go-home.XXXXXX")
    trap 'rm -rf "$home"' EXIT
    shift
    HOME=$home go test -count=1 "$@" ./...
    ;;
*)
    echo 'turbo-go: name a suite: x-go, sline' >&2
    exit 2
    ;;
esac

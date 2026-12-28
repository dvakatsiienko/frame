#!/bin/bash
# turbo, as every frame caller runs it: one cache for the main checkout, each worktree and the push copy, from the repo's
# common git dir (a cacheDir in turbo.json turns worktree sharing off), telemetry off, and the tool versions a task's result
# rests on in the env turbo keys on (FRM-740)
set -euo pipefail
repo=$(git rev-parse --path-format=absolute --git-common-dir)
export TURBO_CACHE_DIR=${TURBO_CACHE_DIR:-$(dirname "$repo")/.turbo/cache}
export TURBO_TELEMETRY_DISABLED=1 TURBO_NO_UPDATE_NOTIFIER=1
X_TURBO_GIT=${X_TURBO_GIT:-$(git --version 2>/dev/null || true)}
X_TURBO_GO=${X_TURBO_GO:-$(go env GOVERSION 2>/dev/null || true)}
X_TURBO_BUN=${X_TURBO_BUN:-$(bun --version 2>/dev/null || true)}
X_TURBO_CLAUDE=${X_TURBO_CLAUDE:-$(claude --version 2>/dev/null | awk 'NR == 1 { print $1 }' || true)}
# tools the tests run, never the runner: one that is missing keys as empty, and no run is refused for it. two tests run the mac's own jq
# and zsh, so both stand in the key
X_TURBO_PYTHON=${X_TURBO_PYTHON:-$(python3 --version 2>/dev/null || true)}
X_TURBO_JQ=${X_TURBO_JQ:-$( (jq --version; /usr/bin/jq --version) 2>/dev/null | tr '\n' ' ' || true)}
X_TURBO_ZSH=${X_TURBO_ZSH:-$( (zsh --version; /bin/zsh --version) 2>/dev/null | tr '\n' ' ' || true)}
X_TURBO_DUCKDB=${X_TURBO_DUCKDB:-$(duckdb --version 2>/dev/null || true)}
export X_TURBO_GIT X_TURBO_GO X_TURBO_BUN X_TURBO_CLAUDE X_TURBO_PYTHON X_TURBO_JQ X_TURBO_ZSH X_TURBO_DUCKDB
# keys of one task each, never global: herdr's types the typecheck reads from outside the repo, and the staged list that picks a commit's
# related tests
# with no herdr (an empty HOME, ci) or no index each hashes nothing, never a failed run under pipefail
X_TURBO_HERDR=$({ cat "${HERDR_APP_HOME:-${HOME:-}/.config/herdr-app}"/*.d.ts 2>/dev/null || true; } | git hash-object --stdin)
X_TURBO_STAGED=$({ git diff --cached --name-status -M 2>/dev/null || true; } | git hash-object --stdin)
export X_TURBO_HERDR X_TURBO_STAGED
# --keys prints the versions alone, for the proof (script/turbo-proof.ts)
[ "${1:-}" != --keys ] || { env | grep '^X_TURBO_'; exit 0; }
# turbo's own binary, from the package beside its real folder: the .bin shim starts node first, 70 ms a call against 11
case $(uname -m) in arm64 | aarch64) cpu=arm64 ;; *) cpu=64 ;; esac
package=$(cd "$(dirname "$0")/../node_modules/turbo" && pwd -P)
exec "$package/../@turbo/$(uname -s | tr '[:upper:]' '[:lower:]')-$cpu/bin/turbo" "$@"

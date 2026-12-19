set -u
cd ~/work
commit=$1; shift
[ -d frame.git ] || git clone -q --bare /src frame.git
git -C frame.git fetch -q /src "+refs/heads/main:refs/heads/main" 2>/dev/null
[ -d tree ] || git -C frame.git worktree add -q --detach ~/work/tree "$commit"
git -C tree checkout -q --detach --force "$commit" && git -C tree clean -ffdxq -e /node_modules
[ -d tree/node_modules ] || (cd tree && CI=1 bun install --frozen-lockfile --ignore-scripts >/dev/null 2>&1)
cd tree/x/go && export GIT_CONFIG_GLOBAL=/dev/null && exec "$@"

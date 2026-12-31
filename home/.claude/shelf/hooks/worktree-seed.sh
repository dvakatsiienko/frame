#!/bin/sh
# PostToolUse(EnterWorktree), user scope: make a fresh worktree runnable in any repo.
# A repo that owns a `worktree:seed` script (bytes: env copies, install, port offset)
# runs it; any other bun or pnpm repo gets `CI=1 <pm> install` so lefthook's postinstall
# cannot rewrite the shared .git/hooks (rules/fleet-hazards.md, git hooks).
# Payload: .tool_response.worktreePath (measured 2026-08-30, cc 2.1.251).
input=$(cat)
wt=$(printf '%s' "$input" | jq -r '.tool_response.worktreePath // empty' 2>/dev/null)
if [ -z "$wt" ] || [ ! -d "$wt" ]; then exit 0; fi
# EnterWorktree names the branch worktree-<name> and has no prefix setting; a codie tree is named
# <ticket>-<slug>, and the pr watch and `x lane` key on codie/* (and the older coder/*, FRM-297) — any other name keeps cc's branch
branch=$(git -C "$wt" symbolic-ref --short -q HEAD)
case $branch in
  worktree-*)
    name=${branch#worktree-}
    if printf '%s' "$name" | grep -Eq '^[A-Z]+-[0-9]+(-|$)'; then
      git -C "$wt" branch -m "$branch" "codie/$name" 2>/dev/null \
        || echo "branch rename to codie/$name failed in $wt — rename it by hand"
    fi
    ;;
esac
# wishkeeper is clio's card: a side channel's tree sees it through an untracked link, no other frame session does
case $branch in
  worktree-fork-* | clio-wing-*)
    if [ -f "$wt/_clio/.claude/agents/wishkeeper.md" ] && [ ! -e "$wt/.claude/agents/wishkeeper.md" ]; then
      mkdir -p "$wt/.claude/agents"
      ln -s ../../_clio/.claude/agents/wishkeeper.md "$wt/.claude/agents/wishkeeper.md"
      exclude=$(git -C "$wt" rev-parse --path-format=absolute --git-path info/exclude)
      grep -qx '.claude/agents/wishkeeper.md' "$exclude" 2>/dev/null || echo '.claude/agents/wishkeeper.md' >>"$exclude"
    fi
    ;;
esac
# A git-crypt repo keeps its key in the main .git, not the worktree's gitdir, so a
# fresh tree holds ciphertext and every add/commit dies on the clean filter.
# Unlocking with the main key file decrypts the tree in place (measured 2026-09-24).
key="$(git -C "$wt" rev-parse --git-common-dir 2>/dev/null)/git-crypt/keys/default"
if [ -f "$key" ] && [ ! -d "$(git -C "$wt" rev-parse --git-dir)/git-crypt" ]; then
  # unlock runs `git status`, which dies on the clean filter the tree has no key for yet —
  # so the filter is switched off for that one call (frame AGENTS.md, the git-crypt hazard).
  (cd "$wt" && GIT_CONFIG_COUNT=2 GIT_CONFIG_KEY_0=filter.git-crypt.clean GIT_CONFIG_VALUE_0=cat \
    GIT_CONFIG_KEY_1=filter.git-crypt.required GIT_CONFIG_VALUE_1=false git-crypt unlock "$key") >/dev/null 2>&1 \
    || echo "git-crypt unlock failed in $wt — commits will die on the clean filter"
  # the unlock installs the key but git sees the ciphertext files as unchanged and never
  # re-smudges them: a remove and one checkout of them all decrypts them for real (one checkout per file took 40 s, 2026-12-31)
  (cd "$wt" && git ls-files -z | git check-attr --stdin -z filter \
    | perl -0ne 'chomp; push @f, $_; if (@f == 3) { print "$f[0]\0" if $f[2] eq "git-crypt"; @f = () }' >"$wt/.git-crypt-paths" \
    && xargs -0 rm -f <"$wt/.git-crypt-paths" && git checkout --pathspec-from-file="$wt/.git-crypt-paths" --pathspec-file-nul -- ) >/dev/null 2>&1
  rm -f "$wt/.git-crypt-paths"
fi
# a cc mod's `.claude-plugin/types` is generated and gitignored, so a fresh tree has none and
# every type read in it fails (~30 reads lost on one retro, FRM-337): copy the main checkout's
main=$(dirname "$(git -C "$wt" rev-parse --path-format=absolute --git-common-dir 2>/dev/null)")
if [ -d "$main" ] && [ "$main" != "$wt" ]; then
  (cd "$main" && find . \( -name node_modules -o -name .git -o -path ./.claude/worktrees \) -prune \
    -o -type d -path '*/.claude-plugin/types' -print -prune) | while read -r d; do
    [ -e "$wt/$d" ] || { mkdir -p "$wt/$(dirname "$d")" && cp -R "$main/$d" "$wt/$d"; }
    # the mod's tsconfig.json beside it is gitignored too, and mods:typecheck reads it
    m=$(dirname "$(dirname "$d")")
    [ -e "$wt/$m/tsconfig.json" ] || [ ! -f "$main/$m/tsconfig.json" ] || cp "$main/$m/tsconfig.json" "$wt/$m/tsconfig.json"
  done
fi
[ -f "$wt/package.json" ] || exit 0
# the lockfile names the package manager: pnpm-lock.yaml for a foreign repo, bun for ours and for a repo with
# none; an npm or yarn repo keeps its own tool, so it gets no install
pm=
[ -f "$wt/bun.lock" ] && pm=bun
[ -z "$pm" ] && [ -f "$wt/pnpm-lock.yaml" ] && pm=pnpm
[ -n "$pm" ] || [ -f "$wt/package-lock.json" ] || [ -f "$wt/yarn.lock" ] || pm=bun
[ -n "$pm" ] || exit 0
if jq -e '.scripts["worktree:seed"]' "$wt/package.json" >/dev/null 2>&1; then
  # no `-s`: pnpm 12 reads it as --sequential, and the error hid behind the redirect for a month
  (cd "$wt" && CI=1 $pm run worktree:seed "$wt") >/dev/null 2>&1 \
    || echo "worktree:seed failed in $wt — run \`cd $wt && $pm run worktree:seed $wt\` by hand to see why"
else
  (cd "$wt" && CI=1 $pm install --frozen-lockfile) >/dev/null 2>&1 || echo "$pm install failed in $wt"
  echo "worktree seeded with a plain install — this repo has no \`worktree:seed\` script; add one if a tree needs env files or its own dev ports (bytes has the reference)"
fi

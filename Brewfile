# Everything this machine is built from. `brew bundle` is the source of truth —
# add a package here, not to a script.
#
#   brew bundle            # install everything missing
#   brew bundle check      # what's missing, without installing
#   brew bundle cleanup    # what's installed but not listed

tap "lutzifer/tap"
tap "openclaw/tap"
tap "oven-sh/bun"
tap "saffsanity/sill"
tap "schpet/tap"
tap "stuible/tap"
tap "teamookla/speedtest"

# ── Shell ───────────────────────────────────────────────────────────────────
brew "zsh"                       # the shell itself, newer than the system one
brew "zsh-autosuggestions"       # fish-style inline suggestions
brew "zsh-syntax-highlighting"   # fish-style command highlighting
brew "starship"                  # the prompt

# ── Moving around ───────────────────────────────────────────────────────────
brew "zoxide"                    # z — jump to any directory by frecency
brew "fzf"                       # fuzzy finder, wired into zoxide's interactive mode
brew "gum"                       # menus and type-to-filter lists for shell tools (`fl`)
brew "eza"                       # ls
brew "bat"                       # cat, with highlighting
brew "fd"                        # find
brew "ripgrep"                   # grep (replaced the_silver_searcher)
brew "tokei"                     # loc counter
brew "trash"                     # rm, but recoverable
brew "coreutils"                 # gnu twins as g-prefixed names, plus the handful that have no
                                 # bsd counterpart under their plain name — `timeout` among them,
                                 # and macos ships none of its own. sed/date/ls/realpath/stat all
                                 # still resolve to the bsd originals, so nothing is shadowed and
                                 # the gnubin shim stays off PATH. `timeout` and `gtimeout` are
                                 # the same binary; either name works.

# ── Git and review ──────────────────────────────────────────────────────────
brew "git"
brew "gh"                        # GitHub CLI
brew "git-filter-repo"           # history rewriting, for the rare surgery
brew "git-lfs"                   # the lfs filter is wired in .gitconfig with required=true,
                                 # so without this binary an lfs-carrying repo fails to CLONE
brew "git-crypt"                 # opens the encrypted files of this repo
brew "git-delta"                 # core.pager in .gitconfig — syntax-highlighted diffs. binary is
                                 # `delta`; git skips the pager off-tty, so agents still see plain diffs
brew "agent-browser"            # headless browser cli for coders: rust daemon, attach in 30 ms, --json verbs.
brew "agent-desktop"            # mac app driver over the accessibility tree, the drive-desktop skill
brew "tailscale"                # Duet's door: tailscaled in userspace, Funnel publishes it
                                 # the x:drive-browser skill says when; `agent-browser skills get core` says how
brew "schpet/tap/linear"         # Linear CLI — the pm skill runs on this
brew "backlog-md"                # `backlog`, markdown task tracker — clio's pocket a/b vs pocket.md (2026-10-09)

# ── Languages and package managers ──────────────────────────────────────────
brew "fnm"                       # Node version manager
brew "pnpm"                      # for a foreign repo that still pins pnpm; ours run bun
brew "oven-sh/bun/bun"           # the package manager and script runtime for every JS project here
brew "go"                        # sline and x are written in Go
brew "govulncheck"               # go dependency vulnerability scan (bun run x-go:vuln)
brew "gopls"                     # the go language server, for the LSP and editors
brew "staticcheck"               # go lint; brew rebuilds it on each go release
brew "uv"                        # the only approved Python package manager
brew "typescript"                # global tsc/tsserver; the pnpm global shim died in the
                                 # brew move. no global `turbo` on purpose — it has no
                                 # formula, and bytes pins its own, which bun x runs

# ── Editors and formatters ──────────────────────────────────────────────────
brew "vim"
brew "neovim"
brew "stylua"                    # Lua formatter

# ── Containers ──────────────────────────────────────────────────────────────
brew "colima"                    # container runtime, Docker Desktop replacement
brew "docker"
brew "docker-buildx"
brew "docker-compose"

# ── Media and data ──────────────────────────────────────────────────────────
brew "jq"                        # JSON on the command line
brew "yq"                        # jq-syntax for YAML/TOML — settings.toml, lefthook configs
brew "sd"                        # sed replacement without the macos -i '' quoting traps
brew "forgejo-cli"               # fj — codeberg cli, read-only mirrors of frame and bytes
brew "ffmpeg"
brew "vhs"                       # charm terminal recorder → gif from a .tape script
brew "freeze"                    # charm code/terminal shots → png; FRM-284 shoots the cli arms with it
brew "sequin"                    # charm's ansi decoder — `… | sequin` shows what a tui redraw really printed
brew "gifski"                    # high-quality gif encoder for browser recordings
brew "yt-dlp"
brew "whisper-cpp"               # local speech-to-text
brew "poppler"                   # PDF tooling
brew "typst"                     # draws dima's cv.pdf (lookout, cv/)

# ── Test drives (DOT-250, 2026-09-16) ──────────────────────────────────────
brew "leaf-markdown-viewer"      # tui markdown reader — mermaid, latex, watch, `--inline` to stdout
brew "glow"                      # charm's markdown reader — the charm stack we plan the cli on
brew "duckdb"                    # SQL over jsonl in place — transcripts, x traces; docs/test-drive/duckdb.md
brew "ctx7"                      # context7 docs cli — test drive vs the context7 mcp to 2026-10-07

# ── Odds and ends ───────────────────────────────────────────────────────────
brew "lutzifer/tap/keyboardswitcher"    # drives the Raycast layout switcher
brew "teamookla/speedtest/speedtest"
brew "himalaya"                         # the mail cli
brew "gmailctl"                         # the mail filters, gmail/
brew "duti"                             # sets the default app per file type
brew "tree-sitter-cli"                  # was an npm global; brew owns it now
brew "vercel"                           # vercel/vc — deploys; was a pnpm global that broke
brew "macmon"                           # chip heat and power as json, no sudo: `macmon pipe -s 1`; for 🔥 fl's game runs
brew "mole"                             # `mo` — uninstall + clean + disk treemap; every destructive verb takes --dry-run

# ── Casks ───────────────────────────────────────────────────────────────────
cask "1password-cli"             # op — SSH agent + signing
cask "obsidian"                  # notes — the vault is icloud, config in ~/Library/Application Support/obsidian; ships the official `obsidian` cli
cask "raycast"                   # the launcher — self-updates ahead of brew, `brew upgrade --greedy` follows
cask "herdr-app"                 # the window every thread runs in
cask "warp"                      # terminal — until the rex verdict; Rex Beta is the daily one, no cask yet
cask "iterm2"                    # terminal — fallback; its prefs live in import/iterm2
cask "font-hack-nerd-font"       # the font iTerm2 profiles name; without it, glyphs render as boxes
cask "font-ia-writer-duo"        # cursor markdown font (iA Writer DuoS)
cask "font-ia-writer-quattro"    # proportional sibling, for prose without tables
cask "homebrew-app"              # BrewUI (Homebrew.app) — brew's official gui; installed 2026-09-14, the pretty face over `brew outdated`
cask "mole-app"                  # mole's native gui ($19, lifetime); separate build from the `mole` formula, auto-updates itself
cask "notion-cli"                # `ntn` — notion's official cli; the agent channel for notion, token from ~/.zshenv.local
# NOT a cask on purpose: ilya-birman-typography-layout downloads from ilyabirman.ru, which does not resolve on this network (2026-09-14). the bundle is hand-installed in ~/Library/Keyboard Layouts, static since 2023
cask "battle-net"                # blizzard launcher — the cask is an INSTALLER (Battle.net-Setup.app), run it once; intel-only, needs rosetta until blizzard ships silicon
cask "saffsanity/sill/sill"      # a mac window on the iphone/ipad, touch + pencil + keys; the ios app is App Store id6816359860 (2026-10-15)
cask "keka"                      # archiver — bundles its own 7zz/unar/unrar/zstd, so no archive CLIs are needed alongside it
brew "mas"                       # app store cli — the door for App-Store-only apps below; an app must be «gotten» once on the account first
cask "clearvpn"                  # the vpn — macpaw, free for ukrainians via diia until 15 feb 2027, then paid (adopted 2026-10-13)
cask "windscribe"                # a free vpn beside clearvpn, 10 GB a month, on trial (2026-12-29); the cask is an INSTALLER, run it once
cask "coderabbit"                # `coderabbit` cli — local ai code review; the gh app is retired, cli only
cask "wispr-flow"                # voice-to-text dictation, ai auto-edit; auto_updates, brew only installs
cask "handy"                     # dictation, free, open source, offline; on trial beside wispr, docs/test-drive/dictation-handy.md
cask "superwhisper"              # dictation, local whisper/parakeet models + llm reformat; auto_updates, adopted 2026-09-12

# ── Apps hoisted from /Applications (the 2026-09-16 sweep) ──────────────────
cask "1password"                 # password manager, the SSH signing agent lives here
cask "bartender"                 # menu bar — v7
cask "betterdisplay"             # display control + `betterdisplaycli`
cask "vorssaint"                 # menu bar toolkit (gpl, local-first) — features are installed per-feature in its hub; on trial 2026-09-24
cask "claude"                    # claude desktop
cask "grok-build-app"            # the editor, Cursor until its Dec 2026 rename
cask "cuadriver"                 # Cua Driver — mac app driver on trial beside agent-desktop, pinned at 0.87.0
cask "discord"
cask "stuible/tap/disbar"          # hides macOS 27.3's pill for apps that control the mac; updates itself
cask "figma"
cask "firefox"
cask "google-chrome"             # the browser
cask "google-chrome@beta"        # the fleet Chrome, its own app so Raycast's Chrome hotkey never grabs it
cask "google-gemini"             # gemini desktop
cask "granola"                   # meeting notes
cask "linear"                    # the tracker's desktop app
cask "tailscale-app"             # tailscale's menu-bar app; its network extension still waits for a fix
cask "loom"
cask "macvim-app"                # gui vim
cask "neovide-app"               # gui neovim
cask "notion"
cask "notion-calendar"
cask "nuphyio"                   # nuphy keyboard config
cask "perplexity"
cask "slack"
cask "spotify"
cask "steam"
cask "t3-code"
cask "viber"
cask "visual-studio-code"
# cleanshot — adopted by accident with a 5.0 receipt over a licensed 4.8.10; NOT listed until resolved

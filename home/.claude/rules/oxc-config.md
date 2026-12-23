---
paths:
  - "**/oxlint.config.ts"
  - "**/oxfmt.config.ts"
  - "**/oxc-config-polished/**"
---

# oxc config: the shared preset first

frame, bytes and inner-marker all extend `oxc-config-polished` (npm; source in `~/projects/bytes/packages/oxc-config-polished`). before a change to a repo's own config, ask: would the other repo want it too? (dima, 2026-10-28: «instead of overriding, first consider whether a change is better done to the root linter config»)

- shared (a rule, a formatter switch, a class of files every repo excludes) → the preset, never a repo override: raise its `version` in the same commit, and on bytes' main it publishes itself (`publish-oxc-config.yml`); then bump `oxc-config-polished` in frame and inner-marker by hand, `bun install`, and drop the lines the preset now carries. bytes reads it live
- repo-only (its own paths, its own vendored dirs, an override for a folder only it has) → the repo's own config

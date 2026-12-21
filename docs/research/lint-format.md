---
dies-when: bytes and frame both run on the new linter and the config's own comments carry the reasons
---

Ticket: BYT-38

# linters and formatters: the comparison, and dima's old rules mapped to today

kept true by `recipes/refresh-lint-format`. first run 2026-12-21; the next one reviews `bun lint` about a month after its release.

## dima's hand-written rules, mapped (2026-12-21)

borrow order, his word (BYT-38:W42–W46): the ESLint and Prettier configs first, they were tuned by hand; the Biome one only for its import order and what he names.

source: `git -C ~/projects/bytes show be570c75^:packages/eslint-config-polished/…` and `…/prettier-config-polished/…` (deleted 2025-07-27). names matched by script against oxlint 1.98 `--rules` and `@stylistic/eslint-plugin` 6.1.0; an option was run only where it says «tried».

- about 147 of his rules are native in oxlint, 79 formatting ones live in the stylistic plugin, 22 have no name match (some of those are config fields, or covered under another name)
- **tried, oxlint 1.98 + oxfmt 0.83 and bun 1.5.0, one sample file**: spaces around a prop's `=`, spaces inside `{ }`, one prop per line, first prop on a new line, prop order (key, shorthand, the rest, multiline, callbacks last), aligned values, spaces inside `[ ]` and `${ }`, a blank line before `return`. both tools gave the same bytes, still after round 2
- formatter settings, his Prettier file: single quotes, single quotes in JSX, trailing commas, `bracketSameLine`, 80 columns
- cost: the spacing rules disagree with the formatter by design, so the gate is «format, then fix, twice», never a bare `fmt --check`; the plugin api is alpha
- no match: member ordering in classes, `boolean-prop-naming`, `camelcase`, `smells/no-switch`, `require-atomic-updates`, `jsx-no-leaked-render`
- turned off by his own later Biome config, so not borrowed back unasked: leaked render, no-console, magic numbers, block statements, type vs interface

## one shared config package (tried 2026-12-21)

a package `oxc-config-polished` on a fake install, oxlint 1.98, oxfmt 0.83, bun 1.5.0:

- `oxlint.config.ts` importing the package works in oxlint and `bun lint`, same findings; `oxfmt.config.ts` works in oxfmt and `bun fmt`
- a json config extending the bare package name fails in both; only a `./node_modules/…` path works, so the consumers use the `.ts` form

## his import order (tried 2026-12-21)

his Biome `organizeImports` groups rebuilt as `sortImports` in `.oxfmtrc.json`, one sample of 14 imports, Biome against oxfmt 0.83 and `bun fmt` 1.5.0:

- one custom group per line of his list, `newlinesBetween: false` globally and `{ "newlinesBetween": true }` between his three blocks; `style` is a reserved group name, so the style helpers' group is `styling`
- his Biome group `["motion"]` matches the bare name only, so `motion/react` sorts among the other packages today; the oxfmt groups name `motion/**` too

## file types and Vite+ (tried and read 2026-12-21)

- `oxfmt` 0.83 and `bun fmt` 1.5.0 both format css, scss, json, jsonc, yaml, toml, html, markdown, vue and graphql besides js, ts and jsx; svg and shell they leave alone. a lint rule set exists for js and ts files only, json too in `bun lint`
- `oxlint` 1.98 lists 85 react, 36 accessibility, 21 next and 33 import rules
- Vite+ 1.11.1 pins oxlint 1.98.0 and oxfmt 0.83.0; it reads their config from `vite.config.ts` alone and `vp migrate` takes a whole workspace ([lint](https://viteplus.dev/guide/lint), [migrate](https://viteplus.dev/guide/migrate))
- undeclared dependencies: only `bun lint` has the rule, so it stays out of the shared config

## passes, speed and the missing rules (tried 2026-12-21)

- one format and one fix settle all the look rules but one: sorting JSX props moves lines, so it needs a second round
- one file, two rounds: bun 111 ms, oxlint + oxfmt 568 ms, Biome today 65 ms (medians of 7); so the edit hook is a job for `bun fmt` + `bun lint`
- `perfectionist/sort-classes` covers the class member order; `eslint-plugin-react` loads in oxlint for `boolean-prop-naming`; `@typescript-eslint/eslint-plugin` does not load on TypeScript 7
- `oxfmt` orders import lines but neither merges two imports of one package nor sorts the names inside braces, both of which Biome does; `perfectionist/sort-named-imports` sorts the names, `import/no-duplicates` reports the double import without fixing it

## the comparison, source lane (2026-12-21)

Every link was opened on 2026-12-21, unless a line says otherwise. «try» = my own run on 21 Dec: bun 1.5.0, oxlint 1.98.0 and 1.87.0, oxfmt 0.83.0 and 0.72.0, Biome 2.6.11, on copies only. Scripts and raw output: `/private/tmp/claude-501/s/207370557019/scratchpad/lint/`. «guess» marks my own judgement, «?» marks a thing I could not verify.

### verdict

**Pick: oxlint + oxfmt, pinned, with `.oxlintrc.json` + `.oxfmtrc.json` as the one config. Keep that config runnable by `bun lint` / `bun fmt`, and move the runner to bun later.**

How sure (guess): about 85% on leaving Biome for the oxc config format, about 70% on running the oxc binaries first and not bun's.

Why:

- the config really is shared. On 1,419 of your files, `bun lint` and oxlint 1.87 gave the same 1,131 findings, line by line (try, vector 7). So picking oxc does not close the bun door
- bun has no editor support. The docs say «No language server … Keep `oxlint` if your editor's oxc extension uses it» ([guide](https://bun.com/docs/guides/lint/migrate-from-oxlint)). In Cursor you would still install oxlint, so «one less tool» does not come true yet
- `bun lint` has been stable for 3 days (1.5.0, 18 Dec). It has 62 open issues with its name in the title
- your aligned object values work today under both, and settle (vector 8)

What would change it:

- bun ships a language server **and** follows a newer oxlint → drop the oxc packages, keep the config
- you accept no lint marks in Cursor → bun alone is possible now, and it is the fastest
- the JS plugin api of oxlint (alpha, no semver promise) breaks the align rule → the main reason to move gets weaker

Direct answers:

| your line | answer |
| --- | --- |
| W5, is oxlint stable? | yes, 1.0 since 10 Jun 2025. oxfmt is not: 0.83, no 1.0. JS plugins are alpha |
| W6 / W64, can bun replace all? | for the command line and the gates, yes. For Cursor, no |
| W8, too early? | half right: `bun lint` is new in 1.5, `bun fmt` shipped in 1.4.4 on 22 Oct |
| W16, one config, swap freely? | lint: yes, if you use no rule newer than oxlint 1.87. Format: nearly, 3 of 1,419 files differ between the newest versions |
| W20, the headliner? | oxlint (guess, vector 5) |
| W21, who pays? | Biome: donations and sponsors, not owned by Vercel. oxc: Cloudflare. bun: Anthropic |
| W67, browser tests in bun? | not supported, no maintainer's plan found |

### 1. state and maturity

| | Biome | oxlint | oxfmt | bun lint | bun fmt |
| --- | --- | --- | --- | --- | --- |
| version | 2.6.11, 12 Dec | 1.98.0, 14 Dec | 0.83.0, 14 Dec | in bun 1.5.0, 18 Dec | in bun 1.5.0 |
| 1.0? | yes | [10 Jun 2025](https://oxc.rs/blog/2025-06-10-oxlint-stable) | no, [beta since Feb 2026](https://oxc.rs/blog/2026-02-24-oxfmt-beta) | first stable release | since 1.4.4, 22 Oct |
| pace | every 1–2 weeks | weekly | weekly | with bun, about monthly | with bun |
| open issues | 287, of them 85 confirmed bugs | 490 labelled linter | 96 labelled formatter | 62 by title | 38 by title |
| npm a week, 13–19 Dec | 32.8M | 61.3M | 38.3M | — | — |

- releases: [Biome](https://github.com/biomejs/biome/releases) · [oxc](https://github.com/oxc-project/oxc/releases) · [bun](https://github.com/oven-sh/bun/releases). Counts: `gh api search/issues`, 21 Dec. All of oxc has 738 open issues, 246 typed as bugs. The counts are not like for like: each repo labels its own way, and the bun counts only match titles
- downloads, same week of the month (`api.npmjs.org/downloads/point/…`). Bots and CI are inside these numbers:

| | 4–10 Jan | 14–20 Jun | 13–19 Sep | 13–19 Dec |
| --- | --- | --- | --- | --- |
| oxlint | 1.0M | 9.0M | 23.5M | 61.3M |
| oxfmt | 0.3M | 7.3M | 15.8M | 38.3M |
| Biome | 4.0M | 10.2M | 16.5M | 32.8M |

- yardstick: ESLint 10.17.0 (11 Dec, 227M a week), Prettier 3.10.3 (14 Dec, 209M a week)
- who does the work, commits in the last 26 weeks (`gh api repos/…/stats/contributors`): oxc has 7 people above 250 (camc314 1572, leaysgur 812, overlookmotel 750, Boshen 531). Biome rests on two (dyc3 789, ematipico 368), the next person has 67
- breaking changes in the last 6 months:
  - oxlint: `react/react-compiler` split into separate rules (1.79, 18 Aug), `--no-ignore` changed meaning (1.98, 14 Dec) ([changelog](https://github.com/oxc-project/oxc/blob/main/apps/oxlint/CHANGELOG.md)). Its other «BREAKING» lines are for the Rust api
  - oxfmt: about one a month, mostly another language moving to its own printer: yaml (0.62), markdown (0.72), html (0.76), vue (0.77), astro (0.83) ([changelog](https://github.com/oxc-project/oxc/blob/main/apps/oxfmt/CHANGELOG.md))
  - Biome 2.6 (15 Oct): a rule renamed to `useTailwindSortedClasses` with a different sort order, and markdown and yaml now formatted ([post](https://biomejs.dev/blog/biome-v2-6/)). You already switched those two off
  - oxlint's semver promise leaves out nursery rules, JS plugins and type-aware rules ([policy](https://oxc.rs/docs/guide/usage/linter/versioning))
- newer tools: [rslint](https://github.com/web-infra-dev/rslint) 0.11.1 (468 stars) and [tidy](https://github.com/lukeed/tidy) 2.2.2 (232 stars, format only). Both too small to pick

### 2. numbers

Vendors measuring themselves:

| who, date | what | result |
| --- | --- | --- |
| [bun, 18 Dec](https://bun.com/blog/bun-v1.5) | VS Code src, correctness, oxlint 1.94 | bun 0.34 s, oxlint 0.53 s |
| same | VS Code src, 6 categories, 11 plugins | 1.66 s against 8.55 s, but bun uses more memory: 1,246 MiB against 1,125 |
| same | Effect, type-aware | 0.36 s against 1.47 s. It used tsgolint, not the newer tsrs |
| same | `fmt --check` on vite, redocly, RSSHub, oxfmt 0.81 | bun 2.8x to 4.2x faster |
| [oxc, 17 Dec](https://github.com/oxc-project/bench-formatter) | oxfmt 0.83 against bun fmt 1.4.5, VS Code, 19,878 files | a tie: 3.35 s and 3.39 s |
| same | 5 staged files | bun fmt 6.9 ms, oxfmt 44 ms. The gap is Node's startup |
| [oxc, no date or versions given](https://github.com/oxc-project/bench-linter) | VS Code, three Macs | oxlint 2.5x to 3.3x faster than Biome |

The two vendors agree on the shape: bun wins on small runs because it starts faster, and on huge format runs they tie.

Independent, smaller:

- [postdot, 20 Dec](https://github.com/postdot/postdot/pull/604): bun lint 1.5.0 against oxlint, 892 files: 30 ms against 80 ms. Type-aware, 850 files: 1.4 s against 3.8 s
- [charpeni, 13 May](https://charpeni.com/blog/migrating-from-eslint-biome-prettier-to-oxlint-oxfmt): Biome to oxlint about 3 s → 0.7 s, Biome to oxfmt 2.9 s → 1.9 s. The famous «81 s → 2.5 s» came from dropping ESLint. A small Biome project saw no gain at all

I found no independent benchmark of all three together, so my try below fills that gap.

### 3. rules

Size: oxlint 889 rules, 62 type-aware, 429 with some fix. bun lint 1,048. Your real bytes config resolves to about 380 Biome rules on and 60 off (`biome inspect config`, counted by pattern).

| area | Biome 2.6 | oxlint 1.98 | bun lint |
| --- | --- | --- | --- |
| hooks | yes | yes | same as oxlint 1.87 |
| React Compiler | one nursery rule, `useReactCompiler`, off in your config | [22 rules, Aug](https://oxc.rs/blog/2026-08-18-react-compiler-support) | yes |
| Next.js | yes | 21 | 21 |
| Tailwind class order | a nursery lint rule | in oxfmt | in bun fmt, same output (try) |
| Tailwind conflicts | native, nursery | through a JS plugin | through a JS plugin |
| import order | yes, finely grouped | in oxfmt, custom groups | in bun fmt |
| type-aware | its own inference | [60 of 62](https://oxc.rs/docs/guide/usage/linter/type-aware) typescript-eslint rules | 62, no extra package |
| CSS, JSON lint | yes | no, JS and TS only | JSON and markdown, through an ESLint config |
| custom rules | GritQL, and JS as «[developer preview](https://biomejs.dev/blog/biome-v2-6/)» | [ESLint-shaped JS plugins, alpha](https://oxc.rs/docs/guide/usage/linter/js-plugins) | the same plugins |

Your own Biome settings, checked one by one (try, or `oxlint --rules`):

- covered natively: button type, fragments, hooks, jsx key, children prop, void elements, nested components, target blank, dangerous html, default export, import type, curly braces, array index key, duplicate props, comment text, node protocol, sorted object keys (with a fix)
- covered by a JS plugin, and I ran these under both tools: sorted JSX props (`perfectionist`), undeclared env vars (`eslint-plugin-turbo`), TanStack Query (`@tanstack/eslint-plugin-query`)
- a plugin exists, not run: conflicting Tailwind classes (`eslint-plugin-better-tailwindcss`) «?»
- no match found: `useBaseline` and every other CSS lint rule, sorted CSS properties ([asked 15 Dec](https://github.com/oxc-project/oxc/discussions/31440))
- `noUndeclaredDependencies`: bun lint has it built in (`import/no-extraneous-dependencies`), oxlint 1.98 does not list it. Using it would split the shared config

Suppressions to rewrite: 48 files in bytes carry a `biome-ignore`. The most common are a11y rules (18) and `noAwaitInLoops` (15), which is simply off in a smaller rule set. frame has about 17 comments.

One stale line in your config: `noUnnecessaryConditions` is off «until biomejs/biome#11278 lands». [It closed on 22 Sep](https://github.com/biomejs/biome/issues/11278).

What oxlint found in bytes that Biome + Ultracite did not: React Compiler findings, 16 `refs`, 11 `set-state-in-effect`, 3 `immutability`, 2 `purity`. I did not judge which are real bugs. This is not a hard gap: Biome with `useReactCompiler` switched on reports 81 findings on the same files (try), as one rule instead of 22 you can set one by one.

### 4. how it feels

- **noise.** With my plain rule set (correctness + suspicious + perf), oxlint printed 870 findings in frame, and 371 of them were one rule, `consistent-function-scoping`. Biome printed 75 there. **A naive switch is louder, not quieter.** Start from `correctness` and add rules by name
- **config.** oxlint uses ESLint's names and shape, so rules and comments carry over to other tools. Biome's own [roadmap post](https://biomejs.dev/blog/roadmap-2026/) (21 Jan) admits its config got hard to debug, «With the rise of tools such as ultracite, big monorepos, overrides, extends». 2.6 answers with `biome inspect`
- **output for an agent.** Both have `-f agent`: one line per finding, with the fix hint inside. On bytes: oxlint's default 135 KB, its agent format 65 KB. Biome's `--reporter=concise` printed 17 KB, for fewer findings and no hints
- **autofix safety.** oxlint splits fixes into safe, suggested and dangerous. bun is stricter: `--fix` holds back fixes known to change behaviour and never writes a file that no longer parses ([docs](https://bun.com/docs/lint)). Open bugs still break that promise ([51457](https://github.com/oven-sh/bun/issues/51457), 20 Dec)
- **Cursor.** the oxc extension is on [Open VSX](https://open-vsx.org/extension/oxc/oxc-vscode) (1.64.2, 9 Dec, 752K downloads) and its docs name Cursor. Bun's extension there is from Dec 2025 and [has no formatter or lint](https://github.com/oven-sh/bun/issues/50283)

Voices, Biome against oxlint. I counted merged pull requests since 20 Sep with both names in the title (369, sorted by title words, so rough):

- Biome → oxc: **217 pull requests, 173 owners**
- oxc → Biome: **about 20**, half of them from one owner

Words:

- «I tried biome, but I found oxlint to have more rules and the eslint compatibility was nice» — bhouston, [HN, 2 Jul](https://news.ycombinator.com/item?id=48762207)
- «biome does all 3, linting, formatting and sorting, why do you want 3 libraries» — vivzkestrel, [HN, 23 Feb](https://news.ycombinator.com/item?id=47123511)
- Cloudflare's own rule book says «Projects SHOULD use the oxc ecosystem» — [chanfana, 9 Nov](https://github.com/cloudflare/chanfana/pull/380)
- «Moving here would swap one fast Rust linter for another, churn the rules and reformat every file» — staying on Biome, [rack-gateway, 6 Dec](https://github.com/DocSpring/rack-gateway/pull/251)
- pond moved its custom rules [to Biome's JS plugins on 23 Nov](https://github.com/raphaelsalaja/pond/pull/631), then [left Biome for oxlint on 25 Nov](https://github.com/raphaelsalaja/pond/pull/665)
- «when things stall like this I am afraid to "make the move"» — thernstig on oxlint's JS plugins, +28, [4 Oct](https://github.com/oxc-project/oxc/issues/19918)

Bun 1.5, early:

- [stacktape, 21 Dec](https://github.com/stacktape/stacktape/pull/764): moved from oxlint 1.75, checked all 4,890 files, same problems; but the newer rule versions raised 593 new ones, which they switched off
- [vite-plugin-fable, 20 Dec](https://github.com/fable-compiler/vite-plugin-fable/pull/77): replaced oxlint, oxfmt and tsc checks with bun's
- [forge, 20 Dec](https://github.com/harshanandak/forge/pull/1571): two bun versions formatted differently, so local checks passed and CI failed. The formatter's version is now bun's version
- Hacker News: the three 1.5 threads talk about the compiler, nobody about lint. Reddit: two fitting threads found, only their opening posts were readable

### 5. roadmaps and predictions

- **oxc**: JS plugins [milestone 3](https://github.com/oxc-project/oxc/issues/19918) is open: framework plugins, api gaps, speed. A user complained in October that it stalled. Its own Rust TypeScript port, tsrs, went [stable on 18 Dec](https://oxc.rs/blog/2026-12-18-tsrs-7-1). No date for oxfmt 1.0 found
- **Biome**: [2026 roadmap](https://biomejs.dev/blog/roadmap-2026/): HTML, SCSS, cross-language rules, opt-in workspaces. «We can't promise that all of these features will be implemented»
- **bun**: the [roadmap issue](https://github.com/oven-sh/bun/issues/159) still leads with «Spring 2025» and says nothing on lint or format. The language server was built, [then closed as stale on 1 Dec](https://github.com/oven-sh/bun/pull/46885) with no maintainer review. [The request](https://github.com/oven-sh/bun/issues/46767) stays open. Bun uses both commands on its own repo ([lint.yml](https://github.com/oven-sh/bun/blob/main/.github/workflows/lint.yml))

**Headliner in a year (guess): oxlint.** It writes the rules, and bun ports them and names a target version. It works in every editor and with every package manager, it passed Biome in downloads this year, and Vercel's own [turborepo](https://github.com/vercel/turborepo), [next.js](https://github.com/vercel/next.js), [swr](https://github.com/vercel/swr) and [ai](https://github.com/vercel/ai) repos carry its config files. Bun is the likely second: the fastest runner of the same config, for people already on bun. Biome stays alive but has the smallest team.

### 6. who pays

- **Biome is not Vercel's.** Vercel [sponsored one feature](https://biomejs.dev/blog/vercel-partners-biome-type-inference/), type inference. Today's sponsors: Depot (the only platinum), CodSpeed (gold), Cloudflare among the silver ones ([readme](https://github.com/biomejs/biome#sponsors)). [Open Collective](https://opencollective.com/biome) shows about $31K a year and a $31K balance, assuming its raw numbers are cents
- **oxc is Cloudflare's.** Cloudflare [announced on 4 Jun 2026](https://blog.cloudflare.com/voidzero-joins-cloudflare) that VoidZero joins, whole team included, projects stay open source. [Its update four months later](https://blog.cloudflare.com/voidzero-update/) reports 80+ releases
- **bun is Anthropic's**, [still MIT](https://bun.com/blog/bun-joins-anthropic). Claude Code ships on it
- next two years (guess): oxc and bun have paid teams behind them and are the safe side. Biome depends on two active people and small donations, that is the real risk, more than its rules

### 7. one config for all

**Lint: yes.** Try, all 1,419 TypeScript files of both repos, one `.oxlintrc.json`:

| | frame, 799 files | bytes, 620 files |
| --- | --- | --- |
| oxlint 1.87 | 873 | 258 |
| bun lint 1.5.0 | 873, identical | 258, identical |
| oxlint 1.98 | 870 | 245 |

- the gap between 1.87 and 1.98 is false alarms removed, plus one new real catch
- also the same in both: `oxlint-disable` and `eslint-disable` comments, `oxlint.config.ts`, JS plugins, and one planted floating promise with type-aware on
- a rule newer than 1.87 makes bun exit with code 2. Today that is one TypeScript rule, but newer rule options can hit it too ([50852](https://github.com/oven-sh/bun/issues/50852))
- `bun lint` ignores `biome.json` ([request open](https://github.com/oven-sh/bun/issues/46346))

**Format: nearly.** Bun [targets oxfmt 0.72](https://bun.com/docs/guides/format/migrate-from-oxfmt):

- bun fmt against oxfmt 0.72: 0 of 1,419 files differ (try)
- bun fmt against oxfmt 0.83: 1 file in frame, 2 in bytes. frame's one file goes away with your `.editorconfig` in place
- a user found [13 differing cases](https://github.com/oven-sh/bun/issues/51263) (19 Dec); bun's bot confirmed 8 as real bugs, a fix is open
- so: **one formatter owns the files.** Never oxfmt in Cursor and `bun fmt` in the hook at different versions
- a Prettier config is read by bun fmt but not by oxfmt, so `.oxfmtrc.json` is the shared one

### 8. aligned object values

- no formatter does it. Prettier closed the idea ([13993](https://github.com/prettier/prettier/issues/13993), Dec 2022), I found no option in oxfmt or bun fmt, and no request in Biome's issue titles
- **you need no custom rule**: `key-spacing` with `align: "value"` from `@stylistic/eslint-plugin` does it, and that plugin is on oxlint's tested list. My own 40-line rule gave the same bytes
- it runs and fixes under **both** oxlint and bun lint, with the same output
- **it settles after one round** (formatter → lint fix), on a sample and on all 1,419 files
- together with sorted keys and sorted JSX props it needs **two** rounds, then stays still. Run the fix twice, or leave key sorting out
- `oxfmt --check` then fails on every aligned file, always. The gate must run format + fix on a copy and compare
- the cost: about 7,100 changes in 570 files of frame, 1,900 in 246 of bytes. JS rules are slow: frame took 635 ms in oxlint and 216 ms in bun with three such rules on

```js
const theme = {
  bg:          'white',
  accentColor: 'tomato',
};
```

### 9. the live try

40 files from each repo, then all of them. Median of 12 warm runs, in ms. Load average was 7 to 10, another agent was measuring, so read the ratios and not the digits. The rule sets are not equal: Biome ran your full config, the others about 240 rules.

| | 40 frame | 40 bytes | all frame, 799 | all bytes, 620 |
| --- | --- | --- | --- | --- |
| Biome lint | 85 | 83 | 246 | 204 |
| oxlint | 68 | 108 | 91 | 113 |
| bun lint | 15 | 17 | 41 | 40 |
| Biome format | 72 | 77 | 141 | 140 |
| oxfmt | 67 | 65 | 83 | 74 |
| bun fmt | 10 | 10 | 24 | 19 |

- the first run was within about 30 ms of the median for each. A true cold disk cache was not tested, clearing it needs admin rights
- findings on the 40 + 40 files: Biome 1 + 2, oxlint and bun lint 35 + 15
- reformat size, Biome → oxfmt at 80 columns: 2 of 40 files in frame and 1 of 40 in bytes. On everything: 34 of 799 and 16 of 620, before import sorting and alignment. Biome itself would change 1 and 7 of those

Speed is no reason to leave Biome: everything here is under a quarter of a second.

### 10. browser tests in bun

- **not supported.** The 1.5 post, 18 Dec: «We don't support browser mode, bench, in-source tests, Chai chains … or subpaths like `vitest/config` yet» ([link](https://bun.com/blog/bun-v1.5)). «Yet» is the only hint, there is no date
- the request is [51187](https://github.com/oven-sh/bun/issues/51187), opened 19 Dec. Bun's bot replied that a `test.browser` api «need[s] a decision from the maintainers». No human maintainer has answered
- a [docs guide for browser tests with `Bun.WebView`](https://github.com/oven-sh/bun/pull/51188) is open, and it adds no api
- the door today: `Bun.WebView` inside `bun test`. I ran one real click on this Mac, it passed in 0.4 s with nothing installed (try). It is marked experimental. On macOS it is Safari's engine, on Linux it needs Chrome, so your Mac and CI would test two different engines unless you force Chrome
- what bytes would lose: 16 test files plus 3 configs (kit, speak, trophy-sys) use vitest browser mode. They mount a React component straight in the page (`vitest-browser-react`), find it by role, retry until it matches (`expect.element`), and press real keys (`userEvent`). With WebView you build all of that by hand
- **keep vitest for those files.** It is no blocker for using bun elsewhere

### what we lose by leaving Biome

- CSS lint: bytes has 22 css files. Formatting stays, checks go, unless Stylelint comes in
- svg formatting, which frame's hook covers today ([oxfmt request open](https://github.com/oxc-project/oxc/issues/18035))
- one command and one config: `biome check` becomes format + lint
- sorted css properties
- Biome's fine import groups need a rewrite in `sortImports`
- `noLeakedRender` and Baseline have no native match. You keep the first one off anyway
- a formatter past 1.0: oxfmt can still change output between minor versions, so pin it exactly

### the move

Shared first:

1. `oxc-config-polished` in bytes, exporting both configs. Start from `correctness`, then add your named rules. No Ultracite: it has an oxlint preset too, with the same «everything on» idea
2. pin exact versions. Add `key-spacing` as the last step
3. write down one rule: no rule or option newer than oxlint 1.87, and run `bun lint` once in CI as a warning-only check. That keeps the bun door open and shows when to walk through it

frame:

1. `oxfmt --migrate=biome`, then set `sortPackageJson: false` and copy the ignore list. Check svg and html by hand
2. one commit with the pure reformat, listed in `.git-blame-ignore-revs`
3. swap every place that calls Biome: `lefthook.yaml`, `.github/workflows/ci.yml:65`, `x/go/gates.go:480`, `x/go/lane_commit_gates.go:19`, `home/.claude/shelf/hooks/biome-format.sh`, nvim's `formatting.lua`, `Brewfile:68`, `package.json`
4. rewrite about 17 suppressions, then remove Biome

bytes:

1. one app first, with kit as the second
2. the per-package `lint` scripts, `lefthook.yaml`, and the five apps with their own `biome.jsonc`. Those exist mostly to undo Next rules in Vite apps; an `overrides` block does it in one place
3. rewrite the suppressions in 48 files, then go through the React Compiler findings
4. you: swap Cursor's Biome extension for `oxc.oxc-vscode`

📌 a script named `lint` or `fmt` hijacks bun: `bun lint` runs that script and not the linter. Use `--no-script` in hooks.

### not found

- a maintainer's word or date for bun browser tests, or for a bun language server
- a date for oxfmt 1.0, or for JS plugins leaving alpha
- user reports on `bun lint` from Hacker News or Reddit
- an independent benchmark of all three tools on one project, besides mine
- whether an align rule would hold in Biome: its JS plugins [can apply fixes](https://biomejs.dev/guides/plugins/), but I did not test one against its own formatter «?»
- type-aware speed on bytes: not run, the copies had no installed packages
- why bun lint reports 1 leftover `sort-keys` finding where oxlint 1.98 reports 7 on the same text (cause not checked)

<!-- end -->

# macos — how a Mac app reaches a stranger

read 25 Dec 2026, 🕊️ Duet's research; the whole of it with every link: `~/frame/docs/research/app-ship-macos.md`. `?` = nobody confirmed it.

## with no money

- a disk image, downloads on GitHub Releases, the update feed on GitHub Pages: all free
- **the first open without Apple's check**: «Not Opened» → Done → System Settings › Privacy & Security → Open Anyway, twice, and the password. once per app
- **our own certificate works**: a permission is tied to the bundle id and the certificate. the throwaway «ad-hoc» signature loses it at every update
- **Sparkle** updates such an app on its own key alone. it never goes down a version: take the bad one out of the feed, ship the old code under a higher number
- `?` the permission survives an update on 27.3; the dry run answers it

## macOS 27.3, 14 Dec 2026

- Accessibility became «System & App Protection Override»: given by hand, past red warnings. a paid account doesn't remove it
- the lighter road is «Choose Apps», where a person names the apps yours may read. `?` it is enough to read a selection and send ⌘C: try it with a throwaway app first
- the drag helper: a small branded window beside System Settings, «drag <app> here», spares people the search for the app. `?` 27.3's list takes a dropped app: try it first
- the old call that raised the question may show nothing, so the app opens the pane itself
- permissions given before 27.3 stay, so an old Mac of ours never shows a stranger's walk

## $99 a year, Apple's account

- buys: the first open becomes one «Open», and Homebrew's list takes the app
- doesn't buy: the permission walk gone
- moving to it later costs every person one more permission walk
- it is needed outside the App Store too; the store adds Apple's review on top. dima, 25 Dec 2026: no store and no fee for now, both kept as ideas

## apps worth copying

- Rectangle, AltTab: the permission walk · Keka: the page · Maccy: privacy words · Itsycal: change notes · MonitorControl: the about window

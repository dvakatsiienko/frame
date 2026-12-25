---
name: app-essentials-ship
description: Load BEFORE an app goes to people outside this Mac — «ship the app», «distribute», «installable», «download page», «dmg», «auto-update», «Sparkle», «version the app», «release», «about page», «licence for the app», «donations», «buy me a coffee» — and while shaping an app strangers will install. Not for a new app's own files (`app-essentials-setup`), nor for a web app's deploy.
---

# app-essentials-ship

what an app needs before a stranger installs it. this list is its one home: a shaping, a grill or a spec points here and never copies it.

## how an app uses it

1. **the sheet**: `SHIP.md` in the app's folder, a line per item below: `✅` with its proof, `⬜`, or `🚫` with the reason dima gave. done when every item has its line
2. **what needs dima**: the name, money, a licence, a public page, an account in his name. each is asked, with a pick; none is assumed from a skill
3. **the build** goes through `clio:shape-idea` and signed tickets like any work; the sheet is what the exit lines are cut from
4. **the dry run** closes it: a fresh user account and the real download from a browser: install, refuse the permission, allow it, update over the old version, uninstall, look at what stayed. a virtual Mac (`tart`) does it for an older system. the developer's own Mac hides faults, since its permissions are old
5. **the sharpening**, after every release: what a stranger stumbled on becomes a line here, an item nobody needed goes. done when this file was read against that release

## before the first release

**who it is**
- a name, searched on the web, GitHub, the App Store and one trademark list; a common word takes a second one beside it
- a bundle id, chosen once: settings and permissions hang on it
- the about window: name, version, one line of what it does, then links: site, what's new, licences, report a problem, support

**what it promises**
- the lowest system and the chip, set in the app and written on the page; only what was run is claimed
- two version numbers: one for people (`1.2.0`), one build number that only grows, which the updater compares
- a licence for the app, and one list of every library, voice, model, font and icon inside it with its own licence. one GPL part sets the licence of the whole
- privacy in three or four true sentences: what stays on the machine, every call to the net, what a report holds. the logs are read first: a person's text never sits in one

**the way in**
- a first success before the first hard step: the app shows what it does, then asks for a permission
- each permission explained in its own small window, one button to the exact place, and a way on without it
- keys chosen at setup and checked for a clash; ours may be taken on a stock keyboard
- every control reachable by keyboard and named for VoiceOver

**the way it stays alive**
- one signing certificate kept for good, two backups, never in a repo: a new one costs every person their permission
- updates from the first release: a notice, the change notes, one click, a restart. the update key has two backups
- change notes for people, newest first, a plain sentence a change
- a way back: old downloads are kept, the settings file carries its own version and is copied before its shape changes
- a few days on dima's own machine before a version is offered to others
- one release command that does every step, signing last

**the way out**
- one place to report a problem, with a «copy diagnostics» button that shows what it copies
- uninstall words, tested: every place where something stays

**the page**
- top down: one line, a short clip, the button with version and size, the system it needs, the first-open steps in pictures, what's new, privacy, licence, uninstall, contact, support

## later, each on its own reason

- a paid Apple account, Homebrew's list, a beta channel, crash reports sent with a yes each time, other languages
- donations: a quiet «support» line that opens our own page, never a pop-up and never a service's address inside the app, so a service changes with no new version

## cut for one person

terms of service, a cookie banner, site statistics, a slow rollout by groups, a trademark registration

## references

facts that age, each with its date; re-read the live page before building on one or publishing it:
- [macos.md](references/macos.md) — first open, permissions, signing, Sparkle, what $99 buys: read for any Mac app
- [donations.md](references/donations.md) — which services pay out to Ukraine, and their cut: read before a support page

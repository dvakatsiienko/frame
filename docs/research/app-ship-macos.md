---
dies-when: speak shipped and app-essentials-ship holds what stayed true
---

Ticket: FRM-668

# speak on anyone’s Mac: install it, update it, never break it

25 Dec 2026. A job for clio, wish FRM-668. Card text: yes.

**The answer.** speak can go to strangers with no money spent: one app in a disk image, the voice inside it, signed with one certificate of our own that never changes, updated by Sparkle with one click. The stranger pays for our missing Apple account once, with a trip to System Settings. The bigger wall is new: since macOS 27.3 (14 Dec 2026) the permission speak needs is given by hand, through red warnings, and a paid account doesn’t remove that.

**Three things to know before anything else**

- **The Mac speak lives on runs 27.2.1, so it doesn’t show what a stranger sees.** 27.3 renamed Accessibility to «System & App Protection Override» for ordinary apps ([Apple, 14 Dec 2026](https://support.apple.com/en-us/148830)). Permissions given earlier stay ([Apple, beta 2 news, Nov 2026](https://developer.apple.com/news?id=oqng0zjk)), so even after the update his own speak won’t show the new walk.
- **Today’s speak can’t start on most Macs.** The installed binary asks for macOS 27.2 or newer, because the compile step names no lower one (`script/daemon-compile.sh`, read with `vtool`).
- **A twin exists and proves the road: Aloud.** Same idea, same Kokoro voice, MIT, no paid account, no Apple check. It left MLX for a native engine and puts the voice inside the app ([readme](https://github.com/tilakp/aloud), [its spec](https://github.com/tilakp/aloud/blob/main/SPEC.md), 11 Oct 2026).
How to read this: «?» marks what nobody could confirm. «Read» is the day a page with no date was opened. A line with no link is our own advice or comes from speak’s code.


## Part 1. The guide: what a small free Mac app needs before strangers get it

General, for every later app. In this order it is also a work list.


### Before the first release

- **A bundle id, chosen once.**

- What and why: the app’s permanent name inside macOS ([Apple, read 14 Dec 2026](https://developer.apple.com/documentation/xcode/preparing-your-app-for-distribution.md)). Settings and permissions hang on it; change it and people lose both.
- A good one: your own domain backwards, or `io.github.<user>.<app>` with no domain.
- **A name nobody else has.**

- What and why: a look through the web, GitHub, the App Store, Homebrew and one trademark search. A common word can’t be found and invites a clash.
- A good one: one short name, with a second word on the page if the first is common.
- **One signing certificate, kept for good.**

- What and why: macOS ties a permission to the app’s signature. With the throwaway «ad-hoc» signature every update loses the permission ([Apple TN3127, revised 2 Apr 2024](https://developer.apple.com/documentation/technotes/tn3127-inside-code-signing-requirements)). With one certificate, even self-made, it stays: shannoncoat’s author reports six reinstalls in a row that kept it ([readme, read 25 Dec 2026](https://git.bdeshi.space/bdeshi/shannoncoat/src/tag/0.0.8)).
- A good one: valid for ten years or more, two backups, never in the repo.
- **Two version numbers.**

- What and why: one that people see (`1.2.0`) and a build number that only grows. The updater compares the second ([Sparkle, read 25 Dec 2026](https://sparkle-project.github.io/documentation/publishing/)).
- A good one: VoiceInk, 2.31 and 231.
- **The lowest macOS and the chip, both true.**

- What and why: set in the app and written on the page, so an old Mac refuses politely.
- A good one: Rectangle names the last version for older systems ([readme, read 28 Oct 2026](https://github.com/rxhanson/Rectangle)). Claim only what was run.
- **A licence for the app.**

- What and why: with none, nobody may copy or share it ([GitHub docs, read 8 Nov 2026](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/licensing-a-repository)).
- A good one: MIT, as Rectangle, Maccy, Stats and MonitorControl have. GPL-3.0, as AltTab has, if a closed paid copy would bother you. An app Apple hasn’t checked gains from open code: a stranger can look.
- **Licences of what it ships.**

- What and why: one list of every library, voice, model, font and icon, with author, licence and link. Voices and models are often stricter than code, so read each one’s own page.
- A good one: reachable from the about window. Watch for GPL parts: one inside your app sets the licence of the whole.
- **The about window.**

- What and why: the standard macOS panel. It fills itself from the app’s data and one `Credits` file ([Apple, read 18 Oct 2026](https://developer.apple.com/documentation/appkit/nsapplication/orderfrontstandardaboutpanel%28options:%29.md)).
- A good one: name, version and build, one line on what it does, copyright, then links: site, what’s new, licences, report a problem, support. MonitorControl’s is close ([code, read 25 Dec 2026](https://raw.githubusercontent.com/MonitorControl/MonitorControl/main/MonitorControl/View%20Controllers/Preferences/AboutPrefsViewController.swift)).
- **Privacy words.**

- What and why: three or four true sentences: what stays on the Mac, every call to the net, what a problem report holds, who to write to.
- A good one: Maccy, «Everything is stored on your computer» ([site, read 25 Dec 2026](https://maccy.app/)). Stats names each outside call ([readme, read 29 Oct 2026](https://github.com/exelban/stats)). Cheapest of all: collect nothing.
- Not needed: Apple’s privacy manifest. Its «required reasons» half leaves macOS out ([Apple, read 19 Dec 2026](https://developer.apple.com/documentation/bundleresources/privacy-manifest-files.md)), and we found no demand for it outside the App Store «?».
- **Permissions, explained before they are asked.**

- What and why: ask when the feature is used, in one plain sentence ([Apple, updated 21 June 2023](https://developer.apple.com/design/human-interface-guidelines/privacy.md)).
- A good one: its own small window, one button to the exact place in Settings, and it moves on by itself once access is there. AltTab shows one permission at a time and a helper card beside System Settings that names the next press ([its rules, Dec 2026](https://github.com/lwouis/alt-tab-macos/blob/HEAD/src/secondary-windows/permission-window/PermissionFlowSpecs.md)). Always leave a way on without it.
- **A first start that ends in a success.**

- What and why: short, skippable, good defaults, no licence text, no big download first ([Apple, updated 10 June 2024](https://developer.apple.com/design/human-interface-guidelines/onboarding.md)).
- A good one: Handy has a «Try it» screen inside its setup ([code, read 25 Dec 2026](https://github.com/cjpais/Handy/tree/HEAD/src/components/onboarding/screens)).
- **One way to report a problem.**

- What and why: GitHub issues, and a mail address for people without an account.
- A good one: a «copy diagnostics» button with the version, macOS, chip, settings and last errors, never the person’s text, and it shows what it copied.
- **Uninstall words, tested.**

- What and why: quit, bin, then every place where something stays: settings, caches, logs, login item, permission.
- A good one: Rectangle gives the exact lines ([readme](https://github.com/rxhanson/Rectangle)). A button only when big or running things stay behind. The permission line always names the app, `tccutil reset All <bundle id>`; without the name it resets every app.
- **The download page.**

- What it holds, top down: one line on what it does; a short clip; the button with version and size; macOS and chip; the unknown-developer steps in pictures beside the button, with one honest sentence why; a checksum; what’s new, privacy, licence, source, uninstall, contact, support.
- A good one: Keka, all of it on one screen ([site, read 25 Dec 2026](https://www.keka.io/en/)). A GitHub readme with the Releases page is enough to start.
- **Updates, from the first release.**

- What and why: the first version is the one everybody has, and an app without an updater can’t be reached. Every update from a browser also meets Apple’s warning again «?».
- A good one: Sparkle, free (part 3).
- **A backup of the update key.**

- What and why: the key that signs updates. Sparkle promises a rescue for a lost key only to apps with a paid certificate ([docs, read 25 Dec 2026](https://sparkle-project.github.io/documentation/)). Without one, everybody downloads by hand again.
- A good one: two copies, one in the password manager, one offline.
- **Change notes.**

- What and why: for people, newest first, with dates ([Keep a Changelog, read 24 Dec 2026](https://keepachangelog.com/en/1.1.0/)). The updater shows them in its window.
- A good one: Itsycal, one plain sentence a change ([read 25 Dec 2026](https://www.mowglii.com/itsycal/versionhistory.html)).
- **A way back.**

- What and why: old downloads never deleted. A settings file that carries its own version number, ignores what it doesn’t know, and is copied before a change of shape.
- The rest is in part 3.
- **Keyboard and VoiceOver.**

- What and why: every control reachable and named, enough contrast ([Apple, updated 9 June 2025](https://developer.apple.com/design/human-interface-guidelines/accessibility.md)).
- A good one: standard Mac controls give most of it free.
- **One release command.**

- What and why: raise the build, test, build, sign last, pack, checksum, notes, upload. People forget steps, scripts don’t.
- **A dry run as a stranger.**

- What and why: a fresh user account, the real download from a browser, refuse the permission, allow it, update over the old version, uninstall, look at what stayed. Your own Mac has old permissions and hides the faults.
- **A quiet support line.**

- What and why: one line in the about window and the menu, opening your own page.
- Never a pop-up: people still publish ways to switch off Cyberduck’s ([May 2026](https://engineered.at/articles/mostly-disabling-the-cyberduck-nag-on-macos)).

### Later

- **The paid Apple account**: the first money worth spending (part 5).
- **Homebrew’s own list**: it takes only apps that pass Apple’s check ([rules, read 24 Dec 2026](https://docs.brew.sh/Acceptable-Casks)). Until then your own tap, for terminal people.
- **Crash reports that send themselves**: only with a yes each time, as AltTab does ([privacy page, updated 21 Oct 2026](https://alt-tab.app/privacy)).
- **A beta channel**: one tag in Sparkle, the day someone asks for betas.
- **Other languages**: words in one file from day one, English first.
- **Export and import of settings.**

### Added to your list

- the signing certificate and the update key with their backups; name clash; the lowest macOS; keyboard and VoiceOver; the release command; the dry run
- one line on the page: works offline or not, and what it takes at rest in memory and on disk
- anything that opens a local port answers this Mac only

### Cut, one person doesn’t need it

- terms of service, cookie banner, site statistics, press kit, forum, newsletter
- an installer package: it is for things that must live outside the app
- slow rollout by groups: it only helps if you can see failures come in, and we collect nothing
- registering a trademark: search yes, pay no

## Part 2. Donations, from Ukraine

**Pick: a monobank jar behind our own support page, Patreon second.** Most of the famous ones can’t pay a person in Ukraine, because they stand on Stripe, and Stripe isn’t there ([its list, read 25 Dec 2026](https://stripe.com/global)).

- **monobank jar, the easiest.**

- Cut: free from Ukrainian cards, 2% from foreign ones ([rates, read 25 Dec 2026](https://monobank.ua/taryfy)).
- The giver: one link, no account, any bank’s card through Apple Pay or Google Pay. Some foreign cards are refused ([jar page, read 24 Dec 2026](https://monobank.ua/banka)).
- The money: straight to your own card. One-time gifts only «?».
- Unknown: whether the bank is fine with a jar for this kind of income. Ask its support.
- **Patreon, for monthly support.**

- Cut: 10%, plus 2.9% and $0.30 a payment ([fees, updated 24 Nov 2026](https://support.patreon.com/hc/en-us/articles/11111747095181-Creator-fees-overview)).
- The money: its payout page names Ukraine, to a bank in hryvnia, from $10 ([updated 12 Dec 2026](https://support.patreon.com/hc/en-us/articles/39694936541965)).
- Weak spot: made for membership, clumsy for one coffee. The giver most likely needs an account «?».
- **Ko-fi through PayPal, worth one $1 test.**

- Cut: 0% on one-time tips on the free plan, plus PayPal’s fee ([read 24 Dec 2026](https://help.ko-fi.com/hc/en-us/articles/360002506494-Does-Ko-fi-Take-a-Fee)).
- Ukraine: sources disagree on whether a personal PayPal account there may take such payments: [no, 2022](https://dou.ua/lenta/articles/how-paypal-work-in-ukraine/), while [PayPal’s own Ukrainian page, 28 Sep 2026](https://www.paypal.com/ua/business/paypal-business-fees) lists fees for them.
**Closed to a person in Ukraine**

- Buy Me a Coffee: pays out through Stripe only, Ukraine isn’t listed ([updated 9 Oct 2026](https://help.buymeacoffee.com/en/articles/6258038-supported-countries-for-payouts-on-buy-me-a-coffee)). Its cut is 5% plus card fees.
- GitHub Sponsors: no fee from people, but you must live in a listed region, and Ukraine isn’t one ([read 24 Dec 2026](https://docs.github.com/en/sponsors/getting-started-with-github-sponsors/about-github-sponsors)).
- Liberapay: Ukraine isn’t listed ([read 25 Dec 2026](https://liberapay.com/about/global)).
- Polar: not on its list ([read 25 Dec 2026](https://polar.sh/docs/merchant-of-record/supported-countries)). Lemon Squeezy closes on 31 March 2027 ([read 24 Dec 2026](https://docs.lemonsqueezy.com/help/getting-started/supported-countries)).
**The button.** «Support speak» opens our own page, never a service. The services behind it can then change with no new version of the app.

**Tax: ask first.** A tax service letter of 16 Oct 2025 about a blogger’s donations says 18% and 5%, outside the single tax ([news, 20 Oct 2025](https://news.dtkt.ua/taxation/pdfo/104340-osoblivosti-opodatkuvannia-doxodiv-blogera-fop-na-jep-u-vigliadi-donativ-roziasnennia-dps)). It wasn’t written about an app.


## Part 3. The path for speak


### What to build

- **One app, `Speak.app`, in a disk image** with the Applications arrow. The voice sits inside, about 120–150 MB in all.
- **Our own certificate**, one for ever. speak already signs this way, and its permission hangs on the name and that certificate (checked on the installed binary).
- **Downloads on GitHub Releases, the list of versions on GitHub Pages.** Both free; a release file may be up to 2 GiB with no limit on traffic ([GitHub, read 28 Oct 2026](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases)).
- **Sparkle for updates**, version 2.11.1 today ([repo, Dec 2026](https://github.com/sparkle-project/Sparkle)).

### How it feels for a stranger, on macOS 27.3

- The page: one line, a clip, **Download**.
- They open the disk image and drag Speak to Applications.
- They open it. macOS says «Speak Not Opened» and «Apple could not verify Speak is free of malware…». They press **Done**, not «Move to Trash» ([a developer’s own app, 7 Oct 2026](https://flaviocopes.com/macos-open-anyway/)).
- System Settings › Privacy & Security, down to Security, **Open Anyway**, then **Open Anyway** again (Apple’s page says «Open»), then the Mac’s password ([Apple, 1 June 2026](https://support.apple.com/en-au/102445)). The button waits there about an hour ([Mac guide, read 25 Dec 2026](https://support.apple.com/guide/mac-help/open-a-mac-app-from-an-unidentified-developer-mh40616/mac)). This happens once.
- Speak opens a small window: **▶ hear it**. The voice reads a line. No permission needed, so the first success comes before the hard part.
- «Pick your key». A press sets it.
- «Let Speak read in your apps». The window says what it reads and what it never does, and a button opens the right place. There: **+**, choose Speak, **Choose Apps**, pick the browser and the mail app, set each to **At Any Time** ([Apple, 8 Dec 2026](https://support.apple.com/en-au/149699)). Speak notices and moves on.
- They select a line anywhere, press the key, and hear it.
- **For whoever stops at 7**: «skip, I’ll copy first». Then ⌘C and the key read the clipboard. No permission, still useful.
- **Before 27.3** step 7 is lighter: macOS asks by itself and one switch is turned on.

### Where people give up

- **At step 7.** On 27.3 the full permission is a page of red warnings and a password; one developer counts nine presses ([30 Nov 2026](https://wojciechkulik.pl/blog/macos-27-3-new-accessibility-permission-warning-is-beyond-ridiculous/)). Handy’s users «were stuck on the permissions screen» ([18 Dec 2026](https://github.com/cjpais/Handy/pull/2709)).
- **An app that can’t raise the question.** A developer saw on a test version of 27.3 that the old call shows nothing ([Apple forum, late 2026](https://developer.apple.com/forums/thread/860570)). AltTab no longer uses it there and only opens the pane (its code, 15 Dec 2026). speak uses exactly that old call today (`daemon/main.swift`).

### Three apps, their first five minutes

- **Rectangle** (window mover, checked by Apple): a disk image, drag, «Open», then its own window «Authorize Rectangle» with one button. On 27.3 it lists what it does and doesn’t do with the access, and three steps through «Choose Apps». It looks for the access several times a second and closes by itself ([code, read 25 Dec 2026](https://github.com/rxhanson/Rectangle/blob/HEAD/Rectangle/AccessibilityAuthorization/ProtectionOverrideView.swift)).
- **Handy** (dictation, checked by Apple): languages, a permission screen that says why and shows «Waiting» then «Allowed», a voice model, a try-it screen ([its texts, 21 Dec 2026](https://github.com/cjpais/Handy/blob/HEAD/src/i18n/locales/en/translation.json)).
- **Aloud** (speak’s twin, not checked by Apple): a disk image, drag, open once and dismiss, Open Anyway, then a walk to the permission. «You only need to do this once» ([readme, 11 Oct 2026](https://github.com/tilakp/aloud)).
- One warning from a fourth: CapyBar shipped unchecked and wrote «macOS asks again after every update»; within days it bought the account ([releases, Nov 2026](https://github.com/stepn1k/CapyBar/releases)). One constant certificate is what avoids that.

### An update

- Once a day Speak looks by itself. «A new version of Speak is available!», the change notes, **Install Update**, then **Install and Relaunch**. It comes back as the new one.
- For an app in the menu bar, a dot and a line in the menu are better than a window over someone’s work; Sparkle has a mode for that ([docs, read 25 Dec 2026](https://sparkle-project.github.io/documentation/gentle-reminders/)).
- **It works without Apple’s check.** By its code an update passes on Sparkle’s own key alone, which even allows a change of certificate later. It also takes the «from the internet» mark off, so Apple’s warning shouldn’t come back ([validator](https://github.com/sparkle-project/Sparkle/blob/2.x/Sparkle/SUUpdateValidator.m), [installer](https://github.com/sparkle-project/Sparkle/blob/2.x/Autoupdate/SUPlainInstaller.m), read 25 Dec 2026).
- **The permission should stay** with the same certificate and bundle id. On 27.3 nobody has shown it yet «?».
- **The rivals**: Homebrew alone is closed to us. A home-made «new version» notice sends people through Apple’s warning again. The updaters of Electron, Tauri and Velopack are for other kinds of apps.

### Safety, sized for one person

- **Needed:** the two version numbers; the lowest macOS written in the feed; a few days on dima’s own Mac before the feed names a version; old downloads kept; settings that survive.
- **The way back:** Sparkle refuses to go down a version. So take the bad one out of the feed, then ship the old code under a higher number.
- **Crashes:** a «report a problem» line that shows the newest crash file for the person to send. The file is made by macOS.
- **Too much for now:** a beta channel, slow rollout, Sentry. AltTab, Maccy and VoiceInk ship with no channels and no slow rollout in their feeds (read 25 Dec 2026).

### The voice

- **We may ship it.** Kokoro’s weights are Apache-2.0, «can be deployed anywhere» ([card, read 24 Dec 2026](https://huggingface.co/hexgrad/Kokoro-82M)); its voices sit in the same place with no other licence named. We owe the licence text and a credit.
- **Today’s Python engine we shouldn’t ship.** It is 1.3 GB on this Mac, plus a 678 MB model folder. It also carries espeak, which is GPL-3.0 (found inside the installed tool).
- **Take FluidAudio**, a native Swift engine: Apache-2.0, no GPL parts, macOS 14 and up. Pick its small route: about 149 MB. Its own choice on macOS 27 is about 700 MB ([its page, 20 Dec 2026](https://github.com/FluidInference/FluidAudio/blob/main/Documentation/TTS/KokoroAne.md)).
- **What it gave Aloud**, by its author, on an M2: key to first sound from about 700 to 280 ms, peak memory from 8.6 to 0.73 GB.
- **What it may cost us:** Aloud lost its word highlight in the move. FluidAudio now returns the length of each sound, enough to rebuild the word marks (same page, «Word timing»), but they don’t always match one to one.
- **Inside the download, not fetched.** Apps with many big models fetch them, as Handy and VoiceInk do. A reader with one small voice puts it inside, as Aloud does. It also lets us say: works with no internet.

### What a stranger’s keyboard does

- On a stock Apple keyboard F4 opens Spotlight and F5 starts dictation ([Apple, read 25 Dec 2026](https://support.apple.com/guide/macbook-air/apdab672d5e9/2023/mac/14)). So the default must be a combination, chosen at setup and checked for a clash. A first guess: ⌃⌥S «?».
- The key itself needs no permission. Reading the selection does.

## Part 4. From today to there

Sizes: S is up to a day, M is several. Read from speak’s code at `7f37eb40`, 25 Dec.

**First, two tries that can change the plan**

- **Does «Choose Apps» on 27.3 let an app read a selection and send ⌘C?** (S) Nobody online answers it. It needs a throwaway app with a fresh bundle id on a Mac with 27.3. If no, step 7 above becomes the scary full permission, and «copy first» becomes the main road.
- **Does Kokoro in FluidAudio sound as good to dima?** (S) af_heart, speak’s usual texts, names and code words. By the voice rule he hears it before anything moves.
**Then the app**

- **Settle the name and the bundle id.** (S) `com.dima.x-speak` is a home name. «Speak» is also a large language-learning app ([App Store, read 25 Dec 2026](https://apps.apple.com/us/app/speak-learn-english/id1286609883)), so a second word helps.
- **Make one app bundle.** (M) Today it is a bare program with no app around it. It needs the bundle, an icon, a menu-bar item, the version numbers, and a lowest macOS of 15, say, in place of 27.2.
- **Put the voice inside the app.** (M) FluidAudio takes the place of the Python server, `kokoro-marks.py` and port 7385. The engine contract in `daemon/core/` stays.
- **Put the settings page inside the app.** (M) The page is already built files. The node server mostly passes calls to the daemon, so the app can show the page in its own window and answer them itself. Only the week’s sums (`stats.ts`) need moving. No node, no port, no browser tab.
- **Cut the ties to this Mac.** (S) `--config` becomes the one known place, which exists already. `--keys-run` goes; the keychain road stays. The launchd job becomes macOS’s own «open at login», off until asked. The chain a stranger starts with: Kokoro, then the Mac’s voice.
- **Stop writing people’s words down.** (S) Each press logs the first and last 40 characters of the selection (`daemon/core/press.swift`), into a file that is at 19 MB and grows. For strangers: lengths only, and a size limit.
- **Let people pick the keys.** (S) F4, F5 and ⇧F4 are fixed in `daemon/hotkeys.swift`.
- **The first start and the permission guide.** (M) Steps 5 to 8 of the stranger’s walk, one text for 27.3 and one for older. Reuse AltTab’s lesson: on 27.3 the running app can keep an old answer, so it asks from a fresh copy of itself.
**Then the release**

- **Sparkle, its key, the feed.** (S) Both keys backed up before the first release.
- **The release command, the page, the about window, licences, privacy, uninstall, support.** (M) Part 1 is the list.
- **The dry run.** (S) A fresh account on 27.3: install, refuse, allow, update from one version to the next, uninstall. Watch three things at the update: Apple’s warning, a question about changing apps, the permission.
- **Three friends, then the link in public.** (S)
**His own speak stays safe meanwhile.** The new app gets its own id, its own socket and its own settings place, and never runs beside the live one with the same keys. He moves over when it reads as well as today’s. His cloud keys will likely need typing in once more, since the keychain ties them to the old program «?».


## Part 5. What costs money

- **Nothing for the first release.** GitHub, Pages, Sparkle, the certificate, Kokoro and FluidAudio are free.
- **Apple’s account, $99 a year, later.**

- It buys: step 4 of the walk gone, one «Open» in its place, and a door to Homebrew’s list ([Apple, read 22 Dec 2026](https://developer.apple.com/support/developer-id)).
- It doesn’t buy: step 7 gone. Rectangle and AltTab have the account and still walk people through it.
- No waiver for one person, in any country ([Apple, read 25 Dec 2026](https://developer.apple.com/help/account/membership/fee-waivers)).
- If a year isn’t renewed, what was shipped keeps running; new updates need it again once the certificate runs out (first link).
- Moving later costs each person one more permission walk, so sooner is cheaper than later.
- **Perhaps open later:** apps that help people with disabilities can ask Apple for the old, light permission; details «will be available soon» ([Apple, Nov 2026](https://developer.apple.com/news?id=oqng0zjk)). A reader could argue for it. It most likely needs the account «?».
- **A domain**, if wanted. The page can live on GitHub.
- **Donations** cost only their cut (part 2).

## Part 6. What we couldn’t confirm

- whether «Choose Apps» covers the selection and ⌘C (step 1 of part 4 answers it)
- whether a self-signed app keeps its permission, and updates with no extra question, on 27.3 (step 13 answers it)
- whether the final 27.3 still shows nothing on the old call; the reports are from test versions
- FluidAudio on 27.3; it was tested on 27.0
- the exact words on the new red screens, and what the login list calls a self-signed app
- whether a second download from a browser meets Apple’s warning again: likely
- monobank’s view of a jar for this; PayPal for a person in Ukraine; Patreon givers without an account
- real «I gave up» stories: most GitHub issue pages were closed to us, so that part is thin
**How it was read.** Three Opus readers with the researcher card at medium, side by side; the main sources opened a second time by the one who wrote this. Many pages came as stored copies, so look at a fee on the live page before publishing it. The Exa and Parallel lanes weren’t run: they need a key, and this job was to use none. No install, no account, nothing written on the Mac.

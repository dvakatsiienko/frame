# herdr — tray — quick terminal

wish: PK-363 · legend and the other areas: [FTR.md](../FTR.md)

- ⬜ ctrl-j opens and closes the quick-terminal tray
  - given any view shows
  - when dima presses ctrl-j
  - then the tray with its quick terminal opens, and a second press closes it
  - and it opens on the shown space's own shell, in the space's folder, with the keyboard in it; no button opens it
  - and the shell belongs to no tab and keeps running while the tray is hidden; another space shown swaps the tray to that space's shell; exiting the shell hides the tray, and the next ctrl-j starts a new one
  - and its head row reads a shell icon, «Terminal», «Local» and the space's name («starting…» while one starts), with × at the right to hide it, its hint card «hide ⌃ + J · the terminal keeps running», the keys as caps; «Dev container» joins «Local» only where that agent is set up, not on his mac
  - and before a space's first shell is there the tray reads «Starting the terminal…»; a start that fails keeps those words, or the shell shown last, and is tried again after a minute
  - decision: herdr ships no tray: `x-herdr-terminal-header` (was zoo's `quick-term`) is the tray's head row and its whole logic (a kept terminal per space, found again after a restart, local or dev container, the keyboard on open); the terminal in it is herdr's own. it stays, as `x-herdr-terminal-header` (dima, 18:11)
  - decision: the tray stays and is rebranded as ours, after my-tabs (dima, 16:41); bound in `keys.json` `global` by clio on his word, backup `~/.local/state/herdr-mod-backups/keys-1641.json`
  - decision: a `global` ctrl+letter is taken from the terminal (herdr's guide, § Keys), so in a thread's Terminal view cc's ctrl+j new line no longer reaches cc (read from the guide, not probed by a keypress)

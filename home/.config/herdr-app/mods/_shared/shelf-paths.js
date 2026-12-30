// where each file the mods share with x-mod-stash, x and Claude Code lies: one name each, kept here, all under his home folder

const SHELF = '.claude/shelf';

/** cc's registry: a live session's record, `<pid>.json` */
export const SESSIONS_DIR = '.claude/sessions';
/** x's thread store */
export const THREADS_FILE = `${ SHELF }/fleet/threads.json`;
/** each day's turn log, a folder a day */
export const EVENTS_DIR = `${ SHELF }/board/events`;

/** each thread's drawn state as x-mod-stash writes it, `<sid>.json`, and the fleet's beside them */
export const STATES_DIR = `${ SHELF }/board/herdr-state`;
export const FLEET_FILE = `${ STATES_DIR }/fleet.json`;
/** crow's newest tips for him, by herdr/contracts/crow-tips.schema.json; in a folder, since a file beside the states is read as a thread's */
export const CROW_TIPS_FILE = `${ STATES_DIR }/crow/tips.json`;
export const LANES_FILE = `${ SHELF }/fleet/lanes.json`;
export const USAGE_FILE = `${ SHELF }/fleet/cc-usage-window.json`;
/** what x's watcher, `x hang-heal`, saw of each thread at its last minute */
export const WATCHER_FILE = `${ SHELF }/logs/hang-heal/status.json`;
/** the second wind's numbers as the stash applies them */
export const WIND_FILE = `${ SHELF }/board/second-wind.json`;
/** an agent's reactions on his messages, `<sid>.jsonl` */
export const REACTIONS_DIR = `${ SHELF }/board/reactions`;
/** cc's «You should know» notes, `<sid>.jsonl` */
export const SIDE_NOTES_DIR = `${ SHELF }/seen/you-should-know`;

/** herdr's own writes, which the stash reads: his settings, his ticks and joins by session, the band's presses */
export const SETTINGS_DIR = `${ SHELF }/board/herdr-settings`;
export const SETTINGS_FILE = `${ SETTINGS_DIR }/settings.json`;
export const TICKS_DIR = `${ SHELF }/board/orbit-ticks`;
export const JOINS_DIR = `${ SHELF }/board/herdr-joins`;
export const PRESS_DIR = `${ SHELF }/board/band-presses`;
export const PRESS_FILE = `${ PRESS_DIR }/band.jsonl`;

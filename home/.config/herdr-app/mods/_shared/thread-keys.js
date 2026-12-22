// herdr's shared-state keys antenna publishes under and the deck and the tab bar read: one name each, kept here

/** each thread's drawn name by its address */
export const NAMES_KEY = 'x-herdr-antenna.names';
/** the threads' pids in his order: the deck orders orbit by it */
export const ORDER_KEY = 'x-herdr-antenna.order';
/** each thread's pid by its address: the deck finds the focused thread by it, the tab bar a thread's wait line */
export const PIDS_KEY = 'x-herdr-antenna.pids';
/** antenna's knobs as last saved, live: antenna and the tab bar redraw at once */
export const ANTENNA_SETTINGS_KEY = 'antenna.settings';

// one press of Enter or ⌘Enter in a herdr text box acts once, a held one too. herdr hands the box's Enter to the mod
// as its own action, each repeat of a held key one more (FRM-648 step 111's probe), so a press is told by events alone,
// never a clock (x:guide-code § state): the key is up, or held since it acted.

/** @typedef {'up' | 'held'} KeyState */
/** @typedef {'pressed' | 'released' | 'cmdReleased' | 'blurred'} KeyEvent */

/** the key's next state: a press holds it, any other event lets it go @param {KeyEvent} event @returns {KeyState} */
export const next = (event) => (event === 'pressed' ? 'held' : 'up');

export function createKeyPress() {
    /** @type {KeyState} */
    let state = 'up';
    let isCmd = false;
    return {
        /** the box lost focus: a key-up it never heard does not hold the next press */
        blurred() {
            state = next('blurred');
            isCmd = false;
        },
        /**
         * the held modifiers changed: ⌘ let go ends a ⌘Enter, whose Enter key-up macOS never sends. a ⇧ or ⌥ tapped under
         * a held Enter ends nothing, or the key's next repeat would act
         * @param {boolean} isCmdNow
         */
        modifiers(isCmdNow) {
            if (isCmd && !isCmdNow) state = next('cmdReleased');
            isCmd = isCmdNow;
        },
        /**
         * the box's Enter or ⌘Enter action: acts once a press, a held key's repeats do nothing
         * @param {boolean} [isUnderCmd] a ⌘Enter: ⌘ may have gone down before the box had the keyboard
         * @returns {'act' | 'repeat'}
         */
        pressed(isUnderCmd = false) {
            const was = state;
            state = next('pressed');
            if (isUnderCmd) isCmd = true;
            return was === 'up' ? 'act' : 'repeat';
        },
        released() {
            state = next('released');
        },
    };
}

/** a ⌘Enter closer than this to the one before is a held key's repeat: this mac repeats every 15 ms, the first after 150 ms */
export const CMD_REPEAT_MS = 100;
/** ⌘ let go with Enter still down turns the held key's repeats into a plain Enter, the first up to this long after */
export const CMD_TAIL_MS = 250;

/**
 * ⌘Enter under a held ⌘: herdr sends the box no key-up and no `is_held`, only ⌘Enter's action (FRM-648 round 2, the
 * 15:27 trace), so a tap is told from a repeat by its gap alone; a hold past the first repeat acts twice (dima's o6)
 */
export function createCmdEnter() {
    let last = Number.NEGATIVE_INFINITY;
    return {
        /** an Enter without ⌘ is the held ⌘Enter going on, never a press of its own @param {number} at */
        isTail: (at) => at - last < CMD_TAIL_MS,
        /** @param {number} at @returns {'act' | 'repeat'} */
        pressed(at) {
            const gap = at - last;
            last = at;
            return gap < CMD_REPEAT_MS ? 'repeat' : 'act';
        },
    };
}

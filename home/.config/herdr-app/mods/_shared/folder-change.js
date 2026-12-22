// «watch a folder, read again»: the one loop every mod's shelf reads run on

import { watchFolder } from 'herdr';

const WATCH_RETRY_MS = 5000;

/**
 * runs `act` once, then at each change of the folder, told the paths that changed (none: herdr let the watch go, so
 * anything may have). the next watch is armed before `act` reads, so a change in between still wakes it; a folder not made
 * yet is asked for again, so its first file is still read
 * @param {import('gpui-kit').Context | import('gpui-kit').AsyncContext} cx @param {string} dir
 * @param {(cx: import('gpui-kit').AsyncContext, changed: string[]) => unknown} act a promise it returns ends before the next run
 */
export function onFolderChange(cx, dir, act) {
    cx.spawn(async (cx) => {
        const arm = async () => {
            try {
                return await watchFolder(dir);
            } catch {
                return /** @type {string[]} */ ([]);
            }
        };
        /** @type {string[]} */
        let changed = [];
        for (;;) {
            // a reloaded mod's old build ends here: its next `cx` use throws, and nothing below may catch that
            cx.timer.after(0, () => {});
            const watch = arm();
            try {
                await act(cx, changed);
            } catch (err) {
                console.error(`a read of ${dir} failed: ${err}`);
            }
            changed = await watch;
            // a watch let go or refused: a pause, so two that push each other out never spin
            if (changed.length === 0)
                await new Promise((done) =>
                    cx.timer.after(WATCH_RETRY_MS, () => done(null)),
                );
        }
    });
}

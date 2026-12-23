// tells the land that a new chat drew: herdr reports no mod's draw, and a start cut short at high load left the opening
// screen up for half a minute until a reload by hand (FRM-784)

import { mkdir, writeFile } from 'fs/promises';
import { appHome } from 'herdr';

const DIR = 'data/x-herdr-chat';

/** writes `drawn.json` at a start's first drawn thread, once: `herdr/herdr-mods-land.ts` reads it after its copy */
export function createDrawnStamp() {
  let isTold = false;

  return {
    /** @param {import('./chat-types.js').Context} cx */
    tell(cx) {
      if (isTold) return;
      isTold = true;
      cx.timer.after(0, async () => {
        const dir = `${ appHome() }/${ DIR }`;
        try {
          await mkdir(dir, { recursive: true });
          await writeFile(
            `${ dir }/drawn.json`,
            JSON.stringify({ at: Date.now() }),
          );
        } catch {
          // untold, the land reloads the chat once more than it needed
        }
      });
    },
  };
}

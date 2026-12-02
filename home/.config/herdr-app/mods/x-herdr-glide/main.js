// x-herdr-glide: each running lane's card under antenna, its block sized to them (glide-view.js); once the deck's own
// glide copy, a block of its own since FRM-709. MODULES.md names the module that owns each part.

import { readdir } from 'fs/promises';
import { View, div } from 'gpui-kit';
import { appHome, props, readTextFile } from 'herdr';

import { ORDER_KEY } from './glide-order.js';
import { createGlide } from './glide-view.js';
import { carryDeckValue } from './legacy.js';

export default class Glide extends View {
    /** @type {ReturnType<typeof createGlide> | null} made at init, when its props are known */
    glide = null;

    /** @param {unknown} _props @param {import('./deck-types.js').Context} cx */
    init(_props, cx) {
        const glide = createGlide(props()?.block ?? 'glide');
        this.glide = glide;
        glide.init(cx);
        // his order, kept by the deck before the split, comes over once; `init`'s own awaits can run under another
        // mod's store (the mods' hazards), so the read starts from a timer
        cx.timer.after(0, (cx) =>
            cx.spawn(async (cx) => {
                const isCarried = await carryDeckValue(
                    ORDER_KEY,
                    localStorage,
                    {
                        appHome,
                        readTextFile,
                        readdir,
                    },
                ).catch(() => false);
                if (!isCarried) return;
                glide.reorder();
                cx.notify();
            }),
        );
    }

    render() {
        return this.glide ? this.glide.render() : div();
    }
}

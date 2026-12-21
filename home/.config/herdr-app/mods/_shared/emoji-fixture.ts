// the emoji store as a test holds it, imported for that alone: the stash tests' frozen copy, never the live file, so a swap
// there reds no row that draws today's glyph
import {
    EMOJI_STORE,
    holdStore,
} from '../../../../.claude/plugin-x/mods/x-mod-stash/tests/emoji-store.ts';
import { holdEmoji } from './emoji-names.js';

export const fixture: Record<string, string> = JSON.parse(EMOJI_STORE);
holdEmoji(fixture);
// the stash's own words, which a chat test joins
holdStore();

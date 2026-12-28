// 🚦 the deck was called board: two saved settings keep their old name beside the new one while a thread may still run the
// old version, or main may go back to it. every write here writes both, the old one first; the old version writes the old
// one alone and never deletes it, so where they differ it wrote last, and the old one is believed (FRM-802)
export const DECK_PART = 'stash.deck';
const OLD_PART = 'stash.board';
export const DECK_COLOUR = 'deck-colour';
export const OLD_COLOUR = 'board-colour';

// the 🎛️ switches as the store holds them, read under the new name
export function partsRead(kept: Record<string, boolean>) {
  const { [ OLD_PART ]: old, ...rest } = kept;

  return old === undefined ? rest : { ...rest, [ DECK_PART ]: old };
}
// and as they are written back
export function partsWritten(parts: Record<string, boolean>) {
  const isOn = parts[ DECK_PART ];

  return isOn === undefined ? parts : { ...parts, [ OLD_PART ]: isOn };
}

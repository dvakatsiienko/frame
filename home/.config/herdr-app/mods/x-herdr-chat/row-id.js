// every row's id: a message's own, or a row under it as the message's id and a tail. the one file that makes and reads
// a tail, so a new kind of row is known to the saved reading place, a press and a page landing at once. a joined
// message's own `<uuid>#1` is a real id and no tail

const SENT = '#sent';
const UNSEND = '#unsend';
const PICTURES = '#pictures';
const CARD = '#card';
const FILE = /#file-(\d+)$/;
const NOTE = /#note-(.+)$/;
const CALL = /#call-[^#]+(?:#card)?$/;
const TAIL =
  /#(?:file-\d+|call-[^#]+(?:#card)?|note-.+|side-\d+|pictures|sent|unsend)$/;
// the list cuts the row under his reading place into two items
const HALF = /#(above|below)$/;

/** the `n`th file a reply names @param {string} id @param {number} n */
export const fileRowId = (id, n) => `${ id }#file-${ n }`;
/** a reply's pictures, one row of squares @param {string} id */
export const picturesRowId = (id) => `${ id }${ PICTURES }`;
/** the pictures and files his message sent @param {string} id */
export const sentRowId = (id) => `${ id }${ SENT }`;
/** the × under a message still in Claude Code's queue @param {string} id */
export const unsendRowId = (id) => `${ id }${ UNSEND }`;
/** a call of an open tool row, by the call's own id: an older page moves its place, never its id @param {string} id @param {string} call */
export const callRowId = (id, call) => `${ id }#call-${ call }`;
/** an open call's json card, a row of its own after the call's (FRM-659:W4) @param {string} callRow */
export const cardRowId = (callRow) => `${ callRow }${ CARD }`;
/** a note of his on the message @param {string} id @param {string} note */
export const noteRowId = (id, note) => `${ id }#note-${ note }`;
/** a «You should know» note under a reply @param {string} id @param {number} shownAt */
export const sideRowId = (id, shownAt) => `${ id }#side-${ shownAt }`;

/** a message in Claude Code's queue: no transcript line has this id @param {number} n */
export const waitingRowId = (n) => `waiting-${ n }`;
/** words that left the quill and wait in the chat for a turn, by their join row's id @param {string} join */
export const unloadedRowId = (join) => `unloaded-${ join }`;
/** the join row's id of such a message or of a row under it, null for any other @param {string} id */
export const unloadedIdOf = (id) =>
  /^unloaded-(.+)$/.exec(ownerOf(id))?.[ 1 ] ?? null;
/** a waiting message, or a row under one: the transcript holds neither kind @param {string} id */
export const isWaitingId = (id) =>
  /^waiting-\d+$/.test(ownerOf(id)) || unloadedIdOf(id) !== null;

/** @param {string} id */
export const isSentRow = (id) => id.endsWith(SENT);
/** @param {string} id */
export const isUnsendRow = (id) => id.endsWith(UNSEND);
/** a call's row, or its card's @param {string} id */
export const isCallRow = (id) => CALL.test(id);
/** @param {string} id */
export const isCardRow = (id) => id.endsWith(CARD);
/** the note a row stands for, null for any other @param {string} id */
export const noteIdOf = (id) => NOTE.exec(id)?.[ 1 ] ?? null;

/** the message a row belongs to: its own id for a message @param {string} id */
export const ownerOf = (id) => id.replace(TAIL, '');

/**
 * the same row under its message's id now: an older page may join the message under an id of its own
 * @param {string} id @param {(owner: string) => string} idNow @param {number} [filesAbove] the files that page brought
 *   into the message above the ones it had
 */
export function rowIdNow(id, idNow, filesAbove = 0) {
  const owner = ownerOf(id);
  const file = FILE.exec(id);

  return file
    ? fileRowId(idNow(owner), Number(file[ 1 ]) + filesAbove)
    : `${ idNow(owner) }${ id.slice(owner.length) }`;
}

/** the list items of a row cut in two at his reading place @param {string} id */
export const upperItem = (id) => `${ id }#above`;
/** @param {string} id */
export const lowerItem = (id) => `${ id }#below`;
/** the row a list item draws @param {string} key */
export const itemRow = (key) => key.replace(HALF, '');
/** the other half of a cut row's item, null for a whole row's @param {string} key */
export function otherHalf(key) {
  const half = HALF.exec(key)?.[ 1 ];
  if (!half) return null;

  return half === 'above' ? lowerItem(itemRow(key)) : upperItem(itemRow(key));
}

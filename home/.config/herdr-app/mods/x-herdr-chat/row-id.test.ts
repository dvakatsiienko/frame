import { describe, expect, test } from 'vitest';

import {
    callRowId,
    cardRowId,
    fileRowId,
    isCallRow,
    isCardRow,
    isSentRow,
    isUnsendRow,
    isWaitingId,
    itemRow,
    lowerItem,
    noteIdOf,
    noteRowId,
    otherHalf,
    ownerOf,
    picturesRowId,
    rowIdNow,
    sentRowId,
    sideRowId,
    unsendRowId,
    upperItem,
    waitingRowId,
} from './row-id.js';

const OWNER = '1b2c-77';
const call = callRowId(OWNER, 'toolu_01Wf');

describe('every row under a message names it, and moves with it to its new id', () => {
    test.each([
        ['a file', fileRowId(OWNER, 2), fileRowId('page', 2)],
        ['pictures', picturesRowId(OWNER), picturesRowId('page')],
        ['what he sent', sentRowId(OWNER), sentRowId('page')],
        ['a waiting message’s ×', unsendRowId(OWNER), unsendRowId('page')],
        ['a tool call', call, callRowId('page', 'toolu_01Wf')],
        [
            'a call’s card',
            cardRowId(call),
            cardRowId(callRowId('page', 'toolu_01Wf')),
        ],
        ['a note', noteRowId(OWNER, '0b5c-4d'), noteRowId('page', '0b5c-4d')],
        ['a side note', sideRowId(OWNER, 1796), sideRowId('page', 1796)],
        ['the message itself', OWNER, 'page'],
    ])('%s', (_what, id, now) => {
        expect(ownerOf(id)).toBe(OWNER);
        expect(rowIdNow(id, () => 'page')).toBe(now);
        for (const key of [upperItem(id), lowerItem(id)])
            expect(itemRow(key)).toBe(id);
    });
});

test.each([
    ['a joined message’s own id', 'u#1', 'u#1'],
    ['a file under a joined message', 'u#1#file-0', 'u#1'],
    ['a tail’s word in the id', 'pictures-1', 'pictures-1'],
    ['a tail with no number', 'u#file-', 'u#file-'],
])('near a tail: %s', (_what, id, owner) => {
    expect(ownerOf(id)).toBe(owner);
});

test('files an older page brought above count into a file’s place, and into no other row’s', () => {
    const page = () => 'page';
    expect(rowIdNow('u#file-1', page, 2)).toBe('page#file-3');
    expect(rowIdNow('u#note-2', page, 2)).toBe('page#note-2');
});

test('a cut row’s halves name each other; a whole row has none', () => {
    expect(otherHalf(upperItem('u#sent'))).toBe(lowerItem('u#sent'));
    expect(otherHalf(lowerItem('u'))).toBe(upperItem('u'));
    expect(otherHalf('u')).toBeNull();
});

test('each kind of row is told by its id alone', () => {
    const kinds = (id: string) => [
        isSentRow(id),
        isUnsendRow(id),
        isCallRow(id),
        isCardRow(id),
        noteIdOf(id),
        isWaitingId(id),
    ];
    expect(kinds(sentRowId('u'))).toEqual([
        true,
        false,
        false,
        false,
        null,
        false,
    ]);
    expect(kinds(unsendRowId(waitingRowId(3)))).toEqual([
        false,
        true,
        false,
        false,
        null,
        true,
    ]);
    expect(kinds(cardRowId(call))).toEqual([
        false,
        false,
        true,
        true,
        null,
        false,
    ]);
    expect(kinds(noteRowId('u', 'n1'))).toEqual([
        false,
        false,
        false,
        false,
        'n1',
        false,
    ]);
});

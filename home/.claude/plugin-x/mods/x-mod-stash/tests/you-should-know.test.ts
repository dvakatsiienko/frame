import { expect, test } from 'claude-code/testing';

import { notesAfter, offeredNoteOf } from '../hooks/you-should-know.ts';

// a real row of cc's builtin store (`cc-plugin-you-should-know_builtin-19776595df2c.json`, 3 Dec), its explanation cut
const SID = 'ce0c39c9-258b-4ee0-a2c2-582bd23f2b29';
const OFFERED = {
    id: SID,
    offeredTurn: 'c80bafe9-b1f0-4731-a422-8297692f4968',
    tag: 'Heads up',
    view: {
        explanation: '**The cli census counts one command per call**',
        kind: 'offer',
        line: 'The new census counts only the first real command in each shell call, so commands later in a chain are never counted.',
        shownAt: 1791571182978,
    },
};
const NOTE = {
    explanation: '**The cli census counts one command per call**',
    line: 'The new census counts only the first real command in each shell call, so commands later in a chain are never counted.',
    shownAt: 1791571182978,
    tag: 'Heads up',
};

test("the builtin store's offered view for this session reads as its note", () => {
    const store = {
        sessions: [
            { askedTurn: 'a', checked: 3, id: 'other', view: null },
            OFFERED,
        ],
    };
    expect([
        offeredNoteOf(store, SID),
        offeredNoteOf(store, 'other'),
        offeredNoteOf(
            {
                sessions: [
                    { ...OFFERED, view: { ...OFFERED.view, kind: 'answered' } },
                ],
            },
            SID,
        ),
        offeredNoteOf({}, SID),
    ]).toEqual([NOTE, undefined, undefined, undefined]);
});

test('a note copies once, and the next view joins below it', () => {
    const once = notesAfter('', NOTE) ?? '';
    const next = { ...NOTE, line: 'a second note', shownAt: NOTE.shownAt + 1 };
    expect([
        once.split('\n').map((l) => (l ? JSON.parse(l) : l)),
        notesAfter(once, NOTE),
        (notesAfter(once, next) ?? '').split('\n').length,
        (notesAfter(`{"shownAt":1\nnull\n${once}`, next) ?? '').split('\n')
            .length,
    ]).toEqual([
        [
            {
                explanation: NOTE.explanation,
                line: NOTE.line,
                shownAt: NOTE.shownAt,
                tag: 'Heads up',
            },
            '',
        ],
        undefined,
        3,
        5,
    ]);
});

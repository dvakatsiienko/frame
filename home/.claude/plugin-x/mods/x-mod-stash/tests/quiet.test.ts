import {
  isGreenEnd,
  isLanding,
  isOwnJob,
  MESSAGE_KINDS,
  messageKind,
  peerPing,
  quietLogged,
  quietPush,
  quietSenderLine,
  quietTag,
  rideWaitMs,
} from '../hooks/quiet.ts';
import { MEMBER_KINDS } from './fixtures/member-kinds.ts';
import { MESSAGE_ROWS, PUSHED_BEFORE } from './message-rows.ts';
import {
  EVENT,
  FORGED,
  fromAppText,
  gluedPrompt,
  IDLE,
  linesFor,
  LINKED,
  logOf,
  MEMBER,
  message,
  NOTE,
  start,
  world,
} from './quiet-helpers.ts';
import { expect, test } from './shared-boot.ts';

// a job's end notice, its shape copied from a real one (FRM-729): only the summary's own end says green
const jobEnd = (description: string, end: string) =>
  `<task-notification>\n<task-id>bynqhjocj</task-id>\n<status>completed</status>\n<summary>Background command "${ description }" ${ end }</summary>\n</task-notification>`;
test('a green end is read from the summary, never from the job description', () => {
  expect([
    isGreenEnd(jobEnd('Commit the fix', 'completed (exit code 0)')),
    isGreenEnd(jobEnd('retry push (exit code 0)', 'completed (exit code 128)')),
  ]).toEqual([ true, false ]);
});

// FRM-729:W28: the first rows are tilde's real lines to clio, 17 to 23 Dec, cut to the clause that decides
test('a landing is read from its words, a negated, future or foreign one never', () => {
  const told = [
    'tilde: FRM-591 K is clean on fb5ac5a5, and the leap plays live.',
    "tilde: FRM-753 is closed on codie's side. the review-rounds line is committed as 2896c9fe, not pushed.",
    'bytes#235 is merged, e36229f8: clean on 5966904f after the four',
    "- F's stash half is on main as 39fff678. the board reads 🔥",
    "it's the moment: vellum's 6d is live whole on dima's 5181 since 13:06",
    'your three are done, and my final state is written.\nthe fresh coder: FRM-787',
    '[answer] Your fix works. You can close FRM-757 now.',
    'The guard is on main but stops nothing yet',
    "it's on main, all good",
    'round 2 on `fb5ac5a5`: clean',
    'FRM-753 is on origin/main as 39fff678',
    'FRM-753 is on `main`, ci green',
    'FRM-753 has no P0 or P1 left and is clean on 788e1dac',
    'after round 3 FRM-753 is clean on 788e1dac',
    'the red test is fixed and FRM-753 is merged',
    'FRM-754 can start now and FRM-753 is clean on 788e1dac',
  ];
  const untold = [
    "he fixed it: f09cba44, pushed, FRM-591's rider isn't live",
    'FRM-770 is not clean yet',
    'FRM-770 lands after round 2',
    '22 may land',
    'landing now',
    'FRM-763 is clean once codie pushes',
    'FRM-753 is not reviewed and merged yet',
    'FRM-753 is rebased on origin/main',
    'after round 2 FRM-753 gets merged',
    'is FRM-763 merged?',
    '#12 will be merged tonight',
    'the trees are clean, nothing left over',
    "FRM-762's done comment is next",
    'I merge #240 on the clean',
    'step 3 of FRM-9 is half done',
    'the shot of the live window is for FRM-768',
    '«FRM-753 is clean» is what it should say',
    'FRM-753 is going to land on main',
    'FRM-753 is still being merged',
    'FRM-753 can be merged',
    'FRM-753 is nowhere near done',
    'FRM-753: codie starts on a clean tree',
    'once FRM-753 is clean and merged, 754 starts',
    '[progress] FRM-753 is clean on 788e1dac',
    '[done] FRM-753 is clean on 788e1dac',
  ];
  expect([ told.filter((t) => !isLanding(t)), untold.filter(isLanding) ]).toEqual(
    [[], []],
  );
});

test('a desktop envelope names its sender with name=', () => {
  expect(
    peerPing(
      '<cross-session-message from="local_a1" name="🦉 clio">\n[ask] a or b?\n</cross-session-message>',
    ),
  ).toEqual({ body: '[ask] a or b?', from: '🦉 clio', tag: 'ask' });
});

/* the contract is one table (FRM-686:W8) */

test('a row added to the table shows in the sender line, a row with no tag does not', () => {
  const row = {
    does:    'a wish heard',
    example: '[wish] a blue one',
    kind:    'wish',
    lands:   'pushes',
    reads:   'opens with [wish]',
    who:     'any member',
  } as const;
  const line = quietSenderLine('held', [
    ...MESSAGE_KINDS,
    { ...row, isTag: true },
    { ...row, does: 'no tag of its own', kind: 'plain' },
  ]);
  expect([
    line.includes('[wish] (a wish heard), the tag first'),
    line.includes('no tag of its own'),
  ]).toEqual([ true, false ]);
});

test('the sender line of a table with no tag left names none', () => {
  expect(quietSenderLine('held', [])).toBe(
    "held: joins 🦉 clio's next turn, or wakes 🦉 clio once every member of the lane is parked.",
  );
});

const landing = (body: string) =>
  quietLogged(body) ? 'logged' : quietPush(body) ? 'pushes' : 'waits';

for (const { example, kind, lands, who } of MESSAGE_KINDS)
  if (who === 'any member')
    test(`the example of «${ kind }» in the table reads as it, and ${ lands }`, () => {
      expect([ messageKind(example), landing(example) ]).toEqual([ kind, lands ]);
    });

for (const { example, kind, who } of MESSAGE_KINDS)
  if (who === 'x-mod-stash')
    test(`the example of «${ kind }» in the table is logged as it`, () => {
      expect(quietLogged(example)).toBe(kind);
    });

// FRM-686 exits 3 and 4: the crew's own messages, each by its words alone
const does = (body: string) => quietLogged(body) ?? quietPush(body) ?? 'held';
const landed = MESSAGE_ROWS.map(([ row, , body ]) => [
  row,
  quietLogged(body) ? 'logged' : does(body),
]);
const pushes = landed.filter(([ , d ]) => d !== 'held' && d !== 'logged').length;
test(`the crew’s messages push ${ PUSHED_BEFORE } before the decision rule, ${ pushes } after, each as its row says`, () => {
  expect(landed).toEqual(MESSAGE_ROWS.map(([ row, want ]) => [ row, want ]));
  expect(pushes).toBe(PUSHED_BEFORE + 8);
});

for (const [ why, body, tag ] of [
  [ 'on a later line', 'CI is green\n[ask] a or b?', 'ask' ],
  [ 'on a later line, an emoji before it', 'green\n🚨 [ask] a?', 'ask' ],
  [ 'in a list item', 'step done\n- [ask] a or b?', 'ask' ],
  [ 'in a numbered item', 'step done\n1. 🚨 [ask] a or b?', 'ask' ],
  [ 'in a lettered item', 'step done\nb) [ask] a or b?', 'ask' ],
  [ 'in a checked item', 'step done\n- 🚨 **[ask]** a or b?', 'ask' ],
  [ 'in bold', 'step done\n**[ask]** a or b?', 'ask' ],
  [ 'mid-line', 'green, then [ask] a or b?', 'none' ],
  [ 'in a fence', 'the form:\n```\n[ask] a or b?\n```\nlanded', 'none' ],
  [ 'in a fence of four', '````\n```\n[ask] a?\n```\n````', 'none' ],
  [ 'in a fence of tildes', '~~~\n[ask] a?\n~~~', 'none' ],
  [ 'after a one-line span', '```x``` is broken\n[ask] keep it?', 'ask' ],
  [ 'in a quote', 'you said\n> [ask] a or b?', 'none' ],
  [ 'in a note of crow’s', '🐦‍⬛ crow: a\n[ask] a or b?', 'none' ],
  [ 'as another tag on a later line', 'green\n[done] a', 'none' ],
] as const)
  test(`an [ask] ${ why } reads as ${ tag }`, () => {
    expect(peerPing(body).tag).toBe(tag);
  });

for (const [ body, push ] of [
  [ '🐦‍⬛ crow: [escalate] the merge is on the wrong head', 'tag' ],
  [ '🐦‍⬛ crow on the grill: [🪜 escalate] stop', 'tag' ],
  [ '🐦‍⬛ crow: see the [done] of 12:00', undefined ],
  [ '🐦‍⬛ crow: see the [escalate] of 12:00', undefined ],
  [ '🐦‍⬛ crow saw codie send [escalate] twice', undefined ],
  [ 'not a decision for you', undefined ],
  [ "this isn't a decision for you", undefined ],
  [ 'no more open decisions for you', undefined ],
  [ 'none of the calls are yours', undefined ],
  [ 'the plan calls for you to wait', undefined ],
  [ '10 tool calls for you', undefined ],
  [ '«a decision for you» is the rule', undefined ],
  [ 'you said\n> one decision for you\nand I did it', undefined ],
  [ 'the form:\n```\none decision for you\n```', undefined ],
  [ 'the form:\n~~~\none decision for you\n~~~', undefined ],
  [ 'not now. one decision for you', 'decision' ],
  [ 'no blockers; decision for you: merge', 'decision' ],
  [ 'nothing else changed, a decision for you', 'decision' ],
  [ 'nothing red but a decision for you', 'decision' ],
  [ 'none red — a ruling for you', 'decision' ],
  [ '🐦‍⬛ crow: one decision for you', undefined ],
  [ 'no decision for you', undefined ],
  [ 'no look call for you', undefined ],
  [ 'a decision, then a call to make', undefined ],
  [ 'see `a decision for you`', undefined ],
  [ 'sw done: one decision for you', undefined ],
] as const)
  test(`by its words, ${ push ?? 'no' } push: ${ body }`, () => {
    expect(quietPush(body)).toBe(push);
  });

for (const body of [
  'sw done: one decision for you',
  'sw done: shall I start?',
  'sw done: handoff ingested; decisions, yours',
  'sw done: [escalate] the gate refuses every push',
  'sw done. [done] slice D is in',
  'sw done: blocked, the gate holds every push',
  'sw done, the handoff did not ingest',
  'sw done; two asks open',
  'sw done, dima must sign the cut',
  'sw done: step 3 next\n- the second line',
  'sw done: needs dima’s tick',
  'sw done: main is down',
  'sw done: a secret was pushed',
  'sw done: i deleted the worktree',
  'sw done: your merge reverted my commit',
  'sw done: which step next',
  'sw done: store empty, starting step 3',
  'sw done: not sure about exit 4',
  'sw done: parked on your review',
  'sw done: handoff ingested\nstep 3 next',
  'held: 🎀 helga is compacting; your message joins its next turn, I hope',
])
  test(`no logged line: ${ body }`, () => {
    expect(quietLogged(body)).toBe(undefined);
  });

for (const body of [
  'sw done',
  '🐦‍🔥 sw done — herdr-lane-3-12 ingested (store empty for it); parked, step 3 next.',
])
  test(`a logged line: ${ body }`, () => {
    expect(quietLogged(body)).toBe('sw-done');
  });

// FRM-727 B: an answer, a status and a middle [done] ride, each named by its kind; only a line that needs clio pushes,
// past 2 min; a [progress] no longer pushes at 30 min, nor a middle [done] at the quiet wait
test('[answer], [progress] and a middle [done] ride, and push only when they need clio', () => {
  expect(
    [
      '[answer] per chunk',
      '[answer] per chunk, or per slice?',
      '[progress] step 2 landed',
      '[progress] crow: his 14:58 question still has no answer',
      '[done] FRM-1 landed',
      '[done] FRM-1 landed, parked on your review',
    ].map((text) => [
      messageKind(text),
      quietPush(text),
      rideWaitMs({ tag: quietTag(text), text }, []),
    ]),
  ).toEqual([
    [ 'answer', undefined, undefined ],
    [ 'answer', undefined, 2 * 60_000 ],
    [ 'progress', undefined, undefined ],
    [ 'progress', undefined, 2 * 60_000 ],
    [ 'done', undefined, undefined ],
    [ 'done', undefined, undefined ],
  ]);
});

// FRM-748: the lines a late flush still pushes for, each past the short wait; crow's by its name too, and an untagged one
for (const [ text, from ] of [
  [ 'which slice goes first?', 'codie' ],
  [ 'the board is redrawn', '🐦‍⬛ crow' ],
  [ 'the board is redrawn', '🐦 ⬛ crow' ],
  [ 'I have hit the weekly cap, parked till Monday', 'codie' ],
  [
    'designer, herdr: pace stop at 18:13 with 12 % of the window used',
    'designer',
  ],
  [ 'I stop here: the 5h limit, back at 21:00', 'codie' ],
  [ '✨ wisp, dima asked me to tell you: five auto-compacts', 'designer' ],
  [ "dima's ask to tell clio: the dock moved", 'codie' ],
  [ '[progress] stopping for the 5h cap, resume at 21:10', 'codie' ],
  [ '[progress] dima wants you to know the vm is down', 'codie' ],
  [ '[progress] pausing until the vm is back', 'codie' ],
  [ '[progress] taking a break till 22:00, the 5h window is spent', 'codie' ],
  [ '[progress] out of usage, back at 21:10', 'codie' ],
  [ '[progress] halting here: the weekly cap is hit', 'codie' ],
  [ "[progress] I'm on hold until the 5h reset at 23:00", 'codie' ],
  [ '[progress] dima says to tell you the vm is down', 'codie' ],
  [ '[progress] from dima: drop slice C', 'codie' ],
  // FRM-727:W7: an act of the coordinator's in a status line, real late lines of 21 to 28 Dec
  [
    '[progress] one exit line more for 8.7a, please reseal when you are at it',
    'tilde',
  ],
  [ '[progress] FRM-789 part 2 is drafted for your seal, no hurry', 'tilde' ],
  [ 'One line of vellum’s sealed 1a needs your edit; I greenlit it', 'tilde' ],
  [ '[progress] I land it now and the close is yours.', 'tilde' ],
  [ '2 of 3 exit lines need your edit when you have a minute', 'tilde' ],
  [ '[progress] your seal is the last thing missing on slice B', 'tilde' ],
  [ '[progress] reseal FRM-1, two words moved', 'tilde' ],
  [ 'The ticket waits for your close; its spec is archived', 'tilde' ],
  [
    'FRM-763’s land chores are through, so you can close it: spec archived',
    'tilde',
  ],
  [
    'Four spots in pace-waker/spec.md for you, I told codie the state lines win',
    'tilde',
  ],
  [ '[answer] FRM-729’s half for you: list a lane only while it runs', 'codie' ],
  // the near shapes of the two reviews, 28 Dec
  [ '[progress] nothing is red and slice B needs your seal', 'tilde' ],
  [
    '[progress] the spec is already archived and FRM-12 waits for your close',
    'tilde',
  ],
  [ '[progress] slice B needs a reseal', 'tilde' ],
  [ '[progress] spec.md:14 needs an edit from you', 'tilde' ],
  [ '[progress] FRM-1 is ready to close', 'tilde' ],
  [ '[progress] merge pr 253, it is green', 'tilde' ],
  [ '[progress] 3 exit lines for you', 'tilde' ],
  [ '[progress] the ticket is yours to close', 'tilde' ],
  [ '[progress] can you reseal it', 'tilde' ],
  [ '[progress] please hold the merge till round 2', 'tilde' ],
] as const)
  test(`a line that needs clio rides 2 min whatever its tag: «${ text }»`, () => {
    expect(rideWaitMs({ from, text }, [])).toBe(2 * 60_000);
  });

for (const text of [
  'step 2 landed',
  '[progress] slice B landed, 40 % of the 5h limit used',
  'the `pace stop` banner now reads the transcript',
  'he wants to let it run',
  'stop words in a quote: «pace stop» and «dima asked me to tell you?»',
  '`x lane push?` is mine',
  'see https://github.com/x/y/pull/3?tab=files',
  '[progress] sealed 16:46, nothing to do',
  '[progress] FRM-776 is resealed and closed, the edit is in',
  '[progress] none of them needs your edit',
  '[progress] all six apps are ready for you',
  '[progress] for you: nothing, slice B is on plan',
  '[progress] I told codie to please rerun the test',
  '[progress] thanks for your seal, slice B starts',
  '[progress] nothing for you: all six apps are ready',
  '[progress] the ticket is yours to close once dima ticked the look',
  '[progress] when slice B lands it comes for your seal',
  '[progress] please ignore the red run, it was mine',
  '[progress] codie was told «please reseal», and did',
  '[progress] the push is out and frame is free again for you and crow',
  '[progress] FRM-12 is ready, please close it once dima ticked',
  '[progress] if CI goes red, please reseal',
  '[progress] no action please, all green',
  '[progress] edit the spec: done, step 3 next',
  '[progress] close FRM-12 is my next step',
  '[progress] merge 1234567 is on main',
  '[progress] I fixed one thing for you',
  '[progress] did two chores for you, all green',
  '[progress] slice B waited for your seal and got it',
  '[progress] please hold, tests are running',
  '[progress] please don’t wait for me',
  '[progress] I fix the test and close the ticket',
])
  test(`an untagged line that needs nobody never pushes: «${ text }»`, () => {
    expect(rideWaitMs({ text }, [])).toBe(undefined);
  });

test('a held line with a long run of blanks is read at once', () => {
  const blanks = ' '.repeat(50_000);
  const at = performance.now();
  rideWaitMs({ text: `for you:${ blanks }a${ blanks }b` }, []);
  expect(performance.now() - at).toBeLessThan(500);
});

test("the sender's line names both riding tags, and a riding tag's sender reads no door", () => {
  const line = quietSenderLine('held');
  expect([
    line.includes('[answer] (an answer to her question)'),
    line.includes('[progress] (a status line: where the work stands)'),
    line.includes('resend it opening [ask]'),
    quietSenderLine('held', MESSAGE_KINDS, 'answer').includes(
      'resend it opening [ask]',
    ),
  ]).toEqual([ true, true, true, false ]);
});

test('a riding head with an [ask] on a later line is an ask, and pushes', () => {
  expect(
    [
      '[progress] slice B landed\n[ask] greenlight C?',
      '[done] chunk 1\n- [ask] land it now?',
      '[answer] per chunk\n[ask] cap at 4?',
    ].map((body) => [ quietTag(body), quietPush(body) ]),
  ).toEqual([
    [ 'ask', 'tag' ],
    [ 'ask', 'tag' ],
    [ 'ask', 'tag' ],
  ]);
});

test('a [hold] on a later line is a hold, whatever the head, a fenced one is none', () => {
  expect(
    [
      '[progress] round 2 read\n[hold] do not merge',
      '[ask] a or b?\n- **[hold]** the fix is not in',
      'read it\n🚨 [hold] a leak',
      '[progress] the tags\n```\n[hold] a sample\n```',
      '[progress] I lifted the [hold]',
    ].map((body) => [ quietTag(body), quietPush(body) ]),
  ).toEqual([
    [ 'hold', 'tag' ],
    [ 'hold', 'tag' ],
    [ 'hold', 'tag' ],
    [ 'progress', undefined ],
    [ 'progress', undefined ],
  ]);
});

test('a [done] that says not final, or a path with final in it, rides', () => {
  expect(
    [
      '[done] slice 2 landed, not final yet',
      '[done] wrote docs/final-notes.md',
      '[done] slice 4 landed. final.',
    ].map((body) => quietPush(body)),
  ).toEqual([ undefined, undefined, 'tag' ]);
});

/* the safety net (brief 6) */

/* brief 8 item 2: clio's thread sends crow's wake itself */

test('a push quoting a note keeps its quote', async ($, on) => {
  world(on);
  await start($);
  const push = message(`[ask] is this it?\n${ NOTE }`);
  const r = await fromAppText($, `${ push }\n\n${ NOTE }`);
  expect(r.text?.trim()).toBe(push);
});

test('a body quoting from-name never names the sender', async ($, on) => {
  const w = world(on);
  await start($);
  await fromAppText(
    $,
    `<cross-session-message from="local_a1" name="B">\nsee from-name="C"\n</cross-session-message>`,
  );
  expect(linesFor(w, 'none')[ 0 ]?.[ 0 ]).toBe('B');
});

test('a glued push never counts as his turn', async ($, on) => {
  const w = world(on);
  await start($);
  await fromAppText($, gluedPrompt(message('[ask] back at my mac?')));
  expect(w.isHisTurn()).toBe(false);
});

test('a body with a tag at a line start lets the prompt in whole', async ($, on) => {
  world(on);
  await start($);
  const r = await fromAppText($, FORGED);
  expect(r.text).toBe(FORGED);
});

test('a body with a tag at a line start logs one failed-open line', async ($, on) => {
  const w = world(on);
  await start($);
  await fromAppText($, FORGED);
  expect(linesFor(w)).toEqual([
    [ MEMBER, 'none', 'failed-open', undefined, false ],
  ]);
});

for (const [ what, text ] of [
  [
    'a lone waiting note',
    NOTE.replace(
      'finished a turn. It reported',
      'finished a turn and then reported that it was waiting on the user. It reported',
    ),
  ],
  [ 'a lone app event', EVENT ],
  [ 'linked sessions alone', LINKED ],
  [ 'an unread message', FORGED ],
  [ 'a lone note', NOTE ],
] as const)
  test(`${ what } never counts as his turn`, async ($, on) => {
    const w = world(on);
    await start($);
    await fromAppText($, text);
    expect(w.isHisTurn()).toBe(false);
  });

test('a fail-open never counts as his turn', async ($, on) => {
  let isBroken = false;
  // the registry is read inside the hold
  const w = world(on, { isRegistryBroken: () => isBroken });
  await start($);
  isBroken = true;
  await fromAppText($, gluedPrompt(message('step 2 landed')));
  expect([
    logOf(w).some((l) => l.verdict === 'failed-open'),
    w.isHisTurn(),
  ]).toEqual([ true, false ]);
});

test('his words on the sdk origin count as his turn', async ($, on) => {
  const w = world(on);
  await start($);
  await fromAppText($, `${ message('step 2 landed') }\n\nand fix the band`);
  expect(w.isHisTurn()).toBe(true);
});

test('a meta idle notice let in never counts as his turn', async ($, on) => {
  const w = world(on);
  await start($);
  w.store.set('quiet-comms', false);
  await $.prompt.submit({
    isMeta: true,
    origin: { kind: 'sdk' },
    text:   IDLE,
    wait:   false,
  } as never);
  expect(w.isHisTurn()).toBe(false);
});

// FRM-712 exit 6, the members' half: dima's kinds join the table and no member's row moves
test("the members' rows read as main held them before dima's kinds joined", () => {
  expect(
    MESSAGE_KINDS.filter((r) => r.who !== 'dima' && r.who !== 'cc'),
  ).toEqual(MEMBER_KINDS);
});

// FRM-729: a clio's own job is a commit or a push whose exit code is the commit's; the shapes are her transcripts'
for (const [ command, isOwn ] of [
  [
    'cd ~/frame && timeout 900 x lane commit /tmp/sh.txt -- _clio/memory/a.md > /tmp/out.txt',
    true,
  ],
  [
    'timeout 400 x lane commit .scratch/w/MSG -- a.ts b.ts > .scratch/w/c.log 2>&1',
    true,
  ],
  [ 'x lane commit /tmp/m.txt -- a.md && x lane push', true ],
  [ 'git -C ~/frame add a.md && git -C ~/frame commit -F /tmp/m.txt', true ],
  [ 'timeout 600 x lane push --apply; echo "exit $?"', false ],
  [ 'timeout 600 x lane push --apply >> push.log 2>&1; echo "done"', false ],
  [ 'x lane commit /tmp/m.txt -- a.md 2>&1 | tail -2', false ],
  [ 'git push && gh run watch 1 --exit-status', false ],
  [ 'git commit -m x && gh pr merge --auto', false ],
  [ "rg 'git push' docs", false ],
  [ 'x lane merge-auto 12 --apply', false ],
  [ 'x lane commit "$(cat m.txt)" -- a.md', false ],
  [ 'x lane push &', false ],
  [ 'cd ~/frame', false ],
  [ undefined, false ],
] as const)
  test(`${ isOwn ? 'an own job' : 'no own job' }: ${ command }`, () => {
    expect(isOwnJob(command)).toBe(isOwn);
  });

// FRM-748, crow: an [ask] that goes on unless stopped asks for no decision, so it rides like a [progress]; the comms run's
// #9, #59 and #101, then asks that still push
for (const [ body, why ] of [
  [
    "[ask] lane-plan ready to greenlight: FRM-736 B is steps 229–231; I'm building it now, reversible, stop me if the order is wrong",
    undefined,
  ],
  [
    '[ask] dima steers me here at 10:37, so I work on his ask now; object if you want it otherwise, my pick is to go on',
    undefined,
  ],
  [
    "[ask] the plugin-bump stamp has waited 12 min in the gate queue. I keep building; tell me if you'd rather I stop",
    undefined,
  ],
  // clio's call on sixth sense round 1: a member that keeps waiting is blocked, so its ask pushes
  [
    '[ask] the lane plan is ready for your greenlight. I keep waiting for it',
    'tag',
  ],
  [ '[ask] I go on with slice C unless you stop me', undefined ],
  [ '[ask] land it now, or after the siesta?', 'tag' ],
  [ '[ask] greenlight C? «unless you stop me» was his word', 'tag' ],
  [ '[ask] B or C first; tell me if you would rather pick', 'tag' ],
] as const)
  test(`a default-holds ask rides, any other pushes: «${ body.slice(0, 48) }»`, () => {
    expect([
      quietPush(body),
      messageKind(body),
      // an ask that pushes is never held, so it has no wait
      why ? undefined : rideWaitMs({ tag: 'ask', text: body }, []),
    ]).toEqual([ why, 'ask', undefined ]);
  });

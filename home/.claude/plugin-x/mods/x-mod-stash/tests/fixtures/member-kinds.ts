// FRM-712 exit 6: the members' rows of the kinds table as main held them (e2336e3a) before dima's kinds joined it;
// they only gain columns, never a changed word. filled from main's table, never by hand; FRM-727 added [answer] and [progress] and moved
// «an answer» out of the untagged row's words, and let a bare [done] wait; FRM-792 added [hold]
export const MEMBER_KINDS = [
  {
    does:    'a question for the receiver',
    door:    'if the coordinator must decide',
    example: '[ask] land it now, or after the siesta?',
    isTag:   true,
    kind:    'ask',
    lands:   'pushes',
    reads:
      'opens with [ask], an emoji before it allowed, or a later line or list item does',
    who: 'any member',
  },
  {
    does:    'a finished chunk or job',
    example: '[done] FRM-686 is clean on main',
    isTag:   true,
    kind:    'done',
    lands:   'waits',
    reads:
      'opens with [done]; a lane codie’s waits while its chunk has build steps left, unless it names «final»; any other pushes',
    who: 'any member',
  },
  {
    does:    'a block that climbs a rung',
    example: '[escalate] the gate refuses every push',
    isTag:   true,
    kind:    'escalate',
    lands:   'pushes',
    reads:
      'opens with [escalate] or [🪜 escalate], crow’s name before it allowed',
    who: 'any member',
  },
  {
    does:    'a stop: this lane merges nothing until you answer its sender',
    example: '[hold] the security read found a leak, wait for the fix',
    isTag:   true,
    kind:    'hold',
    lands:   'pushes',
    reads:   'opens with [hold]',
    who:     'any member',
  },
  {
    does:    'an answer to her question',
    example: '[answer] the cap is per chunk, read from the round store',
    isTag:   true,
    kind:    'answer',
    lands:   'waits',
    reads:   'opens with [answer]',
    who:     'any member',
  },
  {
    does:    'a status line: where the work stands',
    example: '[progress] slice B landed, slice C next',
    isTag:   true,
    kind:    'progress',
    lands:   'waits',
    reads:   'opens with [progress]',
    who:     'any member',
  },
  {
    does:    'needs dima, whatever its tag',
    example: 'the cut is ready, waiting on dima',
    kind:    'for-dima',
    lands:   'pushes',
    reads:   'no push tag, names dima in words: «for dima», «waiting on dima»',
    who:     'any member',
  },
  {
    does:    'a decision that is clio’s, whatever its tag',
    example: 'round 1 is refuted; one decision for you: keep the path, or not',
    kind:    'decision',
    lands:   'pushes',
    reads:
      'no push tag, a decision, ruling or call said to be hers: «a decision for you», «one ruling is yours», «decisions, yours»',
    who: 'any member',
  },
  {
    does:    'a thread back from a compact, nothing in it for clio',
    example: 'sw done: handoff ingested, step 3 next',
    kind:    'sw-done',
    lands:   'logged',
    reads:   'one line opening «sw done», every word of it one of a pickup’s few',
    who:     'any member',
  },
  {
    does:    'a receipt or a steer; an answer to her question inside its window pushes, and a landing her tilde or her own lane member tells',
    example: 'step 2 landed',
    kind:    'untagged',
    lands:   'waits',
    reads:   'none of the above',
    who:     'any member',
  },
  {
    does:    "tells a sender its message waits for the receiver's next turn",
    example: 'held: 🔧 codie is compacting; your message joins its next turn',
    kind:    'held',
    lands:   'logged',
    reads:
      'sent by x-mod-stash, never by a member, its whole text one of its lines',
    who: 'x-mod-stash',
  },
  {
    does: 'tells a sender its held message went in',
    example:
      "delivered: your message joined 🔧 codie's first turn after its compact",
    kind:  'joined',
    lands: 'logged',
    reads:
      'sent by x-mod-stash, never by a member, its whole text one of its lines',
    who: 'x-mod-stash',
  },
];

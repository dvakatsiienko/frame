// one session's open asks, as its orbit holds them
export type StashEntry = {
  label:  string;
  name?:  string;
  asks:   string[];
  // the open asks whole, so a glide card on another deck draws and marks them (FRM-385 exit 3)
  items?: PublishedAsk[];
  at:     number;
};

// what an ask says beside its text (FRM-670): its area with the list's emoji, why it exists, and who started it when
// that is not the thread posting it: a codie or a sixth sense by its lane and ticket or a topic, the rest by a topic if any
export type AskOrigin = {
  area?:      string;
  areaEmoji?: string;
  from?:      AskFrom;
  why?:       string;
};
export type AskFrom = {
  lane?:   string;
  ticket?: string;
  topic?:  string;
  who:     string;
};

export type AskKind = 'look' | 'test';
export type KindEmoji = Record<AskKind, string>;

// `from.line`: the starter as this mod draws it, badge and all, so another surface copies no badge table
export type PublishedAsk = Omit<AskOrigin, 'from'> & {
  from?:     AskFrom & { line: string };
  id:        string;
  kind?:     AskKind;
  // the topic with no kind's lead, and what is asked under it; an ask sent the old way has neither, its `text` the whole
  title?:    string;
  body?:     string;
  text:      string;
  pick:      string;
  link?:     string;
  mark?:     'accepted' | 'rejected';
  steer?:    string;
  isLocked?: boolean;
  // when this round was posted; an ask from before the stamp has none
  openedAt?: number;
  // from round two on (FRM-591 G): the round, the words he saw last round and the steer this round answers
  round?:    number;
  before?:   AskWords;
  asked?:    string;
};

// an ask's words as one round showed them to dima
export type AskWords = {
  title?: string;
  body?:  string;
  text:   string;
  pick:   string;
};

// a press dima made on herdr's deck, read from its ticks file for the session to take in
export type RemoteMark = {
  mark?:      'accepted' | 'rejected';
  steer?:     string;
  // when a press last changed the steer, one that cleared it too; none when no press read here touched it
  steeredAt?: number;
  at:         number;
};

// one row of the fleet deck
export type StashMember = {
  sid:          string;
  name:         string;
  status?:      string;
  statusSince?: number;
  // the last reply or keep-hot ping: how long its cache has been warm
  warmSince?:   number;
  wait?:        string;
  // crow's row only: her newest 👀 «for you» tip, which takes the wait's place (PK-73)
  tip?:         string;
  // clio's row only: the member pings quiet comms holds for her next turn, opened from her row's 🤫 n
  held?:        QuietPing[];
  // a held ping older than the idle wait + 2 min: the 🤫 n reads red
  isHeldStuck?: boolean;
  // its `hot:<sid>` key is in the store: the row's 🔥 chip draws lit
  isHot?:       boolean;
  asks:         number;
  context?:     number;
  model?:       string;
  offPattern:   boolean;
  // second wind asked of this session from a deck, and where it stands
  wind?:        StashWind;
};

// 📊 one row of the turn log (FRM-639), `~/.claude/shelf/board/events/<day>/<sid>.<start>.json`: a closed list of words and
// numbers, never a prompt, a tool argument, a path or an ask title
export type TurnStarter =
  | 'typed'
  | 'member'
  | 'task'
  | 'schedule'
  | 'summon'
  | 'mod'
  | 'unknown';
// what the mod's own prompt was for
export type TurnModReason =
  | 'keep-hot'
  // a due keep-hot ping that found his words waiting and carried them in (FRM-729:W10)
  | 'catch-up'
  | 'waker'
  | 'tick'
  | 'stranded'
  | 'quiet'
  // a hang-heal event its clio acts on (FRM-696)
  | 'hang-heal'
  | 'steer'
  | 'wind'
  | 'command';
export type TurnWindBy = 'dima' | 'mod' | 'proposal' | 'self';
// one tick or replay a turn took: its pick, whether it carried a steer, the seconds from the ask's opening to the press
export type TurnTick = {
  pick:    'tick' | 'replay';
  isSteer: boolean;
  waitS:   number | null;
};
export type StashTurnRow = {
  sid:         string;
  pid:         number;
  turnId:      string;
  start:       number;
  end:         number;
  // the thread's last row's end, for a gap the fold window cuts
  prevEnd:     number | null;
  starter:     TurnStarter;
  reason:      TurnModReason | null;
  // submitted under the turn before, so it is a slipstream even though it started this one
  isQueued:    boolean;
  typedJoined: number;
  pingsJoined: number;
  herdrJoins:  number;
  ticks:       TurnTick[];
  tools:       number;
  cards:       Record<string, number>;
  answerLen:   number;
  ended:       'answer' | 'aborted' | 'refusal' | 'error';
  asksOpened:  number;
  ctx:         number | null;
  // the second wind whose ingest this turn is: who asked, at what fill
  wind:        { by: TurnWindBy; ctx: number | null } | null;
  // how often the wind line's ask fired this turn
  windAsked:   number;
};

// second wind for one session, a store key every deck reads: asked from a deck, writing once its turn carried the
// note, refreshing once it named its handoff, cancelled when a second press took it back after the note went out
export type StashWind = {
  state:
    | 'asked'
    | 'writing'
    | 'refreshing'
    | 'cancelled'
    | 'refused'
    | 'stopped';
  at:       number;
  slug?:    string;
  // the mod asked it, past the wind line, the coordinator proposed it, or the thread named its handoff unasked; dima's
  // press leaves this out
  by?:      'mod' | 'proposal' | 'self';
  // work started after «pending: none» and before the compact: the wind refuses, and says what
  blocked?: string;
  // stopped before its compact: the handoff had left the store, so the context is whole and the handoff is gone
  isGone?:  true;
  // cancelled, and the running turn heard it at a tool step: the row stands till that turn ends, so its late call is refused
  isTold?:  true;
};

// the band's two meters: this session's context against its compaction point, and the account's 5h window;
// `note` is the one line a refused threshold leaves
export type StashMeter = {
  context?:   number;
  compactAt?: number;
  fiveHour?:  { used: number; resetsAt?: number };
  note?:      string;
  // the poll's minute, so an idle band's time left moves on its own
  minute?:    number;
};

// everything the band draws, written by the poll and the hooks; a render reads it and redraws on a write
export type StashView = {
  selfId?:        string;
  // what this session's last reply waits on, its 🔭 line
  wait?:          string;
  // minutes since hang-heal's watcher last ticked, set only while it delivers and has stopped 3 min or more
  watcherDown?:   number;
  afk:            boolean;
  isHot:          boolean;
  // operator-override prs is on, so the band draws its 🔓
  isOverrideOn:   boolean;
  isWatched:      boolean;
  // this session's 🍃 second wind auto, as it reads after the coordinator's overrides
  isAutoWind?:    boolean;
  isDeckOpen:     boolean;
  // this session's own second wind, for the band's button
  wind?:          StashWind[ 'state' ];
  // the settings view: open in this session, and each part's switch as every session reads it (a missing key is shown)
  isSettingsOpen: boolean;
  shown:          Record<string, boolean>;
};

// what only the deck pane draws, kept apart from the band's view: its clock moves every poll, and a band that read it
// would redraw — rebuilding the bars' svg (FRM-354)
export type StashDeckView = {
  members?:     StashMember[];
  isColour:     boolean;
  // the ctx meter drawn as a ring (C), else the % with a bar under it (B)
  isRing:       boolean;
  // what leads a look ask and a test ask, his words in herdr's settings or the built-in ones
  kindEmoji?:   KindEmoji;
  // the poll's clock, so the deck's «busy 3m» spans move on their own
  at:           number;
  // clio's deck only: each dev-mods probe past its probe, «<mod> (<session short id>)»
  staleProbes?: string[];
  // each kept steer by its box's key, so the deck offers it back beside that box
  keptSteers?:  Record<string, string[]>;
};

// the running turn, kept so a mid-turn reload still knows it: busy, dima's own, a keep-hot ping, afk as it began
export type StashTurn = {
  isBusy:      boolean;
  isUserTurn:  boolean;
  isPinged:    boolean;
  afk?:        boolean;
  // who holds 💨 as this turn was last told
  afkBy?:      'clock' | 'hand';
  // who had pressed the 💨 this session last knew and has not yet heard the end of
  awayBy?:     'clock' | 'hand';
  // 💨 went off between turns and no note said so yet
  isBackOwed?: boolean;
};

// one ask to dima in orbit: what is asked and clio's pick, the steer clio keeps for herself, dima's mark and steer;
// locked while the turn it joined runs, changed after a follow-up, resolved until that turn ends
export type OrbitAsk = AskOrigin & {
  id:           string;
  // a look or a test ask; its text opens with the kind's word (FRM-645)
  kind?:        AskKind;
  // kept from dima while its poster fixes it: since when, and whether its coordinator was told it stands
  hidden?:      { at?: number; isTold?: boolean };
  // the topic and what is asked (FRM-695); `text` is the two, a blank line between, and the whole of an old ask
  title?:       string;
  body?:        string;
  text:         string;
  pick:         string;
  hiddenNote?:  string;
  // the sessions behind the thread names its pick quotes, as they stood when it went up: a later rename or a twin is none
  wakes?:       string[];
  // one https url or file path dima opens in a click (brief 8: proposals sat in scratch files he dug for)
  link?:        string;
  mark?:        'accepted' | 'rejected';
  steer?:       string;
  // the text the steer box mounted with, and its remount count: typing never moves either; rev counts typed saves, so
  // a write made from an older read keeps what he typed (FRM-492)
  shown?:       string;
  gen?:         number;
  rev?:         number;
  // the queued prompts of his (`StashOrbit.queue`) that carry a press on this ask, until each lands: the prompt's number
  // and that press's time, the newest last
  rides?:       { at: number; n: number }[];
  isLocked?:    boolean;
  isChanged?:   boolean;
  // the round dima sees: 1 at its add, one more per follow that shows it; a hiding follow counts none
  round?:       number;
  // the words of the last round he saw, and his steer the newest round answers
  before?:      AskWords;
  asked?:       string;
  isResolved?:  boolean;
  // when a mark came in from herdr, for x-mod-guard alone, until a turn takes it
  markedAt?:    number;
  // when this round of the ask went up, and when he last pressed it on either deck, a press that took his mark back too: gone with a
  // new round or the turn that answered it
  openedAt?:    number;
  pressedAt?:   number;
  // when he last changed its steer on either deck: a queued prompt that carried the old one is not its answer
  steeredAt?:   number;
  // the mark came from herdr's ticks file, which any agent can write: its turn reads it labelled, to weigh (FRM-552)
  isHerdrMark?: boolean;
  // the closing word a resolve gave it («landed», «dropped: superseded by o58»)
  word?:        string;
  // a hang-heal alarm for dima (FRM-696:W19): no resolve clears it before his tick
  isAlarm?:     boolean;
  // resolved with a word in a turn that has ended: drawn dim for one more turn, then it leaves
  isClosed?:    boolean;
};

// a text field's typing as the module tracks it: the text it drew, the texts typed and not yet landed, the last
// keystroke, and whether a save has landed since it mounted
export type FieldDraft = {
  drawn:    string;
  sent:     string[];
  at:       number;
  isLanded: boolean;
};

// a steer box as its last keystroke or save left it, so a hot reload draws it on: its draft, its remount count, the
// text typed since its last save, which the reload drops with its timer, and the stored steer that text was typed over —
// a replay lands only while the steer is still that one (FRM-492)
export type StashField = {
  draft?:      FieldDraft;
  gen?:        number;
  pending?:    string;
  base?:       string;
  // a replay the store refused three times: tried no more, offered back on the deck (dima's o123)
  keptSteers?: string[];
  // what the store held of his typing as the desktop's view left: a newer steer at his return offers it back (FRM-531)
  left?:       string;
};

// quiet comms (PK-93): a member's ping, held off clio's thread until her next turn
// `deliveryTest`: the nonce of a `/quiet-delivery-test` test ping, so its run finds its own log lines
export type QuietPing = {
  at:            number;
  from:          string;
  text:          string;
  // read-both: a ping held before FRM-501 has none
  tag?:          string;
  deliveryTest?: string;
  // a riding line its wait already pushed once: a refused push leaves it to the hidden append
  isPushed?:     true;
  isNetPushed?:  true;
};
// the pings held for clio's next turn; the on/off switch is a settings knob in the store
export type StashQuiet = { held: QuietPing[] };
// one delivery as the a/b reads it
export type QuietLogLine = {
  at:      number;
  from:    string;
  tag:     string;
  // failed-open: the hook threw, so the delivery passed unjudged
  // push-failed: a held line's wait was over and the turn it was to start did not
  verdict:
    | 'held'
    | 'logged'
    | 'passed'
    | 'flushed'
    | 'failed-open'
    | 'push-failed';
  startedTurn:   boolean;
  arm:           'on' | 'off';
  deliveryTest?: string;
  // why a passed line pushed; on a flushed line, `late`: a riding line its wait pushed
  why?:
    | 'tag'
    | 'for-dima'
    | 'decision'
    | 'answer'
    | 'late'
    | 'lead'
    | 'lane'
    | 'question';
  // the sender's session id when the registry names it, so a rename mid-day never loses its lines
  sid?:        string;
  // the clio whose thread wrote it, so her flush never clears what another one holds of the same sender
  to?:         string;
  // a [done] that handed its chunk over to a review or a merge: «final», or its pr's link
  handedOver?: true;
  // on a held line: it waits on her act, so hang-heal tells it once it is stuck; a line without it rides her next turn
  needsHer?:   true;
  // on a push-failed line: when the ping it names was held
  heldAt?:     number;
};
// dima's tick on an ask, written only by his press: the ask's text, its backtick-quoted targets, and when he pressed;
// x-mod-guard reads it as his word for a guarded command (FRM-427)
export type StashTick = {
  id:         string;
  text:       string;
  targets:    string[];
  at:         number;
  // the sessions its pick named when the ask went up: each takes one message while it is cold (FRM-784)
  wakes?:     string[];
  // when he pressed it in herdr, the time x-mod-guard reads that same press by in herdr's own file
  pressedAt?: number;
};

// the session's orbit: its asks oldest first, the next id's number, the main turns ended so far, and the plan with
// the turn count it was set at
export type StashOrbit = {
  asks:   OrbitAsk[];
  next:   number;
  turns:  number;
  plan?:  StashPlan;
  // his prompts queued behind the running turn, in order, by number; `at` as Claude Code's queue records tell it: in the
  // queue, or out of it, on its way into the turn or back in his prompt box
  queue?: { n: number; text: string; at?: 'in' | 'out' }[];
};

// the session's phases: its next moves, the turn count they were set at, and what dima did to them on the deck — a
// reorder, a tick on the order, his steer — for the next turn or tool call to take (o84)
export type StashPlan = {
  lines:        string[];
  at:           number;
  isMoved?:     boolean;
  mark?:        'accepted';
  steer?:       string;
  // his ticked steer no turn has told, the lines he ticked gone since
  isSteerOwed?: boolean;
};

// 🛼 glide (FRM-385): one live lane of the fleet, kept in one shelf file every deck reads and only clio writes;
// ≤5 plain steps, the pointer and what moved it; done steps stay listed
export type LaneItem = { text: string; ticket?: string; isDone: boolean };
export type LaneRole = 'codie' | 'sixth-sense';
export type StashLane = {
  id:            string;
  title:         string;
  // the ticket the title runs (FRM-649:W39), derived from it at each write; herdr's deck links it
  ticket?:       string;
  items:         LaneItem[];
  // the wing that created this card, the one other session that writes it
  runner?:       string;
  // the lane plan file this card follows: its numbered lines are the steps, so a tick there moves the card (FRM-429)
  plan?:         string;
  // the linked file could not be read: the card keeps its last state until the lane ends
  isPlanGone?:   boolean;
  // `x lane plan-steps` failed on the file: the card keeps its last steps, marked stale, until x answers
  isPlanStale?:  boolean;
  // the plan file's time when a step was last ticked in it: a note added to the plan moves the file, never this
  tickedAt?:     number;
  // the step we are on; items.length once every step is done
  current:       number;
  // the ticked steps, derived at each write of the shelf file: herdr's deck draws done of all
  done?:         number;
  // clio's orbit turn count when the pointer or a done flag last moved
  movedAt:       number;
  // the linked members as the registry names them (an id the registry did not know stays as given); a re-link of a
  // role replaces the old one
  members:       Partial<Record<LaneRole, string>>;
  // the session id each link was given, followed through its /clears: a rename after the link keeps the member
  linkedIds?:    Partial<Record<LaneRole, string>>;
  // the deck's view only: each member's session id now, resolved from its name at every draw
  memberSids?:   Partial<Record<LaneRole, string>>;
  // dima's steer on the current step: a draft until his take, then it joins clio's next prompt or running turn once
  steer?:        string;
  isSteerTaken?: boolean;
  // `by`: the linked codie whose plan step moved the pointer forward, written by clio's stash
  history: {
    at:      number;
    act:     string;
    by?:     string;
    current: number;
    done:    number;
  }[];
  endedAt?: number;
};

declare module 'claude-code' {
  interface PluginState {
    'x-mod-stash': {
      // the «guard verdicts» knob, mirrored for x-mod-guard to read: true drops its notes, never a refusal
      'guard-silent': boolean;
      // speak is reading aloud and not paused: the deck's play button reads pause (dima, 15:51)
      speaking:       boolean;
      view:           StashView;
      deck:           StashDeckView;
      turn:           StashTurn;
      meter:          StashMeter;
      // epoch ms of the last main turn end
      ended:          number;
      // epoch ms of the last real turn's end, a /clear or a /resume: keep hot cools past its hours of pings only
      hotRealEnd:     number;
      // working, waiting or idle and since when, as the herdr state file says it
      activity:       { since: number; state: 'working' | 'waiting' | 'idle' };
      orbit:          StashOrbit;
      // epoch ms each background job began, by its task id, a watch by its words; the ended ones leave at the next reply
      jobStarts:      Record<string, number>;
      // each text steer box by its key; no drawing reads it, so its writes redraw nothing
      fields:         Record<string, StashField>;
      // the fleet's live lanes as this session last read the shelf file
      lanes:          StashLane[];
      // each linked member's open asks, by session id
      laneAsks:       Record<string, PublishedAsk[]>;
      // each live clio's own orbit asks that wait on dima, for the deck's top strip
      clioAsks: {
        isSelf: boolean;
        n:      number;
        name:   string;
        sid:    string;
      }[];
      // the deck's cards folded to their head row, by card: sessions, orbit, phases
      folds:   Record<string, boolean>;
      // dima's ticks, newest last; any plugin reads them, only this mod's press handler writes them
      ticks:   StashTick[];
      // the running main turn's row of the turn log, by turnId, so a hot reload keeps it whole
      turnLog: StashTurnRow | null;
    };
  }
}

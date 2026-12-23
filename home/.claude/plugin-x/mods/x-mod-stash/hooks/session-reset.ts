// a quit: each module variable goes back to its load value through its owner, so nothing of one session outlives it in
// the process; a /clear or a resume keeps them. the wiring's layer, beside register.tsx: it imports every owner that
// keeps one, and stash-resets.test.ts (script/lib) reds one that is missing here

import { resetDialogWake } from './dialog-wake.ts';
import { resetEmoji } from './emoji-names.ts';
import { resetFields } from './fields.ts';
import { resetHangHeal } from './hang-heal.ts';
import { resetHeld } from './held.ts';
import { resetJoinsSend } from './joins-send.ts';
import { resetJoins } from './joins.ts';
import { resetKeepWarm } from './keep-warm.ts';
import { resetLaneFollows } from './lanes-follow.ts';
import { resetLaneReads } from './lanes-reads.ts';
import { resetLanesStore } from './lanes-store.ts';
import { resetOrbitStore } from './orbit-store.ts';
import { resetOverride } from './override.ts';
import { resetParkedWake } from './parked-wake.ts';
import { resetPids } from './pids.ts';
import { resetQuietLedger } from './quiet-ledger.ts';
import { resetReactionRecord } from './reaction-record.ts';
import { resetRows } from './rows.ts';
import { resetIdentity } from './session-identity.ts';
import { resetSessionRecord } from './session-record.ts';
import { resetSessionStart } from './session-start.ts';
import { resetSettings } from './settings-store.ts';
import { resetTickReads } from './tick-reads.ts';
import { resetTicketChunk } from './ticket-chunk.ts';
import { resetTurnLog } from './turn-log.ts';
import { resetTurnNotes } from './turn-notes.ts';
import { resetTurn } from './turn.ts';
import { resetUsage } from './usage.ts';
import { resetView } from './view.ts';
import { resetWindRun } from './wind-run.ts';

export function resetModules() {
  resetEmoji();
  resetFields();
  resetHangHeal();
  resetHeld();
  resetJoins();
  resetJoinsSend();
  resetReactionRecord();
  resetKeepWarm();
  resetLaneFollows();
  resetLaneReads();
  resetLanesStore();
  resetOrbitStore();
  resetOverride();
  resetDialogWake();
  resetParkedWake();
  resetPids();
  resetTicketChunk();
  resetQuietLedger();
  resetRows();
  resetIdentity();
  resetSessionRecord();
  resetSessionStart();
  resetSettings();
  resetTickReads();
  resetTurnNotes();
  resetTurn();
  resetTurnLog();
  resetUsage();
  resetView();
  resetWindRun();
}

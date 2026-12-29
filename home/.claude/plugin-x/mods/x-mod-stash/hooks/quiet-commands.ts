// 🤫 quiet comms' two commands: `/quiet on | off`, and `/quiet-delivery-test`, a model-free ping through the real peer path

import type { EngineInterface } from 'claude-code';

import { LANE_OWNER } from './lanes-rules.ts';
import { quietOf } from './quiet-release.ts';
import { quietKindsOff, readSwitch, writeSwitch } from './settings-store.ts';
import { errorText } from './util.ts';

// the delivery test: a model-free test ping to clio through the real peer path; its run reads the log by nonce
export async function quietDeliveryTest($: EngineInterface, args: string) {
  const nonce = args.trim() || `c${ (await $.clock.now()).toString(36) }`;
  const r = await $.session
    .send({
      text: `quiet delivery test ${ nonce }: a test ping from /quiet-delivery-test, nothing to do`,
      to:   LANE_OWNER,
    })
    .catch((err) => ({
      isDelivered: false as const,
      reason:      errorText(err),
    }));

  return {
    text: r.isDelivered
      ? `quiet delivery test ${ nonce }: sent`
      : `quiet delivery test ${ nonce }: FAIL, ${ r.reason }`,
  };
}
// `/quiet on | off`, bare shows the state
export async function quietCommand($: EngineInterface, args: string) {
  const arg = args.trim();
  if (arg === 'on' || arg === 'off') {
    await writeSwitch($, 'quiet', arg === 'on');
    $.ui.invalidate('ui.render');

    return {
      text: `quiet comms ${ arg }: ${ arg === 'on' ? "members' messages wait for your next turn unless they push" : 'every member ping passes' }`,
    };
  }
  const isOn = await readSwitch($, 'quiet');
  const held = await quietOf($)
    .then((q) => String(q.held.length))
    .catch(() => 'an unread number');
  const kindsOff = isOn ? (await quietKindsOff($)).map((k) => `[${ k }]`) : [];

  return {
    text: `quiet comms ${ isOn ? 'on' : 'off' }, ${ held } held${ kindsOff.length ? `; ${ kindsOff.join(', ') } switched off, held like an untagged line` : '' }; /quiet on | off${ arg ? ` («${ arg }» is neither)` : '' }`,
  };
}

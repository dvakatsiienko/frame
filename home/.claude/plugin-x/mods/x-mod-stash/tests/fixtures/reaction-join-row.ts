// FRM-582's golden reaction row: herdr writes it into `herdr-joins/<sid>.jsonl`, this mod reads it; both lanes test
// against this one copy (node imports a .ts; a mod test loads no .json)
export const reactionJoinRow = {
  at:         1796026800000,
  emoji:      '🚄',
  firstWords: 'I can push the two riders now and send round 2',
  id:         'rx-7f3a2c',
  isLatest:   true,
  kind:       'reaction',
  messageId:  '9d2e6b14-3c1a-4f7e-8a55-2b7c1e0d4f96',
  op:         'add',
} as const;

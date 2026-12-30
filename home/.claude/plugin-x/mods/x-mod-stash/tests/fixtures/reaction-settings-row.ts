// FRM-582's settings row: his words for an emoji in herdr's settings (`~/.claude/shelf/board/herdr-settings/settings.json`,
// `{ rows, v }`), one key per emoji; herdr's half confirms it field by field before herdr writes one
export const reactionSettings = {
  rows: { 'react.👍.label': 'thanks' },
  v:    1,
} as const;

// pre-commit (FRM-314): a hazard line the commit adds or rewords carries `guard:`; `guard: none` names its ticket
import { $ } from 'bun';

import { addedLines, hazardRefusals } from './lib/fleet-hazards-check.ts';

// the same glob lefthook fires on, so a new fleet-hazards-<x>.md is checked the day it lands; git reads it as a pathspec
const hazards = 'home/.claude/rules/fleet-hazards*.md';
const staged = (
    await $`git diff --cached --name-only --diff-filter=AM -- ${hazards}`.text()
)
    .split('\n')
    .filter(Boolean);

let refused = false;
for (const path of staged) {
    const diff = await $`git diff --cached -U0 --no-color -- ${path}`.text();
    if (!diff) continue;
    const refusals = hazardRefusals(
        await $`git show ${`:${path}`}`.text(),
        addedLines(diff),
    );
    for (const { line, reason, text } of refusals) {
        console.error(`${path}:${line} — ${reason}\n  ${text.slice(0, 120)}`);
    }
    if (refusals.length) refused = true;
}
if (refused) {
    console.error(
        'fleet-hazards: every hazard names its guard — `guard: <hook | x verb>`, or `guard: none · FRM-N` as tracked debt',
    );
    process.exit(1);
}

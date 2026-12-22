import { appendFileSync, readFileSync } from 'node:fs';
import { relative } from 'node:path';
import type { TestSpecification } from 'vitest/node';
import { BaseSequencer } from 'vitest/node';

// the commit step's sequencer (script/test-commit.sh): a file its list names has passed the step's cap before, so it is left to the
// piece's end without starting, and named in the running log, which owes the commit. only the sequencer sees which files are related
export class SkipSlowSequencer extends BaseSequencer {
  override async sort(files: TestSpecification[]) {
    const slow = new Set(
      readFileSync(process.env.TEST_COMMIT_SLOW ?? '/dev/null', 'utf8').split(
        '\n',
      ),
    );
    const isSlow = (file: TestSpecification) =>
      slow.has(relative(process.cwd(), file.moduleId));

    for (const file of files.filter(isSlow))
      appendFileSync(
        process.env.TEST_COMMIT_RUNNING ?? '/dev/null',
        `skip\t${ relative(process.cwd(), file.moduleId) }\n`,
      );

    return super.sort(files.filter((file) => !isSlow(file)));
  }
}

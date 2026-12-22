import { appendFileSync } from 'node:fs';
import { relative } from 'node:path';
import type { Reporter, TestCase, TestModule } from 'vitest/node';

// a vitest reporter for the commit gate's cap: one line a start and an end, so what started and never ended is what the cap cut, a
// file's start with its time, so a file cut late in its own run is told from one that only waited its turn; a line a failed test.
// a test blocked in a sync spawn holds its worker's loop, so its own start may never arrive; its file's start always has
const log = process.env.TEST_COMMIT_RUNNING ?? '';
const write = (line: string) => {
  if (log) appendFileSync(log, `${ line }\n`);
};
const fileOf = (testModule: TestModule) =>
  relative(process.cwd(), testModule.moduleId);

// oxlint-disable-next-line import/no-default-export -- vitest loads a reporter given by path through its default export
export default class VitestRunning implements Reporter {
  onTestCaseReady(testCase: TestCase) {
    write(`start\t${ fileOf(testCase.module) } > ${ testCase.fullName }`);
  }

  onTestCaseResult(testCase: TestCase) {
    write(`end\t${ fileOf(testCase.module) } > ${ testCase.fullName }`);
    if (testCase.result().state === 'failed')
      write(`fail\t${ fileOf(testCase.module) } > ${ testCase.fullName }`);
  }

  onTestModuleEnd(testModule: TestModule) {
    write(`end\t${ fileOf(testModule) }`);
    // a file red outside its tests (an import, a syntax error, a hook of a describe) has no failed test to name it
    if (testModule.state() === 'failed') write(`fail\t${ fileOf(testModule) }`);
  }

  onTestModuleStart(testModule: TestModule) {
    write(`start\t${ fileOf(testModule) }\t${ Math.floor(Date.now() / 1000) }`);
  }
}

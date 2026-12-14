import { spawn, spawnSync } from 'node:child_process';
import {
    chmodSync,
    copyFileSync,
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    readdirSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';

import { gitEnv } from './git-fixture.ts';

// the vm leg's test kit: a repo world with fake limactl, ssh and go, the script run against it
export const script = join(import.meta.dirname, '../test-vm-go.sh');
export const budgetScript = join(import.meta.dirname, '../test-cpu-budget.sh');
export const indexRun = join(import.meta.dirname, '../index-run.sh');
export const downLine = 'vm-go-test down: ran on the mac';
export const realGo = spawnSync('sh', ['-c', 'command -v go'], {
    encoding: 'utf8',
    timeout: 10_000,
}).stdout.trim();

// the world: a repo with a go module m/, whose test reads m/v.txt; fake limactl, ssh and go on PATH.
// the fake ssh runs its command on this machine in a guest home, so the vm leg runs end to end with no vm.
export function fixture({
    goCode = 0,
    hasLima = true,
    probeCode = 0,
    realGoInGuest = false,
    runCode = 0,
    vmAge,
    vmStatus = 'Running',
}: {
    goCode?: number;
    hasLima?: boolean;
    probeCode?: number;
    realGoInGuest?: boolean;
    runCode?: number;
    vmAge?: string;
    vmStatus?: string;
} = {}) {
    const dir = mkdtempSync(
        join(process.env.TMPDIR ?? tmpdir(), 'test-vm-go-'),
    );
    const copy = join(dir, 'test-vm-go.sh');
    copyFileSync(script, copy);
    chmodSync(copy, 0o755);
    const bin = join(dir, 'bin');
    const guestBin = join(dir, 'guest-bin');
    const guest = join(dir, 'guest');
    mkdirSync(bin);
    mkdirSync(guestBin);
    mkdirSync(guest);
    const fake = (at: string, name: string, body: string) => {
        writeFileSync(join(at, name), `#!/bin/bash\n${body}\n`);
        chmodSync(join(at, name), 0o755);
    };
    const goLog = join(dir, 'go.calls');
    const goBody = `echo "\${FAKE_GUEST:-mac} $* | $(cat v.txt 2>/dev/null)" >>"${goLog}"
[ -z "\${FAKE_GUEST:-}" ] || date +%s >>"${goLog}.starts"
[ -z "\${READ:-}" ] || cat "$READ" >>"${goLog}.read"
[ -z "\${FAKE_GUEST:-}" ] || for fd in 8 9; do [ ! -e /dev/fd/$fd ] || echo $fd >>"${goLog}.fds"; done
[ -z "\${FAKE_GUEST:-}" ] || [ -z "\${GO_SLEEP:-}" ] || sleep "$GO_SLEEP"
[ "$(cat v.txt 2>/dev/null)" != bad ] || { echo '--- FAIL: TestV'; exit 1; }
echo 'ok  \tm\t0.1s'
exit ${goCode}`;
    fake(bin, 'go', goBody);
    if (realGoInGuest) fake(guestBin, 'go', `exec "${realGo}" "$@"`);
    else fake(guestBin, 'go', goBody);
    // util-linux flock on an inherited fd, for a mac with none: the lock sits on the open file the guest shell holds, as the real one's does
    writeFileSync(
        join(guestBin, 'flock'),
        `#!/usr/bin/perl
use Fcntl ':flock';
my ($op, $nb) = (LOCK_EX, 0);
while (@ARGV > 1) { my $a = shift; $op = LOCK_SH if $a eq '-s' || $a eq '--shared'; $op = LOCK_UN if $a eq '-u'; $nb = LOCK_NB if $a eq '-n'; }
open(my $fh, '>&=', $ARGV[0]) or die "flock: fd $ARGV[0]: $!";
flock($fh, $op | $nb) or exit 1;
`,
    );
    chmodSync(join(guestBin, 'flock'), 0o755);
    // gnu mv -T, for a mac with none: rename(2) refuses a target dir that holds anything, as gnu's does
    writeFileSync(
        join(guestBin, 'mv'),
        `#!/usr/bin/perl
if ($ARGV[0] eq '-T') { rename($ARGV[1], $ARGV[2]) or die "mv: $ARGV[2]: $!\\n"; exit 0; }
exec '/bin/mv', @ARGV;
`,
    );
    chmodSync(join(guestBin, 'mv'), 0o755);
    fake(
        bin,
        'ssh',
        `echo "$*" >>"${join(dir, 'ssh.calls')}"
while [ $# -gt 0 ]; do case $1 in -F | -o) shift 2 ;; -*) shift ;; *) break ;; esac; done
shift
cmd="$*"
case $cmd in "bash -l -s"*) [ "${runCode}" = 0 ] || exit ${runCode} ;; git-receive-pack*) ;; *) [ "${probeCode}" = 0 ] || exit ${probeCode} ;; esac
# a real ssh carries none of the host's env: a hook's GIT_INDEX_FILE never reaches the guest's git
unset $(compgen -e | grep '^GIT_')
cd "${guest}" && HOME="${guest}" FAKE_GUEST=guest PATH="${guestBin}${delimiter}$PATH" exec bash -c "\${cmd/bash -l -s/bash -s}"`,
    );
    if (hasLima) fake(bin, 'limactl', `echo '${vmStatus}'`);
    // a VZ process of the given age holds the vm's disk; ps prints [[dd-]hh:]mm:ss for etime
    if (vmAge !== undefined) {
        fake(bin, 'lsof', 'echo 4242');
        fake(
            bin,
            'ps',
            `case "$*" in *etime*) echo '  ${vmAge}' ;; *) echo '0:01.00' ;; esac`,
        );
    }
    const lima = join(dir, 'lima');
    mkdirSync(join(lima, 'vm-go-test'), { recursive: true });

    const code = join(dir, 'code');
    mkdirSync(join(code, 'm'), { recursive: true });
    const git = (...args: string[]) =>
        spawnSync('git', args, {
            cwd: code,
            encoding: 'utf8',
            env: gitEnv(),
            timeout: 10_000,
        });
    git('init', '-q');
    writeFileSync(join(code, 'm/go.mod'), 'module m\n\ngo 1.21\n');
    writeFileSync(
        join(code, 'm/m_test.go'),
        'package m\n\nimport (\n\t"os"\n\t"testing"\n)\n\nfunc TestV(t *testing.T) {\n\tif b, _ := os.ReadFile("v.txt"); string(b) == "bad" {\n\t\tt.Fatal("v.txt reads bad")\n\t}\n}\n',
    );
    writeFileSync(join(code, 'm/v.txt'), 'good');
    git('add', '.');
    git('commit', '-q', '-m', 'plant');

    const report = join(dir, 'report');
    const env = (extra: NodeJS.ProcessEnv = {}) => {
        const all: NodeJS.ProcessEnv = {
            ...gitEnv(),
            GOFLAGS: '-buildvcs=false',
            LIMA_HOME: lima,
            PATH: hasLima
                ? `${bin}${delimiter}${process.env.PATH}`
                : `${bin}${delimiter}/usr/bin${delimiter}/bin`,
            TEST_VM_GO_REPORT: report,
            X_STATE: join(dir, 'state'),
            ...extra,
        };
        if (!('CI' in extra)) delete all.CI;
        return all;
    };
    const cwd = join(code, 'm');
    const run = (args: string[], extra: NodeJS.ProcessEnv = {}) =>
        spawnSync(copy, args, {
            cwd,
            encoding: 'utf8',
            env: env(extra),
            // a real go test builds from a cold cache in the guest home: 10 s died on ci
            timeout: 50_000,
        });
    const runAsync = (args: string[], extra: NodeJS.ProcessEnv = {}) =>
        new Promise<string>((done) => {
            const child = spawn(copy, args, {
                cwd,
                env: env(extra),
                stdio: ['ignore', 'ignore', 'pipe'],
            });
            let stderr = '';
            child.stderr.on('data', (chunk) => {
                stderr += chunk;
            });
            child.on('exit', (code) => done(`exit ${code} ${stderr}`.trim()));
        });
    // a ctrl-c as a terminal sends it: SIGINT to the whole process group, once the guest's suite has started
    const runInterrupted = (args: string[]) =>
        new Promise<number | null>((done) => {
            const child = spawn(copy, args, {
                cwd,
                detached: true,
                env: env({ GO_SLEEP: '20' }),
                stdio: 'ignore',
            });
            child.on('exit', (code) => done(code));
            const poll = setInterval(() => {
                if (!existsSync(join(dir, 'go.calls.starts'))) return;
                clearInterval(poll);
                process.kill(-(child.pid ?? 0), 'SIGINT');
            }, 50);
        });
    const calls = (name: string) =>
        existsSync(join(dir, `${name}.calls`))
            ? readFileSync(join(dir, `${name}.calls`), 'utf8')
                  .trim()
                  .split('\n')
            : [];
    const leg = () =>
        existsSync(report) ? readFileSync(report, 'utf8').split('\t')[0] : '';
    const warmth = () =>
        existsSync(report)
            ? (readFileSync(report, 'utf8').split('\t')[2] ?? '').trim()
            : '';
    const guestRefs = () =>
        spawnSync('git', ['for-each-ref', 'refs/runs/'], {
            cwd: join(guest, 'runs.git'),
            encoding: 'utf8',
            env: gitEnv(),
            timeout: 10_000,
        }).stdout.trim();
    // what a run left in the slot trees: a file outside the commit, ignored or not; the node_modules link is the slot's own
    const guestRuns = () =>
        existsSync(join(guest, 'runs'))
            ? readdirSync(join(guest, 'runs'))
                  .filter((name) => !name.endsWith('.lock'))
                  .flatMap((slot) =>
                      spawnSync(
                          'git',
                          [
                              'status',
                              '--porcelain',
                              '--ignored',
                              '--untracked-files=all',
                          ],
                          {
                              cwd: join(guest, 'runs', slot),
                              encoding: 'utf8',
                              env: gitEnv(),
                              timeout: 10_000,
                          },
                      )
                          .stdout.split('\n')
                          .filter(
                              (line) => line && !line.endsWith(' node_modules'),
                          )
                          .map((line) => `${slot}: ${line}`),
                  )
            : [];
    const guestGit = (...args: string[]) =>
        spawnSync('git', args, {
            cwd: join(guest, 'runs.git'),
            encoding: 'utf8',
            env: { ...gitEnv(), GIT_COMMITTER_DATE: '2026-01-01T00:00:00Z' },
            timeout: 10_000,
        }).stdout.trim();
    // the runner as its doors reach it, so the budget row is the one a commit writes
    // door lane: x lane commit's go step, the budget argv cpuBudgetLog builds, in the module dir over the real index.
    // door hook: the same argv inside index-run.sh's private index copy, as x lane commit's ci step runs a module in frame
    const budget = (
        args: string[],
        extra: NodeJS.ProcessEnv = {},
        door: 'hook' | 'lane' = 'lane',
    ) => {
        copyFileSync(budgetScript, join(dir, 'test-cpu-budget.sh'));
        chmodSync(join(dir, 'test-cpu-budget.sh'), 0o755);
        const argv = [
            join(dir, 'test-cpu-budget.sh'),
            '--log-only',
            'm',
            ...args,
        ];
        const got =
            door === 'lane'
                ? spawnSync(argv[0] ?? '', argv.slice(1), {
                      cwd,
                      encoding: 'utf8',
                      env: env(extra),
                      timeout: 10_000,
                  })
                : spawnSync(
                      indexRun,
                      ['sh', '-c', 'cd m && exec "$@"', 'sh', ...argv],
                      {
                          cwd: code,
                          encoding: 'utf8',
                          env: env(extra),
                          timeout: 10_000,
                      },
                  );
        const log = join(dir, 'state/test-cpu-budget.log');
        const rows = existsSync(log)
            ? readFileSync(log, 'utf8')
                  .trim()
                  .split('\n')
                  .map((row) => row.split('\t'))
            : [];
        return { got, rows };
    };
    return {
        budget,
        calls,
        code,
        git,
        guest,
        guestGit,
        guestRefs,
        guestRuns,
        leg,
        run,
        runAsync,
        runInterrupted,
        warmth,
        windows: join(dir, 'state/test-vm-go.log'),
    };
}

export const suite = ['go', 'test', '-count=1', './...'];

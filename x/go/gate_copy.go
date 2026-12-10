package main

import (
	"bufio"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
)

const (
	gateCopyStage = "INDEX_RUN_STAGE"
	// the owner's command: it says where the copy is, then lives until x closes the pipe or dies
	gateCopyHold = `echo "$` + gateCopyStage + `"; cat >/dev/null`
)

// holdGateCopy has script/index-run.sh check out the tree of the index env names, once, for every gate x or its git starts until the
// returned func runs; a dead x's closed pipe removes it too. with no copy each gate checks out its own, so nothing here stops a commit
func holdGateCopy(tree string, env []string) func() {
	none := func() {}
	script := filepath.Join(tree, gateCopyRun)
	if !exists(script) {
		return none
	}
	c := exec.Command(script, "--stage", "sh", "-c", gateCopyHold)
	c.Dir, c.Env, c.Stderr = tree, append(os.Environ(), env...), os.Stderr
	to, err := c.StdinPipe()
	if err != nil {
		return none
	}
	from, err := c.StdoutPipe()
	if err != nil {
		return none
	}
	if err := c.Start(); err != nil {
		fmt.Fprintf(os.Stderr, "the gates' shared copy: %v, each gate makes its own\n", err)
		return none
	}
	line, _ := bufio.NewReader(from).ReadString('\n')
	before, had := os.LookupEnv(gateCopyStage)
	if copied := strings.TrimSpace(line); copied != "" {
		_ = os.Setenv(gateCopyStage, copied)
	}
	return func() {
		if had {
			_ = os.Setenv(gateCopyStage, before)
		} else {
			_ = os.Unsetenv(gateCopyStage)
		}
		_ = to.Close()
		_ = c.Wait()
	}
}

// the index a pathspec commit of these paths hands its hook: HEAD plus the paths as the tree holds them
func pathsIndex(tree string, paths []string) (env []string, done func(), err error) {
	env, _, done, err = headIndex(tree)
	if err != nil {
		return nil, nil, err
	}
	if added, _ := run(tree, env, "", "git", append([]string{"add", "-A", "--"}, paths...)...); !added.ok {
		done()
		return nil, nil, &Fail{Msg: "staging the paths into the ci copy's index failed: " + added.log, Next: "git status"}
	}
	return env, done, nil
}

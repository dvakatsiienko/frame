package main

import "os"

// the package manager every verb spawns; X_PACKAGE_MANAGER names another, so a switch back is one line
func packageManager() string {
	if name := os.Getenv("X_PACKAGE_MANAGER"); name != "" {
		return name
	}
	return "bun"
}

// argv that runs a package's own bin through the package manager: `bun x --bun <bin>`, `pnpm exec <bin>`; without --bun a bin
// whose shebang names node starts node
func packageManagerExec(bin string, args ...string) []string {
	exec := []string{packageManager(), "x", "--bun", bin}
	if packageManager() == "pnpm" {
		exec = []string{"pnpm", "exec", bin}
	}
	return append(exec, args...)
}

package main

import "os"

// the package manager every verb spawns; X_PACKAGE_MANAGER names another, so a switch back is one line
func packageManager() string {
	if name := os.Getenv("X_PACKAGE_MANAGER"); name != "" {
		return name
	}
	return "bun"
}

// argv that runs a package's own bin through the package manager: `bun x <bin>`, `pnpm exec <bin>`
func packageManagerExec(bin string, args ...string) []string {
	verb := "x"
	if packageManager() == "pnpm" {
		verb = "exec"
	}
	return append([]string{packageManager(), verb, bin}, args...)
}

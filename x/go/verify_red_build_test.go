package main

import (
	"path/filepath"
	"strings"
	"testing"
)

// FRM-786 exit 9: a swap that does not build reads broken wherever the build ran, and the line quoted is the compiler's own
func TestVerifyRedReadsABuildBreakOutOfTheRunnersSight(t *testing.T) {
	t.Parallel()
	files := map[string]string{
		"go.mod":          "module p\n\ngo 1.24\n",
		"lib/lib.go":      "package lib\n\nconst Limit = 3\n",
		"cmd/app/main.go": "package main\n\nimport \"p/lib\"\n\nfunc main() { println(lib.Limit) }\n",
		// the child's own words are swallowed here, as many a test does
		"run/run_test.go":   "package run\n\nimport (\n\t\"os/exec\"\n\t\"testing\"\n)\n\nfunc TestApp(t *testing.T) {\n\tif out, err := exec.Command(\"go\", \"run\", \"../cmd/app\").CombinedOutput(); err != nil || string(out) != \"3\\n\" {\n\t\tt.Fatal(\"the app says something else\")\n\t}\n}\n",
		"main/main_test.go": "package m\n\nimport (\n\t\"os\"\n\t\"os/exec\"\n\t\"testing\"\n)\n\nfunc TestMain(m *testing.M) {\n\tif _, err := exec.Command(\"go\", \"build\", \"-o\", os.DevNull, \"../cmd/app\").CombinedOutput(); err != nil {\n\t\tos.Exit(1)\n\t}\n\tos.Exit(m.Run())\n}\n\nfunc TestM(t *testing.T) {}\n",
		"b/b_test.go":       "package b\n\nimport (\n\t\"fmt\"\n\t\"testing\"\n)\n\nfunc TestB(t *testing.T) { fmt.Println(\"rules.go:12: a fixture line\"); fmt.Println(\"done\") }\n",
		"z/z_test.go":       "package z\n\nimport \"testing\"\n\nconst two = 2\n\nfunc TestZ(t *testing.T) {\n\tif two != 2 {\n\t\tt.Fatal(two)\n\t}\n}\n",
		// it never built, and the command run on it never meets that
		"broke/broke.go": "package broke\n\n// two\nconst Two = gone\n",
		"main.swift":     "let limit = 3\n",
		"swiftc.sh":      "echo note\ngrep -q 'limit = 3' main.swift && exit 0\necho \"/tmp/x/main.swift:1:13: error: cannot find 'gone' in scope\" >&2\nexit 1\n",
	}
	dir := repo(t)
	for name, text := range files {
		write(t, filepath.Join(dir, name), text)
	}
	commitAll(t, dir)
	const gone = "the swap does not compile: "
	for name, c := range map[string]struct {
		args    []string
		verdict string
		why     string
	}{
		"a child's go run":                             {[]string{"lib/lib.go", "Limit = 3", "Limit = gone", "run/run_test.go"}, verdictBroken, gone + "lib/lib.go:3:15: undefined: gone"},
		"a child's go run of what the file breaks":     {[]string{"lib/lib.go", "Limit = 3", "Limited = 3", "run/run_test.go"}, verdictBroken, gone + "cmd/app/main.go:5:27: undefined: lib.Limit"},
		"a TestMain's go build":                        {[]string{"cmd/app/main.go", "lib.Limit", "lib.Gone", "main/main_test.go"}, verdictBroken, gone + "cmd/app/main.go:5:27: undefined: lib.Gone"},
		"a child that builds and says another":         {[]string{"lib/lib.go", "Limit = 3", "Limit = 4", "run/run_test.go"}, verdictRed, ""},
		"go build, no test runner":                     {[]string{"lib/lib.go", "Limit = 3", "Limit = gone", "--", "go", "build", "./lib"}, verdictBroken, gone + "lib/lib.go:3:15: undefined: gone"},
		"another package's print above a test's break": {[]string{"z/z_test.go", "two = 2", "two = gone", "--", "go", "test", "-v", "-p", "1", "./b", "./z"}, verdictBroken, gone + "z/z_test.go:5:13: undefined: gone"},
		"a break the file had before, moved a line":    {[]string{"broke/broke.go", "// two", "// two\n// three", "--", "sh", "-c", "! grep -q three broke/broke.go"}, verdictFailed, "the command failed"},
		"another compiler":                             {[]string{"main.swift", "limit = 3", "limit = gone", "--", "sh", "swiftc.sh"}, verdictBroken, gone + "/tmp/x/main.swift:1:13: error: cannot find 'gone' in scope"},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			got, _ := verifyRedIn(t, redFixture{dir: dir}, nil, c.args...)

			rows := pairRows(t, got)
			if len(rows) != 1 || rows[0]["verdict"] != c.verdict || (got.code == 0) != (c.verdict == verdictRed) {
				t.Fatalf("exit %d, pairs %v, want %s\n%s", got.code, rows, c.verdict, got.stdout)
			}
			if why, _ := rows[0]["why"].(string); !strings.HasPrefix(strings.ReplaceAll(why, "./", ""), c.why) {
				t.Errorf("why %q, want %q", why, c.why)
			}
		})
	}
}

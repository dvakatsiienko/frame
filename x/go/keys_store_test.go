package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// serial: it sets PATH, where the two stores' own commands stand in
// a store that did not open says nothing of what it holds: only the keychain's exit 44 is «has no», and each failure's next is a look
// that prints no secret
func TestAStoreThatDidNotOpenIsNeverCalledEmpty(t *testing.T) {
	const locked = "echo 'security: User interaction is not allowed.' >&2; exit 36"
	for _, c := range []struct{ name, security, op, secret, want, next string }{
		{"the keychain is locked", locked, "", "keychain:svc:acct", "the keychain did not open for svc: security: User interaction is not allowed.", "security find-generic-password -s svc"},
		{"the keychain lacks it", "exit 44", "", "keychain:svc:acct", "the keychain has no svc", "security find-generic-password -s svc"},
		{"1password does not answer", "echo tok", "echo '[ERROR] timeout' >&2; exit 1", "op://dev/a/credential", "1password did not read op://dev/a/credential: [ERROR] timeout", vaultLook},
		{"1password's own token is locked away", locked, "echo secret", "op://dev/a/credential", "the keychain did not open for op-service-account-x-fleet: ", "security find-generic-password -s op-service-account-x-fleet"},
	} {
		t.Run(c.name, func(t *testing.T) {
			bin := t.TempDir()
			for tool, body := range map[string]string{"security": c.security, "op": c.op} {
				write(t, filepath.Join(bin, tool), "#!/bin/sh\n"+body+"\n")
			}
			t.Setenv("PATH", bin+":"+os.Getenv("PATH"))

			_, err := machineSecrets{}.get(c.secret)

			if err == nil || !strings.HasPrefix(err.Error(), c.want) {
				t.Fatalf("said %v, want %q", err, c.want)
			}
			if fail := tokenFail("codie", "gh", err); fail.Next != c.next || strings.Contains(fail.Next, "credential") {
				t.Errorf("next %q, want %q", fail.Next, c.next)
			}
		})
	}
}

// a mint github or linear could not answer is their trouble, never the key's: only a refusal looks at the key
func TestAMintThatFailedLooksWhereTheTroubleIs(t *testing.T) {
	t.Parallel()
	for status, want := range map[int]string{502: "curl -sSI " + githubBase(), 401: "security find-generic-password -s github-x-codie-cc-id"} {
		if fail := tokenFail("codie", "gh", &mintFail{"api.github.com", status}); fail.Next != want {
			t.Errorf("%d: next %q, want %q", status, fail.Next, want)
		}
	}
}

import { maskText } from '../hooks/mask.ts';
import { expect, test } from './shared-boot.ts';

// planted fakes, shaped like the real thing and valid for nothing
const FAKES: [string, string][] = [
    ['an anthropic key', 'sk' + '-ant-api03-FAKEfakeFAKEfakeFAKEfake0000'],
    ['an openai key', 'sk' + '-proj-FAKEfakeFAKEfakeFAKEfake1111'],
    ['a github token', 'gh' + 'p_FAKEfakeFAKEfakeFAKEfakeFAKEfake0000'],
    [
        'a github fine-grained token',
        'gi' + 'thub_pat_FAKEfakeFAKEfakeFAKEfake_FAKEfakeFAKEfakeFAKE00',
    ],
    ['a slack token', 'xo' + 'xb-1111-2222-FAKEfakeFAKE'],
    ['an aws key id', 'AK' + 'IAFAKEFAKEFAKEFAKE'],
    ['a linear key', 'li' + 'n_api_FAKEfakeFAKEfakeFAKEfakeFAKEfake00'],
    [
        'a 1password service token',
        'op' + 's_FAKEfakeFAKEfakeFAKEfakeFAKEfakeFAKEfakeFAKE',
    ],
];
for (const [kind, secret] of FAKES)
    test(`masks ${kind}`, () => {
        expect(maskText(`token=${secret} done`)).toBe(
            `token=${secret.slice(0, 6)}…‹redacted› done`,
        );
    });

test('masks a private key block whole', () => {
    expect(
        maskText(
            'a\n-----BEGIN OPENSSH PRIV' +
                'ATE KEY-----\nFAKE\nFAKE\n-----END OPENSSH PRIV' +
                'ATE KEY-----\nb',
        ),
    ).toBe('a\n‹redacted private key›\nb');
});

test('keeps a 1password reference readable', () => {
    const text = 'OPENAI_API_KEY=op://dev/openai-golden/credential';
    expect(maskText(text)).toBe(text);
});

test('a kept tool result is stored masked', async ($, on) => {
    const stored: unknown[] = [];
    // the harness keeps no rows: this hook sees what would be stored, and the missing store's error is ignored
    on('session.append', (_$, e, next) => {
        stored.push(e.message.content);
        return next(e);
    });
    await $.session
        .append({
            door: 'tool-result',
            message: {
                content: [
                    {
                        content:
                            'key: sk' +
                            '-ant-api03-FAKEfakeFAKEfakeFAKEfake0000',
                        tool_use_id: 't1',
                        type: 'tool_result',
                    },
                ],
                role: 'user',
                type: 'user',
            },
            origin: { kind: 'model', model: 'claude-opus-5-5' },
            uuid: 'u1',
        })
        .catch(() => undefined);
    expect(JSON.stringify(stored)).toMatch(/key: ‹sk-ant…[0-9a-f]{8}›/);
});

// built at run time, so no literal key sits in the file: a live redactor would mask the source too (engine.md)
const FAKE_KEY = ['sk', 'ant', 'api03', 'FAKEFAKEFAKEFAKEFAKE0000'].join('-');

test('a submitted prompt reaches the engine masked, before it is queued', async ($, on) => {
    const seen: string[] = [];
    on('prompt.submit', (_$, e) => {
        seen.push(e.text);
        return { text: e.text };
    });
    await $.prompt.submit({
        origin: { kind: 'composer' },
        text: `use ${FAKE_KEY} for the probe`,
        wait: false,
    });
    expect([
        seen.some((t) => t.includes(FAKE_KEY)),
        seen.some((t) => /‹sk-ant…[0-9a-f]{8}›/.test(t)),
    ]).toEqual([false, true]);
});

// R1 H4 and H6: shapes the first list missed, built by concatenation so no scanner reads a key in the repo
const F = 'FAKE0fake1FAKE2fake3FAKE4fake5FAKE6fake7FAKE8fake9';
const MORE: [string, string][] = [
    ['a stripe live key', `sk${'_live_'}${F.slice(0, 24)}`],
    ['a stripe restricted key', `rk${'_live_'}${F.slice(0, 24)}`],
    // H7 of the FRM-703 hunt: test-mode secrets are real credentials (a clerk dev instance)
    ['a test-mode secret key', `sk${'_test_'}${F.slice(0, 24)}`],
    ['a test-mode restricted key', `rk${'_test_'}${F.slice(0, 24)}`],
    ['a slack app token', `xa${'pp-1-'}A0B1C2-1234-${F.slice(0, 20)}`],
    ['an npm token', `np${'m_'}${F.slice(0, 36)}`],
    ['a google api key', `AI${'za'}${F.slice(0, 35)}`],
    ['an aws session key id', `AS${'IA'}${'FAKE0FAKE1FAKE23'}`],
];
for (const [kind, secret] of MORE)
    test(`masks ${kind}`, () => {
        expect(maskText(`token=${secret} done`)).toBe(
            `token=${secret.slice(0, 6)}…‹redacted› done`,
        );
    });

test('masks a key glued after an underscore, the prefix kept', () => {
    const key = `sk${'-ant-'}${F.slice(0, 30)}`;
    expect(maskText(`KEY_${key}`)).toBe(`KEY_${key.slice(0, 6)}…‹redacted›`);
});

test('masks an aws secret by its key name', () => {
    const secret = `${F.slice(0, 20)}/+${F.slice(0, 18)}`;
    expect(maskText(`aws_secret_access_key = ${secret}`)).toBe(
        `aws_secret_access_key = ${secret.slice(0, 6)}…‹redacted›`,
    );
});

test('masks an aws secret in the json the aws cli prints', () => {
    const secret = `${F.slice(0, 20)}/+${F.slice(0, 18)}`;
    expect(maskText(`"SecretAccessKey": "${secret}",`)).toBe(
        `"SecretAccessKey": "${secret.slice(0, 6)}…‹redacted›",`,
    );
});

test('masks a private key cut short before its END line, to the end', () => {
    const head = `-----BEGIN OPENSSH ${'PRIVATE'} KEY-----\nb3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAAEbm9uZQAAAAAAAAABAAAAMwAAAAtzc2g\nQyNTUx`;
    expect(maskText(`a\n${head}`)).toBe('a\n‹redacted private key›');
});

// the sixth sense's round 1 on FRM-703 slice A: a prefix on the body lines leaked a key cut short
const BODY =
    'b3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAAEbm9uZQAAAAAAAAABAAAAMwAAAAtzc2g';
const HEAD = `-----BEGIN OPENSSH ${'PRIVATE'} KEY-----`;
const CUT: [string, string][] = [
    ["a Read's arrow lines", `     1→${HEAD}\n     2→${BODY}\n     3→${BODY}`],
    ["a Read's tab lines", `1\t${HEAD}\n2\t${BODY}`],
    [
        "grep -A's prefixes",
        `id_rsa:1:${HEAD}\nid_rsa-2-${BODY}\nid_rsa-3-${BODY}`,
    ],
    ['a yaml indent', `key: |\n  ${HEAD}\n  ${BODY}`],
    ['a json-escaped key', `{"key": "${HEAD}\\n${BODY}\\n${BODY}"}`],
];
for (const [shape, text] of CUT)
    test(`masks a key cut short in ${shape}, to the end`, () => {
        expect(maskText(text)).not.toContain(BODY.slice(0, 20));
    });

test('a lone private key header in a search hides nothing after it', () => {
    const hit = `src/pem.ts:4: const HEAD = '-----BEGIN RSA ${'PRIVATE'} KEY-----';`;
    expect(maskText(`${hit}\nsrc/pem.ts:9: parse(text)`)).toBe(
        "src/pem.ts:4: const HEAD = '‹redacted private key›';\nsrc/pem.ts:9: parse(text)",
    );
});

test('masks a pgp private key block whole, with no glob characters', () => {
    const block = `-----BEGIN PGP ${'PRIVATE'} KEY BLOCK-----\nxyz\n-----END PGP ${'PRIVATE'} KEY BLOCK-----`;
    expect(maskText(`a\n${block}\nb`)).toBe('a\n‹redacted private key›\nb');
});

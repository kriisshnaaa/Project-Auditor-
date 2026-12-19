import { expect, test } from 'vitest';
import { access, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { withSyntheticFixture } from '../../../fixtures/materialize';
import { fileURLToPath } from 'node:url';
import { mapSecrets, redact, secretsScanner } from './secrets';
const fixture = (name: string) => fileURLToPath(new URL(`../../../fixtures/${name}/`, import.meta.url));
const ctx = { scanId: '12345678-1234-4321-8765-123456789abc', repoDir: fixture('leaky-app'), owner: 'test', repo: 'test' };
test('redacts long and short strings without returning a complete secret', () => {
  expect(redact('abcdefgh')).toBe('abcd***');
  expect(redact('abc')).toBe('***');
});
test('mapping omits raw matched line, secret, and metadata; uses relative file location', () => {
  const secret = 'dummy-secret-string';
  const result = mapSecrets([{ RuleID: 'test-rule', Secret: secret, Match: `key=${secret}`, File: `${ctx.repoDir}sample.env`, StartLine: 3, Description: secret }], ctx);
  expect(result).toHaveLength(1);
  expect(result[0]).toMatchObject({ scanId: ctx.scanId, scanner: 'secrets', ruleId: 'test-rule', severity: 'critical', file: 'sample.env', line: 3, evidence: 'dumm***' });
  expect(JSON.stringify(result)).not.toContain(secret);
});
test('rejects malformed output rather than report a false clean scan', () => {
  expect(() => mapSecrets({ unexpected: true }, ctx)).toThrow();
  expect(() => mapSecrets([{ RuleID: 'x' }], ctx)).toThrow();
});
test('rejects finding paths outside the checked-out directory', () => {
  expect(() => mapSecrets([{ RuleID: 'demo', Secret: 'dummy-secret-string', File: '/etc/passwd', StartLine: 1 }], ctx)).toThrow();
});
test('fixture materialization is isolated, uses distinct values and cleans up on failure', async () => {
  let temporary = '';
  await expect(withSyntheticFixture(ctx.repoDir, ['synthetic.env'], async (dir, values) => {
    temporary = dir;
    expect(dir).not.toBe(ctx.repoDir);
    expect(values).toHaveLength(3);
    expect(new Set(values).size).toBe(3);
    expect(values.every(value => /^[a-f0-9]{48}$/.test(value))).toBe(true);
    const generated = await readFile(join(dir, 'synthetic.env'), 'utf8');
    expect(generated).not.toContain('__AUDITOR_SAMPLE__');
    for (const value of values) expect(generated).toContain(value);
    throw new Error('test cleanup');
  })).rejects.toThrow('test cleanup');
  await expect(access(temporary)).rejects.toThrow();
  expect(await readFile(join(ctx.repoDir, 'synthetic.env'), 'utf8')).toContain('__AUDITOR_SAMPLE__');
});
test('mapping preserves multiple provider rule identifiers without provider-shaped test values', () => {
  const rules = ['github-pat', 'stripe-access-token', 'slack-bot-token'];
  const findings = mapSecrets(rules.map((rule, i) => ({
    RuleID: rule, Secret: 'dummy-value-' + i, File: join(ctx.repoDir, 'synthetic.env'), StartLine: i + 1,
  })), ctx);
  expect(findings.map(f => f.ruleId)).toEqual(rules);
  expect(findings.every(f => f.evidence === 'dumm***')).toBe(true);
});
test.skipIf(!process.env.GITLEAKS_PATH)('real Gitleaks detects three generated generic test values without exposing full values', async () => {
  await withSyntheticFixture(ctx.repoDir, ['synthetic.env'], async (repoDir, values) => {
    const results = await secretsScanner.run({ ...ctx, repoDir });
    expect(results.map(r => r.ruleId)).toEqual(['generic-api-key', 'generic-api-key', 'generic-api-key']);
    expect(results.map(r => r.evidence).sort()).toEqual(values.map(v => v.slice(0, 4) + '***').sort());
    expect(new Set(results.map(r => r.line)).size).toBe(3);
    for (const value of values) expect(JSON.stringify(results)).not.toContain(value);
  });
  expect(await secretsScanner.run({ ...ctx, repoDir: fixture('clean-app') })).toEqual([]);
}, 20000);

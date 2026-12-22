import {offlineToolCommand} from './offlineTool.ts';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative, resolve } from 'node:path';
import type { Finding, ScanContext, Scanner } from '../types.ts';

const execute = promisify(execFile);
export function redact(secret: string): string {
  return secret.length > 4 ? secret.slice(0, 4) + '***' : '***';
}

export function mapSecrets(raw: unknown, ctx: ScanContext): Finding[] {
  if (!Array.isArray(raw)) throw new Error('Invalid secret scan report');
  const records = raw.map((item: unknown) => {
    if (!item || typeof item !== 'object') throw new Error('Invalid secret finding');
    const r = item as Record<string, unknown>;
    if (typeof r.RuleID !== 'string' || !/^[a-z0-9-]+$/.test(r.RuleID) || typeof r.Secret !== 'string' || !r.Secret ||
        typeof r.File !== 'string' || typeof r.StartLine !== 'number' || !Number.isSafeInteger(r.StartLine) || r.StartLine < 1) {
      throw new Error('Invalid secret finding');
    }
    return { rule: r.RuleID, secret: r.Secret, path: r.File, line: r.StartLine };
  });
  // Never forward matched code, descriptions, or arbitrary report fields.
  return records.map((r) => {
    const path = relative(ctx.repoDir, resolve(ctx.repoDir, r.path));
    if (!path || isAbsolute(path) || path === '..' || path.startsWith('../') || path.startsWith('..\\')) throw new Error('Unexpected file location');
    const safePath = records.reduce((name, entry) => name.replaceAll(entry.secret, '[redacted]'), path);
    return {
      id: randomUUID(), scanId: ctx.scanId, scanner: 'secrets', ruleId: r.rule, severity: 'critical',
      title: 'Potential exposed credential', file: safePath, line: r.line, evidence: redact(r.secret), confidence: 0.9,
      explanation: 'A credential-like value matched a Gitleaks rule. It may be a leaked or synthetic secret; its validity was not tested.',
      fix: 'If this credential is real, revoke or rotate it and remove it from the repository. Store replacements in a secret manager or environment variables.',
    };
  });
}

export const secretsScanner: Scanner = {
  id: 'secrets',
  async run(ctx) {
    const toolDir = await mkdtemp(join(tmpdir(), 'auditor-gitleaks-'));
    try {
      const config = join(toolDir, 'gitleaks.toml');
      const ignore = join(toolDir, '.gitleaksignore');
      await writeFile(config, '[extend]\nuseDefault = true\n', { mode: 0o600 });
      await writeFile(ignore, '', { mode: 0o600 });
      const binary = process.env.GITLEAKS_PATH ?? 'gitleaks';
      if (binary !== 'gitleaks' && !isAbsolute(binary)) throw new Error('GITLEAKS_PATH must be absolute');
      const args = ['dir', '--config', config, '--gitleaks-ignore-path', ignore, '--ignore-gitleaks-allow',
        '--no-banner', '--no-color', '--redact=0', '--report-format', 'json', '--report-path', '-',
        '--exit-code', '10', '--timeout', '80', '--max-archive-depth', '0', '--max-decode-depth', '0', '--max-target-megabytes', '10', resolve(ctx.repoDir)];
      let stdout: string;
      try {
        const cmd=offlineToolCommand(binary,args);
        const result = await execute(cmd.binary, cmd.args, {
          cwd: toolDir, env: { PATH: '/usr/local/bin:/usr/bin:/bin', HOME: toolDir, TMPDIR: toolDir, LANG: 'C' },
          encoding: 'utf8', timeout: 90_000, maxBuffer: 8 * 1024 * 1024, killSignal: 'SIGKILL', windowsHide: true,
        });
        stdout = result.stdout;
      } catch (error) {
        // Detection exit code is distinct from tool failure. Never log command output or exception.
        if (!error || typeof error !== 'object' || !('code' in error) || error.code !== 10 ||
            !('stdout' in error) || typeof error.stdout !== 'string') throw new Error('Gitleaks failed or is unavailable');
        stdout = error.stdout;
      }
      return mapSecrets(JSON.parse(stdout || '[]'), ctx);
    } finally { await rm(toolDir, { recursive: true, force: true }); }
  },
};

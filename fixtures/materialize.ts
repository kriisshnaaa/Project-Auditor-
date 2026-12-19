import { randomInt } from 'node:crypto';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const marker = '__AUDITOR_SAMPLE__';

/** Test-only fixture materialization. Generates inert, non-provider-shaped random
 * values in an isolated temporary directory; never writes keys into the repository. */
export async function withSyntheticFixture<T>(
  source: string,
  templateFiles: readonly string[],
  run: (directory: string, values: readonly string[]) => Promise<T>,
): Promise<T> {
  const directory = await mkdtemp(join(tmpdir(), 'auditor-synthetic-fixture-'));
  const values: string[] = [];
  try {
    await cp(source, directory, { recursive: true });
    for (const file of templateFiles) {
      const path = join(directory, file);
      const template = await readFile(path, 'utf8');
      if (!template.includes(marker)) throw new Error('Missing synthetic test marker');
      const materialized = template.replaceAll(marker, () => {
        // Shuffle a balanced hexadecimal alphabet so the generic-rule entropy threshold
        // is deterministic while each sample remains unique and non-provider-shaped.
        const chars = '0123456789abcdef'.repeat(3).split('');
        for (let i = chars.length - 1; i > 0; i--) {
          const j = randomInt(i + 1);
          [chars[i], chars[j]] = [chars[j]!, chars[i]!];
        }
        const value = chars.join('');
        values.push(value);
        return value;
      });
      await writeFile(path, materialized, { mode: 0o600 });
    }
    return await run(directory, values);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

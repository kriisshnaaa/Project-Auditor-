import { createWriteStream } from 'node:fs';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip } from 'node:zlib';
import { extract } from 'tar-stream';
import { parseGithubUrl } from '@auditor/shared';
import { LIMITS } from './limits.ts';

export class RepoFetchError extends Error {}
type FetchOptions = { fetcher?: (url: string, init: RequestInit) => Promise<Response>; limits?: Partial<typeof LIMITS> };
type Download = { dir: string; fileCount: number };

function byteLimit(max: number, message: string) {
  let bytes = 0;
  return new Transform({ transform(chunk: Buffer, _encoding, callback) {
    bytes += chunk.length;
    if (bytes > max) callback(new RepoFetchError(message));
    else callback(null, chunk);
  } });
}

export async function fetchRepo(owner: string, repo: string, destDir: string, options: FetchOptions = {}): Promise<Download> {
  if (!parseGithubUrl(`https://github.com/${owner}/${repo}`)) throw new RepoFetchError('Invalid repository');
  const limits = { ...LIMITS, ...options.limits };
  const controller = new AbortController();
  const timeout = AbortSignal.timeout(limits.timeoutMs);
  const signal = AbortSignal.any([controller.signal, timeout]);
  // Must be a new directory; never overwrite or delete an existing destination.
  await mkdir(destDir, { mode: 0o700 });
  let success = false;
  try {
    const response = await (options.fetcher ?? fetch)(`https://codeload.github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/tar.gz/HEAD`, {
      signal, redirect: 'error', headers: { 'User-Agent': 'AI-App-Security-Auditor/0.1' },
    });
    if (!response.ok || !response.body) throw new RepoFetchError('Repository unavailable (public repositories only)');
    if (Number(response.headers.get('content-length')) > limits.archiveBytes) {
      await response.body.cancel();
      throw new RepoFetchError('Repository archive too large');
    }
    const parser = extract();
    let entryCount = 0;
    let fileCount = 0;
    let archiveRoot: string | undefined;
    const input = pipeline(
      Readable.fromWeb(response.body),
      byteLimit(limits.archiveBytes, 'Repository archive too large'),
      createGunzip(),
      byteLimit(limits.expandedBytes, 'Expanded repository too large'),
      parser, { signal },
    );
    const consume = (async () => {
      for await (const entry of parser) {
        if (++entryCount > limits.files * 2) throw new RepoFetchError('Repository has too many entries');
        const parts = entry.header.name.replace(/\/$/, '').split('/');
        if (parts.some(part => !part || part === '.' || part === '..' || /[\\:\x00-\x1f\x7f]/.test(part))) {
          throw new RepoFetchError('Unsafe archive path');
        }
        const first = parts.shift()!;
        archiveRoot ??= first;
        if (first !== archiveRoot) throw new RepoFetchError('Invalid archive root');
        if (entry.header.type !== 'file' && entry.header.type !== 'directory') throw new RepoFetchError('Unsupported archive entry');
        const target = join(destDir, ...parts);
        if (entry.header.type === 'directory') {
          await mkdir(target, { recursive: true, mode: 0o700 });
          for await (const chunk of entry) { void chunk; }
        } else {
          if (!parts.length) throw new RepoFetchError('Invalid archive file path');
          if (++fileCount > limits.files) throw new RepoFetchError('Repository has too many files');
          await mkdir(dirname(target), { recursive: true, mode: 0o700 });
          await pipeline(entry, createWriteStream(target, { flags: 'wx', mode: 0o600 }), { signal });
        }
      }
    })();
    try { await Promise.all([input, consume]); }
    catch (error) {
      controller.abort();
      parser.destroy();
      await Promise.allSettled([input, consume]);
      throw error;
    }
    success = true;
    return { dir: destDir, fileCount };
  } catch (error) {
    if (timeout.aborted) throw new RepoFetchError('Repository download timed out');
    if (error instanceof RepoFetchError) throw error;
    throw new RepoFetchError('Repository archive could not be safely extracted');
  } finally {
    if (!success) await rm(destDir, { recursive: true, force: true });
  }
}

export async function withRepository<T>(owner: string, repo: string, use: (value: Download) => Promise<T>, options?: FetchOptions): Promise<T> {
  const parent = await mkdtemp(join(tmpdir(), 'auditor-repo-'));
  try { return await use(await fetchRepo(owner, repo, join(parent, 'repo'), options)); }
  finally { await rm(parent, { recursive: true, force: true }); }
}

export function parseGithubUrl(url: string): { owner: string; repo: string } | null {
  const match = /^https:\/\/github\.com\/([a-z\d](?:[a-z\d-]{0,37}[a-z\d])?)\/([a-z\d_.-]{1,104})\/?$/i.exec(url.trim());
  if (!match) return null;
  const owner = match[1]!;
  const repo = match[2]!.replace(/\.git$/i, '');
  if (!repo || repo === '.' || repo === '..' || repo.length > 100) return null;
  return { owner, repo };
}

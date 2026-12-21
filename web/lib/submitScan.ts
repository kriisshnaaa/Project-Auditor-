import { parseGithubUrl } from '@auditor/shared';

const MAX_BODY_BYTES = 4096;

export async function submitScan(request: Request, createScan: (url: string) => Promise<string>, reserve?:()=>Promise<boolean>) {
  const reader = request.body?.getReader();
  if (!reader) return Response.json({ error: 'JSON body required' }, { status: 400 });
  let body: unknown;
  try {
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let size = 0;
    let text = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) {
        await reader.cancel();
        return Response.json({ error: 'Request body too large' }, { status: 413 });
      }
      text += decoder.decode(value, { stream: true });
    }
    body = JSON.parse(text + decoder.decode());
  } catch {
    return Response.json({ error: 'Invalid JSON' }, { status: 400 });
  } finally {
    reader.releaseLock();
  }
  if (body && typeof body === 'object' && 'kind' in body && body.kind === 'site') {
    return Response.json({ error: 'Site scanning requires authenticated domain ownership verification' }, { status: 403 });
  }
  if (!body || typeof body !== 'object' || !('repoUrl' in body) || typeof body.repoUrl !== 'string') {
    return Response.json({ error: 'A GitHub repository URL is required' }, { status: 400 });
  }
  const repo = parseGithubUrl(body.repoUrl);
  if (!repo) return Response.json({ error: 'Use https://github.com/owner/repo for a public repository' }, { status: 400 });
  try {
    if(reserve&&!await reserve())return Response.json({error:'Scan limit reached. Try again later.'},{status:429,headers:{'retry-after':'3600','cache-control':'no-store'}});
    const id = await createScan(`https://github.com/${repo.owner}/${repo.repo}`);
    return Response.json({ id }, { status: 201 });
  } catch {
    return Response.json({ error: 'Scan submission is temporarily unavailable' }, { status: 503 });
  }
}

import { getQueries } from '../../../lib/db';
import { submitScan } from '../../../lib/submitScan';

export const runtime = 'nodejs';
export async function POST(request: Request) {
  return submitScan(request, (url) => getQueries().createScan(url));
}

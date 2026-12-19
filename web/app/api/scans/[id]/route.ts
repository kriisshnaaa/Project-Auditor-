import { getScan } from '../../../../lib/db';
import { getScanResponse } from '../../../../lib/getScan';
export const runtime = 'nodejs';
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return getScanResponse((await params).id, getScan);
}

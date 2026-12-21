import { originOf } from '@/ThirdKind-CRM/server/http';
import { metadata } from '@/ThirdKind-CRM/server/oauth';

export const dynamic = 'force-dynamic';

/** Tells ChatGPT where to sign in before it may reach the CRM. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const found = metadata((await params).path.join('/'), originOf(request));
  return found
    ? Response.json(found)
    : new Response('Not found', { status: 404 });
}

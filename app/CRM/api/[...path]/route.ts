import { handle } from '@/ThirdKind-CRM/server/http';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

type Context = { params: Promise<{ path: string[] }> };

async function route(request: Request, { params }: Context) {
  return handle(request, (await params).path);
}

export { route as GET, route as POST, route as PUT };

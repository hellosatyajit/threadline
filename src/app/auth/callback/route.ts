import { serverDb } from '@/lib/supabase/server';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  if (code) {
    const { error } = await (await serverDb()).auth.exchangeCodeForSession(code);
    if (!error) return Response.redirect(new URL('/', url.origin));
  }
  return Response.redirect(new URL('/?auth_error=1', url.origin));
}

import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { hasModelAuth } from '../server/model';

export async function serverDb() {
  const store = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => store.getAll(),
        setAll: (values) => {
          for (const { name, value, options } of values) store.set(name, value, options);
        },
      },
    },
  );
}

export function isConfigured() {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY &&
    hasModelAuth() &&
    process.env.EXA_API_KEY,
  );
}

export async function authenticatedDb() {
  const db = await serverDb();
  const { data, error } = await db.auth.getUser();
  if (error || !data.user) return null;
  return { db, user: data.user };
}

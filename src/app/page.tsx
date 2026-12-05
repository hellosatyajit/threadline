import { ChatApp } from '@/components/chat-app';
import { isConfigured } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default function Home() {
  const demo = process.env.NEXT_PUBLIC_DEMO_MODE === 'true' || !isConfigured();
  return <ChatApp demo={demo} />;
}

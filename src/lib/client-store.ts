import { browserDb } from './supabase/browser';
import type { ChatMessage, Conversation, Source } from './types';

export async function ensureSession() {
  const db = browserDb();
  const { data } = await db.auth.getSession();
  if (data.session) return data.session.user;
  const result = await db.auth.signInAnonymously();
  if (result.error || !result.data.user)
    throw new Error(
      'Could not start a session. Enable anonymous sign-ins in Supabase, or use email sign-in.',
    );
  return result.data.user;
}

export async function listConversations(): Promise<Conversation[]> {
  const { data, error } = await browserDb()
    .from('conversations')
    .select('id, title, created_at')
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw new Error('Could not load your conversations.');
  return data.map((row) => ({ id: row.id, title: row.title, createdAt: row.created_at }));
}

export async function createConversation(text: string) {
  const user = await ensureSession();
  const { data, error } = await browserDb()
    .from('conversations')
    .insert({ user_id: user.id, title: text.slice(0, 100) })
    .select('id, title, created_at')
    .single();
  if (error) throw new Error('Could not create a conversation. Check your database migration.');
  return { id: data.id, title: data.title, createdAt: data.created_at } as Conversation;
}

export async function loadMessages(conversationId: string): Promise<ChatMessage[]> {
  // Paginate so a long conversation does not silently stop at the Data API row limit.
  const rows = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await browserDb()
      .from('messages')
      .select('id, role, text, status, memory, created_at, evidence(*)')
      .eq('conversation_id', conversationId)
      .order('created_at')
      .range(offset, offset + 499);
    if (error) throw new Error('Could not load this conversation.');
    rows.push(...data);
    if (data.length < 500) break;
  }
  return rows.map((row) => ({
    id: row.id,
    role: row.role,
    text: row.text,
    createdAt: row.created_at,
    status:
      row.status === 'pending' && Date.now() - Date.parse(row.created_at) > 180000
        ? 'interrupted'
        : row.status,
    memory: row.memory || [],
    sources: row.evidence
      .map((source): Source => ({
        citation: source.citation,
        title: source.title,
        url: source.url,
        excerpt: source.excerpt,
        retrievedAt: source.retrieved_at,
        publishedAt: source.published_at,
        crawledAt: source.crawled_at,
      }))
      .sort((a: Source, b: Source) => a.citation - b.citation),
  }));
}

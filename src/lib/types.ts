export type Source = {
  citation: number;
  url: string;
  title: string;
  excerpt: string;
  retrievedAt: string;
  publishedAt: string | null;
  crawledAt: string | null;
};

export type MemoryItem = {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: string;
};

export type ChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: string;
  status: 'pending' | 'complete' | 'interrupted' | 'failed';
  sources: Source[];
  memory: MemoryItem[];
};

export type Conversation = { id: string; title: string; createdAt: string };

export type StreamEvent =
  | { type: 'status'; text: string }
  | { type: 'memory'; items: MemoryItem[]; truncated: boolean }
  | { type: 'sources'; sources: Source[] }
  | { type: 'delta'; text: string }
  | { type: 'done'; status: ChatMessage['status']; elapsedMs: number }
  | { type: 'error'; text: string };

import type { ChatMessage, Conversation, Source } from './types';

export const DEMO_NOW = '2026-11-06T10:30:00Z';
export const demoConversations: Conversation[] = [
  { id: 'crm', title: 'Finding the right CRM', createdAt: '2026-11-02T09:00:00Z' },
  { id: 'postgres', title: 'A home for our Postgres database', createdAt: '2026-11-03T14:20:00Z' },
];
const question = (id: string, text: string, createdAt: string): ChatMessage => ({
  id,
  text,
  createdAt,
  role: 'user',
  status: 'complete',
  sources: [],
  memory: [],
});
const answer = (id: string, text: string, createdAt: string): ChatMessage => ({
  id,
  text,
  createdAt,
  role: 'assistant',
  status: 'complete',
  sources: [],
  memory: [],
});
export const demoHistory: Record<string, ChatMessage[]> = {
  crm: [
    question(
      'crm-q',
      'Let’s shortlist five CRMs for a 20-person sales team. We care about a simple setup and predictable per-seat pricing.',
      '2026-11-02T09:00:00Z',
    ),
    answer(
      'crm-a',
      'Our shortlist is **Attio, Pipedrive, HubSpot, Salesforce, and Zoho CRM**. Before choosing, compare the annual and monthly billing options, the minimum number of seats, and which automation features are included.\n\n*This is a synthetic conversation for the recorded demo, not a researched recommendation.*',
      '2026-11-02T09:00:20Z',
    ),
  ],
  postgres: [
    question(
      'pg-q',
      'Compare Supabase and Neon for our small Node app. We need managed Postgres and want to understand the monthly cost.',
      '2026-11-03T14:20:00Z',
    ),
    answer(
      'pg-a',
      'We discussed **Supabase** for a database plus authentication and storage, and **Neon** for a focused managed Postgres setup. The actual cost depends on compute, storage, and transfer. We did not save a verified price.\n\n*This is a synthetic conversation for the recorded demo.*',
      '2026-11-03T14:20:20Z',
    ),
  ],
};

function source(citation: number, title: string, url: string, excerpt: string): Source {
  return {
    citation,
    title,
    url,
    excerpt: `RECORDED DEMO — synthetic evidence, not a live crawl.\n\n${excerpt}`,
    retrievedAt: DEMO_NOW,
    publishedAt: null,
    crawledAt: null,
  };
}

export const demoPrompts = [
  {
    label: 'Evaluate a web-search agent',
    text: 'What should I look for in a web-search agent?',
    icon: 'search',
  },
  {
    label: 'Recall a past question',
    text: 'What did I ask you on 3 November?',
    icon: 'history',
  },
  {
    label: 'Check pricing changes',
    text: 'Has pricing changed for the CRMs we shortlisted on Monday?',
    icon: 'changes',
  },
];

export function recordedAnswer(text: string): Omit<ChatMessage, 'id'> {
  const base = {
    role: 'assistant' as const,
    createdAt: DEMO_NOW,
    status: 'complete' as const,
    sources: [] as Source[],
    memory: [] as ChatMessage['memory'],
  };
  if (/crm|monday|shortlist/i.test(text))
    return {
      ...base,
      memory: demoHistory.crm.map((m) => ({
        id: m.id,
        role: m.role,
        text: m.text,
        createdAt: m.createdAt,
        conversationId: 'crm',
      })),
      sources: [
        source(
          1,
          'Attio · Pricing',
          'https://attio.com/pricing',
          'Illustrative fixture: a pricing page is available, but there is no dated baseline snapshot.',
        ),
        source(
          2,
          'Pipedrive · Plans',
          'https://www.pipedrive.com/en/pricing',
          'Illustrative fixture: annual and monthly billing are distinct options.',
        ),
        source(
          3,
          'HubSpot · Sales Hub',
          'https://www.hubspot.com/products/sales',
          'Illustrative fixture: a product page does not establish a historical price change.',
        ),
      ],
      text: '**I found Monday’s shortlist. There isn’t enough evidence here to confirm a pricing change.**\n\nOn **2 November**, we shortlisted Attio, Pipedrive, HubSpot, Salesforce, and Zoho CRM for your **20-person sales team**.\n\n| Tool | What this example establishes | Verdict |\n| --- | --- | --- |\n| Attio | A pricing page, but no dated baseline [1] | Cannot establish a change |\n| Pipedrive | Billing interval needs to match [2] | Compare equivalent plans first |\n| HubSpot | Product information, not a price history [3] | Insufficient evidence |\n| Salesforce | No source collected in this fixture | Not checked |\n| Zoho CRM | No source collected in this fixture | Not checked |\n\nA current price alone cannot tell us **whether—or when—it changed**. The next useful step is to compare the same plans and billing periods against a saved earlier price.\n\n*Recorded demonstration: all observations above are synthetic. No live search was performed.*',
    };
  if (/november|3 nov|tuesday|postgres|neon|supabase/i.test(text))
    return {
      ...base,
      memory: demoHistory.postgres.map((m) => ({
        id: m.id,
        role: m.role,
        text: m.text,
        createdAt: m.createdAt,
        conversationId: 'postgres',
      })),
      text: 'On **3 November 2026**, you asked:\n\n> Compare Supabase and Neon for our small Node app. We need managed Postgres and want to understand the monthly cost.\n\nWe discussed Supabase for its database, authentication, and storage, and Neon for a focused Postgres setup. **We did not save a verified price**, so I would need fresh evidence before claiming that pricing has changed.\n\nYou can inspect the original exchange in **Earlier context** below.\n\n*This is a recorded example using synthetic history, not your personal conversation history.*',
    };
  if (/web.search agent|look for|search agent/i.test(text))
    return {
      ...base,
      text: 'A useful search agent should make three things easy: **getting an answer, checking it, and coming back to it later.**\n\n1. **Evidence you can inspect.** Claims should point to relevant source passages, with the time they were retrieved.\n2. **Memory with a timeline.** Keep original conversations, so “Monday’s shortlist” means the list from Monday—even if you changed it later.\n3. **Honest uncertainty.** “I couldn’t verify a change” is different from “nothing changed.”\n4. **Speed without guesswork.** Stream answers, batch independent searches, and stop when the evidence is sufficient.\n\nTry **“What did I ask you on 3 November?”** to explore how Threadline brings an earlier conversation back into view.\n\n*Recorded demonstration. This answer did not call a model or search API.*',
    };
  return {
    ...base,
    text: 'You’re exploring the **recorded demo**. It has three examples: a new research question, recalling the 3 November conversation, and checking Monday’s CRM shortlist.\n\nChoose an example below, or open **Setup** to connect your model, Exa, and Supabase for live chat. This preview does not send your message to an AI provider.',
  };
}

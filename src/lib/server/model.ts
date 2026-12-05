import { createOpenAI } from '@ai-sdk/openai';

export function chatModel() {
  const provider = createOpenAI({
    apiKey: process.env.OPENAI_API_KEY,
    baseURL: process.env.OPENAI_BASE_URL || undefined,
  });
  return provider.chat(process.env.OPENAI_MODEL || 'gpt-4.1-mini');
}

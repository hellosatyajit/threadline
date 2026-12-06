import { gateway } from 'ai';

export const DEFAULT_MODEL = 'openai/gpt-4.1-mini';

export function hasModelAuth() {
  return Boolean(
    process.env.AI_GATEWAY_API_KEY?.trim() ||
    process.env.VERCEL_OIDC_TOKEN?.trim() ||
    (process.env.VERCEL === '1' &&
      ['production', 'preview'].includes(process.env.VERCEL_ENV || '')),
  );
}

export function chatModel() {
  return gateway(process.env.AI_GATEWAY_MODEL || DEFAULT_MODEL);
}

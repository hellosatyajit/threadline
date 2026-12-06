import { afterEach, describe, expect, it, vi } from 'vitest';
import { chatModel, DEFAULT_MODEL, hasModelAuth } from '../src/lib/server/model';

afterEach(() => vi.unstubAllEnvs());

describe('Vercel AI Gateway configuration', () => {
  it('uses the gateway model namespace without a direct provider key', () => {
    vi.stubEnv('AI_GATEWAY_MODEL', '');
    expect(chatModel().modelId).toBe(DEFAULT_MODEL);
    vi.stubEnv('AI_GATEWAY_MODEL', 'anthropic/claude-sonnet-4.5');
    expect(chatModel().modelId).toBe('anthropic/claude-sonnet-4.5');
  });
  it('recognizes local key and OIDC credentials as well as deployed request authentication', () => {
    for (const key of ['AI_GATEWAY_API_KEY', 'VERCEL_OIDC_TOKEN', 'VERCEL', 'VERCEL_ENV'])
      vi.stubEnv(key, '');
    expect(hasModelAuth()).toBe(false);
    vi.stubEnv('AI_GATEWAY_API_KEY', 'fixture-key');
    expect(hasModelAuth()).toBe(true);
    vi.stubEnv('AI_GATEWAY_API_KEY', '');
    vi.stubEnv('VERCEL_OIDC_TOKEN', 'fixture-token');
    expect(hasModelAuth()).toBe(true);
    vi.stubEnv('VERCEL_OIDC_TOKEN', '');
    vi.stubEnv('VERCEL', '1');
    vi.stubEnv('VERCEL_ENV', 'production');
    expect(hasModelAuth()).toBe(true);
    vi.stubEnv('VERCEL_ENV', 'development');
    expect(hasModelAuth()).toBe(false);
  });
});

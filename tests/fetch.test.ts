import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createAuthFetch } from '../src/fetch.js';
import type { SessionManager } from '../src/session-manager.js';

function mockSessionManager(overrides: Partial<SessionManager> = {}): SessionManager {
  return {
    getAccessToken: vi.fn().mockResolvedValue('access-token-123'),
    forceRefresh: vi.fn().mockResolvedValue({ accessToken: 'refreshed-token' }),
    ...overrides,
  } as any;
}

describe('createAuthFetch', () => {
  let originalFetch: typeof globalThis.fetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockResolvedValue(new Response('ok', { status: 200 }));
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('attaches Authorization header to requests', async () => {
    const manager = mockSessionManager();
    const authFetch = createAuthFetch(manager);

    await authFetch('https://api.example.com/data');

    expect(globalThis.fetch).toHaveBeenCalledWith(
      'https://api.example.com/data',
      expect.objectContaining({
        headers: expect.any(Headers),
      }),
    );

    const call = (globalThis.fetch as any).mock.calls[0];
    const headers = call[1].headers as Headers;
    expect(headers.get('Authorization')).toBe('Bearer access-token-123');
  });

  it('skips token attachment when shouldAttachToken returns false', async () => {
    const manager = mockSessionManager();
    const authFetch = createAuthFetch(manager, {
      shouldAttachToken: (url) => url.startsWith('/api'),
    });

    await authFetch('https://cdn.example.com/image.png');

    const call = (globalThis.fetch as any).mock.calls[0];
    expect(call[1]).toBeUndefined();
    expect(manager.getAccessToken).not.toHaveBeenCalled();
  });

  it('retries on 401 response with refreshed token', async () => {
    const manager = mockSessionManager();
    (globalThis.fetch as any)
      .mockResolvedValueOnce(new Response('unauthorized', { status: 401 }))
      .mockResolvedValueOnce(new Response('ok', { status: 200 }));

    const authFetch = createAuthFetch(manager);
    const response = await authFetch('https://api.example.com/data');

    expect(response.status).toBe(200);
    expect(manager.forceRefresh).toHaveBeenCalledOnce();
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);

    const retryCall = (globalThis.fetch as any).mock.calls[1];
    const headers = retryCall[1].headers as Headers;
    expect(headers.get('Authorization')).toBe('Bearer refreshed-token');
  });

  it('does not retry on 401 when retryOnUnauthorized is false', async () => {
    const manager = mockSessionManager();
    (globalThis.fetch as any).mockResolvedValueOnce(new Response('unauthorized', { status: 401 }));

    const authFetch = createAuthFetch(manager, { retryOnUnauthorized: false });
    const response = await authFetch('https://api.example.com/data');

    expect(response.status).toBe(401);
    expect(manager.forceRefresh).not.toHaveBeenCalled();
  });

  it('returns 401 if refresh fails during retry', async () => {
    const manager = mockSessionManager({
      forceRefresh: vi.fn().mockRejectedValue(new Error('Refresh failed')),
    } as any);
    (globalThis.fetch as any).mockResolvedValue(new Response('unauthorized', { status: 401 }));

    const authFetch = createAuthFetch(manager);
    const response = await authFetch('https://api.example.com/data');

    expect(response.status).toBe(401);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it('uses custom header name and value format', async () => {
    const manager = mockSessionManager();
    const authFetch = createAuthFetch(manager, {
      headerName: 'X-Custom-Auth',
      headerValue: (token) => `Token ${token}`,
    });

    await authFetch('https://api.example.com/data');

    const call = (globalThis.fetch as any).mock.calls[0];
    const headers = call[1].headers as Headers;
    expect(headers.get('X-Custom-Auth')).toBe('Token access-token-123');
  });
});

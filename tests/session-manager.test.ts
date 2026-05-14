import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { SessionManager } from '../src/session-manager.js';
import { MemoryStorage } from '../src/storage/memory.js';
import type { AuthTokens, SessionEvent } from '../src/types.js';

vi.mock('@aws-sdk/client-cognito-identity-provider', () => {
  return {
    CognitoIdentityProviderClient: vi.fn().mockImplementation(() => ({
      send: vi.fn(),
    })),
    InitiateAuthCommand: vi.fn().mockImplementation((input) => input),
  };
});

function makeTokens(expiresInSeconds = 3600): AuthTokens {
  return {
    accessToken: 'access-token-123',
    idToken: 'id-token-123',
    refreshToken: 'refresh-token-123',
    expiresAt: Math.floor(Date.now() / 1000) + expiresInSeconds,
    clockDrift: 0,
  };
}

function makeJwt(payload: Record<string, unknown>): string {
  const header = btoa(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const body = btoa(JSON.stringify(payload));
  return `${header}.${body}.signature`;
}

function makeCognitoResponse(expiresIn = 3600) {
  const now = Math.floor(Date.now() / 1000);
  return {
    AuthenticationResult: {
      AccessToken: makeJwt({ sub: 'user-1', iat: now, exp: now + expiresIn }),
      IdToken: makeJwt({ sub: 'user-1', iat: now, exp: now + expiresIn }),
      ExpiresIn: expiresIn,
    },
  };
}

describe('SessionManager', () => {
  let storage: MemoryStorage;
  let mockSend: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    storage = new MemoryStorage();
    mockSend = vi.fn().mockResolvedValue(makeCognitoResponse());
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function createManager(overrides = {}) {
    const client = { send: mockSend } as any;
    return new SessionManager({
      region: 'us-east-1',
      clientId: 'test-client-id',
      storage,
      enableTabSync: false,
      cognitoClient: client,
      ...overrides,
    });
  }

  describe('initialize', () => {
    it('returns null when no tokens in storage', async () => {
      const manager = createManager();
      const result = await manager.initialize();
      expect(result).toBeNull();
    });

    it('loads tokens from storage', async () => {
      const tokens = makeTokens();
      await storage.setItem('tokens', JSON.stringify(tokens));

      const manager = createManager();
      const result = await manager.initialize();
      expect(result).toEqual(tokens);
    });

    it('refreshes expired tokens on initialize', async () => {
      const expired = makeTokens(-100);
      await storage.setItem('tokens', JSON.stringify(expired));

      const manager = createManager();
      const result = await manager.initialize();

      expect(result).not.toBeNull();
      expect(result!.accessToken).toContain('.'); // JWT format
      expect(result!.accessToken).not.toBe('access-token-123');
      expect(mockSend).toHaveBeenCalledOnce();
    });

    it('returns null and clears storage if refresh fails on initialize', async () => {
      const expired = makeTokens(-100);
      await storage.setItem('tokens', JSON.stringify(expired));
      const error = new Error('Token revoked');
      (error as any).name = 'NotAuthorizedException';
      mockSend.mockRejectedValue(error);

      const manager = createManager();
      const result = await manager.initialize();

      expect(result).toBeNull();
      expect(await storage.getItem('tokens')).toBeNull();
    });
  });

  describe('setTokens', () => {
    it('stores tokens and emits signedIn', async () => {
      const manager = createManager();
      const events: SessionEvent[] = [];
      manager.on((e) => events.push(e));

      const tokens = makeTokens();
      await manager.setTokens(tokens);

      expect(await manager.getTokens()).toEqual(tokens);
      expect(events).toHaveLength(1);
      expect(events[0]!.type).toBe('signedIn');
    });
  });

  describe('getAccessToken', () => {
    it('returns token when session is valid', async () => {
      const manager = createManager();
      await manager.setTokens(makeTokens());

      const token = await manager.getAccessToken();
      expect(token).toBe('access-token-123');
    });

    it('throws when no session exists', async () => {
      const manager = createManager();
      await expect(manager.getAccessToken()).rejects.toThrow('No active session');
    });

    it('triggers refresh when token is within buffer', async () => {
      const manager = createManager();
      await manager.setTokens(makeTokens(30)); // Expires in 30s, buffer is 60s

      const token = await manager.getAccessToken();
      expect(token).not.toBe('access-token-123');
      expect(token).toContain('.');
      expect(mockSend).toHaveBeenCalledOnce();
    });
  });

  describe('forceRefresh', () => {
    it('refreshes tokens and emits tokenRefreshed', async () => {
      const manager = createManager();
      const events: SessionEvent[] = [];
      manager.on((e) => events.push(e));
      await manager.setTokens(makeTokens());

      const result = await manager.forceRefresh();
      expect(result.accessToken).not.toBe('access-token-123');
      expect(result.accessToken).toContain('.');
      expect(events.some((e) => e.type === 'tokenRefreshed')).toBe(true);
    });

    it('deduplicates concurrent refresh calls', async () => {
      const manager = createManager();
      await manager.setTokens(makeTokens());

      const [r1, r2, r3] = await Promise.all([
        manager.forceRefresh(),
        manager.forceRefresh(),
        manager.forceRefresh(),
      ]);

      expect(mockSend).toHaveBeenCalledOnce();
      expect(r1).toBe(r2);
      expect(r2).toBe(r3);
    });

    it('emits sessionExpired on refresh token revocation', async () => {
      const error = new Error('Token revoked');
      (error as any).name = 'NotAuthorizedException';
      mockSend.mockRejectedValue(error);

      const manager = createManager();
      const events: SessionEvent[] = [];
      manager.on((e) => events.push(e));
      await manager.setTokens(makeTokens());

      await expect(manager.forceRefresh()).rejects.toThrow();
      expect(events.some((e) => e.type === 'sessionExpired' && e.reason === 'refreshTokenExpired')).toBe(true);
    });

    it('retries once on network error then emits sessionExpired', { timeout: 10000 }, async () => {
      vi.useRealTimers();

      const retrySend = vi.fn().mockRejectedValue(new Error('Network error'));
      const client = { send: retrySend } as any;
      const retryManager = new SessionManager({
        region: 'us-east-1',
        clientId: 'test-client-id',
        storage,
        enableTabSync: false,
        cognitoClient: client,
        refreshBufferSeconds: 0,
      });
      const events: SessionEvent[] = [];
      retryManager.on((e) => events.push(e));

      const longLivedTokens = makeTokens(99999);
      await storage.setItem('tokens', JSON.stringify(longLivedTokens));
      await retryManager.initialize();

      await expect(retryManager.forceRefresh()).rejects.toThrow('Network error');
      expect(retrySend).toHaveBeenCalledTimes(2);
      expect(events.some((e) => e.type === 'sessionExpired' && e.reason === 'refreshFailed')).toBe(true);

      retryManager.destroy();
    });
  });

  describe('signOut', () => {
    it('clears tokens and emits signedOut', async () => {
      const manager = createManager();
      const events: SessionEvent[] = [];
      manager.on((e) => events.push(e));
      await manager.setTokens(makeTokens());

      await manager.signOut();

      expect(await manager.getTokens()).toBeNull();
      expect(events.some((e) => e.type === 'signedOut')).toBe(true);
    });
  });

  describe('proactive refresh scheduling', () => {
    it('automatically refreshes before expiry', async () => {
      const manager = createManager();
      await manager.setTokens(makeTokens(120)); // Expires in 120s, buffer 60s

      // Should fire at 60s
      await vi.advanceTimersByTimeAsync(60_000);
      expect(mockSend).toHaveBeenCalledOnce();
    });
  });

  describe('destroy', () => {
    it('cancels scheduled refresh and removes listeners', async () => {
      const manager = createManager();
      const handler = vi.fn();
      manager.on(handler);
      await manager.setTokens(makeTokens(120));

      manager.destroy();

      await vi.advanceTimersByTimeAsync(120_000);
      expect(mockSend).not.toHaveBeenCalled();
    });
  });
});

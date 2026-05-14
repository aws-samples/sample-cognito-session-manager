import { describe, it, expect, vi } from 'vitest';
import { TokenStore } from '../src/token-store.js';
import { MemoryStorage } from '../src/storage/memory.js';
import type { AuthTokens, StorageAdapter } from '../src/types.js';

const mockTokens: AuthTokens = {
  accessToken: 'access',
  idToken: 'id',
  refreshToken: 'refresh',
  expiresAt: 9999999999,
  clockDrift: 0,
};

describe('TokenStore', () => {
  it('returns null when nothing is stored', async () => {
    const store = new TokenStore(new MemoryStorage());
    expect(await store.load()).toBeNull();
    expect(store.get()).toBeNull();
  });

  it('saves and loads tokens', async () => {
    const store = new TokenStore(new MemoryStorage());
    await store.save(mockTokens);
    expect(store.get()).toEqual(mockTokens);

    const store2 = new TokenStore(store['storage']);
    expect(await store2.load()).toEqual(mockTokens);
  });

  it('clears tokens from memory and storage', async () => {
    const storage = new MemoryStorage();
    const store = new TokenStore(storage);
    await store.save(mockTokens);
    await store.clear();

    expect(store.get()).toBeNull();
    expect(await storage.getItem('tokens')).toBeNull();
  });

  it('handles corrupted storage gracefully', async () => {
    const storage = new MemoryStorage();
    await storage.setItem('tokens', 'not-valid-json{{{');

    const store = new TokenStore(storage);
    expect(await store.load()).toBeNull();
  });

  it('keeps tokens in memory if storage throws on save', async () => {
    const failingStorage: StorageAdapter = {
      getItem: vi.fn().mockResolvedValue(null),
      setItem: vi.fn().mockRejectedValue(new Error('Storage full')),
      removeItem: vi.fn().mockResolvedValue(undefined),
    };

    const store = new TokenStore(failingStorage);
    await store.save(mockTokens);

    expect(store.get()).toEqual(mockTokens);
  });

  it('defaults to MemoryStorage when none provided', async () => {
    const store = new TokenStore();
    await store.save(mockTokens);
    expect(store.get()).toEqual(mockTokens);
  });
});

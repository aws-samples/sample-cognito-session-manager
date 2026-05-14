import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { LocalStorageAdapter } from '../../src/storage/local-storage.js';

describe('LocalStorageAdapter', () => {
  let mockStorage: Record<string, string>;

  beforeEach(() => {
    mockStorage = {};
    const localStorageMock = {
      getItem: vi.fn((key: string) => mockStorage[key] ?? null),
      setItem: vi.fn((key: string, value: string) => { mockStorage[key] = value; }),
      removeItem: vi.fn((key: string) => { delete mockStorage[key]; }),
    };
    Object.defineProperty(globalThis, 'localStorage', {
      value: localStorageMock,
      writable: true,
      configurable: true,
    });
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: undefined,
      writable: true,
      configurable: true,
    });
  });

  it('stores and retrieves values with default prefix', async () => {
    const adapter = new LocalStorageAdapter();
    await adapter.setItem('tokens', '{"a":1}');
    expect(await adapter.getItem('tokens')).toBe('{"a":1}');
    expect(globalThis.localStorage.setItem).toHaveBeenCalledWith('cognito-session:tokens', '{"a":1}');
  });

  it('uses custom prefix', async () => {
    const adapter = new LocalStorageAdapter('myapp:');
    await adapter.setItem('key', 'val');
    expect(globalThis.localStorage.setItem).toHaveBeenCalledWith('myapp:key', 'val');
  });

  it('returns null for missing keys', async () => {
    const adapter = new LocalStorageAdapter();
    expect(await adapter.getItem('missing')).toBeNull();
  });

  it('removes values', async () => {
    const adapter = new LocalStorageAdapter();
    await adapter.setItem('key', 'val');
    await adapter.removeItem('key');
    expect(await adapter.getItem('key')).toBeNull();
  });

  it('returns null when localStorage throws on getItem', async () => {
    (globalThis.localStorage.getItem as any).mockImplementation(() => {
      throw new Error('SecurityError');
    });
    const adapter = new LocalStorageAdapter();
    expect(await adapter.getItem('key')).toBeNull();
  });

  it('throws when localStorage throws on setItem', async () => {
    (globalThis.localStorage.setItem as any).mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    const adapter = new LocalStorageAdapter();
    await expect(adapter.setItem('key', 'val')).rejects.toThrow('QuotaExceededError');
  });
});

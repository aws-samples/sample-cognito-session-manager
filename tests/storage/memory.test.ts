import { describe, it, expect } from 'vitest';
import { MemoryStorage } from '../../src/storage/memory.js';

describe('MemoryStorage', () => {
  it('returns null for missing keys', async () => {
    const storage = new MemoryStorage();
    expect(await storage.getItem('missing')).toBeNull();
  });

  it('stores and retrieves values', async () => {
    const storage = new MemoryStorage();
    await storage.setItem('key', 'value');
    expect(await storage.getItem('key')).toBe('value');
  });

  it('overwrites existing values', async () => {
    const storage = new MemoryStorage();
    await storage.setItem('key', 'first');
    await storage.setItem('key', 'second');
    expect(await storage.getItem('key')).toBe('second');
  });

  it('removes values', async () => {
    const storage = new MemoryStorage();
    await storage.setItem('key', 'value');
    await storage.removeItem('key');
    expect(await storage.getItem('key')).toBeNull();
  });

  it('handles removing non-existent keys without error', async () => {
    const storage = new MemoryStorage();
    await expect(storage.removeItem('missing')).resolves.toBeUndefined();
  });
});

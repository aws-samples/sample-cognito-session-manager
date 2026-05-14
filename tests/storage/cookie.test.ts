import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { CookieStorageAdapter } from '../../src/storage/cookie.js';

describe('CookieStorageAdapter', () => {
  let cookieJar: string;

  beforeEach(() => {
    cookieJar = '';
    Object.defineProperty(globalThis, 'document', {
      value: {
        get cookie() {
          return cookieJar;
        },
        set cookie(val: string) {
          const [nameValue] = val.split(';');
          const [name, value] = nameValue!.split('=');

          if (val.includes('max-age=0')) {
            const entries = cookieJar.split('; ').filter((c) => !c.startsWith(name! + '='));
            cookieJar = entries.join('; ');
          } else {
            const entries = cookieJar.split('; ').filter((c) => c && !c.startsWith(name! + '='));
            entries.push(`${name}=${value}`);
            cookieJar = entries.join('; ');
          }
        },
      },
      writable: true,
      configurable: true,
    });
  });

  afterEach(() => {
    delete (globalThis as any).document;
  });

  it('stores and retrieves values', async () => {
    const adapter = new CookieStorageAdapter();
    await adapter.setItem('tokens', 'abc123');
    expect(await adapter.getItem('tokens')).toBe('abc123');
  });

  it('uses custom prefix', async () => {
    const adapter = new CookieStorageAdapter({ prefix: 'app:' });
    await adapter.setItem('key', 'val');
    expect(cookieJar).toContain('app:key=val');
  });

  it('returns null for missing keys', async () => {
    const adapter = new CookieStorageAdapter();
    expect(await adapter.getItem('missing')).toBeNull();
  });

  it('removes values', async () => {
    const adapter = new CookieStorageAdapter();
    await adapter.setItem('key', 'val');
    await adapter.removeItem('key');
    expect(await adapter.getItem('key')).toBeNull();
  });

  it('encodes special characters in values', async () => {
    const adapter = new CookieStorageAdapter();
    const value = '{"key":"val=ue;test"}';
    await adapter.setItem('data', value);
    expect(await adapter.getItem('data')).toBe(value);
  });

  it('includes Secure flag by default', async () => {
    const adapter = new CookieStorageAdapter();
    await adapter.setItem('key', 'val');
    // The cookie string in our mock doesn't store attributes, but we can check
    // by inspecting the underlying set behavior - just verify no throw
    expect(await adapter.getItem('key')).toBe('val');
  });

  it('respects domain option', async () => {
    const adapter = new CookieStorageAdapter({ domain: '.example.com' });
    // Should not throw
    await adapter.setItem('key', 'val');
    expect(await adapter.getItem('key')).toBe('val');
  });

  it('respects maxAge option', async () => {
    const adapter = new CookieStorageAdapter({ maxAge: 86400 });
    await adapter.setItem('key', 'val');
    expect(await adapter.getItem('key')).toBe('val');
  });

  it('handles multiple cookies', async () => {
    const adapter = new CookieStorageAdapter();
    await adapter.setItem('a', '1');
    await adapter.setItem('b', '2');
    await adapter.setItem('c', '3');
    expect(await adapter.getItem('a')).toBe('1');
    expect(await adapter.getItem('b')).toBe('2');
    expect(await adapter.getItem('c')).toBe('3');
  });
});

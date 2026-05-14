import type { StorageAdapter } from '../types.js';

export interface CookieStorageOptions {
  prefix?: string;
  path?: string;
  domain?: string;
  secure?: boolean;
  sameSite?: 'Strict' | 'Lax' | 'None';
  maxAge?: number;
}

export class CookieStorageAdapter implements StorageAdapter {
  private prefix: string;
  private path: string;
  private domain: string | undefined;
  private secure: boolean;
  private sameSite: string;
  private maxAge: number | undefined;

  constructor(options: CookieStorageOptions = {}) {
    this.prefix = options.prefix ?? 'cognito-session:';
    this.path = options.path ?? '/';
    this.domain = options.domain;
    this.secure = options.secure ?? true;
    this.sameSite = options.sameSite ?? 'Lax';
    this.maxAge = options.maxAge;
  }

  async getItem(key: string): Promise<string | null> {
    const name = this.prefix + key;
    const cookies = globalThis.document?.cookie?.split('; ') ?? [];
    for (const cookie of cookies) {
      const [cookieName, ...rest] = cookie.split('=');
      if (cookieName === name) {
        return decodeURIComponent(rest.join('='));
      }
    }
    return null;
  }

  async setItem(key: string, value: string): Promise<void> {
    const name = this.prefix + key;
    let cookie = `${name}=${encodeURIComponent(value)}; path=${this.path}; SameSite=${this.sameSite}`;
    if (this.secure) cookie += '; Secure';
    if (this.domain) cookie += `; domain=${this.domain}`;
    if (this.maxAge !== undefined) cookie += `; max-age=${this.maxAge}`;
    globalThis.document.cookie = cookie;
  }

  async removeItem(key: string): Promise<void> {
    const name = this.prefix + key;
    let cookie = `${name}=; path=${this.path}; max-age=0; SameSite=${this.sameSite}`;
    if (this.secure) cookie += '; Secure';
    if (this.domain) cookie += `; domain=${this.domain}`;
    globalThis.document.cookie = cookie;
  }
}

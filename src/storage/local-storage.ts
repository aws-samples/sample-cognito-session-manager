import type { StorageAdapter } from '../types.js';

export class LocalStorageAdapter implements StorageAdapter {
  private prefix: string;

  constructor(prefix = 'cognito-session:') {
    this.prefix = prefix;
  }

  async getItem(key: string): Promise<string | null> {
    try {
      return globalThis.localStorage.getItem(this.prefix + key);
    } catch {
      return null;
    }
  }

  async setItem(key: string, value: string): Promise<void> {
    globalThis.localStorage.setItem(this.prefix + key, value);
  }

  async removeItem(key: string): Promise<void> {
    globalThis.localStorage.removeItem(this.prefix + key);
  }
}

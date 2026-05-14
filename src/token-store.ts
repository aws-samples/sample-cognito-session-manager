import type { AuthTokens, StorageAdapter } from './types.js';
import { MemoryStorage } from './storage/memory.js';

const STORAGE_KEY = 'tokens';
const MAX_STORAGE_SIZE = 16384;

function isValidStoredTokens(data: unknown): data is AuthTokens {
  if (!data || typeof data !== 'object') return false;
  const d = data as Record<string, unknown>;
  return (
    typeof d.accessToken === 'string' && d.accessToken.length > 0 &&
    typeof d.idToken === 'string' && d.idToken.length > 0 &&
    typeof d.refreshToken === 'string' && d.refreshToken.length > 0 &&
    typeof d.expiresAt === 'number' && Number.isFinite(d.expiresAt) &&
    typeof d.clockDrift === 'number' && Number.isFinite(d.clockDrift)
  );
}

export class TokenStore {
  private tokens: AuthTokens | null = null;
  private storage: StorageAdapter;

  constructor(storage?: StorageAdapter) {
    this.storage = storage ?? new MemoryStorage();
  }

  async load(): Promise<AuthTokens | null> {
    try {
      const raw = await this.storage.getItem(STORAGE_KEY);
      if (!raw || raw.length > MAX_STORAGE_SIZE) return null;
      const parsed: unknown = JSON.parse(raw);
      if (!isValidStoredTokens(parsed)) return null;
      this.tokens = {
        accessToken: parsed.accessToken,
        idToken: parsed.idToken,
        refreshToken: parsed.refreshToken,
        expiresAt: parsed.expiresAt,
        clockDrift: parsed.clockDrift,
      };
      return this.tokens;
    } catch {
      return null;
    }
  }

  async save(tokens: AuthTokens): Promise<void> {
    this.tokens = tokens;
    try {
      const serialized = JSON.stringify(tokens);
      if (serialized.length > MAX_STORAGE_SIZE) return;
      await this.storage.setItem(STORAGE_KEY, serialized);
    } catch {
      // Storage failure, tokens remain in memory
    }
  }

  async clear(): Promise<void> {
    this.tokens = null;
    try {
      await this.storage.removeItem(STORAGE_KEY);
    } catch {
      // Best effort
    }
  }

  get(): AuthTokens | null {
    return this.tokens;
  }
}

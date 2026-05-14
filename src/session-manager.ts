import {
  CognitoIdentityProviderClient,
  InitiateAuthCommand,
} from '@aws-sdk/client-cognito-identity-provider';
import type { AuthTokens, SessionEvent, SessionManagerConfig } from './types.js';
import { TokenStore } from './token-store.js';
import { RefreshScheduler } from './refresh-scheduler.js';
import { EventEmitter } from './event-emitter.js';
import { TabSync } from './tab-sync.js';
import { calculateClockDrift, getExpiresAt, isTokenExpired } from './clock-drift.js';

const DEFAULT_BUFFER_SECONDS = 60;
const RETRY_DELAY_MS = 5000;

export class SessionManager {
  private tokenStore: TokenStore;
  private scheduler: RefreshScheduler;
  private emitter: EventEmitter;
  private tabSync: TabSync | null = null;
  private client: CognitoIdentityProviderClient;
  private clientId: string;
  private bufferSeconds: number;
  private inflightRefresh: Promise<AuthTokens> | null = null;
  private destroyed = false;

  constructor(config: SessionManagerConfig) {
    this.clientId = config.clientId;
    this.bufferSeconds = config.refreshBufferSeconds ?? DEFAULT_BUFFER_SECONDS;
    this.tokenStore = new TokenStore(config.storage);
    this.scheduler = new RefreshScheduler(this.bufferSeconds);
    this.emitter = new EventEmitter();

    this.client = config.cognitoClient ?? new CognitoIdentityProviderClient({
      region: config.region,
    });

    const enableTabSync = config.enableTabSync ?? (typeof BroadcastChannel !== 'undefined');
    if (enableTabSync) {
      this.tabSync = new TabSync();
      this.tabSync.setHandlers(
        (tokens) => this.handleRemoteTokenUpdate(tokens),
        () => this.handleRemoteSignOut(),
      );
    }
  }

  async initialize(): Promise<AuthTokens | null> {
    const tokens = await this.tokenStore.load();
    if (!tokens) return null;

    if (isTokenExpired(tokens.expiresAt, tokens.clockDrift, 0)) {
      try {
        return await this.performRefresh(tokens.refreshToken);
      } catch {
        await this.tokenStore.clear();
        return null;
      }
    }

    this.scheduleRefresh(tokens);
    return tokens;
  }

  async setTokens(tokens: AuthTokens): Promise<void> {
    await this.tokenStore.save(tokens);
    this.scheduleRefresh(tokens);
    this.tabSync?.broadcastTokenUpdate(tokens);
    this.emitter.emit({
      type: 'signedIn',
      tokens: { ...tokens, refreshToken: '[REDACTED]' },
    });
  }

  async getAccessToken(): Promise<string> {
    const tokens = this.tokenStore.get();
    if (!tokens) {
      throw new Error('No active session');
    }

    if (isTokenExpired(tokens.expiresAt, tokens.clockDrift, this.bufferSeconds)) {
      const refreshed = await this.forceRefresh();
      return refreshed.accessToken;
    }

    return tokens.accessToken;
  }

  async getIdToken(): Promise<string> {
    const tokens = this.tokenStore.get();
    if (!tokens) {
      throw new Error('No active session');
    }

    if (isTokenExpired(tokens.expiresAt, tokens.clockDrift, this.bufferSeconds)) {
      const refreshed = await this.forceRefresh();
      return refreshed.idToken;
    }

    return tokens.idToken;
  }

  async getTokens(): Promise<AuthTokens | null> {
    return this.tokenStore.get();
  }

  async forceRefresh(): Promise<AuthTokens> {
    if (this.inflightRefresh) {
      return this.inflightRefresh;
    }

    const tokens = this.tokenStore.get();
    if (!tokens) {
      throw new Error('No active session');
    }

    this.inflightRefresh = this.performRefresh(tokens.refreshToken);
    try {
      return await this.inflightRefresh;
    } finally {
      this.inflightRefresh = null;
    }
  }

  async signOut(): Promise<void> {
    this.scheduler.cancel();
    await this.tokenStore.clear();
    this.tabSync?.broadcastSignOut();
    this.emitter.emit({ type: 'signedOut' });
  }

  on(handler: (event: SessionEvent) => void): () => void {
    return this.emitter.on(handler);
  }

  destroy(): void {
    this.destroyed = true;
    this.scheduler.cancel();
    this.tabSync?.destroy();
    this.emitter.removeAll();
    this.inflightRefresh = null;
  }

  private async performRefresh(refreshToken: string): Promise<AuthTokens> {
    const firstResult = await this.callCognitoRefresh(refreshToken)
      .then((tokens) => ({ ok: true as const, tokens }))
      .catch((error: unknown) => ({ ok: false as const, error }));

    if (firstResult.ok) {
      return firstResult.tokens;
    }

    if (this.isRefreshTokenInvalid(firstResult.error)) {
      this.scheduler.cancel();
      await this.tokenStore.clear();
      this.emitter.emit({ type: 'sessionExpired', reason: 'refreshTokenExpired' });
      throw firstResult.error;
    }

    await this.delay(RETRY_DELAY_MS);

    const retryResult = await this.callCognitoRefresh(refreshToken)
      .then((tokens) => ({ ok: true as const, tokens }))
      .catch((error: unknown) => ({ ok: false as const, error }));

    if (retryResult.ok) {
      return retryResult.tokens;
    }

    this.scheduler.cancel();
    await this.tokenStore.clear();
    this.emitter.emit({ type: 'sessionExpired', reason: 'refreshFailed' });
    throw firstResult.error;
  }

  private async callCognitoRefresh(refreshToken: string): Promise<AuthTokens> {
    const command = new InitiateAuthCommand({
      AuthFlow: 'REFRESH_TOKEN_AUTH',
      ClientId: this.clientId,
      AuthParameters: {
        REFRESH_TOKEN: refreshToken,
      },
    });

    const response = await this.client.send(command);

    if (this.destroyed) {
      throw new Error('SessionManager destroyed');
    }

    const result = response.AuthenticationResult;

    if (!result?.AccessToken || !result.IdToken) {
      throw new Error('Invalid refresh response from Cognito');
    }

    const clockDrift = calculateClockDrift(result.AccessToken);
    const expiresAt = getExpiresAt(result.AccessToken);

    const tokens: AuthTokens = {
      accessToken: result.AccessToken,
      idToken: result.IdToken,
      refreshToken: result.RefreshToken ?? refreshToken,
      expiresAt,
      clockDrift,
    };

    await this.tokenStore.save(tokens);
    this.scheduleRefresh(tokens);
    this.tabSync?.broadcastTokenUpdate(tokens);
    this.emitter.emit({
      type: 'tokenRefreshed',
      tokens: { ...tokens, refreshToken: '[REDACTED]' },
    });

    return tokens;
  }

  private scheduleRefresh(tokens: AuthTokens): void {
    this.scheduler.schedule(tokens, async () => {
      try { await this.forceRefresh(); } catch { /* handled via event emitter */ }
    });
  }

  private handleRemoteTokenUpdate(tokens: AuthTokens): void {
    void this.tokenStore.save(tokens);
    this.scheduleRefresh(tokens);
  }

  private handleRemoteSignOut(): void {
    this.scheduler.cancel();
    void this.tokenStore.clear();
    this.emitter.emit({ type: 'signedOut' });
  }

  private isRefreshTokenInvalid(error: unknown): boolean {
    if (error && typeof error === 'object' && 'name' in error) {
      const name = (error as { name: string }).name;
      return name === 'NotAuthorizedException' || name === 'InvalidGrantException';
    }
    return false;
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

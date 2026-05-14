import type { AuthTokens } from './types.js';

type TabSyncMessage =
  | { type: 'tokenUpdate'; tokens: AuthTokens }
  | { type: 'signOut' };

const MAX_MESSAGE_SIZE = 16384;

function isValidJwt(value: unknown): boolean {
  return typeof value === 'string' && value.split('.').length === 3 && value.length < 8192;
}

function isValidTokenPayload(tokens: unknown): tokens is AuthTokens {
  if (!tokens || typeof tokens !== 'object') return false;
  const t = tokens as Record<string, unknown>;
  return (
    isValidJwt(t.accessToken) &&
    isValidJwt(t.idToken) &&
    typeof t.refreshToken === 'string' &&
    t.refreshToken.length > 0 &&
    t.refreshToken.length < 8192 &&
    typeof t.expiresAt === 'number' &&
    Number.isFinite(t.expiresAt) &&
    typeof t.clockDrift === 'number' &&
    Number.isFinite(t.clockDrift) &&
    Math.abs(t.clockDrift as number) < 600
  );
}

export class TabSync {
  private channel: BroadcastChannel | null = null;
  private onTokenUpdate: ((tokens: AuthTokens) => void) | null = null;
  private onSignOut: (() => void) | null = null;

  constructor(channelName = 'cognito-session-sync') {
    try {
      this.channel = new BroadcastChannel(channelName);
      this.channel.onmessage = (event: MessageEvent) => {
        this.handleMessage(event.data);
      };
    } catch {
      // BroadcastChannel not available (Node.js, older browsers)
    }
  }

  setHandlers(
    onTokenUpdate: (tokens: AuthTokens) => void,
    onSignOut: () => void,
  ): void {
    this.onTokenUpdate = onTokenUpdate;
    this.onSignOut = onSignOut;
  }

  broadcastTokenUpdate(tokens: AuthTokens): void {
    this.channel?.postMessage({ type: 'tokenUpdate', tokens } satisfies TabSyncMessage);
  }

  broadcastSignOut(): void {
    this.channel?.postMessage({ type: 'signOut' } satisfies TabSyncMessage);
  }

  destroy(): void {
    this.channel?.close();
    this.channel = null;
    this.onTokenUpdate = null;
    this.onSignOut = null;
  }

  private handleMessage(data: unknown): void {
    if (!data || typeof data !== 'object' || !('type' in data)) return;

    const raw = JSON.stringify(data);
    if (raw && raw.length > MAX_MESSAGE_SIZE) return;

    const msg = data as TabSyncMessage;
    switch (msg.type) {
      case 'tokenUpdate':
        if (isValidTokenPayload(msg.tokens)) {
          this.onTokenUpdate?.(msg.tokens);
        }
        break;
      case 'signOut':
        this.onSignOut?.();
        break;
    }
  }
}

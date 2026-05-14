import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { TabSync } from '../src/tab-sync.js';
import type { AuthTokens } from '../src/types.js';

const mockTokens: AuthTokens = {
  accessToken: 'header.payload.signature',
  idToken: 'header.payload.signature',
  refreshToken: 'valid-refresh-token',
  expiresAt: 9999999999,
  clockDrift: 0,
};

describe('TabSync', () => {
  let mockPostMessage: ReturnType<typeof vi.fn>;
  let mockClose: ReturnType<typeof vi.fn>;
  let messageHandler: ((event: MessageEvent) => void) | null;

  beforeEach(() => {
    mockPostMessage = vi.fn();
    mockClose = vi.fn();
    messageHandler = null;

    (globalThis as any).BroadcastChannel = vi.fn().mockImplementation(() => ({
      postMessage: mockPostMessage,
      close: mockClose,
      set onmessage(handler: any) {
        messageHandler = handler;
      },
    }));
  });

  afterEach(() => {
    delete (globalThis as any).BroadcastChannel;
  });

  it('creates a BroadcastChannel with the given name', () => {
    new TabSync('test-channel');
    expect(globalThis.BroadcastChannel).toHaveBeenCalledWith('test-channel');
  });

  it('broadcasts token updates', () => {
    const sync = new TabSync();
    sync.broadcastTokenUpdate(mockTokens);
    expect(mockPostMessage).toHaveBeenCalledWith({
      type: 'tokenUpdate',
      tokens: mockTokens,
    });
  });

  it('broadcasts sign-out', () => {
    const sync = new TabSync();
    sync.broadcastSignOut();
    expect(mockPostMessage).toHaveBeenCalledWith({ type: 'signOut' });
  });

  it('calls onTokenUpdate handler when receiving token update message', () => {
    const sync = new TabSync();
    const onTokenUpdate = vi.fn();
    const onSignOut = vi.fn();
    sync.setHandlers(onTokenUpdate, onSignOut);

    messageHandler!({ data: { type: 'tokenUpdate', tokens: mockTokens } } as any);
    expect(onTokenUpdate).toHaveBeenCalledWith(mockTokens);
    expect(onSignOut).not.toHaveBeenCalled();
  });

  it('calls onSignOut handler when receiving sign-out message', () => {
    const sync = new TabSync();
    const onTokenUpdate = vi.fn();
    const onSignOut = vi.fn();
    sync.setHandlers(onTokenUpdate, onSignOut);

    messageHandler!({ data: { type: 'signOut' } } as any);
    expect(onSignOut).toHaveBeenCalled();
    expect(onTokenUpdate).not.toHaveBeenCalled();
  });

  it('closes channel on destroy', () => {
    const sync = new TabSync();
    sync.destroy();
    expect(mockClose).toHaveBeenCalled();
  });

  it('gracefully handles missing BroadcastChannel', () => {
    delete (globalThis as any).BroadcastChannel;
    const sync = new TabSync();
    // Should not throw
    sync.broadcastTokenUpdate(mockTokens);
    sync.broadcastSignOut();
    sync.destroy();
  });
});

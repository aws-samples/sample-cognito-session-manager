import { describe, it, expect, vi, afterEach } from 'vitest';
import { RefreshScheduler } from '../src/refresh-scheduler.js';
import type { AuthTokens } from '../src/types.js';

function makeTokens(expiresInSeconds: number): AuthTokens {
  return {
    accessToken: 'access',
    idToken: 'id',
    refreshToken: 'refresh',
    expiresAt: Math.floor(Date.now() / 1000) + expiresInSeconds,
    clockDrift: 0,
  };
}

describe('RefreshScheduler', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('calls refresh callback at the scheduled time', () => {
    vi.useFakeTimers();
    const scheduler = new RefreshScheduler(60);
    const callback = vi.fn().mockResolvedValue(undefined);

    scheduler.schedule(makeTokens(120), callback);

    // Should fire at expiresAt - 60s = 60s from now
    vi.advanceTimersByTime(59_000);
    expect(callback).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1_000);
    expect(callback).toHaveBeenCalledOnce();

    scheduler.cancel();
  });

  it('fires immediately if token is already within buffer', () => {
    vi.useFakeTimers();
    const scheduler = new RefreshScheduler(60);
    const callback = vi.fn().mockResolvedValue(undefined);

    scheduler.schedule(makeTokens(30), callback);

    vi.advanceTimersByTime(0);
    expect(callback).toHaveBeenCalledOnce();

    scheduler.cancel();
  });

  it('cancels pending refresh', () => {
    vi.useFakeTimers();
    const scheduler = new RefreshScheduler(60);
    const callback = vi.fn().mockResolvedValue(undefined);

    scheduler.schedule(makeTokens(120), callback);
    scheduler.cancel();

    vi.advanceTimersByTime(120_000);
    expect(callback).not.toHaveBeenCalled();
  });

  it('replaces existing schedule on re-schedule', () => {
    vi.useFakeTimers();
    const scheduler = new RefreshScheduler(60);
    const callback1 = vi.fn().mockResolvedValue(undefined);
    const callback2 = vi.fn().mockResolvedValue(undefined);

    scheduler.schedule(makeTokens(120), callback1);
    scheduler.schedule(makeTokens(300), callback2);

    vi.advanceTimersByTime(120_000);
    expect(callback1).not.toHaveBeenCalled();

    vi.advanceTimersByTime(120_000);
    expect(callback2).toHaveBeenCalledOnce();

    scheduler.cancel();
  });

  it('reports scheduled state correctly', () => {
    vi.useFakeTimers();
    const scheduler = new RefreshScheduler(60);

    expect(scheduler.isScheduled()).toBe(false);

    scheduler.schedule(makeTokens(120), vi.fn().mockResolvedValue(undefined));
    expect(scheduler.isScheduled()).toBe(true);

    scheduler.cancel();
    expect(scheduler.isScheduled()).toBe(false);
  });
});

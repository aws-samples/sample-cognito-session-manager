import type { AuthTokens } from './types.js';
import { getAdjustedTime } from './clock-drift.js';

export class RefreshScheduler {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private refreshCallback: (() => Promise<void>) | null = null;
  private bufferSeconds: number;

  constructor(bufferSeconds: number) {
    this.bufferSeconds = bufferSeconds;
  }

  schedule(tokens: AuthTokens, onRefresh: () => Promise<void>): void {
    this.cancel();
    this.refreshCallback = onRefresh;

    const adjustedNow = getAdjustedTime(tokens.clockDrift);
    const refreshAt = tokens.expiresAt - this.bufferSeconds;
    const delayMs = Math.max(0, (refreshAt - adjustedNow) * 1000);

    this.timer = setTimeout(() => {
      this.refreshCallback?.();
    }, delayMs);
  }

  cancel(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.refreshCallback = null;
  }

  isScheduled(): boolean {
    return this.timer !== null;
  }
}

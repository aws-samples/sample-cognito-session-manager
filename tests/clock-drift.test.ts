import { describe, it, expect, vi, afterEach } from 'vitest';
import { calculateClockDrift, decodeTokenPayload, getExpiresAt, getAdjustedTime, isTokenExpired } from '../src/clock-drift.js';

function makeJwt(payload: Record<string, unknown>): string {
  const header = btoa(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const body = btoa(JSON.stringify(payload));
  return `${header}.${body}.signature`;
}

describe('clock-drift', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  describe('decodeTokenPayload', () => {
    it('decodes a valid JWT payload', () => {
      const token = makeJwt({ sub: '123', iat: 1000, exp: 4600 });
      const payload = decodeTokenPayload(token);
      expect(payload).toEqual({ sub: '123', iat: 1000, exp: 4600 });
    });

    it('returns null for invalid tokens', () => {
      expect(decodeTokenPayload('')).toBeNull();
      expect(decodeTokenPayload('not.a.jwt')).toBeNull();
      expect(decodeTokenPayload('x')).toBeNull();
    });
  });

  describe('calculateClockDrift', () => {
    it('returns 0 when token has no iat claim', () => {
      const token = makeJwt({ sub: '123', exp: 9999 });
      expect(calculateClockDrift(token)).toBe(0);
    });

    it('calculates drift when local clock is ahead', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2024-01-01T00:01:00Z'));
      const iat = Math.floor(new Date('2024-01-01T00:00:00Z').getTime() / 1000);
      const token = makeJwt({ iat, exp: iat + 3600 });
      expect(calculateClockDrift(token)).toBe(60);
    });

    it('calculates negative drift when local clock is behind', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2024-01-01T00:00:00Z'));
      const iat = Math.floor(new Date('2024-01-01T00:01:00Z').getTime() / 1000);
      const token = makeJwt({ iat, exp: iat + 3600 });
      expect(calculateClockDrift(token)).toBe(-60);
    });

    it('returns 0 for malformed token', () => {
      expect(calculateClockDrift('garbage')).toBe(0);
    });
  });

  describe('getExpiresAt', () => {
    it('extracts exp from token', () => {
      const token = makeJwt({ exp: 1704070800 });
      expect(getExpiresAt(token)).toBe(1704070800);
    });

    it('falls back to now + 3600 for missing exp', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2024-01-01T00:00:00Z'));
      const token = makeJwt({ sub: '123' });
      const now = Math.floor(Date.now() / 1000);
      expect(getExpiresAt(token)).toBe(now + 3600);
    });
  });

  describe('getAdjustedTime', () => {
    it('returns current time when drift is 0', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2024-01-01T00:00:00Z'));
      const now = Math.floor(Date.now() / 1000);
      expect(getAdjustedTime(0)).toBe(now);
    });

    it('subtracts positive drift', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2024-01-01T00:01:00Z'));
      const expected = Math.floor(new Date('2024-01-01T00:00:00Z').getTime() / 1000);
      expect(getAdjustedTime(60)).toBe(expected);
    });
  });

  describe('isTokenExpired', () => {
    it('returns false when token is fresh', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2024-01-01T00:00:00Z'));
      const expiresAt = Math.floor(Date.now() / 1000) + 3600;
      expect(isTokenExpired(expiresAt, 0, 60)).toBe(false);
    });

    it('returns true when token is within buffer', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2024-01-01T00:59:30Z'));
      const expiresAt = Math.floor(new Date('2024-01-01T01:00:00Z').getTime() / 1000);
      expect(isTokenExpired(expiresAt, 0, 60)).toBe(true);
    });

    it('returns true when token is expired', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2024-01-01T01:01:00Z'));
      const expiresAt = Math.floor(new Date('2024-01-01T01:00:00Z').getTime() / 1000);
      expect(isTokenExpired(expiresAt, 0, 60)).toBe(true);
    });

    it('accounts for clock drift', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2024-01-01T01:00:30Z'));
      const expiresAt = Math.floor(new Date('2024-01-01T01:00:00Z').getTime() / 1000);
      // Clock is 60s ahead, adjusted time is 00:59:30, so NOT expired with 0 buffer
      expect(isTokenExpired(expiresAt, 60, 0)).toBe(false);
    });
  });
});

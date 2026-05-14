const MAX_DRIFT_SECONDS = 300;

export function decodeTokenPayload(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split('.');
    const payload = parts[1];
    if (!payload) return null;
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function calculateClockDrift(accessToken: string): number {
  const payload = decodeTokenPayload(accessToken);
  if (payload && typeof payload.iat === 'number') {
    const now = Math.floor(Date.now() / 1000);
    const drift = now - payload.iat;
    if (Math.abs(drift) > MAX_DRIFT_SECONDS) return 0;
    return drift;
  }
  return 0;
}

export function getExpiresAt(accessToken: string): number {
  const payload = decodeTokenPayload(accessToken);
  if (payload && typeof payload.exp === 'number') {
    return payload.exp;
  }
  return Math.floor(Date.now() / 1000) + 3600;
}

export function getAdjustedTime(clockDrift: number): number {
  return Math.floor(Date.now() / 1000) - clockDrift;
}

export function isTokenExpired(expiresAt: number, clockDrift: number, bufferSeconds: number): boolean {
  const adjustedNow = getAdjustedTime(clockDrift);
  return adjustedNow >= expiresAt - bufferSeconds;
}

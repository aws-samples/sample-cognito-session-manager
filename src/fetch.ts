import type { SessionManager } from './session-manager.js';
import type { AuthFetchOptions } from './types.js';

function defaultSameOriginFilter(url: string): boolean {
  try {
    if (typeof globalThis.location === 'undefined') return true;
    const requestOrigin = new URL(url, globalThis.location.origin).origin;
    return requestOrigin === globalThis.location.origin;
  } catch {
    return false;
  }
}

export function createAuthFetch(
  sessionManager: SessionManager,
  options: AuthFetchOptions = {},
): typeof fetch {
  const {
    shouldAttachToken = defaultSameOriginFilter,
    headerName = 'Authorization',
    headerValue = (token: string) => `Bearer ${token}`,
    retryOnUnauthorized = true,
  } = options;

  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;

    if (!shouldAttachToken(url, init)) {
      return fetch(input, init);
    }

    const token = await sessionManager.getAccessToken();
    const headers = new Headers(init?.headers);
    headers.set(headerName, headerValue(token));

    const response = await fetch(input, { ...init, headers });

    if (response.status === 401 && retryOnUnauthorized) {
      const newToken = await sessionManager.forceRefresh()
        .then((tokens) => tokens.accessToken)
        .catch(() => null);

      if (newToken) {
        headers.set(headerName, headerValue(newToken));
        return fetch(input, { ...init, headers });
      }
    }

    return response;
  };
}

import type { CognitoIdentityProviderClient } from '@aws-sdk/client-cognito-identity-provider';

export interface StorageAdapter {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export interface AuthTokens {
  accessToken: string;
  idToken: string;
  refreshToken: string;
  expiresAt: number;
  clockDrift: number;
}

export type SessionEvent =
  | { type: 'signedIn'; tokens: AuthTokens }
  | { type: 'tokenRefreshed'; tokens: AuthTokens }
  | { type: 'signedOut' }
  | { type: 'sessionExpired'; reason: 'refreshFailed' | 'refreshTokenExpired' }
  | { type: 'error'; error: Error };

export interface SessionManagerConfig {
  region: string;
  clientId: string;
  userPoolId?: string;
  storage?: StorageAdapter;
  refreshBufferSeconds?: number;
  enableTabSync?: boolean;
  cognitoClient?: CognitoIdentityProviderClient;
}

export interface AuthFetchOptions {
  shouldAttachToken?: (url: string, init?: RequestInit) => boolean;
  headerName?: string;
  headerValue?: (token: string) => string;
  retryOnUnauthorized?: boolean;
}

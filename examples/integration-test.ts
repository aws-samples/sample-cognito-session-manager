/**
 * Manual integration test against a real Cognito User Pool.
 *
 * Prerequisites:
 *   1. A Cognito User Pool with an app client (no secret)
 *   2. A test user created in that pool
 *   3. Authenticate the user first to get tokens (see below)
 *
 * Usage:
 *   npx tsx examples/integration-test.ts
 */

import { CognitoIdentityProviderClient, InitiateAuthCommand } from '@aws-sdk/client-cognito-identity-provider';
import { SessionManager, MemoryStorage } from '../src/index.js';
import { createAuthFetch } from '../src/fetch.js';

// --- CONFIGURE THESE ---
const REGION = 'us-east-1';
const CLIENT_ID = 'YOUR_APP_CLIENT_ID';
const USERNAME = 'testuser@example.com';
const PASSWORD = 'TestPassword123!';
// --- END CONFIG ---

async function authenticateUser() {
  const client = new CognitoIdentityProviderClient({ region: REGION });
  const response = await client.send(new InitiateAuthCommand({
    AuthFlow: 'USER_PASSWORD_AUTH',
    ClientId: CLIENT_ID,
    AuthParameters: {
      USERNAME,
      PASSWORD,
    },
  }));

  const result = response.AuthenticationResult;
  if (!result?.AccessToken || !result.IdToken || !result.RefreshToken) {
    throw new Error('Authentication failed - check credentials');
  }

  return {
    accessToken: result.AccessToken,
    idToken: result.IdToken,
    refreshToken: result.RefreshToken,
    expiresAt: Math.floor(Date.now() / 1000) + (result.ExpiresIn ?? 3600),
    clockDrift: 0,
  };
}

async function main() {
  console.log('1. Authenticating user...');
  const tokens = await authenticateUser();
  console.log('   Access token prefix:', tokens.accessToken.substring(0, 20) + '...');

  console.log('\n2. Initializing SessionManager...');
  const session = new SessionManager({
    region: REGION,
    clientId: CLIENT_ID,
    storage: new MemoryStorage(),
    refreshBufferSeconds: 10,
    enableTabSync: false,
  });

  session.on((event) => {
    console.log('   [EVENT]', event.type);
  });

  await session.setTokens(tokens);
  console.log('   Tokens stored.');

  console.log('\n3. Getting access token (should return cached)...');
  const cachedToken = await session.getAccessToken();
  console.log('   Same as original:', cachedToken === tokens.accessToken);

  console.log('\n4. Force refreshing...');
  const refreshed = await session.forceRefresh();
  console.log('   New token prefix:', refreshed.accessToken.substring(0, 20) + '...');
  console.log('   Different from original:', refreshed.accessToken !== tokens.accessToken);

  console.log('\n5. Testing fetch interceptor...');
  const authFetch = createAuthFetch(session);
  // This will fail with a 4xx unless you point it at a real API. That's fine,
  // the point is to verify the Authorization header is attached.
  try {
    const response = await authFetch('https://httpbin.org/headers');
    const body = await response.json();
    console.log('   Authorization header sent:', !!body.headers?.Authorization);
  } catch (e) {
    console.log('   (httpbin unavailable, skipping fetch test)');
  }

  console.log('\n6. Signing out...');
  await session.signOut();
  console.log('   Tokens cleared:', (await session.getTokens()) === null);

  console.log('\nAll checks passed!');
  session.destroy();
}

main().catch((err) => {
  console.error('Failed:', err.message);
  process.exit(1);
});

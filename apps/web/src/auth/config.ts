// Cognito hosted-UI configuration (ADR 0005). Every value here is public: the
// domain and client id ship to any browser that starts a sign-in, which is why
// the client is registered as a public client using PKCE rather than holding a
// secret it could not keep.
//
// Overridable via Vite env vars so a fork or a second environment doesn't need
// a code change; the defaults are this project's deployed pool.
const env = import.meta.env;

export const authConfig = {
  domain:
    (env.VITE_COGNITO_DOMAIN as string | undefined) ??
    'https://jeopardy-auth.auth.us-east-1.amazoncognito.com',
  clientId: (env.VITE_COGNITO_CLIENT_ID as string | undefined) ?? '6ovqeak37espujk3vm4c0jb6pd',
  scopes: ['openid', 'email', 'profile'],
} as const;

/** Must exactly match a callback URL registered on the app client. */
export function redirectUri(): string {
  return `${window.location.origin}/auth/callback`;
}

export function logoutUri(): string {
  return `${window.location.origin}/`;
}

export function authorizeUrl(challenge: string, state: string): string {
  const params = new URLSearchParams({
    client_id: authConfig.clientId,
    response_type: 'code',
    scope: authConfig.scopes.join(' '),
    redirect_uri: redirectUri(),
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state,
  });
  return `${authConfig.domain}/oauth2/authorize?${params}`;
}

export function logoutUrl(): string {
  const params = new URLSearchParams({
    client_id: authConfig.clientId,
    logout_uri: logoutUri(),
  });
  return `${authConfig.domain}/logout?${params}`;
}

export const tokenEndpoint = `${authConfig.domain}/oauth2/token`;

// PKCE (RFC 7636). A browser can't keep a secret, so the authorization code is
// bound to a one-time verifier this client generates: an attacker who
// intercepts the code can't redeem it without the verifier, which never leaves
// this origin.

const VERIFIER_KEY = 'jeopardy.auth.verifier';
const STATE_KEY = 'jeopardy.auth.state';

function base64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** A high-entropy random string, 43-128 chars per the spec. */
export function createVerifier(): string {
  return base64Url(crypto.getRandomValues(new Uint8Array(64)));
}

/** S256 challenge. Never send the plain verifier — that defeats the point. */
export async function challengeFor(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64Url(new Uint8Array(digest));
}

/**
 * The verifier and state live in sessionStorage: they are single-use, scoped to
 * the tab that started the sign-in, and cleared the moment the code is
 * exchanged. A leftover verifier is a replay opportunity, so `take` removes as
 * it reads.
 */
export function rememberHandshake(verifier: string, state: string): void {
  sessionStorage.setItem(VERIFIER_KEY, verifier);
  sessionStorage.setItem(STATE_KEY, state);
}

export function takeHandshake(): { verifier: string | null; state: string | null } {
  const verifier = sessionStorage.getItem(VERIFIER_KEY);
  const state = sessionStorage.getItem(STATE_KEY);
  sessionStorage.removeItem(VERIFIER_KEY);
  sessionStorage.removeItem(STATE_KEY);
  return { verifier, state };
}

export function createState(): string {
  return base64Url(crypto.getRandomValues(new Uint8Array(16)));
}

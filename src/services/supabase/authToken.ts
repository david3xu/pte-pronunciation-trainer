/**
 * Access token helpers for calls to the app's own paid API routes.
 *
 * The server rejects audio and AI requests that do not carry a valid Supabase
 * access token, so every client caller attaches one through getAuthHeaders().
 *
 * The cached copy exists for the one caller that cannot await: direct audio
 * playback on iOS has to assign the audio URL synchronously inside the user's
 * tap, so it reads getCachedAccessToken() and passes the token in the query.
 */

import { supabase } from './supabaseClient';

let cachedAccessToken: string | null = null;

supabase.auth.onAuthStateChange((_event, session) => {
  cachedAccessToken = session?.access_token ?? null;
});

/** Last known access token, or null when signed out. Never awaits. */
export function getCachedAccessToken(): string | null {
  return cachedAccessToken;
}

/**
 * Current access token. getSession() refreshes an expired token, so this is the
 * value to send when the caller can await.
 */
export async function getAccessToken(): Promise<string | null> {
  try {
    const { data } = await supabase.auth.getSession();
    cachedAccessToken = data.session?.access_token ?? null;
  } catch {
    // Keep the cached value: a transient storage error should not drop a token
    // the server would still accept.
  }
  return cachedAccessToken;
}

/** Authorization header for the app's API routes, or an empty object. */
export async function getAuthHeaders(): Promise<Record<string, string>> {
  const token = await getAccessToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

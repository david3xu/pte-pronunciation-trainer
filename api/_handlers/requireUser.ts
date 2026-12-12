/**
 * Sign-in check for the paid API routes (Azure Speech and Gemini).
 *
 * The browser sends the Supabase access token as `Authorization: Bearer <token>`.
 * Direct audio playback cannot set a header, so a GET may carry the token as the
 * `access_token` query parameter instead.
 *
 * The token is verified by asking Supabase Auth who it belongs to, which also
 * catches revoked sessions. Verified tokens are remembered briefly so a burst of
 * audio requests does not cost one Supabase round trip each.
 *
 * Fails closed: when Supabase is not configured on the server, every request is
 * refused, because an open route spends money for anyone who finds the URL.
 *
 * Platform neutral, so the Vercel entry points and the App Service host can both
 * use it.
 */

export interface AuthenticatedUser {
  readonly id: string;
  readonly email: string | null;
}

export type RequireUserResult =
  | { readonly ok: true; readonly user: AuthenticatedUser }
  | { readonly ok: false; readonly status: 401 | 503; readonly error: string };

type HeaderBag = Readonly<Record<string, string | string[] | undefined>>;

export const ACCESS_TOKEN_QUERY_PARAM = 'access_token';

const CACHE_TTL_MS = 60_000;
const CACHE_MAX_ENTRIES = 500;
const VERIFY_TIMEOUT_MS = 5_000;

const verifiedTokens = new Map<string, { user: AuthenticatedUser; expiresAt: number }>();

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** Read the bearer token from the headers, or from the query as a fallback. */
export function extractAccessToken(headers: HeaderBag, query: HeaderBag = {}): string | null {
  const authorization = first(headers['authorization'] ?? headers['Authorization']);
  if (authorization) {
    const match = /^Bearer\s+(.+)$/i.exec(authorization.trim());
    if (match?.[1]) {
      return match[1].trim();
    }
  }
  const fromQuery = first(query[ACCESS_TOKEN_QUERY_PARAM]);
  return fromQuery && fromQuery.trim() ? fromQuery.trim() : null;
}

interface SupabaseAuthConfig {
  readonly url: string;
  readonly apiKey: string;
}

/** Server-side Supabase URL and public key; the VITE_ names are accepted too. */
export function getSupabaseAuthConfig(env: NodeJS.ProcessEnv = process.env): SupabaseAuthConfig | null {
  const url = env['SUPABASE_URL'] || env['VITE_SUPABASE_URL'];
  const apiKey =
    env['SUPABASE_PUBLISHABLE_KEY'] ||
    env['VITE_SUPABASE_PUBLISHABLE_KEY'] ||
    env['SUPABASE_ANON_KEY'] ||
    env['VITE_SUPABASE_ANON_KEY'];
  return url && apiKey ? { url: url.replace(/\/+$/, ''), apiKey } : null;
}

export interface RequireUserOptions {
  readonly env?: NodeJS.ProcessEnv;
  readonly fetchImpl?: typeof fetch;
  readonly now?: () => number;
}

/**
 * Resolve the signed-in user for a request, or say why the request is refused.
 */
export async function requireUser(
  headers: HeaderBag,
  query: HeaderBag = {},
  options: RequireUserOptions = {},
): Promise<RequireUserResult> {
  const config = getSupabaseAuthConfig(options.env);
  if (!config) {
    console.error('Auth check failed: SUPABASE_URL and a Supabase publishable key are not set');
    return { ok: false, status: 503, error: 'Authentication is not configured' };
  }

  const token = extractAccessToken(headers, query);
  if (!token) {
    return { ok: false, status: 401, error: 'Sign in required' };
  }

  const now = options.now ?? Date.now;
  const cached = verifiedTokens.get(token);
  if (cached && cached.expiresAt > now()) {
    return { ok: true, user: cached.user };
  }
  verifiedTokens.delete(token);

  const fetchImpl = options.fetchImpl ?? fetch;
  try {
    const response = await fetchImpl(`${config.url}/auth/v1/user`, {
      headers: { apikey: config.apiKey, Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS),
    });
    if (!response.ok) {
      return { ok: false, status: 401, error: 'Sign in required' };
    }
    const body = (await response.json()) as { id?: unknown; email?: unknown };
    if (typeof body.id !== 'string' || body.id.length === 0) {
      return { ok: false, status: 401, error: 'Sign in required' };
    }
    const user: AuthenticatedUser = {
      id: body.id,
      email: typeof body.email === 'string' ? body.email : null,
    };
    if (verifiedTokens.size >= CACHE_MAX_ENTRIES) {
      verifiedTokens.clear();
    }
    verifiedTokens.set(token, { user, expiresAt: now() + CACHE_TTL_MS });
    return { ok: true, user };
  } catch (error) {
    console.error('Auth check failed:', error instanceof Error ? error.message : String(error));
    return { ok: false, status: 503, error: 'Authentication is temporarily unavailable' };
  }
}

/** Test hook: forget every verified token. */
export function clearVerifiedTokenCache(): void {
  verifiedTokens.clear();
}

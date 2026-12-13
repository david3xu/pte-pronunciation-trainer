/**
 * Supabase Client Configuration
 *
 * Type-safe Supabase client for authentication and database operations
 * Configured with project credentials from environment variables
 */

import { createClient, type Session, SupabaseClient } from '@supabase/supabase-js';

/**
 * Supabase configuration
 * Reads from environment variables (Vercel runtime)
 * Falls back to empty strings if not configured (app will work without auth)
 */
const getEnvVar = (key: string): string => {
  // Client bundle only: Vite exposes VITE_ env vars via import.meta.env. An empty
  // string means unconfigured, and the app degrades to guest mode without auth.
  if (typeof import.meta !== 'undefined' && import.meta.env) {
    return (import.meta.env as any)[key] || '';
  }
  return '';
};

const supabaseUrl = getEnvVar('VITE_SUPABASE_URL');
// Prefer the publishable browser key (sb_publishable_...); the legacy anon JWT
// is still accepted so existing environments keep working.
const supabaseAnonKey =
  getEnvVar('VITE_SUPABASE_PUBLISHABLE_KEY') || getEnvVar('VITE_SUPABASE_ANON_KEY');

/** True when the browser bundle was built with Supabase credentials. */
export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

// Create a dummy client if configuration is missing
let supabaseInstance: SupabaseClient | null = null;

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn(`
⚠️ Supabase configuration missing - running in guest mode

Authentication features will be disabled.
To enable auth, set these environment variables in Vercel:
- VITE_SUPABASE_URL: Your Supabase project URL
- VITE_SUPABASE_PUBLISHABLE_KEY: Your Supabase publishable key
  (legacy VITE_SUPABASE_ANON_KEY is also accepted)
  `.trim());

  // Create a placeholder object that won't crash the app
  supabaseInstance = {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      getUser: async () => ({ data: { user: null }, error: null }),
      signOut: async () => ({ error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
    // Mock database operations for guest mode
    from: (_table: string) => ({
      select: () => ({ data: [], error: null }),
      insert: () => ({ data: null, error: null }),
      update: () => ({ data: null, error: null }),
      delete: () => ({ data: null, error: null }),
      upsert: () => ({ data: null, error: null }),
    }),
  } as any;
} else {
  // Real Supabase client with valid configuration
  supabaseInstance = createClient(
    supabaseUrl,
    supabaseAnonKey,
    {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
        storage: typeof window !== 'undefined' ? window.localStorage : undefined,
      },
    }
  );
}

/**
 * Supabase client instance
 */
export const supabase: SupabaseClient = supabaseInstance as SupabaseClient;

/**
 * Export singleton instance
 */
export default supabase;

/**
 * The session Supabase keeps in localStorage, read directly without any
 * network call. Used to stay signed in offline: when the access token has
 * expired and there is no internet to refresh it, getSession() reports no
 * session even though this stored copy (and its refresh token) is intact.
 */
export function readStoredSession(): Session | null {
  if (!isSupabaseConfigured || typeof window === 'undefined') return null;
  try {
    // supabase-js's default storage key: sb-<project ref>-auth-token
    const projectRef = new URL(supabaseUrl).hostname.split('.')[0];
    const raw = window.localStorage.getItem(`sb-${projectRef}-auth-token`);
    if (!raw) return null;
    const session = JSON.parse(raw) as Partial<Session>;
    if (!session?.refresh_token || !session.user?.id) return null;
    return session as Session;
  } catch {
    return null;
  }
}

/**
 * Helper function to check if user is authenticated
 */
export async function isAuthenticated(): Promise<boolean> {
  const { data: { session } } = await supabase.auth.getSession();
  return !!session;
}

/**
 * Helper function to get current user
 */
export async function getCurrentUser() {
  const { data: { user } } = await supabase.auth.getUser();
  return user;
}

/**
 * Helper function to sign out
 */
export async function signOut() {
  const { error } = await supabase.auth.signOut();
  if (error) {
    console.error('Sign out error:', error);
    throw error;
  }
}

/**
 * Global type declarations
 */
declare global {
  interface Window {
    supabase: SupabaseClient;
  }
}

// Expose as global reference for browser compatibility
if (typeof window !== 'undefined') {
  (window as any).supabase = supabase;
}

/**
 * Database type exports for reference
 * These can be generated using: npx supabase gen types typescript --local
 */
export type Database = any; // Simplified for now - can be generated later

import { Flex, Text, Theme } from '@radix-ui/themes';
import React, { useEffect, useState } from 'react';
import { isSupabaseConfigured } from '../../services/supabase/supabaseClient';
import { useAuth } from '../../stores';
import { SignInForm } from './SignInForm';

interface AuthGateProps {
  children: React.ReactNode;
}

/**
 * The app requires a signed-in user: the audio and AI routes it depends on
 * reject anonymous requests, so there is no guest mode to fall back to.
 *
 * A local dev build without Supabase credentials passes straight through, so
 * `pnpm run dev` and the Playwright suite keep working without an account.
 */
export const AuthGate: React.FC<AuthGateProps> = ({ children }) => {
  const auth = useAuth();
  const initialize = auth.initialize;
  const [checked, setChecked] = useState(false);
  const bypass = !isSupabaseConfigured && import.meta.env.DEV;

  useEffect(() => {
    if (bypass || !isSupabaseConfigured) {
      return;
    }
    let cancelled = false;
    void initialize().finally(() => {
      if (!cancelled) {
        setChecked(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [bypass, initialize]);

  if (bypass || (checked && auth.isAuthenticated)) {
    return <>{children}</>;
  }

  return (
    <Theme appearance="dark" accentColor="indigo" grayColor="slate" radius="medium">
      <Flex
        align="center"
        justify="center"
        p="4"
        className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900"
      >
        {!isSupabaseConfigured ? (
          <Text color="red" role="alert">
            Sign-in is not configured for this deployment.
          </Text>
        ) : !checked ? (
          <Text color="gray">Loading…</Text>
        ) : (
          <SignInForm />
        )}
      </Flex>
    </Theme>
  );
};

export default AuthGate;

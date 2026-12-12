import { Button, Card, Flex, Heading, Text, TextField } from '@radix-ui/themes';
import React, { useState } from 'react';
import { useAuth } from '../../stores';

/**
 * Email and password sign-in. Accounts are invite-only: they are created in the
 * Supabase dashboard, so there is no sign-up or password reset here.
 */
export const SignInForm: React.FC = () => {
  const auth = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    setSubmitting(true);
    setError(null);
    const result = await auth.signIn(email.trim(), password);
    setSubmitting(false);
    if (!result.success) {
      setError(result.error ?? 'Sign in failed.');
    }
  };

  return (
    <Card size="3" style={{ width: '100%', maxWidth: 380 }}>
      <form onSubmit={handleSubmit} aria-label="Sign in">
        <Flex direction="column" gap="4">
          <Flex direction="column" gap="1">
            <Heading size="5">🎯 PTE Pronunciation</Heading>
            <Text size="2" color="gray">Sign in to continue.</Text>
          </Flex>

          <label>
            <Text as="div" size="2" weight="medium" mb="1">Email</Text>
            <TextField.Root
              type="email"
              autoComplete="email"
              inputMode="email"
              autoCapitalize="none"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={submitting}
            />
          </label>

          <label>
            <Text as="div" size="2" weight="medium" mb="1">Password</Text>
            <TextField.Root
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={submitting}
            />
          </label>

          {error && (
            <Text size="2" color="red" role="alert">{error}</Text>
          )}

          <Button type="submit" size="3" disabled={submitting}>
            {submitting ? 'Signing in…' : 'Sign in'}
          </Button>
        </Flex>
      </form>
    </Card>
  );
};

export default SignInForm;

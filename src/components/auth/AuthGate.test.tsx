import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const authState = {
  isAuthenticated: false,
  initialize: vi.fn(async () => {}),
  signIn: vi.fn(),
};

vi.mock('../../stores', () => ({
  useAuth: () => authState,
}));

let configured = true;
vi.mock('../../services/supabase/supabaseClient', () => ({
  get isSupabaseConfigured() {
    return configured;
  },
}));

import { AuthGate } from './AuthGate';

describe('AuthGate', () => {
  beforeEach(() => {
    configured = true;
    authState.isAuthenticated = false;
    authState.initialize.mockClear();
  });

  it('shows the sign-in form when nobody is signed in', async () => {
    render(<AuthGate><div>app content</div></AuthGate>);

    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.queryByText('app content')).not.toBeInTheDocument();
    expect(authState.initialize).toHaveBeenCalledTimes(1);
  });

  it('renders the app once the session is restored', async () => {
    authState.isAuthenticated = true;
    render(<AuthGate><div>app content</div></AuthGate>);

    await waitFor(() => expect(screen.getByText('app content')).toBeInTheDocument());
  });

  it('lets a local dev build without Supabase credentials straight through', () => {
    configured = false;
    render(<AuthGate><div>app content</div></AuthGate>);

    // Vitest runs with import.meta.env.DEV true.
    expect(screen.getByText('app content')).toBeInTheDocument();
    expect(authState.initialize).not.toHaveBeenCalled();
  });
});

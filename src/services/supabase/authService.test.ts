import { AuthApiError, AuthRetryableFetchError } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  readStoredSession: vi.fn(),
}));

vi.mock('./supabaseClient', () => ({
  supabase: { auth: { getSession: mocks.getSession } },
  readStoredSession: mocks.readStoredSession,
}));

import { authService } from './authService';

const storedSession = { access_token: 'old', refresh_token: 'r', user: { id: 'user-1' } };

describe('authService.restoreSession', () => {
  beforeEach(() => {
    mocks.getSession.mockReset();
    mocks.readStoredSession.mockReset().mockReturnValue(storedSession);
  });

  it('returns the live session when Supabase has one', async () => {
    const live = { access_token: 'fresh', user: { id: 'user-1' } };
    mocks.getSession.mockResolvedValue({ data: { session: live }, error: null });
    await expect(authService.restoreSession()).resolves.toBe(live);
    expect(mocks.readStoredSession).not.toHaveBeenCalled();
  });

  it('keeps the stored session when the refresh fails for lack of internet', async () => {
    mocks.getSession.mockResolvedValue({
      data: { session: null },
      error: new AuthRetryableFetchError('Failed to fetch', 0),
    });
    await expect(authService.restoreSession()).resolves.toBe(storedSession);
  });

  it('keeps the stored session when getSession throws offline', async () => {
    mocks.getSession.mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(authService.restoreSession()).resolves.toBe(storedSession);
  });

  it('signs out when the server rejects the session', async () => {
    mocks.getSession.mockResolvedValue({
      data: { session: null },
      error: new AuthApiError('Invalid Refresh Token', 400, 'refresh_token_not_found'),
    });
    await expect(authService.restoreSession()).resolves.toBeNull();
  });

  it('is signed out when nothing is stored', async () => {
    mocks.getSession.mockResolvedValue({ data: { session: null }, error: null });
    await expect(authService.restoreSession()).resolves.toBeNull();
  });
});

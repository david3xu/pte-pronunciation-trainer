import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearVerifiedTokenCache, extractAccessToken, requireUser } from './requireUser';

const ENV = {
  SUPABASE_URL: 'https://example.supabase.co/',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
} as NodeJS.ProcessEnv;

function userResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

afterEach(() => {
  clearVerifiedTokenCache();
});

describe('extractAccessToken', () => {
  it('reads a bearer header', () => {
    expect(extractAccessToken({ authorization: 'Bearer abc.def' })).toBe('abc.def');
  });

  it('falls back to the access_token query parameter', () => {
    expect(extractAccessToken({}, { access_token: 'qtoken' })).toBe('qtoken');
  });

  it('returns null when neither is present', () => {
    expect(extractAccessToken({ authorization: 'Basic xyz' }, {})).toBeNull();
  });
});

describe('requireUser', () => {
  it('fails closed with 503 when Supabase is not configured', async () => {
    const fetchImpl = vi.fn();
    const result = await requireUser({ authorization: 'Bearer t' }, {}, { env: {}, fetchImpl });
    expect(result).toEqual({ ok: false, status: 503, error: 'Authentication is not configured' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('refuses a request without a token', async () => {
    const fetchImpl = vi.fn();
    const result = await requireUser({}, {}, { env: ENV, fetchImpl });
    expect(result).toMatchObject({ ok: false, status: 401 });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('accepts a token Supabase recognises and sends the key and token', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(userResponse(200, { id: 'user-1', email: 'a@b.c' }));
    const result = await requireUser({ authorization: 'Bearer good' }, {}, { env: ENV, fetchImpl });

    expect(result).toEqual({ ok: true, user: { id: 'user-1', email: 'a@b.c' } });
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://example.supabase.co/auth/v1/user');
    expect(init.headers).toMatchObject({ apikey: 'sb_publishable_test', Authorization: 'Bearer good' });
  });

  it('refuses a token Supabase rejects', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(userResponse(401, { msg: 'invalid JWT' }));
    const result = await requireUser({ authorization: 'Bearer bad' }, {}, { env: ENV, fetchImpl });
    expect(result).toMatchObject({ ok: false, status: 401 });
  });

  it('caches a verified token for a minute', async () => {
    let clock = 1_000;
    const fetchImpl = vi.fn().mockResolvedValue(userResponse(200, { id: 'user-1' }));
    const options = { env: ENV, fetchImpl, now: () => clock };

    await requireUser({ authorization: 'Bearer good' }, {}, options);
    await requireUser({ authorization: 'Bearer good' }, {}, options);
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    clock += 61_000;
    await requireUser({ authorization: 'Bearer good' }, {}, options);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('answers 503 when Supabase cannot be reached', async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new Error('network down'));
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const result = await requireUser({ authorization: 'Bearer t' }, {}, { env: ENV, fetchImpl });
    expect(result).toMatchObject({ ok: false, status: 503 });
    errorSpy.mockRestore();
  });
});

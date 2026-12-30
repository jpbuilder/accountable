import { AuthApiError, AuthRetryableFetchError } from '@supabase/auth-js';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeClient, makeSession } from './test/render';

const KEY = 'accountable-session';
const CONFIG = { supabase_url: 'http://auth.test', publishable_key: 'sb_publishable_test' };
const REFUSED = { code: 'invalid_credentials', msg: 'Invalid login credentials' };

type Auth = typeof import('./auth');
type Client = import('./auth').SessionClient;

interface Reply {
  status?: number;
  body?: unknown;
}

let auth: Auth;

/** A copy of the module as it is when the page opens. */
beforeEach(async () => {
  localStorage.clear();
  // Each test makes its own client, and the library warns about more than one on a page.
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.resetModules();
  auth = await import('./auth');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Answers /config.json and Supabase Auth's addresses, and records each request. */
function stubService(replies: Record<string, Reply | 'offline'> = {}) {
  const calls: { path: string; init: RequestInit | undefined }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => {
      const path = input.replace(CONFIG.supabase_url, '');
      calls.push({ path, init });
      const all: typeof replies = { '/config.json': { body: CONFIG }, ...replies };
      const reply = all[path] ?? { status: 404 };
      if (reply === 'offline') throw new TypeError('Failed to fetch');
      const status = reply.status ?? 200;
      return new Response(status === 204 ? null : JSON.stringify(reply.body ?? {}), { status });
    }),
  );
  return calls;
}

const PASSWORD = '/auth/v1/token?grant_type=password';
const RENEW = '/auth/v1/token?grant_type=refresh_token';
const LOGOUT = '/auth/v1/logout?scope=local';

function shown() {
  return renderHook(() => auth.useAuth()).result.current;
}

function keep(session = makeSession()) {
  localStorage.setItem(KEY, JSON.stringify(session));
}

function expired() {
  return { ...makeSession('old'), expires_at: Math.floor(Date.now() / 1000) - 60 };
}

async function connectFake(session = makeSession() as ReturnType<typeof makeSession> | null) {
  const client = fakeClient(session);
  await auth.connect(client as unknown as Client);
  return client;
}

describe('opening the page (R26)', () => {
  it('is loading until the session is known', () => {
    expect(shown()).toEqual({ status: 'loading', notice: null });
  });

  it('is signed out when this browser has no session', async () => {
    stubService();
    await auth.startAuth();
    expect(shown()).toEqual({ status: 'out', notice: null });
    expect(await auth.getToken()).toBeNull();
  });

  it('stays signed in with the session kept in this browser', async () => {
    keep();
    stubService();
    await auth.startAuth();
    expect(shown().status).toBe('in');
    expect(await auth.getToken()).toBe('token-1');
  });

  it('renews a kept session whose token has run out', async () => {
    keep(expired());
    stubService({ [RENEW]: { body: makeSession('new') } });
    await auth.startAuth();
    expect(shown().status).toBe('in');
    expect(await auth.getToken()).toBe('new');
  });

  it('says the session has ended when it can no longer be renewed', async () => {
    keep(expired());
    stubService({ [RENEW]: { status: 400, body: { code: 'refresh_token_not_found' } } });
    await auth.startAuth();
    expect(shown()).toEqual({ status: 'out', notice: 'ended' });
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('ignores a session in the address, so a link cannot sign anyone in', async () => {
    stubService();
    window.location.hash = '#access_token=a&refresh_token=b&expires_in=3600&token_type=bearer';
    await auth.startAuth();
    window.location.hash = '';
    expect(shown().status).toBe('out');
  });

  it('asks for the settings again when the backend is still starting', async () => {
    vi.useFakeTimers();
    const replies: Record<string, Reply> = { '/config.json': { status: 502 } };
    keep();
    stubService(replies);
    const starting = auth.startAuth();
    await vi.advanceTimersByTimeAsync(500);
    expect(shown().status).toBe('loading');
    replies['/config.json'] = { body: CONFIG };
    await vi.advanceTimersByTimeAsync(600);
    await starting;
    expect(shown().status).toBe('in');
  });

  it.each([
    ['do not load', { status: 500 }],
    ['are not complete', { body: { supabase_url: 'http://auth.test' } }],
  ])('says so when the settings %s', async (_, reply) => {
    vi.useFakeTimers();
    stubService({ '/config.json': reply });
    const starting = auth.startAuth();
    await vi.advanceTimersByTimeAsync(3000);
    await starting;
    expect(shown()).toEqual({ status: 'out', notice: 'unreachable' });
  });

  it('says so when a kept session cannot be checked', async () => {
    const client = fakeClient(null);
    client.getSession.mockResolvedValue({
      data: { session: null },
      error: new AuthRetryableFetchError('Failed to fetch', 0),
    } as never);
    await auth.connect(client as unknown as Client);
    expect(shown()).toEqual({ status: 'out', notice: 'unreachable' });
  });
});

describe('signing in (R26)', () => {
  it('sends the email and password to Supabase with the publishable key, and keeps the session', async () => {
    const calls = stubService({ [PASSWORD]: { body: makeSession() } });
    await auth.startAuth();
    expect(await auth.signIn('jane.smith@example.com', 'a password')).toBeNull();
    expect(shown().status).toBe('in');
    expect(localStorage.getItem(KEY)).toContain('token-1');
    const call = calls.find(({ path }) => path === PASSWORD)!;
    expect(call.init?.headers).toMatchObject({ apikey: CONFIG.publishable_key });
    expect(JSON.parse(String(call.init?.body))).toMatchObject({
      email: 'jane.smith@example.com',
      password: 'a password',
    });
  });

  it.each<[string, Reply | 'offline', string]>([
    ['a wrong email or password', { status: 400, body: REFUSED }, 'wrong'],
    ['an email that is not one', { status: 422, body: { code: 'validation_failed' } }, 'wrong'],
    ['too many tries', { status: 429, body: { code: 'over_request_rate_limit' } }, 'too-many'],
    ['a fault at Supabase', { status: 500 }, 'unreachable'],
    ['no connection', 'offline', 'unreachable'],
  ])('reports %s', async (_, reply, problem) => {
    stubService({ [PASSWORD]: reply });
    await auth.startAuth();
    expect(await auth.signIn('jane.smith@example.com', 'x')).toBe(problem);
    expect(shown().status).toBe('out');
  });

  it('loads the settings first when they did not load with the page', async () => {
    stubService({ [PASSWORD]: { body: makeSession() } });
    expect(await auth.signIn('jane.smith@example.com', 'x')).toBeNull();
    expect(shown().status).toBe('in');
  });

  it('reports that the settings still do not load', async () => {
    stubService({ '/config.json': 'offline' });
    expect(await auth.signIn('jane.smith@example.com', 'x')).toBe('unreachable');
  });
});

describe('signing out (R26)', () => {
  it('forgets the session here and leaves the other devices signed in', async () => {
    keep();
    const calls = stubService({ [LOGOUT]: { status: 204 } });
    await auth.startAuth();
    const ended = vi.fn();
    auth.onSessionEnd(ended);
    await auth.signOut();
    expect(shown()).toEqual({ status: 'out', notice: null });
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(ended).toHaveBeenCalledTimes(1);
    // "local" is the scope that ends this browser's session only.
    const logouts = calls.filter(({ path }) => path.includes('logout'));
    expect(logouts.map(({ path }) => path)).toEqual([LOGOUT]);
  });

  it('works with no connection', async () => {
    keep();
    stubService({ [LOGOUT]: 'offline' });
    await auth.startAuth();
    await auth.signOut();
    expect(shown()).toEqual({ status: 'out', notice: null });
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('is signed out at once, and a renewal that finishes later does not undo it', async () => {
    const client = await connectFake();
    let finish = () => {};
    client.signOut.mockImplementation(async () => {
      await new Promise<void>((resolve) => (finish = resolve));
      return { error: null };
    });
    const leaving = auth.signOut();
    expect(shown().status).toBe('out');
    client.emit('TOKEN_REFRESHED', makeSession('late'));
    expect(shown().status).toBe('out');
    finish();
    await leaving;
    expect(await auth.getToken()).toBeNull();
  });

  describe.each([
    ['has run out', 3700],
    ['is about to run out', 3570],
  ])('with a token that %s, while Supabase does not answer', (_, seconds) => {
    /** Open the page signed in, then let time pass with nothing renewed. */
    async function openThenWait(replies: Record<string, Reply | 'offline'>) {
      vi.useFakeTimers();
      const sent: string[] = [];
      vi.stubGlobal(
        'BroadcastChannel',
        class {
          postMessage = (message: { event: string }) => sent.push(message.event);
          addEventListener() {}
        },
      );
      keep();
      const calls = stubService(replies);
      await auth.startAuth();
      sent.length = 0;
      vi.setSystemTime(Date.now() + seconds * 1000);
      return { sent, calls };
    }

    it.each<[string, Reply | 'offline']>([
      ['no connection', 'offline'],
      ['a fault', { status: 503 }],
    ])('forgets the session and tells the other tabs at once (%s)', async (_case, reply) => {
      const { sent } = await openThenWait({ [RENEW]: reply, [LOGOUT]: reply });
      void auth.signOut();
      await vi.advanceTimersByTimeAsync(10);
      expect(localStorage.getItem(KEY)).toBeNull();
      expect(sent).toEqual(['SIGNED_OUT']);
    });

    it('can sign in again straight after', async () => {
      await openThenWait({ [RENEW]: 'offline', [PASSWORD]: { body: makeSession('again') } });
      void auth.signOut();
      const signingIn = auth.signIn('jane.smith@example.com', 'a password');
      await vi.advanceTimersByTimeAsync(10);
      expect(shown().status).toBe('in');
      expect(await signingIn).toBeNull();
      // The first session's renewal can still be waiting to try again. It must not end this one.
      await vi.advanceTimersByTimeAsync(60_000);
      expect(shown().status).toBe('in');
      expect(localStorage.getItem(KEY)).toContain('again');
    });

    it('stays signed out when a renewal already on its way is answered later', async () => {
      const replies: Record<string, Reply | 'offline'> = { [RENEW]: 'offline' };
      const { calls } = await openThenWait(replies);
      // A request asks for the token, which starts the renewal.
      const asking = auth.getToken().catch(() => null);
      await vi.advanceTimersByTimeAsync(10);
      void auth.signOut();
      await vi.advanceTimersByTimeAsync(10);
      const triesBefore = calls.filter(({ path }) => path === RENEW).length;
      replies[RENEW] = { body: makeSession('late') };
      await vi.advanceTimersByTimeAsync(60_000);
      await asking;
      expect(calls.filter(({ path }) => path === RENEW).length).toBeGreaterThan(triesBefore);
      expect(shown().status).toBe('out');
      expect(localStorage.getItem(KEY)).toBeNull();
    });
  });

  it('is signed out even if the library fails', async () => {
    const client = await connectFake();
    client.signOut.mockRejectedValue(new Error('broken'));
    await auth.signOut();
    expect(shown().status).toBe('out');
  });

  it('follows another tab that signs out', async () => {
    const client = await connectFake();
    const { result } = renderHook(() => auth.useAuth());
    act(() => client.emit('SIGNED_OUT', null));
    expect(result.current).toEqual({ status: 'out', notice: null });
  });

  it('says the session has ended when its token ran out and could not be renewed', async () => {
    const client = await connectFake(expired());
    client.emit('SIGNED_OUT', null);
    expect(shown()).toEqual({ status: 'out', notice: 'ended' });
  });

  it('ends the first session when another tab signs in as someone else', async () => {
    const client = await connectFake();
    const ended = vi.fn();
    const stop = auth.onSessionEnd(ended);
    const before = auth.currentSession();
    client.emit('SIGNED_IN', makeSession('token-1b'));
    expect(ended).not.toHaveBeenCalled();
    client.emit('SIGNED_IN', makeSession('sam-1', 'sam'));
    expect(ended).toHaveBeenCalledTimes(1);
    expect(auth.currentSession()).not.toBe(before);
    expect(shown().status).toBe('in');
    stop();
    client.emit('SIGNED_OUT', null);
    expect(ended).toHaveBeenCalledTimes(1);
  });
});

describe('renewing the token (spec 4.9)', () => {
  it('renews the token the backend refused', async () => {
    await connectFake();
    expect(await auth.renewToken('token-1')).toBe('token-2');
  });

  it('renews once for requests that are refused together', async () => {
    keep();
    const calls = stubService({ [RENEW]: { body: makeSession('new') } });
    await auth.startAuth();
    const tokens = await Promise.all([auth.renewToken('token-1'), auth.renewToken('token-1')]);
    expect(tokens).toEqual(['new', 'new']);
    expect(calls.filter(({ path }) => path === RENEW)).toHaveLength(1);
  });

  it('uses a token that is already newer', async () => {
    const client = await connectFake();
    expect(await auth.renewToken('token-0')).toBe('token-1');
    expect(client.refreshSession).not.toHaveBeenCalled();
  });

  it('gives nothing when Supabase refuses to renew', async () => {
    const client = await connectFake();
    client.refreshSession.mockResolvedValue({
      data: { session: null, user: null },
      error: new AuthApiError('Not found', 400, 'refresh_token_not_found'),
    } as never);
    expect(await auth.renewToken('token-1')).toBeNull();
  });

  it('uses the token another tab renewed in the meantime', async () => {
    const client = await connectFake();
    client.refreshSession.mockImplementation((async () => {
      client.emit('TOKEN_REFRESHED', makeSession('other-tab'));
      return {
        data: { session: null, user: null },
        error: new AuthApiError('Already used', 400, 'refresh_token_already_used'),
      };
    }) as never);
    expect(await auth.renewToken('token-1')).toBe('other-tab');
  });

  it('does not take a fault at Supabase for a refusal', async () => {
    const client = await connectFake();
    const error = new AuthRetryableFetchError('Failed to fetch', 0);
    client.refreshSession.mockResolvedValue({
      data: { session: null, user: null },
      error,
    } as never);
    await expect(auth.renewToken('token-1')).rejects.toBeInstanceOf(auth.SignInUnreachable);
    client.getSession.mockResolvedValue({ data: { session: null }, error } as never);
    await expect(auth.getToken()).rejects.toBeInstanceOf(auth.SignInUnreachable);
    expect(shown().status).toBe('in');
  });
});

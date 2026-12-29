import { createElement, type ReactNode } from 'react';
import { AuthApiError, AuthRetryableFetchError } from '@supabase/auth-js';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api, useMe } from './api';
import { signOut, useAuth } from './auth';
import { ME, signInForTest, stubFetch } from './test/render';

let client: Awaited<ReturnType<typeof signInForTest>>;

beforeEach(async () => {
  client = await signInForTest();
});

/** Answer each request in turn with a status and a body. */
function answer(...replies: [status: number, body: unknown][]) {
  const fetchStub = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>(async () => {
    const [status, body] = replies.shift()!;
    return new Response(status === 204 ? null : JSON.stringify(body), { status });
  });
  vi.stubGlobal('fetch', fetchStub);
  return {
    count: () => fetchStub.mock.calls.length,
    headers: () => fetchStub.mock.calls.map(([, init]) => init?.headers as Record<string, string>),
    bodies: () => fetchStub.mock.calls.map(([, init]) => init?.body),
  };
}

const REFUSED: [number, unknown] = [401, { detail: 'Sign in to continue.' }];

function authState() {
  return renderHook(() => useAuth()).result.current;
}

describe('the sign-in token (spec 4.9)', () => {
  it('goes on every request', async () => {
    const sent = answer([200, []], [200, {}], [204, null]);
    await api.contacts();
    await api.createContact({ name: 'Sam Lee' });
    await api.deleteContact(1);
    expect(sent.headers()).toEqual([
      { Authorization: 'Bearer token-1' },
      { Authorization: 'Bearer token-1', 'Content-Type': 'application/json' },
      { Authorization: 'Bearer token-1' },
    ]);
  });

  it('is renewed once after a 401, and the same request is sent again', async () => {
    const sent = answer(REFUSED, [200, { id: 1 }]);
    expect(await api.createContact({ name: 'Sam Lee' })).toEqual({ id: 1 });
    expect(client.refreshSession).toHaveBeenCalledTimes(1);
    expect(sent.headers().map((headers) => headers.Authorization)).toEqual([
      'Bearer token-1',
      'Bearer token-2',
    ]);
    expect(sent.bodies()[1]).toBe(sent.bodies()[0]);
    expect(authState().status).toBe('in');
  });

  it('signs out when the renewed token is refused too', async () => {
    const sent = answer(REFUSED, REFUSED);
    await expect(api.contacts()).rejects.toMatchObject({ status: 401 });
    expect(sent.count()).toBe(2);
    expect(client.refreshSession).toHaveBeenCalledTimes(1);
    expect(client.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(authState()).toEqual({ status: 'out', notice: 'ended' });
  });

  it('signs out when the token cannot be renewed', async () => {
    client.refreshSession.mockResolvedValue({
      data: { session: null, user: null },
      error: new AuthApiError('Not found', 400, 'refresh_token_not_found'),
    } as never);
    const sent = answer(REFUSED);
    await expect(api.contacts()).rejects.toMatchObject({ status: 401 });
    expect(sent.count()).toBe(1);
    expect(authState()).toEqual({ status: 'out', notice: 'ended' });
  });
});

describe('a fault that is not a bad sign-in (spec 4.9)', () => {
  it('a 503 is an error and does not sign out', async () => {
    const sent = answer([503, { detail: 'The sign-in could not be checked.' }]);
    await expect(api.contacts()).rejects.toMatchObject({
      status: 503,
      message: 'The sign-in could not be checked.',
    });
    expect(sent.count()).toBe(1);
    expect(client.refreshSession).not.toHaveBeenCalled();
    expect(authState().status).toBe('in');
  });

  it('a renewal that cannot reach Supabase does not sign out', async () => {
    client.refreshSession.mockResolvedValue({
      data: { session: null, user: null },
      error: new AuthRetryableFetchError('Failed to fetch', 0),
    } as never);
    answer(REFUSED);
    await expect(api.contacts()).rejects.toMatchObject({ status: 503 });
    expect(authState().status).toBe('in');
  });

  it('a backend that cannot be reached does not sign out', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(api.contacts()).rejects.toThrow('Failed to fetch');
    expect(authState().status).toBe('in');
  });
});

describe('an answer that arrives after signing out (R26)', () => {
  it('is dropped', async () => {
    let finish: (response: Response) => void = () => {};
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>((resolve) => (finish = resolve))),
    );
    const asked = api.contacts();
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    await signOut();
    // Someone else signs in before the answer comes.
    await signInForTest();
    finish(new Response(JSON.stringify([{ name: 'Sam Lee' }])));
    await expect(asked).rejects.toMatchObject({ status: 401 });
    expect(authState().status).toBe('in');
  });

  it('is dropped when the sign-out comes while the body is still being read', async () => {
    let finish: (body: unknown) => void = () => {};
    const json = vi.fn(() => new Promise((resolve) => (finish = resolve)));
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ status: 200, ok: true, json })),
    );
    const asked = api.contacts();
    await waitFor(() => expect(json).toHaveBeenCalled());
    await signOut();
    finish([{ name: 'Sam Lee' }]);
    await expect(asked).rejects.toMatchObject({ status: 401 });
  });
});

describe('useMe (R28, R30)', () => {
  it('gives the signed-in person and the team’s time zone', async () => {
    const calls = stubFetch({});
    const queryClient = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: queryClient }, children);
    const { result } = renderHook(() => useMe(), { wrapper });
    await waitFor(() => expect(result.current.data).toEqual(ME));
    expect(calls).toEqual([{ method: 'GET', path: '/me', body: undefined }]);
  });
});

// Render helpers for component tests: a fresh query client and a router.

import type { ReactElement } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, vi } from 'vitest';

export function renderWithProviders(ui: ReactElement, { route = '/' }: { route?: string } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return {
    client,
    ...render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[route]}>{ui}</MemoryRouter>
      </QueryClientProvider>,
    ),
  };
}

export interface FetchCall {
  method: string;
  path: string;
  body: unknown;
}

/**
 * Replace fetch with a stub. `routes` maps "METHOD /path" (no query string) to a response body, or
 * to a function of the request body. Every call is recorded.
 */
export function stubFetch(
  routes: Record<string, unknown | ((body: unknown) => { status: number; body: unknown })>,
) {
  const calls: FetchCall[] = [];
  const fetchStub = vi.fn(async (input: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    const path = input.replace(/^\/api/, '').split('?')[0];
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, path, body });
    const route = routes[`${method} ${path}`];
    let status = 200;
    let data: unknown = route ?? [];
    if (typeof route === 'function') {
      const result = route(body);
      status = result.status;
      data = result.body;
    }
    return new Response(status === 204 ? null : JSON.stringify(data), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  });
  vi.stubGlobal('fetch', fetchStub);
  return calls;
}

/**
 * Open a record's detail page, delete the record and wait for its list. Returns the requests sent
 * after the delete. Until the delete, the API returns `detail` for the record, an empty timeline
 * and `impact`; after it, the record and its timeline are 404, as on the real server.
 */
export async function deleteFromDetailPage({
  page,
  list,
  id,
  detail,
  impact,
}: {
  page: ReactElement;
  list: string;
  id: number;
  detail: unknown;
  impact: unknown;
}): Promise<FetchCall[]> {
  const path = `${list}/${id}`;
  let deleted = false;
  const gone = { status: 404, body: { detail: 'Not found.' } };
  const calls = stubFetch({
    [`GET ${path}`]: () => (deleted ? gone : { status: 200, body: detail }),
    [`GET ${path}/timeline`]: () => (deleted ? gone : { status: 200, body: [] }),
    [`GET ${path}/delete-impact`]: impact,
    [`DELETE ${path}`]: () => {
      deleted = true;
      return { status: 204, body: null };
    },
  });
  const user = userEvent.setup();
  renderWithProviders(
    <Routes>
      <Route path={`${list}/:id`} element={page} />
      <Route path={list} element={<p>The list</p>} />
    </Routes>,
    { route: path },
  );
  await user.click(await screen.findByRole('button', { name: 'Delete' }));
  await user.click(
    within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }),
  );
  await screen.findByText('The list');
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  // Give any refetch the refresh started time to reach fetch.
  await new Promise((resolve) => setTimeout(resolve, 50));
  return calls.slice(calls.findIndex((call) => call.method === 'DELETE') + 1);
}

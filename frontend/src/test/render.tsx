// Render helpers for component tests: a fresh query client and a router.

import type { ReactElement } from 'react';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi } from 'vitest';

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
export function stubFetch(routes: Record<string, unknown | ((body: unknown) => { status: number; body: unknown })>) {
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

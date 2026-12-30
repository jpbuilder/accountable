import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { App, ROUTES } from './App';
import { signOut } from './auth';
import {
  fakeClient,
  makeSession,
  renderWithProviders,
  signInForTest,
  stubFetch,
} from './test/render';

/** Shows the current address, so a test can see where a redirect went. */
function Address() {
  return <output aria-label="Address">{useLocation().pathname}</output>;
}

function renderApp(route: string) {
  return renderWithProviders(
    <>
      <App />
      <Address />
    </>,
    { route },
  );
}

describe('App routes (spec 4.9)', () => {
  it('sends the root address to the Dashboard', async () => {
    stubFetch({ 'GET /dashboard': () => ({ status: 500, body: { detail: 'Server error.' } }) });
    renderApp('/');
    await waitFor(() => expect(screen.getByLabelText('Address')).toHaveTextContent('/dashboard'));
  });

  it('has one route for each list and detail page', () => {
    expect(ROUTES.map((route) => route.path)).toEqual([
      '/dashboard',
      '/organizations',
      '/organizations/:id',
      '/contacts',
      '/contacts/:id',
      '/deals',
      '/deals/:id',
      '/pipeline',
    ]);
  });

  it('shows a page inside the frame with the five sections', async () => {
    stubFetch({ 'GET /organizations': [] });
    renderApp('/organizations');
    expect(await screen.findByRole('heading', { level: 1, name: 'Organizations' })).toBeVisible();
    const nav = screen.getByRole('navigation', { name: 'Sections' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Dashboard', 'Organizations', 'Contacts', 'Deals', 'Pipeline']);
    expect(screen.getByRole('main')).toContainElement(
      screen.getByRole('heading', { level: 1, name: 'Organizations' }),
    );
  });

  it('shows the detail page for a record address', async () => {
    stubFetch({});
    renderApp('/contacts/abc');
    expect(await screen.findByRole('heading', { name: 'Contact not found' })).toBeVisible();
  });

  it('shows the not-found page for an unknown address (R2)', () => {
    stubFetch({});
    renderApp('/nowhere');
    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
    expect(screen.getByRole('navigation', { name: 'Sections' })).toBeInTheDocument();
  });
});

describe('signed out (R26)', () => {
  it.each(['/', '/nowhere', ...ROUTES.map((route) => route.path.replace(':id', '1'))])(
    'shows the sign-in screen at %s, and asks the server for nothing',
    async (route) => {
      await signOut();
      const calls = stubFetch({});
      renderApp(route);
      expect(screen.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();
      expect(screen.queryByRole('navigation')).toBeNull();
      expect(screen.getByLabelText('Address').textContent).toBe(route);
      expect(calls).toEqual([]);
    },
  );

  it('opens the page asked for after signing in', async () => {
    await signOut();
    stubFetch({});
    const user = userEvent.setup();
    renderApp('/organizations');
    await user.type(screen.getByLabelText('Email'), 'jane.smith@example.com');
    await user.type(screen.getByLabelText('Password'), 'a password{Enter}');
    expect(await screen.findByRole('heading', { level: 1, name: 'Organizations' })).toBeVisible();
    expect(screen.getByLabelText('Address')).toHaveTextContent('/organizations');
  });

  it('clears the page and every stored record on signing out', async () => {
    stubFetch({ 'GET /organizations': [{ id: 1, name: 'Harbor Foods' }] });
    const { client } = renderApp('/organizations');
    expect(await screen.findByText('Harbor Foods')).toBeVisible();
    await act(() => signOut());
    expect(screen.queryByText('Harbor Foods')).toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();
    expect(client.getQueryCache().getAll()).toEqual([]);
  });

  it('keeps nothing from an answer that arrives after signing out', async () => {
    let finish: (response: Response) => void = () => {};
    const fetchStub = vi.fn(() => new Promise<Response>((resolve) => (finish = resolve)));
    vi.stubGlobal('fetch', fetchStub);
    const { client } = renderApp('/organizations');
    await waitFor(() => expect(fetchStub).toHaveBeenCalled());
    await act(() => signOut());
    await act(async () => {
      finish(new Response(JSON.stringify([{ id: 1, name: 'Harbor Foods' }])));
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(client.getQueryCache().getAll()).toEqual([]);
    expect(screen.queryByText('Harbor Foods')).toBeNull();
  });

  it('shows only the new person’s records when another tab signs in as someone else', async () => {
    const session = await signInForTest();
    stubFetch({ 'GET /organizations': [{ id: 1, name: 'Harbor Foods' }] });
    renderApp('/organizations');
    expect(await screen.findByText('Harbor Foods')).toBeVisible();
    expect(await screen.findByRole('button', { name: 'Jane Smith, menu' })).toBeVisible();
    await userEvent.type(screen.getByLabelText('Search Accountable'), 'har');

    const sam = { name: 'Sam Lee', initials: 'SL', email: 'sam.lee@example.com', timezone: 'UTC' };
    stubFetch({ 'GET /me': sam, 'GET /organizations': [{ id: 2, name: 'Tern Software' }] });
    act(() => session.emit('SIGNED_IN', makeSession('sam-1', 'sam')));
    // Nothing of Jane's is left, even before Sam's records come.
    expect(screen.queryByText('Harbor Foods')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Jane Smith, menu' })).toBeNull();
    expect(screen.getByLabelText('Search Accountable')).toHaveValue('');
    expect(await screen.findByText('Tern Software')).toBeVisible();
    expect(await screen.findByRole('button', { name: 'Sam Lee, menu' })).toBeVisible();
    expect(screen.getByLabelText('Address')).toHaveTextContent('/organizations');
  });

  it('says the session has ended when the server refuses it', async () => {
    stubFetch({
      'GET /organizations': () => ({ status: 401, body: { detail: 'Sign in to continue.' } }),
    });
    renderApp('/organizations');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Your session has ended. Sign in again.',
    );
  });

  it('shows neither the app nor the sign-in screen until the session is known', async () => {
    // A copy of the modules as they are when the page opens.
    vi.resetModules();
    const [app, auth, helpers] = await Promise.all([
      import('./App'),
      import('./auth'),
      import('./test/render'),
    ]);
    const calls = stubFetch({});
    helpers.renderWithProviders(<app.App />, { route: '/organizations' });
    expect(screen.getByText('Loading…')).toBeVisible();
    expect(screen.queryByRole('heading')).toBeNull();
    expect(calls).toEqual([]);
    await act(() => auth.connect(fakeClient(null) as never));
    expect(screen.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();
  });
});

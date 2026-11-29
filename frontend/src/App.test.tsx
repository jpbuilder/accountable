import { screen, waitFor, within } from '@testing-library/react';
import { useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';
import { App, ROUTES } from './App';
import { renderWithProviders, stubFetch } from './test/render';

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

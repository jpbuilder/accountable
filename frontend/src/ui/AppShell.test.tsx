import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '../test/render';
import { AppShell, MissingRecord, Page, Status, parseRecordId } from './AppShell';

function renderShell() {
  renderWithProviders(
    <Routes>
      <Route element={<AppShell />}>
        <Route path="/contacts" element={<p>Contacts page</p>} />
      </Route>
    </Routes>,
    { route: '/contacts' },
  );
}

describe('AppShell (spec 4.7)', () => {
  it('has a skip link, the five sections and the page in main', () => {
    renderShell();
    expect(screen.getByRole('link', { name: 'Skip to main content' })).toHaveAttribute(
      'href',
      '#main',
    );
    expect(screen.getByRole('link', { name: 'Accountable, go to the Dashboard' })).toHaveAttribute(
      'href',
      '/dashboard',
    );
    const nav = screen.getByRole('navigation', { name: 'Sections' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Dashboard', 'Organizations', 'Contacts', 'Deals', 'Pipeline']);
    expect(within(nav).getByRole('link', { name: 'Contacts' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(screen.getByRole('main')).getByText('Contacts page')).toBeInTheDocument();
  });

  it('has nothing but the wordmark and the sections in the sidebar', () => {
    renderShell();
    const side = within(screen.getByRole('complementary'));
    expect(side.getAllByRole('link')).toHaveLength(6);
    expect(side.queryByRole('switch')).toBeNull();
    expect(side.queryByRole('button')).toBeNull();
  });

  it('has the top bar before the page, outside main', () => {
    renderShell();
    const bar = screen.getByRole('banner');
    expect(within(bar).getByRole('combobox', { name: 'Search Accountable' })).toBeInTheDocument();
    expect(bar.nextElementSibling).toBe(screen.getByRole('main'));
  });
});

describe('Page (R2)', () => {
  it('sets the heading and the browser tab title', () => {
    render(<Page title="Contacts">Body</Page>);
    expect(screen.getByRole('heading', { level: 1, name: 'Contacts' })).toBeInTheDocument();
    expect(document.title).toBe('Contacts · Accountable');
    expect(screen.getByText('Body')).toBeInTheDocument();
  });

  it('shows the eyebrow, accent, pills and actions only when given', () => {
    const { container, rerender } = render(<Page title="Deal">Body</Page>);
    expect(container.querySelector('.eyebrow, .accent, .head-pills, .head-actions')).toBeNull();
    rerender(
      <Page
        title="Deal"
        eyebrow="Back to Deals"
        accent="A good week"
        pills={<span>Late</span>}
        actions={<button type="button">Edit</button>}
      >
        Body
      </Page>,
    );
    expect(screen.getByText('Back to Deals')).toHaveClass('eyebrow');
    expect(screen.getByText('A good week')).toHaveClass('accent');
    expect(screen.getByText('Late').parentElement).toHaveClass('head-pills');
    expect(screen.getByRole('button', { name: 'Edit' }).parentElement).toHaveClass('head-actions');
  });
});

describe('Status', () => {
  it('shows loading, then an error, then nothing', () => {
    const { container, rerender } = render(<Status loading error={null} />);
    expect(screen.getByText('Loading…')).toBeInTheDocument();
    rerender(<Status loading={false} error={new Error('down')} />);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'This did not load. Refresh the page to try again.',
    );
    rerender(<Status loading={false} error={null} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('MissingRecord (R2)', () => {
  it('links back to the list', () => {
    render(
      <MemoryRouter>
        <MissingRecord title="Deal not found" back="/deals" backLabel="Deals" />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Deal not found' })).toBeInTheDocument();
    expect(screen.getByText('It may have been deleted.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to Deals' })).toHaveAttribute('href', '/deals');
  });
});

describe('parseRecordId (R2)', () => {
  it('accepts a positive whole number', () => {
    expect(parseRecordId('1')).toBe(1);
    expect(parseRecordId('42')).toBe(42);
  });

  it('refuses anything that cannot name a record', () => {
    expect(parseRecordId(undefined)).toBeNull();
    expect(parseRecordId('')).toBeNull();
    expect(parseRecordId('abc')).toBeNull();
    expect(parseRecordId('1.5')).toBeNull();
    expect(parseRecordId('-1')).toBeNull();
    expect(parseRecordId('0')).toBeNull();
    expect(parseRecordId('99999999999999999999')).toBeNull();
  });
});

import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ContactsPage } from '../pages/Contacts';
import { renderWithProviders, stubFetch } from '../test/render';
import { TopBar } from './TopBar';

describe('TopBar (R2, spec 4.7)', () => {
  it('holds the search', () => {
    renderWithProviders(<TopBar />);
    const box = within(screen.getByRole('banner')).getByRole('combobox', {
      name: 'Search Accountable',
    });
    expect(box).toHaveAttribute('placeholder', 'Search organizations, contacts and deals');
  });

  it('has a search that is told apart from the one above a table', async () => {
    stubFetch({});
    renderWithProviders(
      <>
        <TopBar />
        <ContactsPage />
      </>,
    );
    expect(await screen.findByRole('searchbox')).toHaveAccessibleName('Search contacts');
    expect(screen.getByLabelText('Search Accountable')).toHaveAttribute('role', 'combobox');
  });

  it('has the user menu after the search', async () => {
    stubFetch({});
    renderWithProviders(<TopBar />);
    const bar = screen.getByRole('banner');
    const button = await within(bar).findByRole('button', { name: 'Jane Smith, menu' });
    const box = within(bar).getByRole('combobox');
    expect(box.compareDocumentPosition(button)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('shows the search results or the user menu, never both', async () => {
    stubFetch({
      'GET /search': {
        organizations: { results: [{ id: 1, name: 'Harbor Foods' }], more: false },
        contacts: { results: [], more: false },
        deals: { results: [], more: false },
      },
    });
    const user = userEvent.setup();
    renderWithProviders(<TopBar />);
    const box = screen.getByRole('combobox');
    const button = await screen.findByRole('button', { name: 'Jane Smith, menu' });
    const signOut = () => screen.queryByRole('button', { name: 'Sign out' });

    // By mouse.
    await user.type(box, 'har');
    await screen.findByRole('option');
    await user.click(button);
    expect(signOut()).toBeVisible();
    expect(screen.queryByRole('option')).toBeNull();
    await user.click(box);
    expect(await screen.findByRole('option')).toBeVisible();
    expect(signOut()).toBeNull();

    // By keyboard.
    await user.tab();
    expect(button).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(signOut()).toBeVisible();
    expect(screen.queryByRole('option')).toBeNull();
    await user.tab({ shift: true });
    expect(box).toHaveFocus();
    expect(signOut()).toBeNull();
  });
});

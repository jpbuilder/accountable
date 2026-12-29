import { screen, within } from '@testing-library/react';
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
});

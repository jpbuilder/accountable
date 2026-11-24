import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { deleteFromDetailPage, renderWithProviders, stubFetch } from '../test/render';
import { OrganizationDetailPage, OrganizationForm } from './Organizations';

describe('OrganizationForm', () => {
  it('shows the error beside the field and announces it', async () => {
    const user = userEvent.setup();
    const calls = stubFetch({});
    renderWithProviders(<OrganizationForm open organization={null} onClose={vi.fn()} />);
    await user.type(screen.getByLabelText('Name'), '    ');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    const name = screen.getByLabelText('Name');
    const error = await screen.findByText('Enter a name.');
    expect(name).toHaveAttribute('aria-invalid', 'true');
    // The message is tied to the field, so a screen reader reads it with the field...
    expect(name.getAttribute('aria-describedby')).toContain(error.id);
    expect(name).toHaveAccessibleDescription('Enter a name.');
    // ...and focus moves to the field, so it is read out at once.
    await waitFor(() => expect(name).toHaveFocus());
    expect(calls).toHaveLength(0);
  });

  it('trims the name before the check and before sending', async () => {
    const user = userEvent.setup();
    const calls = stubFetch({ 'POST /organizations': { id: 1, name: 'Tern Software' } });
    const onClose = vi.fn();
    renderWithProviders(<OrganizationForm open organization={null} onClose={onClose} />);
    await user.type(screen.getByLabelText('Name'), '   Tern Software  ');
    await user.type(screen.getByLabelText('Industry'), 'Software');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls.find((call) => call.method === 'POST')!.body).toEqual({
      name: 'Tern Software',
      website: '',
      industry: 'Software',
      notes: '',
    });
  });

  it('checks the length limits', async () => {
    const user = userEvent.setup();
    stubFetch({});
    renderWithProviders(<OrganizationForm open organization={null} onClose={vi.fn()} />);
    await user.click(screen.getByLabelText('Name'));
    await user.paste('a'.repeat(201));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Use 200 characters or fewer.')).toBeInTheDocument();
  });

  it('shows the server field errors beside their fields', async () => {
    const user = userEvent.setup();
    stubFetch({
      'POST /organizations': () => ({
        status: 422,
        body: { detail: 'Some values are not valid.', errors: [{ field: 'website', message: 'Use 200 characters or fewer.' }] },
      }),
    });
    renderWithProviders(<OrganizationForm open organization={null} onClose={vi.fn()} />);
    await user.type(screen.getByLabelText('Name'), 'Tern');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.getByLabelText('Website')).toHaveAccessibleDescription('Use 200 characters or fewer.'));
  });
});

describe('OrganizationDetailPage', () => {
  it('deleting the organization goes back to the list', async () => {
  // The page goes back to the list without asking for the deleted record again: that would be a
  // 404, which the browser logs as a console error (criterion 8).
    const after = await deleteFromDetailPage({
      page: <OrganizationDetailPage />,
      list: '/organizations',
      id: 2,
      detail: {
        id: 2,
        name: 'Northgate Logistics',
        website: '',
        industry: '',
        notes: '',
        contacts_count: 0,
        deals_count: 0,
        created_at: '',
        updated_at: '',
        contacts: [],
        deals: [],
      },
      impact: { contacts: 0, deals: 0 },
    });
    expect(after.filter((call) => call.path.startsWith('/organizations/2'))).toEqual([]);
  });
});

describe('editing an organization', () => {
  it('sends only the fields that changed', async () => {
    const user = userEvent.setup();
    const calls = stubFetch({ 'PATCH /organizations/2': { id: 2 } });
    const organization = {
      id: 2,
      name: 'Northgate Logistics',
      website: 'northgate.example',
      industry: '',
      notes: 'Met at the depot fair.',
      contacts_count: 0,
      deals_count: 0,
      created_at: '',
      updated_at: '',
    };
    renderWithProviders(<OrganizationForm open organization={organization} onClose={vi.fn()} />);
    await user.type(screen.getByLabelText('Industry'), 'Logistics');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.some((call) => call.method === 'PATCH')).toBe(true));
    expect(calls.find((call) => call.method === 'PATCH')!.body).toEqual({ industry: 'Logistics' });
  });
});

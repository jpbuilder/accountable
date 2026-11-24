import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { deleteFromDetailPage, renderWithProviders, stubFetch } from '../test/render';
import { ContactDetailPage, ContactForm } from './Contacts';

describe('ContactForm', () => {
  it('starts a new contact as a lead', () => {
    stubFetch({ 'GET /organizations': [] });
    renderWithProviders(<ContactForm open contact={null} onClose={vi.fn()} />);
    expect(screen.getByLabelText('Status')).toHaveValue('lead');
  });

  it('checks the email shape and announces the error', async () => {
    const user = userEvent.setup();
    const calls = stubFetch({ 'GET /organizations': [] });
    renderWithProviders(<ContactForm open contact={null} onClose={vi.fn()} />);
    await user.type(screen.getByLabelText('Name'), 'Priya Shah');
    await user.type(screen.getByLabelText('Email'), 'priya-at-northgate');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    const email = screen.getByLabelText('Email');
    await waitFor(() => expect(email).toHaveFocus());
    expect(email).toHaveAttribute('aria-invalid', 'true');
    expect(email).toHaveAccessibleDescription('Enter an email address, such as name@example.com.');
    expect(calls.some((call) => call.method === 'POST')).toBe(false);
  });

  it('trims fields and sends the organization', async () => {
    const user = userEvent.setup();
    const calls = stubFetch({
      'GET /organizations': [{ id: 4, name: 'Northgate Logistics' }],
      'POST /contacts': { id: 9 },
    });
    const onClose = vi.fn();
    renderWithProviders(<ContactForm open contact={null} onClose={onClose} />);
    await user.type(screen.getByLabelText('Name'), '  Priya Shah ');
    await screen.findByRole('option', { name: 'Northgate Logistics' });
    await user.selectOptions(screen.getByLabelText('Organization'), '4');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls.find((call) => call.method === 'POST')!.body).toMatchObject({
      name: 'Priya Shah',
      organization_id: 4,
      status: 'lead',
    });
  });
});

describe('ContactDetailPage', () => {
  it('deleting the contact goes back to the list', async () => {
  // The page goes back to the list without asking for the deleted record again: that would be a
  // 404, which the browser logs as a console error (criterion 8).
    const after = await deleteFromDetailPage({
      page: <ContactDetailPage />,
      list: '/contacts',
      id: 3,
      detail: {
        id: 3,
        name: 'Priya Shah',
        email: '',
        phone: '',
        job_title: '',
        organization_id: null,
        organization_name: null,
        status: 'lead',
        created_at: '',
        updated_at: '',
        organization: null,
        deals: [],
      },
      impact: { activities: 0, deals: 0 },
    });
    expect(after.filter((call) => call.path.startsWith('/contacts/3'))).toEqual([]);
  });
});

describe('editing a contact', () => {
  it('sends only the fields that changed', async () => {
    // A dialog opened on older data then cannot undo a promotion to customer made since (R14).
    const user = userEvent.setup();
    const calls = stubFetch({ 'GET /organizations': [], 'PATCH /contacts/3': { id: 3 } });
    renderWithProviders(<ContactForm open contact={{
  id: 3,
  name: 'Priya Shah',
  email: 'priya@northgate.example',
  phone: '',
  job_title: 'Operations lead',
  organization_id: null,
  organization_name: null,
  status: 'lead' as const,
  created_at: '',
  updated_at: '',
}} onClose={vi.fn()} />);
    await user.type(screen.getByLabelText('Phone'), '555 0142');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.some((call) => call.method === 'PATCH')).toBe(true));
    expect(calls.find((call) => call.method === 'PATCH')!.body).toEqual({ phone: '555 0142' });
  });
});

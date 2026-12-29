import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { deleteFromDetailPage, renderWithProviders, stubFetch } from '../test/render';
import { ContactDetailPage, ContactForm, ContactsPage, contactImpactText } from './Contacts';

// Local times, because the dates on a detail page show in the computer's own time zone (R27).
const ADDED_AT = new Date(2026, 10, 20, 9, 40).toISOString();
const CHANGED_AT = new Date(2026, 11, 2, 9, 40).toISOString();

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
        created_at: ADDED_AT,
        updated_at: ADDED_AT,
        created_by: 'Jane Smith',
        updated_by: 'Jane Smith',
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
    renderWithProviders(
      <ContactForm
        open
        contact={{
          id: 3,
          name: 'Priya Shah',
          email: 'priya@northgate.example',
          phone: '',
          job_title: 'Operations lead',
          organization_id: null,
          organization_name: null,
          status: 'lead' as const,
          created_at: ADDED_AT,
          updated_at: ADDED_AT,
          created_by: 'Jane Smith',
          updated_by: 'Jane Smith',
        }}
        onClose={vi.fn()}
      />,
    );
    await user.type(screen.getByLabelText('Phone'), '555 0142');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.some((call) => call.method === 'PATCH')).toBe(true));
    expect(calls.find((call) => call.method === 'PATCH')!.body).toEqual({ phone: '555 0142' });
  });
});

const PRIYA = {
  id: 3,
  name: 'Priya Shah',
  email: 'priya@northgate.example',
  phone: '555 0142',
  job_title: 'Operations lead',
  organization_id: 4,
  organization_name: 'Northgate Logistics',
  status: 'qualified' as const,
  created_at: ADDED_AT,
  updated_at: ADDED_AT,
  created_by: 'Jane Smith',
  updated_by: 'Jane Smith',
};

const TOMAS = {
  ...PRIYA,
  id: 5,
  name: 'Tomas Berg',
  email: '',
  phone: '',
  job_title: '',
  organization_id: null,
  organization_name: null,
  status: 'lead' as const,
};

const DEAL = {
  id: 7,
  name: 'Depot rollout',
  organization_id: 4,
  organization_name: 'Northgate Logistics',
  contact_id: 3,
  contact_name: 'Priya Shah',
  stage: 'proposal' as const,
  value_cents: 1250000,
  probability: 50,
  expected_revenue_cents: 625000,
  close_date: '2026-11-20',
  position: 0,
  is_late: true,
  days_late: 9,
  created_at: ADDED_AT,
  updated_at: ADDED_AT,
  created_by: 'Jane Smith',
  updated_by: 'Jane Smith',
};

function renderDetail(route: string) {
  return renderWithProviders(
    <Routes>
      <Route path="/contacts/:id" element={<ContactDetailPage />} />
    </Routes>,
    { route },
  );
}

describe('contactImpactText', () => {
  it('names what is deleted and what stays (R8)', () => {
    expect(contactImpactText({ activities: 2, deals: 3 })).toBe(
      'Its 2 activities will be deleted. Its 3 deals stay and will no longer have a main contact.',
    );
  });

  it('uses the singular verb for one deal', () => {
    expect(contactImpactText({ activities: 0, deals: 1 })).toBe(
      'It has no activities. Its 1 deal stays and will no longer have a main contact.',
    );
  });

  it('says when there is nothing else to delete', () => {
    expect(contactImpactText({ activities: 0, deals: 0 })).toBe(
      'It has no activities. It is not the main contact on any deal.',
    );
  });
});

describe('ContactsPage', () => {
  it('lists each contact with None for the empty fields', async () => {
    stubFetch({ 'GET /contacts': [PRIYA, TOMAS] });
    renderWithProviders(<ContactsPage />, { route: '/contacts' });
    const priya = (await screen.findByRole('link', { name: 'Priya Shah' })).closest('tr')!;
    expect(within(priya).getByRole('link', { name: 'Northgate Logistics' })).toHaveAttribute(
      'href',
      '/organizations/4',
    );
    expect(within(priya).getByText('Operations lead')).toBeInTheDocument();
    expect(within(priya).getByText('priya@northgate.example')).toBeInTheDocument();
    expect(within(priya).getByText('555 0142')).toBeInTheDocument();
    expect(within(priya).getByText('Qualified')).toBeInTheDocument();
    const tomas = screen.getByRole('link', { name: 'Tomas Berg' }).closest('tr')!;
    // Organization, job title, email and phone are all empty.
    expect(within(tomas).getAllByText('None')).toHaveLength(4);
    expect(within(tomas).getByText('Lead')).toBeInTheDocument();
    expect(document.title).toBe('Contacts · Accountable');
  });

  it('says when there are no contacts yet', async () => {
    stubFetch({ 'GET /contacts': [] });
    renderWithProviders(<ContactsPage />, { route: '/contacts' });
    expect(await screen.findByText('No contacts yet.')).toBeInTheDocument();
  });

  it('says when no contact matches the status filter', async () => {
    const user = userEvent.setup();
    stubFetch({ 'GET /contacts': [] });
    renderWithProviders(<ContactsPage />, { route: '/contacts' });
    await screen.findByText('No contacts yet.');
    const filters = screen.getByRole('group', { name: 'Filter by status' });
    expect(within(filters).getByRole('button', { name: 'All' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(within(filters).getByRole('button', { name: 'Customer' }));
    expect(await screen.findByText('No contacts match.')).toBeInTheDocument();
    expect(within(filters).getByRole('button', { name: 'Customer' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('says when the list did not load', async () => {
    stubFetch({ 'GET /contacts': () => ({ status: 500, body: { detail: 'Server error.' } }) });
    renderWithProviders(<ContactsPage />, { route: '/contacts' });
    expect(await screen.findByRole('alert')).toHaveTextContent('This did not load.');
  });

  it('opens an empty form to add a contact and closes it on Cancel', async () => {
    const user = userEvent.setup();
    stubFetch({ 'GET /contacts': [PRIYA] });
    renderWithProviders(<ContactsPage />, { route: '/contacts' });
    await user.click(screen.getByRole('button', { name: 'Add contact' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add contact' });
    expect(within(dialog).getByLabelText('Name')).toHaveValue('');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('opens the form on a row to edit that contact', async () => {
    const user = userEvent.setup();
    stubFetch({
      'GET /contacts': [PRIYA],
      'GET /organizations': [{ id: 4, name: 'Northgate Logistics' }],
    });
    renderWithProviders(<ContactsPage />, { route: '/contacts' });
    await user.click(await screen.findByRole('button', { name: 'Edit Priya Shah' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit Priya Shah' });
    expect(within(dialog).getByLabelText('Name')).toHaveValue('Priya Shah');
    expect(within(dialog).getByLabelText('Status')).toHaveValue('qualified');
    await within(dialog).findByRole('option', { name: 'Northgate Logistics' });
    expect(within(dialog).getByLabelText('Organization')).toHaveValue('4');
  });

  it('deletes a row after showing what the delete does', async () => {
    const user = userEvent.setup();
    const calls = stubFetch({
      'GET /contacts': [PRIYA],
      'GET /contacts/3/delete-impact': { activities: 2, deals: 1 },
      'DELETE /contacts/3': () => ({ status: 204, body: null }),
    });
    renderWithProviders(<ContactsPage />, { route: '/contacts' });
    await user.click(await screen.findByRole('button', { name: 'Delete Priya Shah' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete Priya Shah?' });
    expect(dialog).toHaveTextContent(
      'Its 2 activities will be deleted. Its 1 deal stays and will no longer have a main contact.',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(calls.some((call) => call.method === 'DELETE' && call.path === '/contacts/3')).toBe(
      true,
    );
  });

  it('keeps the general message when the impact did not load', async () => {
    const user = userEvent.setup();
    stubFetch({
      'GET /contacts': [PRIYA],
      'GET /contacts/3/delete-impact': () => ({ status: 500, body: { detail: 'Server error.' } }),
    });
    renderWithProviders(<ContactsPage />, { route: '/contacts' });
    await user.click(await screen.findByRole('button', { name: 'Delete Priya Shah' }));
    expect(await screen.findByRole('dialog', { name: 'Delete Priya Shah?' })).toHaveTextContent(
      'Its activities will be deleted. Its deals stay and will no longer have a main contact.',
    );
  });
});

describe('ContactDetailPage view', () => {
  it('shows the fields, the organization and the deals', async () => {
    stubFetch({
      'GET /contacts/3': {
        ...PRIYA,
        organization: { id: 4, name: 'Northgate Logistics' },
        deals: [DEAL, { ...DEAL, id: 8, name: 'Second depot', is_late: false, days_late: 0 }],
      },
    });
    renderDetail('/contacts/3');
    expect(await screen.findByRole('heading', { level: 1, name: 'Priya Shah' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Contacts' })).toHaveAttribute('href', '/contacts');
    const details = screen.getByRole('region', { name: 'Details' });
    expect(within(details).getByRole('link', { name: 'Northgate Logistics' })).toHaveAttribute(
      'href',
      '/organizations/4',
    );
    expect(within(details).getByText('Operations lead')).toBeInTheDocument();
    expect(within(details).getByText('priya@northgate.example')).toBeInTheDocument();
    expect(within(details).getByText('555 0142')).toHaveClass('num');
    expect(within(details).getByText('Qualified')).toBeInTheDocument();
    const deals = screen.getByRole('region', { name: 'Deals' });
    const depot = within(deals).getByRole('link', { name: 'Depot rollout' }).closest('li')!;
    expect(depot).toHaveTextContent('$12,500, closes 20 Nov 2026');
    expect(within(depot).getByText('Late, 9 days')).toBeInTheDocument();
    expect(within(depot).getByText('Proposal')).toBeInTheDocument();
    const second = within(deals).getByRole('link', { name: 'Second depot' }).closest('li')!;
    expect(within(second).queryByText(/Late/)).toBeNull();
  });

  it('says who added the record and who last changed it (R27)', async () => {
    const changed = { updated_at: CHANGED_AT, updated_by: 'Sam Lee' };
    stubFetch({ 'GET /contacts/3': { ...PRIYA, ...changed, organization: null, deals: [] } });
    renderDetail('/contacts/3');
    const details = await screen.findByRole('region', { name: 'Details' });
    expect(within(details).getByText('Added by Jane Smith on 20 Nov 2026')).toBeInTheDocument();
    expect(within(details).getByText('Last changed by Sam Lee on 2 Dec 2026')).toBeInTheDocument();
  });

  it('shows None for the empty fields and says when there are no deals', async () => {
    stubFetch({ 'GET /contacts/5': { ...TOMAS, organization: null, deals: [] } });
    renderDetail('/contacts/5');
    const details = await screen.findByRole('region', { name: 'Details' });
    expect(within(details).getAllByText('None')).toHaveLength(4);
    expect(screen.getByText('No deals with this contact.')).toBeInTheDocument();
  });

  it('opens the edit form', async () => {
    const user = userEvent.setup();
    stubFetch({ 'GET /contacts/3': { ...PRIYA, organization: null, deals: [] } });
    renderDetail('/contacts/3');
    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit Priya Shah' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('shows the not-found page for an address that cannot name a contact, without asking (R2)', () => {
    const calls = stubFetch({});
    renderDetail('/contacts/abc');
    expect(screen.getByRole('heading', { name: 'Contact not found' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Back to Contacts' })).toHaveAttribute(
      'href',
      '/contacts',
    );
    expect(calls).toEqual([]);
  });

  it('shows the not-found page when the contact does not exist', async () => {
    stubFetch({ 'GET /contacts/99': () => ({ status: 404, body: { detail: 'Not found.' } }) });
    renderDetail('/contacts/99');
    expect(await screen.findByRole('heading', { name: 'Contact not found' })).toBeVisible();
  });

  it('says when the contact did not load', async () => {
    stubFetch({ 'GET /contacts/3': () => ({ status: 500, body: { detail: 'Server error.' } }) });
    renderDetail('/contacts/3');
    expect(await screen.findByRole('alert')).toHaveTextContent('This did not load.');
  });
});

describe('ContactForm errors', () => {
  it('shows the server field errors beside their fields, and the others above the buttons', async () => {
    const user = userEvent.setup();
    stubFetch({
      'GET /organizations': [],
      'POST /contacts': () => ({
        status: 422,
        body: {
          detail: 'Some values are not valid.',
          errors: [
            { field: 'email', message: 'This email is already in use.' },
            { field: 'other', message: 'Something else is wrong.' },
          ],
        },
      }),
    });
    renderWithProviders(<ContactForm open contact={null} onClose={vi.fn()} />);
    await user.type(screen.getByLabelText('Name'), 'Priya Shah');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(screen.getByLabelText('Email')).toHaveAccessibleDescription(
        'This email is already in use.',
      ),
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Something else is wrong.');
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  });

  it('says when the contact did not save', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    stubFetch({
      'GET /organizations': [],
      'POST /contacts': () => ({ status: 500, body: { detail: 'Server error.' } }),
    });
    renderWithProviders(<ContactForm open contact={null} onClose={onClose} />);
    await user.type(screen.getByLabelText('Name'), 'Priya Shah');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The contact did not save. Try again.',
    );
    expect(onClose).not.toHaveBeenCalled();
  });

  it('checks the phone and job title lengths', async () => {
    const user = userEvent.setup();
    stubFetch({ 'GET /organizations': [] });
    renderWithProviders(<ContactForm open contact={null} onClose={vi.fn()} />);
    await user.type(screen.getByLabelText('Name'), 'Priya Shah');
    await user.click(screen.getByLabelText('Phone'));
    await user.paste('1'.repeat(41));
    await user.click(screen.getByLabelText('Job title'));
    await user.paste('a'.repeat(201));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.getByLabelText('Phone')).toHaveFocus());
    expect(screen.getByLabelText('Phone')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Job title')).toHaveAccessibleDescription(
      'Use 200 characters or fewer.',
    );
  });

  it('changes the status', async () => {
    const user = userEvent.setup();
    const calls = stubFetch({ 'GET /organizations': [], 'POST /contacts': { id: 9 } });
    const onClose = vi.fn();
    renderWithProviders(<ContactForm open contact={null} onClose={onClose} />);
    await user.type(screen.getByLabelText('Name'), 'Priya Shah');
    await user.type(screen.getByLabelText('Email'), 'priya@northgate.example');
    await user.type(screen.getByLabelText('Job title'), 'Operations lead');
    await user.selectOptions(screen.getByLabelText('Status'), 'customer');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls.find((call) => call.method === 'POST')!.body).toEqual({
      name: 'Priya Shah',
      email: 'priya@northgate.example',
      phone: '',
      job_title: 'Operations lead',
      organization_id: null,
      status: 'customer',
    });
  });
});

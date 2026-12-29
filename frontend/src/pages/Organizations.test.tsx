import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { deleteFromDetailPage, renderWithProviders, stubFetch } from '../test/render';
import {
  INDUSTRY_SUGGESTIONS,
  OrganizationDetailPage,
  OrganizationForm,
  OrganizationsPage,
  organizationImpactText,
} from './Organizations';

// Local times, because the dates on a detail page show in the computer's own time zone (R27).
const ADDED_AT = new Date(2026, 10, 20, 9, 40).toISOString();
const CHANGED_AT = new Date(2026, 11, 2, 9, 40).toISOString();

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
        body: {
          detail: 'Some values are not valid.',
          errors: [{ field: 'website', message: 'Use 200 characters or fewer.' }],
        },
      }),
    });
    renderWithProviders(<OrganizationForm open organization={null} onClose={vi.fn()} />);
    await user.type(screen.getByLabelText('Name'), 'Tern');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(screen.getByLabelText('Website')).toHaveAccessibleDescription(
        'Use 200 characters or fewer.',
      ),
    );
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
        created_at: ADDED_AT,
        updated_at: ADDED_AT,
        created_by: 'Jane Smith',
        updated_by: 'Jane Smith',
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
      created_at: ADDED_AT,
      updated_at: ADDED_AT,
      created_by: 'Jane Smith',
      updated_by: 'Jane Smith',
    };
    renderWithProviders(<OrganizationForm open organization={organization} onClose={vi.fn()} />);
    await user.type(screen.getByLabelText('Industry'), 'Logistics');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.some((call) => call.method === 'PATCH')).toBe(true));
    expect(calls.find((call) => call.method === 'PATCH')!.body).toEqual({ industry: 'Logistics' });
  });
});

const NORTHGATE = {
  id: 2,
  name: 'Northgate Logistics',
  website: 'northgate.example',
  industry: 'Logistics',
  notes: 'Met at the depot fair.',
  contacts_count: 3,
  deals_count: 1,
  created_at: ADDED_AT,
  updated_at: ADDED_AT,
  created_by: 'Jane Smith',
  updated_by: 'Jane Smith',
};

const TERN = {
  ...NORTHGATE,
  id: 6,
  name: 'Tern Software',
  website: '',
  industry: '',
  notes: '',
  contacts_count: 0,
  deals_count: 0,
};

const CONTACT = {
  id: 3,
  name: 'Priya Shah',
  email: 'priya@northgate.example',
  phone: '',
  job_title: 'Operations lead',
  organization_id: 2,
  organization_name: 'Northgate Logistics',
  status: 'customer' as const,
  created_at: ADDED_AT,
  updated_at: ADDED_AT,
  created_by: 'Jane Smith',
  updated_by: 'Jane Smith',
};

const DEAL = {
  id: 7,
  name: 'Depot rollout',
  organization_id: 2,
  organization_name: 'Northgate Logistics',
  contact_id: 3,
  contact_name: 'Priya Shah',
  stage: 'negotiation' as const,
  value_cents: 1250050,
  probability: 70,
  expected_revenue_cents: 875035,
  close_date: '2026-11-20',
  position: 0,
  is_late: true,
  days_late: 1,
  created_at: ADDED_AT,
  updated_at: ADDED_AT,
  created_by: 'Jane Smith',
  updated_by: 'Jane Smith',
};

function renderDetail(route: string) {
  return renderWithProviders(
    <Routes>
      <Route path="/organizations/:id" element={<OrganizationDetailPage />} />
    </Routes>,
    { route },
  );
}

describe('organizationImpactText', () => {
  it('names what stays (R8)', () => {
    expect(organizationImpactText({ contacts: 4, deals: 1 })).toBe(
      'Its 4 contacts and 1 deal stay. They will no longer link to an organization.',
    );
  });

  it('says when only the organization is deleted', () => {
    expect(organizationImpactText({ contacts: 0, deals: 0 })).toBe(
      'It has no contacts or deals. Only the organization is deleted.',
    );
  });
});

describe('OrganizationsPage', () => {
  it('lists each organization with its counts and None for the empty fields', async () => {
    stubFetch({ 'GET /organizations': [NORTHGATE, TERN] });
    renderWithProviders(<OrganizationsPage />, { route: '/organizations' });
    const northgate = (await screen.findByRole('link', { name: 'Northgate Logistics' })).closest(
      'tr',
    )!;
    expect(northgate).toHaveTextContent('Logistics');
    expect(northgate).toHaveTextContent('northgate.example');
    expect(within(northgate).getByText('3')).toHaveClass('num');
    expect(within(northgate).getByText('1')).toHaveClass('num');
    const tern = screen.getByRole('link', { name: 'Tern Software' }).closest('tr')!;
    expect(within(tern).getAllByText('None')).toHaveLength(2);
    expect(document.title).toBe('Organizations · Accountable');
  });

  it('says when there are no organizations yet', async () => {
    stubFetch({ 'GET /organizations': [] });
    renderWithProviders(<OrganizationsPage />, { route: '/organizations' });
    expect(await screen.findByText('No organizations yet.')).toBeInTheDocument();
  });

  it('says when no organization matches the search', async () => {
    stubFetch({ 'GET /organizations': [] });
    renderWithProviders(<OrganizationsPage />, { route: '/organizations?q=zzz' });
    expect(await screen.findByText('No organizations match this search.')).toBeInTheDocument();
    expect(screen.getByLabelText('Search organizations')).toHaveValue('zzz');
  });

  it('says when the list did not load', async () => {
    stubFetch({ 'GET /organizations': () => ({ status: 500, body: { detail: 'Server error.' } }) });
    renderWithProviders(<OrganizationsPage />, { route: '/organizations' });
    expect(await screen.findByRole('alert')).toHaveTextContent('This did not load.');
  });

  it('opens an empty form to add an organization and closes it on Cancel', async () => {
    const user = userEvent.setup();
    stubFetch({ 'GET /organizations': [NORTHGATE] });
    renderWithProviders(<OrganizationsPage />, { route: '/organizations' });
    await user.click(screen.getByRole('button', { name: 'Add organization' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add organization' });
    expect(within(dialog).getByLabelText('Name')).toHaveValue('');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('opens the form on a row to edit that organization', async () => {
    const user = userEvent.setup();
    stubFetch({ 'GET /organizations': [NORTHGATE] });
    renderWithProviders(<OrganizationsPage />, { route: '/organizations' });
    await user.click(await screen.findByRole('button', { name: 'Edit Northgate Logistics' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit Northgate Logistics' });
    expect(within(dialog).getByLabelText('Name')).toHaveValue('Northgate Logistics');
    expect(within(dialog).getByLabelText('Website')).toHaveValue('northgate.example');
    expect(within(dialog).getByLabelText('Industry')).toHaveValue('Logistics');
    expect(within(dialog).getByLabelText('Notes')).toHaveValue('Met at the depot fair.');
  });

  it('deletes a row after showing what the delete does', async () => {
    const user = userEvent.setup();
    const calls = stubFetch({
      'GET /organizations': [NORTHGATE],
      'GET /organizations/2/delete-impact': { contacts: 3, deals: 1 },
      'DELETE /organizations/2': () => ({ status: 204, body: null }),
    });
    renderWithProviders(<OrganizationsPage />, { route: '/organizations' });
    await user.click(await screen.findByRole('button', { name: 'Delete Northgate Logistics' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete Northgate Logistics?' });
    expect(dialog).toHaveTextContent(
      'Its 3 contacts and 1 deal stay. They will no longer link to an organization.',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(calls.some((call) => call.method === 'DELETE' && call.path === '/organizations/2')).toBe(
      true,
    );
  });

  it('keeps the general message when the impact did not load', async () => {
    const user = userEvent.setup();
    stubFetch({
      'GET /organizations': [NORTHGATE],
      'GET /organizations/2/delete-impact': () => ({
        status: 500,
        body: { detail: 'Server error.' },
      }),
    });
    renderWithProviders(<OrganizationsPage />, { route: '/organizations' });
    await user.click(await screen.findByRole('button', { name: 'Delete Northgate Logistics' }));
    expect(
      await screen.findByRole('dialog', { name: 'Delete Northgate Logistics?' }),
    ).toHaveTextContent(
      'Its contacts and deals stay. They will no longer link to an organization.',
    );
  });
});

describe('OrganizationDetailPage view', () => {
  it('shows the fields, the contacts and the deals', async () => {
    stubFetch({
      'GET /organizations/2': {
        ...NORTHGATE,
        contacts: [
          CONTACT,
          { ...CONTACT, id: 4, name: 'Ola Nordmann', job_title: '', email: 'ola@example.com' },
          { ...CONTACT, id: 5, name: 'Kim Lee', job_title: '', email: '', status: 'lead' },
        ],
        deals: [DEAL, { ...DEAL, id: 8, name: 'Second depot', is_late: false, days_late: 0 }],
      },
    });
    renderDetail('/organizations/2');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Northgate Logistics' }),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'Organizations' })).toHaveAttribute(
      'href',
      '/organizations',
    );
    const details = screen.getByRole('region', { name: 'Details' });
    expect(details).toHaveTextContent('Logistics');
    expect(details).toHaveTextContent('northgate.example');
    expect(details).toHaveTextContent('Met at the depot fair.');

    const contacts = screen.getByRole('region', { name: 'Contacts' });
    expect(contacts).toHaveTextContent('3 contacts');
    // Each contact shows its job title, else its email, else "No job title".
    const priya = within(contacts).getByRole('link', { name: 'Priya Shah' }).closest('li')!;
    expect(priya).toHaveTextContent('Operations lead');
    expect(within(priya).getByText('Customer')).toBeInTheDocument();
    expect(
      within(contacts).getByRole('link', { name: 'Ola Nordmann' }).closest('li'),
    ).toHaveTextContent('ola@example.com');
    expect(within(contacts).getByRole('link', { name: 'Kim Lee' }).closest('li')).toHaveTextContent(
      'No job title',
    );

    const deals = screen.getByRole('region', { name: 'Deals' });
    expect(deals).toHaveTextContent('2 deals, values in USD');
    const depot = within(deals).getByRole('link', { name: 'Depot rollout' }).closest('li')!;
    expect(depot).toHaveTextContent('$12,500.50, closes 20 Nov 2026');
    expect(within(depot).getByText('Late, 1 day')).toBeInTheDocument();
    expect(within(depot).getByText('Negotiation')).toBeInTheDocument();
    const second = within(deals).getByRole('link', { name: 'Second depot' }).closest('li')!;
    expect(within(second).queryByText(/Late/)).toBeNull();
  });

  it('says who added the record and who last changed it (R27)', async () => {
    const changed = { updated_at: CHANGED_AT, updated_by: 'Sam Lee' };
    stubFetch({ 'GET /organizations/2': { ...NORTHGATE, ...changed, contacts: [], deals: [] } });
    renderDetail('/organizations/2');
    const details = await screen.findByRole('region', { name: 'Details' });
    expect(within(details).getByText('Added by Jane Smith on 20 Nov 2026')).toBeInTheDocument();
    expect(within(details).getByText('Last changed by Sam Lee on 2 Dec 2026')).toBeInTheDocument();
  });

  it('shows None for the empty fields and says when there are no contacts or deals', async () => {
    stubFetch({ 'GET /organizations/6': { ...TERN, contacts: [], deals: [] } });
    renderDetail('/organizations/6');
    const details = await screen.findByRole('region', { name: 'Details' });
    expect(within(details).getAllByText('None')).toHaveLength(3);
    expect(screen.getByText('No contacts at this organization.')).toBeInTheDocument();
    expect(screen.getByText('No deals with this organization.')).toBeInTheDocument();
  });

  it('opens the edit form', async () => {
    const user = userEvent.setup();
    stubFetch({ 'GET /organizations/2': { ...NORTHGATE, contacts: [], deals: [] } });
    renderDetail('/organizations/2');
    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit Northgate Logistics' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('shows the not-found page for an address that cannot name an organization, without asking (R2)', () => {
    const calls = stubFetch({});
    renderDetail('/organizations/1.5');
    expect(screen.getByRole('heading', { name: 'Organization not found' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Back to Organizations' })).toHaveAttribute(
      'href',
      '/organizations',
    );
    expect(calls).toEqual([]);
  });

  it('shows the not-found page when the organization does not exist', async () => {
    stubFetch({ 'GET /organizations/99': () => ({ status: 404, body: { detail: 'Not found.' } }) });
    renderDetail('/organizations/99');
    expect(await screen.findByRole('heading', { name: 'Organization not found' })).toBeVisible();
  });

  it('says when the organization did not load', async () => {
    stubFetch({
      'GET /organizations/2': () => ({ status: 500, body: { detail: 'Server error.' } }),
    });
    renderDetail('/organizations/2');
    expect(await screen.findByRole('alert')).toHaveTextContent('This did not load.');
  });
});

describe('OrganizationForm save errors', () => {
  it('shows a server error for a field the form does not have above the buttons', async () => {
    const user = userEvent.setup();
    stubFetch({
      'POST /organizations': () => ({
        status: 422,
        body: {
          detail: 'Some values are not valid.',
          errors: [{ field: 'other', message: 'Something else is wrong.' }],
        },
      }),
    });
    renderWithProviders(<OrganizationForm open organization={null} onClose={vi.fn()} />);
    await user.type(screen.getByLabelText('Name'), 'Tern');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Something else is wrong.');
  });

  it('says when the organization did not save', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    stubFetch({
      'POST /organizations': () => ({ status: 500, body: { detail: 'Server error.' } }),
    });
    renderWithProviders(<OrganizationForm open organization={null} onClose={onClose} />);
    await user.type(screen.getByLabelText('Name'), 'Tern');
    await user.type(screen.getByLabelText('Website'), 'tern.example');
    await user.type(screen.getByLabelText('Notes'), 'Warm lead.');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The organization did not save. Try again.',
    );
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('offers the industry suggestions', () => {
    stubFetch({});
    renderWithProviders(<OrganizationForm open organization={null} onClose={vi.fn()} />);
    expect(screen.getByLabelText('Industry')).toHaveAttribute('list', 'industry-options');
    const options = document.querySelectorAll('#industry-options option');
    expect([...options].map((option) => option.getAttribute('value'))).toEqual(
      INDUSTRY_SUGGESTIONS,
    );
  });
});

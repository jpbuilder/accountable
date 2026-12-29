import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Deal } from '../api';
import { addDays, todayIso } from '../format';
import { ME, deleteFromDetailPage, renderWithProviders, stubFetch } from '../test/render';
import { Route, Routes } from 'react-router';
import {
  DealDetailPage,
  DealForm,
  DealsPage,
  dealImpactText,
  defaultCloseDate,
  validateDeal,
} from './Deals';

// Local times, because the dates on a detail page show in the computer's own time zone (R27).
const ADDED_AT = new Date(2026, 10, 20, 9, 40).toISOString();
const CHANGED_AT = new Date(2026, 11, 2, 9, 40).toISOString();

/** Today for the team that ME belongs to. */
const today = () => todayIso(ME.timezone);

const DEAL: Deal = {
  id: 3,
  name: 'Summit pilot renewal',
  organization_id: null,
  organization_name: null,
  contact_id: null,
  contact_name: null,
  stage: 'proposal',
  value_cents: 6_400_000,
  probability: 45,
  expected_revenue_cents: 2_880_000,
  close_date: '2027-01-15',
  position: 0,
  is_late: false,
  days_late: 0,
  created_at: ADDED_AT,
  updated_at: ADDED_AT,
  created_by: 'Jane Smith',
  updated_by: 'Jane Smith',
};

describe('DealForm', () => {
  it('starts a new deal at New, with a close date 30 days out', async () => {
    stubFetch({});
    renderWithProviders(<DealForm open deal={null} onClose={vi.fn()} />);
    expect(screen.getByLabelText('Stage')).toHaveValue('new');
    await waitFor(() =>
      expect(screen.getByLabelText('Close date')).toHaveValue(addDays(today(), 30)),
    );
    expect(screen.getByLabelText('Probability of close, %')).toHaveValue(10);
  });

  it('shows each error beside its field', async () => {
    const user = userEvent.setup();
    stubFetch({});
    renderWithProviders(<DealForm open deal={null} onClose={vi.fn()} />);
    await user.type(screen.getByLabelText('Value, USD'), '12.345');
    await user.clear(screen.getByLabelText('Probability of close, %'));
    await user.type(screen.getByLabelText('Probability of close, %'), '120');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByLabelText('Name')).toHaveAccessibleDescription('Enter a name.');
    expect(screen.getByLabelText('Value, USD')).toHaveAccessibleDescription(
      'Enter an amount such as 12500 or 12500.50.',
    );
    expect(screen.getByLabelText('Probability of close, %')).toHaveAccessibleDescription(
      /Enter a whole number from 0 to 100./,
    );
    await waitFor(() => expect(screen.getByLabelText('Name')).toHaveFocus());
  });

  it('sends the value in cents and the trimmed name', async () => {
    const user = userEvent.setup();
    const calls = stubFetch({ 'POST /deals': { id: 1 } });
    const onClose = vi.fn();
    renderWithProviders(<DealForm open deal={null} onClose={onClose} />);
    await user.type(screen.getByLabelText('Name'), ' Depot software ');
    await user.type(screen.getByLabelText('Value, USD'), '$12,500.50');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const body = calls.find((call) => call.method === 'POST')!.body as Record<string, unknown>;
    expect(body).toMatchObject({ name: 'Depot software', stage: 'new', value_cents: 1_250_050 });
    // The probability was not typed, so the server gives the stage's usual one.
    expect(body).not.toHaveProperty('probability');
  });

  it('on a stage change sends only the stage, so the usual probability and the close date rules apply', async () => {
    const user = userEvent.setup();
    const calls = stubFetch({ 'PATCH /deals/3': { ...DEAL, stage: 'won' } });
    const onClose = vi.fn();
    renderWithProviders(<DealForm open deal={DEAL} onClose={onClose} />);
    await user.selectOptions(screen.getByLabelText('Stage'), 'won');
    expect(screen.getByLabelText('Probability of close, %')).toHaveValue(100);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls.find((call) => call.method === 'PATCH')!.body).toEqual({ stage: 'won' });
  });

  it('keeps a probability typed in the same save', async () => {
    const user = userEvent.setup();
    const calls = stubFetch({ 'PATCH /deals/3': DEAL });
    const onClose = vi.fn();
    renderWithProviders(<DealForm open deal={DEAL} onClose={onClose} />);
    await user.selectOptions(screen.getByLabelText('Stage'), 'negotiation');
    await user.clear(screen.getByLabelText('Probability of close, %'));
    await user.type(screen.getByLabelText('Probability of close, %'), '60');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls.find((call) => call.method === 'PATCH')!.body).toEqual({
      stage: 'negotiation',
      probability: 60,
    });
  });

  it('fixes the stage when adding to a pipeline column', () => {
    stubFetch({});
    renderWithProviders(<DealForm open deal={null} onClose={vi.fn()} fixedStage="proposal" />);
    expect(screen.getByRole('heading', { name: 'Add deal to Proposal' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Stage')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Probability of close, %')).toHaveValue(50);
  });
});

describe('DealDetailPage', () => {
  it('deleting the deal goes back to the list', async () => {
    // The page goes back to the list without asking for the deleted record again: that would be a
    // 404, which the browser logs as a console error (criterion 8).
    const after = await deleteFromDetailPage({
      page: <DealDetailPage />,
      list: '/deals',
      id: 5,
      detail: { ...DEAL, id: 5, organization: null, contact: null },
      impact: { activities: 0, stage_changes: 0 },
    });
    expect(after.filter((call) => call.path.startsWith('/deals/5'))).toEqual([]);
  });
});

describe('the close date a new deal starts with (R14, decision 15)', () => {
  it('is today for a deal added in the Won or Lost column', async () => {
    stubFetch({});
    renderWithProviders(<DealForm open deal={null} onClose={vi.fn()} fixedStage="won" />);
    await waitFor(() => expect(screen.getByLabelText('Close date')).toHaveValue(today()));
  });

  it('follows the stage until a date is typed', async () => {
    const user = userEvent.setup();
    stubFetch({});
    renderWithProviders(<DealForm open deal={null} onClose={vi.fn()} />);
    const close = screen.getByLabelText('Close date');
    await user.selectOptions(screen.getByLabelText('Stage'), 'lost');
    await waitFor(() => expect(close).toHaveValue(today()));
    await user.selectOptions(screen.getByLabelText('Stage'), 'proposal');
    expect(close).toHaveValue(addDays(today(), 30));
    await user.clear(close);
    await user.type(close, '2027-03-01');
    await user.selectOptions(screen.getByLabelText('Stage'), 'won');
    expect(close).toHaveValue('2027-03-01');
  });
});

describe("the team's day, when the computer's is different (R30)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  // Two zones on different days at this moment, so the computer's own day can't pass for both.
  it.each([
    ['Pacific/Pago_Pago', '2026-11-22', '2026-12-22'],
    ['Pacific/Kiritimati', '2026-11-24', '2026-12-24'],
  ])('in %s, a new deal closes 30 days from %s', async (timezone, day, later) => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-23T10:30:00Z') });
    const user = userEvent.setup();
    stubFetch({ 'GET /me': { ...ME, timezone } });
    renderWithProviders(<DealForm open deal={null} onClose={vi.fn()} />);
    const close = screen.getByLabelText('Close date');
    // Blank until the zone is known, never the computer's date.
    expect(close).toHaveValue('');
    await waitFor(() => expect(close).not.toHaveValue(''));
    expect(close).toHaveValue(later);
    await user.selectOptions(screen.getByLabelText('Stage'), 'won');
    expect(close).toHaveValue(day);
  });

  it('leaves the date to the server when the time zone did not load', async () => {
    const user = userEvent.setup();
    const calls = stubFetch({
      'GET /me': () => ({ status: 500, body: { detail: 'Error' } }),
      'POST /deals': { id: 1 },
    });
    const onClose = vi.fn();
    renderWithProviders(<DealForm open deal={null} onClose={onClose} />);
    await user.type(screen.getByLabelText('Name'), 'Depot');
    await user.type(screen.getByLabelText('Value, USD'), '100');
    expect(screen.getByLabelText('Close date')).toHaveValue('');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const body = calls.find((call) => call.method === 'POST')!.body;
    expect(body).toMatchObject({ name: 'Depot', stage: 'new' });
    expect(body).not.toHaveProperty('close_date');
  });

  it('still asks for a date that was typed and then cleared', async () => {
    const user = userEvent.setup();
    const calls = stubFetch({});
    renderWithProviders(<DealForm open deal={null} onClose={vi.fn()} />);
    const close = screen.getByLabelText('Close date');
    await waitFor(() => expect(close).not.toHaveValue(''));
    await user.type(screen.getByLabelText('Name'), 'Depot');
    await user.type(screen.getByLabelText('Value, USD'), '100');
    await user.clear(close);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(close).toHaveAccessibleDescription('Enter a close date.');
    expect(calls.some((call) => call.method === 'POST')).toBe(false);
  });
});

describe('the deals table', () => {
  it('says the amounts are in US dollars (R24)', async () => {
    stubFetch({ 'GET /deals': [DEAL] });
    renderWithProviders(<DealsPage />);
    expect(await screen.findByRole('columnheader', { name: /^Value, USD/ })).toBeInTheDocument();
    expect(
      screen.getByRole('columnheader', { name: /^Expected revenue, USD/ }),
    ).toBeInTheDocument();
  });
});

describe('a deal detail address', () => {
  it.each(['/deals/abc', '/deals/1.5', '/deals/0'])(
    '%s shows Deal not found without asking the server',
    async (path) => {
      const calls = stubFetch({});
      renderWithProviders(
        <Routes>
          <Route path="/deals/:id" element={<DealDetailPage />} />
        </Routes>,
        { route: path },
      );
      expect(
        await screen.findByRole('heading', { level: 1, name: 'Deal not found' }),
      ).toBeInTheDocument();
      expect(calls.filter((call) => call.path.startsWith('/deals/'))).toEqual([]);
    },
  );

  it('a follow-up whose Done does not save says so', async () => {
    const user = userEvent.setup();
    const entry = {
      kind: 'activity',
      id: 9,
      at: '2026-11-20T10:00:00Z',
      record_type: 'deal',
      record_id: 5,
      record_name: 'Summit pilot renewal',
      activity: {
        id: 9,
        type: 'call',
        contact_id: null,
        deal_id: 5,
        description: 'Call about the renewal',
        occurred_at: '2026-11-20T10:00:00Z',
        follow_up_date: '2026-11-25',
        is_done: false,
        created_at: ADDED_AT,
        updated_at: ADDED_AT,
        created_by: 'Jane Smith',
        updated_by: 'Jane Smith',
      },
      from_stage: null,
      to_stage: null,
    };
    stubFetch({
      'GET /deals/5': { ...DEAL, id: 5, organization: null, contact: null },
      'GET /deals/5/timeline': [entry],
      'PATCH /activities/9': () => ({ status: 500, body: { detail: 'Error' } }),
    });
    renderWithProviders(
      <Routes>
        <Route path="/deals/:id" element={<DealDetailPage />} />
      </Routes>,
      { route: '/deals/5' },
    );
    const done = await screen.findByRole('checkbox', { name: 'Done' });
    await user.click(done);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The follow-up did not save. Try again.',
    );
    expect(done).not.toBeChecked();
  });
});

const LINKED: Deal = {
  ...DEAL,
  id: 7,
  name: 'Depot rollout',
  organization_id: 2,
  organization_name: 'Depot Co',
  contact_id: 4,
  contact_name: 'Ana Ruiz',
  is_late: true,
  days_late: 3,
};

const ORGANIZATIONS = [
  { id: 2, name: 'Depot Co' },
  { id: 6, name: 'Summit Ltd' },
];
const CONTACTS = [
  { id: 4, name: 'Ana Ruiz', organization_name: 'Depot Co' },
  { id: 8, name: 'Ben Ode', organization_name: null },
];

describe('the delete message (R8)', () => {
  it('names what goes with the deal', () => {
    expect(dealImpactText({ activities: 5, stage_changes: 2 })).toBe(
      'Its 5 activities and 2 stage changes will be deleted.',
    );
  });

  it('says when only the deal goes', () => {
    expect(dealImpactText({ activities: 0, stage_changes: 0 })).toBe(
      'It has no activities or stage changes. Only the deal is deleted.',
    );
  });
});

describe('validateDeal', () => {
  const valid = {
    name: 'Depot',
    stage: 'new' as const,
    value: '100',
    probability: '',
    close_date: '2027-01-01',
    organization_id: '',
    contact_id: '',
  };

  it('accepts a blank probability, which leaves the stage default', () => {
    expect(validateDeal(valid)).toEqual({});
  });

  it('asks for a value, a value in range and a close date', () => {
    expect(validateDeal({ ...valid, value: ' ', close_date: '' })).toEqual({
      value_cents: 'Enter a value in US dollars.',
      close_date: 'Enter a close date.',
    });
    expect(validateDeal({ ...valid, value: '100000000.01' })).toEqual({
      value_cents: 'Enter a value from $0 to $100,000,000.',
    });
    expect(validateDeal({ ...valid, value: '100000000' })).toEqual({});
  });

  it('wants a whole probability', () => {
    expect(validateDeal({ ...valid, probability: '4.5' })).toEqual({
      probability: 'Enter a whole number from 0 to 100.',
    });
  });
});

describe('defaultCloseDate (R14, decision 15)', () => {
  it("keeps the deal's own date at its own stage, even Won", () => {
    const won = { ...DEAL, stage: 'won' as const };
    expect(defaultCloseDate('won', won, ME.timezone)).toBe(DEAL.close_date);
  });

  it("keeps the deal's own date when it moves to another open stage", () => {
    expect(defaultCloseDate('negotiation', DEAL, ME.timezone)).toBe(DEAL.close_date);
  });

  it('is today when the deal moves to Won or Lost', () => {
    expect(defaultCloseDate('lost', DEAL, ME.timezone)).toBe(today());
  });

  it("is blank until the team's time zone is known, when it depends on today", () => {
    expect(defaultCloseDate('new', null, undefined)).toBe('');
    expect(defaultCloseDate('won', DEAL, undefined)).toBe('');
    expect(defaultCloseDate('negotiation', DEAL, undefined)).toBe(DEAL.close_date);
  });
});

describe('editing a deal', () => {
  it('opens on the deal and its organization and contact', async () => {
    stubFetch({ 'GET /organizations': ORGANIZATIONS, 'GET /contacts': CONTACTS });
    renderWithProviders(<DealForm open deal={LINKED} onClose={vi.fn()} />);
    expect(screen.getByRole('heading', { name: 'Edit Depot rollout' })).toBeInTheDocument();
    expect(screen.getByLabelText('Value, USD')).toHaveValue('64000.00');
    expect(await screen.findByRole('option', { name: 'Ana Ruiz (Depot Co)' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Ben Ode' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('Organization')).toHaveValue('2'));
    expect(screen.getByLabelText('Main contact')).toHaveValue('4');
  });

  it('sends every changed field, and a typed close date', async () => {
    const user = userEvent.setup();
    const calls = stubFetch({
      'GET /organizations': ORGANIZATIONS,
      'GET /contacts': CONTACTS,
      'PATCH /deals/7': LINKED,
    });
    const onClose = vi.fn();
    renderWithProviders(<DealForm open deal={LINKED} onClose={onClose} />);
    await screen.findByRole('option', { name: 'Ben Ode' });
    await user.clear(screen.getByLabelText('Name'));
    await user.type(screen.getByLabelText('Name'), 'Depot rollout phase 2');
    await user.clear(screen.getByLabelText('Value, USD'));
    await user.type(screen.getByLabelText('Value, USD'), '70000');
    await user.clear(screen.getByLabelText('Close date'));
    await user.type(screen.getByLabelText('Close date'), '2027-02-01');
    await user.selectOptions(screen.getByLabelText('Organization'), '6');
    await user.selectOptions(screen.getByLabelText('Main contact'), '');
    await user.clear(screen.getByLabelText('Probability of close, %'));
    await user.type(screen.getByLabelText('Probability of close, %'), '55');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls.find((call) => call.method === 'PATCH')!.body).toEqual({
      name: 'Depot rollout phase 2',
      value_cents: 7_000_000,
      close_date: '2027-02-01',
      organization_id: 6,
      contact_id: null,
      probability: 55,
    });
  });

  it('sends nothing for a typed probability and close date left as they were', async () => {
    const user = userEvent.setup();
    const calls = stubFetch({ 'PATCH /deals/3': DEAL });
    const onClose = vi.fn();
    renderWithProviders(<DealForm open deal={DEAL} onClose={onClose} />);
    const probability = screen.getByLabelText('Probability of close, %');
    await user.clear(probability);
    await user.type(probability, '45');
    const close = screen.getByLabelText('Close date');
    await user.clear(close);
    await user.type(close, DEAL.close_date);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls.find((call) => call.method === 'PATCH')!.body).toEqual({});
  });

  it("shows the deal's own probability again when it goes back to its stage", async () => {
    const user = userEvent.setup();
    stubFetch({});
    renderWithProviders(<DealForm open deal={DEAL} onClose={vi.fn()} />);
    const probability = screen.getByLabelText('Probability of close, %');
    await user.selectOptions(screen.getByLabelText('Stage'), 'negotiation');
    expect(probability).toHaveValue(75);
    await user.selectOptions(screen.getByLabelText('Stage'), 'proposal');
    expect(probability).toHaveValue(45);
  });
});

describe('a deal that does not save', () => {
  it("puts the server's errors beside their fields", async () => {
    const user = userEvent.setup();
    stubFetch({
      'POST /deals': () => ({
        status: 422,
        body: { detail: 'Invalid', errors: [{ field: 'name', message: 'That name is taken.' }] },
      }),
    });
    const onClose = vi.fn();
    renderWithProviders(<DealForm open deal={null} onClose={onClose} />);
    await user.type(screen.getByLabelText('Name'), 'Depot');
    await user.type(screen.getByLabelText('Value, USD'), '100');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(screen.getByLabelText('Name')).toHaveAccessibleDescription('That name is taken.'),
    );
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('shows a stage error for the whole form when the stage is fixed', async () => {
    const user = userEvent.setup();
    stubFetch({
      'POST /deals': () => ({
        status: 422,
        body: { detail: 'Invalid', errors: [{ field: 'stage', message: 'Pick a stage.' }] },
      }),
    });
    renderWithProviders(<DealForm open deal={null} onClose={vi.fn()} fixedStage="qualified" />);
    await user.type(screen.getByLabelText('Name'), 'Depot');
    await user.type(screen.getByLabelText('Value, USD'), '100');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Pick a stage.');
  });

  it('says so when the save fails for another reason', async () => {
    const user = userEvent.setup();
    stubFetch({ 'POST /deals': () => ({ status: 500, body: { detail: 'Error' } }) });
    renderWithProviders(<DealForm open deal={null} onClose={vi.fn()} />);
    await user.type(screen.getByLabelText('Name'), 'Depot');
    await user.type(screen.getByLabelText('Value, USD'), '100');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The deal did not save. Try again.');
  });
});

describe('the deals list (R6)', () => {
  it('links each deal, its organization and contact, and marks a late one', async () => {
    stubFetch({ 'GET /deals': [LINKED, DEAL] });
    renderWithProviders(<DealsPage />);
    expect(await screen.findByRole('link', { name: 'Depot rollout' })).toHaveAttribute(
      'href',
      '/deals/7',
    );
    expect(screen.getByRole('link', { name: 'Depot Co' })).toHaveAttribute(
      'href',
      '/organizations/2',
    );
    expect(screen.getByRole('link', { name: 'Ana Ruiz' })).toHaveAttribute('href', '/contacts/4');
    expect(screen.getByText('Late, 3 days')).toBeInTheDocument();
    expect(screen.getAllByText('None')).toHaveLength(2);
    // The table doesn't show a person (R27).
    expect(screen.queryByText(/Jane Smith/)).toBeNull();
  });

  it('says when there are no deals yet, and when none match', async () => {
    const user = userEvent.setup();
    stubFetch({ 'GET /deals': [] });
    renderWithProviders(<DealsPage />);
    expect(await screen.findByText('No deals yet.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Won' }));
    expect(await screen.findByText('No deals match.')).toBeInTheDocument();
  });

  it('opens the form to add a deal, and to edit one', async () => {
    const user = userEvent.setup();
    stubFetch({ 'GET /deals': [DEAL] });
    renderWithProviders(<DealsPage />);
    await user.click(await screen.findByRole('button', { name: 'Edit Summit pilot renewal' }));
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByRole('heading', { name: 'Edit Summit pilot renewal' }),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await user.click(screen.getByRole('button', { name: 'Add deal' }));
    expect(
      within(await screen.findByRole('dialog')).getByRole('heading', { name: 'Add deal' }),
    ).toBeInTheDocument();
  });

  it('asks before deleting, with a general message when the counts do not load', async () => {
    const user = userEvent.setup();
    const calls = stubFetch({
      'GET /deals': [DEAL],
      'GET /deals/3/delete-impact': () => ({ status: 500, body: { detail: 'Error' } }),
      'DELETE /deals/3': () => ({ status: 204, body: null }),
    });
    renderWithProviders(<DealsPage />);
    await user.click(await screen.findByRole('button', { name: 'Delete Summit pilot renewal' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Its activities and stage changes will be deleted.');
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(calls.some((call) => call.method === 'DELETE')).toBe(true));
  });
});

describe('the deal detail page', () => {
  function renderDetail() {
    return renderWithProviders(
      <Routes>
        <Route path="/deals/:id" element={<DealDetailPage />} />
      </Routes>,
      { route: '/deals/7' },
    );
  }

  it('shows the details, with links to the organization and contact', async () => {
    stubFetch({
      'GET /deals/7': {
        ...LINKED,
        organization: { id: 2, name: 'Depot Co' },
        contact: { id: 4, name: 'Ana Ruiz' },
      },
    });
    renderDetail();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Depot rollout' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Depot Co' })).toHaveAttribute(
      'href',
      '/organizations/2',
    );
    expect(screen.getByRole('link', { name: 'Ana Ruiz' })).toHaveAttribute('href', '/contacts/4');
    expect(screen.getByText('Late, 3 days')).toBeInTheDocument();
  });

  it('says who added the deal and who last changed it (R27)', async () => {
    stubFetch({
      'GET /deals/7': {
        ...LINKED,
        updated_at: CHANGED_AT,
        updated_by: 'Sam Lee',
        organization: null,
        contact: null,
      },
    });
    renderDetail();
    const details = await screen.findByRole('region', { name: 'Details' });
    expect(within(details).getByText('Added by Jane Smith on 20 Nov 2026')).toBeInTheDocument();
    expect(within(details).getByText('Last changed by Sam Lee on 2 Dec 2026')).toBeInTheDocument();
  });

  it('opens the form to edit the deal', async () => {
    const user = userEvent.setup();
    stubFetch({ 'GET /deals/7': { ...LINKED, organization: null, contact: null } });
    renderDetail();
    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    expect(
      within(await screen.findByRole('dialog')).getByRole('heading', {
        name: 'Edit Depot rollout',
      }),
    ).toBeInTheDocument();
  });

  it('says Deal not found for a deal the server does not have', async () => {
    stubFetch({ 'GET /deals/7': () => ({ status: 404, body: { detail: 'Not found.' } }) });
    renderDetail();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Deal not found' }),
    ).toBeInTheDocument();
  });
});

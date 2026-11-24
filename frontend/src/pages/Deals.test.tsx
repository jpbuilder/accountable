import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Deal } from '../api';
import { addDays, todayIso } from '../format';
import { deleteFromDetailPage, renderWithProviders, stubFetch } from '../test/render';
import { Route, Routes } from 'react-router';
import { DealDetailPage, DealForm, DealsPage } from './Deals';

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
  created_at: '',
  updated_at: '',
};

describe('DealForm', () => {
  it('starts a new deal at New, with a close date 30 days out', () => {
    stubFetch({});
    renderWithProviders(<DealForm open deal={null} onClose={vi.fn()} />);
    expect(screen.getByLabelText('Stage')).toHaveValue('new');
    expect(screen.getByLabelText('Close date')).toHaveValue(addDays(todayIso(), 30));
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
    expect(screen.getByLabelText('Value, USD')).toHaveAccessibleDescription('Enter an amount such as 12500 or 12500.50.');
    expect(screen.getByLabelText('Probability of close, %')).toHaveAccessibleDescription(/Enter a whole number from 0 to 100./);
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
    expect(calls.find((call) => call.method === 'PATCH')!.body).toEqual({ stage: 'negotiation', probability: 60 });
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
  it('is today for a deal added in the Won or Lost column', () => {
    stubFetch({});
    renderWithProviders(<DealForm open deal={null} onClose={vi.fn()} fixedStage="won" />);
    expect(screen.getByLabelText('Close date')).toHaveValue(todayIso());
  });

  it('follows the stage until a date is typed', async () => {
    const user = userEvent.setup();
    stubFetch({});
    renderWithProviders(<DealForm open deal={null} onClose={vi.fn()} />);
    const close = screen.getByLabelText('Close date');
    await user.selectOptions(screen.getByLabelText('Stage'), 'lost');
    expect(close).toHaveValue(todayIso());
    await user.selectOptions(screen.getByLabelText('Stage'), 'proposal');
    expect(close).toHaveValue(addDays(todayIso(), 30));
    await user.clear(close);
    await user.type(close, '2027-03-01');
    await user.selectOptions(screen.getByLabelText('Stage'), 'won');
    expect(close).toHaveValue('2027-03-01');
  });
});

describe('the deals table', () => {
  it('says the amounts are in US dollars (R24)', async () => {
    stubFetch({ 'GET /deals': [DEAL] });
    renderWithProviders(<DealsPage />);
    expect(await screen.findByRole('columnheader', { name: /^Value, USD/ })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /^Expected revenue, USD/ })).toBeInTheDocument();
  });
});

describe('a deal detail address', () => {
  it.each(['/deals/abc', '/deals/1.5', '/deals/0'])('%s shows Deal not found without asking the server', async (path) => {
    const calls = stubFetch({});
    renderWithProviders(
      <Routes>
        <Route path="/deals/:id" element={<DealDetailPage />} />
      </Routes>,
      { route: path },
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Deal not found' })).toBeInTheDocument();
    expect(calls.filter((call) => call.path.startsWith('/deals/'))).toEqual([]);
  });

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
        created_at: '',
        updated_at: '',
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
    expect(await screen.findByRole('alert')).toHaveTextContent('The follow-up did not save. Try again.');
    expect(done).not.toBeChecked();
  });
});

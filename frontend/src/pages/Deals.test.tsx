import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Deal } from '../api';
import { addDays, todayIso } from '../format';
import { deleteFromDetailPage, renderWithProviders, stubFetch } from '../test/render';
import { DealDetailPage, DealForm } from './Deals';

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

import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { DashboardData } from '../api';
import { renderWithProviders, stubFetch } from '../test/render';
import { DashboardPage, roundTicks } from './Dashboard';

const MONTHS = [
  '2025-12',
  '2026-01',
  '2026-02',
  '2026-03',
  '2026-04',
  '2026-05',
  '2026-06',
  '2026-07',
  '2026-08',
  '2026-09',
  '2026-10',
  '2026-11',
];

const DATA: DashboardData = {
  today: '2026-11-23',
  revenue_won: { value_cents: 70_600_000, count: 30 },
  deals_won: { count: 30 },
  open_pipeline: { value_cents: 55_020_000, count: 22 },
  expected_revenue: { value_cents: 24_729_049, count: 22 },
  months: MONTHS.map((month, index) => ({
    month,
    revenue_cents: index === 5 ? 0 : 1_000_000 * (index + 1),
    deals_won: index === 5 ? 0 : 2,
  })),
  open_by_stage: [
    { stage: 'new', count: 8, value_cents: 9_440_000 },
    { stage: 'qualified', count: 6, value_cents: 11_700_000 },
    { stage: 'proposal', count: 5, value_cents: 18_200_000 },
    { stage: 'negotiation', count: 3, value_cents: 15_680_000 },
  ],
  funnel: [
    { stage: 'new', count: 52 },
    { stage: 'qualified', count: 44 },
    { stage: 'proposal', count: 38 },
    { stage: 'negotiation', count: 33 },
    { stage: 'won', count: 30 },
  ],
  follow_ups: [
    {
      activity_id: 11,
      description: 'Call Priya Shah about the depot quote',
      type: 'call',
      follow_up_date: '2026-11-19',
      bucket: 'overdue',
      days: 4,
      record_type: 'contact',
      record_id: 3,
      record_name: 'Priya Shah',
      organization_name: 'Northgate Logistics',
    },
    {
      activity_id: 12,
      description: 'Demo for facilities team',
      type: 'note',
      follow_up_date: '2026-11-24',
      bucket: 'coming_up',
      days: 1,
      record_type: 'deal',
      record_id: 9,
      record_name: 'Kestrel rollout pilot',
      organization_name: 'Kestrel Dental',
    },
  ],
  recent: [
    {
      kind: 'stage_change',
      id: 5,
      at: '2026-11-22T16:15:00Z',
      record_type: 'deal',
      record_id: 9,
      record_name: 'Bluepine menu rollout',
      activity: null,
      from_stage: 'proposal',
      to_stage: 'negotiation',
    },
  ],
};

describe('Dashboard (R17)', () => {
  it('shows the four figures from the API', async () => {
    stubFetch({ 'GET /dashboard': DATA });
    renderWithProviders(<DashboardPage />);
    const figures = await screen.findByRole('region', { name: 'Key figures' });
    expect(within(figures).getByText('$706,000')).toBeInTheDocument();
    expect(within(figures).getByText('30')).toBeInTheDocument();
    expect(within(figures).getByText('$550,200')).toBeInTheDocument();
    expect(within(figures).getByText('22 open deals, USD')).toBeInTheDocument();
    expect(within(figures).getByText('$247,290')).toBeInTheDocument();
  });

  it('has the accent line and one main heading', async () => {
    stubFetch({ 'GET /dashboard': DATA });
    renderWithProviders(<DashboardPage />);
    expect(await screen.findByText('How sales are going')).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it('gives each chart a text version, with zero for a month with no wins', async () => {
    stubFetch({ 'GET /dashboard': DATA });
    renderWithProviders(<DashboardPage />);
    const revenue = await screen.findByRole('table', { name: 'Revenue won by month, USD' });
    expect(within(revenue).getAllByRole('row')).toHaveLength(13);
    expect(within(revenue).getByRole('row', { name: 'May 2026 $0' })).toBeInTheDocument();
    const won = screen.getByRole('table', { name: 'Deals won by month' });
    expect(within(won).getByRole('row', { name: 'November 2026 2' })).toBeInTheDocument();
  });

  it('shows the open value by stage, the funnel and its note', async () => {
    stubFetch({ 'GET /dashboard': DATA });
    renderWithProviders(<DashboardPage />);
    expect(await screen.findByText('$182,000, 5 deals')).toBeInTheDocument();
    const funnel = screen.getByRole('list', { name: 'Deals at each stage or further on' });
    expect(
      within(funnel)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['New52', 'Qualified44', 'Proposal38', 'Negotiation33', 'Won30']);
    expect(screen.getByText('Lost deals are not counted.')).toBeInTheDocument();
  });

  it('lists follow-ups with words, not only colour, and marks one done', async () => {
    const user = userEvent.setup();
    const calls = stubFetch({ 'GET /dashboard': DATA, 'PATCH /activities/11': { id: 11 } });
    renderWithProviders(<DashboardPage />);
    expect(await screen.findByText('4 days overdue')).toBeInTheDocument();
    expect(screen.getByText('Due in 1 day')).toBeInTheDocument();
    await user.click(
      screen.getByRole('checkbox', { name: 'Mark done: Call Priya Shah about the depot quote' }),
    );
    await waitFor(() => expect(calls.some((call) => call.method === 'PATCH')).toBe(true));
    expect(calls.find((call) => call.method === 'PATCH')!.body).toEqual({ is_done: true });
  });

  it('labels the recent activity entries', async () => {
    stubFetch({ 'GET /dashboard': DATA });
    renderWithProviders(<DashboardPage />);
    expect(await screen.findByText('Moved from Proposal to Negotiation')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Bluepine menu rollout' })).toHaveAttribute(
      'href',
      '/deals/9',
    );
  });
});

describe('roundTicks', () => {
  it('uses at most five round steps that cover the largest value', () => {
    for (const max of [1, 9_650_000, 21_000_000, 70_600_000, 123_456_789]) {
      const ticks = roundTicks(max);
      const step = ticks[1];
      const leading = step / 10 ** Math.floor(Math.log10(step));
      expect([1, 2, 2.5, 5]).toContain(leading);
      expect(ticks.length - 1).toBeLessThanOrEqual(5);
      expect(ticks[ticks.length - 1]).toBeGreaterThanOrEqual(max);
      expect(ticks[0]).toBe(0);
    }
    expect(roundTicks(21_000_000)).toEqual([
      0, 5_000_000, 10_000_000, 15_000_000, 20_000_000, 25_000_000,
    ]);
  });

  it('gives a scale for an empty chart', () => {
    expect(roundTicks(0)).toHaveLength(5);
  });
});

describe('a follow-up that does not save (R10)', () => {
  it('is unticked again, and the page says so', async () => {
    const user = userEvent.setup();
    stubFetch({
      'GET /dashboard': DATA,
      'PATCH /activities/11': () => ({ status: 500, body: { detail: 'Error' } }),
    });
    renderWithProviders(<DashboardPage />);
    const box = await screen.findByRole('checkbox', {
      name: 'Mark done: Call Priya Shah about the depot quote',
    });
    await user.click(box);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '"Call Priya Shah about the depot quote" was not marked done. Try again.',
    );
    expect(box).not.toBeChecked();
  });
});

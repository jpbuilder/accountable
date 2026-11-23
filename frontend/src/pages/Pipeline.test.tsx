import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Active, Over } from '@dnd-kit/core';
import type { Board, Deal } from '../api';
import { withTotals } from '../board';
import { STAGES, type Stage } from '../format';
import { renderWithProviders, stubFetch } from '../test/render';
import { PipelinePage, makeAnnouncements, makeCoordinateGetter } from './Pipeline';

function deal(id: number, name: string, stage: Stage, extra: Partial<Deal> = {}): Deal {
  return {
    id,
    name,
    organization_id: null,
    organization_name: 'Northgate Logistics',
    contact_id: null,
    contact_name: null,
    stage,
    value_cents: 1_000_000,
    probability: 50,
    expected_revenue_cents: 500_000,
    close_date: '2027-01-15',
    position: 0,
    is_late: false,
    days_late: 0,
    created_at: '',
    updated_at: '',
    ...extra,
  };
}

function board(): Board {
  const layout: Partial<Record<Stage, Deal[]>> = {
    new: [deal(1, 'Depot software', 'new'), deal(2, 'Fleet tracking', 'new')],
    proposal: [deal(3, 'Summit pilot renewal', 'proposal', { is_late: true, days_late: 21 })],
  };
  return withTotals(
    STAGES.map((stage) => ({
      stage,
      totals: { count: 0, value_cents: 0, expected_revenue_cents: 0 },
      deals: (layout[stage] ?? []).map((item, position) => ({ ...item, position })),
    })),
  );
}

const active = (id: number) => ({ id }) as unknown as Active;
const over = (id: number | string) => ({ id }) as unknown as Over;

describe('Pipeline page (R15, R16)', () => {
  it('names each Add deal button with its column', async () => {
    stubFetch({ 'GET /pipeline': board() });
    renderWithProviders(<PipelinePage />);
    for (const label of ['New', 'Qualified', 'Proposal', 'Negotiation', 'Won', 'Lost']) {
      expect(await screen.findByRole('button', { name: `Add deal to ${label}` })).toBeInTheDocument();
    }
  });

  it('names each card’s Move button, and shows the Late marker in words', async () => {
    stubFetch({ 'GET /pipeline': board() });
    renderWithProviders(<PipelinePage />);
    expect(await screen.findByRole('button', { name: 'Move Summit pilot renewal' })).toBeInTheDocument();
    const proposal = screen.getByRole('list', { name: 'Proposal deals' });
    expect(within(proposal).getByText('Late, 21 days')).toBeInTheDocument();
  });

  it('shows the open totals and each column’s totals', async () => {
    stubFetch({ 'GET /pipeline': board() });
    renderWithProviders(<PipelinePage />);
    expect(await screen.findByText('Open value, USD')).toBeInTheDocument();
    expect(screen.getByText('$30,000')).toBeInTheDocument(); // three open deals of $10,000
    expect(screen.getByRole('heading', { name: 'New 2 deals' })).toBeInTheDocument();
  });

  it('shows an empty column as a fact', async () => {
    stubFetch({ 'GET /pipeline': board() });
    renderWithProviders(<PipelinePage />);
    const won = await screen.findByRole('list', { name: 'Won deals' });
    expect(within(won).getByText('No deals in this stage.')).toBeInTheDocument();
  });
});

describe('keyboard moves are announced with the new column and place', () => {
  it('announces the pick-up, the drop and a cancel', () => {
    const current = { current: board() };
    const snapshot = { current: board() };
    const mode = { current: 'keyboard' as const };
    const say = makeAnnouncements(current, snapshot, mode);
    expect(say.onDragStart({ active: active(2) })).toBe('Picked up Fleet tracking. It is in New, place 2 of 2.');
    expect(say.onDragEnd({ active: active(2), over: over(2) })).toBe('Fleet tracking was dropped in New, place 2 of 2.');
    expect(say.onDragCancel({ active: active(2), over: null })).toBe(
      'Moving was cancelled. Fleet tracking is back in New, place 2 of 2.',
    );
    // Keyboard moves are announced as each arrow key moves the card, not by dnd-kit's over events.
    expect(say.onDragOver({ active: active(2), over: over(3) })).toBeUndefined();
  });

  it('each arrow key moves the card on the board', () => {
    const moves: [number, string][] = [];
    const getter = makeCoordinateGetter((id, key) => moves.push([id, key]));
    const keyEvent = (code: string) => ({ code, preventDefault() {} }) as KeyboardEvent;
    const args = { active: 2, currentCoordinates: { x: 0, y: 0 }, context: {} } as never;
    getter(keyEvent('ArrowRight'), args);
    getter(keyEvent('ArrowUp'), args);
    getter(keyEvent('KeyA'), args);
    expect(moves).toEqual([
      [2, 'ArrowRight'],
      [2, 'ArrowUp'],
    ]);
  });

  it('a mouse drag announces where the card will land', () => {
    const say = makeAnnouncements({ current: board() }, { current: board() }, { current: 'pointer' });
    expect(say.onDragOver({ active: active(1), over: over(3) })).toBe('Depot software is now in Proposal, place 1 of 2.');
  });
});

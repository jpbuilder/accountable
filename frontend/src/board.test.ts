import { describe, expect, it } from 'vitest';
import type { Board, Deal } from './api';
import {
  describeLocation,
  emptyBoard,
  findDeal,
  keyboardTarget,
  locate,
  moveCard,
  projectedLocation,
  withTotals,
} from './board';
import { STAGES, type Stage } from './format';

const TODAY = '2026-11-23';

function deal(
  id: number,
  stage: Stage,
  value_cents: number,
  probability: number,
  close_date = '2027-01-15',
): Deal {
  return {
    id,
    name: `Deal ${id}`,
    organization_id: null,
    organization_name: null,
    contact_id: null,
    contact_name: null,
    stage,
    value_cents,
    probability,
    expected_revenue_cents: Math.floor((value_cents * probability + 50) / 100),
    close_date,
    position: 0,
    is_late: false,
    days_late: 0,
    created_at: '',
    updated_at: '',
    created_by: 'Jane Smith',
    updated_by: 'Jane Smith',
  };
}

function makeBoard(layout: Partial<Record<Stage, Deal[]>>): Board {
  return withTotals(
    STAGES.map((stage) => ({
      stage,
      totals: { count: 0, value_cents: 0, expected_revenue_cents: 0 },
      deals: (layout[stage] ?? []).map((item, position) => ({ ...item, position })),
    })),
  );
}

const names = (board: Board, stage: Stage) =>
  board.columns.find((c) => c.stage === stage)!.deals.map((d) => d.id);
const positions = (board: Board, stage: Stage) =>
  board.columns.find((c) => c.stage === stage)!.deals.map((d) => d.position);
const column = (board: Board, stage: Stage) => board.columns.find((c) => c.stage === stage)!;

function sample() {
  return makeBoard({
    new: [deal(1, 'new', 1_000_00, 10), deal(2, 'new', 2_000_00, 10), deal(3, 'new', 3_000_00, 10)],
    qualified: [deal(4, 'qualified', 4_000_00, 25), deal(5, 'qualified', 5_000_00, 40)],
    won: [deal(6, 'won', 9_000_00, 100, '2026-11-01')],
  });
}

describe('moveCard (4.9)', () => {
  it('moves a card across columns and takes the usual probability', () => {
    const board = moveCard(sample(), 1, 'qualified', 1, { today: TODAY });
    expect(names(board, 'new')).toEqual([2, 3]);
    expect(names(board, 'qualified')).toEqual([4, 1, 5]);
    const moved = column(board, 'qualified').deals[1];
    expect(moved.stage).toBe('qualified');
    expect(moved.probability).toBe(25);
    expect(moved.expected_revenue_cents).toBe(250_00);
  });

  it('moves a card within a column and keeps its probability', () => {
    const board = moveCard(sample(), 5, 'qualified', 0, { today: TODAY });
    expect(names(board, 'qualified')).toEqual([5, 4]);
    expect(column(board, 'qualified').deals[0].probability).toBe(40);
  });

  it('renumbers positions from 0 with no gaps', () => {
    const board = moveCard(sample(), 2, 'qualified', 0, { today: TODAY });
    expect(positions(board, 'new')).toEqual([0, 1]);
    expect(positions(board, 'qualified')).toEqual([0, 1, 2]);
  });

  it('clamps a place past the end', () => {
    const board = moveCard(sample(), 1, 'qualified', 99, { today: TODAY });
    expect(names(board, 'qualified')).toEqual([4, 5, 1]);
  });

  it('recounts the totals and expected revenue at once', () => {
    const before = sample();
    // New: 100 + 200 + 300; Qualified: 1,000 + 2,000.
    expect(before.open_totals).toEqual({
      count: 5,
      value_cents: 15_000_00,
      expected_revenue_cents: 3_600_00,
    });
    const board = moveCard(before, 3, 'won', 0, { today: TODAY });
    expect(column(board, 'new').totals).toEqual({
      count: 2,
      value_cents: 3_000_00,
      expected_revenue_cents: 300_00,
    });
    expect(column(board, 'won').totals).toEqual({
      count: 2,
      value_cents: 12_000_00,
      expected_revenue_cents: 12_000_00,
    });
    expect(board.open_totals).toEqual({
      count: 4,
      value_cents: 12_000_00,
      expected_revenue_cents: 3_300_00,
    });
  });

  it('sets the close date to today for Won and Lost', () => {
    const won = moveCard(sample(), 1, 'won', 0, { today: TODAY });
    expect(column(won, 'won').deals[0].close_date).toBe(TODAY);
    const lost = moveCard(sample(), 1, 'lost', 0, { today: TODAY });
    expect(column(lost, 'lost').deals[0].close_date).toBe(TODAY);
  });

  it('marks a card late when it moves back to an open stage after its close date', () => {
    const board = moveCard(sample(), 6, 'negotiation', 0, { today: TODAY });
    const moved = column(board, 'negotiation').deals[0];
    expect(moved.is_late).toBe(true);
    expect(moved.days_late).toBe(22);
  });

  it('a card brought back to its own column is unchanged', () => {
    const start = sample();
    const original = column(start, 'qualified').deals[1]; // 40%, set by hand
    const away = moveCard(start, 5, 'proposal', 0, { today: TODAY, original });
    expect(column(away, 'proposal').deals[0].probability).toBe(50);
    const back = moveCard(away, 5, 'qualified', 1, { today: TODAY, original });
    expect(column(back, 'qualified').deals[1].probability).toBe(40);
  });

  it('two moves in a row', () => {
    const first = moveCard(sample(), 1, 'qualified', 0, { today: TODAY });
    const second = moveCard(first, 2, 'qualified', 1, { today: TODAY });
    expect(names(second, 'new')).toEqual([3]);
    expect(names(second, 'qualified')).toEqual([1, 2, 4, 5]);
    expect(positions(second, 'qualified')).toEqual([0, 1, 2, 3]);
    expect(second.open_totals.count).toBe(5);
  });

  it('a refused move restores the earlier board', () => {
    const before = sample();
    const optimistic = moveCard(before, 1, 'won', 0, { today: TODAY });
    expect(optimistic).not.toEqual(before);
    // The page keeps `before` and puts it back when the server refuses. moveCard never changes it.
    expect(names(before, 'new')).toEqual([1, 2, 3]);
    expect(before.open_totals.count).toBe(5);
    expect(column(before, 'new').deals[0].stage).toBe('new');
  });
});

describe('where a card lands', () => {
  it('over a card in another column, before it, or after it when below', () => {
    const board = sample();
    expect(projectedLocation(board, 1, 5)).toEqual({ stage: 'qualified', index: 1, count: 3 });
    expect(projectedLocation(board, 1, 5, true)).toEqual({
      stage: 'qualified',
      index: 2,
      count: 3,
    });
  });

  it('over a column, at its end', () => {
    expect(projectedLocation(sample(), 1, 'column-proposal')).toEqual({
      stage: 'proposal',
      index: 0,
      count: 1,
    });
    expect(projectedLocation(sample(), 1, 'column-new')).toEqual({
      stage: 'new',
      index: 2,
      count: 3,
    });
  });

  it('over a card in its own column, at that card', () => {
    expect(projectedLocation(sample(), 1, 3)).toEqual({ stage: 'new', index: 2, count: 3 });
  });

  it('describes a place for screen readers', () => {
    expect(describeLocation(locate(sample(), 5)!)).toBe('Qualified, place 2 of 2');
  });
});

describe('keyboard moves (R15)', () => {
  it('Up and Down move one place in the column', () => {
    const board = sample();
    expect(keyboardTarget(board, 2, 'ArrowUp')).toEqual({ stage: 'new', index: 0 });
    expect(keyboardTarget(board, 2, 'ArrowDown')).toEqual({ stage: 'new', index: 2 });
    expect(keyboardTarget(board, 1, 'ArrowUp')).toBeNull();
    expect(keyboardTarget(board, 3, 'ArrowDown')).toBeNull();
  });

  it('Left and Right move to the next column, at the same place or the end', () => {
    const board = sample();
    expect(keyboardTarget(board, 3, 'ArrowRight')).toEqual({ stage: 'qualified', index: 2 });
    expect(keyboardTarget(board, 1, 'ArrowRight')).toEqual({ stage: 'qualified', index: 0 });
    expect(keyboardTarget(board, 4, 'ArrowRight')).toEqual({ stage: 'proposal', index: 0 });
    expect(keyboardTarget(board, 4, 'ArrowLeft')).toEqual({ stage: 'new', index: 0 });
    expect(keyboardTarget(board, 1, 'ArrowLeft')).toBeNull();
    expect(keyboardTarget(sample(), 6, 'ArrowRight')).toEqual({ stage: 'lost', index: 0 });
  });
});

describe('a card that is not on the board', () => {
  it('has no place and no deal', () => {
    expect(locate(sample(), 99)).toBeNull();
    expect(findDeal(sample(), 99)).toBeNull();
    expect(findDeal(sample(), 5)?.name).toBe('Deal 5');
  });

  it('leaves the board as it was when moved', () => {
    const board = sample();
    expect(moveCard(board, 99, 'won', 0, { today: TODAY })).toBe(board);
  });

  it('has nowhere to land and no keyboard target', () => {
    expect(projectedLocation(sample(), 99, 'column-won')).toBeNull();
    expect(projectedLocation(sample(), 99, 5)).toBeNull();
    expect(keyboardTarget(sample(), 99, 'ArrowRight')).toBeNull();
  });

  it('a card over a card that is not on the board has nowhere to land', () => {
    expect(projectedLocation(sample(), 1, 99)).toBeNull();
  });
});

describe('a board without the target column', () => {
  it('leaves the board as it was when a card moves there', () => {
    const board = sample();
    const partial = { ...board, columns: board.columns.filter((c) => c.stage !== 'won') };
    expect(moveCard(partial, 1, 'won', 0, { today: TODAY })).toBe(partial);
  });
});

describe('emptyBoard', () => {
  it('has the six columns in order, with no deals and zero totals', () => {
    const board = emptyBoard();
    expect(board.columns.map((c) => c.stage)).toEqual(STAGES);
    for (const item of board.columns) {
      expect(item.deals).toEqual([]);
      expect(item.totals).toEqual({ count: 0, value_cents: 0, expected_revenue_cents: 0 });
    }
    expect(board.open_totals).toEqual({ count: 0, value_cents: 0, expected_revenue_cents: 0 });
  });
});

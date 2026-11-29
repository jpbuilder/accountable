// Pipeline moves and totals, worked out in the browser so the board changes at once (spec 4.9).
// The server's board replaces this one when the move saves. The rules match the backend:
// a move across columns takes the new stage's usual probability, Won and Lost set the close date
// to today, and a move within a column changes only the place (R13 to R16).

import type { Board, Deal, PipelineColumn, Totals } from './api';
import {
  OPEN_STAGES,
  STAGES,
  STAGE_LABELS,
  expectedRevenueCents,
  isOpen,
  usualProbability,
  type Stage,
} from './format';

export const COLUMN_PREFIX = 'column-';

export function columnId(stage: Stage): string {
  return `${COLUMN_PREFIX}${stage}`;
}

export function stageOfColumnId(id: string | number): Stage | null {
  if (typeof id !== 'string' || !id.startsWith(COLUMN_PREFIX)) return null;
  return id.slice(COLUMN_PREFIX.length) as Stage;
}

export function totals(deals: Deal[]): Totals {
  return {
    count: deals.length,
    value_cents: deals.reduce((sum, deal) => sum + deal.value_cents, 0),
    expected_revenue_cents: deals.reduce((sum, deal) => sum + deal.expected_revenue_cents, 0),
  };
}

/** Recount every column and the open totals (New to Negotiation only). */
export function withTotals(columns: PipelineColumn[]): Board {
  const counted = columns.map((column) => ({ ...column, totals: totals(column.deals) }));
  const open = counted
    .filter((column) => OPEN_STAGES.includes(column.stage))
    .flatMap((column) => column.deals);
  return { columns: counted, open_totals: totals(open) };
}

export interface Location {
  stage: Stage;
  index: number;
  /** The number of cards in the column. */
  count: number;
}

export function locate(board: Board, dealId: number): Location | null {
  for (const column of board.columns) {
    const index = column.deals.findIndex((deal) => deal.id === dealId);
    if (index >= 0) return { stage: column.stage, index, count: column.deals.length };
  }
  return null;
}

export function findDeal(board: Board, dealId: number): Deal | null {
  for (const column of board.columns) {
    const deal = column.deals.find((item) => item.id === dealId);
    if (deal) return deal;
  }
  return null;
}

function daysBetween(fromIso: string, toIso: string): number {
  const [fy, fm, fd] = fromIso.split('-').map(Number);
  const [ty, tm, td] = toIso.split('-').map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000);
}

/** The deal as it will be at a stage: the stage rules, applied to the deal before the drag. */
export function dealAtStage(original: Deal, stage: Stage, today: string): Deal {
  if (stage === original.stage) return original;
  const probability = usualProbability(stage);
  const closeDate = stage === 'won' || stage === 'lost' ? today : original.close_date;
  const late = isOpen(stage) && closeDate < today;
  return {
    ...original,
    stage,
    probability,
    close_date: closeDate,
    expected_revenue_cents: expectedRevenueCents(original.value_cents, probability),
    is_late: late,
    days_late: late ? daysBetween(closeDate, today) : 0,
  };
}

interface MoveOptions {
  /** Today, as YYYY-MM-DD, for Won and Lost close dates and the Late marker. */
  today: string;
  /** The deal before the drag started, so a card that comes back to its column is unchanged. */
  original?: Deal;
}

/**
 * The board after a card moves to a stage and a place. The place is clamped to the column, and
 * positions run from 0 with no gaps. Totals are recounted.
 */
export function moveCard(
  board: Board,
  dealId: number,
  stage: Stage,
  index: number,
  options: MoveOptions,
): Board {
  const current = findDeal(board, dealId);
  if (!current) return board;
  const original = options.original ?? current;
  const moved = dealAtStage(original, stage, options.today);
  const columns = board.columns.map((column) => ({
    ...column,
    deals: column.deals.filter((deal) => deal.id !== dealId),
  }));
  const target = columns.find((column) => column.stage === stage);
  if (!target) return board;
  const place = Math.max(0, Math.min(index, target.deals.length));
  target.deals.splice(place, 0, moved);
  for (const column of columns) {
    column.deals = column.deals.map((deal, position) =>
      deal.position === position ? deal : { ...deal, position },
    );
  }
  return withTotals(columns);
}

/**
 * Where a card will land when it is over a card or a column. Over a card in another column, it
 * goes before that card, or after it when `below` is true. Over a column, it goes to the end.
 */
export function projectedLocation(
  board: Board,
  dealId: number,
  overId: string | number,
  below = false,
): Location | null {
  const from = locate(board, dealId);
  if (!from) return null;
  const overStage = stageOfColumnId(overId);
  if (overStage) {
    const column = board.columns.find((item) => item.stage === overStage)!;
    if (overStage === from.stage)
      return { stage: overStage, index: column.deals.length - 1, count: column.deals.length };
    return { stage: overStage, index: column.deals.length, count: column.deals.length + 1 };
  }
  const over = locate(board, Number(overId));
  if (!over) return null;
  if (over.stage === from.stage) return { stage: over.stage, index: over.index, count: over.count };
  return { stage: over.stage, index: over.index + (below ? 1 : 0), count: over.count + 1 };
}

/** "Proposal, place 2 of 5", for screen reader announcements (R15). */
export function describeLocation(location: Location): string {
  return `${STAGE_LABELS[location.stage]}, place ${location.index + 1} of ${location.count}`;
}

export function emptyBoard(): Board {
  return withTotals(STAGES.map((stage) => ({ stage, totals: totals([]), deals: [] })));
}

export type ArrowKey = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight';

/**
 * Where an arrow key takes a card on the keyboard (R15): Up and Down move it one place in its
 * column; Left and Right move it to the next column, at the same place or at the end if that
 * column is shorter. Null when the card is already at the edge.
 */
export function keyboardTarget(
  board: Board,
  dealId: number,
  key: ArrowKey,
): { stage: Stage; index: number } | null {
  const from = locate(board, dealId);
  if (!from) return null;
  if (key === 'ArrowUp')
    return from.index > 0 ? { stage: from.stage, index: from.index - 1 } : null;
  if (key === 'ArrowDown')
    return from.index < from.count - 1 ? { stage: from.stage, index: from.index + 1 } : null;
  const stage = STAGES[STAGES.indexOf(from.stage) + (key === 'ArrowLeft' ? -1 : 1)];
  if (!stage) return null;
  const column = board.columns.find((item) => item.stage === stage)!;
  return { stage, index: Math.min(from.index, column.deals.length) };
}

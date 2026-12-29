import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Active, Over } from '@dnd-kit/core';
import type { Board, Deal } from '../api';
import { withTotals } from '../board';
import { STAGES, STAGE_LABELS, type Stage } from '../format';
import { ME, renderWithProviders, stubFetch } from '../test/render';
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
    created_by: 'Jane Smith',
    updated_by: 'Jane Smith',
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
      expect(
        await screen.findByRole('button', { name: `Add deal to ${label}` }),
      ).toBeInTheDocument();
    }
  });

  it('names each card’s Move button, and shows the Late marker in words', async () => {
    stubFetch({ 'GET /pipeline': board() });
    renderWithProviders(<PipelinePage />);
    expect(
      await screen.findByRole('button', { name: 'Move Summit pilot renewal' }),
    ).toBeInTheDocument();
    const proposal = screen.getByRole('list', { name: 'Proposal deals' });
    expect(within(proposal).getByText('Late, 21 days')).toBeInTheDocument();
    // A card doesn't show a person (R27).
    expect(proposal).not.toHaveTextContent('Jane Smith');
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
    expect(say.onDragStart({ active: active(2) })).toBe(
      'Picked up Fleet tracking. It is in New, place 2 of 2.',
    );
    expect(say.onDragEnd({ active: active(2), over: over(2) })).toBe(
      'Fleet tracking was dropped in New, place 2 of 2.',
    );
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
    const say = makeAnnouncements(
      { current: board() },
      { current: board() },
      { current: 'pointer' },
    );
    expect(say.onDragOver({ active: active(1), over: over(3) })).toBe(
      'Depot software is now in Proposal, place 1 of 2.',
    );
  });
});

// Moves through the page itself, by keyboard: dnd-kit's keyboard sensor runs in jsdom.

function boardOf(layout: Partial<Record<Stage, [number, string][]>>): Board {
  return withTotals(
    STAGES.map((stage) => ({
      stage,
      totals: { count: 0, value_cents: 0, expected_revenue_cents: 0 },
      deals: (layout[stage] ?? []).map(([id, name], position) => ({
        ...deal(id, name, stage),
        position,
      })),
    })),
  );
}

const START = boardOf({
  new: [
    [1, 'Alpha'],
    [2, 'Bravo'],
  ],
});
const AFTER_ALPHA = boardOf({ new: [[2, 'Bravo']], qualified: [[1, 'Alpha']] });
const AFTER_BOTH = boardOf({
  qualified: [
    [2, 'Bravo'],
    [1, 'Alpha'],
  ],
});

/** The server: GET /pipeline returns `server.board`; each move waits until the test answers it. */
function moveServer(start: Board = START) {
  const server = { board: start };
  const moves: { body: unknown; reply: (status: number, body?: unknown) => Promise<void> }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string, init?: RequestInit) => {
      if (input === '/api/pipeline/move') {
        return new Promise<Response>((resolve) => {
          moves.push({
            body: JSON.parse(String(init!.body)),
            reply: (status, body) =>
              act(async () => {
                resolve(new Response(JSON.stringify(body ?? { detail: 'Refused.' }), { status }));
                await new Promise((done) => setTimeout(done, 20));
              }),
          });
        });
      }
      const body = input === '/api/me' ? ME : input.startsWith('/api/pipeline') ? server.board : [];
      return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
    }),
  );
  return { server, moves };
}

const settle = () => act(() => new Promise((done) => setTimeout(done, 20)));

async function press(user: ReturnType<typeof userEvent.setup>, key: string) {
  await user.keyboard(`[${key}]`);
  await settle();
}

async function pickUp(user: ReturnType<typeof userEvent.setup>, name: string) {
  screen.getByRole('button', { name: `Move ${name}` }).focus();
  await press(user, 'Space');
}

const namesIn = (label: string) =>
  within(screen.getByRole('list', { name: `${label} deals` }))
    .queryAllByRole('link')
    .map((link) => link.textContent);

describe('moving cards on the page', () => {
  it('an arrow key announces the new column and place', async () => {
    moveServer();
    const user = userEvent.setup();
    renderWithProviders(<PipelinePage />);
    await screen.findByRole('button', { name: 'Move Alpha' });
    await pickUp(user, 'Alpha');
    await press(user, 'ArrowRight');
    expect(document.getElementById('pipeline-moves')).toHaveTextContent(
      'Alpha is now in Qualified, place 1 of 1.',
    );
    await press(user, 'Escape');
    expect(namesIn('New')).toEqual(['Alpha', 'Bravo']);
  });

  it('a refused move puts the card back and says so', async () => {
    const { moves } = moveServer();
    const user = userEvent.setup();
    renderWithProviders(<PipelinePage />);
    await screen.findByRole('button', { name: 'Move Alpha' });
    await pickUp(user, 'Alpha');
    await press(user, 'ArrowRight');
    await press(user, 'Space');
    expect(namesIn('Qualified')).toEqual(['Alpha']);
    await moves[0].reply(500);
    expect(namesIn('New')).toEqual(['Alpha', 'Bravo']);
    expect(namesIn('Qualified')).toEqual([]);
    expect(
      screen.getByText('The move did not save. The card is back where it was.'),
    ).toBeInTheDocument();
  });

  it('a late reply to an older move does not replace the newer board', async () => {
    const { server, moves } = moveServer();
    const user = userEvent.setup();
    renderWithProviders(<PipelinePage />);
    await screen.findByRole('button', { name: 'Move Alpha' });
    await pickUp(user, 'Alpha');
    await press(user, 'ArrowRight');
    await press(user, 'Space');
    await pickUp(user, 'Bravo');
    await press(user, 'ArrowRight');
    await press(user, 'Space');
    expect(moves).toHaveLength(2);
    server.board = AFTER_BOTH;
    await moves[1].reply(200, AFTER_BOTH);
    await moves[0].reply(200, AFTER_ALPHA);
    await settle();
    expect(namesIn('Qualified')).toEqual(['Bravo', 'Alpha']);
    expect(namesIn('New')).toEqual([]);
  });

  it('a reply during the next drag does not reset that drag', async () => {
    const { moves } = moveServer();
    const user = userEvent.setup();
    renderWithProviders(<PipelinePage />);
    await screen.findByRole('button', { name: 'Move Alpha' });
    await pickUp(user, 'Alpha');
    await press(user, 'ArrowRight');
    await press(user, 'Space');
    await pickUp(user, 'Bravo');
    await press(user, 'ArrowRight');
    await moves[0].reply(200, AFTER_ALPHA);
    expect(namesIn('Qualified')).toEqual(['Bravo', 'Alpha']);
    await press(user, 'Space');
    expect(moves).toHaveLength(2);
    expect(moves[1].body).toEqual({ deal_id: 2, stage: 'qualified', position: 0 });
  });
});

describe('more keyboard moves on the page', () => {
  it('an arrow key at the edge says the card stays where it is', async () => {
    moveServer();
    const user = userEvent.setup();
    renderWithProviders(<PipelinePage />);
    await screen.findByRole('button', { name: 'Move Alpha' });
    await pickUp(user, 'Alpha');
    await press(user, 'ArrowUp');
    expect(document.getElementById('pipeline-moves')).toHaveTextContent(
      'Alpha is already at the edge. It is in New, place 1 of 2.',
    );
    await press(user, 'Escape');
  });

  it('a card dropped where it was picked up saves nothing', async () => {
    const { moves } = moveServer();
    const user = userEvent.setup();
    renderWithProviders(<PipelinePage />);
    await screen.findByRole('button', { name: 'Move Alpha' });
    await pickUp(user, 'Alpha');
    await press(user, 'Space');
    expect(moves).toHaveLength(0);
    expect(namesIn('New')).toEqual(['Alpha', 'Bravo']);
  });

  it('a refused reply during the next drag leaves the drag alone, then shows the server board', async () => {
    const { moves } = moveServer();
    const user = userEvent.setup();
    renderWithProviders(<PipelinePage />);
    await screen.findByRole('button', { name: 'Move Alpha' });
    await pickUp(user, 'Alpha');
    await press(user, 'ArrowRight');
    await press(user, 'Space');
    await pickUp(user, 'Bravo');
    await press(user, 'ArrowRight');
    await moves[0].reply(500);
    // The drag is not reset by the refusal.
    expect(namesIn('Qualified')).toEqual(['Bravo', 'Alpha']);
    expect(
      screen.getByText('The move did not save. The card is back where it was.'),
    ).toBeInTheDocument();
    // Once the drag ends, the board is the server's (4.9).
    await press(user, 'Escape');
    expect(namesIn('New')).toEqual(['Alpha', 'Bravo']);
    expect(namesIn('Qualified')).toEqual([]);
  });

  it('the notice can be dismissed', async () => {
    const { moves } = moveServer();
    const user = userEvent.setup();
    renderWithProviders(<PipelinePage />);
    await screen.findByRole('button', { name: 'Move Alpha' });
    await pickUp(user, 'Alpha');
    await press(user, 'ArrowRight');
    await press(user, 'Space');
    await moves[0].reply(500);
    await user.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe("the team's day, when the computer's is different (R30)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  // Two zones on different days at this moment, so the computer's own day can't pass for both.
  it.each([
    ['Pacific/Pago_Pago', '22 Nov 2026', null],
    ['Pacific/Kiritimati', '24 Nov 2026', 'Late, 1 day'],
  ])('in %s, a move to Won closes on %s', async (timezone, day, late) => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-23T10:30:00Z') });
    const user = userEvent.setup();
    const closing = deal(1, 'Alpha', 'negotiation', { close_date: '2026-11-23' });
    const start = withTotals(
      STAGES.map((stage) => ({
        stage,
        totals: { count: 0, value_cents: 0, expected_revenue_cents: 0 },
        deals: stage === 'negotiation' ? [closing] : [],
      })),
    );
    stubFetch({ 'GET /me': { ...ME, timezone }, 'GET /pipeline': start });
    renderWithProviders(<PipelinePage />);
    await screen.findByRole('button', { name: 'Move Alpha' });
    await pickUp(user, 'Alpha');
    await press(user, 'ArrowRight');
    expect(screen.getByRole('list', { name: 'Won deals' })).toHaveTextContent(day);
    // Back past its own column to an open one, where the Late marker is worked out again.
    await press(user, 'ArrowLeft');
    await press(user, 'ArrowLeft');
    const proposal = screen.getByRole('list', { name: 'Proposal deals' });
    expect(proposal).toHaveTextContent('23 Nov 2026');
    if (late) expect(proposal).toHaveTextContent(late);
    else expect(proposal).not.toHaveTextContent('Late');
    await press(user, 'Escape');
  });

  it('shows no cards to move until the time zone is known', async () => {
    let answer = () => {};
    const zone = new Promise<void>((resolve) => (answer = resolve));
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => {
        if (input === '/api/me') await zone;
        return new Response(JSON.stringify(input === '/api/me' ? ME : START), { status: 200 });
      }),
    );
    renderWithProviders(<PipelinePage />);
    await settle();
    expect(screen.getByText('Loading…')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Move Alpha' })).toBeNull();
    answer();
    expect(await screen.findByRole('button', { name: 'Move Alpha' })).toBeInTheDocument();
    expect(screen.queryByText('Loading…')).toBeNull();
  });

  it('says so when the time zone did not load', async () => {
    stubFetch({
      'GET /me': () => ({ status: 500, body: { detail: 'Error' } }),
      'GET /pipeline': START,
    });
    renderWithProviders(<PipelinePage />);
    expect(await screen.findByRole('alert')).toHaveTextContent('This did not load.');
    expect(screen.queryByRole('button', { name: 'Move Alpha' })).toBeNull();
  });
});

describe('adding a deal from a column', () => {
  it('opens the deal form for that column and closes it', async () => {
    moveServer();
    const user = userEvent.setup();
    renderWithProviders(<PipelinePage />);
    await user.click(await screen.findByRole('button', { name: 'Add deal to Won' }));
    expect(screen.getByRole('dialog', { name: 'Add deal to Won' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

// Moves by mouse. jsdom has no layout, so each column and card is given a box: the columns side
// by side, 200px apart, and the cards stacked 100px apart in their column.

const box = (x: number, y: number, width: number, height: number) =>
  ({
    x,
    y,
    left: x,
    top: y,
    width,
    height,
    right: x + width,
    bottom: y + height,
    toJSON: () => ({}),
  }) as DOMRect;

function layOutBoard() {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    const lane = this.closest('ul.lane-cards');
    if (!lane) return box(0, 0, 0, 0);
    const column = STAGES.findIndex(
      (stage) => lane.getAttribute('aria-label') === `${STAGE_LABELS[stage]} deals`,
    );
    if (this === lane) return box(column * 200, 0, 180, 1000);
    const place = [...lane.querySelectorAll('li[data-deal-id]')].indexOf(this);
    return place >= 0 ? box(column * 200, 50 + place * 100, 180, 80) : box(0, 0, 0, 0);
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

/** The middle of a card's box: column `column`, place `place`. */
const cardCentre = (column: number, place: number) => ({
  clientX: column * 200 + 90,
  clientY: 90 + place * 100,
});

const pointer = (x: number, y: number) => ({ clientX: x, clientY: y, isPrimary: true, button: 0 });

/** Press on a card and move a little, so dnd-kit's pointer sensor starts the drag. */
async function grab(id: number, at: { clientX: number; clientY: number }) {
  const card = document.querySelector(`[data-deal-id="${id}"]`)!;
  fireEvent.pointerDown(card, pointer(at.clientX, at.clientY));
  fireEvent.pointerMove(document, pointer(at.clientX + 10, at.clientY));
  await settle();
}

async function moveTo(x: number, y: number) {
  fireEvent.pointerMove(document, pointer(x, y));
  await settle();
}

async function release(x: number, y: number) {
  fireEvent.pointerUp(document, pointer(x, y));
  await settle();
}

const THREE_IN_NEW = boardOf({
  new: [
    [1, 'Alpha'],
    [2, 'Bravo'],
    [3, 'Charlie'],
  ],
});

describe('moving cards by mouse', () => {
  it('into an empty column: the card moves at once, floats under the pointer and saves', async () => {
    layOutBoard();
    const { moves } = moveServer();
    renderWithProviders(<PipelinePage />);
    await screen.findByRole('button', { name: 'Move Alpha' });
    await grab(1, cardCentre(0, 0));
    await moveTo(290, 600);
    expect(namesIn('Qualified')).toEqual(['Alpha']);
    expect(namesIn('New')).toEqual(['Bravo']);
    // The totals change during the drag (R16).
    expect(screen.getByRole('heading', { name: 'Qualified 1 deal' })).toBeInTheDocument();
    expect(document.querySelector('.is-overlay')).toHaveTextContent('Alpha');
    await release(290, 600);
    expect(moves.map((move) => move.body)).toEqual([
      { deal_id: 1, stage: 'qualified', position: 0 },
    ]);
    await moves[0].reply(200, AFTER_ALPHA);
    expect(namesIn('Qualified')).toEqual(['Alpha']);
    expect(document.querySelector('.is-overlay')).toBeNull();
  });

  it('into a column with cards: the card goes after the card it is below', async () => {
    layOutBoard();
    const { moves } = moveServer(
      boardOf({
        new: [[1, 'Alpha']],
        qualified: [
          [2, 'Bravo'],
          [3, 'Charlie'],
        ],
      }),
    );
    renderWithProviders(<PipelinePage />);
    await screen.findByRole('button', { name: 'Move Alpha' });
    await grab(1, cardCentre(0, 0));
    // Below the last card, where the column has no card: the closest card is Charlie.
    await moveTo(290, 600);
    expect(namesIn('Qualified')).toEqual(['Bravo', 'Charlie', 'Alpha']);
    await release(290, 600);
    expect(moves.map((move) => move.body)).toEqual([
      { deal_id: 1, stage: 'qualified', position: 2 },
    ]);
  });

  it('within a column: the card takes the place of the card it is dropped on', async () => {
    layOutBoard();
    const { moves } = moveServer(THREE_IN_NEW);
    renderWithProviders(<PipelinePage />);
    await screen.findByRole('button', { name: 'Move Alpha' });
    await grab(1, cardCentre(0, 0));
    const charlie = cardCentre(0, 2);
    await moveTo(charlie.clientX, charlie.clientY);
    await release(charlie.clientX, charlie.clientY);
    expect(namesIn('New')).toEqual(['Bravo', 'Charlie', 'Alpha']);
    expect(moves.map((move) => move.body)).toEqual([{ deal_id: 1, stage: 'new', position: 2 }]);
  });

  it('dropped where it started: nothing is saved', async () => {
    layOutBoard();
    const { moves } = moveServer(THREE_IN_NEW);
    renderWithProviders(<PipelinePage />);
    await screen.findByRole('button', { name: 'Move Alpha' });
    const alpha = cardCentre(0, 0);
    await grab(1, alpha);
    await release(alpha.clientX, alpha.clientY);
    expect(namesIn('New')).toEqual(['Alpha', 'Bravo', 'Charlie']);
    expect(moves).toHaveLength(0);
  });

  it('off the board: the card stays over the last place it was over', async () => {
    layOutBoard();
    const { moves } = moveServer();
    renderWithProviders(<PipelinePage />);
    await screen.findByRole('button', { name: 'Move Alpha' });
    await grab(1, cardCentre(0, 0));
    await moveTo(290, 600);
    await moveTo(5000, 5000);
    expect(namesIn('Qualified')).toEqual(['Alpha']);
    await release(5000, 5000);
    expect(moves.map((move) => move.body)).toEqual([
      { deal_id: 1, stage: 'qualified', position: 0 },
    ]);
  });

  it('off the board just after changing column: the card stays over itself', async () => {
    layOutBoard();
    const { moves } = moveServer();
    renderWithProviders(<PipelinePage />);
    await screen.findByRole('button', { name: 'Move Alpha' });
    await grab(1, cardCentre(0, 0));
    // No pause between the two moves, so the card has only just changed column.
    fireEvent.pointerMove(document, pointer(290, 600));
    fireEvent.pointerMove(document, pointer(5000, 5000));
    await settle();
    expect(namesIn('Qualified')).toEqual(['Alpha']);
    await release(5000, 5000);
    expect(moves.map((move) => move.body)).toEqual([
      { deal_id: 1, stage: 'qualified', position: 0 },
    ]);
  });

  it('cancelled with Escape: the card goes back', async () => {
    layOutBoard();
    const { moves } = moveServer();
    renderWithProviders(<PipelinePage />);
    await screen.findByRole('button', { name: 'Move Alpha' });
    await grab(1, cardCentre(0, 0));
    await moveTo(290, 600);
    expect(namesIn('Qualified')).toEqual(['Alpha']);
    fireEvent.keyDown(document, { key: 'Escape', code: 'Escape' });
    await settle();
    expect(namesIn('New')).toEqual(['Alpha', 'Bravo']);
    expect(moves).toHaveLength(0);
  });
});

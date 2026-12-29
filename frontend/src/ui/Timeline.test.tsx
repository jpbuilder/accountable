import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import type { Activity, TimelineEntry } from '../api';
import { renderWithProviders, stubFetch } from '../test/render';
import { Timeline, TimelinePanel } from './Timeline';

function activity(overrides: Partial<Activity> = {}): Activity {
  return {
    id: 11,
    type: 'call',
    contact_id: 7,
    deal_id: null,
    description: 'Called about the quote',
    occurred_at: '2026-11-23T09:40:00Z',
    follow_up_date: null,
    is_done: false,
    created_at: '2026-11-23T09:40:00Z',
    updated_at: '2026-11-23T09:40:00Z',
    created_by: 'Jane Smith',
    updated_by: 'Jane Smith',
    ...overrides,
  };
}

const CALL: TimelineEntry = {
  kind: 'activity',
  id: 11,
  at: '2026-11-23T09:40:00Z',
  record_type: 'contact',
  record_id: 7,
  record_name: 'Priya Shah',
  activity: activity({ follow_up_date: '2026-11-25' }),
  from_stage: null,
  to_stage: null,
};

const MOVE: TimelineEntry = {
  kind: 'stage_change',
  id: 3,
  at: '2026-11-22T15:00:00Z',
  record_type: 'deal',
  record_id: 4,
  record_name: 'Northgate renewal',
  activity: null,
  from_stage: 'qualified',
  to_stage: 'proposal',
};

function renderTimeline(entries: TimelineEntry[], handlers = {}) {
  const props = { onEdit: vi.fn(), onDelete: vi.fn(), onToggleDone: vi.fn(), ...handlers };
  render(
    <MemoryRouter>
      <Timeline entries={entries} self={{ type: 'contact', id: 7 }} {...props} />
    </MemoryRouter>,
  );
  return props;
}

describe('Timeline (R11)', () => {
  it('says when nothing has happened yet', () => {
    renderTimeline([]);
    expect(screen.getByText('Nothing has happened here yet.')).toBeInTheDocument();
  });

  it('labels activities and stage changes, and links only to other records', () => {
    renderTimeline([CALL, MOVE]);
    const items = within(screen.getByRole('list', { name: 'Timeline, newest first' })).getAllByRole(
      'listitem',
    );
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('Call logged');
    expect(items[0]).toHaveTextContent('Called about the quote');
    expect(items[0]).toHaveTextContent('Follow up by 25 Nov 2026');
    // The contact's own page does not link to itself.
    expect(within(items[0]).queryByRole('link')).toBeNull();
    expect(items[1]).toHaveTextContent('Moved from Qualified to Proposal');
    expect(within(items[1]).getByRole('link', { name: 'Northgate renewal' })).toHaveAttribute(
      'href',
      '/deals/4',
    );
    // A stage change has no Edit or Delete.
    expect(within(items[1]).queryByRole('button')).toBeNull();
  });

  it('says who added an activity, and who last changed it once it has been changed (R27)', () => {
    const changed = activity({
      id: 12,
      updated_at: '2026-11-24T10:00:00Z',
      updated_by: 'Sam Lee',
    });
    const old = activity({ id: 13, created_by: null, updated_by: null });
    renderTimeline([
      CALL,
      { ...CALL, id: 12, activity: changed },
      { ...CALL, id: 13, activity: old },
      MOVE,
    ]);
    const items = screen.getAllByRole('listitem');
    // The entry has its own time, so these lines have no date.
    expect(within(items[0]).getByText('Added by Jane Smith')).toBeInTheDocument();
    expect(items[0]).not.toHaveTextContent('Last changed');
    expect(within(items[1]).getByText('Added by Jane Smith')).toBeInTheDocument();
    expect(within(items[1]).getByText('Last changed by Sam Lee')).toBeInTheDocument();
    expect(within(items[2]).getByText('Not recorded')).toBeInTheDocument();
    // A stage change doesn't show a person.
    expect(items[3]).not.toHaveTextContent(/Added by|Last changed|Not recorded/);
  });

  it('names each activity in its Edit and Delete buttons, shortening a long description', async () => {
    const user = userEvent.setup();
    const long = 'A'.repeat(80);
    const entry = { ...CALL, activity: activity({ description: long }) };
    const props = renderTimeline([entry]);
    const shortened = `${'A'.repeat(59)}…`;
    await user.click(screen.getByRole('button', { name: `Edit activity: ${shortened}` }));
    expect(props.onEdit).toHaveBeenCalledWith(entry);
    await user.click(screen.getByRole('button', { name: `Delete activity: ${shortened}` }));
    expect(props.onDelete).toHaveBeenCalledWith(entry);
  });

  it('marks a follow-up done', async () => {
    const user = userEvent.setup();
    const props = renderTimeline([CALL]);
    await user.click(screen.getByLabelText('Done'));
    expect(props.onToggleDone).toHaveBeenCalledWith(CALL, true);
  });
});

describe('TimelinePanel (R9, R11)', () => {
  it('loads a deal timeline and opens the activity form', async () => {
    const user = userEvent.setup();
    const calls = stubFetch({ 'GET /deals/4/timeline': [MOVE] });
    renderWithProviders(<TimelinePanel record={{ type: 'deal', id: 4 }} />);
    expect(screen.getByText('Activities and stage changes, newest first')).toBeInTheDocument();
    expect(await screen.findByText('Moved from Qualified to Proposal')).toBeInTheDocument();
    expect(calls[0].path).toBe('/deals/4/timeline');
    await user.click(screen.getByRole('button', { name: 'Log activity' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Log activity' })).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('edits an activity in the form', async () => {
    const user = userEvent.setup();
    stubFetch({ 'GET /contacts/7/timeline': [CALL] });
    renderWithProviders(<TimelinePanel record={{ type: 'contact', id: 7 }} />);
    expect(
      screen.getByText("Activities, and stage changes on this contact's deals, newest first"),
    ).toBeInTheDocument();
    await user.click(
      await screen.findByRole('button', { name: 'Edit activity: Called about the quote' }),
    );
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Edit activity' })).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Description')).toHaveValue('Called about the quote');
  });

  it('deletes an activity after asking', async () => {
    const user = userEvent.setup();
    const calls = stubFetch({
      'GET /contacts/7/timeline': [CALL],
      'DELETE /activities/11': () => ({ status: 204, body: null }),
    });
    renderWithProviders(<TimelinePanel record={{ type: 'contact', id: 7 }} />);
    await user.click(
      await screen.findByRole('button', { name: 'Delete activity: Called about the quote' }),
    );
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Only the activity is deleted.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() =>
      expect(calls.some((call) => call.method === 'DELETE' && call.path === '/activities/11')).toBe(
        true,
      ),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('saves a follow-up as done', async () => {
    const user = userEvent.setup();
    const calls = stubFetch({
      'GET /contacts/7/timeline': [CALL],
      'PATCH /activities/11': { ...CALL.activity, is_done: true },
    });
    renderWithProviders(<TimelinePanel record={{ type: 'contact', id: 7 }} />);
    await user.click(await screen.findByLabelText('Done'));
    await waitFor(() => {
      const patch = calls.find((call) => call.method === 'PATCH');
      expect(patch?.body).toEqual({ is_done: true });
    });
    // The refresh asks for the timeline again.
    await waitFor(() =>
      expect(calls.filter((call) => call.path === '/contacts/7/timeline')).toHaveLength(2),
    );
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says when a follow-up did not save', async () => {
    const user = userEvent.setup();
    stubFetch({
      'GET /contacts/7/timeline': [CALL],
      'PATCH /activities/11': () => ({ status: 500, body: { detail: 'Server error.' } }),
    });
    renderWithProviders(<TimelinePanel record={{ type: 'contact', id: 7 }} />);
    await user.click(await screen.findByLabelText('Done'));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The follow-up did not save. Try again.',
    );
    // The box follows the server's data, which still says not done.
    expect(screen.getByLabelText('Done')).not.toBeChecked();
  });
});

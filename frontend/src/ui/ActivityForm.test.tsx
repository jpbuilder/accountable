import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders, stubFetch } from '../test/render';
import { ActivityForm } from './ActivityForm';

const NOW = new Date(2026, 10, 23, 10, 0);

function renderForm() {
  return renderWithProviders(
    <ActivityForm open onClose={vi.fn()} target={{ contact_id: 7 }} now={() => NOW} />,
  );
}

describe('ActivityForm (R9)', () => {
  it('shows the done checkbox only with a follow-up date', async () => {
    const user = userEvent.setup();
    renderForm();
    expect(screen.queryByLabelText('Follow-up done')).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Follow-up date'), '2026-11-25');
    expect(screen.getByLabelText('Follow-up done')).toBeInTheDocument();
    await user.clear(screen.getByLabelText('Follow-up date'));
    expect(screen.queryByLabelText('Follow-up done')).not.toBeInTheDocument();
  });

  it('defaults the time to now and refuses a time later than now', async () => {
    const user = userEvent.setup();
    const calls = stubFetch({});
    renderForm();
    const when = screen.getByLabelText('When it happened');
    expect(when).toHaveValue('2026-11-23T10:00');
    await user.type(screen.getByLabelText('Description'), 'Called about the quote');
    await user.clear(when);
    await user.type(when, '2026-11-23T11:00');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(
      await screen.findByText('The date and time cannot be later than now.'),
    ).toBeInTheDocument();
    expect(when).toHaveAttribute('aria-invalid', 'true');
    expect(calls).toHaveLength(0);
  });

  it('needs a description', async () => {
    const user = userEvent.setup();
    renderForm();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Enter a description.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('Description')).toHaveFocus());
  });

  it('logs the activity on its record', async () => {
    const user = userEvent.setup();
    const calls = stubFetch({ 'POST /activities': { id: 1 } });
    renderForm();
    await user.click(screen.getByLabelText('Call'));
    await user.type(screen.getByLabelText('Description'), '  Called about the quote ');
    await user.type(screen.getByLabelText('Follow-up date'), '2026-11-25');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.some((call) => call.method === 'POST')).toBe(true));
    const post = calls.find((call) => call.method === 'POST')!;
    expect(post.path).toBe('/activities');
    expect(post.body).toMatchObject({
      type: 'call',
      description: 'Called about the quote',
      follow_up_date: '2026-11-25',
      is_done: false,
      contact_id: 7,
    });
  });
});

describe('server errors (R21)', () => {
  it('shows an error for a field the form does not have as the form’s message', async () => {
    // For example, the contact was deleted in another tab while this form was open.
    const user = userEvent.setup();
    stubFetch({
      'POST /activities': () => ({
        status: 422,
        body: {
          detail: 'Some values are not valid.',
          errors: [{ field: 'contact_id', message: 'This contact does not exist.' }],
        },
      }),
    });
    const onClose = vi.fn();
    renderWithProviders(
      <ActivityForm open onClose={onClose} target={{ contact_id: 7 }} now={() => NOW} />,
    );
    await user.type(screen.getByLabelText('Description'), 'Called about the quote');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('This contact does not exist.');
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('editing an activity (R9)', () => {
  const ACTIVITY = {
    id: 11,
    type: 'email' as const,
    contact_id: null,
    deal_id: 4,
    description: 'Sent the proposal',
    occurred_at: new Date(2026, 10, 22, 9, 30).toISOString(),
    follow_up_date: '2026-11-25',
    is_done: false,
    created_at: '2026-11-22T09:30:00Z',
    updated_at: '2026-11-22T09:30:00Z',
    created_by: 'Jane Smith',
    updated_by: 'Jane Smith',
  };

  function renderEdit(onClose = vi.fn()) {
    renderWithProviders(
      <ActivityForm
        open
        onClose={onClose}
        target={{ deal_id: 4 }}
        activity={ACTIVITY}
        now={() => NOW}
      />,
    );
    return onClose;
  }

  it('fills in the saved values and sends the time only when it changed', async () => {
    const user = userEvent.setup();
    const calls = stubFetch({ 'PATCH /activities/11': ACTIVITY });
    const onClose = renderEdit();
    expect(screen.getByRole('heading', { name: 'Edit activity' })).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toBeChecked();
    expect(screen.getByLabelText('Description')).toHaveValue('Sent the proposal');
    expect(screen.getByLabelText('When it happened')).toHaveValue('2026-11-22T09:30');
    await user.click(screen.getByLabelText('Follow-up done'));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const patch = calls.find((call) => call.method === 'PATCH')!;
    expect(patch.path).toBe('/activities/11');
    expect(patch.body).toEqual({
      type: 'email',
      description: 'Sent the proposal',
      follow_up_date: '2026-11-25',
      is_done: true,
    });
  });

  it('sends a changed time, and no done flag without a follow-up date', async () => {
    const user = userEvent.setup();
    const calls = stubFetch({ 'PATCH /activities/11': ACTIVITY });
    const onClose = renderEdit();
    await user.click(screen.getByLabelText('Follow-up done'));
    await user.clear(screen.getByLabelText('Follow-up date'));
    const when = screen.getByLabelText('When it happened');
    await user.clear(when);
    await user.type(when, '2026-11-22T08:15');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const patch = calls.find((call) => call.method === 'PATCH')!;
    expect(patch.body).toMatchObject({
      follow_up_date: null,
      is_done: false,
      occurred_at: new Date(2026, 10, 22, 8, 15).toISOString().replace('.000Z', 'Z'),
    });
  });

  it('needs a date and time', async () => {
    const user = userEvent.setup();
    const calls = stubFetch({});
    renderEdit();
    await user.clear(screen.getByLabelText('When it happened'));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Enter the date and time.')).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it('shows a server error on its field', async () => {
    const user = userEvent.setup();
    stubFetch({
      'PATCH /activities/11': () => ({
        status: 422,
        body: {
          detail: 'Some values are not valid.',
          errors: [{ field: 'follow_up_date', message: 'Enter a real date.' }],
        },
      }),
    });
    const onClose = renderEdit();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Enter a real date.')).toBeInTheDocument();
    expect(screen.getByLabelText('Follow-up date')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('says when the save failed for another reason', async () => {
    const user = userEvent.setup();
    stubFetch({ 'PATCH /activities/11': () => ({ status: 500, body: { detail: 'Boom.' } }) });
    renderEdit();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The activity did not save. Try again.',
    );
  });

  it('closes from Cancel without saving', async () => {
    const user = userEvent.setup();
    const calls = stubFetch({});
    const onClose = renderEdit();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalled();
    expect(calls).toHaveLength(0);
  });
});

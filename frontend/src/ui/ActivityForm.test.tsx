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
    expect(await screen.findByText('The date and time cannot be later than now.')).toBeInTheDocument();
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
        body: { detail: 'Some values are not valid.', errors: [{ field: 'contact_id', message: 'This contact does not exist.' }] },
      }),
    });
    const onClose = vi.fn();
    renderWithProviders(<ActivityForm open onClose={onClose} target={{ contact_id: 7 }} now={() => NOW} />);
    await user.type(screen.getByLabelText('Description'), 'Called about the quote');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('This contact does not exist.');
    expect(onClose).not.toHaveBeenCalled();
  });
});

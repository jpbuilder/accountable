import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders, stubFetch } from '../test/render';
import { OrganizationForm } from './Organizations';

describe('OrganizationForm', () => {
  it('shows the error beside the field and announces it', async () => {
    const user = userEvent.setup();
    const calls = stubFetch({});
    renderWithProviders(<OrganizationForm open organization={null} onClose={vi.fn()} />);
    await user.type(screen.getByLabelText('Name'), '    ');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    const name = screen.getByLabelText('Name');
    const error = await screen.findByText('Enter a name.');
    expect(name).toHaveAttribute('aria-invalid', 'true');
    // The message is tied to the field, so a screen reader reads it with the field...
    expect(name.getAttribute('aria-describedby')).toContain(error.id);
    expect(name).toHaveAccessibleDescription('Enter a name.');
    // ...and focus moves to the field, so it is read out at once.
    await waitFor(() => expect(name).toHaveFocus());
    expect(calls).toHaveLength(0);
  });

  it('trims the name before the check and before sending', async () => {
    const user = userEvent.setup();
    const calls = stubFetch({ 'POST /organizations': { id: 1, name: 'Tern Software' } });
    const onClose = vi.fn();
    renderWithProviders(<OrganizationForm open organization={null} onClose={onClose} />);
    await user.type(screen.getByLabelText('Name'), '   Tern Software  ');
    await user.type(screen.getByLabelText('Industry'), 'Software');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls.find((call) => call.method === 'POST')!.body).toEqual({
      name: 'Tern Software',
      website: '',
      industry: 'Software',
      notes: '',
    });
  });

  it('checks the length limits', async () => {
    const user = userEvent.setup();
    stubFetch({});
    renderWithProviders(<OrganizationForm open organization={null} onClose={vi.fn()} />);
    await user.click(screen.getByLabelText('Name'));
    await user.paste('a'.repeat(201));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Use 200 characters or fewer.')).toBeInTheDocument();
  });

  it('shows the server field errors beside their fields', async () => {
    const user = userEvent.setup();
    stubFetch({
      'POST /organizations': () => ({
        status: 422,
        body: { detail: 'Some values are not valid.', errors: [{ field: 'website', message: 'Use 200 characters or fewer.' }] },
      }),
    });
    renderWithProviders(<OrganizationForm open organization={null} onClose={vi.fn()} />);
    await user.type(screen.getByLabelText('Name'), 'Tern');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.getByLabelText('Website')).toHaveAccessibleDescription('Use 200 characters or fewer.'));
  });
});

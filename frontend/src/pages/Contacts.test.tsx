import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders, stubFetch } from '../test/render';
import { ContactForm } from './Contacts';

describe('ContactForm', () => {
  it('starts a new contact as a lead', () => {
    stubFetch({ 'GET /organizations': [] });
    renderWithProviders(<ContactForm open contact={null} onClose={vi.fn()} />);
    expect(screen.getByLabelText('Status')).toHaveValue('lead');
  });

  it('checks the email shape and announces the error', async () => {
    const user = userEvent.setup();
    const calls = stubFetch({ 'GET /organizations': [] });
    renderWithProviders(<ContactForm open contact={null} onClose={vi.fn()} />);
    await user.type(screen.getByLabelText('Name'), 'Priya Shah');
    await user.type(screen.getByLabelText('Email'), 'priya-at-northgate');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    const email = screen.getByLabelText('Email');
    await waitFor(() => expect(email).toHaveFocus());
    expect(email).toHaveAttribute('aria-invalid', 'true');
    expect(email).toHaveAccessibleDescription('Enter an email address, such as name@example.com.');
    expect(calls.some((call) => call.method === 'POST')).toBe(false);
  });

  it('trims fields and sends the organization', async () => {
    const user = userEvent.setup();
    const calls = stubFetch({
      'GET /organizations': [{ id: 4, name: 'Northgate Logistics' }],
      'POST /contacts': { id: 9 },
    });
    const onClose = vi.fn();
    renderWithProviders(<ContactForm open contact={null} onClose={onClose} />);
    await user.type(screen.getByLabelText('Name'), '  Priya Shah ');
    await screen.findByRole('option', { name: 'Northgate Logistics' });
    await user.selectOptions(screen.getByLabelText('Organization'), '4');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls.find((call) => call.method === 'POST')!.body).toMatchObject({
      name: 'Priya Shah',
      organization_id: 4,
      status: 'lead',
    });
  });
});

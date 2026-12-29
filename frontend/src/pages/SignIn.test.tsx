import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AuthApiError, AuthRetryableFetchError } from '@supabase/auth-js';
import { beforeEach, describe, expect, it } from 'vitest';
import { signOut } from '../auth';
import { signInForTest } from '../test/render';
import { SignInPage } from './SignIn';

let client: Awaited<ReturnType<typeof signInForTest>>;

beforeEach(async () => {
  client = await signInForTest();
  await signOut();
});

const email = () => screen.getByLabelText('Email');
const password = () => screen.getByLabelText('Password');
const button = () => screen.getByRole('button');

function refuseWith(error: Error) {
  client.signInWithPassword.mockResolvedValue({
    data: { session: null, user: null },
    error,
  } as never);
}

describe('the sign-in screen (R26, spec 4.7)', () => {
  it('has the heading, the two fields and the button, with focus on the email', () => {
    document.title = 'Sam Lee · Accountable';
    render(<SignInPage notice={null} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();
    expect(screen.getByText('Accountable')).toBeVisible();
    expect(email()).toHaveFocus();
    expect(password()).toHaveAttribute('type', 'password');
    expect(button()).toHaveTextContent('Sign in');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(document.title).toBe('Sign in · Accountable');
  });

  it('asks for both when both are empty, and focuses the first', async () => {
    const user = userEvent.setup();
    render(<SignInPage notice={null} />);
    await user.click(button());
    expect(email()).toHaveAccessibleDescription('Enter your email.');
    expect(password()).toHaveAccessibleDescription('Enter your password.');
    expect(email()).toHaveFocus();
    expect(client.signInWithPassword).not.toHaveBeenCalled();
  });

  it('asks for the password when only that is empty', async () => {
    const user = userEvent.setup();
    render(<SignInPage notice={null} />);
    await user.type(email(), 'jane.smith@example.com{Enter}');
    expect(screen.queryByText('Enter your email.')).toBeNull();
    expect(password()).toHaveAccessibleDescription('Enter your password.');
    expect(password()).toHaveFocus();
  });

  it('turns the button off while it signs in, and sends the email without spaces around it', async () => {
    let finish = () => {};
    client.signInWithPassword.mockImplementation((async () => {
      await new Promise<void>((resolve) => (finish = resolve));
      return { data: {}, error: new AuthApiError('Invalid', 400, 'invalid_credentials') };
    }) as never);
    const user = userEvent.setup();
    render(<SignInPage notice={null} />);
    await user.type(email(), ' jane.smith@example.com ');
    await user.type(password(), ' secret {Enter}');
    expect(button()).toBeDisabled();
    expect(button()).toHaveTextContent('Signing in…');
    expect(client.signInWithPassword).toHaveBeenCalledWith({
      email: 'jane.smith@example.com',
      password: ' secret ',
    });
    await user.type(password(), '{Enter}');
    expect(client.signInWithPassword).toHaveBeenCalledTimes(1);
    finish();
    await waitFor(() => expect(button()).toBeEnabled());
    expect(button()).toHaveTextContent('Sign in');
  });

  it.each([
    ['Wrong email or password.', new AuthApiError('Invalid', 400, 'invalid_credentials')],
    [
      'Too many tries. Wait a few minutes, then try again.',
      new AuthApiError('Slow down', 429, 'over_request_rate_limit'),
    ],
    [
      "Can't reach the sign-in service. Check your internet connection.",
      new AuthRetryableFetchError('Failed to fetch', 0),
    ],
  ])('says "%s", keeps the email, and clears and focuses the password', async (message, error) => {
    refuseWith(error);
    const user = userEvent.setup();
    render(<SignInPage notice={null} />);
    await user.type(email(), 'jane.smith@example.com');
    await user.type(password(), 'wrong');
    await user.click(button());
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(email()).toHaveValue('jane.smith@example.com');
    expect(password()).toHaveValue('');
    expect(password()).toHaveFocus();
  });

  it('says that the session has ended, until the next try', async () => {
    const user = userEvent.setup();
    render(<SignInPage notice="ended" />);
    expect(screen.getByRole('alert')).toHaveTextContent('Your session has ended. Sign in again.');
    await user.click(button());
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

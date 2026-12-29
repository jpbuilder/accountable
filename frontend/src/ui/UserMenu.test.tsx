import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { setTheme, THEME_KEY } from '../theme';
import { ME, renderWithProviders, signInForTest, stubFetch } from '../test/render';
import { UserMenu } from './UserMenu';

let client: Awaited<ReturnType<typeof signInForTest>>;

beforeEach(async () => {
  client = await signInForTest();
});

afterEach(() => {
  setTheme('light');
  localStorage.clear();
});

function show(routes = {}) {
  stubFetch(routes);
  renderWithProviders(
    <>
      <UserMenu />
      <button type="button">Outside</button>
    </>,
  );
  return userEvent.setup();
}

const button = () => screen.findByRole('button', { name: 'Jane Smith, menu' });
const signOutButton = () => screen.queryByRole('button', { name: 'Sign out' });

describe('the user menu (R29)', () => {
  it('opens from the initials, with the name, the email, the theme and Sign out', async () => {
    const user = show();
    const opener = await button();
    expect(within(opener).getByText('JS')).toBeVisible();
    expect(opener).toHaveAccessibleName('Jane Smith, menu');
    expect(opener).toHaveAttribute('aria-expanded', 'false');
    expect(signOutButton()).toBeNull();
    await user.click(opener);
    expect(opener).toHaveAttribute('aria-expanded', 'true');
    const panel = document.getElementById(opener.getAttribute('aria-controls')!)!;
    expect(within(panel).getByText(ME.name)).toBeVisible();
    expect(within(panel).getByText(ME.email)).toBeVisible();
    const themes = within(within(panel).getByRole('group', { name: 'Theme' }));
    expect(
      themes.getAllByRole('radio').map((radio) => radio.closest('label')!.textContent),
    ).toEqual(['Light', 'Dark', 'System']);
    expect(within(panel).getByRole('button', { name: 'Sign out' })).toBeVisible();
  });

  it('closes from its button', async () => {
    const user = show();
    await user.click(await button());
    await user.click(await button());
    expect(signOutButton()).toBeNull();
  });

  it('closes with Escape, which returns focus to the button', async () => {
    const user = show();
    await user.click(await button());
    await user.tab();
    expect(screen.getByRole('radio', { name: 'Light' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(signOutButton()).toBeNull();
    expect(await button()).toHaveFocus();
  });

  it('closes with Escape after a click on its own text, which leaves it open', async () => {
    const user = show();
    await user.click(await button());
    await user.click(screen.getByText(ME.email));
    expect(signOutButton()).toBeVisible();
    await user.keyboard('{Escape}');
    expect(signOutButton()).toBeNull();
    expect(await button()).toHaveFocus();
  });

  it('ignores Escape when it is closed', async () => {
    const user = show();
    await button();
    screen.getByRole('button', { name: 'Outside' }).focus();
    await user.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: 'Outside' })).toHaveFocus();
  });

  it('closes with a click outside, and leaves focus where the person clicked', async () => {
    const user = show();
    await user.click(await button());
    await user.click(screen.getByRole('button', { name: 'Outside' }));
    expect(signOutButton()).toBeNull();
    expect(screen.getByRole('button', { name: 'Outside' })).toHaveFocus();
  });

  it('closes when Tab leaves it', async () => {
    const user = show();
    await user.click(await button());
    signOutButton()!.focus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Outside' })).toHaveFocus();
    expect(signOutButton()).toBeNull();
  });
});

describe('the theme (R25)', () => {
  it('is light at first, applies a choice at once, saves it and stays open', async () => {
    const user = show();
    await user.click(await button());
    expect(screen.getByRole('radio', { name: 'Light' })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: 'Dark' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(localStorage.getItem(THEME_KEY)).toBe('dark');
    expect(screen.getByRole('radio', { name: 'Dark' })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: 'System' }));
    // The tests' device is in light mode.
    expect(document.documentElement).not.toHaveAttribute('data-theme');
    expect(localStorage.getItem(THEME_KEY)).toBe('system');
    expect(screen.getByRole('radio', { name: 'System' })).toBeChecked();
  });

  it('moves with the arrow keys', async () => {
    const user = show();
    await user.click(await button());
    await user.tab();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('radio', { name: 'Dark' })).toBeChecked();
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
  });
});

describe('before the name is known', () => {
  it('has a button that opens the menu while the name loads', async () => {
    const user = show();
    vi.stubGlobal('fetch', () => new Promise(() => {}));
    await user.click(screen.getByRole('button', { name: 'Your menu' }));
    expect(signOutButton()).toBeVisible();
    expect(screen.getByRole('group', { name: 'Theme' })).toBeVisible();
  });

  it('says that the name did not load, and can still sign out', async () => {
    const user = show({ 'GET /me': () => ({ status: 500, body: {} }) });
    await user.click(screen.getByRole('button', { name: 'Your menu' }));
    expect(await screen.findByText('Your name did not load.')).toBeVisible();
    await user.click(signOutButton()!);
    expect(client.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });
});

describe('Sign out (R26)', () => {
  it('shows the sign-in screen in the chosen theme, with no record left in memory', async () => {
    stubFetch({ 'GET /organizations': [{ id: 1, name: 'Harbor Foods' }] });
    const { client: queryClient } = renderWithProviders(<App />, { route: '/organizations' });
    const user = userEvent.setup();
    expect(await screen.findByText('Harbor Foods')).toBeVisible();
    await user.click(await button());
    await user.click(screen.getByRole('radio', { name: 'Dark' }));
    await user.click(signOutButton()!);
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeVisible();
    expect(client.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(localStorage.getItem(THEME_KEY)).toBe('dark');
    expect(screen.queryByText('Harbor Foods')).toBeNull();
    expect(screen.queryByText(ME.name)).toBeNull();
    await waitFor(() => expect(queryClient.getQueryCache().getAll()).toEqual([]));
    expect(screen.getByLabelText('Email')).toHaveFocus();
  });
});

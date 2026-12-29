// The theme choice (R25, spec 4.9): light, dark or system, kept in this browser's localStorage. The
// mode on screen is the data-theme attribute on <html>: the script in index.html sets it before the
// page paints, and setTheme() or a change to the device's setting changes it. Nothing else in the
// app knows the mode; components use the tokens, and the Dashboard charts read them again through
// useTheme().

import { useSyncExternalStore } from 'react';

/** What is on screen. */
export type Mode = 'light' | 'dark';

/** What the person chose. System follows the device. */
export type Theme = Mode | 'system';

/** The localStorage key. index.html reads the same key. */
export const THEME_KEY = 'accountable-theme';

const DEVICE_IS_DARK = '(prefers-color-scheme: dark)';

/** The saved choice. Nothing saved, an unknown value or a blocked localStorage mean light. */
export function readTheme(): Theme {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === 'dark' || saved === 'system' ? saved : 'light';
  } catch {
    return 'light';
  }
}

/** Save the choice. If localStorage refuses, the choice still holds until the page is closed. */
export function saveTheme(theme: Theme): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Not saved, and by design nothing is shown as an error (spec 4.9): the choice holds for now.
  }
}

/** Show the mode: dark sets data-theme="dark" on <html>; light removes it, so :root applies. */
export function applyTheme(theme: Theme): void {
  const dark = theme === 'dark' || (theme === 'system' && matchMedia(DEVICE_IS_DARK).matches);
  if (dark) document.documentElement.setAttribute('data-theme', 'dark');
  else document.documentElement.removeAttribute('data-theme');
}

// Kept here as well as in localStorage, so the choice works when localStorage doesn't.
let choice = readTheme();

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function show() {
  applyTheme(choice);
  for (const listener of listeners) listener();
}

/** Change the theme at once, save it, and tell every component that uses it. */
export function setTheme(theme: Theme): void {
  choice = theme;
  saveTheme(theme);
  show();
}

/** Follow the device's setting for as long as the choice is System. Called once, by main.tsx. */
export function followDevice(): void {
  matchMedia(DEVICE_IS_DARK).addEventListener('change', () => {
    if (choice === 'system') show();
  });
}

function shownMode(): Mode {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

/** The mode on screen, light or dark. Components that use it render again when it changes. */
export function useTheme(): Mode {
  return useSyncExternalStore(subscribe, shownMode);
}

/** The person's choice, for the user menu. */
export function useThemeChoice(): Theme {
  return useSyncExternalStore(subscribe, () => choice);
}

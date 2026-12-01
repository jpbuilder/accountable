// The light or dark choice (R25, spec 4.9). It is kept in this browser's localStorage. The mode on
// screen is the data-theme attribute on <html>: the script in index.html sets it from the saved
// choice before the page paints, and setTheme() changes it. Nothing else in the app knows the
// mode; components use the tokens, and the Dashboard charts read them again through useTheme().

import { useSyncExternalStore } from 'react';

export type Theme = 'light' | 'dark';

/** The localStorage key. index.html reads the same key. */
export const THEME_KEY = 'accountable-theme';

/** The saved choice. Nothing saved, an unknown value or a blocked localStorage mean light. */
export function readTheme(): Theme {
  try {
    return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

/** Save the choice. If localStorage refuses, the mode still changes until the page is closed. */
export function saveTheme(theme: Theme): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Not saved, and by design nothing is shown as an error (spec 4.9): the choice holds for now.
  }
}

/** Show the mode: dark sets data-theme="dark" on <html>; light removes it, so :root applies. */
export function applyTheme(theme: Theme): void {
  if (theme === 'dark') document.documentElement.setAttribute('data-theme', 'dark');
  else document.documentElement.removeAttribute('data-theme');
}

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function shownTheme(): Theme {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

/** Change the mode at once, save it, and tell every useTheme() user. */
export function setTheme(theme: Theme): void {
  applyTheme(theme);
  saveTheme(theme);
  for (const listener of listeners) listener();
}

/** The mode on screen. Components that use it render again when it changes. */
export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, shownTheme);
}

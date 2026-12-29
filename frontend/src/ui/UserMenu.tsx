// The user menu (R29, spec 4.7): the person's name and email, the theme (R25) and Sign out. The
// button is always there, so signing out never waits for the name to load.

import { useEffect, useId, useRef, useState, type FocusEvent } from 'react';
import { useMe } from '../api';
import { signOut } from '../auth';
import { setTheme, useThemeChoice, type Theme } from '../theme';

const THEMES: { value: Theme; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
];

export function UserMenu() {
  const id = useId();
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const me = useMe();
  const theme = useThemeChoice();

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false);
    }
    // On the document, as a click on the menu's own text leaves focus on no control in it.
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    }
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  /** Tabbing out closes the menu, so it never covers the control that has focus. */
  function onBlur(event: FocusEvent) {
    const next = event.relatedTarget;
    if (next && !wrapper.current?.contains(next)) setOpen(false);
  }

  return (
    <div className="user-menu" ref={wrapper} onBlur={onBlur}>
      <button
        ref={button}
        type="button"
        className="user-button"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
      >
        {/* The initials stand for the name, which is what a screen reader hears. */}
        <span className="visually-hidden">{me.data ? `${me.data.name}, menu` : 'Your menu'}</span>
        {me.data ? <span aria-hidden="true">{me.data.initials}</span> : <PersonIcon />}
      </button>
      {open && (
        <div id={id} className="floating user-panel">
          {me.data ? (
            <div>
              <p className="user-name">{me.data.name}</p>
              <p className="user-email">{me.data.email}</p>
            </div>
          ) : (
            <p className="user-email">{me.isError ? 'Your name did not load.' : 'Loading…'}</p>
          )}
          <fieldset className="theme-choice">
            <legend>Theme</legend>
            <div className="radio-row">
              {THEMES.map(({ value, label }) => (
                <label key={value}>
                  <input
                    type="radio"
                    name={`${id}-theme`}
                    value={value}
                    checked={theme === value}
                    onChange={() => setTheme(value)}
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          <button type="button" className="btn btn-secondary" onClick={() => void signOut()}>
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}

/** In place of the initials until the name is known. */
function PersonIcon() {
  return (
    <svg viewBox="0 0 20 20" width="18" height="18" fill="currentColor" aria-hidden="true">
      <circle cx="10" cy="6" r="4" />
      <path d="M2 18a8 7 0 0 1 16 0z" />
    </svg>
  );
}

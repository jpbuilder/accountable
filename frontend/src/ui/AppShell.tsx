// The frame of every page (spec 4.7): the sidebar with the wordmark, the five sections and the Dark
// mode switch (R25), the top bar, and the main area. Page gives each page its one main heading and its browser tab title (R2).

import { useEffect, type ReactNode } from 'react';
import { Link, NavLink, Outlet } from 'react-router';
import { setTheme, useTheme } from '../theme';
import { TopBar } from './TopBar';

const SECTIONS = [
  { to: '/dashboard', label: 'Dashboard' },
  { to: '/organizations', label: 'Organizations' },
  { to: '/contacts', label: 'Contacts' },
  { to: '/deals', label: 'Deals' },
  { to: '/pipeline', label: 'Pipeline' },
];

export function AppShell() {
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to main content
      </a>
      <div className="app">
        <aside className="side">
          <NavLink
            to="/dashboard"
            className="wordmark"
            aria-label="Accountable, go to the Dashboard"
          >
            Accountable
          </NavLink>
          <nav className="nav" aria-label="Sections">
            {SECTIONS.map((section) => (
              <NavLink key={section.to} to={section.to}>
                {section.label}
              </NavLink>
            ))}
          </nav>
          <ThemeSwitch />
        </aside>
        <div className="main-column">
          <TopBar />
          <main id="main" className="content" tabIndex={-1}>
            <Outlet />
          </main>
        </div>
      </div>
    </>
  );
}

/** The Dark mode switch at the foot of the sidebar (R25, spec 4.8). Space and Enter work as for any button. */
export function ThemeSwitch() {
  const dark = useTheme() === 'dark';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      className="theme-switch"
      onClick={() => setTheme(dark ? 'light' : 'dark')}
    >
      <span className="theme-track" aria-hidden="true">
        <span className="theme-knob" />
      </span>
      Dark mode
    </button>
  );
}

interface PageProps {
  title: string;
  /** Text above the heading, such as a link back to the list. */
  eyebrow?: ReactNode;
  /** The Dashboard's accent line in Instrument Serif. */
  accent?: string;
  actions?: ReactNode;
  /** Pills under the heading, such as the stage and Late markers. */
  pills?: ReactNode;
  children: ReactNode;
}

export function Page({ title, eyebrow, accent, actions, pills, children }: PageProps) {
  useEffect(() => {
    document.title = `${title} · Accountable`;
  }, [title]);
  return (
    <>
      <header className="page-head">
        <div>
          {eyebrow && <div className="eyebrow">{eyebrow}</div>}
          <h1>{title}</h1>
          {accent && <p className="accent">{accent}</p>}
          {pills && <div className="head-pills">{pills}</div>}
        </div>
        {actions && <div className="head-actions">{actions}</div>}
      </header>
      {children}
    </>
  );
}

/** A short message while data loads, or when it could not load. */
export function Status({ loading, error }: { loading: boolean; error: unknown }) {
  if (loading) return <p className="empty">Loading…</p>;
  if (error)
    return (
      <p className="empty" role="alert">
        This did not load. Refresh the page to try again.
      </p>
    );
  return null;
}

/** The page for a record that does not exist, with a link back to its list. */
export function MissingRecord({
  title,
  back,
  backLabel,
}: {
  title: string;
  back: string;
  backLabel: string;
}) {
  return (
    <Page title={title}>
      <div className="panel not-found">
        <p>It may have been deleted.</p>
        <Link className="btn btn-secondary" to={back}>
          Back to {backLabel}
        </Link>
      </div>
    </Page>
  );
}

/**
 * A record id from the address, or null when the address cannot name a record, such as
 * /deals/abc or /deals/1.5. The page then shows its not-found message without asking the server (R2).
 */
export function parseRecordId(value: string | undefined): number | null {
  if (!value || !/^\d+$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

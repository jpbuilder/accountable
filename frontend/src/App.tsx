// Routes, one table of paths (spec 4.9). Signed out, every address shows the sign-in screen (R26).

import { useEffect, useLayoutEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Navigate, Route, Routes, useLocation, useNavigationType } from 'react-router';
import { currentSession, onSessionEnd, useAuth } from './auth';
import { AppShell } from './ui/AppShell';
import { ContactDetailPage, ContactsPage } from './pages/Contacts';
import { DashboardPage } from './pages/Dashboard';
import { DealDetailPage, DealsPage } from './pages/Deals';
import { NotFoundPage } from './pages/NotFound';
import { OrganizationDetailPage, OrganizationsPage } from './pages/Organizations';
import { PipelinePage } from './pages/Pipeline';
import { SignInPage } from './pages/SignIn';

export const ROUTES = [
  { path: '/dashboard', element: <DashboardPage /> },
  { path: '/organizations', element: <OrganizationsPage /> },
  { path: '/organizations/:id', element: <OrganizationDetailPage /> },
  { path: '/contacts', element: <ContactsPage /> },
  { path: '/contacts/:id', element: <ContactDetailPage /> },
  { path: '/deals', element: <DealsPage /> },
  { path: '/deals/:id', element: <DealDetailPage /> },
  { path: '/pipeline', element: <PipelinePage /> },
];

/** Opens each page at its top. Back and Forward are left to the browser, which returns to the place left. */
function useScrollToTop() {
  const { pathname } = useLocation();
  const navigation = useNavigationType();
  useLayoutEffect(() => {
    if (navigation !== 'POP') window.scrollTo(0, 0);
  }, [pathname, navigation]);
}

export function App() {
  useScrollToTop();
  const { status, notice } = useAuth();
  const queryClient = useQueryClient();
  // No record stays in the page's memory after signing out.
  useEffect(() => onSessionEnd(() => queryClient.clear()), [queryClient]);

  if (status === 'loading') {
    return (
      <main className="sign-in">
        <p className="empty">Loading…</p>
      </main>
    );
  }
  // The address stays as it is, so signing in opens the page asked for.
  if (status === 'out') return <SignInPage notice={notice} />;
  // A new session starts every page afresh, so nothing of the last person's stays on screen.
  return (
    <Routes key={currentSession()}>
      <Route element={<AppShell />}>
        <Route index element={<Navigate to="/dashboard" replace />} />
        {ROUTES.map((route) => (
          <Route key={route.path} path={route.path} element={route.element} />
        ))}
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

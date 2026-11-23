// Routes, one table of paths (spec 4.9).

import { Navigate, Route, Routes } from 'react-router';
import { AppShell } from './ui/AppShell';
import { ContactDetailPage, ContactsPage } from './pages/Contacts';
import { DashboardPage } from './pages/Dashboard';
import { DealDetailPage, DealsPage } from './pages/Deals';
import { NotFoundPage } from './pages/NotFound';
import { OrganizationDetailPage, OrganizationsPage } from './pages/Organizations';
import { PipelinePage } from './pages/Pipeline';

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

export function App() {
  return (
    <Routes>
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

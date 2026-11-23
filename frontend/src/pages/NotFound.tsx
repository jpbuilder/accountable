// Page not found (R2): a short message with a link to the Dashboard.

import { Link } from 'react-router';
import { Page } from '../ui/AppShell';

export function NotFoundPage() {
  return (
    <Page title="Page not found">
      <div className="panel not-found">
        <p>There is no page at this address.</p>
        <Link className="btn btn-primary" to="/dashboard">
          Go to the Dashboard
        </Link>
      </div>
    </Page>
  );
}

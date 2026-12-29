// Entry point: the session, the query client, the router and the styles.

import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError } from './api';
import { App } from './App';
import { startAuth } from './auth';
import { followDevice } from './theme';
import './styles/fonts';
import './styles/tokens.css';
import './styles/global.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // A missing record or a refused request will not succeed on a second try.
      retry: (failureCount, error) =>
        !(error instanceof ApiError && error.status < 500) && failureCount < 2,
    },
  },
});

void startAuth();
followDevice();

// No <StrictMode>: the app is served in development mode (decision 13), where StrictMode renders
// every component twice. That doubles the time to show 1,000 contacts (R22).
createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={queryClient}>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </QueryClientProvider>,
);

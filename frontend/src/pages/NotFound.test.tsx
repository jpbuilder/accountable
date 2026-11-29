import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '../test/render';
import { NotFoundPage } from './NotFound';

describe('NotFoundPage', () => {
  it('says there is no page and links to the Dashboard (R2)', () => {
    renderWithProviders(<NotFoundPage />);
    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
    expect(screen.getByText('There is no page at this address.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to the Dashboard' })).toHaveAttribute(
      'href',
      '/dashboard',
    );
    expect(document.title).toBe('Page not found · Accountable');
  });
});

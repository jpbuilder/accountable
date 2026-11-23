import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LatePill, StagePill, StatusPill } from './Pill';

describe('pills (R21: colour is never the only signal)', () => {
  it('shows the word Late and the day count', () => {
    render(<LatePill daysLate={9} />);
    expect(screen.getByText('Late, 9 days')).toBeInTheDocument();
  });

  it('names each stage and status', () => {
    render(
      <>
        <StagePill stage="negotiation" />
        <StatusPill status="customer" />
      </>,
    );
    expect(screen.getByText('Negotiation')).toBeInTheDocument();
    expect(screen.getByText('Customer')).toBeInTheDocument();
  });
});

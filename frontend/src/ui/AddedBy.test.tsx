import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AddedBy } from './AddedBy';

// Local times, because each date shows in the computer's own time zone.
const NOV_23 = new Date(2026, 10, 23, 9, 40).toISOString();
const DEC_2 = new Date(2026, 11, 2, 9, 40).toISOString();

const ADDED = {
  created_at: NOV_23,
  updated_at: NOV_23,
  created_by: 'Jane Smith',
  updated_by: 'Jane Smith',
};
const CHANGED = { ...ADDED, updated_at: DEC_2, updated_by: 'Sam Lee' };

describe('AddedBy (R27)', () => {
  it('says who added a record and when, and nothing more until it is changed', () => {
    render(<AddedBy record={ADDED} />);
    expect(screen.getByText('Added by Jane Smith on 23 Nov 2026')).toBeInTheDocument();
    expect(screen.queryByText(/Last changed/)).toBeNull();
  });

  it('says who last changed it and when', () => {
    render(<AddedBy record={CHANGED} />);
    expect(screen.getByText('Added by Jane Smith on 23 Nov 2026')).toBeInTheDocument();
    expect(screen.getByText('Last changed by Sam Lee on 2 Dec 2026')).toBeInTheDocument();
  });

  it('shows a change by the person who added it', () => {
    render(<AddedBy record={{ ...CHANGED, updated_by: 'Jane Smith' }} />);
    expect(screen.getByText('Last changed by Jane Smith on 2 Dec 2026')).toBeInTheDocument();
  });

  it('shows a change by someone else in the second the record was added', () => {
    render(<AddedBy record={{ ...ADDED, updated_by: 'Sam Lee' }} />);
    expect(screen.getByText('Last changed by Sam Lee on 23 Nov 2026')).toBeInTheDocument();
  });

  it('says Not recorded once for a record from before names were kept, even one changed then', () => {
    const { container } = render(
      <AddedBy record={{ ...CHANGED, created_by: null, updated_by: null }} />,
    );
    expect(container).toHaveTextContent(/^Not recorded$/);
  });

  it('names whoever has changed such a record since', () => {
    render(<AddedBy record={{ ...CHANGED, created_by: null }} />);
    expect(screen.getByText('Not recorded')).toBeInTheDocument();
    expect(screen.getByText('Last changed by Sam Lee on 2 Dec 2026')).toBeInTheDocument();
  });

  it('leaves the dates out when asked', () => {
    render(<AddedBy record={CHANGED} dates={false} />);
    expect(screen.getByText('Added by Jane Smith')).toBeInTheDocument();
    expect(screen.getByText('Last changed by Sam Lee')).toBeInTheDocument();
  });
});

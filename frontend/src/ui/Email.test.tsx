import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Email } from './Email';

describe('Email', () => {
  it('may break after the @ and nowhere else', () => {
    const { container } = render(<Email address="jane.smith@example.com" />);
    expect(container.innerHTML).toBe('jane.smith@<wbr>example.com');
    expect(container).toHaveTextContent('jane.smith@example.com');
  });

  it('shows text with no @ as it is', () => {
    const { container } = render(<Email address="jane" />);
    expect(container).toHaveTextContent('jane');
  });
});

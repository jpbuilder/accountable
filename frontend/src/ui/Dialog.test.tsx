import { useState } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmDialog, Dialog } from './Dialog';
import { organizationImpactText } from '../pages/Organizations';
import { contactImpactText } from '../pages/Contacts';
import { dealImpactText } from '../pages/Deals';

function DialogHarness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Add organization
      </button>
      <button type="button">Outside</button>
      <Dialog open={open} title="Add organization" onClose={() => setOpen(false)}>
        <input aria-label="Name" />
        <button type="button">Cancel</button>
        <button type="button">Save</button>
      </Dialog>
    </>
  );
}

describe('Dialog (R21)', () => {
  it('traps focus inside the dialog', async () => {
    const user = userEvent.setup();
    render(<DialogHarness />);
    await user.click(screen.getByRole('button', { name: 'Add organization' }));
    expect(screen.getByLabelText('Name')).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Save' })).toHaveFocus();
    await user.tab();
    expect(screen.getByLabelText('Name')).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByRole('button', { name: 'Save' })).toHaveFocus();
  });

  it('closes with Escape and returns focus to the control that opened it', async () => {
    const user = userEvent.setup();
    render(<DialogHarness />);
    const opener = screen.getByRole('button', { name: 'Add organization' });
    await user.click(opener);
    expect(screen.getByRole('heading', { name: 'Add organization' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByLabelText('Name')).not.toBeInTheDocument());
    expect(opener).toHaveFocus();
  });
});

function ConfirmHarness({ onConfirm }: { onConfirm: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Delete Northgate Logistics
      </button>
      <ConfirmDialog
        open={open}
        title="Delete Northgate Logistics?"
        message={organizationImpactText({ contacts: 4, deals: 3 })}
        onConfirm={onConfirm}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

describe('ConfirmDialog (R8)', () => {
  it('shows the impact text with the counts', async () => {
    const user = userEvent.setup();
    render(<ConfirmHarness onConfirm={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Delete Northgate Logistics' }));
    expect(screen.getByText('Its 4 contacts and 3 deals stay. They will no longer link to an organization.')).toBeInTheDocument();
  });

  it('focuses Cancel when it opens', async () => {
    const user = userEvent.setup();
    render(<ConfirmHarness onConfirm={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Delete Northgate Logistics' }));
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
  });

  it('deletes nothing until Delete is pressed', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(<ConfirmHarness onConfirm={onConfirm} />);
    const opener = screen.getByRole('button', { name: 'Delete Northgate Logistics' });
    await user.click(opener);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(opener).toHaveFocus();
    await user.click(opener);
    await user.keyboard('{Enter}'); // Cancel has focus, so Enter cancels
    expect(onConfirm).not.toHaveBeenCalled();
    await user.click(opener);
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('words the impact for each record type', () => {
    expect(organizationImpactText({ contacts: 1, deals: 0 })).toBe(
      'Its 1 contact and 0 deals stay. They will no longer link to an organization.',
    );
    expect(organizationImpactText({ contacts: 0, deals: 0 })).toBe('It has no contacts or deals. Only the organization is deleted.');
    expect(contactImpactText({ activities: 2, deals: 3 })).toBe(
      'Its 2 activities will be deleted. Its 3 deals stay and will no longer have a main contact.',
    );
    expect(contactImpactText({ activities: 1, deals: 0 })).toBe(
      'Its 1 activity will be deleted. It is not the main contact on any deal.',
    );
    expect(dealImpactText({ activities: 5, stage_changes: 2 })).toBe('Its 5 activities and 2 stage changes will be deleted.');
  });
});

describe('focus after a delete (R21)', () => {
  it('goes to the start of the page content, because the opener has gone with its record', async () => {
    const user = userEvent.setup();
    render(
      <main id="main" tabIndex={-1}>
        <ConfirmHarness onConfirm={vi.fn()} />
      </main>,
    );
    await user.click(screen.getByRole('button', { name: 'Delete Northgate Logistics' }));
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.getByRole('main')).toHaveFocus());
  });
});

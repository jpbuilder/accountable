import { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmDialog, Dialog, useConfirm } from './Dialog';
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

function ConfirmHarness({ onConfirm }: { onConfirm: () => Promise<unknown> | void }) {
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
    expect(
      screen.getByText(
        'Its 4 contacts and 3 deals stay. They will no longer link to an organization.',
      ),
    ).toBeInTheDocument();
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
    expect(organizationImpactText({ contacts: 0, deals: 0 })).toBe(
      'It has no contacts or deals. Only the organization is deleted.',
    );
    expect(contactImpactText({ activities: 2, deals: 3 })).toBe(
      'Its 2 activities will be deleted. Its 3 deals stay and will no longer have a main contact.',
    );
    expect(contactImpactText({ activities: 1, deals: 0 })).toBe(
      'Its 1 activity will be deleted. It is not the main contact on any deal.',
    );
    expect(dealImpactText({ activities: 5, stage_changes: 2 })).toBe(
      'Its 5 activities and 2 stage changes will be deleted.',
    );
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

describe('Dialog edge cases (R21)', () => {
  it('closes when its open prop turns false', async () => {
    function Controlled() {
      const [open, setOpen] = useState(true);
      return (
        <>
          <button type="button" onClick={() => setOpen(false)}>
            Close from outside
          </button>
          <Dialog open={open} title="Edit" onClose={() => setOpen(false)}>
            <p>Body</p>
          </Dialog>
        </>
      );
    }
    render(<Controlled />);
    const dialog = screen.getByRole('dialog') as HTMLDialogElement;
    expect(dialog.open).toBe(true);
    // The modal makes the page inert, so the button is pressed directly.
    screen.getByRole('button', { name: 'Close from outside', hidden: true }).click();
    await waitFor(() => expect(dialog.open).toBe(false));
    expect(screen.queryByText('Body')).toBeNull();
  });

  it('leaves Tab to the browser when the dialog has nothing to focus, and pulls stray focus back in', async () => {
    const user = userEvent.setup();
    function Plain({ withButtons }: { withButtons: boolean }) {
      return (
        <Dialog open title="Note" onClose={vi.fn()}>
          {withButtons ? (
            <>
              <button type="button">First</button>
              <button type="button">Last</button>
            </>
          ) : (
            <p>Nothing to press</p>
          )}
        </Dialog>
      );
    }
    const { rerender } = render(<Plain withButtons={false} />);
    // With nothing to move focus to, the dialog does not take over Tab.
    const notPrevented = fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Tab' });
    expect(notPrevented).toBe(true);
    rerender(<Plain withButtons />);
    const dialog = screen.getByRole('dialog');
    // Focus that has left the dialog comes back to the first control on Tab, or the last on Shift+Tab.
    dialog.focus();
    await user.keyboard('{Tab}');
    expect(screen.getByRole('button', { name: 'First' })).toHaveFocus();
    dialog.focus();
    await user.keyboard('{Shift>}{Tab}{/Shift}');
    expect(screen.getByRole('button', { name: 'Last' })).toHaveFocus();
  });

  it('leaves other keys alone', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <Dialog open title="Note" onClose={onClose}>
        <input aria-label="Name" />
      </Dialog>,
    );
    await user.type(screen.getByLabelText('Name'), 'Ada');
    expect(screen.getByLabelText('Name')).toHaveValue('Ada');
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('ConfirmDialog when the delete fails (R8, R21)', () => {
  it('says so, lets the user try again, and starts fresh when opened again', async () => {
    const user = userEvent.setup();
    let release: () => void = () => {};
    const onConfirm = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            release = resolve;
          }),
      )
      .mockRejectedValueOnce(new Error('offline'));
    render(
      <main id="main" tabIndex={-1}>
        <ConfirmHarness onConfirm={onConfirm} />
      </main>,
    );
    const opener = screen.getByRole('button', { name: 'Delete Northgate Logistics' });
    await user.click(opener);
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The delete did not save. Try again.',
    );
    const deleteButton = screen.getByRole('button', { name: 'Delete' });
    expect(deleteButton).toBeEnabled();
    // While the second try is saving, Delete cannot be pressed again and the error is cleared.
    await user.click(deleteButton);
    expect(deleteButton).toBeDisabled();
    expect(screen.queryByRole('alert')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(opener).toHaveFocus();
    release();
    // Opened again, the dialog has no error and Delete can be pressed.
    await user.click(opener);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    // The late delete from the cancelled try does not send focus to the page content.
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(opener).toHaveFocus());
  });

  it('returns focus to the opener after a cancel that follows an earlier delete', async () => {
    const user = userEvent.setup();
    render(
      <main id="main" tabIndex={-1}>
        <ConfirmHarness onConfirm={vi.fn()} />
      </main>,
    );
    const opener = screen.getByRole('button', { name: 'Delete Northgate Logistics' });
    await user.click(opener);
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.getByRole('main')).toHaveFocus());
    await user.click(opener);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(opener).toHaveFocus());
  });
});

describe('useConfirm', () => {
  it('opens a ConfirmDialog for a request and closes it after the delete', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    function Asker() {
      const confirm = useConfirm();
      return (
        <>
          <button
            type="button"
            onClick={() =>
              confirm.ask({ title: 'Delete this activity?', message: 'Only it goes.', onConfirm })
            }
          >
            Ask
          </button>
          <ConfirmDialog {...confirm.props} />
        </>
      );
    }
    render(<Asker />);
    expect(screen.queryByRole('heading', { name: 'Delete this activity?' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Ask' }));
    expect(screen.getByRole('heading', { name: 'Delete this activity?' })).toBeInTheDocument();
    expect(screen.getByText('Only it goes.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'Delete this activity?' })).toBeNull(),
    );
  });
});

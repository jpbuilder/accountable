// Dialog wraps the native <dialog> element (spec 4.1). It traps focus, closes with Escape and
// returns focus to the control that opened it (R21). ConfirmDialog asks before a delete (R8).

import {
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function focusables(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => !el.hasAttribute('inert'),
  );
}

interface DialogProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** The element to focus when the dialog opens. Defaults to the first control. */
  initialFocus?: RefObject<HTMLElement | null>;
  /** The element to focus when the dialog closes, instead of the control that opened it. */
  returnFocus?: () => HTMLElement | null;
}

export function Dialog({ open, title, onClose, children, initialFocus, returnFocus }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      opener.current = document.activeElement as HTMLElement | null;
      dialog.showModal();
      const target = initialFocus?.current ?? focusables(dialog)[0];
      target?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, initialFocus]);

  // Return focus to the opener when the dialog closes, however it closes. An effect event, so the
  // latest returnFocus is used without adding the listener again.
  const onDialogClose = useEffectEvent(() => {
    const target = returnFocus?.() ?? opener.current;
    opener.current = null;
    if (target && target.isConnected) target.focus();
  });
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const handleClose = () => onDialogClose();
    dialog.addEventListener('close', handleClose);
    return () => dialog.removeEventListener('close', handleClose);
  }, []);

  function onKeyDown(event: React.KeyboardEvent<HTMLDialogElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== 'Tab' || !ref.current) return;
    const items = focusables(ref.current);
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !ref.current.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !ref.current.contains(active))) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby={titleId}
      onKeyDown={onKeyDown}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      {open && (
        <div className="dialog-body">
          <h2 id={titleId}>{title}</h2>
          {children}
        </div>
      )}
    </dialog>
  );
}

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  /** What happens to the linked records, with the counts (R8). */
  message: ReactNode;
  confirmLabel?: string;
  onConfirm: () => Promise<unknown> | void;
  onClose: () => void;
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Delete',
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  // Set when the delete saves, and read when the dialog closes. A delete that finishes after a
  // cancel can still set it, so it is cleared each time the dialog opens.
  const confirmed = useRef(false);
  useEffect(() => {
    if (open) confirmed.current = false;
  }, [open]);

  return (
    <Dialog
      open={open}
      title={title}
      onClose={onClose}
      initialFocus={cancelRef}
      // After a delete the control that opened the dialog has gone with its record, so focus goes
      // to the start of the page's content rather than to the top of the page (R21).
      returnFocus={() => (confirmed.current ? document.getElementById('main') : null)}
    >
      <ConfirmBody
        message={message}
        confirmLabel={confirmLabel}
        cancelRef={cancelRef}
        onConfirm={async () => {
          await onConfirm();
          confirmed.current = true;
        }}
        onClose={onClose}
      />
    </Dialog>
  );
}

/**
 * The inside of a ConfirmDialog. Dialog renders its content only while open, so the busy and error
 * state starts fresh each time the dialog opens.
 */
function ConfirmBody({
  message,
  confirmLabel,
  cancelRef,
  onConfirm,
  onClose,
}: {
  message: ReactNode;
  confirmLabel: string;
  cancelRef: RefObject<HTMLButtonElement | null>;
  onConfirm: () => Promise<void>;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function confirm() {
    setBusy(true);
    setError('');
    try {
      await onConfirm();
      onClose();
    } catch {
      setError('The delete did not save. Try again.');
      setBusy(false);
    }
  }

  return (
    <>
      <div className="confirm-text">{message}</div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="dialog-actions">
        <button ref={cancelRef} type="button" className="btn btn-secondary" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="btn btn-danger" onClick={confirm} disabled={busy}>
          {confirmLabel}
        </button>
      </div>
    </>
  );
}

interface ConfirmRequest {
  title: string;
  message: ReactNode;
  onConfirm: () => Promise<unknown> | void;
}

/** State for one ConfirmDialog: `ask` opens it; spread `props` onto <ConfirmDialog>. */
export function useConfirm() {
  const [request, setRequest] = useState<ConfirmRequest | null>(null);
  return {
    ask: (next: ConfirmRequest) => setRequest(next),
    props: {
      open: request !== null,
      title: request?.title ?? '',
      message: request?.message ?? '',
      onConfirm: () => request?.onConfirm(),
      onClose: () => setRequest(null),
    },
  };
}

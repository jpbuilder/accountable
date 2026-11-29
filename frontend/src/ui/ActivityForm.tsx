// The activity form (R9), used by the contact and deal pages. Log a note, call or email, with an
// optional follow-up date; the done checkbox shows once a follow-up date is set.

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ApiError, api, refreshAll, type Activity } from '../api';
import { ACTIVITY_LABELS, fromLocalInput, toLocalInput, type ActivityType } from '../format';
import { Dialog } from './Dialog';
import { checkLength, Field, focusFirstError, onlyErrors, placeErrors } from './Field';

export type ActivityTarget = { contact_id: number } | { deal_id: number };

interface ActivityFormProps {
  open: boolean;
  onClose: () => void;
  target: ActivityTarget;
  /** The activity to edit. Leave out to log a new one. */
  activity?: Activity | null;
  /** The clock, for tests. */
  now?: () => Date;
}

const TYPES: ActivityType[] = ['note', 'call', 'email'];

export function ActivityForm({
  open,
  onClose,
  target,
  activity,
  now = () => new Date(),
}: ActivityFormProps) {
  return (
    <Dialog open={open} title={activity ? 'Edit activity' : 'Log activity'} onClose={onClose}>
      <ActivityFields
        key={activity?.id ?? 'new'}
        onClose={onClose}
        target={target}
        activity={activity}
        now={now}
      />
    </Dialog>
  );
}

function ActivityFields({
  onClose,
  target,
  activity,
  now,
}: Omit<ActivityFormProps, 'open'> & { now: () => Date }) {
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  // Fixed on first render, so a save can tell whether the time was changed (only then is it sent).
  const [initialWhen] = useState(() =>
    activity ? toLocalInput(new Date(activity.occurred_at)) : toLocalInput(now()),
  );
  const [type, setType] = useState<ActivityType>(activity?.type ?? 'note');
  const [description, setDescription] = useState(activity?.description ?? '');
  const [when, setWhen] = useState(initialWhen);
  const [followUp, setFollowUp] = useState(activity?.follow_up_date ?? '');
  const [done, setDone] = useState(activity?.is_done ?? false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (Object.keys(errors).length > 0) focusFirstError(formRef.current);
  }, [errors]);

  function validate(): Record<string, string> {
    const found: Record<string, string> = {};
    if (!description.trim()) found.description = 'Enter a description.';
    else found.description = checkLength(description, 2000);
    if (!when) found.occurred_at = 'Enter the date and time.';
    else if (new Date(fromLocalInput(when)).getTime() > now().getTime()) {
      found.occurred_at = 'The date and time cannot be later than now.';
    }
    return onlyErrors(found);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const found = validate();
    setErrors(found);
    setFormError('');
    if (Object.keys(found).length > 0) return;
    const body: Partial<Activity> = {
      type,
      description: description.trim(),
      follow_up_date: followUp || null,
      is_done: followUp ? done : false,
    };
    if (!activity || when !== initialWhen) body.occurred_at = fromLocalInput(when);
    setBusy(true);
    try {
      if (activity) await api.updateActivity(activity.id, body);
      else await api.createActivity({ ...body, ...target });
      await refreshAll(queryClient);
      onClose();
    } catch (error) {
      setBusy(false);
      if (error instanceof ApiError && Object.keys(error.fields).length > 0) {
        const placed = placeErrors(error.fields, ['description', 'occurred_at', 'follow_up_date']);
        setErrors(placed.errors);
        setFormError(placed.formError);
      } else setFormError('The activity did not save. Try again.');
    }
  }

  return (
    <form ref={formRef} onSubmit={submit} noValidate>
      <div className="form-grid">
        <fieldset className="field wide" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="label">Type</legend>
          <div className="radio-row">
            {TYPES.map((value) => (
              <label key={value}>
                <input
                  type="radio"
                  name="activity-type"
                  value={value}
                  checked={type === value}
                  onChange={() => setType(value)}
                />
                {ACTIVITY_LABELS[value]}
              </label>
            ))}
          </div>
        </fieldset>
        <Field label="Description" error={errors.description} className="wide">
          {(control) => (
            <textarea
              {...control}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={2000}
            />
          )}
        </Field>
        <Field label="When it happened" error={errors.occurred_at}>
          {(control) => (
            <input
              {...control}
              type="datetime-local"
              value={when}
              max={toLocalInput(now())}
              onChange={(e) => setWhen(e.target.value)}
            />
          )}
        </Field>
        <Field
          label="Follow-up date"
          error={errors.follow_up_date}
          hint="Optional. Shows on the Dashboard until done."
        >
          {(control) => (
            <input
              {...control}
              type="date"
              value={followUp}
              onChange={(e) => setFollowUp(e.target.value)}
            />
          )}
        </Field>
        {followUp && (
          <div className="field check-field wide">
            <input
              id="activity-done"
              type="checkbox"
              checked={done}
              onChange={(e) => setDone(e.target.checked)}
            />
            <label htmlFor="activity-done">Follow-up done</label>
          </div>
        )}
      </div>
      {formError && (
        <p className="form-error" role="alert">
          {formError}
        </p>
      )}
      <div className="dialog-actions">
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          Save
        </button>
      </div>
    </form>
  );
}

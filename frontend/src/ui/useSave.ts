// What saving does in all four record forms (organization, contact, deal and activity). Each form
// keeps its own checks, what it sends, and which fields it shows (decision 20).

import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ApiError, refreshAll } from '../api';
import { focusFirstError, placeErrors } from './Field';

interface SaveOptions {
  /** What the form is for, as its message names it: "The deal did not save. Try again." */
  record: string;
  /** The fields the form shows. An error for any other goes in the form's own message. */
  fields: readonly string[];
  /** Closes the form, once the save has worked and the pages behind it are up to date. */
  onClose: () => void;
}

export function useSave({ record, fields, onClose }: SaveOptions) {
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (Object.keys(errors).length > 0) focusFirstError(formRef.current);
  }, [errors]);

  /** Show the errors the form's own checks found or, if there are none, send the record. */
  async function save(found: Record<string, string>, send: () => Promise<unknown>) {
    setErrors(found);
    setFormError('');
    if (Object.keys(found).length > 0) return;
    setBusy(true);
    try {
      await send();
      await refreshAll(queryClient);
      onClose();
    } catch (error) {
      // The form stays open with what was typed, so it can be put right and sent again.
      setBusy(false);
      if (error instanceof ApiError && Object.keys(error.fields).length > 0) {
        const placed = placeErrors(error.fields, fields);
        setErrors(placed.errors);
        setFormError(placed.formError);
      } else setFormError(`The ${record} did not save. Try again.`);
    }
  }

  return { formRef, errors, formError, busy, save };
}

// Who added a record and who last changed it (R27), under a detail page's fields and in timelines.

import type { People } from '../api';
import { formatDate, isoDate } from '../format';

interface AddedByProps {
  record: People & { created_at: string; updated_at: string };
  /** A detail page shows the dates. A timeline entry already has its own, so it leaves them out. */
  dates?: boolean;
}

/**
 * Timestamps are kept to the second, so a change by someone else in the second the record was added
 * shows only in the names.
 */
function hasChanged({ created_at, updated_at, created_by, updated_by }: AddedByProps['record']) {
  return updated_at !== created_at || updated_by !== created_by;
}

export function AddedBy({ record, dates = true }: AddedByProps) {
  const on = (timestamp: string) =>
    dates ? ` on ${formatDate(isoDate(new Date(timestamp)))}` : '';
  return (
    <div className="added-by">
      <p>
        {record.created_by === null
          ? 'Not recorded'
          : `Added by ${record.created_by}${on(record.created_at)}`}
      </p>
      {record.updated_by !== null && hasChanged(record) && (
        <p>{`Last changed by ${record.updated_by}${on(record.updated_at)}`}</p>
      )}
    </div>
  );
}

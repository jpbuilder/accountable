// A timeline: activities and stage changes, newest first (R11). The server sends them in order.

import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, refreshAll, type Activity, type TimelineEntry } from '../api';
import { entryLabel, formatDate, formatDateTime } from '../format';
import { ActivityForm } from './ActivityForm';
import { AddedBy } from './AddedBy';
import { Status } from './AppShell';
import { ConfirmDialog, useConfirm } from './Dialog';

interface TimelineProps {
  entries: TimelineEntry[];
  /** The record whose page this is, so its own name is not a link to itself. */
  self: { type: 'contact' | 'deal'; id: number };
  onEdit: (entry: TimelineEntry) => void;
  onDelete: (entry: TimelineEntry) => void;
  onToggleDone: (entry: TimelineEntry, done: boolean) => void;
}

function short(text: string, limit = 60): string {
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

export function Timeline({ entries, self, onEdit, onDelete, onToggleDone }: TimelineProps) {
  if (entries.length === 0) {
    return <p className="empty">Nothing has happened here yet.</p>;
  }
  return (
    <ol className="timeline" aria-label="Timeline, newest first">
      {entries.map((entry) => {
        const isSelf = entry.record_type === self.type && entry.record_id === self.id;
        const recordPath = `/${entry.record_type === 'contact' ? 'contacts' : 'deals'}/${entry.record_id}`;
        const activity = entry.activity;
        const label = entryLabel(entry);
        return (
          <li key={`${entry.kind}-${entry.id}`}>
            <time className="time" dateTime={entry.at}>
              {formatDateTime(entry.at)}
            </time>
            <i
              className={entry.kind === 'activity' ? 'kind-activity' : 'kind-stage'}
              aria-hidden="true"
            />
            <div>
              <div className="t">{label}</div>
              <div className="o">
                {isSelf ? entry.record_name : <Link to={recordPath}>{entry.record_name}</Link>}
              </div>
              {activity && <p className="desc">{activity.description}</p>}
              {activity?.follow_up_date && (
                <div className="follow">
                  <span>Follow up by {formatDate(activity.follow_up_date)}</span>
                  <label className="cell-stack">
                    <input
                      type="checkbox"
                      checked={activity.is_done}
                      onChange={(event) => onToggleDone(entry, event.target.checked)}
                    />
                    Done
                  </label>
                </div>
              )}
              {activity && <AddedBy record={activity} dates={false} />}
            </div>
            {activity ? (
              <div className="entry-actions">
                <button
                  type="button"
                  className="btn btn-quiet"
                  aria-label={`Edit activity: ${short(activity.description)}`}
                  onClick={() => onEdit(entry)}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="btn btn-quiet"
                  aria-label={`Delete activity: ${short(activity.description)}`}
                  onClick={() => onDelete(entry)}
                >
                  Delete
                </button>
              </div>
            ) : (
              <span />
            )}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * The Timeline panel on a contact or deal page: the Log activity button above the timeline, and
 * edit, delete and done for each activity.
 */
export function TimelinePanel({ record }: { record: { type: 'contact' | 'deal'; id: number } }) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: [record.type === 'contact' ? 'contacts' : 'deals', 'timeline', record.id],
    queryFn: () =>
      record.type === 'contact' ? api.contactTimeline(record.id) : api.dealTimeline(record.id),
  });
  const [form, setForm] = useState<{ open: boolean; activity: Activity | null }>({
    open: false,
    activity: null,
  });
  const confirm = useConfirm();
  const [notice, setNotice] = useState('');
  const target = record.type === 'contact' ? { contact_id: record.id } : { deal_id: record.id };

  return (
    <section className="panel" aria-labelledby={`timeline-${record.type}`}>
      <div className="panel-head">
        <div>
          <h2 id={`timeline-${record.type}`}>Timeline</h2>
          <p className="sub">
            {record.type === 'contact'
              ? "Activities, and stage changes on this contact's deals, newest first"
              : 'Activities and stage changes, newest first'}
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => setForm({ open: true, activity: null })}
        >
          Log activity
        </button>
      </div>
      <Status loading={query.isPending} error={query.error} />
      {notice && (
        <p className="form-error" role="alert">
          {notice}
        </p>
      )}
      {query.data && (
        <Timeline
          entries={query.data}
          self={record}
          onEdit={(entry) => setForm({ open: true, activity: entry.activity })}
          onDelete={(entry) =>
            confirm.ask({
              title: 'Delete this activity?',
              message: 'Only the activity is deleted.',
              onConfirm: async () => {
                await api.deleteActivity(entry.id);
                await refreshAll(queryClient);
              },
            })
          }
          onToggleDone={async (entry, done) => {
            setNotice('');
            try {
              await api.updateActivity(entry.id, { is_done: done });
            } catch {
              // The box shows the saved state again, because it follows the server's data.
              setNotice('The follow-up did not save. Try again.');
              return;
            }
            await refreshAll(queryClient);
          }}
        />
      )}
      <ActivityForm
        open={form.open}
        activity={form.activity}
        target={target}
        onClose={() => setForm({ open: false, activity: null })}
      />
      <ConfirmDialog {...confirm.props} />
    </section>
  );
}

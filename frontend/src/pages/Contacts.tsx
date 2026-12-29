// Contacts (R5): the list with the status filter, the detail view with the timeline, and the form.

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ApiError,
  api,
  keys,
  refreshAfterDelete,
  refreshAll,
  type Contact,
  type ContactImpact,
} from '../api';
import {
  STATUSES,
  STATUS_LABELS,
  formatDate,
  money,
  plural,
  type Status as ContactStatus,
} from '../format';
import { AddedBy } from '../ui/AddedBy';
import { MissingRecord, Page, parseRecordId, Status } from '../ui/AppShell';
import { ConfirmDialog, Dialog, useConfirm } from '../ui/Dialog';
import { Email } from '../ui/Email';
import {
  changedFields,
  checkEmail,
  checkLength,
  checkName,
  Field,
  focusFirstError,
  onlyErrors,
  placeErrors,
} from '../ui/Field';
import { LatePill, StagePill, StatusPill } from '../ui/Pill';
import {
  DataTable,
  TableLink,
  FilterTabs,
  SearchBox,
  useListState,
  type Column,
} from '../ui/Table';
import { TimelinePanel } from '../ui/Timeline';

const COLUMNS: Column<Contact>[] = [
  {
    id: 'name',
    header: 'Name',
    sortKey: 'name',
    cell: (row) => <TableLink to={`/contacts/${row.id}`}>{row.name}</TableLink>,
  },
  {
    id: 'organization',
    header: 'Organization',
    sortKey: 'organization',
    cell: (row) =>
      row.organization_id ? (
        <TableLink to={`/organizations/${row.organization_id}`}>{row.organization_name}</TableLink>
      ) : (
        <span className="muted">None</span>
      ),
  },
  {
    id: 'job_title',
    header: 'Job title',
    sortKey: 'job_title',
    cell: (row) => row.job_title || <span className="muted">None</span>,
  },
  {
    id: 'email',
    header: 'Email',
    sortKey: 'email',
    cell: (row) =>
      row.email ? <Email address={row.email} /> : <span className="muted">None</span>,
  },
  {
    id: 'phone',
    header: 'Phone',
    sortKey: 'phone',
    cell: (row) =>
      row.phone ? <span className="num">{row.phone}</span> : <span className="muted">None</span>,
  },
  {
    id: 'status',
    header: 'Status',
    sortKey: 'status',
    cell: (row) => <StatusPill status={row.status} />,
  },
];

const FILTERS = [
  { value: 'all', label: 'All' },
  ...STATUSES.map((status) => ({ value: status, label: STATUS_LABELS[status] })),
];

/** "Its 2 activities will be deleted. Its 3 deals stay and will no longer have a main contact." (R8) */
export function contactImpactText(impact: ContactImpact): string {
  const activities =
    impact.activities === 0
      ? 'It has no activities.'
      : `Its ${plural(impact.activities, 'activity', 'activities')} will be deleted.`;
  const deals =
    impact.deals === 0
      ? 'It is not the main contact on any deal.'
      : `Its ${plural(impact.deals, 'deal')} ${impact.deals === 1 ? 'stays' : 'stay'} and will no longer have a main contact.`;
  return `${activities} ${deals}`;
}

function useDeleteContact(onDone?: () => void) {
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  async function ask(contact: { id: number; name: string }) {
    let message =
      'Its activities will be deleted. Its deals stay and will no longer have a main contact.';
    try {
      message = contactImpactText(await api.contactImpact(contact.id));
    } catch {
      // Keep the general message.
    }
    confirm.ask({
      title: `Delete ${contact.name}?`,
      message,
      onConfirm: async () => {
        await api.deleteContact(contact.id);
        onDone?.();
        await refreshAfterDelete(queryClient, [
          keys.contact(contact.id),
          keys.contactTimeline(contact.id),
        ]);
      },
    });
  }
  return { ask, dialog: <ConfirmDialog {...confirm.props} /> };
}

export function ContactsPage() {
  const list = useListState({ sort: 'name' });
  const params = { q: list.q, status: list.filter, sort: list.sort, order: list.order };
  const query = useQuery({
    queryKey: keys.contacts(params),
    queryFn: () => api.contacts(params),
    placeholderData: keepPreviousData,
  });
  const [form, setForm] = useState<{ open: boolean; contact: Contact | null }>({
    open: false,
    contact: null,
  });
  const remove = useDeleteContact();

  return (
    <Page
      title="Contacts"
      actions={
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => setForm({ open: true, contact: null })}
        >
          Add contact
        </button>
      }
    >
      <div className="tools">
        <div className="tools-left">
          <SearchBox label="Search contacts" value={list.q} onChange={list.setQ} />
          <FilterTabs
            label="Filter by status"
            options={FILTERS}
            value={list.filter}
            onChange={list.setFilter}
          />
        </div>
      </div>
      <Status loading={query.isPending} error={query.error} />
      {query.data && (
        <DataTable
          caption="Contacts"
          rows={query.data}
          columns={COLUMNS}
          sort={list.sort}
          order={list.order}
          onSort={list.toggleSort}
          onEdit={(contact) => setForm({ open: true, contact })}
          onDelete={remove.ask}
          empty={list.q || list.filter !== 'all' ? 'No contacts match.' : 'No contacts yet.'}
        />
      )}
      <ContactForm
        open={form.open}
        contact={form.contact}
        onClose={() => setForm({ open: false, contact: null })}
      />
      {remove.dialog}
    </Page>
  );
}

export function ContactDetailPage() {
  const id = parseRecordId(useParams().id);
  const navigate = useNavigate();
  const query = useQuery({
    queryKey: keys.contact(id ?? 0),
    queryFn: () => api.contact(id!),
    enabled: id !== null,
  });
  const [editing, setEditing] = useState(false);
  const remove = useDeleteContact(() => navigate('/contacts'));

  if (id === null || (query.error instanceof ApiError && query.error.status === 404)) {
    return <MissingRecord title="Contact not found" back="/contacts" backLabel="Contacts" />;
  }
  if (!query.data) return <Status loading={query.isPending} error={query.error} />;
  const contact = query.data;

  return (
    <Page
      title={contact.name}
      eyebrow={<Link to="/contacts">Contacts</Link>}
      pills={<StatusPill status={contact.status} />}
      actions={
        <>
          <button type="button" className="btn btn-secondary" onClick={() => setEditing(true)}>
            Edit
          </button>
          <button type="button" className="btn btn-danger" onClick={() => remove.ask(contact)}>
            Delete
          </button>
        </>
      }
    >
      <div className="grid detail-grid">
        <div className="c5 stack-gap">
          <section className="panel" aria-labelledby="contact-details">
            <h2 id="contact-details">Details</h2>
            <p className="sub">The contact's own fields</p>
            <dl className="fields">
              <dt>Organization</dt>
              <dd>
                {contact.organization ? (
                  <Link to={`/organizations/${contact.organization.id}`}>
                    {contact.organization.name}
                  </Link>
                ) : (
                  <span className="muted">None</span>
                )}
              </dd>
              <dt>Job title</dt>
              <dd>{contact.job_title || <span className="muted">None</span>}</dd>
              <dt>Email</dt>
              <dd>
                {contact.email ? (
                  <Email address={contact.email} />
                ) : (
                  <span className="muted">None</span>
                )}
              </dd>
              <dt>Phone</dt>
              <dd className={contact.phone ? 'num' : undefined}>
                {contact.phone || <span className="muted">None</span>}
              </dd>
              <dt>Status</dt>
              <dd>{STATUS_LABELS[contact.status]}</dd>
            </dl>
            <AddedBy record={contact} />
          </section>
          <section className="panel" aria-labelledby="contact-deals">
            <h2 id="contact-deals">Deals</h2>
            <p className="sub">Deals with {contact.name} as the main contact, values in USD</p>
            {contact.deals.length === 0 ? (
              <p className="empty">No deals with this contact.</p>
            ) : (
              <ul className="link-list">
                {contact.deals.map((deal) => (
                  <li key={deal.id}>
                    <Link to={`/deals/${deal.id}`}>{deal.name}</Link>
                    <span className="o">
                      <span className="num">{money(deal.value_cents)}</span>, closes{' '}
                      {formatDate(deal.close_date)}
                    </span>
                    <span className="right">
                      {deal.is_late && <LatePill daysLate={deal.days_late} />}
                      <StagePill stage={deal.stage} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
        <div className="c7">
          <TimelinePanel record={{ type: 'contact', id: contact.id }} />
        </div>
      </div>
      <ContactForm open={editing} contact={contact} onClose={() => setEditing(false)} />
      {remove.dialog}
    </Page>
  );
}

interface ContactFormProps {
  open: boolean;
  contact: Contact | null;
  onClose: () => void;
}

export function ContactForm({ open, contact, onClose }: ContactFormProps) {
  return (
    <Dialog open={open} title={contact ? `Edit ${contact.name}` : 'Add contact'} onClose={onClose}>
      <ContactFields key={contact?.id ?? 'new'} contact={contact} onClose={onClose} />
    </Dialog>
  );
}

export function useOrganizationOptions() {
  return useQuery({
    queryKey: keys.allOrganizations,
    queryFn: () => api.organizations({ sort: 'name' }),
  });
}

function ContactFields({ contact, onClose }: { contact: Contact | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const organizations = useOrganizationOptions();
  const formRef = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState({
    name: contact?.name ?? '',
    email: contact?.email ?? '',
    phone: contact?.phone ?? '',
    job_title: contact?.job_title ?? '',
    organization_id: contact?.organization_id ? String(contact.organization_id) : '',
    // A new contact starts as a lead (decision 15).
    status: (contact?.status ?? 'lead') as ContactStatus,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (Object.keys(errors).length > 0) focusFirstError(formRef.current);
  }, [errors]);

  const set = (field: keyof typeof values) => (event: { target: { value: string } }) =>
    setValues((current) => ({ ...current, [field]: event.target.value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    const found = onlyErrors({
      name: checkName(values.name),
      email: checkEmail(values.email),
      phone: checkLength(values.phone, 40),
      job_title: checkLength(values.job_title, 200),
    });
    setErrors(found);
    setFormError('');
    if (Object.keys(found).length > 0) return;
    const body = {
      name: values.name.trim(),
      email: values.email.trim(),
      phone: values.phone.trim(),
      job_title: values.job_title.trim(),
      organization_id: values.organization_id ? Number(values.organization_id) : null,
      status: values.status,
    };
    setBusy(true);
    try {
      // An edit sends only what changed (R14: a customer promoted since stays a customer).
      if (contact) await api.updateContact(contact.id, changedFields(body, { ...contact }));
      else await api.createContact(body);
      await refreshAll(queryClient);
      onClose();
    } catch (error) {
      setBusy(false);
      if (error instanceof ApiError && Object.keys(error.fields).length > 0) {
        const placed = placeErrors(error.fields, [
          'name',
          'email',
          'phone',
          'job_title',
          'status',
          'organization_id',
        ]);
        setErrors(placed.errors);
        setFormError(placed.formError);
      } else setFormError('The contact did not save. Try again.');
    }
  }

  return (
    <form ref={formRef} onSubmit={submit} noValidate>
      <div className="form-grid">
        <Field label="Name" error={errors.name} className="wide">
          {(control) => (
            <input {...control} value={values.name} onChange={set('name')} autoComplete="off" />
          )}
        </Field>
        <Field label="Email" error={errors.email}>
          {(control) => (
            <input
              {...control}
              type="email"
              value={values.email}
              onChange={set('email')}
              autoComplete="off"
            />
          )}
        </Field>
        <Field label="Phone" error={errors.phone}>
          {(control) => (
            <input
              {...control}
              type="tel"
              value={values.phone}
              onChange={set('phone')}
              autoComplete="off"
            />
          )}
        </Field>
        <Field label="Job title" error={errors.job_title}>
          {(control) => (
            <input
              {...control}
              value={values.job_title}
              onChange={set('job_title')}
              autoComplete="off"
            />
          )}
        </Field>
        <Field label="Status" error={errors.status}>
          {(control) => (
            <select {...control} value={values.status} onChange={set('status')}>
              {STATUSES.map((status) => (
                <option key={status} value={status}>
                  {STATUS_LABELS[status]}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Organization" error={errors.organization_id} className="wide">
          {(control) => (
            <select {...control} value={values.organization_id} onChange={set('organization_id')}>
              <option value="">No organization</option>
              {organizations.data?.map((organization) => (
                <option key={organization.id} value={organization.id}>
                  {organization.name}
                </option>
              ))}
            </select>
          )}
        </Field>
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

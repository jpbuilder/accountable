// Organizations (R4): the list, the detail view and the organization form.

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ApiError,
  api,
  keys,
  refreshAfterDelete,
  refreshAll,
  type Organization,
  type OrganizationImpact,
} from '../api';
import { formatDate, money, plural } from '../format';
import { AddedBy } from '../ui/AddedBy';
import { MissingRecord, Page, parseRecordId, Status } from '../ui/AppShell';
import { ConfirmDialog, Dialog, useConfirm } from '../ui/Dialog';
import {
  changedFields,
  checkLength,
  checkName,
  Field,
  focusFirstError,
  onlyErrors,
  placeErrors,
} from '../ui/Field';
import { LatePill, StagePill, StatusPill } from '../ui/Pill';
import { DataTable, TableLink, SearchBox, useListState, type Column } from '../ui/Table';

export const INDUSTRY_SUGGESTIONS = [
  'Software',
  'Manufacturing',
  'Retail',
  'Healthcare',
  'Logistics',
  'Professional services',
];

const COLUMNS: Column<Organization>[] = [
  {
    id: 'name',
    header: 'Name',
    sortKey: 'name',
    cell: (row) => <TableLink to={`/organizations/${row.id}`}>{row.name}</TableLink>,
  },
  {
    id: 'industry',
    header: 'Industry',
    sortKey: 'industry',
    cell: (row) => row.industry || <span className="muted">None</span>,
  },
  {
    id: 'website',
    header: 'Website',
    sortKey: 'website',
    cell: (row) => row.website || <span className="muted">None</span>,
  },
  {
    id: 'contacts',
    header: 'Contacts',
    sortKey: 'contacts',
    numeric: true,
    cell: (row) => <span className="num">{row.contacts_count}</span>,
  },
  {
    id: 'deals',
    header: 'Deals',
    sortKey: 'deals',
    numeric: true,
    cell: (row) => <span className="num">{row.deals_count}</span>,
  },
];

/** "Its 4 contacts and 3 deals stay. They will no longer link to an organization." (R8) */
export function organizationImpactText(impact: OrganizationImpact): string {
  if (impact.contacts === 0 && impact.deals === 0)
    return 'It has no contacts or deals. Only the organization is deleted.';
  return `Its ${plural(impact.contacts, 'contact')} and ${plural(impact.deals, 'deal')} stay. They will no longer link to an organization.`;
}

function useDeleteOrganization(onDone?: () => void) {
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  async function ask(organization: { id: number; name: string }) {
    let message = 'Its contacts and deals stay. They will no longer link to an organization.';
    try {
      message = organizationImpactText(await api.organizationImpact(organization.id));
    } catch {
      // Keep the general message.
    }
    confirm.ask({
      title: `Delete ${organization.name}?`,
      message,
      onConfirm: async () => {
        await api.deleteOrganization(organization.id);
        onDone?.();
        await refreshAfterDelete(queryClient, [keys.organization(organization.id)]);
      },
    });
  }
  return { ask, dialog: <ConfirmDialog {...confirm.props} /> };
}

export function OrganizationsPage() {
  const list = useListState({ sort: 'name' });
  const params = { q: list.q, sort: list.sort, order: list.order };
  const query = useQuery({
    queryKey: keys.organizations(params),
    queryFn: () => api.organizations(params),
    placeholderData: keepPreviousData,
  });
  const [form, setForm] = useState<{ open: boolean; organization: Organization | null }>({
    open: false,
    organization: null,
  });
  const remove = useDeleteOrganization();

  return (
    <Page
      title="Organizations"
      actions={
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => setForm({ open: true, organization: null })}
        >
          Add organization
        </button>
      }
    >
      <div className="tools">
        <SearchBox label="Search organizations" value={list.q} onChange={list.setQ} />
      </div>
      <Status loading={query.isPending} error={query.error} />
      {query.data && (
        <DataTable
          caption="Organizations"
          rows={query.data}
          columns={COLUMNS}
          sort={list.sort}
          order={list.order}
          onSort={list.toggleSort}
          onEdit={(organization) => setForm({ open: true, organization })}
          onDelete={remove.ask}
          empty={list.q ? 'No organizations match this search.' : 'No organizations yet.'}
        />
      )}
      <OrganizationForm
        open={form.open}
        organization={form.organization}
        onClose={() => setForm({ open: false, organization: null })}
      />
      {remove.dialog}
    </Page>
  );
}

export function OrganizationDetailPage() {
  const id = parseRecordId(useParams().id);
  const navigate = useNavigate();
  const query = useQuery({
    queryKey: keys.organization(id ?? 0),
    queryFn: () => api.organization(id!),
    enabled: id !== null,
  });
  const [editing, setEditing] = useState(false);
  const remove = useDeleteOrganization(() => navigate('/organizations'));

  if (id === null || (query.error instanceof ApiError && query.error.status === 404)) {
    return (
      <MissingRecord
        title="Organization not found"
        back="/organizations"
        backLabel="Organizations"
      />
    );
  }
  if (!query.data) return <Status loading={query.isPending} error={query.error} />;
  const organization = query.data;

  return (
    <Page
      title={organization.name}
      eyebrow={<Link to="/organizations">Organizations</Link>}
      actions={
        <>
          <button type="button" className="btn btn-secondary" onClick={() => setEditing(true)}>
            Edit
          </button>
          <button type="button" className="btn btn-danger" onClick={() => remove.ask(organization)}>
            Delete
          </button>
        </>
      }
    >
      <div className="grid detail-grid">
        <section className="panel c5" aria-labelledby="org-details">
          <h2 id="org-details">Details</h2>
          <p className="sub">The organization's own fields</p>
          <dl className="fields">
            <dt>Industry</dt>
            <dd>{organization.industry || <span className="muted">None</span>}</dd>
            <dt>Website</dt>
            <dd>{organization.website || <span className="muted">None</span>}</dd>
            <dt>Notes</dt>
            <dd className="notes-text">
              {organization.notes || <span className="muted">None</span>}
            </dd>
          </dl>
          <AddedBy record={organization} />
        </section>
        <div className="c7 stack-gap">
          <section className="panel" aria-labelledby="org-contacts">
            <h2 id="org-contacts">Contacts</h2>
            <p className="sub">{plural(organization.contacts.length, 'contact')}</p>
            {organization.contacts.length === 0 ? (
              <p className="empty">No contacts at this organization.</p>
            ) : (
              <ul className="link-list">
                {organization.contacts.map((contact) => (
                  <li key={contact.id}>
                    <Link to={`/contacts/${contact.id}`}>{contact.name}</Link>
                    <span className="o">
                      {contact.job_title || contact.email || 'No job title'}
                    </span>
                    <span className="right">
                      <StatusPill status={contact.status} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="panel" aria-labelledby="org-deals">
            <h2 id="org-deals">Deals</h2>
            <p className="sub">{plural(organization.deals.length, 'deal')}, values in USD</p>
            {organization.deals.length === 0 ? (
              <p className="empty">No deals with this organization.</p>
            ) : (
              <ul className="link-list">
                {organization.deals.map((deal) => (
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
      </div>
      <OrganizationForm
        open={editing}
        organization={organization}
        onClose={() => setEditing(false)}
      />
      {remove.dialog}
    </Page>
  );
}

interface OrganizationFormProps {
  open: boolean;
  organization: Organization | null;
  onClose: () => void;
}

export function OrganizationForm({ open, organization, onClose }: OrganizationFormProps) {
  return (
    <Dialog
      open={open}
      title={organization ? `Edit ${organization.name}` : 'Add organization'}
      onClose={onClose}
    >
      <OrganizationFields
        key={organization?.id ?? 'new'}
        organization={organization}
        onClose={onClose}
      />
    </Dialog>
  );
}

function OrganizationFields({
  organization,
  onClose,
}: {
  organization: Organization | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState({
    name: organization?.name ?? '',
    website: organization?.website ?? '',
    industry: organization?.industry ?? '',
    notes: organization?.notes ?? '',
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
      website: checkLength(values.website, 200),
      industry: checkLength(values.industry, 200),
      notes: checkLength(values.notes, 5000),
    });
    setErrors(found);
    setFormError('');
    if (Object.keys(found).length > 0) return;
    const body = {
      name: values.name.trim(),
      website: values.website.trim(),
      industry: values.industry.trim(),
      notes: values.notes.trim(),
    };
    setBusy(true);
    try {
      // An edit sends only what changed, so a form opened on older data cannot undo a later change.
      if (organization)
        await api.updateOrganization(organization.id, changedFields(body, { ...organization }));
      else await api.createOrganization(body);
      await refreshAll(queryClient);
      onClose();
    } catch (error) {
      setBusy(false);
      if (error instanceof ApiError && Object.keys(error.fields).length > 0) {
        const placed = placeErrors(error.fields, ['name', 'industry', 'website', 'notes']);
        setErrors(placed.errors);
        setFormError(placed.formError);
      } else setFormError('The organization did not save. Try again.');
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
        <Field label="Industry" error={errors.industry}>
          {(control) => (
            <>
              <input
                {...control}
                value={values.industry}
                onChange={set('industry')}
                list="industry-options"
                autoComplete="off"
              />
              <datalist id="industry-options">
                {INDUSTRY_SUGGESTIONS.map((industry) => (
                  <option key={industry} value={industry} />
                ))}
              </datalist>
            </>
          )}
        </Field>
        <Field label="Website" error={errors.website}>
          {(control) => (
            <input
              {...control}
              value={values.website}
              onChange={set('website')}
              autoComplete="off"
            />
          )}
        </Field>
        <Field label="Notes" error={errors.notes} className="wide">
          {(control) => <textarea {...control} value={values.notes} onChange={set('notes')} />}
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

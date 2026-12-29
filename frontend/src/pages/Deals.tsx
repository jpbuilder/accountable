// Deals (R6): the list with the stage filter, the detail view with the timeline, and the deal form.
// The Pipeline uses the same form to add a deal straight into a column.

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ApiError,
  api,
  keys,
  refreshAfterDelete,
  refreshAll,
  useMe,
  type Deal,
  type DealImpact,
} from '../api';
import {
  STAGES,
  STAGE_LABELS,
  addDays,
  centsToInput,
  formatDate,
  money,
  parseAmount,
  percent,
  plural,
  todayIso,
  usualProbability,
  type Stage,
} from '../format';
import { AddedBy } from '../ui/AddedBy';
import { MissingRecord, Page, parseRecordId, Status } from '../ui/AppShell';
import { ConfirmDialog, Dialog, useConfirm } from '../ui/Dialog';
import { checkName, Field, focusFirstError, onlyErrors, placeErrors } from '../ui/Field';
import { LatePill, StagePill } from '../ui/Pill';
import {
  DataTable,
  TableLink,
  FilterTabs,
  SearchBox,
  useListState,
  type Column,
} from '../ui/Table';
import { TimelinePanel } from '../ui/Timeline';
import { useOrganizationOptions } from './Contacts';

const COLUMNS: Column<Deal>[] = [
  {
    id: 'name',
    header: 'Name',
    sortKey: 'name',
    cell: (row) => <TableLink to={`/deals/${row.id}`}>{row.name}</TableLink>,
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
    id: 'contact',
    header: 'Main contact',
    sortKey: 'contact',
    cell: (row) =>
      row.contact_id ? (
        <TableLink to={`/contacts/${row.contact_id}`}>{row.contact_name}</TableLink>
      ) : (
        <span className="muted">None</span>
      ),
  },
  {
    id: 'stage',
    header: 'Stage',
    sortKey: 'stage',
    cell: (row) => <StagePill stage={row.stage} />,
  },
  {
    id: 'value',
    header: 'Value, USD',
    sortKey: 'value',
    numeric: true,
    cell: (row) => <span className="num">{money(row.value_cents)}</span>,
  },
  {
    id: 'probability',
    header: 'Probability',
    sortKey: 'probability',
    numeric: true,
    cell: (row) => <span className="num">{percent(row.probability)}</span>,
  },
  {
    id: 'expected',
    header: 'Expected revenue, USD',
    sortKey: 'expected_revenue',
    numeric: true,
    cell: (row) => <span className="num">{money(row.expected_revenue_cents)}</span>,
  },
  {
    id: 'close_date',
    header: 'Close date',
    sortKey: 'close_date',
    cell: (row) => (
      <span className="date-cell">
        <span className="num">{formatDate(row.close_date)}</span>
        {row.is_late && <LatePill daysLate={row.days_late} />}
      </span>
    ),
  },
];

const FILTERS = [
  { value: 'all', label: 'All' },
  ...STAGES.map((stage) => ({ value: stage, label: STAGE_LABELS[stage] })),
];

/** "Its 5 activities and 2 stage changes will be deleted." (R8) */
export function dealImpactText(impact: DealImpact): string {
  if (impact.activities === 0 && impact.stage_changes === 0)
    return 'It has no activities or stage changes. Only the deal is deleted.';
  return `Its ${plural(impact.activities, 'activity', 'activities')} and ${plural(impact.stage_changes, 'stage change')} will be deleted.`;
}

function useDeleteDeal(onDone?: () => void) {
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  async function ask(deal: { id: number; name: string }) {
    let message = 'Its activities and stage changes will be deleted.';
    try {
      message = dealImpactText(await api.dealImpact(deal.id));
    } catch {
      // Keep the general message.
    }
    confirm.ask({
      title: `Delete ${deal.name}?`,
      message,
      onConfirm: async () => {
        await api.deleteDeal(deal.id);
        onDone?.();
        await refreshAfterDelete(queryClient, [keys.deal(deal.id), keys.dealTimeline(deal.id)]);
      },
    });
  }
  return { ask, dialog: <ConfirmDialog {...confirm.props} /> };
}

export function DealsPage() {
  // Deals sort by close date, soonest first, by default (R6).
  const list = useListState({ sort: 'close_date' });
  const params = { q: list.q, stage: list.filter, sort: list.sort, order: list.order };
  const query = useQuery({
    queryKey: keys.deals(params),
    queryFn: () => api.deals(params),
    placeholderData: keepPreviousData,
  });
  const [form, setForm] = useState<{ open: boolean; deal: Deal | null }>({
    open: false,
    deal: null,
  });
  const remove = useDeleteDeal();

  return (
    <Page
      title="Deals"
      actions={
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => setForm({ open: true, deal: null })}
        >
          Add deal
        </button>
      }
    >
      <div className="tools">
        <div className="tools-left">
          <SearchBox label="Search deals" value={list.q} onChange={list.setQ} />
          <FilterTabs
            label="Filter by stage"
            options={FILTERS}
            value={list.filter}
            onChange={list.setFilter}
          />
        </div>
      </div>
      <Status loading={query.isPending} error={query.error} />
      {query.data && (
        <DataTable
          caption="Deals"
          rows={query.data}
          columns={COLUMNS}
          sort={list.sort}
          order={list.order}
          onSort={list.toggleSort}
          onEdit={(deal) => setForm({ open: true, deal })}
          onDelete={remove.ask}
          empty={list.q || list.filter !== 'all' ? 'No deals match.' : 'No deals yet.'}
        />
      )}
      {/* A deal added from the Deals page starts at New (decision 15). */}
      <DealForm
        open={form.open}
        deal={form.deal}
        onClose={() => setForm({ open: false, deal: null })}
      />
      {remove.dialog}
    </Page>
  );
}

export function DealDetailPage() {
  const id = parseRecordId(useParams().id);
  const navigate = useNavigate();
  const query = useQuery({
    queryKey: keys.deal(id ?? 0),
    queryFn: () => api.deal(id!),
    enabled: id !== null,
  });
  const [editing, setEditing] = useState(false);
  const remove = useDeleteDeal(() => navigate('/deals'));

  if (id === null || (query.error instanceof ApiError && query.error.status === 404)) {
    return <MissingRecord title="Deal not found" back="/deals" backLabel="Deals" />;
  }
  if (!query.data) return <Status loading={query.isPending} error={query.error} />;
  const deal = query.data;

  return (
    <Page
      title={deal.name}
      eyebrow={<Link to="/deals">Deals</Link>}
      pills={
        <>
          <StagePill stage={deal.stage} />
          {deal.is_late && <LatePill daysLate={deal.days_late} />}
        </>
      }
      actions={
        <>
          <button type="button" className="btn btn-secondary" onClick={() => setEditing(true)}>
            Edit
          </button>
          <button type="button" className="btn btn-danger" onClick={() => remove.ask(deal)}>
            Delete
          </button>
        </>
      }
    >
      <div className="grid detail-grid">
        <section className="panel c5" aria-labelledby="deal-details">
          <h2 id="deal-details">Details</h2>
          <p className="sub">Amounts in USD</p>
          <dl className="fields">
            <dt>Organization</dt>
            <dd>
              {deal.organization ? (
                <Link to={`/organizations/${deal.organization.id}`}>{deal.organization.name}</Link>
              ) : (
                <span className="muted">None</span>
              )}
            </dd>
            <dt>Main contact</dt>
            <dd>
              {deal.contact ? (
                <Link to={`/contacts/${deal.contact.id}`}>{deal.contact.name}</Link>
              ) : (
                <span className="muted">None</span>
              )}
            </dd>
            <dt>Stage</dt>
            <dd>{STAGE_LABELS[deal.stage]}</dd>
            <dt>Value</dt>
            <dd className="num">{money(deal.value_cents)}</dd>
            <dt>Probability</dt>
            <dd className="num">{percent(deal.probability)}</dd>
            <dt>Expected revenue</dt>
            <dd className="num">{money(deal.expected_revenue_cents)}</dd>
            <dt>Close date</dt>
            <dd className="num">{formatDate(deal.close_date)}</dd>
          </dl>
          <AddedBy record={deal} />
        </section>
        <div className="c7">
          <TimelinePanel record={{ type: 'deal', id: deal.id }} />
        </div>
      </div>
      <DealForm open={editing} deal={deal} onClose={() => setEditing(false)} />
      {remove.dialog}
    </Page>
  );
}

interface DealFormProps {
  open: boolean;
  deal: Deal | null;
  onClose: () => void;
  /** For Add deal in a pipeline column: the deal starts at this stage, and the stage is fixed (R16). */
  fixedStage?: Stage;
}

export function DealForm({ open, deal, onClose, fixedStage }: DealFormProps) {
  const title = deal
    ? `Edit ${deal.name}`
    : fixedStage
      ? `Add deal to ${STAGE_LABELS[fixedStage]}`
      : 'Add deal';
  return (
    <Dialog open={open} title={title} onClose={onClose}>
      <DealFields
        key={deal?.id ?? `new-${fixedStage ?? ''}`}
        deal={deal}
        onClose={onClose}
        fixedStage={fixedStage}
      />
    </Dialog>
  );
}

interface DealValues {
  name: string;
  stage: Stage;
  value: string;
  probability: string;
  /** Used once one is typed. Until then the form shows defaultCloseDate. */
  close_date: string;
  organization_id: string;
  contact_id: string;
}

/**
 * The close date the form shows until one is typed, which is what the save gives: today for Won
 * or Lost (R14), otherwise the deal's own date, or 30 days from today for a new deal (decision 15).
 * Today is the team's (R30). Until its time zone has loaded, a date that depends on today is blank.
 */
export function defaultCloseDate(
  stage: Stage,
  deal: Deal | null,
  timezone: string | undefined,
): string {
  if (deal && stage === deal.stage) return deal.close_date;
  const closing = stage === 'won' || stage === 'lost';
  if (deal && !closing) return deal.close_date;
  if (!timezone) return '';
  const today = todayIso(timezone);
  return closing ? today : addDays(today, 30);
}

function initialValues(deal: Deal | null, fixedStage?: Stage): DealValues {
  if (deal) {
    return {
      name: deal.name,
      stage: deal.stage,
      value: centsToInput(deal.value_cents),
      probability: String(deal.probability),
      close_date: deal.close_date,
      organization_id: deal.organization_id ? String(deal.organization_id) : '',
      contact_id: deal.contact_id ? String(deal.contact_id) : '',
    };
  }
  const stage = fixedStage ?? 'new';
  return {
    name: '',
    stage,
    value: '',
    probability: String(usualProbability(stage)),
    close_date: '',
    organization_id: '',
    contact_id: '',
  };
}

// The fields the deal form shows, each with its error beside it.
const DEAL_FIELDS = [
  'name',
  'stage',
  'value_cents',
  'probability',
  'close_date',
  'organization_id',
  'contact_id',
];

export function validateDeal(values: DealValues): Record<string, string> {
  const cents = parseAmount(values.value);
  const probabilityText = values.probability.trim();
  return onlyErrors({
    name: checkName(values.name),
    value_cents:
      values.value.trim() === ''
        ? 'Enter a value in US dollars.'
        : cents === null
          ? 'Enter an amount such as 12500 or 12500.50.'
          : cents > 10_000_000_000
            ? 'Enter a value from $0 to $100,000,000.'
            : '',
    probability:
      probabilityText !== '' && (!/^\d+$/.test(probabilityText) || Number(probabilityText) > 100)
        ? 'Enter a whole number from 0 to 100.'
        : '',
    close_date: /^\d{4}-\d{2}-\d{2}$/.test(values.close_date) ? '' : 'Enter a close date.',
  });
}

/** The deal the form's values describe. A probability is sent only when one was typed (R13). */
function dealFromValues(values: DealValues, probabilityTouched: boolean): Partial<Deal> {
  const full: Partial<Deal> = {
    name: values.name.trim(),
    stage: values.stage,
    value_cents: parseAmount(values.value)!,
    close_date: values.close_date,
    organization_id: values.organization_id ? Number(values.organization_id) : null,
    contact_id: values.contact_id ? Number(values.contact_id) : null,
  };
  if (probabilityTouched && values.probability.trim() !== '')
    full.probability = Number(values.probability);
  return full;
}

/**
 * For an edit, only what changed, so a stage change can set the probability and close date
 * (R13, R14).
 */
function dealChanges(
  full: Partial<Deal>,
  deal: Deal,
  closeTouched: boolean,
  before: DealValues,
): Partial<Deal> {
  const body: Partial<Deal> = {};
  if (full.name !== deal.name) body.name = full.name;
  if (full.stage !== deal.stage) body.stage = full.stage;
  if (full.value_cents !== deal.value_cents) body.value_cents = full.value_cents;
  // A shown default is not sent, so the server applies R14 itself.
  if (closeTouched && full.close_date !== before.close_date) body.close_date = full.close_date;
  if (full.organization_id !== deal.organization_id) body.organization_id = full.organization_id;
  if (full.contact_id !== deal.contact_id) body.contact_id = full.contact_id;
  if (
    full.probability !== undefined &&
    (full.probability !== deal.probability || full.stage !== deal.stage)
  ) {
    body.probability = full.probability;
  }
  return body;
}

/** Where a failed save's errors go: beside their fields, or one message for the form. */
function saveErrors(
  error: unknown,
  fixedStage?: Stage,
): { errors: Record<string, string>; formError: string } {
  if (error instanceof ApiError && Object.keys(error.fields).length > 0) {
    // With a fixed stage there is no stage field, so a stage error is shown for the whole form.
    return placeErrors(
      error.fields,
      fixedStage ? DEAL_FIELDS.filter((field) => field !== 'stage') : DEAL_FIELDS,
    );
  }
  return { errors: {}, formError: 'The deal did not save. Try again.' };
}

function DealFields({
  deal,
  onClose,
  fixedStage,
}: {
  deal: Deal | null;
  onClose: () => void;
  fixedStage?: Stage;
}) {
  const queryClient = useQueryClient();
  const organizations = useOrganizationOptions();
  const contacts = useQuery({
    queryKey: keys.allContacts,
    queryFn: () => api.contacts({ sort: 'name' }),
  });
  const formRef = useRef<HTMLFormElement>(null);
  // The values the form opened with, kept for the whole life of the form (it is keyed by deal).
  const [initial] = useState(() => initialValues(deal, fixedStage));
  const [values, setValues] = useState<DealValues>(initial);
  // A probability typed by hand is sent; otherwise the server applies the stage's usual one (R13).
  const [probabilityTouched, setProbabilityTouched] = useState(false);
  // Likewise a typed close date; otherwise the form shows the date the save will give. It is worked
  // out on each render, so it fills in when the team's time zone arrives.
  const [closeTouched, setCloseTouched] = useState(false);
  const timezone = useMe().data?.timezone;
  const closeDate = closeTouched
    ? values.close_date
    : defaultCloseDate(values.stage, deal, timezone);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (Object.keys(errors).length > 0) focusFirstError(formRef.current);
  }, [errors]);

  const set = (field: keyof DealValues) => (event: { target: { value: string } }) =>
    setValues((current) => ({ ...current, [field]: event.target.value }));

  function setStage(stage: Stage) {
    setValues((current) => ({
      ...current,
      stage,
      // Show the probability the save will give, unless one was typed (R13).
      probability: probabilityTouched
        ? current.probability
        : String(stage === initial.stage && deal ? deal.probability : usualProbability(stage)),
    }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const shown = { ...values, close_date: closeDate };
    const found = validateDeal(shown);
    // Blank and never typed: the team's time zone has not loaded. The server sets the date.
    const dateFromServer = !closeTouched && closeDate === '';
    if (dateFromServer) delete found.close_date;
    setErrors(found);
    setFormError('');
    if (Object.keys(found).length > 0) return;
    const full = dealFromValues(shown, probabilityTouched);
    if (dateFromServer) delete full.close_date;
    setBusy(true);
    try {
      if (deal) await api.updateDeal(deal.id, dealChanges(full, deal, closeTouched, initial));
      else await api.createDeal(full);
      await refreshAll(queryClient);
      onClose();
    } catch (error) {
      setBusy(false);
      const failed = saveErrors(error, fixedStage);
      setErrors(failed.errors);
      setFormError(failed.formError);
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
        {fixedStage ? (
          <div className="field">
            <span className="label">Stage</span>
            <span>
              <StagePill stage={fixedStage} />
            </span>
          </div>
        ) : (
          <Field label="Stage" error={errors.stage}>
            {(control) => (
              <select
                {...control}
                value={values.stage}
                onChange={(event) => setStage(event.target.value as Stage)}
              >
                {STAGES.map((stage) => (
                  <option key={stage} value={stage}>
                    {STAGE_LABELS[stage]}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}
        <Field label="Value, USD" error={errors.value_cents}>
          {(control) => (
            <input
              {...control}
              inputMode="decimal"
              value={values.value}
              onChange={set('value')}
              autoComplete="off"
              placeholder="12500"
            />
          )}
        </Field>
        <Field
          label="Probability of close, %"
          error={errors.probability}
          hint={`Usual for ${STAGE_LABELS[values.stage]}: ${usualProbability(values.stage)}%`}
        >
          {(control) => (
            <input
              {...control}
              type="number"
              min={0}
              max={100}
              step={1}
              value={values.probability}
              onChange={(event) => {
                setProbabilityTouched(true);
                set('probability')(event);
              }}
            />
          )}
        </Field>
        <Field label="Close date" error={errors.close_date}>
          {(control) => (
            <input
              {...control}
              type="date"
              value={closeDate}
              onChange={(event) => {
                setCloseTouched(true);
                set('close_date')(event);
              }}
            />
          )}
        </Field>
        <Field label="Organization" error={errors.organization_id}>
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
        <Field label="Main contact" error={errors.contact_id}>
          {(control) => (
            <select {...control} value={values.contact_id} onChange={set('contact_id')}>
              <option value="">No main contact</option>
              {contacts.data?.map((contact) => (
                <option key={contact.id} value={contact.id}>
                  {contact.organization_name
                    ? `${contact.name} (${contact.organization_name})`
                    : contact.name}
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

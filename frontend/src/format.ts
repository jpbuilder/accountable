// Money, dates and timeline labels (R24, spec 4.8).
// Amounts arrive in cents. Dates arrive as YYYY-MM-DD, in the team's time zone. Timestamps arrive in
// UTC with a Z suffix and show in the computer's local time zone.

export type Stage = 'new' | 'qualified' | 'proposal' | 'negotiation' | 'won' | 'lost';
export type Status = 'lead' | 'qualified' | 'customer';
export type ActivityType = 'note' | 'call' | 'email';

export const STAGES: Stage[] = ['new', 'qualified', 'proposal', 'negotiation', 'won', 'lost'];
export const OPEN_STAGES: Stage[] = ['new', 'qualified', 'proposal', 'negotiation'];
export const STATUSES: Status[] = ['lead', 'qualified', 'customer'];

export const STAGE_LABELS: Record<Stage, string> = {
  new: 'New',
  qualified: 'Qualified',
  proposal: 'Proposal',
  negotiation: 'Negotiation',
  won: 'Won',
  lost: 'Lost',
};

export const STATUS_LABELS: Record<Status, string> = {
  lead: 'Lead',
  qualified: 'Qualified',
  customer: 'Customer',
};

export const ACTIVITY_LABELS: Record<ActivityType, string> = {
  note: 'Note',
  call: 'Call',
  email: 'Email',
};

const USUAL_PROBABILITY: Record<Stage, number> = {
  new: 10,
  qualified: 25,
  proposal: 50,
  negotiation: 75,
  won: 100,
  lost: 0,
};

/** The usual probability of close for a stage (R13). */
export function usualProbability(stage: Stage): number {
  return USUAL_PROBABILITY[stage];
}

export function isOpen(stage: Stage): boolean {
  return OPEN_STAGES.includes(stage);
}

/** Value times probability, rounded half up to the cent (R13). Same rule as the backend. */
export function expectedRevenueCents(valueCents: number, probability: number): number {
  return Math.floor((valueCents * probability + 50) / 100);
}

const dollars = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const dollarsAndCents = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** "$12,500", or "$16.67" when there are cents. */
export function money(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  const text = abs % 100 === 0 ? dollars.format(abs / 100) : dollarsAndCents.format(abs / 100);
  return `${sign}$${text}`;
}

/** Rounded to whole dollars, for large figures: "$247,290". */
export function moneyWhole(cents: number): string {
  return money(Math.round(cents / 100) * 100);
}

/** A short axis label: "$25k", "$1.2m". */
export function moneyAxis(cents: number): string {
  const value = cents / 100;
  if (value >= 1_000_000) return `$${trim(value / 1_000_000)}m`;
  if (value >= 1_000) return `$${trim(value / 1_000)}k`;
  return `$${trim(value)}`;
}

function trim(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1).replace(/\.0$/, '');
}

export function percent(value: number): string {
  return `${value}%`;
}

/** "12,500.00" from cents, for the value field in a form. */
export function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2);
}

/**
 * Cents from what someone typed: "12500", "12,500.5", "$12,500.50". Null when it is not an amount
 * with at most two decimal places.
 */
export function parseAmount(text: string): number | null {
  const cleaned = text.trim().replace(/^\$/, '').replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole, fraction = ''] = cleaned.split('.');
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A local calendar date from YYYY-MM-DD, without the UTC shift that `new Date(text)` makes. */
export function parseDate(text: string): Date {
  const [year, month, day] = text.split('-').map(Number);
  return new Date(year, month - 1, day);
}

/** YYYY-MM-DD for a local date. */
export function isoDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Today's date in the team's time zone, whatever zone this computer is in (R30). */
export function todayIso(timezone: string, now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const part = (type: string) => parts.find((item) => item.type === type)!.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function addDays(iso: string, days: number): string {
  const date = parseDate(iso);
  date.setDate(date.getDate() + days);
  return isoDate(date);
}

/** "23 Nov 2026". */
export function formatDate(iso: string): string {
  const date = parseDate(iso);
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

/** "23 Nov", for short lists. */
export function formatDayMonth(iso: string): string {
  const date = parseDate(iso);
  return `${date.getDate()} ${MONTHS[date.getMonth()]}`;
}

/** "Nov 26" from YYYY-MM, for chart axes. */
export function formatMonth(yearMonth: string): string {
  const [year, month] = yearMonth.split('-').map(Number);
  return `${MONTHS[month - 1]} ${String(year).slice(2)}`;
}

/** "November 2026" from YYYY-MM, for screen reader summaries. */
export function formatMonthLong(yearMonth: string): string {
  const [year, month] = yearMonth.split('-').map(Number);
  const names = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ];
  return `${names[month - 1]} ${year}`;
}

/** "09:40" in local time. */
export function formatTime(timestamp: string): string {
  const date = new Date(timestamp);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/** "23 Nov 2026, 09:40" in local time. */
export function formatDateTime(timestamp: string): string {
  return `${formatDate(isoDate(new Date(timestamp)))}, ${formatTime(timestamp)}`;
}

/** The value for an <input type="datetime-local">, in local time: "2026-11-23T09:40". */
export function toLocalInput(date: Date): string {
  return `${isoDate(date)}T${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/** A UTC timestamp from an <input type="datetime-local"> value, read as local time. */
export function fromLocalInput(value: string): string {
  const [day, time] = value.split('T');
  const [hours, minutes] = time.split(':').map(Number);
  const date = parseDate(day);
  date.setHours(hours, minutes, 0, 0);
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

export { plural };

/** "Late, 9 days" (R6). */
export function lateLabel(daysLate: number): string {
  return `Late, ${plural(daysLate, 'day')}`;
}

/** "4 days overdue", "Due today", "Due in 3 days" (R10). */
export function followUpLabel(bucket: 'overdue' | 'coming_up', days: number): string {
  if (bucket === 'overdue') return `${plural(days, 'day')} overdue`;
  if (days === 0) return 'Due today';
  return `Due in ${plural(days, 'day')}`;
}

const ACTIVITY_ENTRY_LABELS: Record<ActivityType, string> = {
  call: 'Call logged',
  email: 'Email sent',
  note: 'Note added',
};

export interface EntryLabelInput {
  kind: 'activity' | 'stage_change';
  activity?: { type: ActivityType } | null;
  from_stage?: Stage | null;
  to_stage?: Stage | null;
}

/** A timeline entry's label: "Call logged", "Moved from Proposal to Negotiation" (R11, R12). */
export function entryLabel(entry: EntryLabelInput): string {
  if (entry.kind === 'stage_change' && entry.from_stage && entry.to_stage) {
    return `Moved from ${STAGE_LABELS[entry.from_stage]} to ${STAGE_LABELS[entry.to_stage]}`;
  }
  if (entry.activity) return ACTIVITY_ENTRY_LABELS[entry.activity.type];
  return 'Entry';
}

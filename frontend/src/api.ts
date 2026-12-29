// Calls to /api and the query keys (spec 4.5, 4.9).
// Amounts are in cents, dates are YYYY-MM-DD and timestamps are UTC with a Z suffix.

import { hashKey, useQuery, type QueryClient, type QueryKey } from '@tanstack/react-query';
import { currentSession, getToken, renewToken, sessionRefused, SignInUnreachable } from './auth';
import type { ActivityType, Stage, Status } from './format';

export type Order = 'asc' | 'desc';

export interface Link {
  id: number;
  name: string;
}

/** Who added a record and who last changed it, as names. Null means it was not recorded (R27). */
export interface People {
  created_by: string | null;
  updated_by: string | null;
}

/** The signed-in person, and the team's time zone, such as "America/New_York" (R28, R30). */
export interface Me {
  name: string;
  initials: string;
  email: string;
  timezone: string;
}

export interface Organization extends People {
  id: number;
  name: string;
  website: string;
  industry: string;
  notes: string;
  contacts_count: number;
  deals_count: number;
  created_at: string;
  updated_at: string;
}

export interface Contact extends People {
  id: number;
  name: string;
  email: string;
  phone: string;
  job_title: string;
  organization_id: number | null;
  organization_name: string | null;
  status: Status;
  created_at: string;
  updated_at: string;
}

export interface Deal extends People {
  id: number;
  name: string;
  organization_id: number | null;
  organization_name: string | null;
  contact_id: number | null;
  contact_name: string | null;
  stage: Stage;
  value_cents: number;
  probability: number;
  expected_revenue_cents: number;
  close_date: string;
  position: number;
  is_late: boolean;
  days_late: number;
  created_at: string;
  updated_at: string;
}

export interface OrganizationDetail extends Organization {
  contacts: Contact[];
  deals: Deal[];
}

export interface ContactDetail extends Contact {
  organization: Link | null;
  deals: Deal[];
}

export interface DealDetail extends Deal {
  organization: Link | null;
  contact: (Link & { status: Status }) | null;
}

export interface Activity extends People {
  id: number;
  type: ActivityType;
  contact_id: number | null;
  deal_id: number | null;
  description: string;
  occurred_at: string;
  follow_up_date: string | null;
  is_done: boolean;
  created_at: string;
  updated_at: string;
}

export interface TimelineEntry {
  kind: 'activity' | 'stage_change';
  id: number;
  at: string;
  record_type: 'contact' | 'deal';
  record_id: number;
  record_name: string;
  activity: Activity | null;
  from_stage: Stage | null;
  to_stage: Stage | null;
}

export interface Totals {
  count: number;
  value_cents: number;
  expected_revenue_cents: number;
}

export interface PipelineColumn {
  stage: Stage;
  totals: Totals;
  deals: Deal[];
}

export interface Board {
  columns: PipelineColumn[];
  open_totals: Totals;
}

export interface FollowUp {
  activity_id: number;
  description: string;
  type: ActivityType;
  follow_up_date: string;
  bucket: 'overdue' | 'coming_up';
  days: number;
  record_type: 'contact' | 'deal';
  record_id: number;
  record_name: string;
  organization_name: string | null;
}

export interface DashboardData {
  today: string;
  revenue_won: { value_cents: number; count: number };
  deals_won: { count: number };
  open_pipeline: { value_cents: number; count: number };
  expected_revenue: { value_cents: number; count: number };
  months: { month: string; revenue_cents: number; deals_won: number }[];
  open_by_stage: { stage: Stage; count: number; value_cents: number }[];
  funnel: { stage: Stage; count: number }[];
  follow_ups: FollowUp[];
  recent: TimelineEntry[];
}

export interface SearchResult {
  id: number;
  name: string;
  /** On contacts and deals, to tell two of the same name apart. */
  organization_name?: string | null;
}

/** Up to five results of one kind. `more` is true when others match too. */
export interface SearchGroup {
  results: SearchResult[];
  more: boolean;
}

export interface SearchResults {
  organizations: SearchGroup;
  contacts: SearchGroup;
  deals: SearchGroup;
}

export interface OrganizationImpact {
  contacts: number;
  deals: number;
}

export interface ContactImpact {
  activities: number;
  deals: number;
}

export interface DealImpact {
  activities: number;
  stage_changes: number;
}

export type FieldErrors = Record<string, string>;

/** A refused request. For a 422, `fields` holds each problem by field name (4.5). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly fields: FieldErrors = {},
  ) {
    super(message);
  }
}

/** One try, with the token. */
function send(method: string, path: string, body: unknown, token: string | null) {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  return fetch(`/api${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

/** Stop a request whose session has ended, so nothing it brings back is kept (R26). */
function checkSession(session: number) {
  if (session !== currentSession()) throw new ApiError(401, 'You have signed out.');
}

/** Send with the token. After a 401, renew the token and try once more, then sign out (4.9). */
async function sendSignedIn(method: string, path: string, body: unknown): Promise<Response> {
  const session = currentSession();
  try {
    const token = await getToken();
    checkSession(session);
    let response = await send(method, path, body, token);
    checkSession(session);
    if (response.status !== 401) return response;
    const renewed = await renewToken(token);
    checkSession(session);
    if (renewed) {
      response = await send(method, path, body, renewed);
      checkSession(session);
    }
    if (response.status === 401) void sessionRefused();
    return response;
  } catch (error) {
    // Supabase is out of reach, which says nothing about the session: treat it as the backend's 503.
    if (error instanceof SignInUnreachable) throw new ApiError(503, error.message);
    throw error;
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const session = currentSession();
  const response = await sendSignedIn(method, path, body);
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  checkSession(session);
  if (!response.ok) {
    const fields: FieldErrors = {};
    for (const problem of data?.errors ?? []) {
      fields[problem.field] ??= problem.message;
    }
    const detail = typeof data?.detail === 'string' ? data.detail : 'Something went wrong.';
    throw new ApiError(response.status, detail, fields);
  }
  return data as T;
}

function query(params: Record<string, string | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) search.set(key, value);
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

export interface ListParams {
  q?: string;
  sort?: string;
  order?: Order;
  status?: string;
  stage?: string;
}

export const api = {
  me: () => request<Me>('GET', '/me'),

  search: (q: string) => request<SearchResults>('GET', `/search${query({ q })}`),

  organizations: (params: ListParams = {}) =>
    request<Organization[]>('GET', `/organizations${query({ ...params })}`),
  organization: (id: number) => request<OrganizationDetail>('GET', `/organizations/${id}`),
  createOrganization: (body: Partial<Organization>) =>
    request<OrganizationDetail>('POST', '/organizations', body),
  updateOrganization: (id: number, body: Partial<Organization>) =>
    request<OrganizationDetail>('PATCH', `/organizations/${id}`, body),
  deleteOrganization: (id: number) => request<void>('DELETE', `/organizations/${id}`),
  organizationImpact: (id: number) =>
    request<OrganizationImpact>('GET', `/organizations/${id}/delete-impact`),

  contacts: (params: ListParams = {}) =>
    request<Contact[]>('GET', `/contacts${query({ ...params })}`),
  contact: (id: number) => request<ContactDetail>('GET', `/contacts/${id}`),
  createContact: (body: Partial<Contact>) => request<ContactDetail>('POST', '/contacts', body),
  updateContact: (id: number, body: Partial<Contact>) =>
    request<ContactDetail>('PATCH', `/contacts/${id}`, body),
  deleteContact: (id: number) => request<void>('DELETE', `/contacts/${id}`),
  contactImpact: (id: number) => request<ContactImpact>('GET', `/contacts/${id}/delete-impact`),
  contactTimeline: (id: number) => request<TimelineEntry[]>('GET', `/contacts/${id}/timeline`),

  deals: (params: ListParams = {}) => request<Deal[]>('GET', `/deals${query({ ...params })}`),
  deal: (id: number) => request<DealDetail>('GET', `/deals/${id}`),
  createDeal: (body: Partial<Deal>) => request<DealDetail>('POST', '/deals', body),
  updateDeal: (id: number, body: Partial<Deal>) =>
    request<DealDetail>('PATCH', `/deals/${id}`, body),
  deleteDeal: (id: number) => request<void>('DELETE', `/deals/${id}`),
  dealImpact: (id: number) => request<DealImpact>('GET', `/deals/${id}/delete-impact`),
  dealTimeline: (id: number) => request<TimelineEntry[]>('GET', `/deals/${id}/timeline`),

  createActivity: (body: Partial<Activity>) => request<Activity>('POST', '/activities', body),
  updateActivity: (id: number, body: Partial<Activity>) =>
    request<Activity>('PATCH', `/activities/${id}`, body),
  deleteActivity: (id: number) => request<void>('DELETE', `/activities/${id}`),

  pipeline: () => request<Board>('GET', '/pipeline'),
  move: (body: { deal_id: number; stage: Stage; position: number }) =>
    request<Board>('POST', '/pipeline/move', body),

  dashboard: () => request<DashboardData>('GET', '/dashboard'),
};

/** Query keys. Search, filter and sort settings are part of each list's key (4.9). */
export const keys = {
  me: ['me'] as const,
  search: (round: number, q: string) => ['search', round, q] as const,
  organizations: (params: ListParams) => ['organizations', 'list', params] as const,
  organization: (id: number) => ['organizations', 'detail', id] as const,
  contacts: (params: ListParams) => ['contacts', 'list', params] as const,
  contact: (id: number) => ['contacts', 'detail', id] as const,
  contactTimeline: (id: number) => ['contacts', 'timeline', id] as const,
  deals: (params: ListParams) => ['deals', 'list', params] as const,
  deal: (id: number) => ['deals', 'detail', id] as const,
  dealTimeline: (id: number) => ['deals', 'timeline', id] as const,
  allOrganizations: ['organizations', 'options'] as const,
  allContacts: ['contacts', 'options'] as const,
  pipeline: ['pipeline'] as const,
  dashboard: ['dashboard'] as const,
};

/** The signed-in person and the team's time zone. Asked for once, then shared by every page. */
export function useMe() {
  return useQuery({ queryKey: keys.me, queryFn: api.me, staleTime: Infinity });
}

/**
 * After a write, refresh every query the write could change: lists, detail pages, the pipeline,
 * the dashboard and the timelines (4.9). With at most 1,000 contacts a full refresh is quick.
 */
export function refreshAll(client: QueryClient): Promise<void> {
  return client.invalidateQueries();
}

/**
 * After a delete, refresh everything except the deleted record's own queries (`gone`). Its detail
 * page can still be on screen while the app moves to the list, and asking for the record again
 * would only get a 404, which the browser logs as a console error. Those queries are marked stale
 * without fetching, so a later visit asks the server again and shows "not found".
 */
export async function refreshAfterDelete(
  client: QueryClient,
  gone: readonly QueryKey[],
): Promise<void> {
  const hashes = new Set(gone.map((key) => hashKey(key)));
  await Promise.all([
    client.invalidateQueries({
      predicate: (query) => hashes.has(query.queryHash),
      refetchType: 'none',
    }),
    client.invalidateQueries({ predicate: (query) => !hashes.has(query.queryHash) }),
  ]);
}

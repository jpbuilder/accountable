// Signing in and out, and the sign-in token (R26, spec 4.9). The browser sends the email and
// password straight to Supabase Auth through @supabase/auth-js, which keeps the session in
// localStorage, renews its token and tells this browser's other tabs. This file turns what the
// library reports into one state: loading, signed in or signed out.

import { useSyncExternalStore } from 'react';
import { AuthClient, isAuthRetryableFetchError, type Session } from '@supabase/auth-js';

/** Why the sign-in screen is showing, when the person didn't choose it. */
export type Notice = 'ended' | 'unreachable';

/** Why signing in failed. */
export type SignInProblem = 'wrong' | 'too-many' | 'unreachable';

export interface AuthState {
  status: 'loading' | 'in' | 'out';
  notice: Notice | null;
}

/** The sign-in service gave no answer, so nobody knows yet whether the session is still good. */
export class SignInUnreachable extends Error {
  constructor() {
    super("Can't reach the sign-in service. Check your internet connection.");
  }
}

/** The part of the library's client that Accountable uses. The tests give connect() a stand-in. */
export type SessionClient = Pick<
  InstanceType<typeof AuthClient>,
  'getSession' | 'onAuthStateChange' | 'refreshSession' | 'signInWithPassword' | 'signOut'
>;

const STORAGE_KEY = 'accountable-session';

/** Waits before asking for /config.json again: the backend can start a little after the page. */
const CONFIG_WAITS_MS = [1000, 2000];

let state: AuthState = { status: 'loading', notice: null };
let client: SessionClient | null = null;
let stopListening = () => {};
let person: string | null = null;
let tokenExpiresAt = 0;
let sessionNumber = 0;
let signingOut: Promise<unknown> | null = null;

/**
 * The library renews a token this close to its end before it signs out: 90 seconds, and a little
 * more here so that it never starts to.
 */
const RUNNING_OUT_MS = 100_000;

const listeners = new Set<() => void>();
const endListeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Whether someone is signed in. Components that use it render again when that changes. */
export function useAuth(): AuthState {
  return useSyncExternalStore(subscribe, () => state);
}

/**
 * Run `listener` each time a session ends, before anything renders again. App clears the stored
 * records here. Returns a function that stops it.
 */
export function onSessionEnd(listener: () => void): () => void {
  endListeners.add(listener);
  return () => {
    endListeners.delete(listener);
  };
}

/**
 * A number for the current session. It changes when a session ends, so an answer to an older
 * session's request can be recognised and dropped.
 */
export function currentSession(): number {
  return sessionNumber;
}

function show(next: AuthState) {
  state = next;
  for (const listener of listeners) listener();
}

function endSession() {
  sessionNumber += 1;
  person = null;
  for (const listener of endListeners) listener();
}

function signedIn(session: Session) {
  // Another tab can sign in as someone else without this tab signing out first.
  const changed = person !== null && person !== session.user.id;
  if (changed) endSession();
  person = session.user.id;
  tokenExpiresAt = (session.expires_at ?? 0) * 1000;
  if (changed || state.status !== 'in') show({ status: 'in', notice: null });
}

function signedOut(notice: Notice | null) {
  if (state.status === 'out') return;
  endSession();
  show({ status: 'out', notice });
}

/** Follow a client's session, starting with the one it has kept in this browser. */
export async function connect(next: SessionClient): Promise<void> {
  stopListening();
  client = next;
  const { data: listening } = next.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT') {
      // The library ends a session by itself only when its token has run out and can't be renewed.
      // Any other end is someone signing out, here or in another tab.
      const ranOut = state.status === 'loading' || tokenExpiresAt <= Date.now();
      signedOut(ranOut ? 'ended' : null);
    } else if (event !== 'INITIAL_SESSION' && session && !signingOut) {
      signedIn(session);
    }
  });
  stopListening = () => listening.subscription.unsubscribe();
  const { data, error } = await next.getSession();
  if (data.session) signedIn(data.session);
  else if (state.status === 'loading') signedOut(error ? 'unreachable' : null);
}

/** Load the public settings and make the client. The backend serves both without a sign-in. */
async function loadClient(): Promise<SessionClient> {
  const response = await fetch('/config.json');
  if (!response.ok) throw new SignInUnreachable();
  const config = await response.json();
  if (typeof config?.supabase_url !== 'string' || typeof config.publishable_key !== 'string') {
    throw new SignInUnreachable();
  }
  return new AuthClient({
    url: `${config.supabase_url}/auth/v1`,
    headers: { apikey: config.publishable_key },
    storageKey: STORAGE_KEY,
    // People sign in only with the form, so a link to the app can't bring a session with it.
    detectSessionInUrl: false,
  });
}

/** Called once, when the page opens. If the settings don't load, the sign-in screen says so. */
export async function startAuth(): Promise<void> {
  for (const wait of [...CONFIG_WAITS_MS, null]) {
    try {
      await connect(await loadClient());
      return;
    } catch {
      if (wait === null) signedOut('unreachable');
      else await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
}

/** Sign in. Returns null when it worked, or what went wrong. */
export async function signIn(email: string, password: string): Promise<SignInProblem | null> {
  try {
    await signingOut;
    if (!client) await connect(await loadClient());
    const { error } = await client!.signInWithPassword({ email, password });
    if (!error) return null;
    if (error.status === 429) return 'too-many';
    // 400 is a wrong email or password, 403 a banned account and 422 an email that isn't one. The
    // screen gives them one message, so it never says which emails have an account.
    return [400, 403, 422].includes(error.status ?? 0) ? 'wrong' : 'unreachable';
  } catch {
    return 'unreachable';
  }
}

/**
 * Forget the kept session before signing out, when its token has run out or is about to. The library
 * would first try to renew it, for up to half a minute if Supabase can't be reached, and until then
 * a reload or another tab would still be signed in. With no session kept, it signs out at once.
 */
function forgetEndingSession() {
  if (tokenExpiresAt - Date.now() > RUNNING_OUT_MS) return;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // localStorage is blocked, so the library kept the session only in this page.
  }
}

async function leave(notice: Notice | null): Promise<void> {
  signedOut(notice);
  forgetEndingSession();
  // "local" ends only this browser's session. The person's other devices stay signed in.
  const leaving = client?.signOut({ scope: 'local' });
  if (!leaving) return;
  signingOut = leaving;
  try {
    await leaving;
  } catch {
    // The browser has already forgotten the session. Supabase only missed being told.
  } finally {
    signingOut = null;
  }
}

/** Sign out of every tab of this browser. The records go at once, without waiting for Supabase. */
export function signOut(): Promise<void> {
  return leave(null);
}

/** The backend refused the session even after a renewal: sign out and say that it ended. */
export function sessionRefused(): Promise<void> {
  return leave('ended');
}

/** The token to send, renewed first if it is about to run out. Null when nobody is signed in. */
export async function getToken(): Promise<string | null> {
  if (!client || state.status !== 'in') return null;
  const { data, error } = await client.getSession();
  if (!data.session && isAuthRetryableFetchError(error)) throw new SignInUnreachable();
  return data.session?.access_token ?? null;
}

/**
 * A token to use in place of one the backend refused, or null when the session can't be renewed.
 * Several requests can be refused together, and another tab can renew first, so a token that is
 * already newer is used as it is.
 */
export async function renewToken(refused: string | null): Promise<string | null> {
  const held = await getToken();
  if (!client || held !== refused) return held;
  const { data, error } = await client.refreshSession();
  if (data.session) return data.session.access_token;
  if (isAuthRetryableFetchError(error)) throw new SignInUnreachable();
  const kept = await getToken();
  return kept === refused ? null : kept;
}

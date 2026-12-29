// The sign-in screen (R26, spec 4.7). Signed out, App shows it at every address.

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { signIn, type Notice, type SignInProblem } from '../auth';
import { Field, focusFirstError, onlyErrors } from '../ui/Field';

const MESSAGES: Record<Notice | SignInProblem, string> = {
  wrong: 'Wrong email or password.',
  'too-many': 'Too many tries. Wait a few minutes, then try again.',
  unreachable: "Can't reach the sign-in service. Check your internet connection.",
  ended: 'Your session has ended. Sign in again.',
};

export function SignInPage({ notice }: { notice: Notice | null }) {
  const formRef = useRef<HTMLFormElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<Notice | SignInProblem | null>(notice);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // The tab's title can still name the record that was open.
    document.title = 'Sign in · Accountable';
    emailRef.current?.focus();
  }, []);

  useEffect(() => {
    if (Object.keys(errors).length > 0) focusFirstError(formRef.current);
  }, [errors]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const found = onlyErrors({
      email: email.trim() ? '' : 'Enter your email.',
      password: password ? '' : 'Enter your password.',
    });
    setErrors(found);
    setMessage(null);
    if (Object.keys(found).length > 0) return;
    setBusy(true);
    const problem = await signIn(email.trim(), password);
    // When it worked, App has already put the page asked for in place of this one.
    if (!problem) return;
    setBusy(false);
    setMessage(problem);
    setPassword('');
    passwordRef.current?.focus();
  }

  return (
    <main className="sign-in">
      <div className="panel sign-in-panel">
        <p className="wordmark">Accountable</p>
        <h1>Sign in</h1>
        <form ref={formRef} onSubmit={submit} noValidate>
          {message && (
            <p className="form-error" role="alert">
              {MESSAGES[message]}
            </p>
          )}
          <Field label="Email" error={errors.email}>
            {(control) => (
              <input
                {...control}
                ref={emailRef}
                type="email"
                autoComplete="username"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            )}
          </Field>
          <Field label="Password" error={errors.password}>
            {(control) => (
              <input
                {...control}
                ref={passwordRef}
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            )}
          </Field>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </div>
    </main>
  );
}

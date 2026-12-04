'use client';

import { useActionState } from 'react';
import { signIn } from '../auth-actions';

export function SignInForm({ disabled }: { disabled: boolean }) {
  const [error, action, pending] = useActionState(signIn, null);

  return <form action={action} className="fields">
    <label>Email<input name="email" type="email" autoComplete="username" maxLength={254} required disabled={disabled} /></label>
    <label>Password<input name="password" type="password" autoComplete="current-password" maxLength={1024} required disabled={disabled} /></label>
    {error && <p role="alert" className="error">{error}</p>}
    <button type="submit" className="primary" disabled={pending || disabled}>{pending ? 'Signing in…' : 'Sign in'}</button>
  </form>;
}

'use server';

import { redirect } from 'next/navigation';
import { serverClient } from '@/lib/supabase/server';

export async function signIn(_previous: string | null, form: FormData) {
  const client = await serverClient();
  if (!client) return 'The database connection is not configured.';
  const email = form.get('email');
  const password = form.get('password');
  if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password
    || email.length > 254 || password.length > 1024) return 'Enter your email and password.';

  const { error } = await client.auth.signInWithPassword({ email: email.trim(), password });
  if (error) return 'Sign-in failed. Check your credentials and try again.';
  redirect('/');
}

export async function signOut() {
  const client = await serverClient();
  if (client) await client.auth.signOut({ scope: 'local' });
  redirect('/sign-in');
}

import { redirect } from 'next/navigation';
import { ownerClient } from '@/lib/supabase/server';
import { signOut } from '../auth-actions';
import { SignInForm } from './sign-in-form';

export const dynamic = 'force-dynamic';

export default async function SignIn() {
  const { status } = await ownerClient();
  if (status === 'owner') redirect('/');

  return (
    <main id="content" className="sign-in-wrap">
      <section className="panel sign-in-panel" aria-labelledby="sign-in-heading">
        <p className="brand"><span className="brand-mark" aria-hidden="true">L</span> LIFE OS</p>
        {status === 'forbidden' ? <>
          <h1 id="sign-in-heading">Owner access required</h1>
          <p>This account is not enrolled for LIFE OS.</p>
          <form action={signOut}><button type="submit">Sign out</button></form>
        </> : <>
          <h1 id="sign-in-heading">Sign in</h1>
          {status === 'setup' && <p role="status">The database connection needs to be configured before you can sign in.</p>}
          {status === 'unavailable' && <p role="status">The tracker cannot reach the database right now.</p>}
          <SignInForm disabled={status === 'setup'} />
        </>}
      </section>
    </main>
  );
}

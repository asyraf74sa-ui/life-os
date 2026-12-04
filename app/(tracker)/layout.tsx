import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { ownerClient } from '@/lib/supabase/server';
import { signOut } from '../auth-actions';

export const dynamic = 'force-dynamic';

export default async function TrackerLayout({ children }: { children: ReactNode }) {
  const { status } = await ownerClient();
  if (status !== 'owner') redirect('/sign-in');

  return <>
    <header className="app-header">
      <div className="frame header-inner">
        <Link className="brand" href="/"><span className="brand-mark" aria-hidden="true">L</span> LIFE OS</Link>
        <nav aria-label="Main"><Link href="/">Today</Link><Link href="/timeline">Timeline</Link><Link href="/projects">Projects</Link><Link href="/review">Review</Link></nav>
        <form action={signOut}><button type="submit" className="quiet">Sign out</button></form>
      </div>
    </header>
    <main id="content" className="frame app-content">{children}</main>
  </>;
}

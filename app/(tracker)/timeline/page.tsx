import { notFound, redirect } from 'next/navigation';
import { uuidPattern } from '@/lib/tracker';
import { readSnapshot } from '@/lib/supabase/snapshot';
import { activityLinks } from '@/lib/supabase/links';
import { TimelineView } from './timeline-view';

export default async function TimelinePage({ searchParams }: { searchParams: Promise<{ session?: string | string[] }> }) {
  const { session } = await searchParams;
  if (session !== undefined && (typeof session !== 'string' || !uuidPattern.test(session))) notFound();
  const result = await readSnapshot(session);
  if (result.status === 'unavailable') return <p role="alert">The timeline could not load. Refresh to try again.</p>;
  if (result.status !== 'ready') redirect('/sign-in');
  if (session && !result.snapshot.session) notFound();
  return <TimelineView key={session ?? 'latest'} initial={result.snapshot} sessionId={session} links={await activityLinks()} />;
}

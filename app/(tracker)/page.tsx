import { redirect } from 'next/navigation';
import { readSnapshot } from '@/lib/supabase/snapshot';
import { ownerClient } from '@/lib/supabase/server';
import { activityLinks } from '@/lib/supabase/links';
import type { Plan } from '@/lib/planning';
import { Today } from './today';
import { PlanPanel } from './plan-panel';

export default async function TodayPage() {
  const result = await readSnapshot();
  if (result.status === 'unavailable') return <p role="alert">The tracker could not load. Refresh to try again.</p>;
  if (result.status !== 'ready') redirect('/sign-in');
  const session = result.snapshot.active_session?.id;
  const owner = await ownerClient();
  if (owner.status !== 'owner' || !session) return <Today initial={result.snapshot} links={{ projects: [], tasks: [] }} />;
  const [{ data: plan }, links] = await Promise.all([
    owner.client.rpc('read_plan', { p_session: session }),
    activityLinks(),
  ]);
  return <><Today initial={result.snapshot} links={links} />{plan && <PlanPanel key={`${session}/${(plan as unknown as Plan).latest?.sequence}`}
    plan={plan as unknown as Plan} session={session} request={crypto.randomUUID()} projects={links.projects} />}</>;
}

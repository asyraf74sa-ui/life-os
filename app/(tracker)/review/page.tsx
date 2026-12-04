import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ownerClient } from '@/lib/supabase/server';
import { duration, localDate, localInput, parseLocalInput, shiftLocalDate, timeline, weekMonday } from '@/lib/time';
import { categories } from '@/lib/tracker';
import { modes, type PlanRevision, type WeeklyReview } from '@/lib/planning';

function planSummary(plan?: PlanRevision) {
  if (!plan) return 'No plan';
  const budget = plan.committed_minutes === null ? 'No commitment estimate' : `${duration(plan.committed_minutes * 60)} committed`;
  return `${plan.mode} · ${modes[plan.mode]} · ${budget}`;
}

export default async function ReviewPage({ searchParams }: { searchParams: Promise<{ week?: string | string[] }> }) {
  const owner = await ownerClient();
  if (owner.status !== 'owner') redirect('/sign-in');
  const { week } = await searchParams;
  if (week !== undefined && (typeof week !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(week)
    || !parseLocalInput(`${week}T00:00`) || weekMonday(week) !== week)) notFound();
  const { data, error } = await owner.client.rpc('weekly_review', { p_monday: week });
  if (error || !data) return <p role="alert">The review could not load. Refresh to try again.</p>;
  const review = data as unknown as WeeklyReview;
  const monday = localInput(review.from_at).slice(0, 10);
  const activityBySession = Map.groupBy(review.activities, entry => entry.wake_session_id);
  const initialPlans = new Map(review.initial_plans.map(plan => [plan.wake_session_id, plan]));
  const latestPlans = new Map(review.latest_plans.map(plan => [plan.wake_session_id, plan]));
  const objectives = Map.groupBy(review.objectives, objective => objective.wake_session_id);
  const secondsByCategory = new Map<string, number>();
  let awake = 0;
  let tracked = 0;
  let unknown = 0;
  let purposeful = 0;
  let unclassified = 0;
  for (const session of review.sessions) {
    const totals = timeline(session, activityBySession.get(session.id) ?? [], review.as_of);
    awake += totals.awake;
    tracked += totals.tracked;
    unknown += totals.unknown;
    for (const row of totals.rows) {
      const category = row.entry?.category;
      if (category) {
        const seconds = (row.end - row.start) / 1000;
        secondsByCategory.set(category, (secondsByCategory.get(category) ?? 0) + seconds);
        if (row.entry?.purposeful === true) purposeful += seconds;
        if (row.entry?.purposeful == null) unclassified += seconds;
      }
    }
  }
  const sleep = review.sleep.reduce((seconds, entry) => {
    const end = Math.min(Date.parse(entry.ended_at ?? review.as_of), Date.parse(review.to_at), Date.parse(review.as_of));
    const start = Math.max(Date.parse(entry.started_at), Date.parse(review.from_at));
    return seconds + Math.max(0, end - start) / 1000;
  }, 0);

  return <>
    <div className="page-title"><h1>Review</h1><p>{localDate(`${monday}T12:00:00+08:00`)} to {localDate(`${shiftLocalDate(monday, 6)}T12:00:00+08:00`)}</p></div>
    <nav aria-label="Review week" className="button-row review-nav">
      <Link className="quiet" href={`/review?week=${shiftLocalDate(monday, -7)}`}>Previous week</Link>
      <Link className="quiet" href="/review">This week</Link>
      <Link className="quiet" href={`/review?week=${shiftLocalDate(monday, 7)}`}>Next week</Link>
      <a className="text-link" href="/api/export" download>Export data</a>
    </nav>
    <div className="timeline-grid">
      <section className="panel"><h2>Actual time</h2>
        <dl className="totals"><div><dt>Awake</dt><dd>{duration(awake)}</dd></div><div><dt>Tracked</dt><dd>{duration(tracked)}</dd></div><div><dt>Unknown</dt><dd>{duration(unknown)}</dd></div></dl>
        <p>{duration(sleep)} observed sleep</p>
        {tracked > 0 && <p>{duration(purposeful)} marked purposeful · {duration(unclassified)} unclassified</p>}
        {review.sessions.length === 0 && <p>No waking sessions were logged this week.</p>}
        {secondsByCategory.size > 0 && <dl className="category-totals">{Object.entries(categories).filter(([key]) => secondsByCategory.has(key)).map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{duration(secondsByCategory.get(key) ?? 0)}</dd></div>)}</dl>}
      </section>
      <section className="panel"><h2>Plans and outcomes</h2>
        {review.sessions.length === 0 && <p>No plans were recorded this week.</p>}
        {review.sessions.map(session => <article className="item-card" key={session.id}>
          <h3><Link className="text-link" href={`/timeline?session=${session.id}`}>{localDate(session.wake_at)}</Link></h3>
          <p>Initial · {planSummary(initialPlans.get(session.id))}</p>
          {latestPlans.get(session.id)?.period === 'remaining' && <p>Remaining · {planSummary(latestPlans.get(session.id))}</p>}
          {objectives.has(session.id) && <ul className="usage-list">{objectives.get(session.id)?.map(item => <li key={item.slot}>{item.title} · {item.status}</li>)}</ul>}
        </article>)}
      </section>
      <section className="panel"><h2>Accepted deliverables</h2>
        {review.accepted.length ? review.accepted.map(task => <article className="item-card" key={task.id}><h3>{task.title}</h3><p>{task.evidence}</p></article>)
          : <p>No deliverables accepted this week.</p>}
      </section>
    </div>
  </>;
}

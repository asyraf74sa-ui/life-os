'use client';

import { useActionState, useState } from 'react';
import { modes, type Plan, type Project } from '@/lib/planning';
import { savePlan } from './plan-actions';

export function PlanPanel({ plan, session, request, projects }: { plan: Plan; session: string; request: string; projects: Pick<Project, 'id' | 'title'>[] }) {
  const [result, action, pending] = useActionState(savePlan, null);
  const [available, setAvailable] = useState(String(plan.latest?.available_minutes ?? ''));
  const latest = plan.latest;
  if (!latest) return null;
  const suggested = available && Number(available) > 0 ? Math.round(Number(available) * .65) : null;
  const essential = plan.objectives.find(objective => objective.slot === 1 && objective.status !== 'parked');

  return <section className="panel plan-panel" aria-labelledby="plan-heading">
    <div className="section-top"><h2 id="plan-heading">Plan</h2><span className="mode-label">{latest.mode} · {modes[latest.mode]}</span></div>
    {essential && <p>{essential.status === 'completed' ? 'Completed · ' : 'Essential · '}{essential.title}</p>}
    {latest.period === 'remaining' && <p>Remaining plan from {new Intl.DateTimeFormat('en-MY', { timeZone: 'Asia/Kuala_Lumpur', hour: '2-digit', minute: '2-digit' }).format(new Date(latest.effective_at))}.</p>}
    <details><summary>Adjust plan and objectives</summary>
      <form action={action} className="fields nested-form">
        <input type="hidden" name="session" value={session} /><input type="hidden" name="sequence" value={latest.sequence} />
        <input type="hidden" name="request" value={request} />
        <label>Mode<select name="mode" defaultValue={latest.mode}>{Object.entries(modes).map(([code, name]) => <option key={code} value={code}>{code} · {name}</option>)}</select></label>
        <div className="time-fields">
          <label>Available awake minutes<input name="available" type="number" min="0" max="2880" value={available} onChange={event => setAvailable(event.target.value)} /></label>
          <label>Committed minutes<input name="committed" type="number" min="0" max="2880" defaultValue={latest.committed_minutes ?? undefined} placeholder={suggested ? `Suggested ${suggested}` : undefined} /></label>
          <label>Purposeful work minutes<input name="purposeful" type="number" min="0" max="2880" defaultValue={latest.purposeful_minutes ?? undefined} /></label>
          <label>Reason for adjustment<input name="reason" maxLength={240} defaultValue={latest.reason ?? undefined} /></label>
        </div>
        {[1, 2, 3].map(slot => {
          const objective = plan.objectives.find(item => item.slot === slot);
          const completed = objective?.status === 'completed';
          const title = slot === 1 ? 'Essential objective' : `Optional objective ${slot - 1}`;
          return <fieldset key={slot} disabled={completed || pending}><legend>{title}</legend>
            {completed ? <p>{objective.title} · Completed</p> : <div className="fields">
              <label>Objective<input name={`objective-${slot}`} maxLength={240} defaultValue={objective?.title} /></label>
              <div className="time-fields"><label>Status<select name={`status-${slot}`} defaultValue={objective?.status ?? 'active'}><option value="active">Active</option><option value="completed">Completed</option><option value="parked">Parked</option></select></label>
                {projects.length > 0 && <label>Project<select name={`project-${slot}`} defaultValue={objective?.project_id ?? ''}><option value="">None</option>{projects.map(project => <option key={project.id} value={project.id}>{project.title}</option>)}</select></label>}</div>
            </div>}
          </fieldset>;
        })}
        <p>For a reset, enter the time remaining and park any unfinished objectives you want to set aside.</p>
        <div className="button-row"><button className="primary" name="action" value="save" disabled={pending}>Save plan</button><button name="action" value="reset" disabled={pending}>Reset from now</button></div>
      </form>
    </details>
    {result?.error && <p className="error" role="alert">{result.error}</p>}
    {result?.success && <p role="status">{result.success}</p>}
  </section>;
}

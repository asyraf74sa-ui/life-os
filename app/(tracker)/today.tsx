'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { categories, isCategory, type TrackingInput, type TrackerSnapshot } from '@/lib/tracker';
import { duration, localDate, localTime, stopwatch, timeline } from '@/lib/time';
import { useTracker } from './use-tracker';
import { ActivityFields, activityMetadata, type ActivityLinks } from './activity-fields';

function Timer({ asOf, start }: { asOf: string; start: string }) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const since = performance.now();
    const timer = window.setInterval(() => setElapsed(performance.now() - since), 250);
    return () => clearInterval(timer);
  }, []);
  return <div className="timer" aria-label="Elapsed time">{stopwatch((Date.parse(asOf) + elapsed - Date.parse(start)) / 1000)}</div>;
}

export function Today({ initial, links }: { initial: TrackerSnapshot; links: ActivityLinks }) {
  const router = useRouter();
  const tracker = useTracker(initial);
  const { state } = tracker;
  const [label, setLabel] = useState('');
  const [closeChoice, setCloseChoice] = useState<'end' | 'sleep' | null>(null);
  const active = state.active_session;
  const entry = state.open_entry;
  const totals = state.session ? timeline(state.session, state.activities, state.as_of) : null;
  const disabled = tracker.saving || tracker.unconfirmed;

  async function save(input: TrackingInput) {
    if (await tracker.save(input)) {
      setLabel('');
      setCloseChoice(null);
      if (['wake', 'end', 'sleep'].includes(input.operation)) router.refresh();
    }
  }

  async function activity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const category = fields.get('category');
    if (isCategory(category) && await tracker.save({ operation: entry ? 'switch' : 'start', category, label, metadata: activityMetadata(fields) })) {
      setLabel('');
      form.reset();
    }
  }

  return <>
    <div className="page-title"><h1>Today</h1><p>{localDate(state.as_of)} <span className="dot-separator">·</span> Kuala Lumpur</p></div>
    <div className="today-grid">
      <section className="panel focus-panel" aria-labelledby="timer-heading">
        <div className="panel-heading"><span className={`status-dot ${entry ? 'running' : ''}`} /><h2 id="timer-heading">{entry?.kind === 'sleep' ? 'Sleep in progress' : entry ? 'Tracking now' : 'Activity timer'}</h2></div>
        {entry && <>
          <p className="current-label">{entry.label || (entry.category ? categories[entry.category] : 'Observed sleep')}</p>
          <Timer key={`${entry.id}/${state.as_of}`} asOf={state.as_of} start={entry.started_at} />
          <p className="muted">Started {localTime(entry.started_at)} · {localDate(entry.started_at)}</p>
        </>}
        {!active && <>
          {!entry && <p className="empty-state">Start a waking session whenever your day begins.</p>}
          <button className="primary main-action" type="button" disabled={disabled} onClick={() => void save({ operation: 'wake' })}>I’m awake</button>
        </>}
        {active && <>
          <form className="fields activity-form" onSubmit={activity}>
            <label>Category<select name="category" required defaultValue="" disabled={disabled}><option value="" disabled>Choose a category</option>
              {Object.entries(categories).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
            </select></label>
            <label>Activity <span className="muted">(optional)</span><input value={label} onChange={event => setLabel(event.target.value)} maxLength={120} placeholder="What are you doing?" disabled={disabled} /></label>
            <ActivityFields links={links} disabled={disabled} />
            <div className="button-row">
              <button className="primary" type="submit" disabled={disabled}>{entry ? 'Switch activity' : 'Start activity'}</button>
              {entry && <button type="button" disabled={disabled} onClick={() => void save({ operation: 'stop' })}>Stop</button>}
            </div>
          </form>
          <div className="session-controls">
            {closeChoice ? <>
              <p>{closeChoice === 'sleep' ? 'Close this waking session and start an observed sleep record?' : 'Close this waking session at the current time?'}</p>
              <div className="button-row"><button type="button" disabled={disabled} onClick={() => void save({ operation: closeChoice })}>{closeChoice === 'sleep' ? 'Confirm sleep' : 'Confirm end'}</button>
                <button type="button" className="quiet" disabled={disabled} onClick={() => setCloseChoice(null)}>Cancel</button></div>
            </> : <div className="button-row"><button className="quiet" type="button" disabled={disabled} onClick={() => setCloseChoice('end')}>End waking session</button>
              <button className="quiet" type="button" disabled={disabled} onClick={() => setCloseChoice('sleep')}>Go to sleep</button></div>}
          </div>
        </>}
        {tracker.saving && <p role="status">Saving…</p>}
        {tracker.message && <p className="error" role="alert">{tracker.message}</p>}
        {tracker.unconfirmed && <button type="button" disabled={tracker.saving} onClick={() => void tracker.retry()}>Retry save</button>}
      </section>
      <section className="panel summary-panel" aria-labelledby="summary-heading">
        <h2 id="summary-heading">Waking session</h2>
        {state.session && totals ? <>
          <p>{localDate(state.session.wake_at)} · {localTime(state.session.wake_at)}{!state.session.ended_at && ' to now'}</p>
          <dl className="totals"><div><dt>Awake</dt><dd>{duration(totals.awake)}</dd></div><div><dt>Tracked</dt><dd>{duration(totals.tracked)}</dd></div><div><dt>Unknown</dt><dd>{duration(totals.unknown)}</dd></div></dl>
          <Link className="text-link" href={`/timeline?session=${state.session.id}`}>Open timeline <span aria-hidden="true">→</span></Link>
        </> : <p>No waking session recorded yet.</p>}
      </section>
    </div>
  </>;
}

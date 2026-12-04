'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { categories, isCategory, type TimeEntry, type TrackerSnapshot, type WakeSession } from '@/lib/tracker';
import { duration, localDate, localInput, localTime, timeline } from '@/lib/time';
import { useTracker } from '../use-tracker';
import { ActivityFields, activityMetadata, type ActivityLinks } from '../activity-fields';

function boundary(start: string | number, end: string | number) {
  const crosses = localDate(start) !== localDate(end);
  return `${localTime(start)} to ${crosses ? `${localDate(end)} ` : ''}${localTime(end)}`;
}

type WindowEditor = { kind: 'wake'; record?: WakeSession } | { kind: 'sleep'; record?: TimeEntry };

function changedDate(form: FormData, name: string, original: string | null | undefined) {
  const value = String(form.get(name) ?? '');
  const seconds = value.length === 16 ? `${value}:00` : value;
  return !value || (original && localInput(original) === seconds) ? undefined : value;
}

export function TimelineView({ initial, sessionId, links }: { initial: TrackerSnapshot; sessionId?: string; links: ActivityLinks }) {
  const tracker = useTracker(initial, sessionId);
  const { state } = tracker;
  const [editor, setEditor] = useState<TimeEntry | 'new' | null>(null);
  const [remove, setRemove] = useState<TimeEntry | null>(null);
  const [windowEditor, setWindowEditor] = useState<WindowEditor | null>(null);
  const windowForm = useRef<HTMLFormElement>(null);
  useEffect(() => { if (windowEditor) windowForm.current?.focus(); }, [windowEditor]);
  const session = state.session;
  const totals = session ? timeline(session, state.activities, state.as_of) : null;
  const disabled = tracker.saving || tracker.unconfirmed;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session || !editor) return;
    const form = new FormData(event.currentTarget);
    const category = form.get('category');
    if (!isCategory(category)) return;
    if (await tracker.save({
      operation: editor === 'new' ? 'add' : 'edit', targetSession: session.id,
      targetEntry: editor === 'new' ? undefined : editor.id, category,
      label: String(form.get('label') ?? ''),
      startedAt: changedDate(form, 'start', editor === 'new' ? null : editor.started_at),
      endedAt: changedDate(form, 'end', editor === 'new' ? null : editor.ended_at),
      metadata: activityMetadata(form),
    })) setEditor(null);
  }

  async function saveWindow(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!windowEditor) return;
    const form = new FormData(event.currentTarget);
    const target = windowEditor.record?.id;
    const wake = windowEditor.kind === 'wake';
    if (await tracker.save({
      operation: wake ? (target ? 'edit_window' : 'add_window') : (target ? 'edit_sleep' : 'add_sleep'),
      targetSession: wake ? target : undefined, targetEntry: wake ? undefined : target,
      startedAt: changedDate(form, 'window-start', wake ? windowEditor.record?.wake_at : windowEditor.record?.started_at),
      endedAt: changedDate(form, 'window-end', windowEditor.record?.ended_at),
    })) setWindowEditor(null);
  }

  function openWindow(value: WindowEditor) {
    setEditor(null);
    setRemove(null);
    setWindowEditor(value);
  }

  return <>
    <div className="page-title"><h1>Timeline</h1><p>Waking sessions in Kuala Lumpur time</p></div>
    <div className="timeline-grid">
      <section className="panel" aria-labelledby="awake-heading">
        <div className="section-top"><h2 id="awake-heading">{session ? localDate(session.wake_at) : 'Waking activity'}</h2>
          {session && <button type="button" disabled={disabled} onClick={() => { setWindowEditor(null); setRemove(null); setEditor('new'); }}>Add activity</button>}</div>
        {tracker.saving && <p role="status">Saving…</p>}
        {tracker.message && <p className="error" role="alert">{tracker.message}</p>}
        {tracker.unconfirmed && <button type="button" disabled={tracker.saving} onClick={async () => {
          if (await tracker.retry()) { setEditor(null); setRemove(null); setWindowEditor(null); }
        }}>Retry save</button>}
        {windowEditor && <form className="fields edit-form" key={`${windowEditor.kind}/${windowEditor.record?.id ?? 'new'}`} onSubmit={saveWindow} tabIndex={-1} ref={windowForm}>
          <h3>{windowEditor.record ? 'Edit' : 'Add'} {windowEditor.kind === 'wake' ? 'waking session' : 'observed sleep'}</h3>
          <div className="time-fields"><label>Start<input name="window-start" type="datetime-local" step="1" required disabled={disabled}
            defaultValue={windowEditor.record ? localInput(windowEditor.kind === 'wake' ? windowEditor.record.wake_at : windowEditor.record.started_at) : undefined} /></label>
            <label>End<input name="window-end" type="datetime-local" step="1" required={!windowEditor.record || windowEditor.kind === 'sleep' || !!windowEditor.record.ended_at}
              disabled={disabled} defaultValue={windowEditor.record?.ended_at ? localInput(windowEditor.record.ended_at) : undefined} /></label></div>
          <div className="button-row"><button className="primary" disabled={disabled}>Save dates</button>
            <button type="button" className="quiet" disabled={disabled} onClick={() => setWindowEditor(null)}>Cancel</button></div>
        </form>}
        {session && totals ? <>
          <p>{session.ended_at ? boundary(session.wake_at, session.ended_at) : `Awake since ${localTime(session.wake_at)}`}</p>
          <button type="button" className="quiet" disabled={disabled} onClick={() => openWindow({ kind: 'wake', record: session })}>Edit waking dates</button>
          <dl className="totals"><div><dt>Awake</dt><dd>{duration(totals.awake)}</dd></div><div><dt>Tracked</dt><dd>{duration(totals.tracked)}</dd></div><div><dt>Unknown</dt><dd>{duration(totals.unknown)}</dd></div></dl>
          {editor && <form className="fields edit-form" onSubmit={save} key={editor === 'new' ? 'new' : editor.id}>
            <h3>{editor === 'new' ? 'Add activity' : 'Edit activity'}</h3>
            <div className="time-fields"><label>Start<input name="start" type="datetime-local" step="1" required defaultValue={localInput(editor === 'new' ? session.wake_at : editor.started_at)} disabled={disabled} /></label>
              <label>End<input name="end" type="datetime-local" step="1" required defaultValue={editor !== 'new' && editor.ended_at ? localInput(editor.ended_at) : undefined} disabled={disabled} /></label></div>
            <label>Category<select name="category" defaultValue={editor !== 'new' ? editor.category ?? '' : ''} required disabled={disabled}><option value="" disabled>Choose a category</option>
              {Object.entries(categories).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
            </select></label>
            <label>Activity <span className="muted">(optional)</span><input name="label" defaultValue={editor !== 'new' ? editor.label ?? '' : ''} maxLength={120} disabled={disabled} /></label>
            <ActivityFields links={links} entry={editor === 'new' ? undefined : editor} disabled={disabled} />
            <div className="button-row"><button className="primary" type="submit" disabled={disabled}>Save activity</button>
              <button type="button" className="quiet" disabled={disabled} onClick={() => setEditor(null)}>Cancel</button></div>
          </form>}
          <ol className="time-list">{totals.rows.map(row => <li className={row.entry ? '' : 'unknown-row'} key={row.entry?.id ?? `gap-${row.start}`}>
            <div><h3>{row.entry?.label || (row.entry?.category ? categories[row.entry.category] : 'Unknown time')}</h3>
              <p>{boundary(row.start, row.end)} · {duration((row.end - row.start) / 1000)}{row.entry && !row.entry.ended_at ? ' · Running' : ''}</p></div>
            {row.entry?.ended_at && <div className="button-row">
              <button type="button" className="quiet" disabled={disabled} onClick={() => { setWindowEditor(null); setRemove(null); setEditor(row.entry); }}>Edit</button>
              <button type="button" className="quiet" disabled={disabled} onClick={() => { setWindowEditor(null); setEditor(null); setRemove(row.entry); }}>Remove</button></div>}
            {remove && remove.id === row.entry?.id && <div className="remove-confirm"><p>Remove this activity from the timeline and keep its correction history?</p><div className="button-row">
              <button type="button" disabled={disabled} onClick={async () => { if (await tracker.save({ operation: 'void', targetSession: session.id, targetEntry: remove.id })) setRemove(null); }}>Confirm removal</button>
              <button type="button" className="quiet" disabled={disabled} onClick={() => setRemove(null)}>Cancel</button></div></div>}
          </li>)}</ol>
          {!totals.rows.length && <p>No elapsed time to display yet.</p>}
        </> : <p>No waking sessions yet.</p>}
      </section>
      <aside className="side-stack">
        <section className="panel"><h2>Recent sessions</h2>
          <button type="button" disabled={disabled} onClick={() => openWindow({ kind: 'wake' })}>Add past waking session</button>
          {state.sessions.length ? <ul className="session-list">{state.sessions.map(item => <li key={item.id}><Link prefetch={false} href={`/timeline?session=${item.id}`} aria-current={session?.id === item.id ? 'page' : undefined}>
            {localDate(item.wake_at)} <span>{localTime(item.wake_at)}</span></Link></li>)}</ul> : <p>Start a waking session from Today.</p>}
        </section>
        <section className="panel"><h2>Observed sleep</h2>
          <button type="button" disabled={disabled} onClick={() => openWindow({ kind: 'sleep' })}>Add past sleep</button>
          {state.sleep.length ? <ul className="sleep-list">{state.sleep.map(item => <li key={item.id}>
            <strong>{localDate(item.started_at)}</strong><p>{item.ended_at ? `${boundary(item.started_at, item.ended_at)} · ${duration((Date.parse(item.ended_at) - Date.parse(item.started_at)) / 1000)}` : `Since ${localTime(item.started_at)}`}</p>
            {item.ended_at && <div className="button-row"><button type="button" className="quiet" disabled={disabled} onClick={() => openWindow({ kind: 'sleep', record: item })}>Edit sleep</button>
              <button type="button" className="quiet" disabled={disabled} onClick={() => { setWindowEditor(null); setEditor(null); setRemove(item); }}>Remove sleep</button></div>}
            {remove?.id === item.id && <div className="remove-confirm"><p>Remove this sleep record and keep its correction history?</p><div className="button-row">
              <button type="button" disabled={disabled} onClick={async () => { if (await tracker.save({ operation: 'void_sleep', targetEntry: item.id })) setRemove(null); }}>Confirm removal</button>
              <button type="button" className="quiet" disabled={disabled} onClick={() => setRemove(null)}>Cancel</button></div></div>}
          </li>)}</ul> : <p>No sleep recorded yet.</p>}
        </section>
      </aside>
    </div>
  </>;
}

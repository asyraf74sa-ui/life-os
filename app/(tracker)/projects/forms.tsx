'use client';

import { useActionState, useState } from 'react';
import { categories } from '@/lib/tracker';
import { executionTypes, projectStatuses, taskStatuses, taskTransitions, type AiRun, type DelegatedTask, type Project } from '@/lib/planning';
import type { FormResult } from '@/lib/form';
import { changeTask, createTask, recordRun, saveProject } from './actions';

function Feedback({ result }: { result: FormResult }) {
  if (result?.error) return <p className="error" role="alert">{result.error}</p>;
  return result?.success ? <p role="status">{result.success}</p> : null;
}

export function ProjectForm({ project }: { project?: Project }) {
  const [result, action, pending] = useActionState(saveProject, null);
  return <form action={action} className="fields nested-form">
    {project && <input name="id" type="hidden" value={project.id} />}
    <label>Project name<input name="title" defaultValue={project?.title} maxLength={120} required /></label>
    <div className="time-fields"><label>Category<select name="category" defaultValue={project?.category ?? ''} required>
      <option value="" disabled>Choose a category</option>{Object.entries(categories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select></label><label>Status<select name="status" defaultValue={project?.status ?? 'backlog'}>{projectStatuses.map(status => <option key={status} value={status}>{status}</option>)}</select></label></div>
    <label>Next action<input name="next" defaultValue={project?.next_action ?? ''} maxLength={500} /></label>
    <div className="button-row"><button className="primary" disabled={pending}>{project ? 'Save project' : 'Add project'}</button>
      {project && <button type="submit" name="command" value="archive" disabled={pending}>Archive</button>}</div>
    <Feedback result={result} />
  </form>;
}

export function TaskForm({ projects }: { projects: Project[] }) {
  const [result, action, pending] = useActionState(createTask, null);
  return <form action={action} className="fields nested-form">
    <label>Task title<input name="title" maxLength={120} required /></label>
    <div className="time-fields"><label>Execution<select name="execution" defaultValue="ai_delegated">{Object.entries(executionTypes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label>Project<select name="project"><option value="">None</option>{projects.map(project => <option key={project.id} value={project.id}>{project.title}</option>)}</select></label></div>
    <label>Scope<textarea name="scope" maxLength={2500} required /></label>
    <label>Expected output<textarea name="output" maxLength={2500} required /></label>
    <label>Acceptance checks<textarea name="acceptance" maxLength={2500} required /></label>
    <label>Constraints and risk<textarea name="constraints" maxLength={2500} /></label>
    <label>Human fallback<input name="fallback" maxLength={500} /></label>
    <button className="primary" disabled={pending}>Queue task</button><Feedback result={result} />
  </form>;
}

function UpdateTask({ task }: { task: DelegatedTask }) {
  const [result, action, pending] = useActionState(changeTask, null);
  return <form action={action} className="fields nested-form">
    <input type="hidden" name="id" value={task.id} /><input type="hidden" name="expected" value={task.status} />
    <label>Task status<select name="status" defaultValue={task.status}>{[task.status, ...taskTransitions[task.status]].map(value => <option key={value} value={value}>{taskStatuses[value]}</option>)}</select></label>
    <label>Blocker or next action<input name="next" maxLength={500} defaultValue={task.next_action ?? ''} /></label>
    <label>Human fallback<input name="fallback" maxLength={500} defaultValue={task.manual_fallback ?? ''} /></label>
    <label>Review evidence<textarea name="evidence" maxLength={2500} defaultValue={task.evidence ?? ''} /></label>
    {task.status === 'awaiting_review' && <label className="check"><input type="checkbox" name="confirmed" />I reviewed the deliverable against the acceptance checks</label>}
    <button className="primary" disabled={pending}>Save task update</button><Feedback result={result} />
  </form>;
}

function UsageForm({ taskId }: { taskId: string }) {
  const [result, action, pending] = useActionState(recordRun, null);
  return <form action={action} className="fields nested-form">
    <input name="task" type="hidden" value={taskId} />
    <div className="time-fields"><label>Surface<input name="surface" maxLength={120} /></label><label>Model<input name="model" maxLength={120} /></label>
      <label>Effort<input name="effort" maxLength={120} /></label><label>Credits<input name="credits" type="number" min="0" step=".0001" /></label>
      <label>AI runtime (seconds)<input name="runtime" type="number" min="0" step="1" /></label>
      <label>Runtime basis<select name="runtime-basis"><option value="">Unknown</option><option value="observed">Observed</option><option value="estimated">Estimated</option></select></label>
      <label>Cost<input name="amount" type="number" min="0" step=".0001" /></label><label>Currency<input name="currency" maxLength={3} placeholder="MYR" /></label>
      <label>Cost basis<select name="cost-basis"><option value="">Unknown</option><option value="estimated">Estimated</option><option value="confirmed">Confirmed charge</option></select></label>
      <label>Run source reference<input name="source" maxLength={500} /></label></div>
    <button disabled={pending}>Record run</button><Feedback result={result} />
  </form>;
}

export function TaskCard({ task, runs }: { task: DelegatedTask; runs: AiRun[] }) {
  const [copyResult, setCopyResult] = useState('');
  const brief = `${task.title}\n\nScope\n${task.scope}\n\nExpected output\n${task.expected_output}\n\nAcceptance checks\n${task.acceptance_checks}${task.constraints_and_risk ? `\n\nConstraints and risk\n${task.constraints_and_risk}` : ''}`;
  return <article className="item-card">
    <div className="section-top"><h3>{task.title}</h3><span className="mode-label">{taskStatuses[task.status]}</span></div>
    {task.next_action && <p>{task.next_action}</p>}{task.status === 'blocked' && task.manual_fallback && <p>Human fallback · {task.manual_fallback}</p>}
    {task.evidence && <p>Review evidence · {task.evidence}</p>}
    <details><summary>Task brief</summary><div className="nested-form fields"><textarea aria-label="Task brief" readOnly value={brief} rows={7} />
      <button type="button" onClick={async () => {
        try { await navigator.clipboard.writeText(brief); setCopyResult('Task brief copied.'); }
        catch { setCopyResult('Select and copy the task brief above.'); }
      }}>Copy brief</button>{copyResult && <p role="status">{copyResult}</p>}</div></details>
    {taskTransitions[task.status].length > 0 && <details><summary>Update task</summary><UpdateTask key={task.status} task={task} /></details>}
    <details><summary>Manual AI usage {runs.length ? `(${runs.length})` : ''}</summary>
      {runs.length > 0 && <ul className="usage-list">{runs.map(run => <li key={run.id}>
        {[run.surface, run.model, run.effort, run.runtime_seconds !== null ? `${run.runtime_seconds}s ${run.runtime_provenance}` : null,
          run.credits !== null ? `${run.credits} credits` : null, run.amount !== null ? `${run.currency} ${run.amount} ${run.cost_basis}` : null].filter(Boolean).join(' · ') || 'No measurements entered'}
      </li>)}</ul>}<UsageForm taskId={task.id} /></details>
  </article>;
}

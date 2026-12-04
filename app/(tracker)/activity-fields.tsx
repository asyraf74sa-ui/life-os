import { field } from '@/lib/form';
import type { ActivityMetadata, TimeEntry } from '@/lib/tracker';

type LinkOption = { id: string; title: string };
export type ActivityLinks = { projects: LinkOption[]; tasks: LinkOption[] };

export function activityMetadata(form: FormData): ActivityMetadata {
  const purposeful = field(form, 'purposeful');
  const involvement = field(form, 'involvement');
  return {
    project: field(form, 'project') || undefined,
    task: field(form, 'task') || undefined,
    purposeful: purposeful === '' ? undefined : purposeful === 'yes',
    involvement: involvement === 'briefing' || involvement === 'review' || involvement === 'rework' ? involvement : undefined,
  };
}

export function ActivityFields({ links, entry, disabled }: { links: ActivityLinks; entry?: TimeEntry; disabled: boolean }) {
  const projects = entry?.project_id && !links.projects.some(item => item.id === entry.project_id)
    ? [...links.projects, { id: entry.project_id, title: 'Linked project' }] : links.projects;
  const tasks = entry?.delegated_task_id && !links.tasks.some(item => item.id === entry.delegated_task_id)
    ? [...links.tasks, { id: entry.delegated_task_id, title: 'Linked task' }] : links.tasks;
  return <details><summary>Activity details</summary><div className="fields nested-form">
    {projects.length > 0 && <label>Project<select name="project" defaultValue={entry?.project_id ?? ''} disabled={disabled}>
      <option value="">None</option>{projects.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
    </select></label>}
    {tasks.length > 0 && <div className="time-fields"><label>Delegated task<select name="task" defaultValue={entry?.delegated_task_id ?? ''} disabled={disabled}>
      <option value="">None</option>{tasks.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
    </select></label><label>Human involvement<select name="involvement" defaultValue={entry?.ai_involvement ?? ''} disabled={disabled}>
      <option value="">None</option><option value="briefing">Briefing</option><option value="review">Review</option><option value="rework">Rework</option>
    </select></label></div>}
    <label>Purposeful work<select name="purposeful" defaultValue={entry?.purposeful === true ? 'yes' : entry?.purposeful === false ? 'no' : ''} disabled={disabled}>
      <option value="">Unclassified</option><option value="yes">Yes</option><option value="no">No</option>
    </select></label>
  </div></details>;
}

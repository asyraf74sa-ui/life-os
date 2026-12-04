import { redirect } from 'next/navigation';
import { ownerClient } from '@/lib/supabase/server';
import { categories } from '@/lib/tracker';
import type { AiRun, DelegatedTask, Project } from '@/lib/planning';
import { ProjectForm, TaskCard, TaskForm } from './forms';

export default async function ProjectsPage() {
  const owner = await ownerClient();
  if (owner.status !== 'owner') redirect('/sign-in');
  const [projectList, taskList, usageList] = await Promise.all([
    owner.client.from('projects').select('id,title,category,status,next_action,archived_at,created_at')
      .is('archived_at', null).order('created_at', { ascending: false })
      .overrideTypes<Project[], { merge: false }>(),
    owner.client.from('delegated_tasks').select('id,project_id,title,execution_type,scope,expected_output,acceptance_checks,constraints_and_risk,status,next_action,manual_fallback,evidence,accepted_at,created_at')
      .order('created_at', { ascending: false })
      .overrideTypes<DelegatedTask[], { merge: false }>(),
    owner.client.from('ai_runs').select('id,task_id,surface,model,effort,runtime_seconds,runtime_provenance,credits,amount,currency,cost_basis,source_reference,observed_at')
      .order('observed_at', { ascending: false })
      .overrideTypes<AiRun[], { merge: false }>(),
  ]);
  if (projectList.error || taskList.error || usageList.error) return <p role="alert">Projects could not load. Refresh to try again.</p>;
  const projects = projectList.data ?? [];
  const tasks = taskList.data ?? [];
  const awaiting = tasks.filter(task => task.status === 'awaiting_review');
  const queue = tasks.filter(task => !['awaiting_review', 'accepted', 'cancelled'].includes(task.status));
  const history = tasks.filter(task => task.status === 'accepted' || task.status === 'cancelled');
  const groups = [['Awaiting review', awaiting], ['Queue', queue], ['History', history]] as const;

  return <>
    <div className="page-title"><h1>Projects</h1><p>Capture what’s next and track delegated work.</p></div>
    <div className="timeline-grid">
      <section className="panel"><h2>Projects</h2><details><summary>New project</summary><ProjectForm /></details>
        {!projects.length && <p>No projects yet.</p>}
        {projects.map(project => <article key={project.id} className="item-card">
          <div className="section-top"><h3>{project.title}</h3><span className="mode-label">{project.status}</span></div>
          <p>{categories[project.category]}{project.next_action ? ` · ${project.next_action}` : ''}</p>
          <details><summary>Edit project</summary><ProjectForm project={project} /></details>
        </article>)}
      </section>
      <section className="panel"><h2>Delegation</h2><details><summary>Queue a task</summary><TaskForm projects={projects} /></details>
        {!tasks.length && <p>No delegated tasks yet.</p>}
        {groups.map(([title, group]) => group.length > 0 && <section key={title} className="side-stack"><h3>{title}</h3>
          {group.map(task => <TaskCard key={task.id} task={task} runs={(usageList.data ?? []).filter(run => run.task_id === task.id)} />)}
        </section>)}
      </section>
    </div>
  </>;
}

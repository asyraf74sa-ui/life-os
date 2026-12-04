import { ownerClient } from './server';

export async function activityLinks() {
  const owner = await ownerClient();
  if (owner.status !== 'owner') return { projects: [], tasks: [] };
  const [projects, tasks] = await Promise.all([
    owner.client.from('projects').select('id,title').is('archived_at', null).order('title'),
    owner.client.from('delegated_tasks').select('id,title').order('created_at', { ascending: false }).limit(100),
  ]);
  return { projects: projects.data ?? [], tasks: tasks.data ?? [] };
}

'use server';

import { revalidatePath } from 'next/cache';
import { field, optionalNumber, type FormResult } from '@/lib/form';
import { executionTypes, projectStatuses, taskStatuses, type DelegatedTask, type TaskStatus } from '@/lib/planning';
import { isCategory, uuidPattern } from '@/lib/tracker';
import { ownerClient } from '@/lib/supabase/server';

const accessError = { error: 'Sign in as the LIFE OS owner to save changes.' };

export async function saveProject(_previous: FormResult, form: FormData): Promise<FormResult> {
  const owner = await ownerClient();
  if (owner.status !== 'owner') return accessError;
  const id = field(form, 'id');
  const title = field(form, 'title');
  const category = field(form, 'category');
  const status = projectStatuses.find(value => value === field(form, 'status'));
  const nextAction = field(form, 'next');
  if (!title || title.length > 120 || !isCategory(category) || !status || nextAction.length > 500 || (id && !uuidPattern.test(id))) {
    return { error: 'Check the project title, category and status.' };
  }
  const input = { title, category, status, next_action: nextAction || null };
  const archive = field(form, 'command') === 'archive';
  const result = id ? await owner.client.from('projects').update(archive ? { archived_at: new Date().toISOString() } : input)
    .eq('id', id).is('archived_at', null).select('id').maybeSingle()
    : await owner.client.from('projects').insert(input).select('id').single();
  if (result.error || !result.data) return { error: 'The project could not be saved. Refresh the list and try again.' };
  revalidatePath('/projects');
  return { success: archive ? 'Project archived.' : 'Project saved.' };
}

export async function createTask(_previous: FormResult, form: FormData): Promise<FormResult> {
  const owner = await ownerClient();
  if (owner.status !== 'owner') return accessError;
  const title = field(form, 'title');
  const execution = field(form, 'execution');
  const projectId = field(form, 'project');
  const scope = field(form, 'scope');
  const output = field(form, 'output');
  const acceptance = field(form, 'acceptance');
  const constraints = field(form, 'constraints');
  const fallback = field(form, 'fallback');
  if (!title || title.length > 120 || !Object.hasOwn(executionTypes, execution) || (projectId && !uuidPattern.test(projectId))
    || [scope, output, acceptance].some(text => !text || text.length > 2500) || constraints.length > 2500 || fallback.length > 500) {
    return { error: 'Add a task title, scope, deliverable and acceptance checks.' };
  }
  const { error } = await owner.client.from('delegated_tasks').insert({
    title, execution_type: execution as DelegatedTask['execution_type'], project_id: projectId || null,
    scope, expected_output: output, acceptance_checks: acceptance, constraints_and_risk: constraints || null,
    manual_fallback: fallback || null, next_action: null,
  });
  if (error) return { error: 'The task could not be added. Check the project and try again.' };
  revalidatePath('/projects');
  return { success: 'Task added to the queue.' };
}

export async function changeTask(_previous: FormResult, form: FormData): Promise<FormResult> {
  const owner = await ownerClient();
  if (owner.status !== 'owner') return accessError;
  const id = field(form, 'id');
  const expected = field(form, 'expected');
  const status = field(form, 'status');
  const next = field(form, 'next');
  const fallback = field(form, 'fallback');
  const evidence = field(form, 'evidence');
  if (!uuidPattern.test(id) || !Object.hasOwn(taskStatuses, expected) || !Object.hasOwn(taskStatuses, status)
    || next.length > 500 || fallback.length > 500 || evidence.length > 2500) return { error: 'Check the task details.' };
  if (status === 'blocked' && !next) return { error: 'Add the blocker or next action.' };
  if (status === 'accepted' && (!evidence || field(form, 'confirmed') !== 'on')) return { error: 'Add the review evidence and confirm acceptance.' };
  const { data, error } = await owner.client.from('delegated_tasks').update({
    status: status as TaskStatus, next_action: next || null, manual_fallback: fallback || null, evidence: evidence || null,
  }).eq('id', id).eq('status', expected as TaskStatus).select('id').maybeSingle();
  if (error || !data) return { error: 'The task state changed or that transition is unavailable. Refresh and try again.' };
  revalidatePath('/projects');
  return { success: 'Task updated.' };
}

export async function recordRun(_previous: FormResult, form: FormData): Promise<FormResult> {
  const owner = await ownerClient();
  if (owner.status !== 'owner') return accessError;
  const task = field(form, 'task');
  const runtime = optionalNumber(form, 'runtime', 2147483647);
  const credits = optionalNumber(form, 'credits', 999999999999, true);
  const amount = optionalNumber(form, 'amount', 999999999999, true);
  const runtimeBasis = field(form, 'runtime-basis');
  const costBasis = field(form, 'cost-basis');
  const currency = field(form, 'currency').toUpperCase();
  const surface = field(form, 'surface');
  const model = field(form, 'model');
  const effort = field(form, 'effort');
  const source = field(form, 'source');
  if (!surface && !model && !effort && !source && [runtime, credits, amount].every(value => value === null)) {
    return { error: 'Enter at least one observed run detail or source reference.' };
  }
  if (!uuidPattern.test(task) || [runtime, credits, amount].some(Number.isNaN)
    || (runtime !== null && runtimeBasis !== 'observed' && runtimeBasis !== 'estimated')
    || (amount !== null && (!/^[A-Z]{3}$/.test(currency) || (costBasis !== 'confirmed' && costBasis !== 'estimated')))
    || [surface, model, effort].some(value => value.length > 120) || source.length > 500) {
    return { error: 'Check runtime provenance and any cost currency and basis.' };
  }
  const { error } = await owner.client.from('ai_runs').insert({
    task_id: task, surface: surface || null, model: model || null, effort: effort || null, runtime_seconds: runtime,
    runtime_provenance: runtime === null ? null : runtimeBasis as 'observed' | 'estimated', credits, amount,
    currency: amount === null ? null : currency, cost_basis: amount === null ? null : costBasis as 'estimated' | 'confirmed',
    source_reference: source || null,
  });
  if (error?.code === '23505') return { error: 'This source reference has already been recorded.' };
  if (error) return { error: 'The manual AI run could not be saved.' };
  revalidatePath('/projects');
  return { success: 'Manual AI run recorded.' };
}

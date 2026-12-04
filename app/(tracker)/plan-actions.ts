'use server';

import { revalidatePath } from 'next/cache';
import { field, optionalNumber, type FormResult } from '@/lib/form';
import { modes } from '@/lib/planning';
import { uuidPattern } from '@/lib/tracker';
import { ownerClient } from '@/lib/supabase/server';
import type { Database } from '@/lib/supabase/database.types';

export async function savePlan(_previous: FormResult, form: FormData): Promise<FormResult> {
  const owner = await ownerClient();
  if (owner.status !== 'owner') return { error: 'Sign in as the LIFE OS owner to save a plan.' };
  const session = field(form, 'session');
  const sequence = optionalNumber(form, 'sequence', 2147483646);
  const mode = field(form, 'mode');
  const reset = field(form, 'action') === 'reset';
  const available = optionalNumber(form, 'available', 2880);
  const committed = optionalNumber(form, 'committed', 2880);
  const purposeful = optionalNumber(form, 'purposeful', 2880);
  const reason = field(form, 'reason');
  if (!uuidPattern.test(session) || sequence === null || !Number.isInteger(sequence) || sequence < 1 || !Object.hasOwn(modes, mode)
    || [available, committed, purposeful].some(Number.isNaN) || reason.length > 240
    || (committed !== null && (available === null || committed > available))
    || (purposeful !== null && (committed === null || purposeful > committed))) {
    return { error: 'Check the mode and budget. Committed minutes fit within available time, and purposeful minutes fit within committed time.' };
  }

  const objectives = [1, 2, 3].flatMap(slot => {
    const title = field(form, `objective-${slot}`);
    const status = field(form, `status-${slot}`);
    return title ? [{ slot, title, status, project_id: field(form, `project-${slot}`) || null }] : [];
  });
  if (objectives.some(objective => objective.title.length > 240 || !['active', 'completed', 'parked'].includes(objective.status)
    || (objective.project_id && !uuidPattern.test(objective.project_id)))) return { error: 'Check the objective details.' };

  const submittedId = field(form, 'request');
  if (!uuidPattern.test(submittedId)) return { error: 'Reload this plan before saving.' };
  // Type generation cannot infer that these SQL function arguments accept explicit nulls.
  const args = {
    p_request_id: submittedId, p_session: session, p_sequence: sequence, p_mode: mode, p_reset: reset,
    p_available: available, p_committed: committed, p_purposeful: purposeful,
    p_reason: reason || null, p_objectives: objectives,
  } as Database['public']['Functions']['save_plan']['Args'];
  const { error } = await owner.client.rpc('save_plan', args);
  if (error?.code === '40001') return { error: 'The plan changed elsewhere. Refresh and review the latest plan.' };
  if (error) return { error: 'The plan could not be saved. Check the waking session and objective details.' };
  revalidatePath('/');
  revalidatePath('/review');
  return { success: reset ? 'Remaining plan saved.' : 'Plan saved.' };
}

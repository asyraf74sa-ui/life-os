import { NextResponse } from 'next/server';
import { isCategory, uuidPattern, type Operation } from '@/lib/tracker';
import { parseLocalInput } from '@/lib/time';
import { ownerClient } from '@/lib/supabase/server';
import { readSnapshot } from '@/lib/supabase/snapshot';

const operations = new Set<Operation>(['wake', 'start', 'switch', 'stop', 'end', 'sleep', 'add', 'edit', 'void',
  'add_window', 'edit_window', 'add_sleep', 'edit_sleep', 'void_sleep']);
const privateHeaders = { 'Cache-Control': 'private, no-store' };
const statuses = { setup: 503, unavailable: 503, signed_out: 401, forbidden: 403 };
const messages = {
  setup: 'LIFE OS is awaiting its database connection.',
  unavailable: 'The tracker could not connect to the database. Try again shortly.',
  signed_out: 'Sign in again to open the tracker.',
  forbidden: 'This account is not enrolled for LIFE OS.',
};

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: privateHeaders });
}

function isOptionalUuid(value: unknown): value is string | undefined {
  return value === undefined || (typeof value === 'string' && uuidPattern.test(value));
}

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get('session') ?? undefined;
  if (!isOptionalUuid(id)) return reply({ error: 'Invalid waking session.' }, 400);
  const result = await readSnapshot(id);
  if (result.status !== 'ready') return reply({ error: messages[result.status] }, statuses[result.status]);
  return reply(result.snapshot);
}

export async function POST(request: Request) {
  const origin = request.headers.get('Origin');
  const fetchSite = request.headers.get('Sec-Fetch-Site');
  const sameOrigin = fetchSite === 'same-origin' || (!fetchSite && (!origin || origin === new URL(request.url).origin));
  if (!sameOrigin) {
    return reply({ error: 'Submit changes from the LIFE OS page.' }, 403);
  }
  if (request.headers.get('Content-Type')?.split(';')[0]?.toLowerCase() !== 'application/json') {
    return reply({ error: 'Invalid request format.' }, 415);
  }
  const owner = await ownerClient();
  if (owner.status !== 'owner') return reply({ error: messages[owner.status] }, statuses[owner.status]);

  const input = await request.json().catch(() => null);
  if (!input || typeof input !== 'object' || !operations.has(input.operation)
    || typeof input.requestId !== 'string' || !uuidPattern.test(input.requestId)
    || !Number.isSafeInteger(input.revision) || input.revision < 0
    || !isOptionalUuid(input.expectedSession ?? undefined) || !isOptionalUuid(input.expectedEntry ?? undefined)
    || !isOptionalUuid(input.targetSession) || !isOptionalUuid(input.targetEntry)
    || (input.category !== undefined && !isCategory(input.category))
    || (input.label !== undefined && (typeof input.label !== 'string' || input.label.length > 120))) {
    return reply({ error: 'Check your inputs and try again.' }, 400);
  }

  const start = input.startedAt === undefined ? undefined : parseLocalInput(input.startedAt);
  const end = input.endedAt === undefined ? undefined : parseLocalInput(input.endedAt);
  if (start === null || end === null) return reply({ error: 'Enter valid Kuala Lumpur dates and times.' }, 400);
  const metadata = input.metadata;
  if (metadata !== undefined && (!metadata || typeof metadata !== 'object'
    || !isOptionalUuid(metadata.project) || !isOptionalUuid(metadata.task)
    || (metadata.purposeful !== undefined && typeof metadata.purposeful !== 'boolean')
    || (metadata.involvement !== undefined && (!metadata.task || !['briefing', 'review', 'rework'].includes(metadata.involvement))))) {
    return reply({ error: 'Check the activity links. AI involvement requires a delegated task.' }, 400);
  }

  const { error } = await owner.client.rpc('change_tracker', {
    p_request_id: input.requestId, p_expected_revision: input.revision, p_operation: input.operation,
    p_expected_session: input.expectedSession ?? null, p_expected_entry: input.expectedEntry ?? null,
    p_category: input.category, p_label: input.label, p_target_session: input.targetSession,
    p_target_entry: input.targetEntry, p_started_at: start, p_ended_at: end,
    p_project: metadata?.project, p_task: metadata?.task, p_purposeful: metadata?.purposeful,
    p_ai_involvement: metadata?.involvement, p_apply_metadata: metadata !== undefined,
  });
  if (!error) return reply({ saved: true });
  if (error.code === '42501') return reply({ error: messages.forbidden }, 403);
  if (error.code === '40001') return reply({ error: 'The tracker changed. Review the refreshed state before trying again.' }, 409);
  if (error.message === 'wake_window_excludes_activity') return reply({ error: 'An activity falls outside the proposed waking session. Correct that activity first.' }, 422);
  if (error.code === '23P01') return reply({ error: 'This time overlaps an existing record. Check the timeline and choose a free interval.' }, 422);
  if (error.code === '23514') return reply({ error: 'The end must be after the start. Try again once time has elapsed.' }, 422);
  if (error.code === '22023') return reply({ error: 'The action does not fit the current waking session. Check the dates or timer and try again.' }, 422);
  if (error.code === '23505') return reply({ error: 'The request conflicts with a saved change. Review the current state.' }, 409);
  if (error.code === '23503') return reply({ error: 'The selected project or delegated task is unavailable.' }, 422);
  return reply({ error: messages.unavailable }, 503);
}

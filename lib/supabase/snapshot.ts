import type { TrackerSnapshot } from '../tracker';
import { ownerClient } from './server';

export async function readSnapshot(sessionId?: string) {
  const owner = await ownerClient();
  if (owner.status !== 'owner') return owner;
  const { data, error } = await owner.client.rpc('tracker_snapshot', { p_session_id: sessionId });
  if (error || !data) return { status: 'unavailable' } as const;
  return { status: 'ready', snapshot: data as unknown as TrackerSnapshot } as const;
}

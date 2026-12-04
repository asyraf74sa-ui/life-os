export const categories = {
  personal_development: 'Personal development',
  income_maintenance: 'Income maintenance',
  income_expansion: 'Income expansion',
  physical_health: 'Physical health',
  relationships: 'Relationships',
  personal_responsibilities: 'Personal responsibilities',
  leisure: 'Leisure',
} as const;

export type Category = keyof typeof categories;
export type Operation = 'wake' | 'start' | 'switch' | 'stop' | 'end' | 'sleep' | 'add' | 'edit' | 'void'
  | 'add_window' | 'edit_window' | 'add_sleep' | 'edit_sleep' | 'void_sleep';
export type AiInvolvement = 'briefing' | 'review' | 'rework';
export type ActivityMetadata = { project?: string; task?: string; purposeful?: boolean; involvement?: AiInvolvement };

export type WakeSession = {
  id: string;
  wake_at: string;
  ended_at: string | null;
  timezone: string;
  wake_date: string;
};

export type TimeEntry = {
  id: string;
  kind: 'activity' | 'sleep';
  wake_session_id: string | null;
  started_at: string;
  ended_at: string | null;
  category: Category | null;
  label: string | null;
  source: 'live' | 'manual';
  updated_at: string;
  voided_at: string | null;
  project_id?: string | null;
  delegated_task_id?: string | null;
  purposeful?: boolean | null;
  ai_involvement?: AiInvolvement | null;
};

export type TrackerSnapshot = {
  revision: number;
  timezone: string;
  as_of: string;
  active_session: WakeSession | null;
  open_entry: TimeEntry | null;
  session: WakeSession | null;
  sessions: WakeSession[];
  activities: TimeEntry[];
  sleep: TimeEntry[];
};

export type TrackingInput = {
  operation: Operation;
  category?: Category;
  label?: string;
  targetSession?: string;
  targetEntry?: string;
  startedAt?: string;
  endedAt?: string;
  metadata?: ActivityMetadata;
};

export type TrackingRequest = TrackingInput & {
  requestId: string;
  revision: number;
  expectedSession: string | null;
  expectedEntry: string | null;
};

export const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isCategory(value: unknown): value is Category {
  return typeof value === 'string' && Object.hasOwn(categories, value);
}

export function makeRequest(input: TrackingInput, snapshot: TrackerSnapshot): TrackingRequest {
  return {
    ...input,
    requestId: crypto.randomUUID(),
    revision: snapshot.revision,
    expectedSession: snapshot.active_session?.id ?? null,
    expectedEntry: snapshot.open_entry?.id ?? null,
  };
}

import type { Category, TimeEntry, WakeSession } from './tracker';

export const modes = { A: 'High capacity', B: 'Standard', C: 'Minimum viable', D: 'Recovery' } as const;
export type Mode = keyof typeof modes;
export const projectStatuses = ['backlog', 'active', 'parked', 'done'] as const;
export const executionTypes = { human: 'Human', human_ai: 'Human with AI', ai_delegated: 'Delegated to AI', automated: 'Automated' } as const;
export const taskStatuses = {
  queued: 'Queued', in_progress: 'In progress', blocked: 'Blocked', awaiting_review: 'Awaiting review', accepted: 'Accepted', cancelled: 'Cancelled',
} as const;
export type TaskStatus = keyof typeof taskStatuses;
export const taskTransitions: Record<TaskStatus, TaskStatus[]> = {
  queued: ['in_progress', 'blocked', 'cancelled'],
  in_progress: ['blocked', 'awaiting_review', 'cancelled'],
  blocked: ['queued', 'in_progress', 'cancelled'],
  awaiting_review: ['in_progress', 'accepted', 'cancelled'],
  accepted: [],
  cancelled: [],
};

export type PlanRevision = {
  wake_session_id: string;
  sequence: number;
  effective_at: string;
  period: 'initial' | 'remaining';
  mode: Mode;
  reason: string | null;
  available_minutes: number | null;
  committed_minutes: number | null;
  purposeful_minutes: number | null;
};

export type Objective = {
  wake_session_id: string;
  sequence: number;
  slot: number;
  title: string;
  status: 'active' | 'completed' | 'parked';
  project_id: string | null;
};

export type Plan = { initial: PlanRevision | null; latest: PlanRevision | null; objectives: Objective[] };

export type Project = {
  id: string; title: string; category: Category; status: (typeof projectStatuses)[number];
  next_action: string | null; archived_at: string | null; created_at: string;
};

export type DelegatedTask = {
  id: string; project_id: string | null; title: string; execution_type: keyof typeof executionTypes;
  scope: string; expected_output: string; acceptance_checks: string; constraints_and_risk: string | null;
  status: TaskStatus; next_action: string | null; manual_fallback: string | null; evidence: string | null;
  accepted_at: string | null; created_at: string;
};

export type AiRun = {
  id: string; task_id: string; surface: string | null; model: string | null; effort: string | null;
  runtime_seconds: number | null; runtime_provenance: 'observed' | 'estimated' | null;
  credits: number | null; amount: number | null; currency: string | null; cost_basis: 'estimated' | 'confirmed' | null;
  source_reference: string | null; observed_at: string;
};

export type WeeklyReview = {
  as_of: string; from_at: string; to_at: string; sessions: WakeSession[]; activities: TimeEntry[]; sleep: TimeEntry[];
  initial_plans: PlanRevision[]; latest_plans: PlanRevision[]; objectives: Objective[]; accepted: DelegatedTask[];
};

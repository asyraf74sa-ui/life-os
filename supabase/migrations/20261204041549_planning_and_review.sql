create table public.projects (
  owner_id uuid not null default auth.uid() references public.profiles(owner_id),
  id uuid not null default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  category public.activity_category not null,
  status text not null default 'backlog' check (status in ('backlog', 'active', 'parked', 'done')),
  next_action text check (char_length(next_action) <= 500),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (owner_id, id)
);

create table public.plan_revisions (
  owner_id uuid not null,
  wake_session_id uuid not null,
  sequence integer not null check (sequence > 0),
  effective_at timestamptz not null,
  period text not null check (period in ('initial', 'remaining')),
  mode text not null check (mode in ('A', 'B', 'C', 'D')),
  reason text check (char_length(reason) <= 240),
  available_minutes integer check (available_minutes between 0 and 2880),
  committed_minutes integer check (committed_minutes between 0 and 2880 and committed_minutes <= available_minutes),
  purposeful_minutes integer check (purposeful_minutes between 0 and 2880 and purposeful_minutes <= committed_minutes),
  primary key (owner_id, wake_session_id, sequence),
  foreign key (owner_id, wake_session_id) references public.wake_sessions(owner_id, id),
  check ((committed_minutes is null or available_minutes is not null) and (purposeful_minutes is null or committed_minutes is not null))
);

create table public.objectives (
  owner_id uuid not null,
  wake_session_id uuid not null,
  sequence integer not null,
  slot integer not null check (slot between 1 and 3),
  title text not null check (char_length(btrim(title)) between 1 and 240),
  status text not null check (status in ('active', 'parked', 'completed')),
  project_id uuid,
  primary key (owner_id, wake_session_id, sequence, slot),
  foreign key (owner_id, wake_session_id, sequence) references public.plan_revisions(owner_id, wake_session_id, sequence),
  foreign key (owner_id, project_id) references public.projects(owner_id, id)
);

create table public.delegated_tasks (
  owner_id uuid not null default auth.uid() references public.profiles(owner_id),
  id uuid not null default gen_random_uuid(),
  project_id uuid,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  execution_type text not null default 'ai_delegated' check (execution_type in ('human', 'human_ai', 'ai_delegated', 'automated')),
  scope text not null check (char_length(btrim(scope)) between 1 and 2500),
  expected_output text not null check (char_length(btrim(expected_output)) between 1 and 2500),
  acceptance_checks text not null check (char_length(btrim(acceptance_checks)) between 1 and 2500),
  constraints_and_risk text check (char_length(constraints_and_risk) <= 2500),
  status text not null default 'queued' check (status in ('queued', 'in_progress', 'blocked', 'awaiting_review', 'accepted', 'cancelled')),
  next_action text check (char_length(next_action) <= 500),
  manual_fallback text check (char_length(manual_fallback) <= 500),
  evidence text check (char_length(evidence) <= 2500),
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (owner_id, id),
  foreign key (owner_id, project_id) references public.projects(owner_id, id),
  check (status <> 'blocked' or nullif(btrim(next_action), '') is not null),
  check (status <> 'accepted' or (nullif(btrim(evidence), '') is not null and accepted_at is not null))
);
create index delegated_tasks_queue on public.delegated_tasks (owner_id, status, created_at desc);

create table public.ai_runs (
  owner_id uuid not null default auth.uid() references public.profiles(owner_id),
  id uuid not null default gen_random_uuid(),
  task_id uuid not null,
  surface text check (char_length(surface) <= 120),
  model text check (char_length(model) <= 120),
  effort text check (char_length(effort) <= 120),
  runtime_seconds integer check (runtime_seconds between 0 and 2147483647),
  runtime_provenance text check (runtime_provenance in ('observed', 'estimated')),
  credits numeric(16,4) check (credits between 0 and 999999999999),
  amount numeric(16,4) check (amount between 0 and 999999999999),
  currency text check (currency ~ '^[A-Z]{3}$'),
  cost_basis text check (cost_basis in ('estimated', 'confirmed')),
  source_reference text check (char_length(source_reference) <= 500),
  observed_at timestamptz not null default now(),
  primary key (owner_id, id),
  foreign key (owner_id, task_id) references public.delegated_tasks(owner_id, id),
  check ((runtime_seconds is null) = (runtime_provenance is null)),
  check (num_nonnulls(surface, model, effort, runtime_seconds, credits, amount, source_reference) > 0),
  check ((amount is null and currency is null and cost_basis is null) or (amount is not null and currency is not null and cost_basis is not null))
);
create index ai_runs_task on public.ai_runs (owner_id, task_id, observed_at desc);
create unique index ai_runs_one_reference on public.ai_runs (owner_id, source_reference) where source_reference is not null;

alter table public.time_entries
  add foreign key (owner_id, project_id) references public.projects(owner_id, id),
  add foreign key (owner_id, delegated_task_id) references public.delegated_tasks(owner_id, id);
create index time_entries_project on public.time_entries (owner_id, project_id) where project_id is not null;
create index time_entries_task on public.time_entries (owner_id, delegated_task_id) where delegated_task_id is not null;

create function life_os_private.check_task_transition() returns trigger language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'queued' then
      raise exception using errcode = '22023', message = 'new_task_must_be_queued';
    end if;
  elsif old.status <> new.status then
    if not (case old.status
      when 'queued' then new.status in ('in_progress', 'blocked', 'cancelled')
      when 'in_progress' then new.status in ('blocked', 'awaiting_review', 'cancelled')
      when 'blocked' then new.status in ('queued', 'in_progress', 'cancelled')
      when 'awaiting_review' then new.status in ('in_progress', 'accepted', 'cancelled')
      else false end) then
      raise exception using errcode = '22023', message = 'invalid_task_transition';
    end if;
    if new.status = 'accepted' then
      new.accepted_at := clock_timestamp();
    end if;
  end if;
  return new;
end;
$$;

create trigger check_task_transition before insert or update on public.delegated_tasks
  for each row execute function life_os_private.check_task_transition();

create function life_os_private.start_initial_plan() returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.plan_revisions (owner_id, wake_session_id, sequence, effective_at, period, mode)
    values (new.owner_id, new.id, 1, new.wake_at, 'initial', 'B');
  return new;
end;
$$;

insert into public.plan_revisions (owner_id, wake_session_id, sequence, effective_at, period, mode)
  select owner_id, id, 1, wake_at, 'initial', 'B' from public.wake_sessions;
create trigger initial_plan after insert on public.wake_sessions
  for each row execute function life_os_private.start_initial_plan();

revoke all on public.projects, public.plan_revisions, public.objectives, public.delegated_tasks, public.ai_runs
  from public, anon, authenticated, service_role;
grant select on public.projects, public.plan_revisions, public.objectives, public.delegated_tasks, public.ai_runs to authenticated;
grant insert (title, category, status, next_action) on public.projects to authenticated;
grant update (title, category, status, next_action, archived_at) on public.projects to authenticated;
grant insert (project_id, title, execution_type, scope, expected_output, acceptance_checks, constraints_and_risk,
  next_action, manual_fallback) on public.delegated_tasks to authenticated;
grant update (status, next_action, manual_fallback, evidence) on public.delegated_tasks to authenticated;
grant insert (task_id, surface, model, effort, runtime_seconds, runtime_provenance, credits, amount, currency,
  cost_basis, source_reference) on public.ai_runs to authenticated;

alter table public.projects enable row level security;
alter table public.plan_revisions enable row level security;
alter table public.objectives enable row level security;
alter table public.delegated_tasks enable row level security;
alter table public.ai_runs enable row level security;

create policy owner_read on public.projects for select to authenticated using (owner_id = (select owner_id from public.profiles));
create policy owner_create on public.projects for insert to authenticated with check (owner_id = (select owner_id from public.profiles));
create policy owner_update on public.projects for update to authenticated
  using (owner_id = (select owner_id from public.profiles)) with check (owner_id = (select owner_id from public.profiles));
create policy owner_read on public.plan_revisions for select to authenticated using (owner_id = (select owner_id from public.profiles));
create policy owner_read on public.objectives for select to authenticated using (owner_id = (select owner_id from public.profiles));
create policy owner_read on public.delegated_tasks for select to authenticated using (owner_id = (select owner_id from public.profiles));
create policy owner_create on public.delegated_tasks for insert to authenticated with check (owner_id = (select owner_id from public.profiles));
create policy owner_update on public.delegated_tasks for update to authenticated
  using (owner_id = (select owner_id from public.profiles)) with check (owner_id = (select owner_id from public.profiles));
create policy owner_read on public.ai_runs for select to authenticated using (owner_id = (select owner_id from public.profiles));
create policy owner_create on public.ai_runs for insert to authenticated with check (owner_id = (select owner_id from public.profiles));

create function life_os_private.save_plan(p_request_id uuid, p_session uuid, p_sequence integer, p_mode text,
  p_reset boolean, p_available integer, p_committed integer, p_purposeful integer, p_reason text, p_objectives jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  latest public.plan_revisions;
  receipt life_os_private.mutation_receipts;
  fingerprint bytea;
  result jsonb;
  instant timestamptz;
begin
  if caller is null or auth.jwt()->>'is_anonymous' = 'true' then
    raise exception using errcode = '42501', message = 'owner_required';
  end if;
  perform owner_id from public.profiles where owner_id = caller for update;
  if not found then raise exception using errcode = '42501', message = 'owner_required'; end if;
  if p_request_id is null or p_sequence is null or p_reset is null or jsonb_typeof(p_objectives) is distinct from 'array' then
    raise exception using errcode = '22023', message = 'invalid_plan_input';
  end if;
  if jsonb_array_length(p_objectives) > 3 then raise exception using errcode = '22023', message = 'too_many_objectives'; end if;
  fingerprint := sha256(convert_to(jsonb_build_array('save_plan', p_session, p_sequence, p_mode, p_reset,
    p_available, p_committed, p_purposeful, p_reason, p_objectives)::text, 'UTF8'));
  select * into receipt from life_os_private.mutation_receipts where owner_id = caller and request_id = p_request_id;
  if found then
    if receipt.fingerprint <> fingerprint then raise exception using errcode = '23505', message = 'request_id_reused'; end if;
    return receipt.response;
  end if;
  if not exists (select 1 from public.wake_sessions where owner_id = caller and id = p_session and ended_at is null) then
    raise exception using errcode = '22023', message = 'wake_session_required';
  end if;
  select * into latest from public.plan_revisions where owner_id = caller and wake_session_id = p_session
    order by sequence desc limit 1;
  if latest.sequence is distinct from p_sequence then raise exception using errcode = '40001', message = 'stale_plan'; end if;
  instant := clock_timestamp();
  insert into public.plan_revisions values (caller, p_session, p_sequence + 1, instant,
    case when p_reset then 'remaining' else latest.period end, p_mode, nullif(btrim(p_reason), ''),
    p_available, p_committed, p_purposeful);

  with requested as (
    select * from jsonb_to_recordset(p_objectives) as o(slot integer, title text, status text, project_id uuid)
  ), prior as (
    select * from public.objectives where owner_id = caller and wake_session_id = p_session and sequence = p_sequence
  )
  insert into public.objectives (owner_id, wake_session_id, sequence, slot, title, status, project_id)
    select caller, p_session, p_sequence + 1, prior.slot, prior.title, prior.status, prior.project_id from prior
      where prior.status = 'completed'
    union all
    select caller, p_session, p_sequence + 1, requested.slot, btrim(requested.title), requested.status, requested.project_id
      from requested where nullif(btrim(requested.title), '') is not null
      and not exists (select 1 from prior where prior.slot = requested.slot and prior.status = 'completed')
    union all
    select caller, p_session, p_sequence + 1, prior.slot, prior.title, 'parked', prior.project_id from prior
      where p_reset and prior.status <> 'completed'
      and not exists (select 1 from requested where requested.slot = prior.slot and nullif(btrim(requested.title), '') is not null);

  update public.profiles set state_revision = state_revision + 1, updated_at = instant where owner_id = caller
    returning jsonb_build_object('revision', state_revision, 'sequence', p_sequence + 1) into result;
  insert into life_os_private.mutation_receipts values (caller, p_request_id, fingerprint, result);
  return result;
end;
$$;

create function public.save_plan(p_request_id uuid, p_session uuid, p_sequence integer, p_mode text,
  p_reset boolean, p_available integer, p_committed integer, p_purposeful integer, p_reason text, p_objectives jsonb)
returns jsonb language sql security invoker set search_path = ''
as $$ select life_os_private.save_plan(p_request_id, p_session, p_sequence, p_mode, p_reset,
  p_available, p_committed, p_purposeful, p_reason, p_objectives); $$;

create function public.read_plan(p_session uuid) returns jsonb language sql stable security invoker set search_path = ''
as $$
  with latest as (select * from public.plan_revisions where wake_session_id = p_session order by sequence desc limit 1),
    initial as (select * from public.plan_revisions where wake_session_id = p_session and period = 'initial' order by sequence desc limit 1)
  select jsonb_build_object('initial', (select to_jsonb(i) - 'owner_id' from initial i),
    'latest', (select to_jsonb(l) - 'owner_id' from latest l),
    'objectives', coalesce((select jsonb_agg(to_jsonb(o) - 'owner_id' order by slot) from public.objectives o
      where wake_session_id = p_session and sequence = (select sequence from latest)), '[]'::jsonb));
$$;

create function public.weekly_review(p_monday date default null) returns jsonb language sql stable security invoker set search_path = ''
as $$
  with week as (select coalesce(p_monday, date_trunc('week', statement_timestamp() at time zone timezone)::date) monday,
    timezone from public.profiles),
  bounds as (select monday::timestamp at time zone timezone as from_at,
    (monday + 7)::timestamp at time zone timezone as to_at,
    statement_timestamp() as as_of from week where extract(isodow from monday) = 1),
  sessions as (select w.* from public.wake_sessions w cross join week where w.wake_date >= monday and w.wake_date < monday + 7),
  latest as (select distinct on (wake_session_id) * from public.plan_revisions where wake_session_id in (select id from sessions)
    order by wake_session_id, sequence desc),
  initial as (select distinct on (wake_session_id) * from public.plan_revisions
    where period = 'initial' and wake_session_id in (select id from sessions) order by wake_session_id, sequence desc)
  select jsonb_build_object('as_of', as_of, 'from_at', from_at, 'to_at', to_at,
    'sessions', coalesce((select jsonb_agg(to_jsonb(s) - 'owner_id' order by wake_at) from sessions s), '[]'::jsonb),
    'activities', coalesce((select jsonb_agg(to_jsonb(e) - 'owner_id' order by started_at) from public.time_entries e
      where wake_session_id in (select id from sessions) and voided_at is null), '[]'::jsonb),
    'sleep', coalesce((select jsonb_agg(to_jsonb(e) - 'owner_id' order by started_at) from public.time_entries e
      where kind = 'sleep' and voided_at is null and started_at < to_at and coalesce(ended_at, as_of) > from_at), '[]'::jsonb),
    'initial_plans', coalesce((select jsonb_agg(to_jsonb(i) - 'owner_id') from initial i), '[]'::jsonb),
    'latest_plans', coalesce((select jsonb_agg(to_jsonb(l) - 'owner_id') from latest l), '[]'::jsonb),
    'objectives', coalesce((select jsonb_agg(to_jsonb(o) - 'owner_id' order by slot) from public.objectives o
      join latest l using (owner_id, wake_session_id, sequence)), '[]'::jsonb),
    'accepted', coalesce((select jsonb_agg(to_jsonb(t) - 'owner_id' order by accepted_at) from public.delegated_tasks t
      where status = 'accepted' and accepted_at >= from_at and accepted_at < to_at), '[]'::jsonb)) from bounds;
$$;

create function public.export_life_os() returns jsonb language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object('format_version', 1, 'as_of', statement_timestamp(), 'timezone', profile.timezone,
    'wake_sessions', coalesce((select jsonb_agg(to_jsonb(s) - 'owner_id' order by wake_at) from public.wake_sessions s), '[]'::jsonb),
    'time_entries', coalesce((select jsonb_agg(to_jsonb(e) - 'owner_id' order by started_at) from public.time_entries e), '[]'::jsonb),
    'entry_revisions', coalesce((select jsonb_agg(to_jsonb(e) - 'owner_id' - 'before_record' - 'after_record' || jsonb_build_object(
      'before_record', e.before_record - 'owner_id', 'after_record', e.after_record - 'owner_id') order by recorded_at)
      from public.entry_revisions e), '[]'::jsonb),
    'plan_revisions', coalesce((select jsonb_agg(to_jsonb(p) - 'owner_id' order by effective_at) from public.plan_revisions p), '[]'::jsonb),
    'objectives', coalesce((select jsonb_agg(to_jsonb(o) - 'owner_id' order by wake_session_id, sequence, slot) from public.objectives o), '[]'::jsonb),
    'projects', coalesce((select jsonb_agg(to_jsonb(p) - 'owner_id' order by created_at) from public.projects p), '[]'::jsonb),
    'delegated_tasks', coalesce((select jsonb_agg(to_jsonb(t) - 'owner_id' order by created_at) from public.delegated_tasks t), '[]'::jsonb),
    'ai_runs', coalesce((select jsonb_agg(to_jsonb(a) - 'owner_id' order by observed_at) from public.ai_runs a), '[]'::jsonb)) from public.profiles profile;
$$;

revoke all on function life_os_private.check_task_transition(), life_os_private.start_initial_plan(),
  life_os_private.save_plan(uuid, uuid, integer, text, boolean, integer, integer, integer, text, jsonb),
  public.save_plan(uuid, uuid, integer, text, boolean, integer, integer, integer, text, jsonb),
  public.read_plan(uuid), public.weekly_review(date), public.export_life_os() from public, anon, authenticated, service_role;
grant execute on function life_os_private.save_plan(uuid, uuid, integer, text, boolean, integer, integer, integer, text, jsonb),
  public.save_plan(uuid, uuid, integer, text, boolean, integer, integer, integer, text, jsonb),
  public.read_plan(uuid), public.weekly_review(date), public.export_life_os() to authenticated;

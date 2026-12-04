create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;
create schema life_os_private;

create type public.activity_category as enum (
  'income_maintenance', 'income_expansion', 'personal_development', 'physical_health',
  'relationships', 'personal_responsibilities', 'leisure'
);
create type public.tracker_operation as enum (
  'wake', 'start', 'switch', 'stop', 'end', 'sleep', 'add', 'edit', 'void',
  'add_window', 'edit_window', 'add_sleep', 'edit_sleep', 'void_sleep'
);

create table public.profiles (
  owner_id uuid primary key references auth.users(id),
  timezone text not null default 'Asia/Kuala_Lumpur' check (timezone = 'Asia/Kuala_Lumpur'),
  state_revision bigint not null default 0 check (state_revision >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index profiles_single_owner on public.profiles ((true));

create table public.wake_sessions (
  owner_id uuid not null references public.profiles(owner_id),
  id uuid not null default gen_random_uuid(),
  wake_at timestamptz not null check (isfinite(wake_at)),
  ended_at timestamptz check (isfinite(ended_at) and ended_at > wake_at),
  timezone text not null check (timezone = 'Asia/Kuala_Lumpur'),
  wake_date date generated always as ((wake_at at time zone timezone)::date) stored,
  primary key (owner_id, id),
  exclude using gist (owner_id with =, tstzrange(wake_at, ended_at, '[)') with &&)
);
create index wake_sessions_recent on public.wake_sessions (owner_id, wake_at desc);
create unique index wake_sessions_open on public.wake_sessions (owner_id) where ended_at is null;

create table public.time_entries (
  owner_id uuid not null references public.profiles(owner_id),
  id uuid not null default gen_random_uuid(),
  kind text not null check (kind in ('activity', 'sleep')),
  wake_session_id uuid,
  started_at timestamptz not null check (isfinite(started_at)),
  ended_at timestamptz check (isfinite(ended_at) and ended_at > started_at),
  category public.activity_category,
  label text check (char_length(label) between 1 and 120),
  source text not null check (source in ('live', 'manual')),
  project_id uuid,
  delegated_task_id uuid,
  purposeful boolean,
  ai_involvement text check (ai_involvement in ('briefing', 'review', 'rework')),
  updated_at timestamptz not null default now(),
  voided_at timestamptz,
  primary key (owner_id, id),
  foreign key (owner_id, wake_session_id) references public.wake_sessions(owner_id, id),
  check (
    (kind = 'activity' and wake_session_id is not null and category is not null)
    or (kind = 'sleep' and wake_session_id is null and category is null and label is null)
  ),
  check (ai_involvement is null or delegated_task_id is not null),
  check (kind = 'activity' or (project_id is null and delegated_task_id is null and purposeful is null and ai_involvement is null)),
  exclude using gist (owner_id with =, tstzrange(started_at, ended_at, '[)') with &&)
    where (voided_at is null)
);
create unique index time_entries_open on public.time_entries (owner_id)
  where ended_at is null and voided_at is null;
create index time_entries_session on public.time_entries (owner_id, wake_session_id, started_at);

create table public.entry_revisions (
  owner_id uuid not null,
  id uuid not null default gen_random_uuid(),
  entry_id uuid,
  wake_session_id uuid,
  operation text not null check (operation in ('add', 'edit', 'void', 'add_window', 'edit_window', 'add_sleep', 'edit_sleep', 'void_sleep')),
  before_record jsonb,
  after_record jsonb not null,
  recorded_at timestamptz not null,
  primary key (owner_id, id),
  foreign key (owner_id, entry_id) references public.time_entries(owner_id, id),
  foreign key (owner_id, wake_session_id) references public.wake_sessions(owner_id, id),
  check (num_nonnulls(entry_id, wake_session_id) = 1)
);

create table life_os_private.mutation_receipts (
  owner_id uuid not null references public.profiles(owner_id),
  request_id uuid not null,
  fingerprint bytea not null,
  response jsonb not null,
  primary key (owner_id, request_id)
);

revoke all on schema life_os_private from public, anon, authenticated, service_role;
revoke all on all tables in schema life_os_private from public, anon, authenticated, service_role;
grant usage on schema life_os_private to authenticated;

revoke all on public.profiles, public.wake_sessions, public.time_entries, public.entry_revisions
  from public, anon, authenticated, service_role;
grant select on public.profiles, public.wake_sessions, public.time_entries, public.entry_revisions to authenticated;

alter table public.profiles enable row level security;
alter table public.wake_sessions enable row level security;
alter table public.time_entries enable row level security;
alter table public.entry_revisions enable row level security;

create policy owner_read on public.profiles for select to authenticated
  using (owner_id = (select auth.uid()) and (select auth.jwt()->>'is_anonymous') is distinct from 'true');
create policy owner_read on public.wake_sessions for select to authenticated
  using (owner_id = (select owner_id from public.profiles));
create policy owner_read on public.time_entries for select to authenticated
  using (owner_id = (select owner_id from public.profiles));
create policy owner_read on public.entry_revisions for select to authenticated
  using (owner_id = (select owner_id from public.profiles));

create function life_os_private.change_tracker(
  p_request_id uuid, p_expected_revision bigint, p_operation public.tracker_operation,
  p_expected_session uuid, p_expected_entry uuid, p_category public.activity_category,
  p_label text, p_target_session uuid, p_target_entry uuid, p_started_at timestamptz, p_ended_at timestamptz,
  p_project uuid, p_task uuid, p_purposeful boolean, p_ai_involvement text, p_apply_metadata boolean
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  profile public.profiles;
  active_session public.wake_sessions;
  open_entry public.time_entries;
  target_session public.wake_sessions;
  changed_session public.wake_sessions;
  original_entry public.time_entries;
  changed_entry public.time_entries;
  receipt life_os_private.mutation_receipts;
  fingerprint bytea;
  instant timestamptz;
  result jsonb;
  session_id uuid;
  entry_id uuid;
  correction_start timestamptz;
  correction_end timestamptz;
  activity_label text := nullif(btrim(p_label), '');
begin
  if caller is null or auth.jwt()->>'is_anonymous' = 'true' then
    raise exception using errcode = '42501', message = 'owner_required';
  end if;
  select * into profile from public.profiles where owner_id = caller for update;
  if not found then
    raise exception using errcode = '42501', message = 'owner_required';
  end if;
  if p_request_id is null or p_operation is null or p_expected_revision is null then
    raise exception using errcode = '22023', message = 'invalid_input';
  end if;

  fingerprint := sha256(convert_to(jsonb_build_array(
    p_expected_revision, p_operation, p_expected_session, p_expected_entry, p_category, activity_label,
    p_target_session, p_target_entry, extract(epoch from p_started_at), extract(epoch from p_ended_at),
    p_project, p_task, p_purposeful, p_ai_involvement, p_apply_metadata
  )::text, 'UTF8'));
  select * into receipt from life_os_private.mutation_receipts
    where owner_id = caller and request_id = p_request_id;
  if found then
    if receipt.fingerprint <> fingerprint then
      raise exception using errcode = '23505', message = 'request_id_reused';
    end if;
    return receipt.response;
  end if;

  select * into active_session from public.wake_sessions where owner_id = caller and ended_at is null;
  select * into open_entry from public.time_entries
    where owner_id = caller and ended_at is null and voided_at is null;
  if p_expected_revision <> profile.state_revision
    or p_expected_session is distinct from active_session.id
    or p_expected_entry is distinct from open_entry.id then
    raise exception using errcode = '40001', message = 'stale_state';
  end if;
  if char_length(activity_label) > 120 then
    raise exception using errcode = '22023', message = 'label_too_long';
  end if;

  instant := clock_timestamp();
  session_id := active_session.id;

  if p_operation = 'wake' then
    if active_session.id is not null then
      raise exception using errcode = '22023', message = 'wake_session_open';
    end if;
    if open_entry.kind = 'sleep' then
      update public.time_entries set ended_at = instant, updated_at = instant
        where owner_id = caller and id = open_entry.id;
    end if;
    if exists (select 1 from public.time_entries where owner_id = caller and kind = 'sleep'
      and voided_at is null and tstzrange(started_at, ended_at, '[)') && tstzrange(instant, null, '[)')) then
      raise exception using errcode = '23P01', message = 'sleep_overlaps_wake';
    end if;
    insert into public.wake_sessions (owner_id, wake_at, timezone)
      values (caller, instant, profile.timezone) returning id into session_id;

  elsif p_operation in ('start', 'switch', 'stop', 'end', 'sleep') then
    if active_session.id is null then
      raise exception using errcode = '22023', message = 'wake_session_required';
    end if;
    if p_operation in ('start', 'switch') and p_category is null then
      raise exception using errcode = '22023', message = 'activity_category_required';
    end if;
    if p_operation = 'start' and open_entry.id is not null then
      raise exception using errcode = '22023', message = 'activity_already_running';
    end if;
    if p_operation in ('switch', 'stop') and open_entry.kind is distinct from 'activity' then
      raise exception using errcode = '22023', message = 'activity_required';
    end if;
    if open_entry.kind = 'activity' then
      update public.time_entries set ended_at = instant, updated_at = instant
        where owner_id = caller and id = open_entry.id returning id into entry_id;
    end if;
    if p_operation in ('start', 'switch') then
      insert into public.time_entries (owner_id, kind, wake_session_id, started_at, category, label, source, updated_at,
        project_id, delegated_task_id, purposeful, ai_involvement)
        values (caller, 'activity', active_session.id, instant, p_category, activity_label, 'live', instant,
          p_project, p_task, p_purposeful, p_ai_involvement)
        returning id into entry_id;
    end if;
    if p_operation in ('end', 'sleep') then
      update public.wake_sessions set ended_at = instant where owner_id = caller and id = active_session.id;
    end if;
    if p_operation = 'sleep' then
      insert into public.time_entries (owner_id, kind, started_at, source, updated_at)
        values (caller, 'sleep', instant, 'live', instant) returning id into entry_id;
    end if;

  elsif p_operation in ('add_window', 'edit_window') then
    if p_operation = 'edit_window' then
      select * into target_session from public.wake_sessions where owner_id = caller and id = p_target_session;
      if not found then raise exception using errcode = '22023', message = 'wake_session_required'; end if;
    end if;
    correction_start := coalesce(p_started_at, target_session.wake_at);
    correction_end := coalesce(p_ended_at, target_session.ended_at);
    if correction_start is null or not isfinite(correction_start) or correction_start >= instant
      or (correction_end is not null and (not isfinite(correction_end) or correction_end <= correction_start or correction_end > instant))
      or (correction_end is null and p_operation = 'add_window') then
      raise exception using errcode = '22023', message = 'invalid_wake_window';
    end if;
    if exists (select 1 from public.time_entries where owner_id = caller and wake_session_id = target_session.id
      and voided_at is null and (started_at < correction_start
        or (correction_end is not null and (ended_at is null or ended_at > correction_end)))) then
      raise exception using errcode = '23P01', message = 'wake_window_excludes_activity';
    end if;
    if exists (select 1 from public.time_entries where owner_id = caller and kind = 'sleep' and voided_at is null
      and tstzrange(started_at, ended_at, '[)') && tstzrange(correction_start, correction_end, '[)')) then
      raise exception using errcode = '23P01', message = 'sleep_overlaps_wake';
    end if;
    if p_operation = 'add_window' then
      insert into public.wake_sessions (owner_id, wake_at, ended_at, timezone)
        values (caller, correction_start, correction_end, profile.timezone) returning * into changed_session;
    else
      update public.wake_sessions set wake_at = correction_start, ended_at = correction_end
        where owner_id = caller and id = target_session.id returning * into changed_session;
    end if;
    session_id := changed_session.id;
    insert into public.entry_revisions (owner_id, wake_session_id, operation, before_record, after_record, recorded_at)
      values (caller, session_id, p_operation::text,
        case when target_session.id is not null then to_jsonb(target_session) end, to_jsonb(changed_session), instant);

  elsif p_operation in ('add_sleep', 'edit_sleep', 'void_sleep') then
    if p_operation <> 'add_sleep' then
      select * into original_entry from public.time_entries where owner_id = caller and id = p_target_entry
        and kind = 'sleep' and ended_at is not null and voided_at is null;
      if not found then raise exception using errcode = '22023', message = 'closed_sleep_required'; end if;
    end if;
    if p_operation <> 'void_sleep' then
      correction_start := coalesce(p_started_at, original_entry.started_at);
      correction_end := coalesce(p_ended_at, original_entry.ended_at);
      if correction_start is null or correction_end is null or not isfinite(correction_start) or not isfinite(correction_end)
        or correction_end <= correction_start or correction_end > instant then
        raise exception using errcode = '22023', message = 'invalid_sleep_window';
      end if;
      if exists (select 1 from public.wake_sessions where owner_id = caller
        and tstzrange(wake_at, ended_at, '[)') && tstzrange(correction_start, correction_end, '[)')) then
        raise exception using errcode = '23P01', message = 'sleep_overlaps_wake';
      end if;
    end if;
    if p_operation = 'add_sleep' then
      insert into public.time_entries (owner_id, kind, started_at, ended_at, source, updated_at)
        values (caller, 'sleep', correction_start, correction_end, 'manual', instant) returning * into changed_entry;
    elsif p_operation = 'edit_sleep' then
      update public.time_entries set started_at = correction_start, ended_at = correction_end, updated_at = instant
        where owner_id = caller and id = original_entry.id returning * into changed_entry;
    else
      update public.time_entries set voided_at = instant, updated_at = instant
        where owner_id = caller and id = original_entry.id returning * into changed_entry;
    end if;
    entry_id := changed_entry.id;
    insert into public.entry_revisions (owner_id, entry_id, operation, before_record, after_record, recorded_at)
      values (caller, entry_id, p_operation::text,
        case when original_entry.id is not null then to_jsonb(original_entry) end, to_jsonb(changed_entry), instant);

  else
    select * into target_session from public.wake_sessions where owner_id = caller and id = p_target_session;
    if not found then
      raise exception using errcode = '22023', message = 'wake_session_required';
    end if;
    session_id := target_session.id;
    if p_operation in ('edit', 'void') then
      select * into original_entry from public.time_entries where owner_id = caller and id = p_target_entry
        and wake_session_id = target_session.id and ended_at is not null and voided_at is null;
      if not found then
        raise exception using errcode = '22023', message = 'closed_activity_required';
      end if;
    end if;
    correction_start := coalesce(p_started_at, original_entry.started_at);
    correction_end := coalesce(p_ended_at, original_entry.ended_at);
    if p_operation in ('add', 'edit') and (
      p_category is null or correction_start is null or correction_end is null or not isfinite(correction_start)
      or not isfinite(correction_end) or correction_end <= correction_start or correction_start < target_session.wake_at
      or correction_end > least(coalesce(target_session.ended_at, instant), instant)
    ) then
      raise exception using errcode = '22023', message = 'activity_outside_wake_session';
    end if;
    if p_operation = 'add' then
      insert into public.time_entries (owner_id, kind, wake_session_id, started_at, ended_at, category, label, source, updated_at,
        project_id, delegated_task_id, purposeful, ai_involvement)
        values (caller, 'activity', target_session.id, correction_start, correction_end, p_category, activity_label, 'manual', instant,
          p_project, p_task, p_purposeful, p_ai_involvement)
        returning * into changed_entry;
    elsif p_operation = 'edit' then
      update public.time_entries set started_at = correction_start, ended_at = correction_end,
        category = p_category, label = activity_label, updated_at = instant,
        project_id = case when p_apply_metadata then p_project else project_id end,
        delegated_task_id = case when p_apply_metadata then p_task else delegated_task_id end,
        purposeful = case when p_apply_metadata then p_purposeful else purposeful end,
        ai_involvement = case when p_apply_metadata then p_ai_involvement else ai_involvement end
        where owner_id = caller and id = original_entry.id returning * into changed_entry;
    else
      update public.time_entries set voided_at = instant, updated_at = instant
        where owner_id = caller and id = original_entry.id returning * into changed_entry;
    end if;
    entry_id := changed_entry.id;
    insert into public.entry_revisions (owner_id, entry_id, operation, before_record, after_record, recorded_at)
      values (caller, entry_id, p_operation::text,
        case when p_operation <> 'add' then to_jsonb(original_entry) end, to_jsonb(changed_entry), instant);
  end if;

  update public.profiles set state_revision = state_revision + 1, updated_at = instant where owner_id = caller
    returning jsonb_build_object('revision', state_revision, 'session_id', session_id, 'entry_id', entry_id) into result;
  insert into life_os_private.mutation_receipts values (caller, p_request_id, fingerprint, result);
  return result;
end;
$$;

create function public.change_tracker(
  p_request_id uuid, p_expected_revision bigint, p_operation public.tracker_operation,
  p_expected_session uuid default null, p_expected_entry uuid default null,
  p_category public.activity_category default null, p_label text default null,
  p_target_session uuid default null, p_target_entry uuid default null,
  p_started_at timestamptz default null, p_ended_at timestamptz default null,
  p_project uuid default null, p_task uuid default null, p_purposeful boolean default null,
  p_ai_involvement text default null, p_apply_metadata boolean default false
) returns jsonb
language sql security invoker set search_path = ''
as $$
  select life_os_private.change_tracker(p_request_id, p_expected_revision, p_operation, p_expected_session,
    p_expected_entry, p_category, p_label, p_target_session, p_target_entry, p_started_at, p_ended_at,
    p_project, p_task, p_purposeful, p_ai_involvement, p_apply_metadata);
$$;

create function public.tracker_snapshot(p_session_id uuid default null) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  with recent_sessions as (
    select * from public.wake_sessions order by wake_at desc limit 30
  ), focused as (
    select * from public.wake_sessions where id = coalesce(p_session_id,
      (select id from recent_sessions order by wake_at desc limit 1))
  )
  select jsonb_build_object(
    'revision', profile.state_revision, 'timezone', profile.timezone, 'as_of', statement_timestamp(),
    'active_session', (select to_jsonb(w) - 'owner_id' from public.wake_sessions w where ended_at is null),
    'open_entry', (select to_jsonb(e) - 'owner_id' from public.time_entries e where ended_at is null and voided_at is null),
    'session', (select to_jsonb(f) - 'owner_id' from focused f),
    'sessions', coalesce((select jsonb_agg(to_jsonb(r) - 'owner_id' order by wake_at desc) from recent_sessions r), '[]'::jsonb),
    'activities', coalesce((select jsonb_agg(to_jsonb(e) - 'owner_id' order by started_at) from public.time_entries e
      where wake_session_id = (select id from focused) and voided_at is null), '[]'::jsonb),
    'sleep', coalesce((select jsonb_agg(to_jsonb(s) - 'owner_id' order by started_at desc) from (
      select * from public.time_entries where kind = 'sleep' and voided_at is null order by started_at desc limit 30
    ) s), '[]'::jsonb)
  ) from public.profiles profile;
$$;

revoke all on function life_os_private.change_tracker(uuid, bigint, public.tracker_operation, uuid, uuid,
  public.activity_category, text, uuid, uuid, timestamptz, timestamptz, uuid, uuid, boolean, text, boolean) from public, anon, authenticated, service_role;
revoke all on function public.change_tracker(uuid, bigint, public.tracker_operation, uuid, uuid,
  public.activity_category, text, uuid, uuid, timestamptz, timestamptz, uuid, uuid, boolean, text, boolean) from public, anon, authenticated, service_role;
revoke all on function public.tracker_snapshot(uuid) from public, anon, authenticated, service_role;
grant execute on function life_os_private.change_tracker(uuid, bigint, public.tracker_operation, uuid, uuid,
  public.activity_category, text, uuid, uuid, timestamptz, timestamptz, uuid, uuid, boolean, text, boolean) to authenticated;
grant execute on function public.change_tracker(uuid, bigint, public.tracker_operation, uuid, uuid,
  public.activity_category, text, uuid, uuid, timestamptz, timestamptz, uuid, uuid, boolean, text, boolean) to authenticated;
grant execute on function public.tracker_snapshot(uuid) to authenticated;

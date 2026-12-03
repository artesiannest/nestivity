create table public.nestivity_workspaces (
  user_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 2500000),
  revision bigint not null default 1 check (revision >= 1),
  updated_at timestamptz not null default now()
);
alter table public.nestivity_workspaces enable row level security;
revoke all on public.nestivity_workspaces from anon, authenticated;
grant select, insert, update on public.nestivity_workspaces to authenticated;
grant select on public.nestivity_workspaces to service_role;
create policy workspaces_own on public.nestivity_workspaces
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create function public.nestivity_save(p_revision bigint, p_payload jsonb)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare next_revision bigint;
begin
  if p_revision = 0 then
    insert into public.nestivity_workspaces(user_id, payload)
      values (auth.uid(), p_payload) on conflict (user_id) do nothing
      returning revision into next_revision;
  else
    update public.nestivity_workspaces
      set payload = p_payload, revision = revision + 1, updated_at = now()
      where user_id = auth.uid() and revision = p_revision
      returning revision into next_revision;
  end if;
  return next_revision;
end;
$$;
revoke all on function public.nestivity_save(bigint, jsonb) from public;
grant execute on function public.nestivity_save(bigint, jsonb) to authenticated;

create table public.nestivity_push_devices (
  endpoint text primary key check (length(endpoint) <= 1024 and endpoint like 'https://%'),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{87}$'),
  auth_key text not null check (auth_key ~ '^[A-Za-z0-9_-]{22}$'),
  created_at timestamptz not null default now()
);
create index push_devices_by_user on public.nestivity_push_devices(user_id);
alter table public.nestivity_push_devices enable row level security;
revoke all on public.nestivity_push_devices from anon, authenticated;
grant select, insert, update, delete on public.nestivity_push_devices to authenticated;
grant select, delete on public.nestivity_push_devices to service_role;
create policy push_own on public.nestivity_push_devices
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create table public.nestivity_push_deliveries (
  endpoint text references public.nestivity_push_devices(endpoint) on delete cascade,
  reminder_day date,
  task_count integer not null,
  attempts integer not null default 0,
  lease_until timestamptz,
  sent_at timestamptz,
  primary key (endpoint, reminder_day)
);
alter table public.nestivity_push_deliveries enable row level security;
revoke all on public.nestivity_push_deliveries from anon, authenticated;
grant select, update on public.nestivity_push_deliveries to service_role;

create function public.nestivity_claim_reminders()
returns table (device_endpoint text, reminder_day date, task_count integer, p256dh text, auth_key text, attempt integer)
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.nestivity_push_deliveries d where d.reminder_day < current_date - 14;

  return query
  with workspace_days as (
    select w.user_id, w.payload, local_clock.ts as local_now,
      case w.payload #>> '{settings,reminder,days}' when '3' then 3 when '7' then 7 else 1 end as horizon
    from public.nestivity_workspaces w
    cross join lateral (select now() at time zone
      case w.payload #>> '{settings,reminder,timezone}'
        when 'Asia/Makassar' then 'Asia/Makassar' when 'Asia/Jayapura' then 'Asia/Jayapura'
        else 'Asia/Jakarta' end as ts) local_clock
    where exists (select 1 from public.nestivity_push_devices s where s.user_id = w.user_id)
  ), upcoming as (
    select w.user_id, w.local_now::date as day, count(*)::int as tasks
    from workspace_days w
    cross join lateral jsonb_array_elements(case when jsonb_typeof(w.payload->'tasks') = 'array'
      then w.payload->'tasks' else '[]'::jsonb end) t
    where w.local_now::time >= time '08:00' and w.local_now::time < time '22:00'
      and t->>'status' <> 'Selesai'
      and not exists (
        select 1 from jsonb_array_elements(case when jsonb_typeof(w.payload->'projects') = 'array'
          then w.payload->'projects' else '[]'::jsonb end) p
        where p->>'id' = t->>'project' and p->>'archived' = 'true'
      )
      and (t->>'scheduled' between (w.local_now::date + 1)::text and (w.local_now::date + w.horizon)::text
        or t->>'deadline' between (w.local_now::date + 1)::text and (w.local_now::date + w.horizon)::text)
    group by w.user_id, w.local_now::date
  ), candidates as (
    select s.endpoint, u.day, u.tasks from upcoming u
    join public.nestivity_push_devices s on s.user_id = u.user_id
    left join public.nestivity_push_deliveries d on d.endpoint = s.endpoint and d.reminder_day = u.day
    where d.endpoint is null or (d.sent_at is null and d.attempts < 4 and d.lease_until <= now())
    order by u.day, s.endpoint limit 30
  ), claimed as (
    insert into public.nestivity_push_deliveries as d(endpoint, reminder_day, task_count, attempts, lease_until)
      select c.endpoint, c.day, c.tasks, 1, now() + interval '5 minutes' from candidates c
    on conflict on constraint nestivity_push_deliveries_pkey do update
      set attempts = d.attempts + 1, lease_until = now() + interval '5 minutes', task_count = excluded.task_count
      where d.sent_at is null and d.attempts < 4 and d.lease_until <= now()
    returning d.endpoint, d.reminder_day, d.task_count, d.attempts
  )
  select c.endpoint, c.reminder_day, c.task_count, s.p256dh, s.auth_key, c.attempts
    from claimed c join public.nestivity_push_devices s on s.endpoint = c.endpoint;
end;
$$;
revoke all on function public.nestivity_claim_reminders() from public, anon, authenticated;
grant execute on function public.nestivity_claim_reminders() to service_role;

create table public.nestivity_chat_limit (
  user_id uuid primary key references auth.users(id) on delete cascade,
  window_start timestamptz not null,
  requests integer not null
);
alter table public.nestivity_chat_limit enable row level security;
revoke all on public.nestivity_chat_limit from anon, authenticated;

create function public.nestivity_allow_chat()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare used integer;
begin
  if auth.uid() is null then return false; end if;
  insert into public.nestivity_chat_limit as limits(user_id,window_start,requests)
    values(auth.uid(),date_trunc('minute',now()),1)
  on conflict (user_id) do update
    set window_start = excluded.window_start,
        requests = case when limits.window_start < excluded.window_start then 1 else limits.requests + 1 end
    where limits.window_start < excluded.window_start or limits.requests < 10
  returning requests into used;
  return coalesce(used <= 10, false);
end;
$$;
revoke all on function public.nestivity_allow_chat() from public, anon;
grant execute on function public.nestivity_allow_chat() to authenticated;

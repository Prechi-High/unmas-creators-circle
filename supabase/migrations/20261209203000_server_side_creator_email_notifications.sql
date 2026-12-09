create schema if not exists private;

create table if not exists private.creator_notification_targets (
  creator_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists private.creator_email_config (
  id boolean primary key default true check (id = true),
  webhook_url text not null,
  webhook_secret text not null,
  updated_at timestamptz not null default now()
);

alter table private.creator_notification_targets enable row level security;
alter table private.creator_email_config enable row level security;
revoke all on schema private from public, anon, authenticated;
revoke all on all tables in schema private from public, anon, authenticated;

alter table public.creators
  add column if not exists last_daily_notification_date date;

create or replace function public.handle_new_creator()
returns trigger
language plpgsql
security definer
set search_path = public, private
as $$
declare
  nm text := coalesce(new.raw_user_meta_data->>'creator_name', 'Creator');
  h text := nullif(trim(coalesce(new.raw_user_meta_data->>'handle', '')), '');
  followers integer := greatest(coalesce((new.raw_user_meta_data->>'follower_count')::integer, 0), 0);
  base_slug text := nullif(public.slugify(nm), '');
  final_slug text;
begin
  final_slug := coalesce(base_slug, 'creator') || '-' || substr(replace(new.id::text, '-', ''), 1, 6);
  if exists (select 1 from public.creators where circle_slug = final_slug) then
    final_slug := final_slug || '-' || substr(replace(new.id::text, '-', ''), 7, 6);
  end if;

  insert into public.creators (id, creator_name, handle, circle_slug, follower_count, target_count)
  values (new.id, nm, h, final_slug, followers, ceil(followers * 0.03)::integer)
  on conflict (id) do update set
    creator_name = excluded.creator_name,
    handle = excluded.handle,
    follower_count = excluded.follower_count,
    target_count = excluded.target_count;

  if new.email is not null then
    insert into private.creator_notification_targets (creator_id, email)
    values (new.id, lower(trim(new.email)))
    on conflict (creator_id) do update set
      email = excluded.email,
      updated_at = now();
  end if;

  return new;
end;
$$;

create or replace function private.send_email_event(p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = private, public, extensions
as $$
declare cfg private.creator_email_config%rowtype;
begin
  select * into cfg from private.creator_email_config where id = true;
  if cfg.webhook_url is null or cfg.webhook_secret is null then return; end if;

  perform net.http_post(
    url := cfg.webhook_url,
    body := jsonb_build_object('secret', cfg.webhook_secret, 'payload', p_payload),
    headers := jsonb_build_object('Content-Type','application/json'),
    timeout_milliseconds := 5000
  );
end;
$$;

revoke all on function private.send_email_event(jsonb) from public, anon, authenticated;

create or replace function private.on_circle_member_created()
returns trigger
language plpgsql
security definer
set search_path = private, public, extensions
as $$
declare
  c public.creators%rowtype;
  recipient text;
  current_count bigint;
begin
  select * into c from public.creators where id = new.creator_id;
  select email into recipient from private.creator_notification_targets where creator_id = new.creator_id;
  select count(*) into current_count from public.circle_members where creator_id = new.creator_id;

  if recipient is not null and c.email_notifications_enabled and c.notification_frequency = 'per_registration' then
    perform private.send_email_event(jsonb_build_object(
      'type','member_joined',
      'creator_email',recipient,
      'creator_name',c.creator_name,
      'creator_handle',c.handle,
      'circle_slug',c.circle_slug,
      'member_name',new.full_name,
      'member_interests',coalesce(new.interests, '{}'::text[]),
      'member_goal',coalesce(new.primary_goal,''),
      'member_count',current_count,
      'notification_frequency',c.notification_frequency,
      'email_notifications_enabled',c.email_notifications_enabled
    ));
  end if;

  perform private.send_email_event(jsonb_build_object(
    'type','member_welcome',
    'member_email',new.email,
    'member_name',new.full_name,
    'creator_name',c.creator_name,
    'circle_slug',c.circle_slug,
    'member_count',current_count
  ));

  return new;
end;
$$;

drop trigger if exists circle_member_created_email_events on public.circle_members;
create trigger circle_member_created_email_events
after insert on public.circle_members
for each row execute function private.on_circle_member_created();

revoke all on function private.on_circle_member_created() from public, anon, authenticated;

create or replace function private.process_daily_creator_notifications()
returns void
language plpgsql
security definer
set search_path = private, public, extensions
as $$
declare
  c public.creators%rowtype;
  recipient text;
  member_count bigint;
  top_interests jsonb;
  now_local timestamp := timezone('Africa/Lagos', now());
  current_minute integer := extract(hour from now_local::time)::integer * 60
                            + extract(minute from now_local::time)::integer;
  target_minute integer;
begin
  for c in
    select * from public.creators
    where email_notifications_enabled = true
      and notification_frequency = 'daily'
      and notification_time is not null
      and last_daily_notification_date is distinct from now_local::date
  loop
    target_minute := extract(hour from c.notification_time)::integer * 60
                     + extract(minute from c.notification_time)::integer;

    if mod(current_minute - target_minute + 1440, 1440) >= 5 then
      continue;
    end if;

    select email into recipient from private.creator_notification_targets where creator_id = c.id;
    if recipient is null then continue; end if;

    select count(*) into member_count from public.circle_members where creator_id = c.id;

    select coalesce(jsonb_agg(jsonb_build_object('interest', interest, 'count', interest_count)
      order by interest_count desc), '[]'::jsonb)
    into top_interests
    from (
      select interest, count(*)::int as interest_count
      from public.circle_members cm, unnest(cm.interests) as interest
      where cm.creator_id = c.id
      group by interest
      order by count(*) desc
      limit 6
    ) x;

    perform private.send_email_event(jsonb_build_object(
      'type','creator_daily_summary',
      'creator_email',recipient,
      'creator_name',c.creator_name,
      'circle_slug',c.circle_slug,
      'member_count',member_count,
      'target_count',c.target_count,
      'top_interests',top_interests
    ));

    update public.creators
    set last_daily_notification_date = now_local::date
    where id = c.id;
  end loop;
end;
$$;

revoke all on function private.process_daily_creator_notifications() from public, anon, authenticated;

select cron.unschedule(jobid)
from cron.job
where jobname = 'unmask-creator-daily-summary';

select cron.schedule(
  'unmask-creator-daily-summary',
  '*/5 * * * *',
  $$select private.process_daily_creator_notifications();$$
);
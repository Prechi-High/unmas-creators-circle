-- Creator Circle creator-facing auth and audience-source updates
-- Date: 2026-12-09

alter table public.creators
  add column if not exists audience_source text not null default 'tiktok'
    check (audience_source in ('tiktok','instagram','both')),
  add column if not exists tiktok_followers integer not null default 0
    check (tiktok_followers >= 0),
  add column if not exists instagram_followers integer not null default 0
    check (instagram_followers >= 0);

update public.creators
set audience_source = 'tiktok',
    tiktok_followers = follower_count,
    instagram_followers = 0
where tiktok_followers = 0 and instagram_followers = 0 and follower_count > 0;

create table if not exists private.creator_auth_identifiers (
  creator_id uuid primary key references public.creators(id) on delete cascade,
  login_handle text not null unique,
  auth_email text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table private.creator_auth_identifiers enable row level security;
revoke all on private.creator_auth_identifiers from public, anon, authenticated;

do $$
begin
  begin
    alter table private.creator_notification_targets
      drop constraint if exists creator_notification_targets_creator_id_fkey;
  exception when undefined_object then null;
  end;
end $$;

alter table private.creator_notification_targets
  add constraint creator_notification_targets_creator_id_fkey
  foreign key (creator_id) references public.creators(id) on delete cascade;

create or replace function public.handle_new_creator()
returns trigger
language plpgsql
security definer
set search_path = public, private
as $$
declare
  nm text := coalesce(new.raw_user_meta_data->>'creator_name', 'Creator');
  h text := nullif(trim(coalesce(new.raw_user_meta_data->>'handle', '')), '');
  login_h text := lower(trim(regexp_replace(coalesce(new.raw_user_meta_data->>'login_handle', h, 'creator'), '^@', '')));
  source text := coalesce(new.raw_user_meta_data->>'audience_source', 'tiktok');
  tik integer := greatest(coalesce((new.raw_user_meta_data->>'tiktok_followers')::integer, 0), 0);
  ig integer := greatest(coalesce((new.raw_user_meta_data->>'instagram_followers')::integer, 0), 0);
  followers integer;
  notif_email text := nullif(lower(trim(coalesce(new.raw_user_meta_data->>'notification_email', ''))), '');
  base_slug text := nullif(public.slugify(nm), '');
  final_slug text;
begin
  if source = 'instagram' then followers := ig;
  elsif source = 'both' then followers := tik + ig;
  else followers := tik;
  end if;

  final_slug := coalesce(base_slug, 'creator') || '-' || substr(replace(new.id::text, '-', ''), 1, 6);
  if exists (select 1 from public.creators where circle_slug = final_slug and id <> new.id) then
    final_slug := final_slug || '-' || substr(replace(new.id::text, '-', ''), 7, 6);
  end if;

  insert into public.creators (
    id, creator_name, handle, circle_slug, follower_count, target_count,
    audience_source, tiktok_followers, instagram_followers
  )
  values (
    new.id, nm, h, final_slug, followers,
    ceil(followers * 0.03)::integer,
    case when source in ('tiktok','instagram','both') then source else 'tiktok' end,
    tik, ig
  )
  on conflict (id) do update set
    creator_name = excluded.creator_name,
    handle = excluded.handle,
    follower_count = excluded.follower_count,
    target_count = excluded.target_count,
    audience_source = excluded.audience_source,
    tiktok_followers = excluded.tiktok_followers,
    instagram_followers = excluded.instagram_followers,
    updated_at = now();

  insert into private.creator_auth_identifiers (creator_id, login_handle, auth_email)
  values (new.id, login_h, lower(trim(new.email)))
  on conflict (creator_id) do update set
    login_handle = excluded.login_handle,
    auth_email = excluded.auth_email,
    updated_at = now();

  if notif_email is not null then
    insert into private.creator_notification_targets (creator_id, email)
    values (new.id, notif_email)
    on conflict (creator_id) do update set
      email = excluded.email,
      updated_at = now();
  end if;

  return new;
end;
$$;

insert into private.creator_auth_identifiers (creator_id, login_handle, auth_email)
select u.id,
       lower(trim(regexp_replace(coalesce(u.raw_user_meta_data->>'handle','creator'), '^@', ''))),
       lower(trim(u.email))
from auth.users u
join public.creators c on c.id = u.id
where u.email is not null
on conflict (creator_id) do update set
  login_handle = excluded.login_handle,
  auth_email = excluded.auth_email,
  updated_at = now();

update private.creator_notification_targets t
set email = lower(trim(coalesce(u.raw_user_meta_data->>'notification_email', u.email)))
from auth.users u
where u.id = t.creator_id
  and nullif(trim(coalesce(u.raw_user_meta_data->>'notification_email','')), '') is not null;

create index if not exists creators_audience_source_idx on public.creators(audience_source);

-- Unmask Creator Circle core schema
-- Applied to the dedicated Supabase project on 2026-12-09.

create extension if not exists pgcrypto;

create table if not exists public.creators (
  id uuid primary key references auth.users(id) on delete cascade,
  creator_name text not null,
  handle text,
  circle_slug text not null unique,
  follower_count integer not null default 0 check (follower_count >= 0),
  target_count integer not null default 0 check (target_count >= 0),
  target_rate numeric(5,4) not null default 0.03 check (target_rate > 0 and target_rate <= 1),
  bio text,
  avatar_url text,
  email_notifications_enabled boolean not null default true,
  notification_frequency text not null default 'daily' check (notification_frequency in ('per_registration','daily','off')),
  notification_time time not null default '18:00',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.circle_members (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.creators(id) on delete cascade,
  full_name text not null,
  email text not null,
  whatsapp text,
  interests text[] not null default '{}',
  primary_goal text,
  created_at timestamptz not null default now()
);

create unique index if not exists circle_members_creator_email_unique
  on public.circle_members (creator_id, lower(email));

create index if not exists circle_members_creator_id_created_at_idx
  on public.circle_members (creator_id, created_at desc);

create or replace function public.slugify(input text)
returns text language sql immutable set search_path = public as $$
  select regexp_replace(regexp_replace(lower(trim(input)), '[^a-z0-9]+', '-', 'g'), '(^-|-$)', '', 'g');
$$;

create or replace function public.handle_new_creator()
returns trigger language plpgsql security definer set search_path = public as $$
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
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_creator_created on auth.users;
create trigger on_auth_creator_created after insert on auth.users
for each row execute function public.handle_new_creator();

create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin new.updated_at = now(); return new; end; $$;

drop trigger if exists creators_updated_at on public.creators;
create trigger creators_updated_at before update on public.creators
for each row execute function public.set_updated_at();

alter table public.creators enable row level security;
alter table public.circle_members enable row level security;

drop policy if exists "Creators can read own profile" on public.creators;
create policy "Creators can read own profile" on public.creators for select to authenticated using (auth.uid() = id);

drop policy if exists "Creators can update own profile" on public.creators;
create policy "Creators can update own profile" on public.creators for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "Creators can read own members" on public.circle_members;
create policy "Creators can read own members" on public.circle_members for select to authenticated using (auth.uid() = creator_id);

create or replace function public.get_public_circle(p_slug text)
returns table (
  creator_id uuid, creator_name text, handle text, bio text, circle_slug text,
  follower_count integer, target_count integer, member_count bigint
)
language sql security definer set search_path = public as $$
  select c.id, c.creator_name, c.handle, c.bio, c.circle_slug, c.follower_count, c.target_count, count(cm.id)
  from public.creators c
  left join public.circle_members cm on cm.creator_id = c.id
  where c.circle_slug = p_slug
  group by c.id, c.creator_name, c.handle, c.bio, c.circle_slug, c.follower_count, c.target_count;
$$;

create or replace function public.join_circle(
  p_slug text, p_full_name text, p_email text, p_whatsapp text default null,
  p_interests text[] default '{}', p_primary_goal text default null
)
returns table (already_joined boolean, creator_name text, member_count bigint)
language plpgsql security definer set search_path = public as $$
declare cid uuid; cname text; inserted_id uuid;
begin
  select id, creator_name into cid, cname from public.creators where circle_slug = p_slug;
  if cid is null then raise exception 'Circle not found'; end if;
  insert into public.circle_members (creator_id, full_name, email, whatsapp, interests, primary_goal)
  values (cid, trim(p_full_name), lower(trim(p_email)), nullif(trim(coalesce(p_whatsapp, '')), ''), coalesce(p_interests, '{}'), nullif(trim(coalesce(p_primary_goal, '')), ''))
  on conflict (creator_id, lower(email)) do nothing
  returning id into inserted_id;
  return query select inserted_id is null, cname, (select count(*) from public.circle_members where creator_id = cid);
end;
$$;

revoke all on function public.handle_new_creator() from public, anon, authenticated;
revoke all on function public.get_public_circle(text) from public, authenticated;
revoke all on function public.join_circle(text,text,text,text,text[],text) from public, authenticated;
grant execute on function public.get_public_circle(text) to anon;
grant execute on function public.join_circle(text,text,text,text,text[],text) to anon;

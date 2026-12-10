-- Raise Creator Circle target from 3% to 5%
-- 2026-12-10

alter table public.creators
  alter column target_rate set default 0.05;

update public.creators
set target_rate = 0.05,
    target_count = ceil(follower_count * 0.05)::integer,
    updated_at = now();

create or replace function public.handle_new_creator()
returns trigger
language plpgsql
security definer
set search_path = public, private
as $$
declare
  nm text := coalesce(new.raw_user_meta_data->>'creator_name', 'Creator');
  h text := nullif(trim(coalesce(new.raw_user_meta_data->>'handle', '')), '');
  login_email text := lower(trim(coalesce(new.email, '')));
  source text := coalesce(new.raw_user_meta_data->>'audience_source', 'custom');
  tik integer := greatest(coalesce((new.raw_user_meta_data->>'tiktok_followers')::integer, 0), 0);
  ig integer := greatest(coalesce((new.raw_user_meta_data->>'instagram_followers')::integer, 0), 0);
  followers integer := greatest(coalesce((new.raw_user_meta_data->>'total_followers')::integer, tik + ig), 0);
  social jsonb := coalesce(new.raw_user_meta_data->'social_accounts', '[]'::jsonb);
  base_slug text := coalesce(nullif(public.slugify(nm), ''), 'creator');
  final_slug text := base_slug;
  suffix integer := 2;
  notif_email text := nullif(lower(trim(coalesce(new.raw_user_meta_data->>'notification_email', new.email, ''))), '');
begin
  while exists (select 1 from public.creators where circle_slug = final_slug and id <> new.id) loop
    final_slug := base_slug || '-' || suffix::text;
    suffix := suffix + 1;
  end loop;

  insert into public.creators (
    id, creator_name, handle, circle_slug, follower_count, target_count, target_rate,
    audience_source, tiktok_followers, instagram_followers, social_accounts
  )
  values (
    new.id, nm, h, final_slug, followers, ceil(followers * 0.05)::integer, 0.05,
    case when source in ('tiktok','instagram','both','custom') then source else 'custom' end,
    tik, ig, social
  )
  on conflict (id) do update set
    creator_name = excluded.creator_name,
    handle = excluded.handle,
    follower_count = excluded.follower_count,
    target_count = excluded.target_count,
    target_rate = excluded.target_rate,
    audience_source = excluded.audience_source,
    tiktok_followers = excluded.tiktok_followers,
    instagram_followers = excluded.instagram_followers,
    social_accounts = excluded.social_accounts,
    updated_at = now();

  insert into private.creator_auth_identifiers (creator_id, login_handle, auth_email)
  values (new.id, lower(trim(regexp_replace(coalesce(h, nm), '^@', ''))), login_email)
  on conflict (creator_id) do update set
    login_handle = excluded.login_handle,
    auth_email = excluded.auth_email,
    updated_at = now();

  if notif_email <> '' then
    insert into private.creator_notification_targets (creator_id, email)
    values (new.id, notif_email)
    on conflict (creator_id) do update set
      email = excluded.email,
      updated_at = now();
  end if;

  return new;
end;
$$;

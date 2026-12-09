-- Creator Circle auth, social audiences, clean referral slugs, and join fix
-- 2026-12-09

alter table public.creators
  add column if not exists social_accounts jsonb not null default '[]'::jsonb,
  add column if not exists legacy_slug text;

alter table public.creators drop constraint if exists creators_audience_source_check;
alter table public.creators
  add constraint creators_audience_source_check
  check (audience_source in ('tiktok','instagram','both','custom'));

update public.creators
set social_accounts = case
  when audience_source = 'tiktok' then jsonb_build_array(jsonb_build_object('platform','TikTok','followers',tiktok_followers))
  when audience_source = 'instagram' then jsonb_build_array(jsonb_build_object('platform','Instagram','followers',instagram_followers))
  when audience_source = 'both' then jsonb_build_array(
    jsonb_build_object('platform','TikTok','followers',tiktok_followers),
    jsonb_build_object('platform','Instagram','followers',instagram_followers)
  )
  else coalesce(social_accounts,'[]'::jsonb)
end
where jsonb_array_length(coalesce(social_accounts,'[]'::jsonb)) = 0;

update public.creators set legacy_slug='prev-c3da00'
where creator_name='prev' and circle_slug='prev';

update public.creators set legacy_slug='dunmasker-73b1d3'
where creator_name='dunmasker' and circle_slug='dunmasker';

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
    id, creator_name, handle, circle_slug, follower_count, target_count,
    audience_source, tiktok_followers, instagram_followers, social_accounts
  )
  values (
    new.id, nm, h, final_slug, followers, ceil(followers * 0.03)::integer,
    case when source in ('tiktok','instagram','both','custom') then source else 'custom' end,
    tik, ig, social
  )
  on conflict (id) do update set
    creator_name = excluded.creator_name,
    handle = excluded.handle,
    follower_count = excluded.follower_count,
    target_count = excluded.target_count,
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

create or replace function public.get_public_circle(p_slug text)
returns table (
  creator_id uuid, creator_name text, handle text, bio text, circle_slug text,
  follower_count integer, target_count integer, member_count bigint
)
language sql security definer set search_path = public as $$
  select c.id, c.creator_name, c.handle, c.bio, c.circle_slug,
         c.follower_count, c.target_count, count(cm.id)
  from public.creators c
  left join public.circle_members cm on cm.creator_id = c.id
  where c.circle_slug = p_slug or c.legacy_slug = p_slug
  group by c.id, c.creator_name, c.handle, c.bio, c.circle_slug,
           c.follower_count, c.target_count;
$$;

create or replace function public.join_circle(
  p_slug text, p_full_name text, p_email text, p_whatsapp text default null,
  p_interests text[] default '{}', p_primary_goal text default null
)
returns table (already_joined boolean, creator_name text, member_count bigint)
language plpgsql security definer set search_path = public as $$
declare
  cid uuid;
  cname text;
  inserted_id uuid;
begin
  select c.id, c.creator_name into cid, cname
  from public.creators c
  where c.circle_slug = p_slug or c.legacy_slug = p_slug
  order by case when c.circle_slug = p_slug then 0 else 1 end
  limit 1;

  if cid is null then raise exception 'Circle not found'; end if;

  insert into public.circle_members (
    creator_id, full_name, email, whatsapp, interests, primary_goal
  )
  values (
    cid, trim(p_full_name), lower(trim(p_email)),
    nullif(trim(coalesce(p_whatsapp, '')), ''),
    coalesce(p_interests, '{}'),
    nullif(trim(coalesce(p_primary_goal, '')), '')
  )
  on conflict (creator_id, lower(email)) do nothing
  returning circle_members.id into inserted_id;

  return query
  select inserted_id is null, cname,
         (select count(*) from public.circle_members cm where cm.creator_id = cid);
end;
$$;

revoke all on function public.get_public_circle(text) from public, authenticated;
grant execute on function public.get_public_circle(text) to anon;
revoke all on function public.join_circle(text,text,text,text,text[],text) from public, authenticated;
grant execute on function public.join_circle(text,text,text,text,text[],text) to anon;

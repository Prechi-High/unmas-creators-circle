alter table public.creators
  add column if not exists follower_verification_status text not null default 'unverified',
  add column if not exists followers_verified_at timestamptz;

create table if not exists public.social_connections (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.creators(id) on delete cascade,
  platform text not null check (platform in ('tiktok','instagram')),
  provider_user_id text,
  username text,
  access_token text,
  refresh_token text,
  access_token_expires_at timestamptz,
  refresh_token_expires_at timestamptz,
  scope text,
  verified_followers integer not null default 0,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (creator_id, platform)
);

create table if not exists public.social_oauth_states (
  state text primary key,
  creator_id uuid not null references public.creators(id) on delete cascade,
  platform text not null check (platform in ('tiktok','instagram')),
  expected_handle text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

alter table public.social_connections enable row level security;
alter table public.social_oauth_states enable row level security;

create index if not exists social_oauth_states_expires_idx
  on public.social_oauth_states(expires_at);

create or replace function public.update_social_connection_timestamp()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_social_connections_updated_at on public.social_connections;
create trigger trg_social_connections_updated_at
  before update on public.social_connections
  for each row execute function public.update_social_connection_timestamp();

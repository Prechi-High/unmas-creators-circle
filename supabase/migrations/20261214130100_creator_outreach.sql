-- Creator Outreach admin workspace
create table if not exists public.outreach_contacts (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  full_name text,
  source text default 'manual',
  tags text[] not null default '{}',
  status text not null default 'new' check (status in ('new','contacted','replied','follow_up','official_creator','do_not_contact')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists outreach_contacts_email_uidx on public.outreach_contacts (lower(email));
create table if not exists public.outreach_campaigns (
  id uuid primary key default gen_random_uuid(),
  subject text not null,
  body_html text not null,
  body_text text,
  from_name text not null,
  from_email text not null,
  status text not null default 'draft' check (status in ('draft','sending','sent','partial','failed')),
  total_count integer not null default 0,
  sent_count integer not null default 0,
  failed_count integer not null default 0,
  created_by text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create table if not exists public.outreach_campaign_recipients (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.outreach_campaigns(id) on delete cascade,
  contact_id uuid not null references public.outreach_contacts(id) on delete cascade,
  personalized_subject text,
  personalized_body_html text,
  personalized_body_text text,
  status text not null default 'queued' check (status in ('queued','sent','failed')),
  provider_message_id text,
  error_message text,
  sent_at timestamptz
);
create unique index if not exists outreach_campaign_recipient_uidx on public.outreach_campaign_recipients(campaign_id,contact_id);
create table if not exists public.outreach_messages (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid references public.outreach_contacts(id) on delete set null,
  direction text not null check (direction in ('outbound','inbound')),
  provider_message_id text,
  in_reply_to text,
  thread_key text,
  subject text,
  body_text text,
  body_html text,
  from_email text,
  to_email text,
  received_at timestamptz not null default now(),
  ai_label text,
  ai_summary text,
  ai_confidence numeric,
  ai_analyzed_at timestamptz
);
create index if not exists outreach_messages_contact_idx on public.outreach_messages(contact_id,received_at desc);
create unique index if not exists outreach_messages_provider_uidx on public.outreach_messages(provider_message_id) where provider_message_id is not null;
create table if not exists public.outreach_settings (
  id boolean primary key default true,
  sender_name text not null default 'Unmask',
  sender_email text not null default 'hello@unmaskers.live',
  smtp_host text not null default 'mail.spacemail.com',
  smtp_port integer not null default 465,
  smtp_secure boolean not null default true,
  imap_host text not null default 'mail.spacemail.com',
  imap_port integer not null default 993,
  telegram_chat_id text,
  telegram_enabled boolean not null default false,
  ai_provider text not null default 'gemini',
  ai_model text not null default 'gemini-2.5-flash',
  updated_at timestamptz not null default now()
);
insert into public.outreach_settings(id) values(true) on conflict(id) do nothing;
alter table public.outreach_contacts enable row level security;
alter table public.outreach_campaigns enable row level security;
alter table public.outreach_campaign_recipients enable row level security;
alter table public.outreach_messages enable row level security;
alter table public.outreach_settings enable row level security;
revoke all on table public.outreach_contacts,public.outreach_campaigns,public.outreach_campaign_recipients,public.outreach_messages,public.outreach_settings from anon,authenticated;
grant select,insert,update,delete on table public.outreach_contacts,public.outreach_campaigns,public.outreach_campaign_recipients,public.outreach_messages,public.outreach_settings to service_role;

create table if not exists public.outreach_cron_config (
  id boolean primary key default true,
  secret text not null,
  updated_at timestamptz not null default now()
);
insert into public.outreach_cron_config(id,secret)
values(true,encode(gen_random_bytes(32),'hex'))
on conflict(id) do nothing;
alter table public.outreach_cron_config enable row level security;
revoke all on table public.outreach_cron_config from anon,authenticated;
grant select on table public.outreach_cron_config to service_role;

select cron.unschedule(jobid) from cron.job where jobname='unmask-creator-reply-poll';
select cron.schedule(
  'unmask-creator-reply-poll',
  '*/5 * * * *',
  $$select net.http_post(
    url:='https://kacfixyhebhqwaupppjd.supabase.co/functions/v1/creator-outreach',
    headers:=jsonb_build_object(
      'Content-Type','application/json',
      'x-outreach-cron-secret',(select secret from public.outreach_cron_config where id=true)
    ),
    body:=jsonb_build_object('action','poll_replies')
  ) as request_id;$$
);

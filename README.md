# Unmask Creator Circle

A lightweight pre-launch community tool for Unmask founding creators.

## Core flow

- Creator signs up and gets a unique Circle link.
- Audience joins that Circle through a short waitlist.
- Registrations capture basic intent and interests.
- Creator sees member count, target progress, recent members and audience interests.
- Notification preferences are stored for the email layer.
- Public routes never expose creator/member private data directly; circle lookup and registration use restricted database functions.

## Local setup

1. Copy `.env.example` to `.env.local`.
2. Add the Supabase URL and anon key from the dedicated Supabase project.
3. Run `npm install` then `npm run dev`.

## Email

Outbound creator/member email is intentionally left provider-neutral until the Unmask sending domain/mailbox details are supplied. The UI and notification settings are already in place.
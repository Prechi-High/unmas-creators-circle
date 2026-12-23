import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? serviceKey;

const admin = createClient(supabaseUrl, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
const publicClient = createClient(supabaseUrl, anonKey, { auth: { autoRefreshToken: false, persistSession: false } });

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Content-Type": "application/json",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers });
}

function parseCount(value: unknown) {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
}

function normalizeSocialAccounts(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value
    .map((item: any) => ({
      platform: String(item?.platform ?? "").trim(),
      followers: parseCount(item?.followers),
    }))
    .filter((item) => item.platform && item.followers >= 0);
}

function audienceSource(accounts: Array<{platform:string; followers:number}>) {
  const names = accounts.map((a) => a.platform.toLowerCase());
  const onlyKnown = names.every((name) => name === "tiktok" || name === "instagram");
  if (accounts.length === 1 && names[0] === "tiktok") return "tiktok";
  if (accounts.length === 1 && names[0] === "instagram") return "instagram";
  if (onlyKnown) return "both";
  return "custom";
}

async function sessionFor(email: string, password: string) {
  return await publicClient.auth.signInWithPassword({ email, password });
}

async function creatorForToken(token: string) {
  const { data: userData, error: userError } = await admin.auth.getUser(token);
  if (userError || !userData.user) return { user: null, creator: null, error: userError };
  const { data: creator, error } = await admin.from("creators").select("*").eq("id", userData.user.id).single();
  return { user: userData.user, creator, error };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });

  try {
    const url = new URL(req.url);
    const action = url.searchParams.get("action") || "login";
    const body = req.method === "GET" ? {} : await req.json().catch(() => ({}));

    if (action === "signup") {
      const creatorName = String(body.creator_name ?? "").trim();
      const handle = String(body.handle ?? "").trim();
      const email = String(body.email ?? "").trim().toLowerCase();
      const password = String(body.password ?? "");
      const accounts = normalizeSocialAccounts(body.social_accounts);

      if (creatorName.length < 2) return json({ error: "Enter your creator name." }, 400);
      if (email.length < 5 || !email.includes("@")) return json({ error: "Enter a valid email address." }, 400);
      if (password.length < 6) return json({ error: "Password must be at least 6 characters." }, 400);
      if (!accounts.length) return json({ error: "Add at least one social account." }, 400);
      if (!accounts.some((account) => account.followers > 0)) return json({ error: "Enter a follower count for at least one social account." }, 400);

      const socialSource = audienceSource(accounts);
      const totalFollowers = accounts.reduce((sum, account) => sum + account.followers, 0);
      const tiktokFollowers = accounts.filter((a) => a.platform.toLowerCase() === "tiktok").reduce((sum, a) => sum + a.followers, 0);
      const instagramFollowers = accounts.filter((a) => a.platform.toLowerCase() === "instagram").reduce((sum, a) => sum + a.followers, 0);

      const { data: existingByEmail } = await admin
        .from("creator_auth_identifiers")
        .select("creator_id")
        .eq("auth_email", email)
        .maybeSingle();
      if (existingByEmail) return json({ error: "A Circle already exists for this email. Sign in instead." }, 409);

      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          creator_name: creatorName,
          handle: handle || null,
          audience_source: socialSource,
          social_accounts: accounts,
          total_followers: totalFollowers,
          tiktok_followers: tiktokFollowers,
          instagram_followers: instagramFollowers,
          notification_email: email,
        },
      });

      if (createError || !created.user) {
        return json({ error: createError?.message || "Could not create your Circle." }, 400);
      }

      const { data: signed, error: loginError } = await sessionFor(email, password);
      if (loginError || !signed.session) {
        return json({ error: loginError?.message || "Circle created. Please sign in with your email." }, 400);
      }

      const { data: creator } = await admin.from("creators").select("*").eq("id", created.user.id).single();
      return json({ session: signed.session, creator });
    }

    if (action === "admin-delete-circle") {
      const adminEmail = String(body.admin_email ?? "").trim().toLowerCase();
      const adminPassword = String(body.admin_password ?? "");
      const creatorId = String(body.creator_id ?? "").trim();
      if (!adminEmail || !adminPassword || !creatorId) return json({ error: "Missing admin credentials or Circle." }, 400);

      const { data: adminCheck, error: adminCheckError } = await admin.rpc("creator_circle_admin_overview", {
        p_email: adminEmail,
        p_password: adminPassword,
      });
      if (adminCheckError || !adminCheck) return json({ error: "Email or password is incorrect." }, 401);

      const { data: creator, error: creatorError } = await admin.from("creators").select("id").eq("id", creatorId).maybeSingle();
      if (creatorError) return json({ error: creatorError.message }, 400);
      if (!creator) return json({ error: "Circle not found." }, 404);

      const { error: deleteError } = await admin.from("creators").delete().eq("id", creatorId);
      if (deleteError) return json({ error: deleteError.message }, 400);

      const { error: authDeleteError } = await admin.auth.admin.deleteUser(creatorId);
      if (authDeleteError && !/not found/i.test(authDeleteError.message)) return json({ error: authDeleteError.message }, 400);
      return json({ ok: true });
    }

    if (action === "forgot-password") {
      const email = String(body.email ?? "").trim().toLowerCase();
      if (email.length < 5 || !email.includes("@")) return json({ error: "Enter a valid email address." }, 400);

      // Creator emails live in Supabase Auth (auth.users), not in a public
      // creator_auth_identifiers table. Search Auth directly with the service-role
      // client so this check works against the actual source of truth.
      let accountExists = false;
      for (let page = 1; page <= 10 && !accountExists; page += 1) {
        const { data: usersPage, error: usersError } = await admin.auth.admin.listUsers({
          page,
          perPage: 1000,
        });
        if (usersError) return json({ error: "Could not verify that email address right now." }, 500);
        accountExists = Boolean(usersPage.users.some((user) => (user.email ?? "").trim().toLowerCase() === email));
        if (usersPage.users.length < 1000) break;
      }

      if (!accountExists) return json({ ok: true, account_exists: false });

      const redirectTo = String(body.redirect_to ?? "https://circle.unmaskers.live/reset-password");
      const { data: recovery, error: linkError } = await admin.auth.admin.generateLink({
        type: "recovery",
        email,
        options: { redirectTo },
      });
      if (linkError || !recovery?.properties?.action_link) {
        return json({ error: linkError?.message || "Could not create a password reset link." }, 400);
      }

      // Supabase generates the recovery token, but email delivery is handled
      // by Unmask's existing custom SMTP on Vercel. Supabase does not send this email.
      const emailEndpoint = "https://circle.unmaskers.live/api/password-reset-email";
      const emailResponse = await fetch(emailEndpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${serviceKey}`,
        },
        body: JSON.stringify({ email, action_link: recovery.properties.action_link }),
      });
      if (!emailResponse.ok) {
        const emailError = await emailResponse.json().catch(() => ({}));
        return json({ error: emailError?.error || "Email delivery failed." }, 500);
      }

      return json({ ok: true, account_exists: true });
    }

    if (action === "login") {
      const email = String(body.email ?? "").trim().toLowerCase();
      const password = String(body.password ?? "");
      if (!email || !password) return json({ error: "Enter your email and password." }, 400);

      const { data: signed, error: loginError } = await sessionFor(email, password);
      if (loginError || !signed.session) return json({ error: "Email or password is incorrect." }, 401);

      const { data: creator } = await admin.from("creators").select("*").eq("id", signed.user?.id || "").single();
      return json({ session: signed.session, creator });
    }

    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (!token) return json({ error: "Not signed in." }, 401);

    if (action === "me") {
      const result = await creatorForToken(token);
      if (result.error || !result.creator) return json({ error: "Session expired." }, 401);
      const { data: members, error: membersError } = await admin
        .from("circle_members")
        .select("*")
        .eq("creator_id", result.creator.id)
        .order("created_at", { ascending: false })
        .limit(100);
      return json({ creator: result.creator, members: members || [], members_error: membersError?.message || null });
    }

    if (action === "update") {
      const result = await creatorForToken(token);
      if (result.error || !result.creator) return json({ error: "Session expired." }, 401);
      const patch: Record<string, unknown> = {};
      if (body.target_count !== undefined) patch.target_count = Math.max(1, Math.floor(Number(body.target_count) || 1));
      if (body.email_notifications_enabled !== undefined) patch.email_notifications_enabled = Boolean(body.email_notifications_enabled);
      if (["per_registration", "daily", "off"].includes(body.notification_frequency)) patch.notification_frequency = body.notification_frequency;
      if (typeof body.notification_time === "string" && /^\d{2}:\d{2}/.test(body.notification_time)) patch.notification_time = body.notification_time.slice(0, 5);
      const { data: updated, error } = await admin.from("creators").update(patch).eq("id", result.creator.id).select("*").single();
      if (error) return json({ error: error.message }, 400);
      return json({ creator: updated });
    }

    return json({ error: "Unknown action." }, 404);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Unexpected error." }, 500);
  }
});
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const appOrigin = Deno.env.get("APP_ORIGIN") || "https://circle.unmaskers.live";
const redirectUri = Deno.env.get("SOCIAL_VERIFY_REDIRECT_URI") ||
  `${supabaseUrl}/functions/v1/social-verify`;

const admin = createClient(supabaseUrl, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Content-Type": "application/json",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers });
}

function redirect(path: string) {
  return Response.redirect(`${appOrigin}${path}`, 302);
}

function bearer(req: Request) {
  return (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
}

async function currentUser(req: Request) {
  const token = bearer(req);
  if (!token) return null;
  const { data, error } = await admin.auth.getUser(token);
  return error || !data.user ? null : data.user;
}

function normalizeHandle(value: unknown) {
  return String(value ?? "").trim().replace(/^@+/, "").toLowerCase();
}

function getAccountHandle(accounts: any[], platform: string, fallback: string) {
  const account = accounts.find((item) => String(item?.platform || "").toLowerCase() === platform);
  return normalizeHandle(account?.handle || fallback);
}

async function creatorRow(creatorId: string) {
  const { data, error } = await admin.from("creators").select("*").eq("id", creatorId).single();
  if (error || !data) throw new Error("Creator account not found.");
  return data;
}

async function upsertState(creatorId: string, platform: string, expectedHandle: string) {
  const state = `${crypto.randomUUID()}-${crypto.randomUUID()}`;
  const { error } = await admin.from("social_oauth_states").insert({
    state,
    creator_id: creatorId,
    platform,
    expected_handle: expectedHandle || null,
    expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
  });
  if (error) throw new Error(error.message);
  return state;
}

function configured(platform: string) {
  if (platform === "tiktok") {
    return Boolean(Deno.env.get("TIKTOK_CLIENT_KEY") && Deno.env.get("TIKTOK_CLIENT_SECRET"));
  }
  return Boolean(Deno.env.get("INSTAGRAM_CLIENT_ID") && Deno.env.get("INSTAGRAM_CLIENT_SECRET"));
}

function startUrl(platform: string, state: string) {
  if (platform === "tiktok") {
    const clientKey = Deno.env.get("TIKTOK_CLIENT_KEY")!;
    const params = new URLSearchParams({
      client_key: clientKey,
      response_type: "code",
      scope: "user.info.basic,user.info.profile,user.info.stats",
      redirect_uri: redirectUri,
      state,
    });
    return `https://www.tiktok.com/v2/auth/authorize/?${params.toString()}`;
  }

  const clientId = Deno.env.get("INSTAGRAM_CLIENT_ID")!;
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "instagram_business_basic",
    state,
  });
  return `https://www.instagram.com/oauth/authorize?${params.toString()}`;
}

async function exchangeTikTokCode(code: string) {
  const body = new URLSearchParams({
    client_key: Deno.env.get("TIKTOK_CLIENT_KEY")!,
    client_secret: Deno.env.get("TIKTOK_CLIENT_SECRET")!,
    code,
    grant_type: "authorization_code",
    redirect_uri: redirectUri,
  });
  const response = await fetch("https://open.tiktokapis.com/v2/oauth/token/", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "Cache-Control": "no-cache",
    },
    body,
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.error) throw new Error(payload.error_description || payload.error || "TikTok authorization failed.");
  return payload;
}

async function refreshTikTok(refreshToken: string) {
  const body = new URLSearchParams({
    client_key: Deno.env.get("TIKTOK_CLIENT_KEY")!,
    client_secret: Deno.env.get("TIKTOK_CLIENT_SECRET")!,
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  });
  const response = await fetch("https://open.tiktokapis.com/v2/oauth/token/", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "Cache-Control": "no-cache",
    },
    body,
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.error) throw new Error(payload.error_description || payload.error || "TikTok token refresh failed.");
  return payload;
}

async function readTikTok(accessToken: string) {
  const fields = [
    "open_id",
    "username",
    "display_name",
    "avatar_url",
    "is_verified",
    "follower_count",
  ].join(",");
  const response = await fetch(`https://open.tiktokapis.com/v2/user/info/?fields=${encodeURIComponent(fields)}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.error?.code && payload.error.code !== "ok") {
    throw new Error(payload.error?.message || "Could not read TikTok follower data.");
  }
  return payload.data?.user || {};
}

async function exchangeInstagramCode(code: string) {
  const form = new FormData();
  form.append("client_id", Deno.env.get("INSTAGRAM_CLIENT_ID")!);
  form.append("client_secret", Deno.env.get("INSTAGRAM_CLIENT_SECRET")!);
  form.append("grant_type", "authorization_code");
  form.append("redirect_uri", redirectUri);
  form.append("code", code);
  const response = await fetch("https://api.instagram.com/oauth/access_token", { method: "POST", body: form });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.error_type || payload.error_message) {
    throw new Error(payload.error_message || "Instagram authorization failed.");
  }
  return payload;
}

async function longLivedInstagram(shortToken: string) {
  const params = new URLSearchParams({
    grant_type: "ig_exchange_token",
    client_secret: Deno.env.get("INSTAGRAM_CLIENT_SECRET")!,
    access_token: shortToken,
  });
  const response = await fetch(`https://graph.instagram.com/access_token?${params.toString()}`);
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.error) {
    throw new Error(payload.error?.message || "Could not create the Instagram long-lived token.");
  }
  return payload;
}

async function refreshInstagram(token: string) {
  const params = new URLSearchParams({
    grant_type: "ig_refresh_token",
    access_token: token,
  });
  const response = await fetch(`https://graph.instagram.com/refresh_access_token?${params.toString()}`);
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.error) {
    throw new Error(payload.error?.message || "Instagram token refresh failed.");
  }
  return payload;
}

async function readInstagram(accessToken: string) {
  const params = new URLSearchParams({
    fields: "user_id,username,name,profile_picture_url,followers_count",
    access_token: accessToken,
  });
  const response = await fetch(`https://graph.instagram.com/me?${params.toString()}`);
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.error) {
    throw new Error(payload.error?.message || "Could not read Instagram follower data.");
  }
  return payload;
}

async function syncVerifiedAccount(
  creator: any,
  platform: "tiktok" | "instagram",
  profile: any,
  tokenData: any,
  expectedHandle: string,
) {
  const actualHandle = normalizeHandle(profile.username);
  if (!actualHandle) throw new Error(`${platform} did not return a username.`);
  if (expectedHandle && actualHandle !== expectedHandle) {
    throw new Error(`The connected ${platform} account @${actualHandle} does not match the handle you entered (@${expectedHandle}).`);
  }

  const followerCount = Math.max(0, Math.floor(Number(
    platform === "tiktok" ? profile.follower_count : profile.followers_count
  ) || 0));

  const accessTokenExpiresAt = tokenData.expires_in
    ? new Date(Date.now() + Number(tokenData.expires_in) * 1000).toISOString()
    : null;
  const refreshTokenExpiresAt = tokenData.refresh_expires_in
    ? new Date(Date.now() + Number(tokenData.refresh_expires_in) * 1000).toISOString()
    : null;

  const connection = {
    creator_id: creator.id,
    platform,
    provider_user_id: String(platform === "tiktok" ? profile.open_id || "" : profile.user_id || ""),
    username: actualHandle,
    access_token: tokenData.access_token,
    refresh_token: tokenData.refresh_token || null,
    access_token_expires_at: accessTokenExpiresAt,
    refresh_token_expires_at: refreshTokenExpiresAt,
    scope: tokenData.scope || null,
    verified_followers: followerCount,
    verified_at: new Date().toISOString(),
  };

  const { error: connectionError } = await admin.from("social_connections").upsert(connection, { onConflict: "creator_id,platform" });
  if (connectionError) throw new Error(connectionError.message);

  const accounts = Array.isArray(creator.social_accounts) ? [...creator.social_accounts] : [];
  const nextAccounts = accounts.map((account: any) => {
    if (String(account?.platform || "").toLowerCase() !== platform) return account;
    return {
      ...account,
      handle: actualHandle,
      followers: followerCount,
      verified: true,
      verifiedFollowers: followerCount,
      providerUserId: connection.provider_user_id,
      lastVerifiedAt: connection.verified_at,
    };
  });

  const verifiedAccounts = nextAccounts.filter((account: any) => account?.handle && account?.verified);
  const totalFollowers = nextAccounts.reduce((sum: number, account: any) => {
    return sum + Math.max(0, Number(account?.verified && account?.verifiedFollowers != null ? account.verifiedFollowers : account?.followers || 0));
  }, 0);

  const tiktokFollowers = nextAccounts
    .filter((account: any) => String(account?.platform || "").toLowerCase() === "tiktok")
    .reduce((sum: number, account: any) => sum + Math.max(0, Number(account?.verified ? account?.verifiedFollowers ?? account?.followers ?? 0 : account?.followers ?? 0)), 0);
  const instagramFollowers = nextAccounts
    .filter((account: any) => String(account?.platform || "").toLowerCase() === "instagram")
    .reduce((sum: number, account: any) => sum + Math.max(0, Number(account?.verified ? account?.verifiedFollowers ?? account?.followers ?? 0 : account?.followers ?? 0)), 0);

  const status = verifiedAccounts.length === 0
    ? "unverified"
    : verifiedAccounts.length === nextAccounts.filter((account: any) => account?.handle).length
      ? "verified"
      : "partial";

  const { error: creatorError } = await admin.from("creators").update({
    social_accounts: nextAccounts,
    follower_count: totalFollowers,
    tiktok_followers: tiktokFollowers,
    instagram_followers: instagramFollowers,
    follower_verification_status: status,
    followers_verified_at: new Date().toISOString(),
  }).eq("id", creator.id);

  if (creatorError) throw new Error(creatorError.message);

  return { followerCount, username: actualHandle, status };
}

async function refreshConnection(creator: any, connection: any) {
  let tokenData = {
    access_token: connection.access_token,
    refresh_token: connection.refresh_token,
    expires_in: connection.access_token_expires_at ? Math.floor((new Date(connection.access_token_expires_at).getTime() - Date.now()) / 1000) : 0,
    refresh_expires_in: connection.refresh_token_expires_at ? Math.floor((new Date(connection.refresh_token_expires_at).getTime() - Date.now()) / 1000) : 0,
    scope: connection.scope || "",
  };

  if (connection.platform === "tiktok" && tokenData.expires_in < 1800 && connection.refresh_token) {
    const refreshed = await refreshTikTok(connection.refresh_token);
    tokenData = { ...tokenData, ...refreshed };
  } else if (connection.platform === "instagram" && tokenData.expires_in < 14 * 24 * 3600) {
    const refreshed = await refreshInstagram(connection.access_token);
    tokenData = { ...tokenData, ...refreshed, refresh_token: connection.refresh_token };
  }

  const profile = connection.platform === "tiktok"
    ? await readTikTok(tokenData.access_token)
    : await readInstagram(tokenData.access_token);

  const expected = getAccountHandle(Array.isArray(creator.social_accounts) ? creator.social_accounts : [], connection.platform, connection.platform === "tiktok" ? creator.handle || "" : "");
  return await syncVerifiedAccount(creator, connection.platform, profile, tokenData, expected);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });

  try {
    const url = new URL(req.url);
    const action = url.searchParams.get("action") || "callback";
    const platform = (url.searchParams.get("platform") || "").toLowerCase();

    if (action === "callback") {
      const state = url.searchParams.get("state") || "";
      const code = url.searchParams.get("code") || "";
      const providerError = url.searchParams.get("error") || url.searchParams.get("error_type");
      if (providerError) return redirect(`/dashboard?social_verification=error&message=${encodeURIComponent(providerError)}`);
      if (!state || !code) return redirect("/dashboard?social_verification=error&message=Missing+authorization+response");

      const { data: stateRow, error: stateError } = await admin
        .from("social_oauth_states")
        .select("*")
        .eq("state", state)
        .gt("expires_at", new Date().toISOString())
        .maybeSingle();
      if (stateError || !stateRow) return redirect("/dashboard?social_verification=error&message=Authorization+state+expired");

      await admin.from("social_oauth_states").delete().eq("state", state);

      const creator = await creatorRow(stateRow.creator_id);
      const selectedPlatform = stateRow.platform as "tiktok" | "instagram";

      try {
        if (selectedPlatform === "tiktok") {
          const tokenData = await exchangeTikTokCode(code);
          const profile = await readTikTok(tokenData.access_token);
          await syncVerifiedAccount(creator, "tiktok", profile, tokenData, normalizeHandle(stateRow.expected_handle));
        } else {
          const shortToken = await exchangeInstagramCode(code);
          const longToken = await longLivedInstagram(shortToken.access_token);
          const tokenData = { ...shortToken, ...longToken };
          const profile = await readInstagram(longToken.access_token);
          await syncVerifiedAccount(creator, "instagram", profile, tokenData, normalizeHandle(stateRow.expected_handle));
        }
      } catch (err) {
        return redirect(`/dashboard?social_verification=error&platform=${selectedPlatform}&message=${encodeURIComponent(err instanceof Error ? err.message : "Verification failed")}`);
      }

      return redirect(`/dashboard?social_verification=success&platform=${selectedPlatform}`);
    }

    const user = await currentUser(req);
    if (!user) return json({ error: "Not signed in." }, 401);

    if (action === "start") {
      if (!["tiktok", "instagram"].includes(platform)) return json({ error: "Unsupported platform." }, 400);
      if (!configured(platform)) return json({ error: `${platform} verification is not configured yet.` }, 503);

      const creator = await creatorRow(user.id);
      const accounts = Array.isArray(creator.social_accounts) ? creator.social_accounts : [];
      const expectedHandle = getAccountHandle(accounts, platform, creator.handle || "");
      const state = await upsertState(user.id, platform, expectedHandle);
      return json({ url: startUrl(platform, state) });
    }

    if (action === "refresh" || action === "auto-refresh") {
      const creator = await creatorRow(user.id);
      const { data: connections, error } = await admin.from("social_connections").select("*").eq("creator_id", user.id);
      if (error) return json({ error: error.message }, 500);

      const results = [];
      for (const connection of connections || []) {
        if (action === "auto-refresh" && connection.verified_at && Date.now() - new Date(connection.verified_at).getTime() < 6 * 3600 * 1000) {
          continue;
        }
        try {
          results.push({
            platform: connection.platform,
            ...(await refreshConnection(creator, connection)),
          });
        } catch (err) {
          results.push({
            platform: connection.platform,
            error: err instanceof Error ? err.message : "Verification refresh failed.",
          });
        }
      }
      return json({ results });
    }

    if (action === "status") {
      const creator = await creatorRow(user.id);
      const { data: connections, error } = await admin
        .from("social_connections")
        .select("platform,username,verified_followers,verified_at,access_token_expires_at,scope")
        .eq("creator_id", user.id);
      if (error) return json({ error: error.message }, 500);
      return json({
        status: creator.follower_verification_status,
        verifiedAt: creator.followers_verified_at,
        connections: connections || [],
      });
    }

    return json({ error: "Unknown action." }, 404);
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : "Unexpected error." }, 500);
  }
});
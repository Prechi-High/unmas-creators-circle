import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = "https://kacfixyhebhqwaupppjd.supabase.co";
const RESET_PAGE = "https://circle.unmaskers.live/reset-password";

function safeToken(value: string | null) {
  return !!value && /^[A-Za-z0-9._~-]+$/.test(value);
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "GET") return res.status(405).send("Method not allowed");

  const tokenHash = typeof req.query.token_hash === "string" ? req.query.token_hash : "";
  const type = typeof req.query.type === "string" ? req.query.type : "recovery";

  if (type !== "recovery" || !safeToken(tokenHash)) {
    return res.status(400).send("This password reset link is invalid.");
  }

  const anonKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
  if (!anonKey) return res.status(500).send("Password reset is temporarily unavailable.");

  const supabase = createClient(SUPABASE_URL, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data, error } = await supabase.auth.verifyOtp({
    token_hash: tokenHash,
    type: "recovery",
  });

  if (error || !data.session) {
    return res.status(400).send("This password reset link is invalid or has expired.");
  }

  const params = new URLSearchParams({
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
    expires_in: String(data.session.expires_in ?? 3600),
    token_type: data.session.token_type ?? "bearer",
    type: "recovery",
  });

  return res.redirect(302, RESET_PAGE + "#" + params.toString());
}

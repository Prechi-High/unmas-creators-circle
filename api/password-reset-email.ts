import type { VercelRequest, VercelResponse } from "@vercel/node";
import nodemailer from "nodemailer";

const SUPABASE_URL = "https://kacfixyhebhqwaupppjd.supabase.co";
const RESET_REDIRECT = "https://circle.unmaskers.live/reset-password";

function transporter() {
  const password = process.env.SPACEMAIL_PASSWORD;
  const user = process.env.SPACEMAIL_USER || "hello@unmaskers.live";
  const host = process.env.SPACEMAIL_HOST || "mail.spacemail.com";
  const port = Number(process.env.SPACEMAIL_PORT || "465");
  if (!password) throw new Error("Spaceship SMTP password is not configured");
  return nodemailer.createTransport({ host, port, secure: port === 465, auth: { user, pass: password } });
}

function validEmail(value: unknown): value is string {
  return typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function safeActionLink(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const link = new URL(value);
    const expected = new URL(SUPABASE_URL);
    // The link is generated server-side by Supabase Admin and is only accepted
    // here after the caller proves possession of the service-role key. We only
    // require that it is a Supabase Auth verification link; we do not depend on
    // the exact query-string encoding of redirect_to.
    return link.origin === expected.origin && link.pathname === "/auth/v1/verify";
  } catch {
    return false;
  }
}

async function validateServiceKey(token: string) {
  const response = await fetch(SUPABASE_URL + "/auth/v1/admin/users?page=1&per_page=1", {
    headers: { apikey: token, Authorization: `Bearer ${token}` },
  });
  return response.ok;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const token = typeof req.headers.authorization === "string"
    ? req.headers.authorization.replace(/^Bearer\s+/i, "").trim()
    : "";
  if (!token || !(await validateServiceKey(token))) return res.status(401).json({ error: "Unauthorized" });

  const body = req.body || {};
  const email = String(body.email ?? "").trim().toLowerCase();
  const actionLink = body.action_link;
  if (!validEmail(email) || !safeActionLink(actionLink)) return res.status(400).json({ error: "Invalid password reset request." });

  // Keep the email link on the production domain. This avoids Supabase's
  // fallback Site URL (which may still be localhost) entirely.
  const generatedUrl = new URL(actionLink);
  const tokenHash = generatedUrl.searchParams.get("token");
  if (!tokenHash) return res.status(400).json({ error: "Invalid password reset link." });
  const customResetLink =
    "https://circle.unmaskers.live/api/password-reset-redirect?token_hash=" +
    encodeURIComponent(tokenHash) + "&type=recovery";

  try {
    const mailer = transporter();
    const from = process.env.SPACEMAIL_FROM || "Unmask <hello@unmaskers.live>";
    await mailer.sendMail({
      from,
      to: email,
      subject: "Reset your Unmask Creator Circle password",
      text: `We received a request to reset your Unmask Creator Circle password.

Reset your password here:
${customResetLink}

If you didn't request this, you can safely ignore this email.

— Team Unmask
`,
      html: `<!doctype html><html><body style="margin:0;background:#fff7f8;font-family:Arial,sans-serif;color:#21181b"><div style="max-width:620px;margin:0 auto;padding:48px 22px"><div style="background:#fff;border:1px solid #eadfe2;border-radius:24px;padding:34px"><div style="font-size:11px;letter-spacing:.16em;font-weight:700;color:#650013">UNMASK CREATOR CIRCLE</div><h1 style="font-size:34px;line-height:1.1;margin:14px 0 16px">Reset your password</h1><p style="font-size:16px;line-height:1.7;color:#766a6e">We received a request to reset your password. Follow the button below to choose a new one.</p><p style="margin:28px 0"><a href="${customResetLink}" style="display:inline-block;background:#650013;color:#fff;text-decoration:none;padding:14px 20px;border-radius:12px;font-weight:700">Reset password</a></p><p style="font-size:14px;line-height:1.7;color:#9a8c91">If you didn't request this, you can safely ignore this email.</p><p style="font-size:13px;line-height:1.6;color:#9a8c91;margin-top:28px">— Team Unmask</p></div></div></body></html>`,
    });
    return res.status(200).json({ ok: true });
  } catch (error) {
    console.error("creator password reset email error", error instanceof Error ? error.message : error);
    return res.status(500).json({ error: "Email delivery failed" });
  }
}

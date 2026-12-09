import type { VercelRequest, VercelResponse } from "@vercel/node";
import nodemailer from "nodemailer";

type Body = {
  email?: string;
  fullName?: string;
  creatorName?: string;
  circleSlug?: string;
  memberCount?: number;
};

function isEmail(value: unknown): value is string {
  return typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  try {
    const { email, fullName, creatorName, circleSlug, memberCount } = (req.body || {}) as Body;
    if (!isEmail(email) || !fullName || !creatorName || !circleSlug) {
      return res.status(400).json({ error: "Missing required email details" });
    }

    const password = process.env.SPACEMAIL_PASSWORD;
    const user = process.env.SPACEMAIL_USER || "hello@unmaskers.live";
    const host = process.env.SPACEMAIL_HOST || "mail.spacemail.com";
    const port = Number(process.env.SPACEMAIL_PORT || "465");
    const from = process.env.SPACEMAIL_FROM || "Unmask <hello@unmaskers.live>";

    if (!password) return res.status(500).json({ error: "Mail service is not configured" });

    const transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass: password },
    });

    const circleUrl = `${process.env.NEXT_PUBLIC_APP_URL || "https://circle.unmaskers.live"}/circle/${encodeURIComponent(circleSlug)}`;
    const countText = typeof memberCount === "number"
      ? `There are now ${new Intl.NumberFormat("en-NG").format(memberCount)} people waiting with you.`
      : "Your place is saved.";

    await transporter.sendMail({
      from,
      to: email,
      subject: `Welcome to ${creatorName}'s Circle on Unmask 🤍`,
      text: `Hi ${fullName},\n\nYou've successfully joined ${creatorName}'s Circle on Unmask.\n\n${countText}\n\nWe're building something different around the way people discover, experience and talk about products, routines and communities. We'll keep you updated as we get closer to launch.\n\nYour Circle: ${circleUrl}\n\nSee you inside.\n— Team Unmask\n`,
      html: `<!doctype html><html><body style="margin:0;background:#fff7f8;font-family:Arial,sans-serif;color:#21181b"><div style="max-width:620px;margin:0 auto;padding:48px 22px"><div style="background:#fff;border:1px solid #eadfe2;border-radius:24px;padding:34px"><div style="font-size:11px;letter-spacing:.16em;font-weight:700;color:#650013">UNMASK CREATOR CIRCLE</div><h1 style="font-size:34px;line-height:1.1;margin:14px 0 10px">Welcome to ${creatorName}'s Circle 🤍</h1><p style="font-size:16px;line-height:1.7;color:#766a6e">Hi ${fullName}, you've successfully joined the Circle. ${countText}</p><p style="font-size:16px;line-height:1.7;color:#766a6e">We're building something different around the way people discover, experience and talk about products, routines and communities. We'll keep you updated as we get closer to launch.</p><a href="${circleUrl}" style="display:inline-block;background:#650013;color:#fff;text-decoration:none;padding:13px 18px;border-radius:12px;font-weight:700">View the Circle</a><p style="font-size:13px;line-height:1.6;color:#9a8c91;margin-top:28px">— Team Unmask</p></div></div></body></html>`,
    });

    return res.status(200).json({ ok: true });
  } catch (error) {
    console.error("circle welcome email error", error);
    return res.status(500).json({ error: "Unable to send welcome email" });
  }
}

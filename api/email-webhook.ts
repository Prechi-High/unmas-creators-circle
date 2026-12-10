import type { VercelRequest, VercelResponse } from "@vercel/node";
import nodemailer from "nodemailer";
import crypto from "node:crypto";

type Event =
  | {
      type: "member_welcome";
      member_email: string;
      member_name: string;
      creator_name: string;
      circle_slug: string;
      member_count: number;
    }
  | {
      type: "member_joined";
      creator_email: string;
      creator_name: string;
      creator_handle?: string | null;
      circle_slug: string;
      member_name: string;
      member_interests: string[];
      member_goal?: string;
      member_count: number;
      notification_frequency: "per_registration" | "daily" | "off";
      email_notifications_enabled: boolean;
    }
  | {
      type: "creator_daily_summary";
      creator_email: string;
      creator_name: string;
      circle_slug: string;
      member_count: number;
      target_count: number;
      top_interests: Array<{ interest: string; count: number }>;
    };

function safeEqual(a: string, b: string) {
  const aa = Buffer.from(a);
  const bb = Buffer.from(b);
  return aa.length === bb.length && crypto.timingSafeEqual(aa, bb);
}

function validEmail(value: unknown): value is string {
  return typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function baseUrl() {
  return process.env.NEXT_PUBLIC_APP_URL || "https://circle.unmaskers.live";
}

function transporter() {
  const password = process.env.SPACEMAIL_PASSWORD;
  const user = process.env.SPACEMAIL_USER || "hello@unmaskers.live";
  const host = process.env.SPACEMAIL_HOST || "mail.spacemail.com";
  const port = Number(process.env.SPACEMAIL_PORT || "465");
  if (!password) throw new Error("Spaceship SMTP password is not configured");
  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass: password },
  });
}

async function send(event: Event) {
  const from = process.env.SPACEMAIL_FROM || "Unmask <hello@unmaskers.live>";
  const mailer = transporter();

  if (event.type === "member_welcome") {
    const circleUrl = `${baseUrl()}/circle/${encodeURIComponent(event.circle_slug)}`;
    const waitingSentence = event.member_count === 1 ? "There is now 1 person waiting with you." : `There are now ${new Intl.NumberFormat("en-NG").format(event.member_count)} people waiting with you.`;
    const logoUrl = "https://circle.unmaskers.live/unmask-logo-exact.svg";
    await mailer.sendMail({
      from,
      to: event.member_email,
      subject: `Welcome to ${event.creator_name}'s Circle on Unmask 🤍`,
      text: `Hi ${event.member_name},\n\nYou've successfully joined ${event.creator_name}'s Circle on Unmask.\n\n${waitingSentence}\n\nWe're building something different around the way people discover, experience and talk about products, routines and communities. We'll keep you updated as we get closer to launch.\n\nYour Circle: ${circleUrl}\n\nSee you inside.\n— Team Unmask\n`,
      html: `<!doctype html><html><body style="margin:0;background:#fff7f8;font-family:Arial,sans-serif;color:#21181b"><div style="max-width:620px;margin:0 auto;padding:48px 22px"><div style="background:#fff;border:1px solid #eadfe2;border-radius:24px;padding:34px"><div style="text-align:center;margin:0 0 22px"><img src="${logoUrl}" width="76" height="76" alt="Unmask" style="display:inline-block;width:76px;height:76px;object-fit:contain;border:0" /></div><div style="font-size:11px;letter-spacing:.16em;font-weight:700;color:#650013">UNMASK CREATOR CIRCLE</div><h1 style="font-size:34px;line-height:1.1;margin:14px 0 10px">Welcome to ${event.creator_name}'s Circle 🤍</h1><p style="font-size:16px;line-height:1.7;color:#766a6e">Hi ${event.member_name}, you've successfully joined the Circle. There are now ${waitingSentence}.</p><p style="font-size:16px;line-height:1.7;color:#766a6e">We're building something different around the way people discover, experience and talk about products, routines and communities. We'll keep you updated as we get closer to launch.</p><a href="${circleUrl}" style="display:inline-block;background:#650013;color:#fff;text-decoration:none;padding:13px 18px;border-radius:12px;font-weight:700">View the Circle</a><p style="font-size:13px;line-height:1.6;color:#9a8c91;margin-top:28px">— Team Unmask</p></div></div></body></html>`,
    });
    return;
  }

  if (event.type === "member_joined") {
    if (!event.email_notifications_enabled || event.notification_frequency !== "per_registration" || !validEmail(event.creator_email)) return;
    const circleUrl = `${baseUrl()}/circle/${encodeURIComponent(event.circle_slug)}`;
    const interests = event.member_interests?.length ? event.member_interests.join(" · ") : "No interests selected";
    await mailer.sendMail({
      from,
      to: event.creator_email,
      subject: `New person joined ${event.creator_name}'s Circle 🤍`,
      text: `Hi ${event.creator_name},\n\n${event.member_name} just joined your Circle on Unmask.\n\nTotal waiting: ${event.member_count}\nInterests: ${interests}\nGoal: ${event.member_goal || "Not provided"}\n\nView your Circle dashboard: ${baseUrl()}/dashboard\n\n— Team Unmask\n`,
      html: `<!doctype html><html><body style="margin:0;background:#fff7f8;font-family:Arial,sans-serif;color:#21181b"><div style="max-width:620px;margin:0 auto;padding:48px 22px"><div style="background:#fff;border:1px solid #eadfe2;border-radius:24px;padding:34px"><div style="font-size:11px;letter-spacing:.16em;font-weight:700;color:#650013">YOUR CIRCLE IS GROWING</div><h1 style="font-size:32px;line-height:1.15;margin:14px 0">Someone just joined 🤍</h1><p style="font-size:16px;line-height:1.7;color:#766a6e"><strong>${event.member_name}</strong> just joined ${event.creator_name}'s Circle.</p><div style="background:#fcf7f8;border-radius:16px;padding:18px;margin:20px 0"><p style="margin:0 0 8px"><strong>${event.member_count}</strong> people are now waiting.</p><p style="margin:4px 0;color:#766a6e">Interested in: ${interests}</p><p style="margin:4px 0;color:#766a6e">Goal: ${event.member_goal || "Not provided"}</p></div><a href="${baseUrl()}/dashboard" style="display:inline-block;background:#650013;color:#fff;text-decoration:none;padding:13px 18px;border-radius:12px;font-weight:700">Open dashboard</a><p style="font-size:13px;line-height:1.6;color:#9a8c91;margin-top:28px">— Team Unmask</p></div></div></body></html>`,
    });
    return;
  }

  if (event.type === "creator_daily_summary") {
    if (!validEmail(event.creator_email)) return;
    const target = Math.max(event.target_count, 1);
    const progress = Math.min(100, Math.round((event.member_count / target) * 100));
    const interests = (event.top_interests || []).slice(0, 6);
    const interestText = interests.length ? interests.map((x) => `${x.interest}: ${x.count}`).join("\n") : "No interest data yet";
    await mailer.sendMail({
      from,
      to: event.creator_email,
      subject: `${event.creator_name}'s Circle — daily update 🤍`,
      text: `Hi ${event.creator_name},\n\nYour Circle grew to ${event.member_count} people.\n\nTarget: ${target}\nProgress: ${progress}%\n\nWhat your members are interested in:\n${interestText}\n\nView your dashboard: ${baseUrl()}/dashboard\n\n— Team Unmask\n`,
      html: `<!doctype html><html><body style="margin:0;background:#fff7f8;font-family:Arial,sans-serif;color:#21181b"><div style="max-width:620px;margin:0 auto;padding:48px 22px"><div style="background:#fff;border:1px solid #eadfe2;border-radius:24px;padding:34px"><div style="font-size:11px;letter-spacing:.16em;font-weight:700;color:#650013">YOUR DAILY CIRCLE UPDATE</div><h1 style="font-size:32px;line-height:1.15;margin:14px 0">Your Circle grew to ${event.member_count} 🤍</h1><div style="background:#fcf7f8;border-radius:16px;padding:18px;margin:20px 0"><p style="margin:0 0 7px">Target: <strong>${target}</strong></p><p style="margin:0">Progress: <strong>${progress}%</strong></p></div><p style="color:#766a6e">Top member interests:</p><ul>${interests.map((x) => `<li style="margin:7px 0">${x.interest} — <strong>${x.count}</strong></li>`).join("") || "<li>No interest data yet</li>"}</ul><a href="${baseUrl()}/dashboard" style="display:inline-block;background:#650013;color:#fff;text-decoration:none;padding:13px 18px;border-radius:12px;font-weight:700">Open dashboard</a><p style="font-size:13px;line-height:1.6;color:#9a8c91;margin-top:28px">— Team Unmask</p></div></div></body></html>`,
    });
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const expected = process.env.CREATOR_EMAIL_WEBHOOK_SECRET;
  const provided = (req.body || {}).secret;
  if (!expected || typeof provided !== "string" || !safeEqual(provided, expected)) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const event = (req.body || {}).payload as Event | undefined;
  if (!event?.type) return res.status(400).json({ error: "Missing event payload" });

  try {
    await send(event);
    return res.status(200).json({ ok: true });
  } catch (error) {
    console.error("creator email webhook error", error);
    return res.status(500).json({ error: "Email delivery failed" });
  }
}

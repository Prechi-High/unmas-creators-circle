import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import nodemailer from "npm:nodemailer@7.0.3";
import { simpleParser } from "npm:mailparser@3.7.4";
import { ImapFlow } from "npm:imapflow@2.12.4";

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const db = createClient(supabaseUrl, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Content-Type": "application/json",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers });
}

async function verifyAdmin(email: string, password: string) {
  if (!email || !password) throw new Error("Admin credentials are required.");
  // Reuse the same database-authentication RPC as the main Creator Circle admin.
  // The admin table lives in the private schema, which is intentionally not
  // exposed through PostgREST; querying it directly caused false login failures.
  const { error } = await db.rpc("creator_circle_admin_overview", {
    p_email: email.trim(),
    p_password: password,
  });
  if (error) throw new Error("Invalid admin credentials.");
}

async function settings() {
  const { data, error } = await db.from("outreach_settings").select("*").eq("id", true).single();
  if (error) throw new Error(error.message);
  return data;
}

function smtpTransport() {
  const host = Deno.env.get("SPACEMAIL_HOST") || "mail.spacemail.com";
  const port = Number(Deno.env.get("SPACEMAIL_PORT") || 465);
  const user = Deno.env.get("SPACEMAIL_USER") || "";
  const pass = Deno.env.get("SPACEMAIL_PASSWORD") || "";
  if (!user || !pass) throw new Error("SMTP credentials are not configured yet.");
  return nodemailer.createTransport({ host, port, secure: port === 465, auth: { user, pass } });
}

function firstName(name: string | null | undefined, email: string) {
  const value = (name || email.split("@")[0] || "").trim();
  return value.split(/\s+/)[0] || "there";
}

function personalize(text: string, contact: {full_name?:string|null,email:string}) {
  const name = contact.full_name?.trim() || "";
  return text
    .replaceAll("{{name}}", name || firstName(name, contact.email))
    .replaceAll("{{first_name}}", firstName(name, contact.email))
    .replaceAll("{{email}}", contact.email);
}

async function telegram(text: string) {
  const token = Deno.env.get("TELEGRAM_BOT_TOKEN");
  const { data: s } = await db.from("outreach_settings").select("telegram_chat_id,telegram_enabled").eq("id", true).single();
  if (!token || !s?.telegram_enabled || !s.telegram_chat_id) return;
  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method:"POST",
    headers:{"content-type":"application/json"},
    body:JSON.stringify({chat_id:s.telegram_chat_id,text,disable_web_page_preview:true})
  });
}

async function analyzeReply(subject: string, body: string) {
  const s = await settings();
  const prompt = `Classify this creator outreach reply. Return ONLY JSON with keys label, confidence, summary. label must be one of positive, negative, neutral, question, interested, not_interested, other.\n\nSubject: ${subject}\nReply:\n${body.slice(0,12000)}`;
  if (s.ai_provider === "openrouter") {
    const key = Deno.env.get("OPENROUTER_API_KEY");
    if (!key) throw new Error("OPENROUTER_API_KEY is not configured.");
    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method:"POST", headers:{"content-type":"application/json","Authorization":`Bearer ${key}`},
      body:JSON.stringify({model:s.ai_model,messages:[{role:"user",content:prompt}],temperature:0.1})
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error?.message || "OpenRouter request failed.");
    const raw = data.choices?.[0]?.message?.content || "{}";
    return parseAi(raw);
  }
  const key = Deno.env.get("GEMINI_API_KEY");
  if (!key) throw new Error("GEMINI_API_KEY is not configured.");
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(s.ai_model)}:generateContent?key=${encodeURIComponent(key)}`, {
    method:"POST", headers:{"content-type":"application/json"},
    body:JSON.stringify({contents:[{parts:[{text:prompt}]}],generationConfig:{temperature:0.1,responseMimeType:"application/json"}})
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message || "Gemini request failed.");
  return parseAi(data.candidates?.[0]?.content?.parts?.[0]?.text || "{}");
}

function parseAi(raw: string) {
  const cleaned = raw.replace(/^\`\`\`json\s*/,"").replace(/\s*\`\`\`$/,"").trim();
  try { return JSON.parse(cleaned); } catch { return {label:"other",confidence:0,summary:raw.slice(0,500)}; }
}

async function imapCommand(socket: Deno.TlsConn, command: string, tag: string) {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const payload = encoder.encode(`${tag} ${command}\r\n`);
  let offset = 0;
  while (offset < payload.length) {
    const written = await socket.write(payload.subarray(offset));
    if (!written) throw new Error(`IMAP connection closed while sending ${command.split(" ")[0]}.`);
    offset += written;
  }
  let output = "";
  const buffer = new Uint8Array(65536);
  const deadline = Date.now() + 12000;
  while (!output.includes(`\r\n${tag} `) && !output.includes(`\n${tag} `)) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      const diagnostic = output.replace(/[\r\n]+/g, " ").slice(-700);
      throw new Error(`IMAP ${command.split(" ")[0]} response timed out after 12 seconds (tag ${tag}). Server response received: ${diagnostic || "[no response bytes]"}. Verify the outreach mailbox password and IMAP access in Spacemail.`);
    }
    let timer: number | undefined;
    let n: number | null;
    try {
      n = await Promise.race([
        socket.read(buffer),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("IMAP read deadline reached")), remaining); })
      ]);
    } catch (error) {
      if (error instanceof Error && error.message === "IMAP read deadline reached") {
        const diagnostic = output.replace(/[\r\n]+/g, " ").slice(-700);
        throw new Error(`IMAP ${command.split(" ")[0]} response timed out after 12 seconds (tag ${tag}). Server response received: ${diagnostic || "[no response bytes]"}. Verify the outreach mailbox password and IMAP access in Spacemail.`);
      }
      throw error;
    } finally { if (timer !== undefined) clearTimeout(timer); }
    if (n === null) throw new Error(`IMAP server closed the connection during ${command.split(" ")[0]}. Server response: ${output.replace(/[\r\n]+/g, " ").slice(-700)}`);
    if (n === 0) continue;
    output += decoder.decode(buffer.subarray(0,n), {stream:true});
    if (output.length > 3000000) throw new Error("IMAP response exceeded 3 MB.");
  }
  return output;
}

async function pollReplies() {
  const host = Deno.env.get("SPACEMAIL_HOST") || "mail.spacemail.com";
  const user = Deno.env.get("SPACEMAIL_USER") || "";
  const pass = Deno.env.get("SPACEMAIL_PASSWORD") || "";
  if (!user || !pass) throw new Error("IMAP credentials are not configured yet.");
  if (user.trim().toLowerCase() !== "outreach@unmaskers.live") {
    throw new Error("SPACEMAIL_USER must be set to outreach@unmaskers.live. Update that Supabase Edge Function secret before checking replies.");
  }

  const client = new ImapFlow({
    host,
    port: 993,
    secure: true,
    auth: { user, pass },
    logger: false,
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 20000,
  });
  client.on("error", (error) => console.error("IMAP client event:", JSON.stringify({name:error?.name,code:error?.code,message:error?.message,responseText:error?.responseText,serverResponse:error?.serverResponse,command:error?.command,authenticationFailed:error?.authenticationFailed,stack:error?.stack})));
  let connected = false;
  let lock: { release: () => void } | null = null;
  try {
    console.log("Connecting to Spacemail IMAP using ImapFlow.");
    await client.connect();
    connected = true;
    console.log("Spacemail IMAP authentication successful.");
    lock = await client.getMailboxLock("INBOX");
    console.log("Spacemail INBOX opened; message count:", client.mailbox?.exists ?? 0);

    const uids = await client.search({ all: true }, { uid: true });
    if (!uids || !uids.length) return { imported: 0 };
    const recentUids = uids.slice(-50);
    const messages = await client.fetchAll(recentUids, { source: true, uid: true }, { uid: true });
    let imported = 0;

    for (const message of messages) {
      if (!message.source) continue;
      const parsed = await simpleParser(message.source);
      const from = (parsed.from?.value?.[0]?.address || "").trim().toLowerCase();
      if (!from) continue;
      // Ignore mailbox-provider onboarding/system messages; these are not creator replies.
      if (from === user.trim().toLowerCase() || from === "hello@spacemail.com") {
        console.log("Skipping mailbox system/self message:", from);
        continue;
      }
      const messageId = parsed.messageId || `imap:${message.uid}:${parsed.date?.toISOString() || ""}`;
      const { data: existing } = await db.from("outreach_messages").select("id").eq("provider_message_id", messageId).maybeSingle();
      if (existing) continue;

      const { data: contact } = await db.from("outreach_contacts").select("id,full_name,email,tags,status").eq("email", from.toLowerCase()).maybeSingle();
      let contactId = contact?.id;
      if (!contactId) {
        const inserted = await db.from("outreach_contacts").insert({
          email: from.toLowerCase(),
          full_name: parsed.from?.value?.[0]?.name || null,
          source: "reply",
          tags: ["replied"],
          status: "replied",
        }).select("id").single();
        if (inserted.error) throw new Error("Could not save replying creator: " + inserted.error.message);
        contactId = inserted.data?.id;
      } else {
        const tags = Array.from(new Set([...(contact.tags || []), "replied"]));
        const { error } = await db.from("outreach_contacts").update({
          status: "replied",
          tags,
          updated_at: new Date().toISOString(),
        }).eq("id", contactId);
        if (error) throw new Error("Could not update replying creator: " + error.message);
      }

      const ai = await analyzeReply(parsed.subject || "", parsed.text || "").catch(() => ({
        label: "other",
        confidence: 0,
        summary: "AI analysis unavailable.",
      }));
      const { error: messageError } = await db.from("outreach_messages").insert({
        contact_id: contactId,
        direction: "inbound",
        provider_message_id: messageId,
        in_reply_to: parsed.inReplyTo || null,
        thread_key: (Array.isArray(parsed.references) ? parsed.references.join(" ") : (typeof parsed.references === "string" ? parsed.references : "")) || parsed.inReplyTo || messageId,
        subject: parsed.subject || "",
        body_text: parsed.text || "",
        body_html: parsed.html || null,
        from_email: from,
        to_email: user,
        received_at: (parsed.date || new Date()).toISOString(),
        ai_label: ai.label || "other",
        ai_summary: ai.summary || null,
        ai_confidence: Number(ai.confidence || 0),
        ai_analyzed_at: new Date().toISOString(),
      });
      if (messageError) throw new Error("Could not save incoming reply: " + messageError.message);

      await telegram(`📩 Creator reply from ${from}\nLabel: ${ai.label || "other"}\n${ai.summary || "New reply received."}`);
      await client.messageFlagsAdd(message.uid, ["\\Seen"], { uid: true });
      imported++;
    }
    return { imported };
  } catch (error) {
    const details = {name:(error as any)?.name,code:(error as any)?.code,message:(error as any)?.message,responseText:(error as any)?.responseText,serverResponse:(error as any)?.serverResponse,command:(error as any)?.command,authenticationFailed:(error as any)?.authenticationFailed,stack:(error as any)?.stack};
    console.error("IMAP reply polling diagnostic:", JSON.stringify(details));
    const reason = details.serverResponse || details.responseText || details.message || "Unknown IMAP error";
    throw new Error("IMAP reply check failed: " + String(reason));
  } finally {
    try { lock?.release(); } catch {}
    if (connected) {
      try { await client.logout(); } catch { try { client.close(); } catch {} }
    } else {
      try { client.close(); } catch {}
    }
  }
}

async function handle(req: Request) {
  const url = new URL(req.url);
  const body = req.method === "GET" ? {} : await req.json().catch(()=>({}));
  const action = url.searchParams.get("action") || body.action;
  const cronSecret = req.headers.get("x-outreach-cron-secret");
  const { data: cronConfig } = await db.from("outreach_cron_config").select("secret").eq("id",true).maybeSingle();
  const cronAuthorized = Boolean(cronSecret && cronConfig?.secret && cronSecret === cronConfig.secret);
  if (!cronAuthorized) await verifyAdmin(String(body.admin_email||""),String(body.admin_password||""));

  if (action === "delete_circle") {
    const creatorId=String(body.creator_id||"");
    if(!creatorId) throw new Error("Circle id is required.");
    const {data:creator,error:ce}=await db.from("creators").select("id,creator_name").eq("id",creatorId).single();
    if(ce||!creator) throw new Error("Circle not found.");
    const {error:de}=await db.from("creators").delete().eq("id",creatorId);
    if(de) throw new Error(de.message);
    return {deleted:true,creator_id:creatorId,creator_name:creator.creator_name};
  }

  if (action === "overview") {
    const [contacts,messages,campaigns] = await Promise.all([
      db.from("outreach_contacts").select("id,email,full_name,tags,status,created_at,updated_at").order("updated_at",{ascending:false}).limit(1000),
      db.from("outreach_messages").select("id,contact_id,direction,subject,body_text,from_email,to_email,received_at,ai_label,ai_summary,ai_confidence").order("received_at",{ascending:false}).limit(300),
      db.from("outreach_campaigns").select("*").order("created_at",{ascending:false}).limit(50)
    ]);
    if (contacts.error) throw new Error(contacts.error.message);
    return {contacts:contacts.data||[],messages:messages.data||[],campaigns:campaigns.data||[],settings:await settings()};
  }

  if (action === "import_contacts") {
    const rows = Array.isArray(body.contacts) ? body.contacts : [];
    if (!rows.length) throw new Error("No contacts supplied.");
    const normalized = rows.map((r:any)=>({email:String(r.email||"").trim().toLowerCase(),full_name:String(r.full_name||r.name||"").trim()||null,source:String(r.source||"import"),tags:Array.isArray(r.tags)?r.tags:["new"],status:"new"})).filter((r:any)=>r.email.includes("@"));
    const {data,error}=await db.from("outreach_contacts").upsert(normalized,{onConflict:"email",ignoreDuplicates:false}).select("id,email,full_name,tags,status");
    if(error) throw new Error(error.message);
    return {contacts:data||[],count:(data||[]).length};
  }

  if (action === "update_contact") {
    const allowedTags = Array.isArray(body.tags) ? Array.from(new Set(body.tags.map((x:any)=>String(x).trim()).filter(Boolean))).slice(0,30) : undefined;
    const patch:any = {};
    if (body.full_name !== undefined) patch.full_name=String(body.full_name).trim()||null;
    if (allowedTags) patch.tags=allowedTags;
    if (body.status) patch.status=String(body.status);
    if (body.notes !== undefined) patch.notes=String(body.notes);
    patch.updated_at=new Date().toISOString();
    const {data,error}=await db.from("outreach_contacts").update(patch).eq("id",body.id).select("id,email,full_name,tags,status,notes").single();
    if(error) throw new Error(error.message);
    return {contact:data};
  }

  if (action === "delete_contact") {
    const {error}=await db.from("outreach_contacts").delete().eq("id",body.id);
    if(error) throw new Error(error.message);
    return {deleted:true};
  }

  if (action === "test_smtp") {
    const to = String(body.to_email || "").trim();
    if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) throw new Error("Enter a valid test recipient email.");
    const s = await settings();
    const user = Deno.env.get("SPACEMAIL_USER") || "";
    if (!user || !Deno.env.get("SPACEMAIL_PASSWORD")) throw new Error("SMTP credentials are not configured.");
    const transport = smtpTransport();
    await transport.verify();
    const info = await transport.sendMail({
      from: `Unmask Creator Outreach <${user}>`,
      to,
      subject: "Unmask Creator Outreach — SMTP connection test",
      text: "This is a test message confirming that Unmask Creator Outreach can send email through your Spaceship mailbox. No creator campaign has been sent.",
      html: "<p>This is a test message confirming that <strong>Unmask Creator Outreach</strong> can send email through your Spaceship mailbox.</p><p>No creator campaign has been sent.</p>",
    });
    return { ok: true, to, from: user, message_id: info.messageId, verified: true };
  }

  if (action === "send_campaign") {
    const ids = Array.isArray(body.contact_ids) ? body.contact_ids : [];
    if (!ids.length) throw new Error("Select at least one recipient.");
    const {data: contacts,error}=await db.from("outreach_contacts").select("id,email,full_name,tags").in("id",ids);
    if(error) throw new Error(error.message);
    const s=await settings();
    const fromEmail=String(body.from_email||s.sender_email);
    const fromName=String(body.from_name||s.sender_name);
    const subject=String(body.subject||"").trim();
    const html=String(body.body_html||"").trim();
    const textBody=String(body.body_text||"").trim();
    if(!subject||!html) throw new Error("Subject and message are required.");
    const transport=smtpTransport();
    const {data:campaign,error:ce}=await db.from("outreach_campaigns").insert({subject,body_html:html,body_text:textBody,from_name:fromName,from_email:fromEmail,status:"sending",total_count:(contacts||[]).length,created_by:body.admin_email}).select("*").single();
    if(ce||!campaign) throw new Error(ce?.message||"Could not create campaign.");
    let sent=0,failed=0;
    for(const c of contacts||[]) {
      const pHtml=personalize(html,c),pText=personalize(textBody||html.replace(/<[^>]+>/g," "),c),pSubject=personalize(subject,c);
      try {
        const info=await transport.sendMail({from:`${fromName} <${fromEmail}>`,to:c.email,subject:pSubject,text:pText,html:pHtml});
        await db.from("outreach_campaign_recipients").insert({campaign_id:campaign.id,contact_id:c.id,personalized_subject:pSubject,personalized_body_html:pHtml,personalized_body_text:pText,status:"sent",provider_message_id:info.messageId,sent_at:new Date().toISOString()});
        await db.from("outreach_messages").insert({contact_id:c.id,direction:"outbound",provider_message_id:info.messageId,subject:pSubject,body_text:pText,body_html:pHtml,from_email:fromEmail,to_email:c.email});
        await db.from("outreach_contacts").update({status:"contacted",tags:Array.from(new Set([...(c.tags||[]),"contacted"])),updated_at:new Date().toISOString()}).eq("id",c.id);
        sent++;
      } catch (err) {
        failed++;
        await db.from("outreach_campaign_recipients").insert({campaign_id:campaign.id,contact_id:c.id,personalized_subject:pSubject,personalized_body_html:pHtml,personalized_body_text:pText,status:"failed",error_message:err instanceof Error?err.message:String(err)});
      }
    }
    const status=failed===0?"sent":sent===0?"failed":"partial";
    await db.from("outreach_campaigns").update({status,sent_count:sent,failed_count:failed,sent_at:new Date().toISOString()}).eq("id",campaign.id);
    await telegram(`✉️ Campaign sent\nSubject: ${subject}\nSent: ${sent}\nFailed: ${failed}`);
    return {campaign_id:campaign.id,sent,failed,status};
  }

  if (action === "poll_replies") return await pollReplies();

  if (action === "analyze_message") {
    const {data:m,error}=await db.from("outreach_messages").select("*").eq("id",body.message_id).single();
    if(error||!m) throw new Error("Message not found.");
    const ai=await analyzeReply(m.subject||"",m.body_text||"");
    const {data:updated,error:ue}=await db.from("outreach_messages").update({ai_label:ai.label||"other",ai_summary:ai.summary||null,ai_confidence:Number(ai.confidence||0),ai_analyzed_at:new Date().toISOString()}).eq("id",m.id).select("*").single();
    if(ue) throw new Error(ue.message);
    return {message:updated};
  }

  if (action === "test_telegram") {
    const token=Deno.env.get("TELEGRAM_BOT_TOKEN");
    if(!token) throw new Error("TELEGRAM_BOT_TOKEN is not configured.");
    const chatId=String(body.chat_id||"").trim();
    if(!chatId) throw new Error("Enter a Telegram chat ID.");
    const response=await fetch(`https://api.telegram.org/bot${token}/sendMessage`,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({chat_id:chatId,text:"✅ Unmask Creator Outreach is connected."})});
    const data=await response.json();
    if(!response.ok) throw new Error(data.description||"Telegram test failed.");
    await db.from("outreach_settings").update({telegram_chat_id:chatId,telegram_enabled:true,updated_at:new Date().toISOString()}).eq("id",true);
    return {ok:true,bot:data.result?.chat?.username||null};
  }

  if (action === "configure") {
    const patch:any={};
    for(const key of ["sender_name","sender_email","smtp_host","smtp_port","smtp_secure","imap_host","imap_port","telegram_chat_id","telegram_enabled","ai_provider","ai_model"]) if(body[key]!==undefined) patch[key]=body[key];
    patch.updated_at=new Date().toISOString();
    const {data,error}=await db.from("outreach_settings").update(patch).eq("id",true).select("*").single();
    if(error) throw new Error(error.message);
    return {settings:data};
  }

  if (action === "telegram_bot_info") {
    const token=Deno.env.get("TELEGRAM_BOT_TOKEN");
    if(!token) throw new Error("TELEGRAM_BOT_TOKEN is not configured.");
    const response=await fetch(`https://api.telegram.org/bot${token}/getMe`);
    const data=await response.json();
    if(!response.ok) throw new Error(data.description||"Telegram token is invalid.");
    return {bot:data.result};
  }

  throw new Error("Unknown action.");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok",{headers});
  try { return json(await handle(req)); }
  catch (error) { return json({error:error instanceof Error?error.message:"Unexpected error."},400); }
});
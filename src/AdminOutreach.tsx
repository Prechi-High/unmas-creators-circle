import { useEffect, useMemo, useState } from "react";

const OUTREACH_URL = "https://kacfixyhebhqwaupppjd.supabase.co/functions/v1/creator-outreach";
const TAGS = ["new","contacted","replied","follow_up","official_creator","do_not_contact"];

type Contact = { id:string; email:string; full_name:string|null; tags:string[]; status:string; notes?:string|null; created_at:string };
type Message = { id:string; contact_id:string|null; direction:string; subject:string; body_text:string; from_email:string|null; to_email:string|null; received_at:string; ai_label:string|null; ai_summary:string|null; ai_confidence:number|null };
type Campaign = { id:string; subject:string; status:string; total_count:number; sent_count:number; failed_count:number; created_at:string; sent_at:string|null };
type Settings = { sender_name:string; sender_email:string; smtp_host:string; smtp_port:number; smtp_secure:boolean; imap_host:string; imap_port:number; telegram_enabled:boolean; ai_provider:string; ai_model:string };
type ConnectionState = "not_tested" | "connected" | "failed";

async function api(action:string, adminEmail:string, adminPassword:string, extra:any={}) {
  const res = await fetch(OUTREACH_URL+"?action="+encodeURIComponent(action), {
    method:"POST", headers:{"Content-Type":"application/json"},
    body:JSON.stringify({action,admin_email:adminEmail,admin_password:adminPassword,...extra})
  });
  const data=await res.json().catch(()=>({}));
  if(!res.ok) throw new Error(data.error||"Request failed.");
  return data;
}

function esc(value:string){return value.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");}

function parseCsv(text:string) {
  const lines=text.split(/\r?\n/).filter(Boolean);
  if(!lines.length) return [];
  const parse=(line:string)=>{const out:string[]=[];let cur="",quoted=false;for(let i=0;i<line.length;i++){const ch=line[i];if(ch==='"'){if(quoted&&line[i+1]==='"'){cur+='"';i++;}else quoted=!quoted;}else if(ch===","&&!quoted){out.push(cur.trim());cur="";}else cur+=ch;}out.push(cur.trim());return out;};
  const header=parse(lines[0]).map(x=>x.toLowerCase().replaceAll(" ","_"));
  const emailIndex=header.findIndex(x=>x==="email"||x==="email_address");
  const nameIndex=header.findIndex(x=>["name","full_name","fullname"].includes(x));
  if(emailIndex<0) throw new Error("CSV needs an Email column.");
  return lines.slice(1).map(line=>{const row=parse(line);return {email:row[emailIndex]||"",full_name:nameIndex>=0?row[nameIndex]||"":""};}).filter(x=>x.email.includes("@"));
}

export default function AdminOutreach({onBack}:{onBack:()=>void}) {
  const [email,setEmail]=useState("hello@unmaskers.live");
  const [password,setPassword]=useState("");
  const [authed,setAuthed]=useState(false);
  const [contacts,setContacts]=useState<Contact[]>([]);
  const [messages,setMessages]=useState<Message[]>([]);
  const [campaigns,setCampaigns]=useState<Campaign[]>([]);
  const [settings,setSettings]=useState<Settings|null>(null);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  const [tab,setTab]=useState<"contacts"|"compose"|"replies"|"settings">("contacts");
  const [filter,setFilter]=useState("all");
  const [selected,setSelected]=useState<string[]>([]);
  const [importText,setImportText]=useState("");
  const [search,setSearch]=useState("");
  const [subject,setSubject]=useState("");
  const [body,setBody]=useState("Hi {{first_name}},\n\nI’m reaching out from Unmask because we’re building something for creators who want to build a stronger relationship with their audience.\n\nWould you be open to a quick conversation?\n\nBest,\nUnmask");
  const [fromName,setFromName]=useState("Unmask");
  const [fromEmail,setFromEmail]=useState("outreach@unmaskers.live");
  const [testRecipient,setTestRecipient]=useState("uniteetech101@gmail.com");
  const [telegramChat,setTelegramChat]=useState("");
  const [telegramBot,setTelegramBot]=useState<any>(null);
  const [smtpStatus,setSmtpStatus]=useState<ConnectionState>("not_tested");
  const [imapStatus,setImapStatus]=useState<ConnectionState>("not_tested");
  const [imapStatusDetail,setImapStatusDetail]=useState("");
  const [aiProvider,setAiProvider]=useState("gemini");
  const [aiModel,setAiModel]=useState("gemini-2.5-flash");

  async function load() {
    setBusy(true);setError("");
    try {
      const data=await api("overview",email,password);
      setContacts(data.contacts||[]);setMessages(data.messages||[]);setCampaigns(data.campaigns||[]);setSettings(data.settings||null);
      if(data.settings){setFromName(data.settings.sender_name);setFromEmail(data.settings.sender_email);setAiProvider(data.settings.ai_provider);setAiModel(data.settings.ai_model);}
      setAuthed(true);
    } catch(e){setError(e instanceof Error?e.message:"Could not open outreach.");}
    finally{setBusy(false);}
  }

  const visible=useMemo(()=>{
    const q=search.trim().toLowerCase();
    return contacts.filter(c=>{
      const matchFilter=filter==="all"||c.status===filter||c.tags.includes(filter);
      const matchSearch=!q||c.email.toLowerCase().includes(q)||(c.full_name||"").toLowerCase().includes(q);
      return matchFilter&&matchSearch;
    });
  },[contacts,filter,search]);

  const selectedContacts=contacts.filter(c=>selected.includes(c.id));
  const replies=messages.filter(m=>m.direction==="inbound");

  async function importContacts(rows:any[]) {
    if(!rows.length)return;
    setBusy(true);setError("");
    try{const data=await api("import_contacts",email,password,{contacts:rows});setContacts(prev=>{const map=new Map(prev.map(x=>[x.id,x]));for(const x of data.contacts||[])map.set(x.id,x);return [...map.values()].sort((a,b)=>b.created_at.localeCompare(a.created_at));});setNotice(`${data.count||0} contacts imported/updated.`);setImportText("");}
    catch(e){setError(e instanceof Error?e.message:"Import failed.");}
    finally{setBusy(false);}
  }

  async function bulkTag(tag:string) {
    if(!selected.length)return;
    setBusy(true);setError("");
    try{
      for(const id of selected){const c=contacts.find(x=>x.id===id);if(!c)continue;const tags=Array.from(new Set([...(c.tags||[]),tag]));await api("update_contact",email,password,{id,tags,status:tag==="official_creator"?"official_creator":tag==="do_not_contact"?"do_not_contact":tag==="follow_up"?"follow_up":c.status});}
      const data=await api("overview",email,password);setContacts(data.contacts||[]);setMessages(data.messages||[]);setCampaigns(data.campaigns||[]);setSelected([]);setNotice(`Tagged ${selected.length} contact(s) as ${tag}.`);
    }catch(e){setError(e instanceof Error?e.message:"Tagging failed.");}finally{setBusy(false);}
  }

  async function sendCampaign() {
    if(!selected.length){setError("Select recipients first.");return;}
    if(!subject.trim()||!body.trim()){setError("Add a subject and message.");return;}
    setBusy(true);setError("");
    try{
      const html=body.split(/\n\n+/).map(p=>`<p>${esc(p).replaceAll("\n","<br/>")}</p>`).join("");
      const data=await api("send_campaign",email,password,{contact_ids:selected,subject,body_html:html,body_text:body,from_name:fromName,from_email:fromEmail});
      setNotice(`Campaign complete: ${data.sent} sent, ${data.failed} failed.`);
      setSelected([]);const fresh=await api("overview",email,password);setContacts(fresh.contacts||[]);setMessages(fresh.messages||[]);setCampaigns(fresh.campaigns||[]);
    }catch(e){setError(e instanceof Error?e.message:"Sending failed.");}finally{setBusy(false);}
  }

  async function poll() {
    setBusy(true);setError("");
    try{const data=await api("poll_replies",email,password);setImapStatus("connected");setImapStatusDetail("Mailbox checked successfully.");setNotice(`${data.imported||0} new reply/replies imported.`);const fresh=await api("overview",email,password);setContacts(fresh.contacts||[]);setMessages(fresh.messages||[]);}
    catch(e){const message=e instanceof Error?e.message:"Could not check replies.";setImapStatus("failed");setImapStatusDetail(message);setError(message);}finally{setBusy(false);}
  }

  async function saveSettings() {
    setBusy(true);setError("");
    try{const data=await api("configure",email,password,{sender_name:fromName,sender_email:fromEmail,smtp_host:"mail.spacemail.com",smtp_port:465,smtp_secure:true,imap_host:"mail.spacemail.com",imap_port:993,ai_provider:aiProvider,ai_model:aiModel});setSettings(data.settings);setNotice("Outreach settings saved.");}
    catch(e){setError(e instanceof Error?e.message:"Could not save settings.");}finally{setBusy(false);}
  }

  async function testSmtp() {
    setBusy(true);setError("");setNotice("");
    try{const data=await api("test_smtp",email,password,{to_email:testRecipient});setSmtpStatus("connected");setNotice(`SMTP verified. Test email sent to ${data.to} from ${data.from}.`);}
    catch(e){setSmtpStatus("failed");setError(e instanceof Error?e.message:"SMTP test failed.");}finally{setBusy(false);}
  }

  async function checkTelegramBot() {
    setBusy(true);setError("");
    try{const data=await api("telegram_bot_info",email,password);setTelegramBot(data.bot||null);setNotice(data.bot?.username?`Telegram bot connected: @${data.bot.username}`:"Telegram token is valid.");}
    catch(e){setError(e instanceof Error?e.message:"Could not verify Telegram bot.");}finally{setBusy(false);}
  }

  async function testTelegram() {
    setBusy(true);setError("");
    try{const data=await api("test_telegram",email,password,{chat_id:telegramChat});setNotice(`Telegram connected${data.bot?" as @"+data.bot:""}.`);}
    catch(e){setError(e instanceof Error?e.message:"Telegram test failed.");}finally{setBusy(false);}
  }

  if(!authed) return <div className="outreach-wrap"><button className="ghost-button" onClick={onBack}>← Admin dashboard</button><div className="outreach-login"><div className="eyebrow">UNMASK • CREATOR OUTREACH</div><h1>Creator outreach</h1><p>Send personalized creator emails, capture replies, tag contacts and get AI-assisted reply classification.</p><form onSubmit={e=>{e.preventDefault();load();}} className="form"><label className="field"><span>Admin email</span><input value={email} onChange={e=>setEmail(e.target.value)} type="email"/></label><label className="field"><span>Admin password</span><input value={password} onChange={e=>setPassword(e.target.value)} type="password"/></label>{error&&<div className="error">{error}</div>}<button className="button button-primary button-block" disabled={busy}>{busy?"Opening…":"Open outreach dashboard"}</button></form></div></div>;

  return <div className="outreach-wrap">
    <style>{`
      .outreach-wrap{min-height:100vh;background:#faf7f6;padding:28px 24px;color:#21191b}.outreach-shell{max-width:1240px;margin:0 auto}.outreach-top{display:flex;justify-content:space-between;gap:20px;align-items:center;margin-bottom:24px}.outreach-top h1{margin:4px 0;font-size:34px}.outreach-top p{margin:0;color:#6f6264}.outreach-actions{display:flex;gap:8px;flex-wrap:wrap}.outreach-tabs{display:flex;gap:8px;overflow:auto;margin:18px 0}.outreach-tab{border:1px solid #ded4d6;background:white;border-radius:999px;padding:9px 14px;cursor:pointer}.outreach-tab.active{background:#650013;color:white;border-color:#650013}.outreach-grid{display:grid;grid-template-columns:1.6fr .8fr;gap:18px}.outreach-panel{background:white;border:1px solid #eadfe2;border-radius:18px;padding:20px;box-shadow:0 8px 30px rgba(40,20,24,.04)}.outreach-panel h2{margin:0 0 14px}.outreach-toolbar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:14px}.outreach-toolbar input{flex:1;min-width:180px}.outreach-table{width:100%;border-collapse:collapse}.outreach-table th,.outreach-table td{text-align:left;padding:10px 8px;border-bottom:1px solid #eee6e7;vertical-align:top}.outreach-table th{font-size:11px;text-transform:uppercase;color:#84777a}.tag{display:inline-block;border-radius:999px;background:#f3ecee;padding:4px 8px;font-size:11px;margin:2px}.tag.positive{background:#e7f6ed}.tag.negative{background:#fce8e8}.contact-check{width:18px;height:18px}.compose-area textarea{min-height:260px;width:100%;box-sizing:border-box}.compose-meta{display:grid;grid-template-columns:1fr 1fr;gap:10px}.reply-card{border:1px solid #eadfe2;border-radius:14px;padding:14px;margin:10px 0}.reply-head{display:flex;justify-content:space-between;gap:12px}.muted{color:#76696c;font-size:13px}.bulk-bar{position:sticky;bottom:14px;background:#21191b;color:white;border-radius:14px;padding:12px;display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:12px}.danger{color:#9a1c2f}.setup-list{display:grid;gap:10px}.setup-item{background:#faf7f6;border-radius:12px;padding:12px}.ok{color:#087a45}.warn{color:#9a6500}@media(max-width:900px){.outreach-grid{grid-template-columns:1fr}.compose-meta{grid-template-columns:1fr}.outreach-table{font-size:13px}.outreach-top{align-items:flex-start;flex-direction:column}}
    `}</style>
    <div className="outreach-shell">
      <div className="outreach-top"><div><button className="ghost-button" onClick={onBack}>← Admin dashboard</button><div className="eyebrow">UNMASK • CREATOR OUTREACH</div><h1>Scout & manage creators</h1><p>Import leads, personalize outreach, manage replies and move creators through your pipeline.</p></div><div className="outreach-actions"><button className="outline-button" onClick={poll} disabled={busy}>↻ Check replies</button><button className="ghost-button" onClick={()=>{setAuthed(false);setPassword("");}}>Sign out</button></div></div>
      {error&&<div className="error" style={{marginBottom:12}}>{error}</div>}{notice&&<div className="note-box" style={{marginBottom:12}}>{notice}</div>}
      <div className="outreach-tabs">{[["contacts","Contacts"],["compose","Send email"],["replies","Replies"],["settings","Connections"]].map(([id,label])=><button key={id} className={tab===id?"outreach-tab active":"outreach-tab"} onClick={()=>setTab(id as any)}>{label}</button>)}</div>

      {tab==="contacts"&&<div className="outreach-grid">
        <div className="outreach-panel">
          <div className="outreach-toolbar"><input placeholder="Search name or email…" value={search} onChange={e=>setSearch(e.target.value)}/><button className="outline-button" onClick={()=>document.getElementById("csv-file")?.click()}>Upload CSV</button><input id="csv-file" type="file" accept=".csv,text/csv" hidden onChange={e=>{const f=e.target.files?.[0];if(f)f.text().then(t=>{try{importContacts(parseCsv(t))}catch(err){setError(err instanceof Error?err.message:"Invalid CSV.")}})}}/></div>
          <div className="outreach-tabs">{["all",...TAGS].map(x=><button key={x} className={filter===x?"outreach-tab active":"outreach-tab"} onClick={()=>setFilter(x)}>{x==="all"?"All":x.replaceAll("_"," ")}</button>)}</div>
          <table className="outreach-table"><thead><tr><th><input type="checkbox" checked={visible.length>0&&visible.every(x=>selected.includes(x.id))} onChange={e=>setSelected(e.target.checked?Array.from(new Set([...selected,...visible.map(x=>x.id)])):selected.filter(id=>!visible.some(x=>x.id===id)))}/></th><th>Creator</th><th>Status / tags</th><th>Updated</th></tr></thead><tbody>
            {visible.map(c=><tr key={c.id}><td><input className="contact-check" type="checkbox" checked={selected.includes(c.id)} onChange={e=>setSelected(e.target.checked?[...selected,c.id]:selected.filter(id=>id!==c.id))}/></td><td><strong>{c.full_name||"No name"}</strong><div className="muted">{c.email}</div></td><td><span className="tag">{c.status.replaceAll("_"," ")}</span>{(c.tags||[]).map(t=><span className="tag" key={t}>{t.replaceAll("_"," ")}</span>)}</td><td className="muted">{new Date(c.created_at).toLocaleDateString()}</td></tr>)}
          </tbody></table>
          {!visible.length&&<p className="muted">No contacts in this view.</p>}
          {selected.length>0&&<div className="bulk-bar"><strong>{selected.length} selected</strong>{TAGS.map(t=><button key={t} className="outline-button" onClick={()=>bulkTag(t)} disabled={busy}>{t.replaceAll("_"," ")}</button>)}<button className="ghost-button" onClick={()=>setSelected([])}>Clear</button></div>}
        </div>
        <div className="outreach-panel"><h2>Import contacts</h2><p className="muted">CSV format: <b>email,name</b>. You can also paste rows below.</p><textarea value={importText} onChange={e=>setImportText(e.target.value)} placeholder={"email,name\ncreator@example.com,Amara Example\nsecond@example.com,John Example"} style={{width:"100%",minHeight:180,boxSizing:"border-box"}}/><button className="button button-primary button-block" disabled={busy||!importText.trim()} onClick={()=>{try{const rows=parseCsv(importText);importContacts(rows)}catch(e){setError(e instanceof Error?e.message:"Invalid CSV.")}}}>Import pasted CSV</button><div className="setup-item" style={{marginTop:12}}><strong>{contacts.length}</strong><div className="muted">contacts currently in the outreach database</div></div></div>
      </div>}

      {tab==="compose"&&<div className="outreach-grid"><div className="outreach-panel compose-area"><h2>Compose outreach</h2><div className="compose-meta"><label className="field"><span>From name</span><input value={fromName} onChange={e=>setFromName(e.target.value)}/></label><label className="field"><span>From email</span><input value={fromEmail} onChange={e=>setFromEmail(e.target.value)}/></label></div><label className="field"><span>Subject</span><input value={subject} onChange={e=>setSubject(e.target.value)} placeholder="Quick question about your creator community"/></label><label className="field"><span>Message</span><textarea value={body} onChange={e=>setBody(e.target.value)}/></label><p className="muted">Personalization: <b>{"{{first_name}}"}</b>, <b>{"{{name}}"}</b>, and <b>{"{{email}}"}</b>.</p><button className="button button-primary" onClick={sendCampaign} disabled={busy||!selected.length}>{busy?"Sending…":`Send to ${selected.length} selected`}</button></div><div className="outreach-panel"><h2>Recipients</h2><p className="muted">Select recipients from Contacts, then return here.</p>{selectedContacts.slice(0,30).map(c=><div className="interest-row" key={c.id}><span>{c.full_name||c.email}<small className="admin-sub">{c.email}</small></span></div>)}{selectedContacts.length>30&&<p className="muted">+{selectedContacts.length-30} more selected</p>}<hr/><h2>Recent campaigns</h2>{campaigns.slice(0,8).map(c=><div className="interest-row" key={c.id}><span>{c.subject}<small className="admin-sub">{c.status} · {c.sent_count}/{c.total_count}</small></span></div>)}</div></div>}

      {tab==="replies"&&<div className="outreach-grid"><div className="outreach-panel"><div className="outreach-toolbar"><h2 style={{marginRight:"auto"}}>Replies</h2><button className="outline-button" onClick={poll} disabled={busy}>Check inbox now</button></div>{replies.length?replies.map(m=><div className="reply-card" key={m.id}><div className="reply-head"><div><strong>{m.from_email||"Unknown sender"}</strong><div className="muted">{m.subject}</div></div><span className={m.ai_label==="positive"||m.ai_label==="interested"?"tag positive":m.ai_label==="negative"||m.ai_label==="not_interested"?"tag negative":"tag"}>{m.ai_label||"unanalyzed"}</span></div><p style={{whiteSpace:"pre-wrap"}}>{m.body_text}</p>{m.ai_summary&&<div className="setup-item"><strong>AI:</strong> {m.ai_summary} <span className="muted">({Math.round(Number(m.ai_confidence||0)*100)}%)</span></div>}<div className="muted">{new Date(m.received_at).toLocaleString()}</div></div>):<div className="setup-list" style={{marginTop:12,marginBottom:16}}>
              <div className="setup-item"><strong>Outgoing email (SMTP)</strong><div className="muted">{settings?.smtp_host||"mail.spacemail.com"}:{settings?.smtp_port||465} · SSL</div><span className={smtpStatus==="connected"?"tag positive":smtpStatus==="failed"?"tag negative":"tag"}>{smtpStatus==="connected"?"Connected":smtpStatus==="failed"?"Connection failed":"Not tested in this session"}</span></div>
              <div className="setup-item"><strong>Incoming replies (IMAP)</strong><div className="muted">{settings?.imap_host||"mail.spacemail.com"}:{settings?.imap_port||993} · SSL · outreach@unmaskers.live</div><span className={imapStatus==="connected"?"tag positive":imapStatus==="failed"?"tag negative":"tag"}>{imapStatus==="connected"?"Connected":imapStatus==="failed"?"Connection failed":"Not tested in this session"}</span>{imapStatusDetail&&<p className="muted" style={{marginBottom:0,overflowWrap:"anywhere"}}>{imapStatusDetail}</p>}</div>
            </div><p className="muted">No replies have been captured yet. SMTP sends messages; IMAP reads incoming messages from outreach@unmaskers.live. Use “Check inbox now” to test the incoming connection and import replies.</p>}</div><div className="outreach-panel"><h2>Reply pipeline</h2>{TAGS.map(t=><div className="interest-row" key={t}><span>{t.replaceAll("_"," ")}</span><strong>{contacts.filter(c=>c.status===t||c.tags.includes(t)).length}</strong></div>)}</div></div>}

      {tab==="settings"&&<div className="outreach-grid"><div className="outreach-panel"><h2>SMTP / IMAP</h2><div className="setup-list"><div className="setup-item"><strong>SMTP</strong><div className="muted">{settings?.smtp_host||"mail.spacemail.com"}:{settings?.smtp_port||465} · SSL</div></div><div className="setup-item"><strong>IMAP</strong><div className="muted">{settings?.imap_host||"mail.spacemail.com"}:{settings?.imap_port||993} · SSL</div></div><div className="setup-item"><strong>Sender</strong><div className="muted">{fromName} &lt;{fromEmail}&gt;</div></div></div><h2 style={{marginTop:24}}>Sender identity</h2><label className="field"><span>From name</span><input value={fromName} onChange={e=>setFromName(e.target.value)}/></label><label className="field"><span>From email</span><input value={fromEmail} onChange={e=>setFromEmail(e.target.value)}/></label><h2 style={{marginTop:24}}>SMTP connection test</h2><p className="muted">Sends one test message only; it does not create a campaign or contact.</p><label className="field"><span>Test recipient</span><input type="email" value={testRecipient} onChange={e=>setTestRecipient(e.target.value)}/></label><button className="button button-primary" onClick={testSmtp} disabled={busy||!testRecipient.trim()}>{busy?"Testing…":"Send test email"}</button><h2 style={{marginTop:24}}>AI classification</h2><label className="field"><span>Provider</span><select value={aiProvider} onChange={e=>setAiProvider(e.target.value)}><option value="gemini">Gemini</option><option value="openrouter">OpenRouter</option></select></label><label className="field"><span>Model</span><input value={aiModel} onChange={e=>setAiModel(e.target.value)}/></label><button className="button button-dark" onClick={saveSettings} disabled={busy}>Save settings</button></div><div className="outreach-panel"><h2>Telegram updates</h2><p className="muted">After you add the bot token as a Supabase secret, verify the bot first, then enter the chat ID for your updates chat.</p><button className="outline-button" onClick={checkTelegramBot} disabled={busy}>Verify bot token</button>{telegramBot&&<div className="setup-item" style={{marginTop:10}}><strong>{telegramBot.first_name||telegramBot.username}</strong>{telegramBot.username&&<div className="muted">@{telegramBot.username}</div>}</div>}<label className="field"><span>Telegram chat ID</span><input value={telegramChat} onChange={e=>setTelegramChat(e.target.value)} placeholder="-1001234567890"/></label><button className="button button-primary" onClick={testTelegram} disabled={busy||!telegramChat}>Test & connect Telegram</button><div className="setup-item" style={{marginTop:16}}><strong>Required Supabase secrets</strong><ul><li>SPACEMAIL_USER</li><li>SPACEMAIL_PASSWORD</li><li>SPACEMAIL_HOST / SPACEMAIL_PORT</li><li>TELEGRAM_BOT_TOKEN</li><li>GEMINI_API_KEY or OPENROUTER_API_KEY</li></ul></div></div></div>}
    </div>
  </div>;
}

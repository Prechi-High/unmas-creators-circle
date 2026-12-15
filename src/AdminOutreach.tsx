import { useState } from "react";

const OUTREACH_URL = "https://kacfixyhebhqwaupppjd.supabase.co/functions/v1/creator-outreach";
type Tab = "overview" | "messages" | "replies" | "templates" | "telegram" | "automation" | "settings";
type Account = { id:string; telegram_user_id:string; display_name:string|null; enabled:boolean; created_at:string };
type Template = { id:string; name:string; tags:string[]; subject:string|null; body_text:string; is_active:boolean };
type Pending = { id:string; suggested_subject:string|null; suggested_body:string; ai_reason:string|null; status:string; created_at:string; message?:{from_email:string;subject:string;body_text:string;received_at:string}; contact?:{email:string;full_name:string} };
type Analytics = { inbound:number; outbound:number; replied_contacts:number; campaigns_sent:number; booked_calls:number; pending_approvals:number };
type Booking = { id:string; creator_name:string; creator_email:string; starts_at:string; duration_minutes:number; status:string; notes:string|null };
type Message = { id:string; contact_id:string|null; direction:string; subject:string|null; body_text:string|null; from_email:string|null; to_email:string|null; received_at:string; ai_label:string|null; ai_summary:string|null; ai_confidence:number|null; contact?:{email:string;full_name:string|null;status:string}|null };

const css = String.raw`
.ao{min-height:100vh;background:#f7f4f3;color:#201c1d;font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
.ao *{box-sizing:border-box}.ao button,.ao input,.ao textarea,.ao select{font:inherit}
.ao-head{background:#fff;border-bottom:1px solid #e7e0df;position:sticky;top:0;z-index:10}.ao-head-in{max-width:1180px;margin:auto;padding:18px 24px;display:flex;justify-content:space-between;align-items:center;gap:20px}
.ao-brand{font-weight:800;letter-spacing:-.02em}.ao-brand span{color:#750018}.ao-head small{color:#777;font-weight:600}.ao-wrap{max-width:1180px;margin:auto;padding:28px 24px 60px}
.ao-tabs{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:22px}.ao-tab{border:1px solid #ddd4d2;background:#fff;padding:10px 15px;border-radius:999px;cursor:pointer}.ao-tab.active{background:#750018;color:#fff;border-color:#750018}
.ao-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:14px}.ao-card{background:#fff;border:1px solid #e7e0df;border-radius:16px;padding:18px;box-shadow:0 3px 15px #2b10100a}.ao-card h3{margin:4px 0 8px;font-size:17px}.ao-kicker{font-size:11px;font-weight:800;letter-spacing:.1em;color:#7a7070}.ao-value{font-size:30px;font-weight:850;letter-spacing:-.04em}.ao-muted{color:#766f6f;font-size:13px}
.ao-section{margin-top:18px}.ao-row{display:flex;justify-content:space-between;align-items:center;gap:15px}.ao-actions{display:flex;gap:8px;flex-wrap:wrap}.ao-btn{border:1px solid #d8cfcd;background:#fff;border-radius:10px;padding:9px 13px;cursor:pointer;font-weight:700}.ao-btn.primary{background:#750018;color:#fff;border-color:#750018}.ao-btn.danger{color:#a00022}.ao-btn:disabled{opacity:.5;cursor:not-allowed}
.ao-alert{background:#fff4f4;border:1px solid #f0cfd2;color:#8a1028;padding:12px 14px;border-radius:12px;margin-bottom:15px}.ao-ok{background:#effaf3;border:1px solid #cdebd6;color:#176637;padding:12px 14px;border-radius:12px;margin-bottom:15px}
.ao-form{display:grid;gap:12px}.ao-field{display:grid;gap:6px}.ao-field label{font-size:12px;font-weight:800}.ao-field input,.ao-field textarea,.ao-field select{width:100%;border:1px solid #d8cfcd;border-radius:10px;background:#fff;padding:10px 12px}.ao-field textarea{min-height:130px;resize:vertical}
.ao-two{display:grid;grid-template-columns:1fr 1fr;gap:12px}.ao-table{width:100%;border-collapse:collapse}.ao-table th,.ao-table td{padding:12px 10px;border-bottom:1px solid #eee7e5;text-align:left;vertical-align:top;font-size:13px}.ao-table th{font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#7b7272}
.ao-item{border:1px solid #e7e0df;border-radius:14px;background:#fff;padding:16px;margin-bottom:12px}.ao-item p{white-space:pre-wrap;line-height:1.5}.ao-badge{display:inline-flex;padding:4px 8px;border-radius:999px;background:#f3e9eb;color:#750018;font-size:11px;font-weight:800}.ao-switch{display:flex;align-items:center;justify-content:space-between;gap:20px;padding:14px 0;border-bottom:1px solid #eee7e5}.ao-switch input{width:18px;height:18px}
.ao-login{max-width:460px;margin:80px auto;padding:24px}.ao-login .ao-card{padding:26px}.ao-empty{padding:30px;text-align:center;color:#766f6f}
@media(max-width:800px){.ao-grid{grid-template-columns:1fr 1fr}.ao-two{grid-template-columns:1fr}.ao-wrap{padding:20px 14px 50px}.ao-head-in{padding:15px 14px}}
@media(max-width:520px){.ao-grid{grid-template-columns:1fr}}
`;

async function api(action:string, auth:{email:string;password:string}, extra:Record<string,unknown>={}) {
  const response = await fetch(OUTREACH_URL + "?action=" + encodeURIComponent(action), {
    method:"POST", headers:{"Content-Type":"application/json"},
    body:JSON.stringify({action,admin_email:auth.email,admin_password:auth.password,...extra})
  });
  const data = await response.json().catch(()=>({}));
  if(!response.ok) throw new Error(data.error||"Request failed.");
  return data;
}

export default function AdminOutreach(){
  const [auth,setAuth]=useState({email:"hello@unmaskers.live",password:""});
  const [signedIn,setSignedIn]=useState(false);
  const [tab,setTab]=useState<Tab>("overview");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [analytics,setAnalytics]=useState<Analytics|null>(null);
  const [pending,setPending]=useState<Pending[]>([]);
  const [templates,setTemplates]=useState<Template[]>([]);
  const [accounts,setAccounts]=useState<Account[]>([]);
  const [bookings,setBookings]=useState<Booking[]>([]);
  const [messages,setMessages]=useState<Message[]>([]);
  const [messageFilter,setMessageFilter]=useState<"all"|"inbound"|"outbound">("all");
  const [messageSearch,setMessageSearch]=useState("");
  const [settings,setSettings]=useState<any>({});
  const [bot,setBot]=useState<any>(null);
  const [newAccount,setNewAccount]=useState({telegram_user_id:"",display_name:""});
  const [template,setTemplate]=useState<any>({name:"",tags:"",subject:"",body_text:"",is_active:true});

  function fail(e:unknown){setError(e instanceof Error?e.message:"Something went wrong.");setNotice("");}
  function ok(s:string){setNotice(s);setError("");}
  function clear(){setError("");setNotice("");}

  async function loadAll(){
    setBusy(true);clear();
    try{
      const results=await Promise.all([
        api("outreach_analytics",auth),api("list_pending_replies",auth),api("list_reply_templates",auth),
        api("telegram_accounts_list",auth),api("list_call_bookings",auth),api("get_outreach_settings",auth),api("telegram_bot_info",auth),api("list_messages",auth,{direction:"all",limit:300})
      ]);
      setAnalytics(results[0]);setPending(results[1].replies||[]);setTemplates(results[2].templates||[]);setAccounts(results[3].accounts||[]);setBookings(results[4].bookings||[]);setSettings(results[5].settings||{});setBot(results[6].bot||null);setSignedIn(true);
    }catch(e){fail(e);setSignedIn(false)}finally{setBusy(false)}
  }
  async function act(action:string,extra:Record<string,unknown>={},message?:string){
    setBusy(true);clear();
    try{const d=await api(action,auth,extra);if(message)ok(message);return d}catch(e){fail(e);throw e}finally{setBusy(false)}
  }
  async function addAccount(){
    if(!newAccount.telegram_user_id.trim())return fail(new Error("Enter a Telegram user ID."));
    const d=await act("telegram_account_add",newAccount,"Telegram account added.");
    setAccounts(x=>[...x.filter(a=>a.telegram_user_id!==d.account.telegram_user_id),d.account]);
    setNewAccount({telegram_user_id:"",display_name:""});
  }
  async function toggleAccount(a:Account){
    const d=await act("telegram_account_update",{id:a.id,enabled:!a.enabled},"Account " + a.telegram_user_id + " " + (!a.enabled?"enabled":"disabled") + ".");
    setAccounts(x=>x.map(v=>v.id===a.id?d.account:v));
  }
  async function removeAccount(a:Account){
    if(!window.confirm("Remove Telegram account " + a.telegram_user_id + "?"))return;
    await act("telegram_account_remove",{id:a.id},"Telegram account removed.");setAccounts(x=>x.filter(v=>v.id!==a.id));
  }
  async function saveTemplate(){
    const tags=String(template.tags||"").split(",").map(x=>x.trim().toLowerCase()).filter(Boolean);
    const d=await act("save_reply_template",{...template,tags},"Reply template saved.");
    setTemplates(x=>template.id?x.map(v=>v.id===d.template.id?d.template:v):[d.template,...x]);
    setTemplate({name:"",tags:"",subject:"",body_text:"",is_active:true});
  }
  async function deleteTemplate(t:Template){
    if(!window.confirm("Delete template \"" + t.name + "\"?"))return;
    await act("delete_reply_template",{id:t.id},"Template deleted.");setTemplates(x=>x.filter(v=>v.id!==t.id));
  }
  async function saveSettings(){
    const d=await act("configure",{
      telegram_enabled:Boolean(settings.telegram_enabled),telegram_assistant_name:String(settings.telegram_assistant_name||"Unmask Assistant"),
      telegram_auto_approve:Boolean(settings.telegram_auto_approve),ai_provider:settings.ai_provider,ai_model:settings.ai_model
    },"Settings saved.");
    setSettings(d.settings||settings);
  }
  async function poll(){
    await act("poll_replies",{},"Inbox checked.");
    const p=await api("list_pending_replies",auth);setPending(p.replies||[]);
    const a=await api("outreach_analytics",auth);setAnalytics(a);
  }

  if(!signedIn){
    return <div className="ao"><style>{css}</style><div className="ao-login"><div className="ao-card">
      <div className="ao-kicker">UNMASK · CREATOR OUTREACH</div><h1>Outreach admin</h1><p className="ao-muted">Sign in to manage creator outreach, AI reply automation and Telegram access.</p>
      <form className="ao-form" onSubmit={e=>{e.preventDefault();loadAll()}}>
        <div className="ao-field"><label>Admin email</label><input type="email" value={auth.email} onChange={e=>setAuth({...auth,email:e.target.value})} required /></div>
        <div className="ao-field"><label>Admin password</label><input type="password" value={auth.password} onChange={e=>setAuth({...auth,password:e.target.value})} required /></div>
        {error&&<div className="ao-alert">{error}</div>}
        <button className="ao-btn primary" disabled={busy}>{busy?"Checking…":"Open outreach admin"}</button>
      </form>
    </div></div></div>;
  }

  return <div className="ao"><style>{css}</style>
    <header className="ao-head"><div className="ao-head-in"><div><div className="ao-brand">UNMASK <span>CREATOR OUTREACH</span></div><small>AI-assisted creator outreach control center</small></div><div className="ao-actions"><button className="ao-btn" onClick={poll} disabled={busy}>{busy?"Working…":"↻ Check replies"}</button><button className="ao-btn" onClick={()=>{setSignedIn(false);setAuth(v=>({...v,password:""}))}}>Sign out</button></div></div></header>
    <main className="ao-wrap">
      {error&&<div className="ao-alert">{error}</div>}{notice&&<div className="ao-ok">{notice}</div>}
      <nav className="ao-tabs">{(["overview","messages","replies","templates","telegram","automation","settings"] as Tab[]).map(x=><button key={x} className={"ao-tab " + (tab===x?"active":"")} onClick={()=>{setTab(x);clear()}}>{x[0].toUpperCase()+x.slice(1)}</button>)}</nav>

      {tab==="overview"&&<section>
        <div className="ao-grid">
          {[["Creator replies",analytics?.inbound??0,"Inbound messages"],["Replies sent",analytics?.outbound??0,"Outbound messages"],["People replied",analytics?.replied_contacts??0,"Contacts marked replied"],["Booked calls",analytics?.booked_calls??0,"Booked calls"]].map(([a,b,c])=><div className="ao-card" key={String(a)}><div className="ao-kicker">{a}</div><div className="ao-value">{String(b)}</div><div className="ao-muted">{c}</div></div>)}
        </div>
        <div className="ao-section ao-two">
          <div className="ao-card"><div className="ao-row"><div><div className="ao-kicker">APPROVAL QUEUE</div><h3>{analytics?.pending_approvals??pending.length} replies waiting</h3></div><button className="ao-btn primary" onClick={()=>setTab("replies")}>Review</button></div><p className="ao-muted">Manual approval is the default. Auto-approval is currently {settings.telegram_auto_approve?"ON":"OFF"}.</p></div>
          <div className="ao-card"><div className="ao-row"><div><div className="ao-kicker">TELEGRAM</div><h3>{accounts.filter(a=>a.enabled).length} allowed accounts</h3></div><button className="ao-btn" onClick={()=>setTab("telegram")}>Manage</button></div><p className="ao-muted">{bot?"Connected as @" + (bot.username||bot.first_name):"Bot not available"}. Unauthorized users are denied by the webhook.</p></div>
        </div>
        <div className="ao-section ao-card"><div className="ao-row"><div><div className="ao-kicker">BOOKED CALLS</div><h3>Upcoming schedule</h3></div><button className="ao-btn" onClick={async()=>{const d=await act("list_call_bookings");setBookings(d.bookings||[]);}}>Refresh</button></div>
          {bookings.length===0?<div className="ao-empty">No booked calls yet.</div>:<table className="ao-table"><thead><tr><th>Creator</th><th>When</th><th>Duration</th><th>Status</th></tr></thead><tbody>{bookings.slice(0,20).map(b=><tr key={b.id}><td>{b.creator_name}<br/><span className="ao-muted">{b.creator_email}</span></td><td>{new Date(b.starts_at).toLocaleString("en-NG",{timeZone:"Africa/Lagos"})}</td><td>{b.duration_minutes} min</td><td><span className="ao-badge">{b.status}</span></td></tr>)}</tbody></table>}
        </div>
      </section>}

      {tab==="messages"&&<section>
        <div className="ao-card">
          <div className="ao-row">
            <div><div className="ao-kicker">MESSAGE HISTORY</div><h2>Every message, inbound and outbound</h2><p className="ao-muted">Review the actual creator message and every response Unmask sent. Nothing is hidden behind the summary cards.</p></div>
            <button className="ao-btn" onClick={async()=>{const d=await act("list_messages",{direction:messageFilter==="all"?"all":messageFilter,limit:300});setMessages(d.messages||[]);}}>Refresh</button>
          </div>
          <div className="ao-actions" style={{marginTop:14}}>
            {(["all","inbound","outbound"] as const).map(f=><button key={f} className={"ao-btn "+(messageFilter===f?"primary":"")} onClick={async()=>{setMessageFilter(f);const d=await act("list_messages",{direction:f,limit:300});setMessages(d.messages||[]);}}>{f==="all"?"All messages":f==="inbound"?"Creator replies":"Messages sent"}</button>)}
            <input style={{flex:1,minWidth:180,border:"1px solid #d8cfcd",borderRadius:10,padding:"9px 12px"}} value={messageSearch} onChange={e=>setMessageSearch(e.target.value)} placeholder="Search email, name, subject or message" />
          </div>
        </div>
        <div className="ao-section">
          {messages.filter(m=>{const q=messageSearch.trim().toLowerCase();return !q||[m.from_email,m.to_email,m.subject,m.body_text,m.contact?.full_name,m.contact?.email].some(v=>String(v||"").toLowerCase().includes(q));}).map(m=><article className="ao-item" key={m.id}>
            <div className="ao-row">
              <div><span className="ao-badge">{m.direction==="inbound"?"CREATOR REPLY":"OUTBOUND SENT"}</span> <strong>{m.contact?.full_name||m.from_email||m.to_email||"Unknown contact"}</strong></div>
              <span className="ao-muted">{m.received_at?new Date(m.received_at).toLocaleString("en-NG",{timeZone:"Africa/Lagos"}):""}</span>
            </div>
            <div className="ao-muted" style={{marginTop:8}}>From: {m.from_email||"—"} · To: {m.to_email||"—"} · {m.subject||"No subject"}</div>
            <p style={{marginBottom:8}}><strong>Message</strong></p>
            <p>{m.body_text||"No message body saved."}</p>
            {m.direction==="inbound"&&<div className="ao-ok"><strong>AI:</strong> {m.ai_label||"unclassified"} · {m.ai_confidence!=null?Math.round(Number(m.ai_confidence)*100)+"% confidence":""}<br/>{m.ai_summary||"No AI summary saved."}</div>}
          </article>)}
          {messages.length===0&&<div className="ao-card ao-empty">No messages found.</div>}
        </div>
      </section>}

      {tab==="replies"&&<section>
        <div className="ao-card"><div className="ao-row"><div><div className="ao-kicker">AI REPLY QUEUE</div><h2>Replies waiting for approval</h2></div><button className="ao-btn" onClick={poll} disabled={busy}>Check inbox</button></div>
        <p className="ao-muted">Each incoming message is classified by AI, matched to a tagged response template, and held for approval unless auto-approval is enabled.</p></div>
        <div className="ao-section">{pending.length===0?<div className="ao-card ao-empty">No pending approvals.</div>:pending.map(p=><article className="ao-item" key={p.id}>
          <div className="ao-row"><div><span className="ao-badge">{p.status}</span> <strong>{p.contact?.full_name||p.message?.from_email||"Creator"}</strong></div><span className="ao-muted">{p.created_at?new Date(p.created_at).toLocaleString("en-NG",{timeZone:"Africa/Lagos"}):""}</span></div>
          <p><strong>What they said:</strong><br/>{p.message?.body_text||"Message unavailable."}</p>
          <p><strong>AI insight:</strong><br/>{p.ai_reason||"No explanation saved."}</p>
          <p><strong>Suggested response:</strong><br/>{p.suggested_body}</p>
          <div className="ao-actions"><span className="ao-muted">Approve or reject securely from the Telegram approval controls.</span><button className="ao-btn" onClick={()=>setTab("templates")}>Edit templates</button></div>
        </article>)}</div>
      </section>}

      {tab==="templates"&&<section className="ao-two">
        <div className="ao-card"><div className="ao-kicker">REPLY LIBRARY</div><h2>{template.id?"Edit reply":"Create reply"}</h2><p className="ao-muted">Use tags such as <code>interested</code>, <code>pricing</code>, <code>more-info</code>, <code>call</code> or <code>general</code>.</p>
          <div className="ao-form">
            <div className="ao-field"><label>Name</label><input value={String(template.name||"")} onChange={e=>setTemplate({...template,name:e.target.value})} placeholder="Interested — send details" /></div>
            <div className="ao-field"><label>Tags (comma separated)</label><input value={String(template.tags||"")} onChange={e=>setTemplate({...template,tags:e.target.value})} placeholder="interested, more-info" /></div>
            <div className="ao-field"><label>Subject (optional)</label><input value={String(template.subject||"")} onChange={e=>setTemplate({...template,subject:e.target.value})} placeholder="Re: Unmask Creator Circle" /></div>
            <div className="ao-field"><label>Reply body</label><textarea value={String(template.body_text||"")} onChange={e=>setTemplate({...template,body_text:e.target.value})} placeholder="Hi {{first_name}}, ..." /></div>
            <label className="ao-switch"><span><strong>Active</strong><br/><small className="ao-muted">Allow this template to be selected.</small></span><input type="checkbox" checked={template.is_active!==false} onChange={e=>setTemplate({...template,is_active:e.target.checked})}/></label>
            <div className="ao-actions"><button className="ao-btn primary" onClick={saveTemplate} disabled={busy}>Save template</button><button className="ao-btn" onClick={()=>setTemplate({name:"",tags:"",subject:"",body_text:"",is_active:true})}>Clear</button></div>
          </div>
        </div>
        <div className="ao-card"><div className="ao-row"><div><div className="ao-kicker">SAVED REPLIES</div><h2>{templates.length} templates</h2></div></div>
          {templates.length===0?<div className="ao-empty">No reply templates yet.</div>:templates.map(t=><div className="ao-item" key={t.id}><div className="ao-row"><strong>{t.name}</strong><span className="ao-badge">{t.is_active?"active":"off"}</span></div><div className="ao-muted">Tags: {(t.tags||[]).join(", ")||"none"}</div><p>{t.body_text}</p><div className="ao-actions"><button className="ao-btn" onClick={()=>setTemplate({...t,tags:(t.tags||[]).join(", ")})}>Edit</button><button className="ao-btn danger" onClick={()=>deleteTemplate(t)}>Delete</button></div></div>)}
        </div>
      </section>}

      {tab==="telegram"&&<section className="ao-two">
        <div className="ao-card"><div className="ao-kicker">ALLOWED TELEGRAM ACCOUNTS</div><h2>Private access list</h2><p className="ao-muted">Only enabled Telegram user IDs can receive anything from this bot. Unknown users, including unknown <code>/start</code>, receive no response. Group chats are rejected.</p>
          <div className="ao-form"><div className="ao-two"><div className="ao-field"><label>Telegram user ID</label><input value={newAccount.telegram_user_id} onChange={e=>setNewAccount({...newAccount,telegram_user_id:e.target.value})} placeholder="Numeric user ID" /></div><div className="ao-field"><label>Name (optional)</label><input value={newAccount.display_name} onChange={e=>setNewAccount({...newAccount,display_name:e.target.value})} placeholder="Peter" /></div></div><button className="ao-btn primary" onClick={addAccount} disabled={busy}>+ Add account</button></div>
          <div className="ao-section">{accounts.length===0?<div className="ao-empty">No allowed Telegram accounts.</div>:accounts.map(a=><div className="ao-item" key={a.id}><div className="ao-row"><div><strong>{a.display_name||"Allowed account"}</strong><div className="ao-muted">{a.telegram_user_id}</div></div><span className="ao-badge">{a.enabled?"enabled":"disabled"}</span></div><div className="ao-actions" style={{marginTop:10}}><button className="ao-btn" onClick={()=>toggleAccount(a)}>{a.enabled?"Disable":"Enable"}</button><button className="ao-btn danger" onClick={()=>removeAccount(a)}>Remove</button></div></div>)}</div>
        </div>
        <div className="ao-card"><div className="ao-kicker">BOT CONFIGURATION</div><h2>Assistant</h2>
          <div className="ao-form">
            <div className="ao-field"><label>Assistant name</label><input value={String(settings.telegram_assistant_name||"Unmask Assistant")} onChange={e=>setSettings({...settings,telegram_assistant_name:e.target.value})}/></div>
            <label className="ao-switch"><span><strong>Telegram enabled</strong><br/><small className="ao-muted">Allow the bot to send notifications.</small></span><input type="checkbox" checked={Boolean(settings.telegram_enabled)} onChange={e=>setSettings({...settings,telegram_enabled:e.target.checked})}/></label>
            <label className="ao-switch"><span><strong>Auto-approve replies</strong><br/><small className="ao-muted">OFF is the safe default. When ON, AI-selected replies are sent automatically.</small></span><input type="checkbox" checked={Boolean(settings.telegram_auto_approve)} onChange={e=>setSettings({...settings,telegram_auto_approve:e.target.checked})}/></label>
            <div className="ao-ok">Manual approval is currently {settings.telegram_auto_approve?"disabled because auto-approval is ON":"enabled"}.</div>
            <button className="ao-btn primary" onClick={saveSettings} disabled={busy}>Save Telegram settings</button>
            <button className="ao-btn" onClick={async()=>{const id=accounts.find(a=>a.enabled)?.telegram_user_id||"";if(!id)return fail(new Error("Add an allowed Telegram account first."));const d=await act("test_telegram",{chat_id:id});ok(d.webhook?"Telegram test delivered and webhook configured.":"Telegram test completed.");}}>Test allowed account</button>
          </div>
        </div>
      </section>}

      {tab==="automation"&&<section className="ao-two">
        <div className="ao-card">
          <div className="ao-kicker">REPLY AUTOMATION</div>
          <h2>How should Unmask handle creator replies?</h2>
          <p className="ao-muted">Choose whether every AI-generated follow-up waits for your approval or is sent automatically.</p>
          <label className="ao-switch" style={{marginTop:18}}>
            <span><strong>Auto-approve AI replies</strong><br/><small className="ao-muted">When OFF, every suggested response is sent to you for approval first. When ON, matching responses can be sent automatically.</small></span>
            <input type="checkbox" checked={Boolean(settings.telegram_auto_approve)} onChange={e=>setSettings({...settings,telegram_auto_approve:e.target.checked})}/>
          </label>
          <div className={settings.telegram_auto_approve?"ao-alert":"ao-ok"} style={{marginTop:16}}>
            {settings.telegram_auto_approve ? "AUTO-APPROVAL IS ON — AI-selected replies may be sent automatically." : "MANUAL APPROVAL IS ON — nothing is sent automatically until you approve it."}
          </div>
          <button className="ao-btn primary" onClick={saveSettings} disabled={busy}>Save automation setting</button>
        </div>
        <div className="ao-card">
          <div className="ao-kicker">WORKFLOW</div>
          <h2>Reply process</h2>
          <ol className="ao-muted" style={{lineHeight:1.9,paddingLeft:22}}>
            <li>Creator replies to an outreach email.</li>
            <li>AI classifies the message and explains what the creator wants.</li>
            <li>AI selects the best tagged response template.</li>
            <li><strong>Manual mode:</strong> you receive the suggestion and approve/reject it.</li>
            <li><strong>Auto mode:</strong> the approved rule sends the matching follow-up automatically.</li>
          </ol>
        </div>
      </section>}

      {tab==="settings"&&<section className="ao-two">
        <div className="ao-card"><div className="ao-kicker">AI CONFIGURATION</div><h2>Reply intelligence</h2><div className="ao-form">
          <div className="ao-field"><label>Primary provider</label><select value={String(settings.ai_provider||"gemini")} onChange={e=>setSettings({...settings,ai_provider:e.target.value})}><option value="gemini">Gemini</option><option value="openrouter">OpenRouter</option></select></div>
          <div className="ao-field"><label>Model</label><input value={String(settings.ai_model||"")} onChange={e=>setSettings({...settings,ai_model:e.target.value})}/></div>
          <div className="ao-ok">Provider failover is enabled in the backend: if the primary provider fails, the other configured provider is tried automatically.</div>
          <button className="ao-btn primary" onClick={saveSettings} disabled={busy}>Save AI settings</button>
        </div></div>
        <div className="ao-card"><div className="ao-kicker">WORKFLOW</div><h2>How replies move</h2><ol className="ao-muted" style={{lineHeight:1.8,paddingLeft:22}}><li>Inbox reply is imported.</li><li>Gemini or OpenRouter classifies it, with automatic failover.</li><li>AI insight explains what the creator wants.</li><li>A tagged reply template is selected.</li><li>Default: Telegram sends the message and suggested reply for approval.</li><li>Approve to send, or enable auto-approval when ready.</li></ol></div>
      </section>}
    </main>
  </div>;
}

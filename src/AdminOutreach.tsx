import { useEffect, useMemo, useRef, useState } from "react";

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

.ao-wrap-messages{max-width:none;padding:0 24px 24px;height:calc(100vh - 88px);overflow:hidden;display:flex;flex-direction:column}
.ao-wrap-messages .ao-tabs{flex:0 0 auto;margin:16px 0 12px}
.msg-app{min-height:0;flex:1;display:grid;grid-template-columns:360px minmax(0,1fr);background:#fff;border:1px solid #e7e0df;overflow:hidden}
.msg-list{min-width:0;border-right:1px solid #e7e0df;display:flex;flex-direction:column;background:#fff}
.msg-list-head{padding:16px;border-bottom:1px solid #e7e0df}
.msg-search{width:100%;border:1px solid #d8cfcd;border-radius:10px;padding:10px 12px;background:#faf8f7;outline:none}
.msg-filters{display:flex;gap:5px;margin-top:10px}
.msg-filter{border:0;background:transparent;color:#6f6767;padding:7px 9px;border-radius:8px;font-weight:700;font-size:12px;cursor:pointer}
.msg-filter.active{background:#f3e9eb;color:#750018}
.msg-test{display:flex;align-items:center;justify-content:space-between;margin-top:10px;font-size:12px;color:#766f6f}
.msg-test input{accent-color:#750018}
.msg-list-scroll{overflow:auto;min-height:0;flex:1}
.msg-conv{width:100%;border:0;border-bottom:1px solid #f0e9e7;background:#fff;text-align:left;padding:13px 14px;display:grid;grid-template-columns:40px minmax(0,1fr) auto;gap:10px;cursor:pointer}
.msg-conv:hover{background:#faf7f6}.msg-conv.selected{background:#f6ecee}
.msg-avatar{width:40px;height:40px;border-radius:50%;display:grid;place-items:center;background:#eee5e5;color:#750018;font-weight:800}
.msg-conv-main{min-width:0}.msg-conv-top{display:flex;justify-content:space-between;gap:8px}.msg-name{font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.msg-preview{font-size:12px;color:#766f6f;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:3px}
.msg-time{font-size:10px;color:#8b8383;white-space:nowrap}.msg-unread{width:8px;height:8px;border-radius:50%;background:#750018;align-self:center}
.msg-view{min-width:0;display:flex;flex-direction:column;background:#fbfaf9}
.msg-view-head{padding:14px 18px;border-bottom:1px solid #e7e0df;background:#fff;display:flex;align-items:center;gap:12px;flex:0 0 auto}
.msg-back{display:none;border:0;background:transparent;font-size:20px;padding:4px;cursor:pointer}
.msg-view-title{min-width:0}.msg-view-title strong{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.msg-view-title span{display:block;color:#766f6f;font-size:12px;margin-top:2px}
.msg-thread{min-height:0;flex:1;overflow:auto;padding:22px 22px 16px;display:flex;flex-direction:column;gap:12px}
.msg-empty{margin:auto;text-align:center;color:#766f6f}.msg-empty strong{display:block;color:#4f4949;margin-bottom:5px}
.msg-bubble-row{display:flex}.msg-bubble-row.inbound{justify-content:flex-start}.msg-bubble-row.outbound{justify-content:flex-end}
.msg-bubble{max-width:min(720px,78%);padding:10px 12px;border-radius:15px;background:#eeeae8;color:#292526;white-space:pre-wrap;line-height:1.48;font-size:14px}
.msg-bubble-row.outbound .msg-bubble{background:#750018;color:#fff;border-bottom-right-radius:5px}.msg-bubble-row.inbound .msg-bubble{border-bottom-left-radius:5px}
.msg-meta{font-size:10px;opacity:.7;margin-top:7px;display:flex;gap:7px;justify-content:flex-end}.msg-quote-toggle{border:0;background:transparent;color:inherit;text-decoration:underline;opacity:.8;font-size:11px;padding:0;cursor:pointer;margin-bottom:7px}
.msg-composer{flex:0 0 auto;border-top:1px solid #e7e0df;background:#fff;padding:10px 14px}
.msg-subject{width:100%;border:0;border-bottom:1px solid #eee7e5;padding:6px 4px 9px;outline:none;font-size:12px}
.msg-compose-row{display:flex;align-items:flex-end;gap:8px;margin-top:6px}.msg-compose-row textarea{flex:1;min-height:42px;max-height:140px;resize:none;border:0;outline:none;padding:8px 4px;line-height:1.4}.msg-send{flex:0 0 auto}
@media(max-width:800px){
 .ao-wrap-messages{padding:0;height:calc(100vh - 76px)}
 .ao-wrap-messages .ao-tabs{padding:0 12px;margin:10px 0}
 .msg-app{border-left:0;border-right:0;border-radius:0;grid-template-columns:1fr}
 .msg-list{border-right:0}.msg-view{display:none}
 .msg-app.thread-open .msg-list{display:none}.msg-app.thread-open .msg-view{display:flex}
 .msg-back{display:block}.msg-thread{padding:16px 12px}.msg-bubble{max-width:88%}
}
@media(min-width:801px){.msg-list{display:flex!important}.msg-view{display:flex!important}}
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
  const [messageView,setMessageView]=useState<"all"|"unread"|"sent">("all");
  const [selectedConversation,setSelectedConversation]=useState<string|null>(null);
  const [showTests,setShowTests]=useState(false);
  const [unread,setUnread]=useState<Set<string>>(new Set());
  const [expandedQuotes,setExpandedQuotes]=useState<Set<string>>(new Set());
  const [composer,setComposer]=useState({subject:"",body:""});
  const messageEndRef=useRef<HTMLDivElement|null>(null);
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
      setAnalytics(results[0]);setPending(results[1].replies||[]);setTemplates(results[2].templates||[]);setAccounts(results[3].accounts||[]);setBookings(results[4].bookings||[]);setSettings(results[5].settings||{});setBot(results[6].bot||null);setMessages(results[7].messages||[]);
      const latestByKey=new Map<string,any>();for(const m of (results[7].messages||[])){const k=String(m.contact_id||m.from_email||m.to_email||"").toLowerCase();const prev=latestByKey.get(k);if(!prev||new Date(m.received_at).getTime()>new Date(prev.received_at).getTime())latestByKey.set(k,m);}
      setUnread(new Set([...latestByKey.entries()].filter(([,m])=>m.direction==="inbound").map(([k])=>k).filter(Boolean)));setSignedIn(true);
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
    <main className={"ao-wrap "+(tab==="messages"?"ao-wrap-messages":"")}>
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

      {tab==="messages"&&<MessageCenter
        messages={messages}
        messageSearch={messageSearch}
        setMessageSearch={setMessageSearch}
        messageView={messageView}
        setMessageView={setMessageView}
        selectedConversation={selectedConversation}
        setSelectedConversation={setSelectedConversation}
        showTests={showTests}
        setShowTests={setShowTests}
        unread={unread}
        setUnread={setUnread}
        expandedQuotes={expandedQuotes}
        setExpandedQuotes={setExpandedQuotes}
        composer={composer}
        setComposer={setComposer}
        busy={busy}
        act={act}
        setMessages={setMessages}
        messageEndRef={messageEndRef}
      />}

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
function MessageCenter(props:{
 messages:Message[];messageSearch:string;setMessageSearch:(v:string)=>void;messageView:"all"|"unread"|"sent";setMessageView:(v:"all"|"unread"|"sent")=>void;
 selectedConversation:string|null;setSelectedConversation:(v:string|null)=>void;showTests:boolean;setShowTests:(v:boolean)=>void;
 unread:Set<string>;setUnread:(v:Set<string>)=>void;expandedQuotes:Set<string>;setExpandedQuotes:(v:Set<string>)=>void;
 composer:{subject:string;body:string};setComposer:(v:{subject:string;body:string})=>void;busy:boolean;
 act:(action:string,extra?:Record<string,unknown>,message?:string)=>Promise<any>;setMessages:(v:Message[]|((x:Message[])=>Message[]))=>void;
 messageEndRef:React.RefObject<HTMLDivElement|null>;
}){
 const {messages,messageSearch,setMessageSearch,messageView,setMessageView,selectedConversation,setSelectedConversation,showTests,setShowTests,unread,setUnread,expandedQuotes,setExpandedQuotes,composer,setComposer,busy,act,setMessages,messageEndRef}=props;
 const isTest=(m:Message)=>/smtp connection test|test recipient/i.test([m.subject,m.from_email,m.to_email,m.contact?.full_name,m.body_text].filter(Boolean).join(" "));
 const emailFor=(m:Message)=>(m.direction==="inbound"?m.from_email:m.to_email)||m.contact?.email||"";
 const conversations=useMemo(()=>{
   const map=new Map<string,{key:string;email:string;name:string;messages:Message[];latest:Message}>();
   for(const m of messages){
     if(!showTests&&isTest(m))continue;
     const key=(m.contact_id||emailFor(m)).toLowerCase();
     if(!key)continue;
     const existing=map.get(key);
     if(existing) existing.messages.push(m);
     else map.set(key,{key,email:emailFor(m),name:m.contact?.full_name||emailFor(m),messages:[m],latest:m});
   }
   return [...map.values()].map(c=>({...c,messages:c.messages.sort((a,b)=>new Date(a.received_at).getTime()-new Date(b.received_at).getTime()),latest:c.messages[c.messages.length-1]}))
     .sort((a,b)=>new Date(b.latest.received_at).getTime()-new Date(a.latest.received_at).getTime())
     .filter(c=>{const q=messageSearch.trim().toLowerCase();const matches=!q||[c.email,c.name,c.latest.subject,c.latest.body_text].some(v=>String(v||"").toLowerCase().includes(q));const unreadMatch=messageView!=="unread"||unread.has(c.key);const sentMatch=messageView!=="sent"||c.messages.some(m=>m.direction==="outbound");return matches&&unreadMatch&&sentMatch;});
 },[messages,showTests,messageSearch,messageView,unread]);
 const allConversations=useMemo(()=>{
   const map=new Map<string,{key:string;email:string;name:string;messages:Message[];latest:Message}>();
   for(const m of messages){if(!showTests&&isTest(m))continue;const key=(m.contact_id||emailFor(m)).toLowerCase();if(!key)continue;const existing=map.get(key);if(existing)existing.messages.push(m);else map.set(key,{key,email:emailFor(m),name:m.contact?.full_name||emailFor(m),messages:[m],latest:m});}
   return [...map.values()].map(c=>({...c,messages:c.messages.sort((a,b)=>new Date(a.received_at).getTime()-new Date(b.received_at).getTime()),latest:c.messages[c.messages.length-1]})).sort((a,b)=>new Date(b.latest.received_at).getTime()-new Date(a.latest.received_at).getTime());
 },[messages,showTests]);
 const selected=allConversations.find(c=>c.key===selectedConversation)||null;
 useEffect(()=>{if(selected&&selected.messages.length){requestAnimationFrame(()=>messageEndRef.current?.scrollIntoView({block:"end"}));}},[selectedConversation,messages.length]);
 useEffect(()=>{if(!selectedConversation&&conversations.length===0)return; if(selectedConversation&&!conversations.some(c=>c.key===selectedConversation))setSelectedConversation(null)},[conversations.length,selectedConversation]);
 function select(c:any){setSelectedConversation(c.key);const next=new Set(unread);next.delete(c.key);setUnread(next);const last=c.messages[c.messages.length-1];setComposer({subject:last.subject?.startsWith("Re:")?last.subject:"Re: "+(last.subject||"Unmask Creator Outreach"),body:""});}
 function initials(name:string){return name.split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0]).join("").toUpperCase()||"U"}
 function time(v:string){return new Date(v).toLocaleTimeString("en-NG",{hour:"2-digit",minute:"2-digit",hour12:false})}
 function date(v:string){const d=new Date(v),now=new Date();return d.toDateString()===now.toDateString()?time(v):d.toLocaleDateString("en-NG",{day:"2-digit",month:"short"})}
 function quoteParts(text:string){const lines=String(text||"").split("\\n");const quoted:number[]=[];const visible:string[]=[];let inQuote=false;for(let i=0;i<lines.length;i++){const l=lines[i];const q=/^\\s*>/.test(l)||/^\\s*On .+ wrote:\\s*$/.test(l);if(q)inQuote=true;if(inQuote)quoted.push(i);else visible.push(l);}return {visible:visible.join("\\n").trim(),quoted:quoted.map(i=>lines[i]).join("\\n").trim()};}
 async function send(){
   if(!selected||!composer.body.trim())return;
   const last=selected.messages[selected.messages.length-1];
   const d=await act("send_message",{contact_id:last.contact_id,subject:composer.subject||"Re: "+(last.subject||"Unmask Creator Outreach"),body_text:composer.body.trim(),in_reply_to:last.id,thread_key:(last as any).thread_key||null},"Message sent.");
   if(d.message){setMessages(prev=>[...prev,d.message]);setComposer({subject:composer.subject||"Re: "+(last.subject||"Unmask Creator Outreach"),body:""});}
 }
 return <section className={"msg-app "+(selected?"thread-open":"")}>
   <aside className="msg-list">
     <div className="msg-list-head">
       <input className="msg-search" value={messageSearch} onChange={e=>setMessageSearch(e.target.value)} placeholder="Search conversations" />
       <div className="msg-filters">{(["all","unread","sent"] as const).map(f=><button className={"msg-filter "+(messageView===f?"active":"")} key={f} onClick={()=>setMessageView(f)}>{f==="all"?"All":f==="unread"?"Unread":"Sent"}</button>)}</div>
       <label className="msg-test"><span>Show test messages</span><input type="checkbox" checked={showTests} onChange={e=>setShowTests(e.target.checked)}/></label>
     </div>
     <div className="msg-list-scroll">
       {conversations.map(c=><button className={"msg-conv "+(selectedConversation===c.key?"selected":"")} key={c.key} onClick={()=>select(c)}>
         <div className="msg-avatar">{initials(c.name)}</div>
         <div className="msg-conv-main"><div className="msg-conv-top"><span className="msg-name">{c.name}</span><span className="msg-time">{date(c.latest.received_at)}</span></div><div className="msg-preview">{c.latest.direction==="outbound"?"You: ":""}{c.latest.body_text||c.latest.subject||"No message"}</div></div>
         {unread.has(c.key)&&<span className="msg-unread" aria-label="Unread"/>}
       </button>)}
       {conversations.length===0&&<div className="msg-empty" style={{padding:30}}>No conversations found.</div>}
     </div>
   </aside>
   <section className="msg-view">
     {selected?<><header className="msg-view-head"><button className="msg-back" onClick={()=>setSelectedConversation(null)} aria-label="Back">‹</button><div className="msg-avatar">{initials(selected.name)}</div><div className="msg-view-title"><strong>{selected.name}</strong><span>{selected.email}</span></div></header>
       <div className="msg-thread">
         {selected.messages.map(m=>{const parts=quoteParts(m.body_text||"");const expanded=expandedQuotes.has(m.id);return <div className={"msg-bubble-row "+(m.direction==="outbound"?"outbound":"inbound")} key={m.id}><div className="msg-bubble">{parts.quoted&&<button className="msg-quote-toggle" onClick={()=>{const n=new Set(expandedQuotes);expanded?n.delete(m.id):n.add(m.id);setExpandedQuotes(n)}}>{expanded?"Hide earlier messages":"Show earlier messages"}</button>}{expanded&&<div style={{opacity:.6,marginBottom:8,fontSize:12,whiteSpace:"pre-wrap"}}>{parts.quoted}</div>}<div>{parts.visible||(!parts.quoted?m.body_text:"[Quoted message]")}</div><div className="msg-meta"><span>{time(m.received_at)}</span>{m.direction==="outbound"&&<span>Sent</span>}</div></div></div>})}<div ref={messageEndRef}/></div>
       <div className="msg-composer"><input className="msg-subject" value={composer.subject} onChange={e=>setComposer({...composer,subject:e.target.value})} placeholder="Subject" /><div className="msg-compose-row"><textarea value={composer.body} onChange={e=>setComposer({...composer,body:e.target.value})} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();send();}}} placeholder="Write a reply…"/><button className="ao-btn primary msg-send" disabled={busy||!composer.body.trim()} onClick={send}>Send</button></div></div>
     </>:<div className="msg-empty"><strong>Select a conversation</strong><span>Choose a creator from the list to view the thread.</span></div>}
   </section>
 </section>;
}

}

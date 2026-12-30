import { useEffect, useMemo, useRef, useState } from "react";
import type { Dispatch, SetStateAction } from "react";

const OUTREACH_URL = "https://kacfixyhebhqwaupppjd.supabase.co/functions/v1/creator-outreach";
type Tab = "overview" | "messages" | "replies" | "research" | "creators" | "followups" | "analytics" | "templates" | "telegram" | "automation" | "settings";
type Account = { id:string; telegram_user_id:string; display_name:string|null; enabled:boolean; created_at:string };
type Template = { id:string; name:string; tags:string[]; subject:string|null; body_text:string; is_active:boolean };
type Pending = { id:string; suggested_subject:string|null; suggested_body:string; ai_reason:string|null; status:string; created_at:string; message?:{from_email:string;subject:string;body_text:string;received_at:string}; contact?:{email:string;full_name:string} };
type Analytics = { inbound:number; outbound:number; replied_contacts:number; campaigns_sent:number; booked_calls:number; pending_approvals:number };
type Booking = { id:string; creator_name:string; creator_email:string; starts_at:string; duration_minutes:number; status:string; notes:string|null };
type Creator = { id:string; email:string; full_name:string|null; source:string|null; tags:string[]; status:string; notes:string|null; phone?:string|null; platform?:string|null; social_handle?:string|null; last_contacted_at?:string|null; next_followup_at?:string|null };
type Followup = { id:string; contact_id:string; due_at:string; status:string; subject:string|null; body_text:string|null; notes:string|null; contact?:Creator };
type ResearchLead = { id:string; name:string|null; handle:string|null; platform:string|null; email:string|null; location:string|null; category:string|null; followers:number|null; bio:string|null; qualification_status:string; outreach_contact_id:string|null; researched_at:string; profile_url:string|null };
type Message = { id:string; contact_id:string|null; direction:string; subject:string|null; body_text:string|null; from_email:string|null; to_email:string|null; received_at:string; ai_label:string|null; ai_summary:string|null; ai_confidence:number|null; thread_key?:string|null; in_reply_to?:string|null; provider_message_id?:string|null; contact?:{email:string;full_name:string|null;status:string}|null };

function messageContactEmail(m:Message):string {
  const directional=m.direction==="inbound"?m.from_email:m.to_email;
  return String(directional||m.contact?.email||m.from_email||m.to_email||"").trim().toLowerCase();
}
function messageConversationKey(m:Message):string {
  const email=messageContactEmail(m);
  // IMAP References are stored as a space-separated list; the first ID is the thread root.
  const threadSource=String(m.thread_key||m.in_reply_to||m.provider_message_id||"").trim();
  const root=threadSource.match(/<[^>]+>|\\S+/)?.[0]?.toLowerCase()||"";
  if(root)return `${email}|${root}`;
  const subject=String(m.subject||"").replace(/^(?:re|fw|fwd)\\s*:\\s*/i,"").trim().toLowerCase();
  return `${email}|subject:${subject||m.contact_id||"unknown"}`;
}
const READ_MESSAGES_STORAGE_KEY="unmask_creator_outreach_read_at_v1";
function isTestMessage(m:Message):boolean{
  return /smtp connection test|test recipient/i.test([m.subject,m.from_email,m.to_email,m.contact?.full_name,m.body_text].filter(Boolean).join(" "));
}
function creatorInitials(name:string):string{
  return name.split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0]).join("").toUpperCase()||"U";
}
function formatMessageTimestamp(v:string):string{
  const d=new Date(v); const diff=Date.now()-d.getTime();
  if(diff>=0&&diff<24*60*60*1000)return d.toLocaleTimeString("en-NG",{hour:"2-digit",minute:"2-digit",hour12:false});
  return d.toLocaleDateString("en-NG",{day:"2-digit",month:"short"})+", "+d.toLocaleTimeString("en-NG",{hour:"2-digit",minute:"2-digit",hour12:false});
}
function messagePreview(m:Message):string{
  const body=String(m.body_text||m.subject||"No message");
  return m.direction==="outbound"&&!/^You:\s*/i.test(body)?"You: "+body:body;
}

const css = String.raw`
.ao-tabs{align-items:center;gap:10px}.ao-nav-group{display:flex;align-items:center;gap:8px}.ao-nav-label{display:none;font-size:9px;font-weight:900;letter-spacing:.12em;color:#948989;margin-right:1px}.ao-more-tab{display:none}
.overview-helper{margin:4px 0 0}.overview-section-head h2,.overview-two .ao-card h2{margin:0;font-size:18px;letter-spacing:-.02em}.overview-attention{box-shadow:none}.ao-card{box-shadow:none}
.reply-item{box-shadow:none}.reply-item-head{min-width:0}.reply-person{min-width:0}.reply-person>div{min-width:0}.reply-person strong,.reply-person small{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
@media(min-width:801px){.ao-nav-config{padding-left:10px;margin-left:2px;border-left:1px solid #e7e0df}.ao-nav-label{display:block}}
@media(max-width:800px){
 .ao-tabs{gap:6px;align-items:center}.ao-nav-group{gap:6px}.ao-nav-work{flex:1;min-width:0}.ao-nav-work .ao-tab{flex:0 0 auto}.ao-nav-label{display:none}.ao-more-tab{display:inline-flex;align-items:center;gap:5px;flex:0 0 auto}.ao-nav-config{display:none}.ao-tabs{flex-wrap:wrap}
 .overview-page{min-width:0}.overview-attention{padding:15px}.attention-item{min-height:62px}.overview-helper{display:none}
}
@media(max-width:520px){
 .ao-nav-work{width:100%}.ao-nav-work .ao-tab{flex:1 1 0;text-align:center;padding:9px 8px}.ao-more-tab{margin-left:auto}.ao-nav-config{order:3}
 .overview-metrics{grid-template-columns:1fr 1fr}.overview-metrics .metric-compact{min-width:0}.metric-compact .ao-muted{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
 .attention-item{padding:12px}.attention-item strong{font-size:18px}.attention-item b{font-size:10px}
 .overview-two{gap:10px}.activity-row{grid-template-columns:34px minmax(0,1fr) auto}.activity-main small{max-width:100%}
}

.ao{min-height:100vh;background:#f7f4f3;color:#201c1d;font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
.ao *{box-sizing:border-box}.ao button,.ao input,.ao textarea,.ao select{font:inherit}.ao button:focus-visible,.ao input:focus-visible,.ao textarea:focus-visible,.ao select:focus-visible{outline:3px solid #d7a9b1;outline-offset:2px}
.ao-head{background:#fff;border-bottom:1px solid #e7e0df;position:sticky;top:0;z-index:10}.ao-head-in{max-width:1180px;margin:auto;padding:18px 24px;display:flex;justify-content:space-between;align-items:center;gap:20px}
.ao-brand{font-weight:800;letter-spacing:-.02em}.ao-brand span{color:#750018}.ao-head small{color:#777;font-weight:600}.ao-admin-nav{position:relative}.ao-hamburger{width:42px;height:42px;border:1px solid #ddd4d2;background:#fff;border-radius:11px;display:grid;place-items:center;gap:4px;padding:9px;cursor:pointer}.ao-hamburger span{display:block;width:19px;height:2px;border-radius:999px;background:#292526}.ao-admin-menu{position:absolute;right:0;top:50px;z-index:40;width:220px;background:#fff;border:1px solid #e7e0df;border-radius:14px;padding:7px;box-shadow:0 18px 50px #2b10101f}.ao-admin-menu-title{padding:8px 10px 6px;font-size:10px;font-weight:900;letter-spacing:.12em;color:#8b8181}.ao-admin-menu-item{display:block;padding:10px;border-radius:9px;text-decoration:none;color:#292526;font-size:13px;font-weight:700}.ao-admin-menu-item.active,.ao-admin-menu-item:hover{background:#f3e9eb;color:#750018}.ao-wrap{max-width:1180px;margin:auto;padding:28px 24px 60px}
.ao-tabs{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:22px}.ao-tab{border:1px solid #ddd4d2;background:#fff;padding:10px 15px;border-radius:999px;cursor:pointer}.ao-tab.active{background:#750018;color:#fff;border-color:#750018}
.ao-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:14px}.ao-card{background:#fff;border:1px solid #e7e0df;border-radius:16px;padding:18px;box-shadow:0 3px 15px #2b10100a}.ao-card h3{margin:4px 0 8px;font-size:17px}.ao-kicker{font-size:11px;font-weight:800;letter-spacing:.1em;color:#7a7070}.ao-value{font-size:30px;font-weight:850;letter-spacing:-.04em}.ao-muted{color:#625b5b;font-size:13px}
.ao-section{margin-top:18px}.ao-row{display:flex;justify-content:space-between;align-items:center;gap:15px}.ao-actions{display:flex;gap:8px;flex-wrap:wrap}.ao-btn{border:1px solid #d8cfcd;background:#fff;border-radius:10px;padding:9px 13px;cursor:pointer;font-weight:700}.ao-btn.primary{background:#750018;color:#fff;border-color:#750018}.ao-btn.danger{color:#a00022}.ao-btn:disabled{opacity:.5;cursor:not-allowed}
.ao-alert{background:#fff4f4;border:1px solid #f0cfd2;color:#8a1028;padding:12px 14px;border-radius:12px;margin-bottom:15px}.ao-ok{background:#effaf3;border:1px solid #cdebd6;color:#176637;padding:12px 14px;border-radius:12px;margin-bottom:15px}
.ao-form{display:grid;gap:12px}.ao-field{display:grid;gap:6px}.ao-field label{font-size:12px;font-weight:800}.ao-field input,.ao-field textarea,.ao-field select{width:100%;border:1px solid #d8cfcd;border-radius:10px;background:#fff;padding:10px 12px}.ao-field textarea{min-height:130px;resize:vertical}
.ao-two{display:grid;grid-template-columns:1fr 1fr;gap:12px}.ao-table{width:100%;border-collapse:collapse}.ao-table th,.ao-table td{padding:12px 10px;border-bottom:1px solid #eee7e5;text-align:left;vertical-align:top;font-size:13px}.ao-table th{font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#7b7272}
.ao-item{border:1px solid #e7e0df;border-radius:14px;background:#fff;padding:16px;margin-bottom:12px}.ao-item p{white-space:pre-wrap;line-height:1.5}.ao-badge{display:inline-flex;padding:4px 8px;border-radius:999px;background:#f3e9eb;color:#750018;font-size:11px;font-weight:800}.ao-switch{display:flex;align-items:center;justify-content:space-between;gap:20px;padding:14px 0;border-bottom:1px solid #eee7e5}.ao-switch input{width:18px;height:18px}
.ao-login{max-width:460px;margin:80px auto;padding:24px}.ao-login .ao-card{padding:26px}.ao-empty{padding:30px;text-align:center;color:#766f6f}

.overview-section-head{margin-bottom:12px}.overview-section-head h2,.reply-page-head h2{margin:5px 0 0;font-size:20px;letter-spacing:-.02em}
.overview-attention{background:#fff;border:1px solid #e7e0df;border-radius:16px;padding:18px}.attention-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
.attention-item{border:1px solid #eee5e4;background:#fff;border-radius:12px;padding:14px;text-align:left;display:grid;grid-template-columns:34px minmax(0,1fr) auto;align-items:center;gap:10px;cursor:pointer}.attention-item:hover{background:#faf7f6}.attention-icon{width:30px;height:30px;border-radius:50%;display:grid;place-items:center;background:#f6ecee;color:#750018;font-weight:900}.attention-item strong{display:block;font-size:20px}.attention-item small{display:block;color:#766f6f;font-size:11px;margin-top:2px}.attention-item b{font-size:11px;color:#750018;white-space:nowrap}
.metric-compact{box-shadow:none}.overview-two{display:grid;grid-template-columns:1.45fr 1fr;gap:14px}.activity-list{margin-top:10px}.activity-row{width:100%;display:grid;grid-template-columns:34px minmax(0,1fr) auto;gap:10px;align-items:center;border:0;border-top:1px solid #eee7e5;background:transparent;padding:12px 2px;text-align:left;cursor:pointer}.activity-row:hover{background:#faf7f6}.activity-avatar{width:34px;height:34px;border-radius:50%;display:grid;place-items:center;background:#eee5e5;color:#750018;font-weight:800}.activity-main{min-width:0}.activity-main strong,.activity-main small,.activity-meta time,.activity-meta em{display:block}.activity-main strong{font-size:13px}.activity-main small{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#625b5b;margin-top:3px}.activity-email{font-size:12px}.activity-meta{display:grid;gap:4px;justify-items:end}.activity-meta time{font-size:12px;color:#5f5858}.activity-unread{display:inline-block;width:7px;height:7px;border-radius:50%;background:#750018}.activity-meta em{font-style:normal;font-size:10px;color:#750018;text-transform:capitalize}.call-list{margin-top:8px}.call-row{display:flex;justify-content:space-between;gap:15px;padding:13px 0;border-top:1px solid #eee7e5}.call-row div:last-child{text-align:right}.call-row strong,.call-row small{display:block}.call-row small{font-size:11px;color:#766f6f;margin-top:3px}.overview-system{display:grid;grid-template-columns:1fr 1fr;gap:10px}.system-status{background:#fff;border:1px solid #e7e0df;border-radius:12px;padding:13px 14px;display:grid;grid-template-columns:18px minmax(0,1fr) auto;gap:9px;align-items:center}.status-dot{color:#168345;font-size:13px}.status-dot.warning{color:#a76a00}.system-status strong,.system-status small{display:block}.system-status small{font-size:12px;color:#5f5858;margin-top:3px}.status-dot.neutral{color:#777}.approval-mode{display:inline-flex;align-items:center;padding:2px 6px;border-radius:999px;font-size:10px;font-weight:900;letter-spacing:.04em}.approval-manual{background:#f1eeee;color:#5d5656}.approval-auto{background:#fff0d6;color:#8a5700}
.reply-page-head{display:flex;justify-content:space-between;gap:20px;align-items:flex-start;margin-bottom:16px}.reply-page-head p{max-width:700px;margin:7px 0 0}.reply-toolbar{display:flex;gap:10px;align-items:center;margin-bottom:14px}.reply-search{flex:1;border:1px solid #d8cfcd;border-radius:10px;padding:10px 12px;background:#fff;outline:none}.reply-filters{display:flex;gap:5px;overflow:auto}.reply-queue{display:grid;gap:12px}.reply-empty{display:grid;gap:5px;text-align:center;padding:50px}.reply-empty span{color:#766f6f;font-size:13px}.reply-item{background:#fff;border:1px solid #e7e0df;border-radius:14px;padding:18px}.reply-item-head{display:flex;justify-content:space-between;gap:15px;align-items:flex-start;border-bottom:1px solid #eee7e5;padding-bottom:13px}.reply-person{display:flex;gap:10px;align-items:center}.reply-person strong,.reply-person small{display:block}.reply-person small{font-size:11px;color:#766f6f;margin-top:2px}.reply-item-meta{display:flex;align-items:center;gap:8px}.reply-columns{display:grid;grid-template-columns:1fr 1fr;gap:18px;padding:16px 0}.reply-original,.reply-ai{min-width:0}.reply-original p{white-space:pre-wrap;line-height:1.5;margin:8px 0 12px}.ai-reason{font-size:13px;color:#5d5656;background:#faf7f6;border-left:3px solid #d7c3c6;padding:9px 11px;margin:8px 0 10px;line-height:1.45}.suggested-reply{white-space:pre-wrap;line-height:1.55;background:#f6ecee;border-radius:10px;padding:12px;font-size:13px}.reply-actions{border-top:1px solid #eee7e5;padding-top:12px;display:flex;justify-content:space-between;align-items:center;gap:10px}
@media(max-width:800px){.ao-grid{grid-template-columns:1fr 1fr}.ao-two{grid-template-columns:1fr}.ao-wrap{padding:20px 14px 50px}.ao-head-in{padding:15px 14px}.ao-tabs{padding-bottom:3px}.ao-tab{flex:0 0 auto}.attention-grid{grid-template-columns:1fr}.overview-two,.overview-system{grid-template-columns:1fr}.reply-page-head{display:block}.reply-page-head .ao-btn{margin-top:12px}.reply-toolbar{display:block}.reply-filters{margin-top:8px}.reply-columns{grid-template-columns:1fr;gap:12px}.reply-item-head{display:block}.reply-item-meta{margin-top:10px}.reply-actions{display:block}.reply-actions .ao-actions{margin-top:10px}}
@media(max-width:520px){.ao-grid{grid-template-columns:1fr}.overview-metrics{grid-template-columns:1fr 1fr}.metric-compact{padding:14px}.metric-compact .ao-value{font-size:24px}.attention-item{grid-template-columns:30px minmax(0,1fr) auto}.reply-item{padding:14px}.reply-item .ao-actions{display:grid;grid-template-columns:1fr 1fr}.reply-item .ao-actions .ao-btn:last-child{grid-column:1/-1}}
@media(max-width:767px){
 .ao-wrap-messages{height:calc(100vh - 78px);padding:0 12px 12px}
 .msg-app{display:block;position:relative;height:100%;min-height:0}
 .msg-list,.msg-view{width:100%;height:100%;min-height:0}
 .msg-app.thread-open .msg-list{display:none}
 .msg-app:not(.thread-open) .msg-view{display:none}
 .msg-back{display:inline-block}
 .msg-view-head{padding:10px 14px}
 .msg-thread{padding:16px 14px 12px}
 .msg-composer{padding:9px 10px 10px}
 .msg-bubble{max-width:70%}
}

.ao-wrap-messages{max-width:none;padding:0 24px 24px;height:calc(100vh - 88px);min-height:0;overflow:hidden;display:flex;flex-direction:column}
.ao-wrap-messages .ao-tabs{flex:0 0 auto;margin:16px 0 12px}
.msg-app{min-height:0;flex:1;display:grid;grid-template-columns:minmax(340px,360px) minmax(0,1fr);background:#fff;border:1px solid #e7e0df;overflow:hidden}
.msg-list{min-width:0;min-height:0;border-right:1px solid #e7e0df;display:flex;flex-direction:column;background:#fff}
.msg-list-head{flex:0 0 auto;padding:14px 16px;border-bottom:1px solid #e7e0df;background:#fff}
.msg-search{width:100%;border:1px solid #d8cfcd;border-radius:10px;padding:10px 12px;background:#faf8f7;outline:none;font-size:14px}
.msg-filters{display:flex;gap:4px;margin-top:9px}
.msg-filter{border:0;background:transparent;color:#5f5858;padding:7px 10px;border-radius:8px;font-weight:700;font-size:12px;cursor:pointer}
.msg-filter.active{background:#f3e9eb;color:#750018}
.msg-test{display:inline-flex;align-items:center;gap:8px;margin-top:10px;font-size:12px;color:#5f5858;cursor:pointer}
.msg-test input{accent-color:#750018;margin:0;width:15px;height:15px}
.msg-list-scroll{overflow:auto;min-height:0;flex:1}
.msg-conv{width:100%;border:0;border-bottom:1px solid #f0e9e7;background:#fff;text-align:left;padding:13px 14px;display:grid;grid-template-columns:40px minmax(0,1fr) auto;gap:10px;cursor:pointer}
.msg-conv:hover{background:#faf7f6}.msg-conv.selected{background:#f6ecee;box-shadow:inset 3px 0 0 #750018}
.msg-avatar{width:40px;height:40px;border-radius:50%;display:grid;place-items:center;background:#eee5e5;color:#750018;font-weight:800;flex:0 0 auto}
.msg-conv-main{min-width:0}.msg-conv-top{display:flex;align-items:center;justify-content:space-between;gap:8px}.msg-name{font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.msg-preview{font-size:12px;color:#5f5858;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:3px}.msg-time{font-size:12px;color:#5f5858;white-space:nowrap}.msg-unread{width:8px;height:8px;border-radius:50%;background:#750018;align-self:center}
.msg-view{min-width:0;min-height:0;display:flex;flex-direction:column;background:#fbfaf9}
.msg-view-head{padding:12px 18px;border-bottom:1px solid #e7e0df;background:#fff;display:flex;align-items:center;gap:12px;flex:0 0 auto}
.msg-back{display:none;border:0;background:transparent;color:#750018;font-size:14px;font-weight:700;padding:6px 4px;cursor:pointer}
.msg-view-title{min-width:0}.msg-view-title strong{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.msg-view-title span{display:block;color:#5f5858;font-size:12px;margin-top:2px}.msg-view-status{display:inline-flex;margin-top:5px;padding:2px 7px;border-radius:999px;background:#f3e9eb;color:#750018;font-size:12px;font-weight:700}
.msg-thread{min-height:0;flex:1;overflow:auto;padding:22px 22px 16px;display:flex;flex-direction:column;gap:12px;overscroll-behavior:contain}
.msg-empty{margin:auto;text-align:center;color:#5f5858;padding:24px}.msg-empty strong{display:block;color:#292526;margin-bottom:5px}
.msg-bubble-row{display:flex}.msg-bubble-row.inbound{justify-content:flex-start}.msg-bubble-row.outbound{justify-content:flex-end}
.msg-bubble{max-width:min(70%,720px);padding:11px 13px;border-radius:15px;background:#eeeae8;color:#292526;white-space:pre-wrap;line-height:1.48;font-size:14px;overflow-wrap:anywhere}
.msg-bubble-row.outbound .msg-bubble{background:#750018;color:#fff;border-bottom-right-radius:5px}.msg-bubble-row.inbound .msg-bubble{border-bottom-left-radius:5px}
.msg-meta{font-size:12px;opacity:.8;margin-top:7px;display:flex;gap:7px;justify-content:flex-end}.msg-quote-toggle{border:0;background:transparent;color:inherit;text-decoration:underline;opacity:.85;font-size:12px;padding:0;cursor:pointer;margin-bottom:7px}
.msg-composer{flex:0 0 auto;border-top:1px solid #e7e0df;background:#fff;padding:10px 14px 12px}
.msg-subject-row{display:flex;align-items:center;gap:8px;border-bottom:1px solid #eee7e5;padding:0 2px 8px;margin-bottom:8px}
.msg-subject-label{font-size:12px;font-weight:700;color:#5f5858}
.msg-subject{flex:1;min-width:0;border:0;outline:none;background:transparent;font-size:13px;color:#292526;padding:3px 0}
.msg-body-label{display:block;font-size:12px;font-weight:700;color:#5f5858;margin:0 0 6px 2px}
.msg-compose-shell{position:relative;width:100%;min-width:0}
.msg-compose-row{display:block;width:100%;margin:0}
.msg-compose-row textarea{display:block;width:100%;box-sizing:border-box;min-width:0;min-height:46px;max-height:140px;resize:none;border:1px solid #ddd5d3;border-radius:22px;outline:none;padding:11px 62px 11px 15px;line-height:1.4;background:#faf8f7;font-size:14px;color:#292526}
.msg-compose-row textarea:focus{outline:2px solid #750018;outline-offset:2px;border-color:#750018;background:#fff}
.msg-send{position:absolute;right:7px;bottom:7px;width:36px;height:36px;min-width:36px;min-height:36px;margin:0;padding:0;border:0;border-radius:50%;display:grid;place-items:center;box-sizing:border-box;font-size:0;line-height:0;background:#750018;color:#fff;cursor:pointer}
.msg-send:hover:not(:disabled){background:#5f0013}
.msg-send:disabled{background:#d7d3d2;color:#8a8482;opacity:1;cursor:not-allowed}
.msg-send svg{display:block;width:18px;height:18px;flex:0 0 auto}
.msg-search:focus-visible,.msg-filter:focus-visible,.msg-test:focus-within,.msg-conv:focus-visible,.msg-back:focus-visible,.msg-subject:focus-visible,.msg-send:focus-visible{outline:2px solid #750018;outline-offset:2px}
@media(max-width:1100px) and (min-width:801px){.msg-app{grid-template-columns:300px minmax(0,1fr)}.msg-bubble{max-width:76%}}
@media(max-width:800px){
 .ao-wrap-messages{padding:0;height:calc(100vh - 76px)}
 .ao-wrap-messages .ao-tabs{padding:0 12px;margin:10px 0}
 .msg-app{border-left:0;border-right:0;border-radius:0;grid-template-columns:1fr}
 .msg-list{border-right:0}.msg-view{display:none}
 .msg-app.thread-open .msg-list{display:none}.msg-app.thread-open .msg-view{display:flex}
 .msg-back{display:block}
 .msg-view-head{padding:10px 12px;gap:9px}
 .msg-thread{padding:12px 9px 10px}
 .msg-bubble{max-width:88%;font-size:14px}
 .msg-composer{padding:8px 9px calc(8px + env(safe-area-inset-bottom))}
 .msg-subject-row{padding-bottom:7px;margin-bottom:7px}
 .msg-subject{font-size:13px}
 .msg-compose-row textarea{min-height:42px;max-height:112px;padding:10px 58px 10px 14px;font-size:15px}
 .msg-send{right:6px;bottom:6px;width:38px;height:38px;min-width:38px;min-height:38px}
}
@media(min-width:801px){.msg-list{display:flex!important}.msg-view{display:flex!important}}
@media(min-width:641px) and (max-width:800px){
 .msg-app{grid-template-columns:minmax(220px,34%) minmax(0,1fr)}
 .msg-list,.msg-view{display:flex!important}
 .msg-back{display:none}
 .msg-thread{padding:16px 12px 12px}
 .msg-bubble{max-width:88%}
}

@media(max-width:767px){
 .ao-wrap-messages{height:calc(100vh - 78px);padding:0 12px 12px;overflow:hidden}
 .msg-app{display:block!important;position:relative;height:100%;min-height:0}
 .msg-list,.msg-view{width:100%;height:100%;min-height:0}
 .msg-app.thread-open .msg-list{display:none!important}
 .msg-app.thread-open .msg-view{display:flex!important}
 .msg-app:not(.thread-open) .msg-list{display:flex!important}
 .msg-app:not(.thread-open) .msg-view{display:none!important}
 .msg-back{display:inline-block!important}
}
@media(max-width:767px){
 .ao-head-in{padding:calc(12px + env(safe-area-inset-top)) 16px 12px;gap:12px}
 .ao-brand-block{min-width:0;flex:1}
 .ao-brand{font-size:16px;font-weight:600;line-height:20px;letter-spacing:-.01em}
 .ao-brand span{color:#750018}
 .ao-head small{display:block;max-width:220px;font-size:13px;line-height:18px;font-weight:500;color:#625b5b}
 .ao-head .ao-actions{flex:0 0 auto;gap:0}
 .ao-check-replies{width:44px;height:44px;min-width:44px;min-height:44px;padding:0;display:grid;place-items:center;border-radius:12px}
 .ao-check-replies svg{width:20px;height:20px;display:block}
 .ao-check-replies span{display:none}
 .ao-admin-nav,.ao-signout{display:none}
 .ao-head{box-shadow:none}
}
@media(max-width:767px){
 .ao-tabs{display:none}
 .ao-mobile-bottom-nav{position:fixed;left:16px;right:16px;bottom:calc(12px + env(safe-area-inset-bottom));height:64px;padding:6px;display:flex;align-items:stretch;z-index:25;background:#fff;border:1px solid #e7e0df;border-radius:999px;box-shadow:0 4px 12px rgba(0,0,0,.06)}
 .ao-mobile-nav-item{flex:1;min-width:0;min-height:44px;height:100%;padding:4px 2px;border:0;background:transparent;border-radius:999px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;color:#625b5b;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
 .ao-mobile-nav-item svg{width:20px;height:20px;flex:0 0 20px}
 .ao-mobile-nav-item span{font-size:12px;line-height:16px;font-weight:500;white-space:nowrap;letter-spacing:0;max-width:100%;overflow:visible}
 .ao-mobile-nav-item.active{color:#750018;background:#f3e6e8}
 .ao-mobile-nav-item:focus-visible{outline:2px solid #750018;outline-offset:2px}
 .ao-wrap{padding-bottom:calc(96px + env(safe-area-inset-bottom))}
 .ao-wrap-messages{padding-bottom:calc(96px + env(safe-area-inset-bottom))}
}
@media(min-width:768px){.ao-mobile-bottom-nav{display:none}}
@media(max-width:767px){
 .ao-more-overlay{position:fixed;inset:0;z-index:50;display:flex;align-items:flex-end;background:rgba(0,0,0,.4)}
 .ao-more-sheet{width:100%;max-height:80vh;overflow:auto;background:#fff;border-radius:20px 20px 0 0;padding:16px;padding-bottom:calc(16px + env(safe-area-inset-bottom))}
 .ao-more-handle{width:40px;height:4px;margin:0 auto 12px;border-radius:999px;background:#c8c2c2}
 .ao-more-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:8px}
 .ao-more-head h2{margin:0;font-size:18px;line-height:24px;font-weight:600;color:#201c1d}
 .ao-more-close{width:44px;height:44px;min-width:44px;border:0;background:transparent;border-radius:12px;display:grid;place-items:center;color:#625b5b;cursor:pointer}
 .ao-more-close svg{width:20px;height:20px}
 .ao-more-close:focus-visible,.ao-more-row:focus-visible{outline:2px solid #750018;outline-offset:2px}
 .ao-more-rows{display:grid;gap:2px}
 .ao-more-row{width:100%;height:56px;min-height:56px;border:0;background:#fff;border-radius:12px;padding:0 8px;display:grid;grid-template-columns:32px minmax(0,1fr) 24px;align-items:center;gap:8px;text-align:left;color:#201c1d;font-size:15px;cursor:pointer}
 .ao-more-row:hover,.ao-more-row.active{background:#f3e6e8;color:#750018}
 .ao-more-row-icon{width:32px;height:32px;display:grid;place-items:center}
 .ao-more-row-icon svg{width:20px;height:20px}
 .ao-more-chevron{justify-self:end;font-size:24px;line-height:1;color:#948b8b}
 .ao-more-row.danger{color:#a00022}
 .ao-more-row.danger:hover{background:#fff4f4}
}
@media(min-width:768px){.ao-more-overlay{display:none}}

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
  const [creators,setCreators]=useState<Creator[]>([]);
  const [researchLeads,setResearchLeads]=useState<ResearchLead[]>([]);
  const [researchForm,setResearchForm]=useState({category:"beauty",location:"Nigeria",min_followers:5000,target:10});
  const [researchSummary,setResearchSummary]=useState<any>(null);
  const [followups,setFollowups]=useState<Followup[]>([]);
  const [campaigns,setCampaigns]=useState<any[]>([]);
  const [creatorSearch,setCreatorSearch]=useState("");
  const [creatorTagFilter,setCreatorTagFilter]=useState("all");
  const [selectedCreator,setSelectedCreator]=useState<Creator|null>(null);
  const [creatorInsight,setCreatorInsight]=useState<any>(null);
  const [followupDraft,setFollowupDraft]=useState({contact_id:"",due_at:"",subject:"",body_text:"",notes:""});
  const [messages,setMessages]=useState<Message[]>([]);
  const [messageFilter,setMessageFilter]=useState<"all"|"inbound"|"outbound">("all");
  const [messageSearch,setMessageSearch]=useState("");
  const [messageView,setMessageView]=useState<"all"|"unread"|"sent">("all");
  const [selectedConversation,setSelectedConversation]=useState<string|null>(null);
  const [showTests,setShowTests]=useState(false);
  const [unread,setUnread]=useState<Set<string>>(new Set());
  const [expandedQuotes,setExpandedQuotes]=useState<Set<string>>(new Set());
  const messageEndRef=useRef<HTMLDivElement|null>(null);
  const [settings,setSettings]=useState<any>({});
  const [bot,setBot]=useState<any>(null);
  const [newAccount,setNewAccount]=useState({telegram_user_id:"",display_name:""});
  const [replyFilter,setReplyFilter]=useState<"all"|"pending"|"interested"|"needs-info">("pending");
  const [replySearch,setReplySearch]=useState("");
  const [template,setTemplate]=useState<any>({name:"",tags:"",subject:"",body_text:"",is_active:true});
  const [showMoreNav,setShowMoreNav]=useState(false);
  const [adminMenuOpen,setAdminMenuOpen]=useState(false);
  const moreButtonRef=useRef<HTMLButtonElement|null>(null);
  const moreSheetRef=useRef<HTMLDivElement|null>(null);
  const moreFirstRowRef=useRef<HTMLButtonElement|null>(null);
  const moreWasOpenRef=useRef(false);

  useEffect(()=>{
    if(showMoreNav){
      moreWasOpenRef.current=true;
      if(window.matchMedia("(max-width: 767px)").matches){
        const id=window.requestAnimationFrame(()=>moreFirstRowRef.current?.focus());
        return ()=>window.cancelAnimationFrame(id);
      }
      return;
    }
    if(moreWasOpenRef.current&&window.matchMedia("(max-width: 767px)").matches){
      moreWasOpenRef.current=false;
      moreButtonRef.current?.focus();
    }
  },[showMoreNav]);

  useEffect(()=>{
    if(!showMoreNav)return;
    function onKeyDown(e:KeyboardEvent){
      if(e.key==="Escape"){
        e.preventDefault();
        setShowMoreNav(false);
        return;
      }
      if(e.key!=="Tab")return;
      const root=moreSheetRef.current;
      if(!root)return;
      const focusable=Array.from(root.querySelectorAll<HTMLElement>("button,a,[href],input,select,textarea,[tabindex]:not([tabindex='-1'])")).filter(el=>!el.hasAttribute("disabled"));
      if(focusable.length===0)return;
      const first=focusable[0];
      const last=focusable[focusable.length-1];
      if(e.shiftKey&&document.activeElement===first){
        e.preventDefault();
        last.focus();
      }else if(!e.shiftKey&&document.activeElement===last){
        e.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown",onKeyDown);
    return ()=>document.removeEventListener("keydown",onKeyDown);
  },[showMoreNav]);

  function fail(e:unknown){setError(e instanceof Error?e.message:"Something went wrong.");setNotice("");}
  function ok(s:string){setNotice(s);setError("");}
  function clear(){setError("");setNotice("");}
  useEffect(()=>{
    if(!notice)return;
    const id=window.setTimeout(()=>setNotice(""),3000);
    return ()=>window.clearTimeout(id);
  },[notice]);

  async function loadAll(){
    setBusy(true);clear();
    try{
      const results=await Promise.all([
        api("outreach_analytics",auth),api("list_pending_replies",auth),api("list_reply_templates",auth),
        api("telegram_accounts_list",auth),api("list_call_bookings",auth),api("get_outreach_settings",auth),api("telegram_bot_info",auth),api("list_messages",auth,{direction:"all",limit:300}),api("list_contacts",auth),api("list_followups",auth),api("campaign_analytics",auth)
      ]);
      setAnalytics(results[0]);setPending(results[1].replies||[]);setTemplates(results[2].templates||[]);setAccounts(results[3].accounts||[]);setBookings(results[4].bookings||[]);setSettings(results[5].settings||{});setBot(results[6].bot||null);setMessages(results[7].messages||[]);setCreators(results[8].contacts||[]);setFollowups(results[9].followups||[]);setCampaigns(results[10].campaigns||[]); const research=await api("list_research_leads",auth); setResearchLeads(research.leads||[]);
      const latestInboundByKey=new Map<string,Message>();
      for(const m of (results[7].messages||[]) as Message[]){
        if(m.direction!=="inbound")continue;
        const k=messageConversationKey(m);if(!k)continue;
        const prev=latestInboundByKey.get(k);
        if(!prev||new Date(m.received_at).getTime()>new Date(prev.received_at).getTime())latestInboundByKey.set(k,m);
      }
      let readAt:Record<string,string>={};
      try{readAt=JSON.parse(localStorage.getItem(READ_MESSAGES_STORAGE_KEY)||"{}")||{};}catch{readAt={};}
      setUnread(new Set([...latestInboundByKey.entries()].filter(([k,m])=>new Date(m.received_at).getTime()>new Date(readAt[k]||0).getTime()).map(([k])=>k)));
      setSignedIn(true);
    }catch(e){fail(e);setSignedIn(false)}finally{setBusy(false)}
  }
  async function act(action:string,extra:Record<string,unknown>={},message?:string){
    setBusy(true);clear();
    try{const d=await api(action,auth,extra);if(message)ok(message);return d}catch(e){fail(e);throw e}finally{setBusy(false)}
  }
  async function runResearch(){
    const d=await act("research_creators",researchForm,"Research completed.");
    setResearchSummary(d); setResearchLeads(prev=>[...(d.leads||[]),...prev]);
  }
  async function importResearchLead(lead:ResearchLead){
    const d=await act("import_research_lead",{id:lead.id},"Lead imported into Outreach.");
    if(d.contact){setCreators(prev=>[d.contact,...prev.filter(x=>x.id!==d.contact.id)]);setResearchLeads(prev=>prev.map(x=>x.id===lead.id?{...x,outreach_contact_id:d.contact.id}:x));}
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

  const moreActive=tab==="templates"||tab==="automation"||tab==="settings";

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
    <header className={"ao-head "+(tab==="messages"?"ao-head-messages":"")}><div className="ao-head-in"><div className="ao-brand-block"><div className="ao-brand">UNMASK <span>CREATOR OUTREACH</span></div>{tab!=="messages"&&<small>AI-assisted creator outreach control center</small>}</div><div className="ao-actions"><button className="ao-btn ao-check-replies" onClick={poll} disabled={busy} aria-label="Check replies"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.35 5.65M20 4v7h-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg><span>{busy?"Working…":"Check replies"}</span></button><div className="ao-admin-nav"><button className="ao-hamburger" type="button" aria-label="Open admin menu" aria-expanded={adminMenuOpen} onClick={()=>setAdminMenuOpen(v=>!v)}><span></span><span></span><span></span></button>{adminMenuOpen&&<div className="ao-admin-menu"><div className="ao-admin-menu-title">UNMASK ADMIN</div><a href="/admin" className="ao-admin-menu-item">Overview</a><span className="ao-admin-menu-item active">Creator Outreach</span></div>}</div><button className="ao-btn ao-signout" onClick={()=>{setSignedIn(false);setAuth(v=>({...v,password:""}))}}>Sign out</button></div></div></header>
    <main className={"ao-wrap "+(tab==="messages"?"ao-wrap-messages":"")}>
      {error&&<div className="ao-alert" role="alert"><span>{error}</span><button type="button" className="ao-alert-dismiss" aria-label="Dismiss error" onClick={()=>setError("")}>×</button></div>}{notice&&<div className="ao-ok" role="status">{notice}</div>}
      <nav className="ao-tabs" aria-label="Outreach navigation">
        <div className="ao-nav-group ao-nav-work">
          <span className="ao-nav-label">WORK</span>
          {(["overview","messages","replies","research","creators","followups","analytics"] as Tab[]).map(x=><button key={x} className={"ao-tab " + (tab===x?"active":"")} onClick={()=>{setTab(x);setShowMoreNav(false);clear()}}>{x[0].toUpperCase()+x.slice(1)}</button>)}
        </div>
        <button className={"ao-tab ao-more-tab "+(showMoreNav?"active":"")} onClick={()=>setShowMoreNav(v=>!v)} aria-expanded={showMoreNav}>More <span aria-hidden="true">⌄</span></button>
        <div className={"ao-nav-group ao-nav-config "+(showMoreNav?"open":"")}>
          <span className="ao-nav-label">CONFIGURATION</span>
          {(["templates","telegram","automation","settings"] as Tab[]).map(x=><button key={x} className={"ao-tab " + (tab===x?"active":"")} onClick={()=>{setTab(x);setShowMoreNav(false);clear()}}>{x[0].toUpperCase()+x.slice(1)}</button>)}
        </div>
      </nav>

      {tab==="overview"&&<section className="overview-page">
        <div className="ao-section overview-attention">
          <div className="ao-row overview-section-head"><div><h2>Needs your attention</h2></div><button className="ao-btn" onClick={poll} disabled={busy}>↻ Refresh</button></div>
          <div className="attention-grid">
            <button className="attention-item" onClick={()=>setTab("replies")}><span className="attention-icon">!</span><span><strong>{analytics?.pending_approvals??pending.length}</strong><small>{(analytics?.pending_approvals??pending.length)===0?"All caught up":"replies awaiting approval"}</small></span><b>Review →</b></button>
            <button className="attention-item" onClick={()=>setTab("messages")}><span className="attention-icon">●</span><span><strong>{unread.size}</strong><small>{unread.size===0?"All caught up":"unread conversations"}</small></span><b>Open →</b></button>
            <button className="attention-item" onClick={()=>{setTab("overview");document.getElementById("booked-calls")?.scrollIntoView({behavior:"smooth"});}}><span className="attention-icon">◷</span><span><strong>{bookings.filter(b=>b.status==="booked"&&new Date(b.starts_at).getTime()>=Date.now()).length}</strong><small>{bookings.filter(b=>b.status==="booked"&&new Date(b.starts_at).getTime()>=Date.now()).length===0?"No calls scheduled":"upcoming booked calls"}</small></span><b>View →</b></button>
          </div>
        </div>

        <div className="ao-section">
          <div className="overview-section-head"><div><h2>Outreach performance</h2></div></div>
          <div className="ao-grid overview-metrics">
            {[["Inbound messages",analytics?.inbound??0,"Creator messages received"],["Outbound messages",analytics?.outbound??0,"Messages sent"],["Creators who replied",analytics?.replied_contacts??0,"Unique creators"],["Booked calls",analytics?.booked_calls??0,"Confirmed calls"]].map(([a,b,c])=><div className="ao-card metric-compact" key={String(a)}><div className="ao-kicker">{a}</div><div className="ao-value">{String(b)}</div><div className="ao-muted">{c}</div></div>)}
          </div>
        </div>

        <div className="ao-section overview-two">
          <div className="ao-card">
            <div className="ao-row"><div><h2>Recent activity</h2></div><button className="ao-btn" onClick={()=>setTab("messages")}>Open inbox</button></div>
            <div className="activity-list">
              {messages.filter(m=>!isTestMessage(m)).slice().sort((a,b)=>new Date(b.received_at).getTime()-new Date(a.received_at).getTime()).slice(0,5).map(m=>{
                const person=m.contact?.full_name||m.from_email||m.to_email||"Creator";
                const email=m.direction==="inbound"?(m.from_email||m.contact?.email||""):(m.to_email||m.contact?.email||"");
                const latestKey=String(m.contact_id||email).toLowerCase();
                const relative=formatMessageTimestamp(m.received_at);
                return <button className="activity-row" key={m.id} onClick={()=>setTab("messages")}>
                  <span className="activity-avatar">{creatorInitials(person)}</span>
                  <span className="activity-main"><strong>{person}</strong><small className="activity-email">{email}</small><small>{m.direction==="outbound"?"Sent: ":""}{m.body_text||m.subject||"Message"}</small></span>
                  <span className="activity-meta"><time>{relative}</time>{unread.has(latestKey)&&m.direction==="inbound"&&<span className="activity-unread" aria-label="Unread"></span>}{m.ai_label&&m.direction==="inbound"&&<em>{m.ai_label.replaceAll("_"," ")}</em>}</span>
                </button>;
              })}
              {messages.filter(m=>!isTestMessage(m)).length===0&&<div className="ao-empty">No message activity yet.</div>}
            </div>
          </div>
          <div className="ao-card" id="booked-calls">
            <div className="ao-row"><div><h2>Upcoming calls</h2></div></div>
            {bookings.filter(b=>b.status==="booked"&&new Date(b.starts_at).getTime()>=Date.now()).length===0?<div className="ao-empty">No upcoming calls yet.<br/><span className="ao-muted">Calls appear here when a creator books a time.</span><br/><button className="ao-btn" style={{marginTop:10}} onClick={()=>setTab("automation")}>Open booking settings</button></div>:<div className="call-list">{bookings.filter(b=>b.status==="booked"&&new Date(b.starts_at).getTime()>=Date.now()).slice(0,6).map(b=><div className="call-row" key={b.id}><div><strong>{b.creator_name}</strong><small>{b.creator_email}</small></div><div><strong>{new Date(b.starts_at).toLocaleDateString("en-NG",{day:"numeric",month:"short"})}</strong><small>{new Date(b.starts_at).toLocaleTimeString("en-NG",{hour:"2-digit",minute:"2-digit"})} · {b.duration_minutes} min</small></div></div>)}</div>}
          </div>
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
        busy={busy}
        act={act}
        setMessages={setMessages}
        messageEndRef={messageEndRef}
      />}

      {tab==="replies"&&<section className="replies-page">
        <div className="reply-page-head">
          <div><div className="ao-kicker">REPLY QUEUE</div><h2>Decide what happens next</h2><p className="ao-muted">AI explains each creator's intent and prepares a response. Nothing is sent automatically unless auto-approval is enabled.</p></div>
          <button className="ao-btn" onClick={poll} disabled={busy}>↻ Check inbox</button>
        </div>
        <div className="reply-toolbar">
          <input className="reply-search" value={replySearch} onChange={e=>setReplySearch(e.target.value)} placeholder="Search creator or message" />
          <div className="reply-filters">{(["pending","all","interested","needs-info"] as const).map(f=><button className={"msg-filter "+(replyFilter===f?"active":"")} key={f} onClick={()=>setReplyFilter(f)}>{f==="pending"?"Needs approval":f==="needs-info"?"Needs info":f[0].toUpperCase()+f.slice(1)}</button>)}</div>
        </div>
        <div className="reply-queue">
          {pending.filter(p=>{
            const label=(p.message as any)?.ai_label||"";
            const q=replySearch.trim().toLowerCase();
            const hay=[p.contact?.full_name,p.contact?.email,p.message?.from_email,p.message?.body_text,p.ai_reason,p.suggested_body].map(v=>String(v||"").toLowerCase()).join(" ");
            const search=!q||hay.includes(q);
            const status=replyFilter==="pending"||replyFilter==="all"||label===replyFilter;
            return search&&status;
          }).map(p=><ReplyQueueItem key={p.id} p={p} busy={busy} setTab={setTab} act={act} setPending={setPending} setMessages={setMessages} />)}
          {pending.length===0&&<div className="ao-card reply-empty"><strong>You're all caught up.</strong><span>No replies are waiting for approval.</span></div>}
          {pending.length>0&&pending.filter(p=>{
            const label=(p.message as any)?.ai_label||"";const q=replySearch.trim().toLowerCase();const hay=[p.contact?.full_name,p.contact?.email,p.message?.from_email,p.message?.body_text,p.ai_reason,p.suggested_body].map(v=>String(v||"").toLowerCase()).join(" ");return (!q||hay.includes(q))&&(replyFilter==="pending"||replyFilter==="all"||label===replyFilter);
          }).length===0&&<div className="ao-card reply-empty"><strong>No matching replies.</strong><span>Try another filter or search term.</span></div>}
        </div>
      </section>}

      {tab==="research"&&<section className="ao-section">
        <div className="ao-card"><div className="ao-kicker">MONID RESEARCH</div><h2>Find new outreach leads</h2>
          <p className="ao-muted">Search public creator profiles, enrich public contact details, remove duplicates, and send qualified leads into your Outreach contacts.</p>
          <div className="ao-two">
            <div className="ao-field"><label>Category</label><input value={researchForm.category} onChange={e=>setResearchForm({...researchForm,category:e.target.value})} placeholder="beauty, skincare, makeup, hair" /></div>
            <div className="ao-field"><label>Location</label><input value={researchForm.location} onChange={e=>setResearchForm({...researchForm,location:e.target.value})} /></div>
            <div className="ao-field"><label>Minimum followers</label><input type="number" min="0" value={researchForm.min_followers} onChange={e=>setResearchForm({...researchForm,min_followers:Number(e.target.value||0)})} /></div>
            <div className="ao-field"><label>Target leads</label><input type="number" min="1" max="25" value={researchForm.target} onChange={e=>setResearchForm({...researchForm,target:Math.min(25,Math.max(1,Number(e.target.value||1)))})} /></div>
          </div>
          <div className="ao-actions" style={{marginTop:14}}><button className="ao-btn primary" onClick={runResearch} disabled={busy}>{busy?"Researching…":"Start research"}</button></div>
        </div>
        {researchSummary&&<div className="ao-grid overview-metrics ao-section">{[["Requested",researchSummary.requested],["Qualified",researchSummary.qualified],["Duplicates",researchSummary.duplicates],["Missing contact",researchSummary.missing_contact]].map(([a,b])=><div className="ao-card metric-compact" key={String(a)}><div className="ao-kicker">{a}</div><div className="ao-value">{String(b)}</div></div>)}</div>}
        <div className="ao-card ao-section"><div className="ao-row"><div><div className="ao-kicker">RESEARCHED LEADS</div><h2>{researchLeads.length} leads</h2></div></div>
          {researchLeads.length===0?<div className="ao-empty">No research leads yet. Start a search above.</div>:researchLeads.map(l=><div className="ao-item" key={l.id}>
            <div className="ao-row"><div><strong>{l.name||l.handle||"Unknown creator"}</strong><div className="ao-muted">{l.handle?"@"+String(l.handle).replace(/^@/,""):""} {l.email?" · "+l.email:""}</div></div><span className="ao-badge">{l.qualification_status}</span></div>
            <div className="ao-muted" style={{marginTop:7}}>{l.location||"Location unknown"} · {l.category||"Beauty"} · {Number(l.followers||0).toLocaleString()} followers</div>
            {l.bio&&<p style={{marginBottom:8}}>{l.bio}</p>}
            <div className="ao-actions">{l.profile_url&&<a className="ao-btn" href={l.profile_url} target="_blank" rel="noreferrer">Profile</a>}{l.outreach_contact_id?<span className="ao-badge">In Outreach</span>:<button className="ao-btn primary" onClick={()=>importResearchLead(l)} disabled={busy||l.qualification_status!=="qualified"}>Import to Outreach</button>}</div>
          </div>)}
        </div>
      </section>}
      {tab==="creators"&&<section className="ao-two">
        <div className="ao-card"><div className="ao-kicker">CONTACT DIRECTORY</div><h2>{creators.length} contacts</h2><input className="msg-search" value={creatorSearch} onChange={e=>setCreatorSearch(e.target.value)} placeholder="Search creators, brands, vendors or tags" />
          <div className="ao-field" style={{marginTop:10}}><label>Filter by tag</label><select value={creatorTagFilter} onChange={e=>setCreatorTagFilter(e.target.value)}><option value="all">All contacts</option>{["creator","brand","vendor",...Array.from(new Set(creators.flatMap(c=>c.tags||[]).map(t=>String(t).toLowerCase())))].filter((t,i,a)=>a.indexOf(t)===i).map(t=><option key={t} value={t}>{t[0].toUpperCase()+t.slice(1)}</option>)}</select></div>
          {creators.filter(c=>{const q=creatorSearch.toLowerCase();const matchesSearch=!q||[c.full_name,c.email,c.platform,c.social_handle,c.status,...(c.tags||[])].some(v=>String(v||"").toLowerCase().includes(q));const matchesTag=creatorTagFilter==="all"||(c.tags||[]).some(t=>String(t).toLowerCase()===creatorTagFilter);return matchesSearch&&matchesTag;}).map(c=><button key={c.id} className="ao-item" style={{width:"100%",textAlign:"left"}} onClick={async()=>{setSelectedCreator(c);try{setCreatorInsight(await act("creator_insights",{contact_id:c.id}));}catch{}}}><div className="ao-row"><strong>{c.full_name||c.email}</strong><span className="ao-badge">{c.status}</span></div><div className="ao-muted">{c.email} · {c.platform||"platform not set"} {c.social_handle||""}</div></button>)}
          {creators.length===0&&<div className="ao-empty">No creators yet.</div>}
        </div>
        <div className="ao-card">{selectedCreator?<><div className="ao-kicker">CREATOR PROFILE</div><h2>{selectedCreator.full_name||selectedCreator.email}</h2><div className="ao-form">
          <div className="ao-field"><label>Status</label><select value={selectedCreator.status||"new"} onChange={e=>setSelectedCreator({...selectedCreator,status:e.target.value})}><option>new</option><option>contacted</option><option>replied</option><option>interested</option><option>negotiating</option><option>call_booked</option><option>converted</option><option>not_interested</option><option>closed</option></select></div>
          <div className="ao-field"><label>Phone</label><input value={selectedCreator.phone||""} onChange={e=>setSelectedCreator({...selectedCreator,phone:e.target.value})}/></div>
          <div className="ao-field"><label>Platform</label><input value={selectedCreator.platform||""} onChange={e=>setSelectedCreator({...selectedCreator,platform:e.target.value})}/></div>
          <div className="ao-field"><label>Social handle</label><input value={selectedCreator.social_handle||""} onChange={e=>setSelectedCreator({...selectedCreator,social_handle:e.target.value})}/></div>
          <div className="ao-field"><label>Tags</label><div className="ao-actions">{["creator","brand","vendor"].map(tag=><button type="button" key={tag} className={"ao-btn "+((selectedCreator.tags||[]).some(t=>t.toLowerCase()===tag)?"primary":"")} onClick={()=>setSelectedCreator({...selectedCreator,tags:(selectedCreator.tags||[]).some(t=>t.toLowerCase()===tag)?(selectedCreator.tags||[]).filter(t=>t.toLowerCase()!==tag):[...(selectedCreator.tags||[]),tag]})}>{tag[0].toUpperCase()+tag.slice(1)}</button>)}</div><input value={(selectedCreator.tags||[]).join(", ")} onChange={e=>setSelectedCreator({...selectedCreator,tags:Array.from(new Set(e.target.value.split(",").map(t=>t.trim()).filter(Boolean)))})} placeholder="Add tags separated by commas, e.g. skincare, beauty, potential partner"/><small className="ao-muted">A contact can have multiple tags. Use the quick tags above or add your own.</small></div><div className="ao-field"><label>Notes</label><textarea value={selectedCreator.notes||""} onChange={e=>setSelectedCreator({...selectedCreator,notes:e.target.value})}/></div>
          <button className="ao-btn primary" onClick={async()=>{const d=await act("update_contact_profile",{...selectedCreator,id:selectedCreator.id},"Creator profile saved.");setSelectedCreator(d.contact);setCreators(x=>x.map(c=>c.id===d.contact.id?d.contact:c));}}>Save profile</button>
        </div>{creatorInsight&&<div className="ao-ok" style={{marginTop:16}}><strong>AI insight:</strong> {creatorInsight.summary}</div>}</>:<div className="ao-empty">Select a creator to view their profile and AI insight.</div>}</div>
      </section>}

      {tab==="followups"&&<section className="ao-two">
        <div className="ao-card"><div className="ao-kicker">FOLLOW-UPS</div><h2>Schedule follow-up</h2><div className="ao-form">
          <div className="ao-field"><label>Creator</label><select value={followupDraft.contact_id} onChange={e=>setFollowupDraft({...followupDraft,contact_id:e.target.value})}><option value="">Select creator</option>{creators.map(c=><option key={c.id} value={c.id}>{c.full_name||c.email}</option>)}</select></div>
          <div className="ao-field"><label>Due</label><input type="datetime-local" value={followupDraft.due_at} onChange={e=>setFollowupDraft({...followupDraft,due_at:e.target.value})}/></div>
          <div className="ao-field"><label>Subject</label><input value={followupDraft.subject} onChange={e=>setFollowupDraft({...followupDraft,subject:e.target.value})}/></div>
          <div className="ao-field"><label>Draft</label><textarea value={followupDraft.body_text} onChange={e=>setFollowupDraft({...followupDraft,body_text:e.target.value})}/></div>
          <button className="ao-btn primary" onClick={async()=>{const d=await act("save_followup",followupDraft,"Follow-up scheduled.");setFollowups(x=>[...x,d.followup]);setFollowupDraft({contact_id:"",due_at:"",subject:"",body_text:"",notes:""});}}>Schedule follow-up</button>
        </div></div>
        <div className="ao-card"><div className="ao-kicker">UPCOMING</div><h2>{followups.filter(f=>f.status==="pending").length} pending</h2>{followups.filter(f=>f.status==="pending").map(f=><div className="ao-item" key={f.id}><div className="ao-row"><strong>{f.contact?.full_name||f.contact?.email||"Creator"}</strong><span>{new Date(f.due_at).toLocaleString("en-NG")}</span></div><div className="ao-muted">{f.subject||"Follow-up"}</div><button className="ao-btn" onClick={async()=>{await act("complete_followup",{id:f.id},"Follow-up completed.");setFollowups(x=>x.map(v=>v.id===f.id?{...v,status:"completed"}:v));}}>Mark complete</button></div>)}{followups.filter(f=>f.status==="pending").length===0&&<div className="ao-empty">No follow-ups scheduled.</div>}</div>
      </section>}

      {tab==="analytics"&&<section className="ao-section"><div className="ao-card"><div className="ao-kicker">CAMPAIGN ANALYTICS</div><h2>Campaign performance</h2><div className="ao-grid overview-metrics">{[["Total sent",campaigns.reduce((n,c)=>n+Number(c.sent||0),0)],["Failed",campaigns.reduce((n,c)=>n+Number(c.failed||0),0)],["Campaigns",campaigns.length],["Reply rate",analytics?.outbound?((Number(analytics.inbound||0)/Number(analytics.outbound))*100).toFixed(1)+"%":"—"]].map(([a,b])=><div className="ao-card metric-compact" key={String(a)}><div className="ao-kicker">{a}</div><div className="ao-value">{String(b)}</div></div>)}</div>{campaigns.map(c=><div className="ao-item" key={c.id}><div className="ao-row"><strong>{c.subject}</strong><span className="ao-badge">{c.status}</span></div><div className="ao-muted">Sent {c.sent} · Failed {c.failed}</div></div>)}</div></section>}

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

      {tab==="telegram"&&<section className="ao-two ao-telegram-page">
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
    <nav className="ao-mobile-bottom-nav" aria-label="Outreach sections">
      {[
        ["overview","Overview","M0 3h8v8H0zM10 3h4v8h-4zM0 13h4v8H0zM6 13h8v8H6z"],
        ["messages","Messages","M3 4h18v13H7l-4 4V4z"],
        ["replies","Replies","M20 6 9 17l-5-5"],
        ["research","Research","M4 4h16v12H4zM8 20h8M9 8h6M9 12h3"],
        ["telegram","Telegram","M21 3 10 14M21 3l-4 18-4-7-7-4z"],
        ["more","More","M5 12h.01M12 12h.01M19 12h.01"]
      ].map(([section,label,path])=>{
        const active=section==="more"?moreActive:tab===section;
        if(section==="more"){
          return <button key={section} ref={moreButtonRef} className={"ao-mobile-nav-item "+(active?"active":"")} type="button" onClick={()=>setShowMoreNav(true)} aria-expanded={showMoreNav} aria-current={active?"page":undefined} aria-label="More">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={path} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg><span>{label}</span>
          </button>;
        }
        return <button key={section} className={"ao-mobile-nav-item "+(active?"active":"")} type="button" onClick={()=>{setTab(section as Tab);setShowMoreNav(false);clear()}} aria-current={active?"page":undefined}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={path} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg><span>{label}</span>
        </button>;
      })}
    </nav>
    {showMoreNav&&<div className="ao-more-overlay" onMouseDown={e=>{if(e.target===e.currentTarget)setShowMoreNav(false)}}>
      <div className="ao-more-sheet" ref={moreSheetRef} role="dialog" aria-modal="true" aria-labelledby="ao-more-title" onMouseDown={e=>e.stopPropagation()}>
        <div className="ao-more-handle" aria-hidden="true"></div>
        <div className="ao-more-head"><h2 id="ao-more-title">More</h2><button type="button" className="ao-more-close" aria-label="Close menu" onClick={()=>setShowMoreNav(false)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg></button></div>
        <div className="ao-more-rows">
          {(["templates","automation","settings"] as Tab[]).map((section,index)=>{
            const labels:{[key:string]:string}={templates:"Templates",automation:"Automation",settings:"Settings"};
            const icons:{[key:string]:string}={templates:"M4 5h16v14H4zM8 9h8M8 13h5",automation:"M12 8v4l3 2M12 3a9 9 0 1 0 9 9",settings:"M12 8a4 4 0 1 0 0 8 0 0 0 0-8zM4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4 12H2M22 12h-2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4M12 4V2M12 22v-2"};
            return <button key={section} ref={index===0?moreFirstRowRef:undefined} className={"ao-more-row "+(tab===section?"active":"")} type="button" onClick={()=>{setTab(section);setShowMoreNav(false);clear()}} aria-current={tab===section?"page":undefined}>
              <span className="ao-more-row-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d={icons[section]} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg></span><span>{labels[section]}</span><span className="ao-more-chevron" aria-hidden="true">›</span>
            </button>;
          })}
          <button className="ao-more-row danger" type="button" onClick={()=>{setSignedIn(false);setAuth(v=>({...v,password:""}));setShowMoreNav(false)}}><span className="ao-more-row-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 5H5v14h5M13 8l4 4-4 4M17 12H9" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg></span><span>Sign out</span><span className="ao-more-chevron" aria-hidden="true">›</span></button>
        </div>
      </div>
    </div>}
  </div>;
function ReplyQueueItem({p,busy,setTab,act,setPending,setMessages}:{p:Pending;busy:boolean;setTab:(t:Tab)=>void;act:(action:string,extra?:Record<string,unknown>,message?:string)=>Promise<any>;setPending:React.Dispatch<React.SetStateAction<Pending[]>>;setMessages:React.Dispatch<React.SetStateAction<Message[]>>}){
  const [editing,setEditing]=useState(false);
  const [body,setBody]=useState(p.suggested_body);
  const [subject,setSubject]=useState(p.suggested_subject||"");
  const label=(p.message as any)?.ai_label||"other";
  const confidence=(p.message as any)?.ai_confidence;
  async function approve(){const d=await act("approve_reply_action",{id:p.id,suggested_subject:subject,suggested_body:body},"Reply approved and sent.");setPending(x=>x.filter(v=>v.id!==p.id));if(d.message)setMessages(x=>[...x,d.message]);}
  async function reject(){await act("reject_reply_action",{id:p.id},"Reply rejected.");setPending(x=>x.filter(v=>v.id!==p.id));}
  return <article className="reply-item">
    <div className="reply-item-head"><div className="reply-person"><span className="msg-avatar">{(p.contact?.full_name||p.contact?.email||"U").slice(0,1).toUpperCase()}</span><div><strong>{p.contact?.full_name||p.contact?.email||"Creator"}</strong><small>{p.contact?.email||p.message?.from_email||""}</small></div></div><div className="reply-item-meta"><span className="ao-badge">Awaiting approval</span><span className="ao-badge">{label.replaceAll("_"," ")}</span>{confidence!==null&&confidence!==undefined&&<span className="ao-muted">{Math.round(Number(confidence)*100)}% confidence</span>}</div></div>
    <div className="reply-columns">
      <div className="reply-original"><div className="ao-kicker">WHAT THEY SAID</div><p>{p.message?.body_text||"Message unavailable."}</p><button className="ao-btn" onClick={()=>setTab("messages")}>Open conversation</button></div>
      <div className="reply-ai"><div className="ao-kicker">AI SUGGESTION</div><div className="ai-reason">{p.ai_reason||"No explanation saved."}</div>{editing?<div className="ao-form"><div className="ao-field"><label>Subject</label><input value={subject} onChange={e=>setSubject(e.target.value)}/></div><div className="ao-field"><label>Response</label><textarea value={body} onChange={e=>setBody(e.target.value)}/></div></div>:<div className="suggested-reply">{body}</div>}</div>
    </div>
    <div className="reply-actions"><span className="ao-muted">{p.created_at?new Date(p.created_at).toLocaleString("en-NG",{timeZone:"Africa/Lagos"}):""}</span><div className="ao-actions">{editing?<button className="ao-btn" onClick={()=>{setBody(p.suggested_body);setSubject(p.suggested_subject||"");setEditing(false)}}>Cancel</button>:<button className="ao-btn" onClick={()=>setEditing(true)}>Edit response</button>}<button className="ao-btn danger" onClick={reject} disabled={busy}>Reject</button><button className="ao-btn primary" onClick={approve} disabled={busy||!body.trim()}>Approve & send</button></div></div>
  </article>;
}
function MessageCenter(props:{
 messages:Message[];messageSearch:string;setMessageSearch:(v:string)=>void;messageView:"all"|"unread"|"sent";setMessageView:(v:"all"|"unread"|"sent")=>void;
 selectedConversation:string|null;setSelectedConversation:(v:string|null)=>void;showTests:boolean;setShowTests:Dispatch<SetStateAction<boolean>>;
 unread:Set<string>;setUnread:(v:Set<string>)=>void;expandedQuotes:Set<string>;setExpandedQuotes:(v:Set<string>)=>void;
 busy:boolean;
 act:(action:string,extra?:Record<string,unknown>,message?:string)=>Promise<any>;setMessages:(v:Message[]|((x:Message[])=>Message[]))=>void;
 messageEndRef:React.RefObject<HTMLDivElement|null>;
}){
 const {messages,messageSearch,setMessageSearch,messageView,setMessageView,selectedConversation,setSelectedConversation,showTests,setShowTests,unread,setUnread,expandedQuotes,setExpandedQuotes,busy,act,setMessages,messageEndRef}=props;
 
 const emailFor=(m:Message)=>messageContactEmail(m);
 const conversations=useMemo(()=>{
   const map=new Map<string,{key:string;email:string;name:string;messages:Message[];latest:Message}>();
   for(const m of messages){
     if(!showTests&&isTestMessage(m))continue;
     const key=messageConversationKey(m);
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
   for(const m of messages){if(!showTests&&isTestMessage(m))continue;const key=messageConversationKey(m);if(!key)continue;const existing=map.get(key);if(existing)existing.messages.push(m);else map.set(key,{key,email:emailFor(m),name:m.contact?.full_name||emailFor(m),messages:[m],latest:m});}
   return [...map.values()].map(c=>({...c,messages:c.messages.sort((a,b)=>new Date(a.received_at).getTime()-new Date(b.received_at).getTime()),latest:c.messages[c.messages.length-1]})).sort((a,b)=>new Date(b.latest.received_at).getTime()-new Date(a.latest.received_at).getTime());
 },[messages,showTests]);
 const selected=allConversations.find(c=>c.key===selectedConversation)||null;
 const [draftSubject,setDraftSubject]=useState("");
 const [draftBody,setDraftBody]=useState("");
 const [aiGenerating,setAiGenerating]=useState(false);
 useEffect(()=>{if(selected){const last=selected.messages[selected.messages.length-1];setDraftSubject(last.subject?.startsWith("Re:")?last.subject:"Re: "+(last.subject||"Unmask Creator Outreach"));setDraftBody("");}},[selectedConversation]);
 useEffect(()=>{if(selected&&selected.messages.length){requestAnimationFrame(()=>messageEndRef.current?.scrollIntoView({block:"end"}));}},[selectedConversation,messages.length]);
 useEffect(()=>{if(!selectedConversation&&conversations.length===0)return; if(selectedConversation&&!conversations.some(c=>c.key===selectedConversation))setSelectedConversation(null)},[conversations.length,selectedConversation]);
 function select(c:any){
   setSelectedConversation(c.key);
   const next=new Set(unread);next.delete(c.key);setUnread(next);
   const latestInbound=[...c.messages].reverse().find((m:Message)=>m.direction==="inbound");
   if(latestInbound){
     try{
       const readAt=JSON.parse(localStorage.getItem(READ_MESSAGES_STORAGE_KEY)||"{}")||{};
       readAt[c.key]=latestInbound.received_at;
       localStorage.setItem(READ_MESSAGES_STORAGE_KEY,JSON.stringify(readAt));
     }catch{/* Keep the in-memory read state if browser storage is unavailable. */}
   }
   const last=c.messages[c.messages.length-1];
   setDraftSubject(last.subject?.startsWith("Re:")?last.subject:"Re: "+(last.subject||"Unmask Creator Outreach"));
   setDraftBody("");
 }
 function initials(name:string){return creatorInitials(name)}
 function formatMessageTimestampLocal(v:string){return formatMessageTimestamp(v)}
 function statusLabel(m:Message){const raw=String((m as Message & {status?:unknown}).status||"").toLowerCase();if(raw==="failed")return "Failed";if(raw==="pending")return "Pending";if(raw==="sent")return "Sent";return ""}
 function quoteParts(text:string){
   const lines=String(text||"").split(/\r?\n/);
   const quoted:number[]=[];const visible:string[]=[];let inQuote=false;
   for(let i=0;i<lines.length;i++){
     const line=lines[i];
     const startsQuote=/^\s*>/.test(line)||/^\s*On .+ wrote:\s*$/i.test(line);
     if(startsQuote)inQuote=true;
     if(inQuote)quoted.push(i);else visible.push(line);
   }
   return {visible:visible.join("\n").trim(),quoted:quoted.map(i=>lines[i]).join("\n").trim()};
 }
 async function suggestReply(){
   if(!selected||busy||aiGenerating)return;
   const inbound=[...selected.messages].reverse().find(m=>m.direction==="inbound");
   if(!inbound){return;}
   setAiGenerating(true);
   try{
     const result=await act("suggest_message_reply",{message_id:inbound.id});
     if(result.suggestion){setDraftSubject(result.suggestion.subject||draftSubject);setDraftBody(result.suggestion.body||"");}
   }catch{/* act() displays the API error. */}
   finally{setAiGenerating(false);}
 }
 const sendingRef=useRef(false);
 async function send(){
   if(!selected||!draftBody.trim()||busy||sendingRef.current)return;
   sendingRef.current=true;
   const last=selected.messages[selected.messages.length-1];
   const subject=draftSubject||"Re: "+(last.subject||"Unmask Creator Outreach");
   const body=draftBody.trim();
   try{
     const d=await act("send_message",{contact_id:last.contact_id,subject,body_text:body,in_reply_to:last.id,thread_key:(last as any).thread_key||null},"Message sent.");
     if(d.message){setMessages(prev=>[...prev,d.message]);setDraftSubject(subject);setDraftBody("");}
   }catch{
     // act() already displays the API error; preserve the draft for retry.
   }finally{sendingRef.current=false;}
 }
 return <section className={"msg-app "+(selected?"thread-open":"")}>
   <aside className="msg-list">
     <div className="msg-list-head">
       <label className="msg-search-field"><span className="sr-only">Search conversations</span><input className="msg-search" aria-label="Search conversations" value={messageSearch} onChange={e=>setMessageSearch(e.target.value)} placeholder="Search conversations" /></label>
       <div className="msg-filters" role="group" aria-label="Conversation filters">{(["all","unread","sent"] as const).map(f=><button type="button" className={"msg-filter "+(messageView===f?"active":"")} aria-pressed={messageView===f} key={f} onClick={()=>setMessageView(f)}>{f==="all"?"All":f==="unread"?"Unread":"Sent"}</button>)}</div>
       <button type="button" className="msg-test-switch" role="switch" aria-checked={showTests} onClick={()=>setShowTests(v=>!v)}><span>Show test messages</span><span className="msg-switch-track" aria-hidden="true"><span className="msg-switch-thumb"/></span></button>
     </div>
     <div className="msg-list-scroll">
       {conversations.map(c=><button className={"msg-conv "+(selectedConversation===c.key?"selected":"")} key={c.key} onClick={()=>select(c)} aria-current={selectedConversation===c.key?"true":undefined}>
         <div className="msg-avatar">{creatorInitials(c.name)}</div>
         <div className="msg-conv-main"><div className="msg-conv-top"><span className="msg-name">{c.name}</span><span className="msg-time">{formatMessageTimestamp(c.latest.received_at)}</span></div><div className="msg-preview">{messagePreview(c.latest)}</div></div>
         {unread.has(c.key)&&c.latest.direction==="inbound"&&<span className="msg-unread" aria-label="Unread"/>}
       </button>)}
       {conversations.length===0&&<div className="msg-empty" style={{padding:30}}>{messageView==="unread"?<><strong>No unread conversations.</strong></>:<><strong>No conversations yet</strong><span>Replies from creators will appear here.</span></>}</div>}
     </div>
   </aside>
   <section className="msg-view">
     {selected?<><header className="msg-view-head"><button className="msg-back" onClick={()=>setSelectedConversation(null)} aria-label="Back to conversations">← Back</button><div className="msg-avatar">{initials(selected.name)}</div><div className="msg-view-title"><strong>{selected.name}</strong><span>{selected.email}</span>{(()=>{const inbound=[...selected.messages].reverse().find(m=>m.direction==="inbound");const outbound=[...selected.messages].reverse().find(m=>m.direction==="outbound");const awaiting=!!inbound&&(!outbound||new Date(inbound.received_at)>new Date(outbound.received_at));return <span className="msg-view-status">{awaiting?"Awaiting reply":outbound?"Answered":selected.latest.contact?.status||"No reply yet"}</span>})()}</div></header>
       <div className="msg-thread">
         {selected.messages.map(m=>{const parts=quoteParts(m.body_text||"");const expanded=expandedQuotes.has(m.id);return <div className={"msg-bubble-row "+(m.direction==="outbound"?"outbound":"inbound")} key={m.id}><div className="msg-bubble">{parts.quoted&&<button type="button" className="msg-quote-toggle" aria-expanded={expanded} onClick={()=>{const n=new Set(expandedQuotes);expanded?n.delete(m.id):n.add(m.id);setExpandedQuotes(n)}}>{expanded?"Hide earlier messages":"Show earlier messages"}</button>}{expanded&&<div style={{opacity:.6,marginBottom:8,fontSize:12,whiteSpace:"pre-wrap"}}>{parts.quoted}</div>}<div>{parts.visible||(!parts.quoted?m.body_text:"[Quoted message]")}</div><div className="msg-meta"><span>{formatMessageTimestamp(m.received_at)}</span>{statusLabel(m)&&<span>{statusLabel(m)}</span>}</div></div></div>})}<div ref={messageEndRef}/></div>
       <div className="msg-composer"><div style={{display:"flex",justifyContent:"flex-end",marginBottom:8}}><button type="button" className="ao-btn" onClick={suggestReply} disabled={busy||aiGenerating||!selected.messages.some(m=>m.direction==="inbound")}>{aiGenerating?"Generating…":"✦ Suggest with AI"}</button></div><div className="msg-subject-row"><label className="msg-subject-label" htmlFor="msg-subject">Subject</label><input id="msg-subject" className="msg-subject" value={draftSubject} onChange={e=>setDraftSubject(e.target.value)} /></div><label className="msg-body-label" htmlFor="msg-body">Message</label><div className="msg-compose-shell"><div className="msg-compose-row"><textarea id="msg-body" value={draftBody} onChange={e=>setDraftBody(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();if(draftBody.trim())send();}}} placeholder="Write a reply…" aria-label="Message"/><button type="button" className="msg-send" disabled={busy||!draftBody.trim()} onClick={send} aria-label="Send message" title="Send message"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M21.7 3.3a1 1 0 0 0-1.02-.24L3.15 9.1a1 1 0 0 0 .04 1.9l7.03 2.34 2.34 7.03a1 1 0 0 0 1.9.04l6.04-17.53a1 1 0 0 0-.8-1.58ZM11.3 12.7 5.2 10.67l12.36-4.26L11.3 12.7Zm1.42 5.13-1.36-4.08 6.17-6.17-4.81 10.25Z" fill="currentColor"/></svg></button></div></div></div>
     </>:<div className="msg-empty"><strong>Select a conversation</strong><span>Choose a creator from the list to view the thread.</span></div>}
   </section>
 </section>;
}

}

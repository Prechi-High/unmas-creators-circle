import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, Route, Routes, useNavigate, useParams } from "react-router-dom";
import { supabase, supabaseConfigured } from "./lib/supabase";
import AdminOutreach from "./AdminOutreach";
const logo = "/unmask-logo-exact.svg";

const INTERESTS = [
  "Track my routine",
  "Discover products",
  "Learn from creators",
  "Join a community",
  "Share my experiences",
  "Discover brands",
];

type Circle = {
  creator_id: string;
  creator_name: string;
  handle: string | null;
  bio: string | null;
  circle_slug: string;
  follower_count: number;
  target_count: number;
  member_count: number;
};

type SocialAccount = {
  platform: string;
  followers: number;
};
type Creator = {
  id: string;
  creator_name: string;
  handle: string | null;
  circle_slug: string;
  follower_count: number;
  target_count: number;
  target_rate: number;
  audience_source: "tiktok" | "instagram" | "both" | "custom";
  tiktok_followers: number;
  instagram_followers: number;
  social_accounts: SocialAccount[];
  email_notifications_enabled: boolean;
  notification_frequency: "per_registration" | "daily" | "off";
  notification_time: string;
};

function formatNumber(n: number) {
  return new Intl.NumberFormat("en-NG").format(n);
}

const INTEREST_PHRASES: Record<string,string> = {
  "Track my routine": "track your routine",
  "Discover products": "discover products",
  "Learn from creators": "learn from creators",
  "Join a community": "join a community",
  "Share my experiences": "share your experiences",
  "Discover brands": "discover brands",
};

function joinPurpose(interests: string[]) {
  const phrases = interests.map((interest) => INTEREST_PHRASES[interest] || interest.toLowerCase()).filter(Boolean);
  if (!phrases.length) return "get started with Unmask";
  if (phrases.length === 2) return phrases.join(" and ");
  return phrases.slice(0, -1).join(", ") + ", and " + phrases[phrases.length - 1];
}
const PUBLIC_CIRCLE_ORIGIN = "https://circle.unmaskers.live";
const CREATOR_AUTH_URL = "https://kacfixyhebhqwaupppjd.supabase.co/functions/v1/creator-auth";
async function creatorApi(action: string, body?: unknown) {
  const headers: Record<string,string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const { data: sessionData } = supabase ? await supabase.auth.getSession() : { data: { session: null } };
  if (sessionData.session?.access_token) headers.Authorization = `Bearer ${sessionData.session.access_token}`;
  const response = await fetch(`${CREATOR_AUTH_URL}?action=${encodeURIComponent(action)}`, {
    method: body === undefined ? "GET" : "POST",
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}

function AppShell({ children }: { children: React.ReactNode }) {
  return <div className="app">{children}</div>;
}

function Landing() {
  return <AppShell><main className="landing">
    <nav className="nav container">
      <Link to="/" className="brand"><img src={logo} alt="Unmask" /><span>Creator Circle</span></Link>
      <div className="nav-actions"><Link className="nav-link" to="/login">Creator login</Link><Link className="button button-dark button-small" to="/signup">Create your Circle</Link></div>
    </nav>
    <section className="hero container">
      <div className="eyebrow">UNMASK • FOUNDING CREATOR TOOL</div>
      <h1>Build your Circle <span>before launch.</span></h1>
      <p className="hero-copy">Give your audience a place to join you early, learn what they want from Unmask, and arrive ready when your Circle opens.</p>
      <div className="hero-actions"><Link className="button button-primary" to="/signup">Create my Circle <span>→</span></Link><Link className="text-link" to="/login">Already have a Circle? Sign in</Link></div>
      <div className="hero-card">
        <div><div className="stat-kicker">SAMPLE CIRCLE</div><h3>Amara's Circle</h3><p>People joining early • 214</p></div>
        <div className="hero-progress"><div className="progress-track"><div className="progress-fill" style={{width:"71%"}} /></div><strong>71%</strong><span>of 300 target</span></div>
      </div>
    </section>
    <section className="container value-grid">
      {[
        ["One simple link","Share your Circle anywhere. Every registration is automatically connected to you."],
        ["Know your audience","See what people are hoping to get from Unmask before you launch."],
        ["Keep the momentum","Get a clear target, progress view and optional email updates as your Circle grows."]
      ].map(([title,body])=><article className="value-card" key={title}><div className="mini-dot" /><h3>{title}</h3><p>{body}</p></article>)}
    </section>
  </main></AppShell>;
}

function Signup() {
  const nav = useNavigate();
  const [form,setForm]=useState({
    name:"",
    handle:"",
    email:"",
    password:"",
    socialAccounts:[{platform:"Instagram",customPlatform:"",followers:""}],
  });
  const [error,setError]=useState(""); const [loading,setLoading]=useState(false);

  if (!supabaseConfigured) return <SetupNotice />;

  const totalFollowers=form.socialAccounts.reduce((sum,a)=>sum+Math.max(0,Number(a.followers||0)),0);
  const suggestedTarget=Math.ceil(totalFollowers*0.05);
  const platformOptions=["Instagram","TikTok","Snapchat","YouTube","Facebook","X","Threads","Other"];

  function updateSocial(index:number, patch:Partial<{platform:string;customPlatform:string;followers:string}>) {
    setForm(prev=>({...prev,socialAccounts:prev.socialAccounts.map((item,i)=>i===index?{...item,...patch}:item)}));
  }
  function addSocial() {
    setForm(prev=>({...prev,socialAccounts:[...prev.socialAccounts,{platform:"TikTok",customPlatform:"",followers:""}]}));
  }
  function removeSocial(index:number) {
    setForm(prev=>({...prev,socialAccounts:prev.socialAccounts.filter((_,i)=>i!==index)}));
  }

  async function submit(e:React.FormEvent) {
    e.preventDefault(); setError(""); setLoading(true);
    try {
      const accounts=form.socialAccounts.map(a=>({
        platform:(a.platform === "Custom" ? a.customPlatform.trim() : a.platform.trim()) || "Custom",
        followers:Math.max(0,Number(a.followers||0))
      })).filter(a=>a.platform);
      const data=await creatorApi("signup",{
        creator_name:form.name.trim(),
        email:form.email.trim(),
        password:form.password,
        social_accounts:accounts,
      });
      await supabase!.auth.setSession({
        access_token:data.session.access_token,
        refresh_token:data.session.refresh_token,
      });
      nav("/dashboard");
    } catch(err) {
      setError(err instanceof Error?err.message:"Could not create your Circle.");
    } finally {
      setLoading(false);
    }
  }

  return <AuthLayout title="Create your Circle" subtitle="Set up your Circle with the social audiences you actually want to build from.">
    <form className="form" onSubmit={submit}>
      <Field label="Creator name" value={form.name} onChange={v=>setForm({...form,name:v})} placeholder="Your name or creator name" required />
      <Field label="Email" type="email" value={form.email} onChange={v=>setForm({...form,email:v})} placeholder="you@example.com" required />
      <div className="social-builder">
        <div className="social-builder-head">
          <div><strong>Your social audiences</strong><span>Choose a platform and enter its follower count. Popular options are listed first.</span></div>
          <button type="button" className="outline-button button-small" onClick={addSocial}>+ Add social</button>
        </div>
        {form.socialAccounts.map((account,index)=><div className={account.platform==="Other"?"social-row custom-social":"social-row"} key={index}>
          <select value={account.platform} onChange={e=>updateSocial(index,{platform:e.target.value})}>
            {platformOptions.map(option=><option key={option} value={option}>{option}</option>)}
          </select>
          {account.platform==="Other" && <input value={account.customPlatform} onChange={e=>updateSocial(index,{customPlatform:e.target.value})} placeholder="Platform name" aria-label="Platform name" />}
          <input type="number" min="0" value={account.followers} onChange={e=>updateSocial(index,{followers:e.target.value})} placeholder="Follower count" />
          <button type="button" className="remove-social" onClick={()=>removeSocial(index)} aria-label={`Remove ${account.platform} configuration`}>×</button>
        </div>)}
        <div className="target-preview">
          <strong>{formatNumber(totalFollowers)}</strong>
          <span>followers across selected social accounts</span>
          <small>Suggested Circle target: <b>{formatNumber(Math.max(suggestedTarget,1))}</b> people (5% of the combined audience). You can adjust the target later.</small>
        </div>
      </div>
      <Field label="Password" type="password" value={form.password} onChange={v=>setForm({...form,password:v})} placeholder="At least 6 characters" required />
      {error && <div className="error">{error}</div>}
      <button className="button button-primary button-block" disabled={loading}>{loading?"Creating…":"Create my Circle"}</button>
    </form>
  </AuthLayout>;
}

function Login() {
  const nav=useNavigate();
  const [email,setEmail]=useState("");
  const [password,setPassword]=useState("");
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(false);

  async function submit(e:React.FormEvent) {
    e.preventDefault(); setLoading(true); setError("");
    try {
      if (!supabaseConfigured) throw new Error("Supabase is not configured.");
      const data=await creatorApi("login",{email:email.trim(),password});
      await supabase!.auth.setSession({
        access_token:data.session.access_token,
        refresh_token:data.session.refresh_token,
      });
      nav("/dashboard");
    } catch(err) {
      setError(err instanceof Error?err.message:"Could not sign in.");
    } finally {
      setLoading(false);
    }
  }

  return <AuthLayout title="Welcome back" subtitle="Sign in with the email you used to create your Circle.">
    <form className="form" onSubmit={submit}>
      <Field label="Email" type="email" value={email} onChange={setEmail} placeholder="you@example.com" required />
      <Field label="Password" type="password" value={password} onChange={setPassword} placeholder="Your password" required />
      <div className="form-row-between"><span /><Link className="form-link" to="/forgot-password">Forgot password?</Link></div>
      {error && <div className="error">{error}</div>}
      <button className="button button-primary button-block" type="submit" disabled={loading}>{loading?"Signing in…":"Sign in"}</button>
      <p className="form-footer">New here? <Link to="/signup">Create a Circle</Link></p>
    </form>
  </AuthLayout>;
}

function ForgotPassword() {
  const [email,setEmail]=useState("");
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  const [loading,setLoading]=useState(false);

  async function submit(e:React.FormEvent) {
    e.preventDefault(); setError(""); setMessage(""); setLoading(true);
    try {
      const result = await creatorApi("forgot-password",{email:email.trim(),redirect_to:`${PUBLIC_CIRCLE_ORIGIN}/reset-password`});
      if (!result.account_exists) {
        setError("There is no Creator Circle account associated with that email.");
        return;
      }
      setMessage("We’ve sent a password reset link to your email. Check your inbox and spam folder.");
    } catch(err) {
      setError(err instanceof Error?err.message:"Could not send a reset link.");
    } finally {
      setLoading(false);
    }
  }

  return <AuthLayout title="Reset your password" subtitle="Enter the email connected to your Creator Circle and we’ll send you a secure reset link.">
    {!message ? <form className="form" onSubmit={submit}>
      <Field label="Email" type="email" value={email} onChange={setEmail} placeholder="you@example.com" required />
      {error && <div className="error">{error}</div>}
      <button className="button button-primary button-block" type="submit" disabled={loading}>{loading?"Sending link…":"Send reset link"}</button>
      <p className="form-footer"><Link to="/login">Back to sign in</Link></p>
    </form> : <div className="success">
      <div className="success-icon">✓</div><div className="eyebrow">CHECK YOUR EMAIL</div><h2>Reset link sent.</h2>
      <p>{message}</p><p className="form-footer"><Link to="/login">Back to sign in</Link></p>
    </div>}
  </AuthLayout>;
}

function ResetPassword() {
  const nav=useNavigate();
  const [password,setPassword]=useState("");
  const [confirm,setConfirm]=useState("");
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  const [loading,setLoading]=useState(false);

  useEffect(()=>{
    if(!supabaseConfigured || !supabase) return;
    const { data: listener } = supabase.auth.onAuthStateChange((event, session)=>{
      if ((event === "PASSWORD_RECOVERY" || event === "SIGNED_IN") && session) setError("");
    });
    return ()=>listener.subscription.unsubscribe();
  },[]);

  async function submit(e:React.FormEvent) {
    e.preventDefault(); setError(""); setMessage("");
    if (password.length < 6) { setError("Password must be at least 6 characters."); return; }
    if (password !== confirm) { setError("Passwords do not match."); return; }
    setLoading(true);
    try {
      if (!supabaseConfigured || !supabase) throw new Error("Supabase is not configured.");
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) throw updateError;
      await supabase.auth.signOut();
      setMessage("Your password has been updated. You can now sign in with your new password.");
    } catch(err) {
      setError(err instanceof Error?err.message:"The reset link is invalid or has expired.");
    } finally {
      setLoading(false);
    }
  }

  return <AuthLayout title="Choose a new password" subtitle="Set a new password for your Creator Circle account.">
    {!message ? <form className="form" onSubmit={submit}>
      <Field label="New password" type="password" value={password} onChange={setPassword} placeholder="At least 6 characters" required />
      <Field label="Confirm new password" type="password" value={confirm} onChange={setConfirm} placeholder="Enter it again" required />
      {error && <div className="error">{error}</div>}
      <button className="button button-primary button-block" type="submit" disabled={loading}>{loading?"Updating…":"Update password"}</button>
      <p className="form-footer"><Link to="/login">Back to sign in</Link></p>
    </form> : <div className="success">
      <div className="success-icon">✓</div><div className="eyebrow">PASSWORD UPDATED</div><h2>You’re all set.</h2>
      <p>{message}</p><button className="button button-primary button-block" type="button" onClick={()=>nav("/login")}>Continue to sign in</button>
    </div>}
  </AuthLayout>;
}

function AuthLayout({title,subtitle,children}:{title:string;subtitle:string;children:React.ReactNode}) {
  return <AppShell><div className="auth-wrap"><Link to="/" className="brand auth-brand"><img src={logo} alt="Unmask" /><span>Creator Circle</span></Link><div className="auth-card"><div className="eyebrow">UNMASK CREATOR CIRCLE</div><h1>{title}</h1><p>{subtitle}</p>{children}</div></div></AppShell>;
}

function SetupNotice(){return <AuthLayout title="Almost ready" subtitle="The creator circle is built, but the Supabase environment variables still need to be added to this deployment."><div className="setup-box"><strong>Required:</strong><code>VITE_SUPABASE_URL</code><code>VITE_SUPABASE_ANON_KEY</code><span>Those values will be connected during deployment.</span></div></AuthLayout>}

function PublicCircle() {
  const {slug=""}=useParams();
  const [circle,setCircle]=useState<Circle|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [form,setForm]=useState({name:"",email:"",whatsapp:"",interests:[] as string[],goal:"",why:""});
  const [showJoin,setShowJoin]=useState(false);
  const [submitted,setSubmitted]=useState(false);
  const [already,setAlready]=useState(false);
  const [sending,setSending]=useState(false);
  const [shareCopied,setShareCopied]=useState(false);

  useEffect(()=>{
    let alive=true;
    (async()=>{
      if(!supabase) return;
      const {data,error}=await supabase.rpc("get_public_circle",{p_slug:slug});
      if(!alive) return;
      if(error) setError(error.message);
      else setCircle(data?.[0]||null);
      setLoading(false);
    })();
    return()=>{alive=false};
  },[slug]);

  useEffect(()=>{
    if(!showJoin) return;
    requestAnimationFrame(()=>{
      document.getElementById("join-section")?.scrollIntoView({behavior:"smooth",block:"start"});
    });
  },[showJoin]);

  if(loading) return <Centered>Loading Circle…</Centered>;
  if(error || !circle) return <Centered><h2>Circle not found</h2><p>The link may be incorrect or the Circle is not live yet.</p><Link to="/" className="button button-dark">Back home</Link></Centered>;

  const target=Math.max(circle.target_count,1);
  const progress=Math.min(100,Math.round((circle.member_count/target)*100));

  async function join(e:React.FormEvent){
    e.preventDefault();
    setSending(true);
    setError("");
    const {data,error}=await supabase!.rpc("join_circle",{
      p_slug:slug,
      p_full_name:form.name,
      p_email:form.email,
      p_whatsapp:form.whatsapp||null,
      p_interests:form.interests,
      p_primary_goal:form.goal||null
    });
    setSending(false);
    if(error){setError(error.message);return;}
    const row=data?.[0];
    setAlready(Boolean(row?.already_joined));
    setSubmitted(true);
  }

  return <AppShell><main className="public-page">
    <div className="public-nav container">
      <Link to="/" className="brand"><img src={logo} alt="Unmask" /><span>Creator Circle</span></Link>
      <span className="secure-pill">● Unmask Circle</span>
    </div>

    <section className="circle-hero container">
      <div className="circle-mark"><img src={logo} alt="" /></div>
      <div className="eyebrow">YOU'RE JOINING</div>
      <h1>{circle.creator_name}'s Circle</h1>
      {circle.handle && <p className="handle">{circle.handle}</p>}
      <p className="circle-copy">A space for people who want to follow {circle.creator_name}, share experiences and be among the first inside their Unmask community.</p>
      <div className="member-pill"><strong>{formatNumber(circle.member_count)}</strong> people are already waiting</div>
    </section>

    <section className="container public-grid">
      <div className="public-story">
        <div className="story-card">
          <span className="story-label">WHY JOIN?</span>
          <h2>Come in early.</h2>
          <p>You're not signing up for a generic mailing list. You're joining {circle.creator_name}'s Circle on Unmask.</p>
          <div className="public-progress">
            <div className="progress-track"><div className="progress-fill" style={{width:`${progress}%`}} /></div>
            <div><strong>{progress}%</strong><span>of Circle target</span></div>
          </div>
        </div>

        <div className="story-card soft">
          <span className="story-label">WHAT TO EXPECT</span>
          <p>Learn what Unmask is building, share what you want from your Circle, and get notified when it's time to step inside.</p>
        </div>
      </div>

      <div className="join-card join-preview-card">
        <div className="eyebrow">YOUR PLACE IS WAITING</div>
        <h2>Join {circle.creator_name}'s Circle.</h2>
        <p>Save your place in the community. It takes less than a minute.</p>
        <div className="join-preview-stat"><strong>{formatNumber(circle.member_count)}</strong><span>people are already waiting</span></div>
        <button className="button button-primary button-block" type="button" onClick={()=>setShowJoin(true)}>Join the Circle</button>
      </div>
    </section>

    {showJoin && <section id="join-section" className="container public-grid join-section">
      <div className="public-story join-explainer">
        <div className="story-card soft">
          <span className="story-label">JOIN THE CIRCLE</span>
          <h2>Save your place.</h2>
          <p>Tell us a little about yourself so {circle.creator_name}'s Circle can understand what you want from Unmask.</p>
          <button className="ghost-button join-back-button" type="button" onClick={()=>setShowJoin(false)}>Back to Circle</button>
        </div>
      </div>

      <div className="join-card">
        {!submitted ? <><div className="eyebrow">REGISTRATION</div><h2>You're almost in.</h2><p>It takes less than a minute.</p><form className="form" onSubmit={join}>
          <Field label="Your name" value={form.name} onChange={v=>setForm({...form,name:v})} placeholder="Full name" required />
          <Field label="Email" type="email" value={form.email} onChange={v=>setForm({...form,email:v})} placeholder="you@example.com" required />
          <Field label="WhatsApp / phone number (optional)" value={form.whatsapp} onChange={v=>setForm({...form,whatsapp:v})} placeholder="+234…" />
          <label className="field"><span>What are you hoping to get from Unmask?</span><div className="chips">{INTERESTS.map(i=><button key={i} type="button" className={form.interests.includes(i)?"chip selected":"chip"} onClick={()=>setForm({...form,interests:form.interests.includes(i)?form.interests.filter(x=>x!==i):[...form.interests,i]})}>{i}</button>)}</div></label>
          <Field label="Anything else you hope your Circle helps you do? (optional)" value={form.goal} onChange={v=>setForm({...form,goal:v})} placeholder="Tell us in a few words…" textarea />
          {error&&<div className="error">{error}</div>}
          <button className="button button-primary button-block" disabled={sending}>{sending?"Joining…":"Join the Circle"}</button>
          <small className="fine-print">By joining, you agree to receive occasional updates from Unmask about your Circle and the launch.</small>

        </form></> : <div className="success">
          <div className="success-icon">✓</div>
          <div className="eyebrow">YOU'RE IN</div>
          <h2>{already?"You're already on the list.":"You're in!"}</h2>
          <p>{already
            ? "Your place is still saved. Invite a few people to join you and help build the Circle."
            : "You're officially part of " + circle.creator_name + "'s Circle. Invite people you know to join you and " + joinPurpose(form.interests) + " with Unmask."}</p>
          <div className="success-card"><strong>{formatNumber(circle.member_count + (already?0:1))}</strong><span>people waiting with you</span></div>
          <div className="share-card">
            <span className="story-label">SHARE YOUR CIRCLE</span>
            <strong>Invite people to join {circle.creator_name}'s Circle.</strong>
            <p>Share this link with friends, followers, or anyone you want in the Circle.</p>
            <div className="share-link-row">
              <input value={PUBLIC_CIRCLE_ORIGIN + "/circle/" + circle.circle_slug} readOnly aria-label="Circle share link" />
              <button className={shareCopied?"button button-dark":"button button-primary"} type="button" onClick={async()=>{
                const link=PUBLIC_CIRCLE_ORIGIN + "/circle/" + circle.circle_slug;
                try{
                  await navigator.clipboard.writeText(link);
                  setShareCopied(true);
                  window.setTimeout(()=>setShareCopied(false),2200);
                }catch{
                  setError("Copy failed. Please copy the Circle link above.");
                }
              }}>{shareCopied?"Copied!":"Copy link"}</button>
            </div>
            <a className="text-link share-open-link" href={PUBLIC_CIRCLE_ORIGIN + "/circle/" + circle.circle_slug} target="_blank" rel="noreferrer">Open Circle link ↗</a>
          </div>
        </div>}
      </div>
    </section>}
  </main></AppShell>;
}
function Protected({children}:{children:React.ReactNode}) {
  const [ready,setReady]=useState(false); const [session,setSession]=useState<any>(null);
  useEffect(()=>{if(!supabase){setReady(true);return;} supabase.auth.getSession().then(({data})=>{setSession(data.session);setReady(true)}); const {data}=supabase.auth.onAuthStateChange((_e,s)=>setSession(s)); return()=>data.subscription.unsubscribe()},[]);
  if(!supabaseConfigured) return <SetupNotice />; if(!ready) return <Centered>Loading your dashboard…</Centered>; if(!session) return <Navigate to="/login" replace />; return <>{children}</>;
}

function Dashboard() {
  const nav=useNavigate(); const [creator,setCreator]=useState<Creator|null>(null); const [members,setMembers]=useState<any[]>([]); const [loading,setLoading]=useState(true); const [saving,setSaving]=useState(false); const [message,setMessage]=useState(""); const [target,setTarget]=useState(""); const [copied,setCopied]=useState(false);
  useEffect(()=>{load();},[]);
  async function load(){
    try{
      const data=await creatorApi("me");
      if(!data?.creator){nav("/login");return;}
      setCreator(data.creator);
      setTarget(String(data.creator.target_count ?? 1));
      setMembers(Array.isArray(data.members)?data.members:[]);
    }catch(err){
      const message=err instanceof Error?err.message:"Could not load your Circle.";
      setMessage(message);
      if(message.toLowerCase().includes("session expired")||message.toLowerCase().includes("not signed in")) nav("/login");
    }finally{
      setLoading(false);
    }
  }
  const progress=useMemo(()=>creator?Math.min(100,Math.round((members.length/Math.max(1,creator.target_count))*100)):0,[creator,members.length]);
  const interestCounts=useMemo(()=>{const map=new Map<string,number>(); members.forEach(m=>(m.interests||[]).forEach((i:string)=>map.set(i,(map.get(i)||0)+1))); return [...map.entries()].sort((a,b)=>b[1]-a[1]).slice(0,6)},[members]);
  async function signOut(){await supabase!.auth.signOut();nav("/");}
  async function saveSettings(){if(!creator) return;setSaving(true); const next=Math.max(1,Number(target||0)); const {data,error}=await supabase!.from("creators").update({target_count:next}).eq("id",creator.id).select("*").single();setSaving(false);if(error)setMessage(error.message);else{setCreator(data);setMessage("Target updated.");}}
  async function updateNotify(v:Partial<Creator>){if(!creator)return; const {data,error}=await supabase!.from("creators").update(v).eq("id",creator.id).select("*").single();if(error)setMessage(error.message);else setCreator(data);}
  if(loading)return <Centered>Loading your Circle…</Centered>;
  if(!creator)return <Centered><h2>Circle setup incomplete</h2><p>{message}</p></Centered>;
  return <AppShell><main className="dashboard-page">
    <header className="dash-header container"><Link to="/" className="brand"><img src={logo} alt="Unmask" /><span>Creator Circle</span></Link><div className="dash-actions"><Link to={`/circle/${creator.circle_slug}`} target="_blank" className="outline-button">View public Circle ↗</Link><button className="ghost-button" onClick={signOut}>Sign out</button></div></header>
    <section className="container dash-hero"><div><div className="eyebrow">YOUR CIRCLE</div><h1>{creator.creator_name}</h1><p>{creator.handle || "Build your community before launch."}</p></div><div className="share-box"><span>Your Circle link</span><code>{PUBLIC_CIRCLE_ORIGIN}/circle/{creator.circle_slug}</code><button onClick={async()=>{const url=PUBLIC_CIRCLE_ORIGIN+"/circle/"+creator.circle_slug;try{await navigator.clipboard.writeText(url);setCopied(true);setMessage("Circle link copied. Ready to share!");window.setTimeout(()=>setCopied(false),2200);window.setTimeout(()=>setMessage(""),2600);}catch{setMessage("Copy failed. Please copy the link above.");}}} className={copied?"button button-dark button-small":"button button-primary button-small"}>{copied?"✓ Copied!":"Copy link"}</button></div></section>
    <section className="container dash-grid">
      <div className="metric-card dark"><span className="metric-label">MEMBERS</span><strong>{formatNumber(members.length)}</strong><p>people waiting in your Circle</p></div>
      <div className="metric-card"><span className="metric-label">TARGET</span><strong>{formatNumber(creator.target_count)}</strong><p>{Math.round(creator.target_rate*100)}% of {creator.social_accounts?.map(s=>s.platform).join(" + ") || "your social audience"} ({formatNumber(creator.follower_count)})</p></div>
      <div className="metric-card"><span className="metric-label">PROGRESS</span><strong>{progress}%</strong><p>{formatNumber(Math.max(creator.target_count-members.length,0))} to go</p></div>
    </section>
    <section className="container dash-grid-main">
      <div className="panel">
        <div className="panel-head"><div><span className="story-label">GROWTH</span><h2>You're building.</h2></div><strong>{members.length} / {creator.target_count}</strong></div>
        <div className="big-progress"><div className="progress-track"><div className="progress-fill" style={{width:`${progress}%`}} /></div><div className="progress-meta"><span>{progress}% complete</span><span>5% of {creator.social_accounts?.map(s=>s.platform).join(" + ") || "your audience"}</span></div></div><div className="growth-chart">
          <div className="chart-heading"><span>New Circle members</span><small>Last 7 days</small></div>
          <GrowthChart members={members}/>
        </div>
        <div className="target-editor"><label className="field compact"><span>Circle target</span><input value={target} onChange={e=>setTarget(e.target.value)} type="number" min="1" /></label><button className="button button-dark" onClick={saveSettings} disabled={saving}>{saving?"Saving…":"Save target"}</button></div>
      </div>
      <div className="panel">
        <div className="panel-head"><div><span className="story-label">AUDIENCE INSIGHT</span><h2>What they want.</h2></div></div>
        {interestCounts.length===0?<p className="empty">No member insights yet. Share your Circle to start collecting them.</p>:<div className="interest-list">{interestCounts.map(([label,count])=><div className="interest-row" key={label}><span>{label}</span><strong>{count}</strong></div>)}</div>}
      </div>
    </section>
    <section className="container dash-lower">
      <div className="panel members-panel"><div className="panel-head"><div><span className="story-label">RECENT MEMBERS</span><h2>People joining.</h2></div></div>{members.length===0?<p className="empty">Your first registration will appear here.</p>:<div className="member-list">{members.slice(0,12).map(m=><div className="member-row" key={m.id}><div className="member-avatar">{m.full_name.slice(0,1).toUpperCase()}</div><div><strong>{m.full_name}</strong><span>{(m.interests||[]).slice(0,2).join(" · ")||m.primary_goal||"Joined your Circle"}</span></div><time>{new Date(m.created_at).toLocaleDateString(undefined,{day:"numeric",month:"short"})}</time></div>)}</div>}</div>
      <div className="panel"><div className="panel-head"><div><span className="story-label">NOTIFICATIONS</span><h2>Stay in the loop.</h2></div></div>
        <label className="switch-row"><span><strong>Email updates</strong><small>Receive growth notifications.</small></span><input type="checkbox" checked={creator.email_notifications_enabled} onChange={e=>updateNotify({email_notifications_enabled:e.target.checked})}/></label>
        <label className="field compact"><span>Frequency</span><select value={creator.notification_frequency} onChange={e=>updateNotify({notification_frequency:e.target.value as Creator["notification_frequency"]})}><option value="daily">Daily summary</option><option value="per_registration">Every registration</option><option value="off">Off</option></select></label>
        {creator.notification_frequency === "daily" && <label className="field compact"><span>Preferred time</span><input type="time" value={creator.notification_time?.slice(0,5)||"18:00"} onChange={e=>updateNotify({notification_time:e.target.value})}/></label>}
        <div className="note-box">Your Circle notifications are sent from Unmask. The email address used for delivery stays private.</div>
      </div>
    </section>
    {message && <div className="toast" onClick={()=>setMessage("")}>{message}</div>}
  </main></AppShell>;
}


type AdminOverview = {
 creator_count:number; member_count:number; total_followers:number; total_target:number;
 creators:Array<{id:string;creator_name:string;handle:string|null;circle_slug:string;follower_count:number;target_count:number;member_count:number;progress:number;social_accounts:SocialAccount[]}>;
 daily_growth:Array<{date:string;joins:number}>;
 recent_members:Array<{full_name:string;created_at:string;creator_name:string;circle_slug:string}>;
};
function Admin() {
 const [email,setEmail]=useState("hello@unmaskers.live");
 const [menuOpen,setMenuOpen]=useState(false);
 const [password,setPassword]=useState("");
 const [data,setData]=useState<AdminOverview|null>(null);
 const [error,setError]=useState("");
 const [loading,setLoading]=useState(false);
 async function login(e:React.FormEvent){
  e.preventDefault();setLoading(true);setError("");
  const {data,error}=await supabase!.rpc("creator_circle_admin_overview",{p_email:email.trim(),p_password:password});
  setLoading(false);
  if(error||!data){setError("Email or password is incorrect.");return;}
  setData(data as AdminOverview);
 }
 async function deleteCircle(creatorId:string, creatorName:string){
  if(!window.confirm(`Delete ${creatorName}'s Circle? This will permanently remove the Circle and its waiting-list members.`)) return;
  setLoading(true);setError("");
  try{
    await creatorApi("admin-delete-circle",{admin_email:email.trim(),admin_password:password,creator_id:creatorId});
    const {data:refreshed,error:refreshError}=await supabase!.rpc("creator_circle_admin_overview",{p_email:email.trim(),p_password:password});
    if(refreshError||!refreshed) throw refreshError||new Error("Could not refresh the admin dashboard.");
    setData(refreshed as AdminOverview);
  }catch(err){
    setError(err instanceof Error?err.message:"Could not delete this Circle.");
  }finally{
    setLoading(false);
  }
 }
 if(!supabaseConfigured)return <SetupNotice/>;
 if(!data)return <AuthLayout title="Unmask admin" subtitle="Sign in to view Creator Circle activity and performance.">
  <form className="form" onSubmit={login}>
   <Field label="Admin email" type="email" value={email} onChange={setEmail} required/>
   <Field label="Password" type="password" value={password} onChange={setPassword} required/>
   {error&&<div className="error">{error}</div>}
   <button className="button button-primary button-block" disabled={loading}>{loading?"Checking…":"Open admin dashboard"}</button>
  </form>
 </AuthLayout>;
 return <AppShell><main className="dashboard-page">
  <header className="dash-header container">
   <Link to="/" className="brand"><img src={logo} alt="Unmask"/><span>Creator Circle Admin</span></Link>
   <div className="admin-header-actions">
    <button type="button" className="admin-menu-button" aria-label="Open admin menu" aria-expanded={menuOpen} onClick={()=>setMenuOpen(v=>!v)}>
      <span></span><span></span><span></span>
    </button>
    <button className="ghost-button" onClick={()=>{setData(null);setPassword("");setMenuOpen(false);}}>Sign out</button>
    {menuOpen && <div className="admin-menu">
      <div className="admin-menu-title">UNMASK ADMIN</div>
      <Link to="/admin" onClick={()=>setMenuOpen(false)} className="admin-menu-item active">Overview</Link>
      <Link to="/admin/outreach" onClick={()=>setMenuOpen(false)} className="admin-menu-item">Creator Outreach</Link>
    </div>}
   </div>
  </header>
  <section className="container dash-hero"><div><div className="eyebrow">UNMASK • ADMIN OVERVIEW</div><h1>Creator network</h1><p>Live performance across all creator Circles.</p></div></section>
  <section className="container dash-grid">
   <div className="metric-card dark"><span className="metric-label">FOUNDING CREATORS</span><strong>{formatNumber(data.creator_count)}</strong><p>active Circle accounts</p></div>
   <div className="metric-card"><span className="metric-label">TOTAL WAITLIST</span><strong>{formatNumber(data.member_count)}</strong><p>people across all Circles</p></div>
   <div className="metric-card"><span className="metric-label">COMBINED AUDIENCE</span><strong>{formatNumber(data.total_followers)}</strong><p>followers entered by creators</p></div>
  </section>
  <section className="container dash-grid-main">
   <div className="panel"><div className="panel-head"><div><span className="story-label">NETWORK GROWTH</span><h2>Daily registrations</h2></div></div><AdminGrowthChart rows={data.daily_growth}/></div>
   <div className="panel"><div className="panel-head"><div><span className="story-label">LEADERBOARD</span><h2>Leading Circles</h2></div></div>
    {data.creators.slice(0,5).map((c,i)=><div className="interest-row" key={c.id}><span>{i+1}. {c.creator_name}</span><strong>{formatNumber(c.member_count)}</strong></div>)}
    {data.creators.length===0&&<p className="empty">No creators yet.</p>}
   </div>
  </section>
  <section className="container dash-lower">
   <div className="panel"><div className="panel-head"><div><span className="story-label">ALL CREATORS</span><h2>Circle performance</h2></div></div>
    <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Creator</th><th>Audience</th><th>Waiting</th><th>Target</th><th>Progress</th><th>Circle</th><th>Actions</th></tr></thead><tbody>
    {data.creators.map(c=><tr key={c.id}><td><strong>{c.creator_name}</strong><small>{c.handle||"—"}</small></td><td>{formatNumber(c.follower_count)}</td><td>{formatNumber(c.member_count)}</td><td>{formatNumber(c.target_count)}</td><td><span className="admin-progress">{c.progress}%</span></td><td><a href={`/circle/${c.circle_slug}`} target="_blank" rel="noreferrer">Open ↗</a></td><td><button type="button" className="admin-delete-button" onClick={()=>deleteCircle(c.id,c.creator_name)} disabled={loading}>Delete</button></td></tr>)}
    </tbody></table></div>
   </div>
   <div className="panel"><div className="panel-head"><div><span className="story-label">RECENT ACTIVITY</span><h2>Latest joins</h2></div></div>
    {data.recent_members.map((m,i)=><div className="interest-row" key={i}><span>{m.full_name}<small className="admin-sub">{m.creator_name} · {new Date(m.created_at).toLocaleDateString()}</small></span></div>)}
   </div>
  </section>
 </main></AppShell>;
}
function GrowthChart({members}:{members:any[]}){
 const days=Array.from({length:7},(_,i)=>{const d=new Date();d.setDate(d.getDate()-(6-i));return d;});
 const vals=days.map(d=>members.filter(m=>{const x=new Date(m.created_at);return x.toDateString()===d.toDateString();}).length);
 return <LineChart values={vals} labels={days.map(d=>d.toLocaleDateString(undefined,{weekday:"short"}))}/>;
}
function AdminGrowthChart({rows}:{rows:AdminOverview["daily_growth"]}){
 return <LineChart values={rows.map(r=>r.joins)} labels={rows.map(r=>new Date(r.date+"T12:00:00").toLocaleDateString(undefined,{day:"numeric",month:"short"}))}/>;
}
function LineChart({values,labels}:{values:number[];labels:string[]}){
 const max=Math.max(1,...values),min=0;
 const points=values.map((v,i)=>`${18+i*(264/Math.max(values.length-1,1))},${112-(v-min)/(max-min||1)*90}`).join(" ");
 return <div className="line-chart"><svg viewBox="0 0 300 130" role="img" aria-label="Registration trend chart"><line x1="18" y1="112" x2="282" y2="112" stroke="#eadfe2"/><polyline points={points} fill="none" stroke="#650013" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>{values.map((v,i)=><circle key={i} cx={18+i*(264/Math.max(values.length-1,1))} cy={112-(v-min)/(max-min||1)*90} r="3.5" fill="#650013"/> )}</svg><div className="chart-labels">{labels.map((l,i)=><span key={i}>{l}</span>)}</div><div className="chart-legend">Daily new registrations</div></div>;
}

function Field({label,value,onChange,placeholder,type="text",required=false,min,textarea=false}:{label:string;value:string;onChange:(v:string)=>void;placeholder?:string;type?:string;required?:boolean;min?:string;textarea?:boolean}){
  return <label className="field"><span>{label}</span>{textarea?<textarea value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder} required={required}/>:<input value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder} type={type} required={required} min={min}/>}</label>;
}

function Centered({children}:{children:React.ReactNode}){return <AppShell><div className="centered"><img src={logo} className="center-logo" alt="Unmask"/><div>{children}</div></div></AppShell>}

export default function App(){
  return <Routes>
    <Route path="/" element={<Landing/>}/>
    <Route path="/signup" element={<Signup/>}/>
    <Route path="/login" element={<Login/>}/>
    <Route path="/forgot-password" element={<ForgotPassword/>}/>
    <Route path="/reset-password" element={<ResetPassword/>}/>
    <Route path="/circle/:slug" element={<PublicCircle/>}/>
    <Route path="/dashboard" element={<Protected><Dashboard/></Protected>}/><Route path="/admin" element={<Admin/>}/><Route path="/admin/outreach" element={<AdminOutreach/>}/>
    <Route path="*" element={<Navigate to="/" replace/>}/>
  </Routes>;
}
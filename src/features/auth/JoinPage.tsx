import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AppLoading } from "@/app/AppLoading";
import { Notice } from "@/components/kova/Notice";
import { usernameError, usernameToAuthEmail } from "@/lib/accounts";
import { useAuth } from "@/lib/auth";
import { roleLabel, type Role } from "@/lib/roles";
import { supabase } from "@/lib/supabase";

interface Invite { email: string; role: Role; invitedBy: string }

/** Calls the public join Edge Function; its JSON error becomes the thrown message. */
async function join<T>(body: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error("The app isn’t connected to its database.");
  const { data, error } = await supabase.functions.invoke("join", { body });
  if (!error) return data as T;
  const res = (error as { context?: Response }).context;
  let message = "";
  try { message = res ? ((await res.json()) as { error?: string }).error ?? "" : ""; } catch { /* not JSON */ }
  throw new Error(message || "Couldn’t reach KREW. Check your connection and try again.");
}

const Brand = () => (
  <div className="k-signin-brand" aria-label="KREW — Kayelen’s Records & Employee Workspace">
    <img className="k-signin-logo" src="/images/kayelens-construction-logo.png" alt="Kayelen’s Construction" />
    <div className="k-signin-lockup">
      <strong>KREW</strong>
      <span>Kayelen’s Records &amp; Employee Workspace</span>
    </div>
  </div>
);

/**
 * The page an emailed invite opens (/join?token=…). The person chooses their own name,
 * username and password; the role comes from the invite. Ends signed in.
 */
export function JoinPage() {
  const { session, initializing, signOut } = useAuth();
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const navigate = useNavigate();
  const [invite, setInvite] = useState<Invite | null>(null);
  const [gone, setGone] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) { setGone("This invite link is incomplete. Open it again from the email, or ask an Admin to send a new one."); return; }
    let live = true;
    join<Invite>({ action: "check", token })
      .then((i) => { if (live) setInvite(i); })
      .catch((e: Error) => { if (live) setGone(e.message); });
    return () => { live = false; };
  }, [token]);

  if (initializing) return <AppLoading />;

  // Someone else is signed in on this device: setting up a new account would sign them out.
  if (session && !joining) {
    return (
      <main className="signin-shell">
        <div className="k-signin-card">
          <Brand />
          <h1 className="k-signin-title">Join KREW<span className="title-dot" aria-hidden="true">.</span></h1>
          <p className="k-signin-help" style={{ textAlign: "left" }}>You’re signed in to KREW on this device. Sign out first to use this invite for a new account.</p>
          <button type="button" className="k-btn k-btn-primary k-btn-block k-signin-submit" onClick={() => void signOut()}>Sign out</button>
          <p className="k-signin-help"><Link to="/">Go to KREW instead</Link></p>
        </div>
      </main>
    );
  }

  const uname = username.trim().toLowerCase();
  const problem = (username.trim() ? usernameError(username) : null)
    ?? (password && password.length < 8 ? "Use a password of at least 8 characters."
      : password && uname && password.toLowerCase().includes(uname) ? "The password can’t contain the username."
        : confirm && password !== confirm ? "The passwords don’t match." : null);
  const ready = Boolean(invite && name.trim() && uname && password && confirm) && !problem;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready || busy || !supabase) return;
    setBusy(true);
    setError(null);
    setJoining(true);
    try {
      await join({ action: "accept", token, name: name.trim(), username: uname, password });
      const { error: signInError } = await supabase.auth.signInWithPassword({ email: usernameToAuthEmail(uname), password });
      if (signInError) {
        setJoining(false);
        navigate(`/sign-in`, { replace: true });
        return;
      }
      navigate("/", { replace: true });
    } catch (err) {
      setJoining(false);
      setError(err instanceof Error ? err.message : "Couldn’t set up the account. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="signin-shell">
      <form className="k-signin-card" onSubmit={(e) => void submit(e)} noValidate>
        <Brand />
        <h1 className="k-signin-title">Join KREW<span className="title-dot" aria-hidden="true">.</span></h1>
        {gone && (
          <>
            <Notice tone="warning">{gone}</Notice>
            <p className="k-signin-help"><Link to="/sign-in">Go to sign in</Link></p>
          </>
        )}
        {!gone && !invite && <p className="k-helper" role="status">Checking your invite…</p>}
        {invite && (
          <>
            <p className="k-helper" style={{ margin: 0 }}>
              {invite.invitedBy} invited <strong>{invite.email}</strong> to join as <strong>{roleLabel[invite.role] ?? invite.role}</strong>.
              Choose the name others will see, and the username and password you’ll sign in with.
            </p>
            <div className="k-signin-fields">
              <div className="k-field">
                <label className="k-label" htmlFor="j-name">Full name</label>
                <input id="j-name" className="k-input" value={name} maxLength={120} autoComplete="name" onChange={(e) => setName(e.target.value)} />
              </div>
              <div className="k-field">
                <label className="k-label" htmlFor="j-username">Username</label>
                <input id="j-username" className="k-input" value={username} maxLength={40} autoComplete="username" autoCapitalize="none" spellCheck={false}
                  aria-describedby="j-username-help" onChange={(e) => setUsername(e.target.value)} />
                <p id="j-username-help" className="k-helper" style={{ margin: 0 }}>Lowercase letters, numbers, dots, underscores or hyphens. Not your email.</p>
              </div>
              <div className="k-field">
                <label className="k-label" htmlFor="j-pw">Password</label>
                <input id="j-pw" className="k-input" type={show ? "text" : "password"} value={password} autoComplete="new-password"
                  aria-describedby="j-pw-help" onChange={(e) => setPassword(e.target.value)} />
                <p id="j-pw-help" className="k-helper" style={{ margin: 0 }}>At least 8 characters.</p>
              </div>
              <div className="k-field">
                <label className="k-label" htmlFor="j-pw2">Repeat password</label>
                <input id="j-pw2" className="k-input" type={show ? "text" : "password"} value={confirm} autoComplete="new-password" onChange={(e) => setConfirm(e.target.value)} />
              </div>
              <label className="k-check"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />Show passwords</label>
            </div>
            {problem && <p className="k-field-error" role="alert" style={{ margin: 0 }}>{problem}</p>}
            <button type="submit" className="k-btn k-btn-primary k-btn-block k-signin-submit" disabled={!ready || busy}>
              {busy ? "Setting up…" : "Set up my account"}
            </button>
            {error && <p className="k-signin-error" role="alert">{error}</p>}
          </>
        )}
      </form>
    </main>
  );
}

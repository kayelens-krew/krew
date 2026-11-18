import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Notice } from "@/components/kova/Notice";
import { usernameToAuthEmail } from "@/lib/accounts";
import { supabase } from "@/lib/supabase";
import { Brand, callPublic } from "./shared";

/** /forgot-password: ask for a reset link by username or email. */
export function ForgotPasswordPage() {
  const [login, setLogin] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!login.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      await callPublic("account-email", { action: "forgot", login: login.trim() });
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn’t send the link. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="signin-shell">
      <form className="k-signin-card" onSubmit={(e) => void submit(e)} noValidate>
        <Brand />
        <h1 className="k-signin-title">Forgot password<span className="title-dot" aria-hidden="true">.</span></h1>
        {sent ? (
          <>
            <Notice tone="success">
              If that account has an email address, a link to choose a new password is on its way. It works for 1 hour. Check Spam if it isn’t in your inbox.
            </Notice>
            <p className="k-signin-help" style={{ textAlign: "left" }}>
              No email? Accounts made before email invites may not have one. Ask an Admin to set a new password, or to add your email in User access.
            </p>
            <p className="k-signin-help"><Link to="/sign-in">Back to sign in</Link></p>
          </>
        ) : (
          <>
            <p className="k-helper" style={{ margin: 0 }}>Enter your username or the email your invite was sent to. We’ll email you a link to choose a new password.</p>
            <div className="k-signin-fields">
              <div className="k-field">
                <label className="k-label" htmlFor="fp-login">Username or email</label>
                <input id="fp-login" className="k-input" value={login} autoComplete="username" autoCapitalize="none" spellCheck={false}
                  maxLength={200} onChange={(e) => setLogin(e.target.value)} />
              </div>
            </div>
            <button type="submit" className="k-btn k-btn-primary k-btn-block k-signin-submit" disabled={!login.trim() || busy}>
              {busy ? "Sending…" : "Send reset link"}
            </button>
            {error && <p className="k-signin-error" role="alert">{error}</p>}
            <p className="k-signin-help"><Link to="/sign-in">Back to sign in</Link></p>
          </>
        )}
      </form>
    </main>
  );
}

/** /reset-password?token=…: the emailed link. Choosing a password signs them in here. */
export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const navigate = useNavigate();
  const [username, setUsername] = useState<string | null>(null);
  const [gone, setGone] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) { setGone("This reset link is incomplete. Open it again from the email, or ask for a new one."); return; }
    let live = true;
    callPublic<{ username: string }>("account-email", { action: "check", token })
      .then((r) => { if (live) setUsername(r.username); })
      .catch((e: Error) => { if (live) setGone(e.message); });
    return () => { live = false; };
  }, [token]);

  const problem = password && password.length < 8 ? "Use a password of at least 8 characters."
    : password && username && password.toLowerCase().includes(username) ? "The password can’t contain your username."
      : confirm && password !== confirm ? "The passwords don’t match." : null;
  const ready = Boolean(username && password && confirm) && !problem;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready || busy || !supabase || !username) return;
    setBusy(true);
    setError(null);
    try {
      await callPublic("account-email", { action: "reset", token, password });
      // Any session on this device is from before the reset; start a fresh one.
      await supabase.auth.signOut({ scope: "local" });
      const { error: signInError } = await supabase.auth.signInWithPassword({ email: usernameToAuthEmail(username), password });
      navigate(signInError ? "/sign-in" : "/", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn’t set the password. Try again.");
      setBusy(false);
    }
  };

  return (
    <main className="signin-shell">
      <form className="k-signin-card" onSubmit={(e) => void submit(e)} noValidate>
        <Brand />
        <h1 className="k-signin-title">New password<span className="title-dot" aria-hidden="true">.</span></h1>
        {gone && (
          <>
            <Notice tone="warning">{gone}</Notice>
            <p className="k-signin-help"><Link to="/forgot-password">Ask for a new link</Link> · <Link to="/sign-in">Sign in</Link></p>
          </>
        )}
        {!gone && !username && <p className="k-helper" role="status">Checking your link…</p>}
        {username && (
          <>
            <p className="k-helper" style={{ margin: 0 }}>Choose a new password for <strong>{username}</strong>. You’ll be signed out on every other device.</p>
            <div className="k-signin-fields">
              <div className="k-field">
                <label className="k-label" htmlFor="rp-pw">New password</label>
                <input id="rp-pw" className="k-input" type={show ? "text" : "password"} value={password} autoComplete="new-password"
                  aria-describedby="rp-pw-help" onChange={(e) => setPassword(e.target.value)} />
                <p id="rp-pw-help" className="k-helper" style={{ margin: 0 }}>At least 8 characters.</p>
              </div>
              <div className="k-field">
                <label className="k-label" htmlFor="rp-pw2">Repeat new password</label>
                <input id="rp-pw2" className="k-input" type={show ? "text" : "password"} value={confirm} autoComplete="new-password" onChange={(e) => setConfirm(e.target.value)} />
              </div>
              <label className="k-check"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />Show passwords</label>
            </div>
            {problem && <p className="k-field-error" role="alert" style={{ margin: 0 }}>{problem}</p>}
            <button type="submit" className="k-btn k-btn-primary k-btn-block k-signin-submit" disabled={!ready || busy}>
              {busy ? "Saving…" : "Set new password"}
            </button>
            {error && <p className="k-signin-error" role="alert">{error}</p>}
          </>
        )}
      </form>
    </main>
  );
}

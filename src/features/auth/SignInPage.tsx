import { useEffect, useState, type FormEvent } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { AppLoading } from "@/app/AppLoading";
import { Notice } from "@/components/kova/Notice";
import { usernameError, usernameToAuthEmail } from "@/lib/accounts";
import { clearSessionEnded, readSessionEnded, useAuth } from "@/lib/auth";
import { safeNext } from "@/lib/nav";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";

export function SignInPage() {
  const { session, initializing } = useAuth();
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ended] = useState(readSessionEnded);
  useEffect(clearSessionEnded, []);

  if (initializing) return <AppLoading />;
  if (session) return <Navigate to={next} replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase || busy) return;
    setBusy(true);
    setError(null);
    try {
      const problem = usernameError(username);
      if (problem) {
        setError(problem);
        return;
      }
      const { error: err } = await supabase.auth.signInWithPassword({ email: usernameToAuthEmail(username), password });
      if (err) {
        setError(/invalid login credentials/i.test(err.message)
          ? "That username and password don’t match. Check them and try again."
          // Only a real network failure is "offline"; other fetch errors are ours to fix.
          : !navigator.onLine || /^failed to fetch$|networkerror|load failed/i.test(err.message)
            ? "You’re offline or the server can’t be reached. Check your connection and try again."
            : "Couldn’t sign you in. Try again in a moment. If it keeps happening, tell an Admin.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="signin-shell">
      <form className="k-signin-card" onSubmit={(e) => void submit(e)} noValidate>
        <div className="k-signin-brand" aria-label="KREW — Kayelen’s Records & Employee Workspace">
          <img className="k-signin-logo" src="/images/kayelens-construction-logo.png" alt="Kayelen’s Construction" />
          <div className="k-signin-lockup">
            <strong>KREW</strong>
            <span>Kayelen’s Records &amp; Employee Workspace</span>
          </div>
        </div>
        <h1 className="k-signin-title">Sign in<span className="title-dot" aria-hidden="true">.</span></h1>
        {!isSupabaseConfigured && (
          <Notice tone="warning">
            The app isn’t connected to its database. Copy <code>.env.example</code> to <code>.env.local</code> and add the project URL and publishable key.
          </Notice>
        )}
        {ended && <Notice tone="info">An Admin set a new password for your account, so you were signed out. Sign in with the new password.</Notice>}
        <div className="k-signin-fields">
          <div className="k-field">
            <label className="k-label" htmlFor="username">Username</label>
            <input id="username" className="k-input" type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} required
              value={username} onChange={(e) => setUsername(e.target.value)} />
          </div>
          <div className="k-field">
            <label className="k-label" htmlFor="password">Password</label>
            <input id="password" className="k-input" type={showPassword ? "text" : "password"} autoComplete="current-password" required
              value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <button type="button" className="k-signin-show" aria-pressed={showPassword} aria-controls="password"
            onClick={() => setShowPassword((v) => !v)}>
            {showPassword ? "Hide password" : "Show password"}
          </button>
        </div>
        <button type="submit" className="k-btn k-btn-primary k-btn-block k-signin-submit"
          disabled={busy || !username.trim() || !password || !isSupabaseConfigured}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
        {error && <p className="k-signin-error" role="alert">{error}</p>}
        <p className="k-signin-help"><Link to="/forgot-password">Forgot your password?</Link> · New to KREW? Ask an Admin to invite you by email.</p>
      </form>
    </main>
  );
}

import { useState, type FormEvent } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { BrandMark } from "@/app/BrandMark";
import { Notice } from "@/components/kova/Notice";
import { toSignInEmail } from "@/lib/accounts";
import { useAuth } from "@/lib/auth";
import { safeNext } from "@/lib/nav";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";

export function SignInPage() {
  const { session, initializing } = useAuth();
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!initializing && session) return <Navigate to={next} replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase || busy) return;
    setBusy(true);
    setError(null);
    try {
      const { error: err } = await supabase.auth.signInWithPassword({ email: toSignInEmail(email), password });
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
        <div className="k-brand" style={{ justifyContent: "flex-start" }}>
          <BrandMark />
          <span>
            <span className="k-wordmark">KAYELEN’S</span>
            <span className="k-brand-subtitle">Workforce system</span>
          </span>
        </div>
        <h1 className="k-h1">Sign in<span className="title-dot" aria-hidden="true">.</span></h1>
        {!isSupabaseConfigured && (
          <Notice tone="warning">
            The app isn’t connected to its database. Copy <code>.env.example</code> to <code>.env.local</code> and add the project URL and publishable key.
          </Notice>
        )}
        {error && <Notice tone="error">{error}</Notice>}
        <div className="k-field">
          <label className="k-label" htmlFor="email">Username or email</label>
          <input id="email" className="k-input" type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} required
            value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="k-field">
          <label className="k-label" htmlFor="password">Password</label>
          <input id="password" className="k-input" type="password" autoComplete="current-password" required
            value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <button type="submit" className="k-btn k-btn-primary k-btn-block"
          disabled={busy || !email.trim() || !password || !isSupabaseConfigured}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
        <p className="k-helper" style={{ margin: 0 }}>
          Accounts are created by an Admin. If you can’t sign in, ask an Admin to check your access.
        </p>
      </form>
    </main>
  );
}

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import type { Extras, Role } from "@/lib/roles";

export interface Profile {
  id: string;
  email: string;
  display_name: string;
  role: Role;
  active: boolean;
  /** "Can also edit workers" (owner and Deployer only). */
  can_contribute: boolean;
  /** Set when an Admin set a new password: sessions from before it no longer work (0016). */
  sessions_revoked_at?: string | null;
}

interface AuthState {
  /** True until the stored session (if any) has been checked. */
  initializing: boolean;
  session: Session | null;
  profile: Profile | null;
  profileError: string | null;
  /** False while the signed-in user's profile is still being fetched for the first time. */
  profileChecked: boolean;
  reloadProfile: () => Promise<void>;
  signOut: () => Promise<void>;
  /** Admin-only UI preview. Changes visible actions only; never identity or database rights. */
  previewRole: Role | null;
  setPreviewRole: (r: Role | null) => void;
}

const PREVIEW_KEY = "kayelens.viewAs";
function readPreview(): Role | null {
  try {
    const v = sessionStorage.getItem(PREVIEW_KEY);
    return v === "contributor" || v === "viewer" || v === "owner" || v === "deployer" ? v : null;
  } catch {
    return null;
  }
}

const ENDED_KEY = "krew.sessionEnded";

/** When the session's access token was issued (seconds), from its JWT. */
function issuedAt(s: Session): number {
  try {
    const part = s.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return Number((JSON.parse(atob(part)) as { iat?: number }).iat ?? 0);
  } catch {
    return 0;
  }
}

/** True when an Admin set this person's password after this session began. */
export function sessionEnded(s: Session, revokedAt: string | null | undefined): boolean {
  return Boolean(revokedAt) && issuedAt(s) < Math.floor(new Date(revokedAt!).getTime() / 1000);
}

/** Whether this device was signed out because an Admin set a new password. */
export function readSessionEnded(): boolean {
  try { return sessionStorage.getItem(ENDED_KEY) === "1"; } catch { return false; }
}

export function clearSessionEnded() {
  try { sessionStorage.removeItem(ENDED_KEY); } catch { /* storage unavailable */ }
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [initializing, setInitializing] = useState(Boolean(supabase));
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  // Whose profile has been fetched (or failed). A fresh sign-in sets the session before
  // the profile arrives; without this the guard briefly thinks the account is missing.
  const [checkedUserId, setCheckedUserId] = useState<string | null>(null);
  const [previewRole, setPreview] = useState<Role | null>(readPreview);

  const setPreviewRole = useCallback((r: Role | null) => {
    const v = r === "admin" ? null : r;
    setPreview(v);
    try {
      if (v) sessionStorage.setItem(PREVIEW_KEY, v);
      else sessionStorage.removeItem(PREVIEW_KEY);
    } catch {
      // Storage may be unavailable (private mode); the preview just won't persist.
    }
  }, []);

  const loadProfile = useCallback(async (s: Session | null) => {
    if (!supabase || !s) {
      setProfile(null);
      setCheckedUserId(null);
      return;
    }
    const { data, error } = await supabase
      .from("profiles").select("id, email, display_name, role, active, can_contribute, sessions_revoked_at").eq("id", s.user.id).maybeSingle();
    if (error) {
      // Keep the last known profile; the screen shows the error.
      setProfileError("Couldn't load your account. Check your connection and try again.");
      setCheckedUserId(s.user.id);
      return;
    }
    if (data && sessionEnded(s, (data as Profile).sessions_revoked_at)) {
      // Signed in with the old password: this device is signed out (the database already refuses it).
      try { sessionStorage.setItem(ENDED_KEY, "1"); } catch { /* storage unavailable */ }
      await supabase.auth.signOut({ scope: "local" });
      setProfile(null);
      setCheckedUserId(null);
      return;
    }
    setProfileError(null);
    setProfile(data as Profile | null);
    setCheckedUserId(s.user.id);
  }, []);

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    void supabase.auth.getSession().then(async ({ data }) => {
      if (cancelled) return;
      setSession(data.session);
      await loadProfile(data.session);
      if (!cancelled) setInitializing(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      // Defer: Supabase recommends not awaiting other client calls inside this callback.
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") {
        setTimeout(() => void loadProfile(s), 0);
      }
    });
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, [loadProfile]);

  // Re-check role/active status when the tab regains focus, so a suspension or role
  // change shows up without a reload. The database enforces it either way.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible" && session) void loadProfile(session);
    };
    document.addEventListener("visibilitychange", onVisible);
    // And once a minute while open, so a new password set by an Admin signs this device out.
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible" && session) void loadProfile(session);
    }, 60_000);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, [session, loadProfile]);

  const profileChecked = !session || checkedUserId === session.user.id;
  const reloadProfile = useCallback(() => loadProfile(session), [loadProfile, session]);

  const signOut = useCallback(async () => {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    // A failed server sign-out (e.g. offline) still clears the local session.
    if (error) await supabase.auth.signOut({ scope: "local" });
    setProfile(null);
    setSession(null);
    setPreviewRole(null);
  }, [setPreviewRole]);

  return (
    <AuthContext.Provider value={{ initializing, session, profile, profileError, profileChecked, reloadProfile, signOut, previewRole, setPreviewRole }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

/**
 * The role the UI should present: the Admin's View as preview if one is set, otherwise
 * the signed-in user's role. Only call inside RequireAuth. Grants nothing.
 */
export function useRole(): Role {
  const { profile, previewRole } = useAuth();
  if (profile?.role === "admin" && previewRole) return previewRole;
  return profile?.role ?? "viewer";
}

/**
 * What the UI should allow beyond the role. A View as preview never carries the
 * previewed person's extras. Grants nothing: the database checks the real account.
 */
export function useExtras(): Extras {
  const { profile, previewRole } = useAuth();
  if (profile?.role === "admin" && previewRole) return {};
  return { contribute: Boolean(profile?.can_contribute) };
}

/** The signed-in user's real role, ignoring View as. */
export function useRealRole(): Role {
  const { profile } = useAuth();
  return profile?.role ?? "viewer";
}

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import type { Role } from "@/lib/roles";

export interface Profile {
  id: string;
  email: string;
  display_name: string;
  role: Role;
  active: boolean;
}

interface AuthState {
  /** True until the stored session (if any) has been checked. */
  initializing: boolean;
  session: Session | null;
  profile: Profile | null;
  profileError: string | null;
  reloadProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [initializing, setInitializing] = useState(Boolean(supabase));
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  const loadProfile = useCallback(async (s: Session | null) => {
    if (!supabase || !s) {
      setProfile(null);
      return;
    }
    const { data, error } = await supabase
      .from("profiles").select("id, email, display_name, role, active").eq("id", s.user.id).maybeSingle();
    if (error) {
      // Keep the last known profile; the screen shows the error.
      setProfileError("Couldn't load your account. Check your connection and try again.");
      return;
    }
    setProfileError(null);
    setProfile(data as Profile | null);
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
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [session, loadProfile]);

  const reloadProfile = useCallback(() => loadProfile(session), [loadProfile, session]);

  const signOut = useCallback(async () => {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    // A failed server sign-out (e.g. offline) still clears the local session.
    if (error) await supabase.auth.signOut({ scope: "local" });
    setProfile(null);
    setSession(null);
  }, []);

  return (
    <AuthContext.Provider value={{ initializing, session, profile, profileError, reloadProfile, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

/** The signed-in, active user's role. Only call inside RequireAuth. */
export function useRole(): Role {
  const { profile } = useAuth();
  return profile?.role ?? "viewer";
}

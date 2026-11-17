import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { ShieldAlert } from "lucide-react";
import { AppLoading } from "@/app/AppLoading";
import { EmptyState } from "@/components/kova/EmptyState";
import { Panel } from "@/components/kova/Panel";
import { Notice } from "@/components/kova/Notice";
import { PageHeader } from "@/components/kova/PageHeader";
import { accountLabel } from "@/lib/accounts";
import { useAuth, useExtras, useRole } from "@/lib/auth";
import { isSupabaseConfigured } from "@/lib/supabase";
import type { Extras, Role } from "@/lib/roles";

/**
 * Sends signed-out users to sign-in and holds inactive accounts on an "access pending"
 * screen. This is UX only: the database refuses inactive users regardless.
 */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { initializing, session, profile, profileError, profileChecked, reloadProfile, signOut } = useAuth();
  const location = useLocation();

  if (!isSupabaseConfigured) {
    return <Navigate to="/sign-in" replace />;
  }
  if (initializing) {
    return <AppLoading />;
  }
  if (!session) {
    const next = location.pathname + location.search;
    return <Navigate to={`/sign-in?next=${encodeURIComponent(next)}`} replace />;
  }
  if (!profile && !profileChecked) {
    return <AppLoading />;
  }
  if (!profile) {
    return (
      <div className="k-main">
        {profileError ? (
          <Notice tone="error" action={<button type="button" className="k-btn k-btn-outline" onClick={() => void reloadProfile()}>Try again</button>}>
            {profileError}
          </Notice>
        ) : (
          <Notice tone="error" action={<button type="button" className="k-btn k-btn-outline" onClick={() => void signOut()}>Sign out</button>}>
            This account isn’t set up in KREW. Ask an Admin to check User access.
          </Notice>
        )}
      </div>
    );
  }
  if (!profile.active) {
    return (
      <div className="k-main">
        <PageHeader eyebrow="Account" title="Access pending" description={`Signed in as ${accountLabel(profile.email)}.`} />
        <Panel title="Your access" padded={false}>
          <EmptyState icon={ShieldAlert} title="You don’t have access yet"
            action={<button type="button" className="k-btn k-btn-outline" onClick={() => void signOut()}>Sign out</button>}>
            An Admin needs to approve your account, or it has been suspended. Ask an Admin to check User access.
          </EmptyState>
        </Panel>
      </div>
    );
  }
  return <>{children}</>;
}

/** Hides a route from roles that can't use it. The database still enforces the rule. */
export function RequireRole({ allow, children }: { allow: (r: Role, x: Extras) => boolean; children: ReactNode }) {
  const role = useRole();
  const extras = useExtras();
  if (!allow(role, extras)) {
    return (
      <Panel title="Not available" padded={false}>
        <EmptyState icon={ShieldAlert} title="You don’t have permission to open this page">
          Your role can’t use this screen. Ask an Admin if you need access.
        </EmptyState>
      </Panel>
    );
  }
  return <>{children}</>;
}

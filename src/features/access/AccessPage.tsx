import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ShieldCheck, Users } from "lucide-react";
import { PageHeader } from "@/components/kova/PageHeader";
import { Panel } from "@/components/kova/Panel";
import { Notice } from "@/components/kova/Notice";
import { StatusPill } from "@/components/kova/StatusPill";
import { EmptyState } from "@/components/kova/EmptyState";
import { ConfirmDialog } from "@/components/kova/Dialogs";
import { RequireRole } from "@/app/RequireAuth";
import { useScreenData } from "@/hooks/useScreenData";
import { useAuth } from "@/lib/auth";
import { friendlyError, must } from "@/lib/errors";
import { can, roleLabel, type Role } from "@/lib/roles";
import { accountLabel } from "@/lib/accounts";
import { supabase } from "@/lib/supabase";
import { formatDate } from "@/lib/time";
import type { Profile } from "@/lib/auth";

interface Account extends Profile { created_at: string }

async function listAccounts(): Promise<Account[]> {
  if (!supabase) throw new Error("Supabase is not configured");
  return must(await supabase.from("profiles").select("id, email, display_name, role, active, created_at")
    .order("active").order("display_name").limit(500)) as Account[];
}

async function setRole(id: string, role: Role) {
  must(await supabase!.rpc("set_user_role", { p_user_id: id, p_role: role }));
}

async function setActive(id: string, active: boolean) {
  must(await supabase!.rpc("set_user_active", { p_user_id: id, p_active: active }));
}

export function AccessPage() {
  return <RequireRole allow={can.manageAccess}><UserAccess /></RequireRole>;
}

function UserAccess() {
  const { profile } = useAuth();
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const roleFilter = params.get("role") ?? "";
  const statusFilter = params.get("status") ?? "";
  const highlight = params.get("open");
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [suspend, setSuspend] = useState<Account | null>(null);
  const { data, error, loading, reload } = useScreenData(listAccounts, []);

  useEffect(() => {
    if (highlight && data) document.getElementById(`acct-${highlight}`)?.scrollIntoView({ block: "center" });
  }, [highlight, data]);

  const update = (k: string, v: string) => { const n = new URLSearchParams(params); if (v) n.set(k, v); else n.delete(k); setParams(n, { replace: true }); };
  const rows = (data ?? []).filter((a) =>
    (!q || `${a.display_name} ${accountLabel(a.email)}`.toLowerCase().includes(q.toLowerCase())) &&
    (!roleFilter || a.role === roleFilter) &&
    (!statusFilter || (statusFilter === "active" ? a.active : !a.active)));

  const run = async (a: Account, fn: () => Promise<void>, message: string) => {
    setBusy(a.id);
    setActionError(null);
    try { await fn(); setNotice(message); await reload(); }
    catch (e) { setActionError(`${a.display_name || accountLabel(a.email)}: ${friendlyError(e)}`); }
    finally { setBusy(null); }
  };

  return (
    <div className="settings-shell">
      <PageHeader eyebrow="Administration" title="User access" description="Control who can view and update records." back="/" />
      <div className="k-stack" style={{ marginBottom: 20 }}>
        {notice && <Notice tone="success" onDismiss={() => setNotice(null)}>{notice}</Notice>}
        {actionError && <Notice tone="error">{actionError}</Notice>}
        {error && <Notice tone="error" action={<button type="button" className="k-btn k-btn-outline" onClick={() => void reload()}>Try again</button>}>{error}</Notice>}
        <p className="k-helper" style={{ margin: 0 }}>
          To add someone, create a user in the Supabase dashboard (Authentication → Add user) with the email {"<username>@accounts.kayelens.internal"} and Auto Confirm ticked. They appear here without access until you give it. They sign in with their username only.
          You can’t change your own account, and the last active Admin can’t be removed.
        </p>
      </div>
      <Panel icon={ShieldCheck} title="Accounts" count={data?.length} padded={false}>
        <div className="k-filters">
          <div className="k-field">
            <label className="k-label" htmlFor="u-q">Name or username</label>
            <input id="u-q" className="k-input" type="search" value={q} onChange={(e) => update("q", e.target.value)} />
          </div>
          <div className="k-field">
            <label className="k-label" htmlFor="u-role">Role</label>
            <select id="u-role" className="k-select" value={roleFilter} onChange={(e) => update("role", e.target.value)}>
              <option value="">Any role</option>
              {(Object.keys(roleLabel) as Role[]).map((r) => <option key={r} value={r}>{roleLabel[r]}</option>)}
            </select>
          </div>
          <div className="k-field">
            <label className="k-label" htmlFor="u-status">Access</label>
            <select id="u-status" className="k-select" value={statusFilter} onChange={(e) => update("status", e.target.value)}>
              <option value="">Anyone</option>
              <option value="active">Has access</option>
              <option value="inactive">Waiting or suspended</option>
            </select>
          </div>
        </div>
        {!data && loading && <p className="k-helper" role="status" style={{ padding: 25 }}>Loading…</p>}
        {data && rows.length === 0 && <EmptyState icon={Users} title="No accounts match">Try another name, role or access filter.</EmptyState>}
        {rows.length > 0 && (
          <div className="k-table-wrap">
            <table className="k-table">
              <thead><tr><th scope="col">Person</th><th scope="col">Role</th><th scope="col">Access</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {rows.map((a) => {
                  const self = a.id === profile?.id;
                  return (
                    <tr key={a.id} id={`acct-${a.id}`} style={a.id === highlight ? { background: "var(--accent)" } : undefined}>
                      <td data-label="Person"><span><strong>{a.display_name || "No name"}</strong>{self && " (you)"}<span className="k-cell-sub">{accountLabel(a.email)} · added {formatDate(new Date(a.created_at))}</span></span></td>
                      <td data-label="Role">
                        {self ? roleLabel[a.role] : (
                          <>
                            <label className="sr-only" htmlFor={`role-${a.id}`}>Role for {a.display_name || accountLabel(a.email)}</label>
                            <select id={`role-${a.id}`} className="k-select" style={{ minWidth: 150 }} value={a.role} disabled={busy === a.id}
                              onChange={(e) => void run(a, () => setRole(a.id, e.target.value as Role), `${a.display_name || accountLabel(a.email)} is now ${roleLabel[e.target.value as Role]}.`)}>
                              {(Object.keys(roleLabel) as Role[]).map((r) => <option key={r} value={r}>{roleLabel[r]}</option>)}
                            </select>
                          </>
                        )}
                      </td>
                      <td data-label="Access"><StatusPill status={a.active ? "Active" : "No access"} tone={a.active ? "active" : "pending"} /></td>
                      <td data-label="Actions">
                        {!self && (a.active
                          ? <button type="button" className="k-btn k-btn-danger-outline" disabled={busy === a.id} onClick={() => setSuspend(a)}>Suspend access</button>
                          : <button type="button" className="k-btn k-btn-primary" disabled={busy === a.id}
                              onClick={() => void run(a, () => setActive(a.id, true), `${a.display_name || accountLabel(a.email)} now has access as ${roleLabel[a.role]}.`)}>
                              {busy === a.id ? "Saving…" : "Give access"}
                            </button>)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <ConfirmDialog open={Boolean(suspend)} onOpenChange={(o) => !o && setSuspend(null)}
        title={`Suspend ${suspend?.display_name || accountLabel(suspend?.email ?? "")}?`} cancelLabel="Keep access" confirmLabel="Suspend access"
        busyLabel="Suspending…" danger
        onConfirm={async () => {
          if (!suspend) return;
          await setActive(suspend.id, false);
          setNotice(`${suspend.display_name || suspend.email} can no longer see or change records.`);
          await reload();
        }}>
        They lose access immediately, even if they’re signed in now. Their past actions stay in the history.
      </ConfirmDialog>
    </div>
  );
}

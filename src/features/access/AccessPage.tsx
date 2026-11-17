import { useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { ShieldCheck, UserPlus, Users } from "lucide-react";
import { PageHeader } from "@/components/kova/PageHeader";
import { Panel } from "@/components/kova/Panel";
import { Notice } from "@/components/kova/Notice";
import { StatusPill } from "@/components/kova/StatusPill";
import { EmptyState } from "@/components/kova/EmptyState";
import { ConfirmDialog, InfoDialog } from "@/components/kova/Dialogs";
import { RequireRole } from "@/app/RequireAuth";
import { useScreenData } from "@/hooks/useScreenData";
import { useAuth } from "@/lib/auth";
import { friendlyError, must } from "@/lib/errors";
import { can, canTakeContribute, roleLabel, roles, type Role } from "@/lib/roles";
import { accountLabel, usernameError } from "@/lib/accounts";
import { supabase } from "@/lib/supabase";
import { formatDate } from "@/lib/time";
import type { Profile } from "@/lib/auth";

interface Account extends Profile { created_at: string }

async function listAccounts(): Promise<Account[]> {
  if (!supabase) throw new Error("Supabase is not configured");
  return must(await supabase.from("profiles").select("id, email, display_name, role, active, can_contribute, created_at")
    .order("active").order("display_name").limit(500)) as Account[];
}

async function setRole(id: string, role: Role) {
  must(await supabase!.rpc("set_user_role", { p_user_id: id, p_role: role }));
}

async function setActive(id: string, active: boolean) {
  must(await supabase!.rpc("set_user_active", { p_user_id: id, p_active: active }));
}

/** "Can also edit workers" for a Project owner or Deployer. */
async function setContribute(id: string, value: boolean) {
  must(await supabase!.rpc("set_user_can_contribute", { p_user_id: id, p_value: value }));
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
  const [adding, setAdding] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [suspend, setSuspend] = useState<Account | null>(null);
  const [resetFor, setResetFor] = useState<Account | null>(null);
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
      <PageHeader eyebrow="Administration" title="User access" description="Control who can view and update records." back="/"
        actions={<button type="button" className="k-btn k-btn-primary" onClick={() => setAdding(true)}><UserPlus size={18} aria-hidden="true" />Add account</button>} />
      <div className="k-stack" style={{ marginBottom: 20 }}>
        {notice && <Notice tone="success" onDismiss={() => setNotice(null)}>{notice}</Notice>}
        {actionError && <Notice tone="error">{actionError}</Notice>}
        {error && <Notice tone="error" action={<button type="button" className="k-btn k-btn-outline" onClick={() => void reload()}>Try again</button>}>{error}</Notice>}
        <p className="k-helper" style={{ margin: 0 }}>
          Add account creates a username and password for someone and gives them access right away. If they forget it, use Set password. Share passwords with people yourself; they can change them in Your profile.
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
              {roles.map((r) => <option key={r} value={r}>{roleLabel[r]}</option>)}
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
                        {self ? (
                          <span>{roleLabel[a.role]}{canTakeContribute(a.role) && a.can_contribute && <span className="k-cell-sub">Can also edit workers</span>}</span>
                        ) : (
                          <span style={{ display: "grid", gap: 4 }}>
                            <label className="sr-only" htmlFor={`role-${a.id}`}>Role for {a.display_name || accountLabel(a.email)}</label>
                            <select id={`role-${a.id}`} className="k-select" style={{ minWidth: 150 }} value={a.role} disabled={busy === a.id}
                              onChange={(e) => void run(a, () => setRole(a.id, e.target.value as Role), `${a.display_name || accountLabel(a.email)} is now ${roleLabel[e.target.value as Role]}.`)}>
                              {roles.map((r) => <option key={r} value={r}>{roleLabel[r]}</option>)}
                            </select>
                            {canTakeContribute(a.role) && (
                              <label className="k-check" style={{ fontSize: 14 }}>
                                <input type="checkbox" checked={a.can_contribute} disabled={busy === a.id}
                                  onChange={(e) => {
                                    const on = e.target.checked;
                                    const who = a.display_name || accountLabel(a.email);
                                    void run(a, () => setContribute(a.id, on), on ? `${who} can now add and edit workers too.` : `${who} can no longer edit workers.`);
                                  }} />
                                Can also edit workers
                              </label>
                            )}
                          </span>
                        )}
                      </td>
                      <td data-label="Access"><StatusPill status={a.active ? "Active" : "No access"} tone={a.active ? "active" : "pending"} /></td>
                      <td data-label="Actions">
                        {!self && (
                          <span className="k-toolbar-row" style={{ justifyContent: "flex-end" }}>
                            <button type="button" className="k-btn k-btn-outline" disabled={busy === a.id}
                              aria-label={`Set password for ${a.display_name || accountLabel(a.email)}`} onClick={() => setResetFor(a)}>Set password</button>
                            {a.active
                              ? <button type="button" className="k-btn k-btn-danger-outline" disabled={busy === a.id} onClick={() => setSuspend(a)}>Suspend access</button>
                          : <button type="button" className="k-btn k-btn-primary" disabled={busy === a.id}
                              onClick={() => void run(a, () => setActive(a.id, true), `${a.display_name || accountLabel(a.email)} now has access as ${roleLabel[a.role]}.`)}>
                              {busy === a.id ? "Saving…" : "Give access"}
                            </button>}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <SetPasswordDialog account={resetFor} onClose={() => setResetFor(null)}
        onDone={(message) => setNotice(message)} />
      <AddAccountDialog open={adding} onOpenChange={setAdding}
        onCreated={async (who) => { setNotice(who); await reload(); }} />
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

// Account creation needs the secret key, so it runs in the create-account Edge Function,
// which checks that the caller is an active Admin.
function createAccount(body: { username: string; name: string; password: string; role: Role }) {
  return callFunction<{ id: string; username: string }>("create-account", body);
}

function AddAccountDialog({ open, onOpenChange, onCreated }: {
  open: boolean; onOpenChange: (o: boolean) => void; onCreated: (message: string) => Promise<void>;
}) {
  const [username, setUsername] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<Role>("viewer");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reset = () => { setUsername(""); setName(""); setRole("viewer"); setPassword(""); setConfirm(""); setShow(false); setError(null); };
  const close = () => { if (!busy) { onOpenChange(false); reset(); } };
  const uname = username.trim().toLowerCase();
  const problem = !username.trim() ? null : usernameError(username)
    ?? (password && password.length < 8 ? "Use a password of at least 8 characters."
      : password && uname && password.toLowerCase().includes(uname) ? "The password can’t contain the username."
        : confirm && password !== confirm ? "The passwords don’t match." : null);
  const ready = Boolean(uname && name.trim() && password && confirm) && !problem;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      await createAccount({ username: uname, name: name.trim(), password, role });
      await onCreated(`Added ${name.trim()} as ${roleLabel[role]}. They sign in with the username ${uname} and the password you set.`);
      onOpenChange(false);
      reset();
    } catch (err) {
      setError(err instanceof Error ? err.message : friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <InfoDialog open={open} onOpenChange={(o) => { if (!o) close(); }} title="Add account"
      description="They can sign in as soon as you save. Share the username and password with them directly.">
      <form className="k-stack" onSubmit={(e) => void submit(e)} noValidate>
        {error && <Notice tone="error">{error}</Notice>}
        <div className="k-grid">
          <div className="k-field">
            <label className="k-label" htmlFor="na-name">Full name</label>
            <input id="na-name" className="k-input" value={name} maxLength={120} autoComplete="off" onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="k-field">
            <label className="k-label" htmlFor="na-username">Username</label>
            <input id="na-username" className="k-input" value={username} maxLength={40} autoComplete="off" autoCapitalize="none" spellCheck={false}
              onChange={(e) => setUsername(e.target.value)} />
          </div>
        </div>
        <div className="k-field">
          <label className="k-label" htmlFor="na-role">Role</label>
          <select id="na-role" className="k-select" value={role} onChange={(e) => setRole(e.target.value as Role)}>
            <option value="viewer">Viewer — can look, not change</option>
            <option value="contributor">Contributor — adds and updates workers</option>
            <option value="owner">Project owner — requests workers for their projects</option>
            <option value="deployer">Deployer — assigns workers to their projects</option>
            <option value="admin">Admin — everything, including accounts</option>
          </select>
        </div>
        <div className="k-grid">
          <div className="k-field">
            <label className="k-label" htmlFor="na-pw">Password</label>
            <input id="na-pw" className="k-input" type={show ? "text" : "password"} value={password} autoComplete="new-password" onChange={(e) => setPassword(e.target.value)} />
          </div>
          <div className="k-field">
            <label className="k-label" htmlFor="na-pw2">Repeat password</label>
            <input id="na-pw2" className="k-input" type={show ? "text" : "password"} value={confirm} autoComplete="new-password" onChange={(e) => setConfirm(e.target.value)} />
          </div>
        </div>
        <label className="k-check"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />Show passwords</label>
        {problem && <p className="k-field-error" role="alert" style={{ margin: 0 }}>{problem}</p>}
        <p className="k-helper" style={{ margin: 0 }}>Usernames use lowercase letters, numbers, dots, underscores or hyphens. Passwords need at least 8 characters.</p>
        <div className="k-form-actions" style={{ marginTop: 0 }}>
          <button type="button" className="k-btn k-btn-outline" disabled={busy} onClick={close}>Cancel</button>
          <button type="submit" className="k-btn k-btn-primary" disabled={!ready || busy}>{busy ? "Adding…" : "Add account"}</button>
        </div>
      </form>
    </InfoDialog>
  );
}

/** Calls an Edge Function and turns its JSON error into a readable message. */
async function callFunction<T>(name: string, body: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error("Supabase is not configured");
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (!error) return data as T;
  const res = (error as { context?: Response }).context;
  let message = "";
  try { message = res ? ((await res.json()) as { error?: string }).error ?? "" : ""; } catch { /* not JSON */ }
  throw new Error(message || friendlyError(error));
}

/** Username accounts have no mailbox, so an Admin sets a new password and passes it on. */
function SetPasswordDialog({ account, onClose, onDone }: {
  account: Account | null; onClose: () => void; onDone: (message: string) => void;
}) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const who = account ? account.display_name || accountLabel(account.email) : "";
  const uname = account ? accountLabel(account.email).toLowerCase() : "";

  const reset = () => { setPassword(""); setConfirm(""); setShow(false); setError(null); };
  const close = () => { if (!busy) { onClose(); reset(); } };
  const problem = password && password.length < 8 ? "Use a password of at least 8 characters."
    : password && uname && !uname.includes("@") && password.toLowerCase().includes(uname) ? "The password can’t contain the username."
      : confirm && password !== confirm ? "The passwords don’t match." : null;
  const ready = Boolean(password && confirm) && !problem;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!account || !ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      await callFunction("set-password", { userId: account.id, password });
      onDone(`New password set for ${who}. Share it with them directly; they can change it in Your profile.`);
      onClose();
      reset();
    } catch (err) {
      setError(err instanceof Error ? err.message : friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <InfoDialog open={Boolean(account)} onOpenChange={(o) => { if (!o) close(); }} title={`Set a new password for ${who}`}
      description={`Username: ${uname}. Their old password stops working as soon as you save.`}>
      <form className="k-stack" onSubmit={(e) => void submit(e)} noValidate>
        {error && <Notice tone="error">{error}</Notice>}
        <div className="k-grid">
          <div className="k-field">
            <label className="k-label" htmlFor="sp-pw">New password</label>
            <input id="sp-pw" className="k-input" type={show ? "text" : "password"} value={password} autoComplete="new-password" onChange={(e) => setPassword(e.target.value)} />
          </div>
          <div className="k-field">
            <label className="k-label" htmlFor="sp-pw2">Repeat new password</label>
            <input id="sp-pw2" className="k-input" type={show ? "text" : "password"} value={confirm} autoComplete="new-password" onChange={(e) => setConfirm(e.target.value)} />
          </div>
        </div>
        <label className="k-check"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />Show passwords</label>
        {problem && <p className="k-field-error" role="alert" style={{ margin: 0 }}>{problem}</p>}
        <div className="k-form-actions" style={{ marginTop: 0 }}>
          <button type="button" className="k-btn k-btn-outline" disabled={busy} onClick={close}>Cancel</button>
          <button type="submit" className="k-btn k-btn-primary" disabled={!ready || busy}>{busy ? "Saving…" : "Set password"}</button>
        </div>
      </form>
    </InfoDialog>
  );
}

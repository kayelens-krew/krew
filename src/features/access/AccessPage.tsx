import { useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { MailPlus, ShieldCheck, Users } from "lucide-react";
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
import { accountLabel } from "@/lib/accounts";
import { supabase } from "@/lib/supabase";
import { formatDate } from "@/lib/time";
import type { Profile } from "@/lib/auth";
import { callFunction, InviteDialog, listInvites, PendingInvites, type Invite } from "./Invites";

interface Account extends Profile {
  created_at: string;
  /** The address they were invited at; null for accounts made before invites. */
  contact_email: string | null;
}

async function listAccounts(): Promise<Account[]> {
  if (!supabase) throw new Error("Supabase is not configured");
  return must(await supabase.from("profiles").select("id, email, display_name, role, active, can_contribute, created_at, contact_email")
    .order("active").order("display_name").limit(5000)) as Account[];
}

async function loadScreen(): Promise<{ accounts: Account[]; invites: Invite[] }> {
  const [accounts, invites] = await Promise.all([listAccounts(), listInvites()]);
  return { accounts, invites };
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
  const [inviteNotice, setInviteNotice] = useState<{ tone: "success" | "warning" | "error"; text: string } | null>(null);
  const [inviting, setInviting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [suspend, setSuspend] = useState<Account | null>(null);
  const [resetFor, setResetFor] = useState<Account | null>(null);
  const [emailFor, setEmailFor] = useState<Account | null>(null);
  const { data: screen, error, loading, reload } = useScreenData(loadScreen, []);
  const data = screen?.accounts;
  const afterInvite = async (tone: "success" | "warning" | "error", text: string) => {
    setNotice(null);
    setInviteNotice({ tone, text });
    await reload();
  };

  useEffect(() => {
    if (highlight && data) document.getElementById(`acct-${highlight}`)?.scrollIntoView({ block: "center" });
  }, [highlight, data]);

  const update = (k: string, v: string) => { const n = new URLSearchParams(params); if (v) n.set(k, v); else n.delete(k); setParams(n, { replace: true }); };
  const rows = (data ?? []).filter((a) =>
    (!q || `${a.display_name} ${accountLabel(a.email)} ${a.contact_email ?? ""}`.toLowerCase().includes(q.toLowerCase())) &&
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
        actions={<button type="button" className="k-btn k-btn-primary" onClick={() => setInviting(true)}><MailPlus size={18} aria-hidden="true" />Invite people</button>} />
      <div className="k-stack" style={{ marginBottom: 20 }}>
        {inviteNotice && <Notice tone={inviteNotice.tone} onDismiss={() => setInviteNotice(null)}>{inviteNotice.text}</Notice>}
        {notice && <Notice tone="success" onDismiss={() => setNotice(null)}>{notice}</Notice>}
        {actionError && <Notice tone="error">{actionError}</Notice>}
        {error && <Notice tone="error" action={<button type="button" className="k-btn k-btn-outline" onClick={() => void reload()}>Try again</button>}>{error}</Notice>}
        <p className="k-helper" style={{ margin: 0 }}>
          Invite people by email. They get a link to choose their own username and password, and join with the role you picked. If someone forgets their password, use Set password.
          You can’t change your own account, and the last active Admin can’t be removed.
        </p>
      </div>
      <PendingInvites invites={screen?.invites ?? []} onChanged={afterInvite} />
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
                      <td data-label="Person"><span><strong>{a.display_name || "No name"}</strong>{self && " (you)"}<span className="k-cell-sub">{accountLabel(a.email)} · added {formatDate(new Date(a.created_at))}</span>{a.contact_email && <span className="k-cell-sub" style={{ overflowWrap: "anywhere" }}>{a.contact_email}</span>}</span></td>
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
                        <span className="k-toolbar-row" style={{ justifyContent: "flex-end" }}>
                          <button type="button" className="k-btn k-btn-outline" disabled={busy === a.id}
                            aria-label={`${a.contact_email ? "Change" : "Add"} email for ${a.display_name || accountLabel(a.email)}`}
                            onClick={() => setEmailFor(a)}>{a.contact_email ? "Change email" : "Add email"}</button>
                        {!self && (
                          <>
                            <button type="button" className="k-btn k-btn-outline" disabled={busy === a.id}
                              aria-label={`Set password for ${a.display_name || accountLabel(a.email)}`} onClick={() => setResetFor(a)}>Set password</button>
                            {a.active
                              ? <button type="button" className="k-btn k-btn-danger-outline" disabled={busy === a.id} onClick={() => setSuspend(a)}>Suspend access</button>
                          : <button type="button" className="k-btn k-btn-primary" disabled={busy === a.id}
                              onClick={() => void run(a, () => setActive(a.id, true), `${a.display_name || accountLabel(a.email)} now has access as ${roleLabel[a.role]}.`)}>
                              {busy === a.id ? "Saving…" : "Give access"}
                            </button>}
                          </>
                        )}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <EmailDialog account={emailFor} onClose={() => setEmailFor(null)}
        onDone={async (message) => { setNotice(message); await reload(); }} />
      <SetPasswordDialog account={resetFor} onClose={() => setResetFor(null)}
        onDone={(message) => setNotice(message)} />
      <InviteDialog open={inviting} onOpenChange={setInviting} onSent={afterInvite} />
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

/** The address reset links go to (migration 0019). Saving an empty box removes it. */
function EmailDialog({ account, onClose, onDone }: {
  account: Account | null; onClose: () => void; onDone: (message: string) => Promise<void>;
}) {
  const [email, setEmail] = useState("");
  const [forId, setForId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (account && forId !== account.id) { setForId(account.id); setEmail(account.contact_email ?? ""); setError(null); }
  if (!account && forId !== null) setForId(null);
  const who = account ? account.display_name || accountLabel(account.email) : "";
  const v = email.trim().toLowerCase();
  const problem = v && !/^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[a-z]{2,}$/.test(v) ? "Enter a valid email address." : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!account || problem || busy) return;
    setBusy(true);
    setError(null);
    try {
      must(await supabase!.rpc("set_contact_email", { p_user_id: account.id, p_email: v || null }));
      setBusy(false);
      onClose();
      await onDone(v ? `${who} can now reset a forgotten password with an email to ${v}.` : `Removed the email for ${who}.`);
    } catch (err) {
      setError(friendlyError(err));
      setBusy(false);
    }
  };

  return (
    <InfoDialog open={Boolean(account)} onOpenChange={(o) => { if (!o && !busy) onClose(); }} title={`Email for ${who}`}
      description="Used only to email a link when they forget their password. Their sign-in stays their username.">
      <form className="k-stack" onSubmit={(e) => void submit(e)} noValidate>
        {error && <Notice tone="error">{error}</Notice>}
        <div className="k-field">
          <label className="k-label" htmlFor="ce-email">Email address</label>
          <input id="ce-email" className="k-input" type="email" value={email} autoComplete="off" spellCheck={false} maxLength={200}
            onChange={(e) => setEmail(e.target.value)} />
          <p className="k-helper" style={{ margin: 0 }}>Check it with them: reset links go to this address. Leave it empty to remove it.</p>
        </div>
        {problem && <p className="k-field-error" role="alert" style={{ margin: 0 }}>{problem}</p>}
        <div className="k-form-actions" style={{ marginTop: 0 }}>
          <button type="button" className="k-btn k-btn-outline" disabled={busy} onClick={onClose}>Cancel</button>
          <button type="submit" className="k-btn k-btn-primary" disabled={Boolean(problem) || busy || v === (account?.contact_email ?? "")}>{busy ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </InfoDialog>
  );
}

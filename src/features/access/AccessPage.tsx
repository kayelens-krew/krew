import { useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { MailPlus, SearchX, Users } from "lucide-react";
import { SettingsHeader } from "@/features/settings/SettingsHeader";
import { ListLayout, PaneHead, PaneTools, SearchResults, SetupBanner, type RailItem } from "@/features/settings/SettingsLists";
import { Notice } from "@/components/kova/Notice";
import { StatusPill } from "@/components/kova/StatusPill";
import { EmptyState } from "@/components/kova/EmptyState";
import { InfoDialog } from "@/components/kova/Dialogs";
import { RequireRole } from "@/app/RequireAuth";
import { useScreenData } from "@/hooks/useScreenData";
import { useAuth } from "@/lib/auth";
import { friendlyError, must } from "@/lib/errors";
import { can, canTakeContribute, roleLabel, roles, type Role } from "@/lib/roles";
import { ACCOUNT_VIEWS, INVITES_VIEW, accessTags, matchesSearch } from "@/lib/settingsViews";
import { accountLabel } from "@/lib/accounts";
import { supabase } from "@/lib/supabase";
import { formatDate } from "@/lib/time";
import type { Profile } from "@/lib/auth";
import { callFunction, InviteDialog, InviteTable, inviteExpired, listInvites, type Invite } from "./Invites";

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

/** The address reset links go to (migration 0019). An empty value removes it. */
async function setContactEmail(id: string, email: string | null) {
  must(await supabase!.rpc("set_contact_email", { p_user_id: id, p_email: email }));
}

export function AccessPage() {
  return <RequireRole allow={can.manageAccess}><UserAccess /></RequireRole>;
}

type AccessStatus = "active" | "inactive" | "all";
const ACCESS_STATUSES = [
  { value: "active", label: "Active" },
  { value: "inactive", label: "No access" },
  { value: "all", label: "All" },
] as const;

/** Settings → User access, laid out like KOVA's Accounts: views on the left, the open one on the right. */
function UserAccess() {
  const { profile } = useAuth();
  const [params] = useSearchParams();
  // ?q= (a search) and ?open= (a notification's account) open All accounts with every status.
  const highlight = params.get("open");
  const fromLink = Boolean(params.get("q") || highlight);
  const [selected, setSelected] = useState("all");
  const [search, setSearch] = useState(() => params.get("q") ?? "");
  const [status, setStatus] = useState<AccessStatus>(fromLink ? "all" : "active");
  const [searchAll, setSearchAll] = useState("");
  /** A view is open on its own (phones show the rail or the view). */
  const [open, setOpen] = useState(fromLink);
  const [seenHighlight, setSeenHighlight] = useState(highlight);
  const [notice, setNotice] = useState<string | null>(null);
  const [inviteNotice, setInviteNotice] = useState<{ tone: "success" | "warning" | "error"; text: string } | null>(null);
  const [inviting, setInviting] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [resetFor, setResetFor] = useState<Account | null>(null);
  const { data: screen, error, loading, reload } = useScreenData(loadScreen, []);
  const accounts = screen?.accounts ?? [];
  const invites = screen?.invites ?? [];
  const editing = accounts.find((a) => a.id === editId) ?? null;

  function pick(id: string, query = "") {
    setSelected(id);
    setSearch(query);
    setStatus(query ? "all" : "active");
    setSearchAll("");
    setOpen(true);
  }
  // A notification link opened while already on this page.
  if (highlight !== seenHighlight) {
    setSeenHighlight(highlight);
    if (highlight) { setSelected("all"); setSearch(""); setStatus("all"); setSearchAll(""); setOpen(true); }
  }

  const afterInvite = async (tone: "success" | "warning" | "error", text: string) => {
    setNotice(null);
    setInviteNotice({ tone, text });
    await reload();
  };

  useEffect(() => {
    if (highlight && screen) document.getElementById(`acct-${highlight}`)?.scrollIntoView({ block: "center" });
  }, [highlight, screen]);

  const username = (a: Account) => accountLabel(a.email);
  const term = search.trim().toLowerCase();
  const allTerm = searchAll.trim().toLowerCase();
  const isInvites = selected === INVITES_VIEW.id;
  const view = ACCOUNT_VIEWS.find((v) => v.id === selected) ?? ACCOUNT_VIEWS[0];
  // No access is a status of its own, so it has no status filter.
  const shownStatus = view.id === "no-access" ? "all" : status;
  const inView = accounts.filter(view.test);
  const shown = inView.filter((a) => (shownStatus === "all" || (shownStatus === "active") === a.active)
    && matchesSearch(term, a.display_name, username(a), a.contact_email));
  const shownInvites = invites.filter((i) => matchesSearch(term, i.email));
  const expired = invites.filter((i) => inviteExpired(i)).length;
  const active = accounts.filter((a) => a.active).length;
  const rail: RailItem[] = [
    // A view counts the accounts with access; No access counts those without.
    ...ACCOUNT_VIEWS.map((v) => ({
      id: v.id, section: v.section, label: v.label,
      count: accounts.filter((a) => (v.id === "no-access" || a.active) && v.test(a)).length,
    })),
    { ...INVITES_VIEW, count: invites.length, warn: expired > 0, note: expired ? `${expired} expired` : undefined },
  ];
  const loadingLine = !screen && loading && <p className="k-helper" role="status" style={{ padding: 24, margin: 0 }}>Loading…</p>;

  return (
    <div className="settings-shell">
      <SettingsHeader
        action={<button type="button" className="k-btn k-btn-primary" onClick={() => setInviting(true)}><MailPlus size={18} aria-hidden="true" />Invite people</button>} />
      {(inviteNotice || notice || error) && (
        <div className="k-stack" style={{ marginBottom: 18 }}>
          {inviteNotice && <Notice tone={inviteNotice.tone} onDismiss={() => setInviteNotice(null)}>{inviteNotice.text}</Notice>}
          {notice && <Notice tone="success" onDismiss={() => setNotice(null)}>{notice}</Notice>}
          {error && <Notice tone="error" action={<button type="button" className="k-btn k-btn-outline" onClick={() => void reload()}>Try again</button>}>{error}</Notice>}
        </div>
      )}
      {expired > 0 && (
        <SetupBanner title={`${expired} invite${expired === 1 ? " has" : "s have"} expired.`}>
          Resend {expired === 1 ? "it" : "them"} under Pending invites.
        </SetupBanner>
      )}
      <ListLayout label="User access" items={rail} selected={selected} onSelect={(id) => pick(id)}
        search={searchAll} onSearch={setSearchAll} open={open || Boolean(allTerm)}>
        {allTerm ? (
          <SearchResults term={searchAll.trim()} onBack={() => { setSearchAll(""); setOpen(false); }} hits={[
            ...accounts.filter((a) => matchesSearch(allTerm, a.display_name, username(a), a.contact_email)).map((a) => ({
              key: a.id, title: a.display_name || username(a), detail: `${roleLabel[a.role]} · ${a.active ? "Active" : "No access"}`,
              open: () => pick("all", username(a)),
            })),
            ...invites.filter((i) => matchesSearch(allTerm, i.email)).map((i) => ({
              key: i.id, title: i.email, detail: "Pending invite", open: () => pick(INVITES_VIEW.id, i.email),
            })),
          ]} />
        ) : isInvites ? (
          <>
            <PaneHead title={INVITES_VIEW.label} about={INVITES_VIEW.about} onBack={() => setOpen(false)} />
            {invites.length > 0 && <PaneTools search={search} onSearch={setSearch} searchLabel="Search emails" />}
            {loadingLine}
            {screen && (!invites.length ? (
              <EmptyState icon={MailPlus} title="No pending invites">
                Use Invite people at the top to add someone. They choose their own username and password from the emailed link.
              </EmptyState>
            ) : !shownInvites.length ? (
              <EmptyState icon={SearchX} title="Nothing matches">No invites match this search.</EmptyState>
            ) : <InviteTable invites={shownInvites} onChanged={afterInvite} />)}
          </>
        ) : (
          <>
            <PaneHead title={view.label} about={view.about} onBack={() => setOpen(false)} />
            <PaneTools search={search} onSearch={setSearch} searchLabel="Search names, usernames, emails"
              status={view.id === "no-access" ? undefined : status} onStatus={setStatus} statuses={ACCESS_STATUSES} />
            {loadingLine}
            {screen && (!inView.length ? (
              <EmptyState icon={Users} title={view.empty}>Use Invite people at the top to add people.</EmptyState>
            ) : !shown.length ? (
              <EmptyState icon={SearchX} title="Nothing matches"
                action={<button type="button" className="k-btn k-btn-outline" onClick={() => { setSearch(""); setStatus("all"); }}>Clear filters</button>}>
                No accounts here match this search and status.
              </EmptyState>
            ) : (
              <div className="k-table-wrap">
                <table className="k-table k-table-compact">
                  <thead><tr><th scope="col">Name</th><th scope="col">Role</th><th scope="col">Access</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
                  <tbody>
                    {shown.map((a) => {
                      const self = a.id === profile?.id;
                      const tags = accessTags(a);
                      return (
                        <tr key={a.id} id={`acct-${a.id}`} style={a.id === highlight ? { background: "var(--accent)" } : undefined}>
                          <td data-label="Name">
                            <span><strong>{a.display_name || "No name"}</strong>{self && " (you)"}
                              <span className="k-cell-sub" style={{ overflowWrap: "anywhere" }}>{username(a)}{a.contact_email && ` · ${a.contact_email}`}</span></span>
                          </td>
                          <td data-label="Role">{roleLabel[a.role]}</td>
                          <td data-label="Access">
                            {tags.length ? <span className="k-settings-tags">{tags.map((t) => <span key={t} className="k-settings-tag">{t}</span>)}</span> : "—"}
                          </td>
                          <td data-label="Status"><StatusPill status={a.active ? "Active" : "No access"} tone={a.active ? "active" : "pending"} /></td>
                          <td data-label="Actions" style={{ textAlign: "right" }}>
                            <button type="button" className="k-btn k-btn-outline" aria-label={`Edit ${a.display_name || username(a)}`}
                              onClick={() => setEditId(a.id)}>Edit</button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ))}
            {screen && (
              <div className="k-panel-footer k-settings-foot">
                <span>{active} active · {accounts.length - active} without access</span>
                <span>Accounts are never deleted. To stop someone, turn off their access in Edit.</span>
              </div>
            )}
          </>
        )}
      </ListLayout>
      <EditAccountDialog account={editing} self={Boolean(editing && editing.id === profile?.id)} onClose={() => setEditId(null)}
        onSetPassword={(a) => { setEditId(null); setResetFor(a); }}
        onSaved={async (message) => { setNotice(message); await reload(); }} />
      <SetPasswordDialog account={resetFor} onClose={() => setResetFor(null)}
        onDone={(message) => setNotice(message)} />
      <InviteDialog open={inviting} onOpenChange={setInviting}
        onSent={async (tone, text) => { await afterInvite(tone, text); if (tone !== "error") pick(INVITES_VIEW.id); }} />
    </div>
  );
}

/** One form per account, like KOVA's Edit account: nothing is saved until Save. */
function EditAccountDialog({ account, self, onClose, onSetPassword, onSaved }: {
  account: Account | null; self: boolean; onClose: () => void;
  onSetPassword: (account: Account) => void; onSaved: (message: string) => Promise<void>;
}) {
  const [forId, setForId] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [role, setRoleValue] = useState<Role>("viewer");
  const [contribute, setContributeValue] = useState(false);
  const [active, setActiveValue] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (account && forId !== account.id) {
    setForId(account.id);
    setEmail(account.contact_email ?? "");
    setRoleValue(account.role);
    setContributeValue(account.can_contribute);
    setActiveValue(account.active);
    setError(null);
  }
  if (!account && forId !== null) setForId(null);

  const who = account ? account.display_name || accountLabel(account.email) : "";
  const v = email.trim().toLowerCase();
  const problem = v && !/^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[a-z]{2,}$/.test(v) ? "Enter a valid email address." : null;
  const takes = canTakeContribute(role);
  const changes = account ? {
    email: v !== (account.contact_email ?? ""),
    role: role !== account.role,
    contribute: takes && contribute !== account.can_contribute,
    active: active !== account.active,
  } : null;
  const dirty = Boolean(changes && Object.values(changes).some(Boolean));
  const close = () => { if (!busy) onClose(); };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!account || !changes || !dirty || problem || busy) return;
    setBusy(true);
    setError(null);
    const done: string[] = [];
    try {
      if (changes.email) {
        await setContactEmail(account.id, v || null);
        done.push(v ? `${who} can now reset a forgotten password with an email to ${v}.` : `Removed the email for ${who}.`);
      }
      if (changes.role) {
        await setRole(account.id, role);
        done.push(`${who} is now ${roleLabel[role]}.`);
      }
      if (changes.contribute) {
        await setContribute(account.id, contribute);
        done.push(contribute ? `${who} can now add and edit workers too.` : `${who} can no longer edit workers.`);
      }
      if (changes.active) {
        await setActive(account.id, active);
        done.push(active ? `${who} now has access as ${roleLabel[role]}.` : `${who} can no longer see or change records.`);
      }
      setBusy(false);
      onClose();
      await onSaved(done.join(" "));
    } catch (err) {
      setError(friendlyError(err));
      setBusy(false);
      // Show what did save; the form re-reads the rest from the fresh list.
      if (done.length) await onSaved(done.join(" "));
    }
  };

  return (
    <InfoDialog open={Boolean(account)} onOpenChange={(o) => { if (!o) close(); }} title={`Edit ${who}`}
      description={account ? `Username: ${accountLabel(account.email)} · added ${formatDate(new Date(account.created_at))}` : undefined}>
      <form className="k-stack" onSubmit={(e) => void save(e)} noValidate>
        {error && <Notice tone="error">{error}</Notice>}
        <div className="k-field">
          <label className="k-label" htmlFor="ea-email">Email</label>
          <input id="ea-email" className="k-input" type="email" value={email} autoComplete="off" spellCheck={false} maxLength={200}
            onChange={(e) => setEmail(e.target.value)} />
          <p className="k-helper" style={{ margin: 0 }}>Only for password reset links. Their sign-in stays their username.</p>
          {problem && <p className="k-field-error" role="alert" style={{ margin: 0 }}>{problem}</p>}
        </div>
        <div className="k-grid">
          <div className="k-field">
            <label className="k-label" htmlFor="ea-role">Role</label>
            <select id="ea-role" className="k-select" value={role} disabled={self || busy} onChange={(e) => setRoleValue(e.target.value as Role)}>
              {roles.map((r) => <option key={r} value={r}>{roleLabel[r]}</option>)}
            </select>
          </div>
          <div className="k-field">
            <label className="k-label" htmlFor="ea-access">Access</label>
            <select id="ea-access" className="k-select" value={active ? "active" : "off"} disabled={self || busy}
              onChange={(e) => setActiveValue(e.target.value === "active")}>
              <option value="active">Active</option>
              <option value="off">{account?.active ? "Suspended" : "No access"}</option>
            </select>
          </div>
        </div>
        {self && <p className="k-helper" style={{ margin: 0 }}>You can’t change your own role or access. Ask another Admin.</p>}
        {takes && !self && (
          <label className="k-check"><input type="checkbox" checked={contribute} disabled={busy} onChange={(e) => setContributeValue(e.target.checked)} />Can also edit workers</label>
        )}
        {account?.active && !active && (
          <Notice tone="warning">They lose access as soon as you save, even if they’re signed in now. Their past actions stay in the history.</Notice>
        )}
        <div className="k-form-actions" style={{ marginTop: 0 }}>
          {!self && account && (
            <button type="button" className="k-btn k-btn-outline" style={{ marginRight: "auto" }} disabled={busy}
              onClick={() => onSetPassword(account)}>Set password</button>
          )}
          <button type="button" className="k-btn k-btn-outline" disabled={busy} onClick={close}>Go back</button>
          <button type="submit" className="k-btn k-btn-primary" disabled={!dirty || Boolean(problem) || busy}>{busy ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </InfoDialog>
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

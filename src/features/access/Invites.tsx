import { useState, type FormEvent } from "react";
import { MailPlus } from "lucide-react";
import { Panel } from "@/components/kova/Panel";
import { Notice } from "@/components/kova/Notice";
import { StatusPill } from "@/components/kova/StatusPill";
import { ConfirmDialog, InfoDialog } from "@/components/kova/Dialogs";
import { friendlyError, must } from "@/lib/errors";
import { INVITE_DAYS, MAX_INVITES, parseEmailList } from "@/lib/invites";
import { canTakeContribute, roleLabel, type Role } from "@/lib/roles";
import { supabase } from "@/lib/supabase";
import { formatDateTime } from "@/lib/time";

export interface Invite {
  id: string;
  email: string;
  role: Role;
  can_contribute: boolean;
  sent_at: string;
  expires_at: string;
}

interface SendResult {
  sent: string[];
  skipped: { email: string; reason: string }[];
  invalid: string[];
  failed: string[];
}

/** Open invites (not accepted, not cancelled), newest first. Admins only, by RLS. */
export async function listInvites(): Promise<Invite[]> {
  if (!supabase) throw new Error("Supabase is not configured");
  return must(await supabase.from("account_invites").select("id, email, role, can_contribute, sent_at, expires_at")
    .is("accepted_at", null).is("cancelled_at", null).order("sent_at", { ascending: false }).limit(500)) as Invite[];
}

/** Calls an Edge Function and turns its JSON error into a readable message. */
export async function callFunction<T>(name: string, body: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error("Supabase is not configured");
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (!error) return data as T;
  const res = (error as { context?: Response }).context;
  let message = "";
  try { message = res ? ((await res.json()) as { error?: string }).error ?? "" : ""; } catch { /* not JSON */ }
  throw new Error(message || friendlyError(error));
}

const roleChoices: { value: Role; text: string }[] = [
  { value: "viewer", text: "Viewer — can look, not change" },
  { value: "contributor", text: "Contributor — adds and updates workers" },
  { value: "owner", text: "Project owner — requests workers for their projects" },
  { value: "deployer", text: "Deployer — assigns workers to their projects" },
  { value: "admin", text: "Admin — everything, including accounts" },
];

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** One line for the result notice, e.g. "Invited 2 people. Skipped a@x.com (already invited)." */
function summary(r: SendResult): { tone: "success" | "warning" | "error"; text: string } {
  const parts: string[] = [];
  if (r.sent.length) parts.push(`Sent ${plural(r.sent.length, "invite")}: ${r.sent.join(", ")}.`);
  if (r.skipped.length) parts.push(`Skipped ${r.skipped.map((s) => `${s.email} (${s.reason})`).join(", ")}.`);
  if (r.invalid.length) parts.push(`Not email addresses: ${r.invalid.join(", ")}.`);
  if (r.failed.length) parts.push(`Couldn’t email ${r.failed.join(", ")}. Check the address, or try again later.`);
  const tone = r.failed.length && !r.sent.length ? "error" : r.failed.length || r.skipped.length || r.invalid.length ? "warning" : "success";
  return { tone, text: parts.join(" ") || "Nothing was sent." };
}

export function InviteDialog({ open, onOpenChange, onSent }: {
  open: boolean; onOpenChange: (o: boolean) => void; onSent: (tone: "success" | "warning" | "error", message: string) => Promise<void>;
}) {
  const [emails, setEmails] = useState("");
  const [role, setRole] = useState<Role>("viewer");
  const [contribute, setContribute] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { valid, invalid } = parseEmailList(emails);
  const problem = invalid.length ? `${invalid.slice(0, 3).join(", ")}${invalid.length > 3 ? "…" : ""} ${invalid.length === 1 ? "isn’t an email address" : "aren’t email addresses"}.`
    : valid.length > MAX_INVITES ? `Invite at most ${MAX_INVITES} people at a time.` : null;
  const ready = valid.length > 0 && !problem;

  const reset = () => { setEmails(""); setRole("viewer"); setContribute(false); setError(null); };
  const close = () => { if (!busy) { onOpenChange(false); reset(); } };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await callFunction<SendResult>("invites", {
        action: "send", emails: valid.join(","), role, canContribute: canTakeContribute(role) && contribute,
      });
      const s = summary(r);
      await onSent(s.tone, s.text);
      onOpenChange(false);
      reset();
    } catch (err) {
      setError(err instanceof Error ? err.message : friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <InfoDialog open={open} onOpenChange={(o) => { if (!o) close(); }} title="Invite people"
      description={`Each person gets an email with a link to set up their own username and password. The link works for ${INVITE_DAYS} days.`}>
      <form className="k-stack" onSubmit={(e) => void submit(e)} noValidate>
        {error && <Notice tone="error">{error}</Notice>}
        <div className="k-field">
          <label className="k-label" htmlFor="inv-emails">Email addresses</label>
          <textarea id="inv-emails" className="k-textarea" rows={4} value={emails} autoComplete="off" spellCheck={false}
            placeholder={"maria.cruz@gmail.com\njose.reyes@gmail.com"} aria-describedby="inv-emails-help"
            onChange={(e) => setEmails(e.target.value)} />
          <p id="inv-emails-help" className="k-helper" style={{ margin: 0 }}>
            One per line, or separated by commas. Everyone here gets the same role.
            {valid.length > 0 && ` ${plural(valid.length, "address", "addresses")}.`}
          </p>
        </div>
        <div className="k-field">
          <label className="k-label" htmlFor="inv-role">Role</label>
          <select id="inv-role" className="k-select" value={role} onChange={(e) => setRole(e.target.value as Role)}>
            {roleChoices.map((r) => <option key={r.value} value={r.value}>{r.text}</option>)}
          </select>
        </div>
        {canTakeContribute(role) && (
          <label className="k-check"><input type="checkbox" checked={contribute} onChange={(e) => setContribute(e.target.checked)} />Can also edit workers</label>
        )}
        {problem && <p className="k-field-error" role="alert" style={{ margin: 0 }}>{problem}</p>}
        <div className="k-form-actions" style={{ marginTop: 0 }}>
          <button type="button" className="k-btn k-btn-outline" disabled={busy} onClick={close}>Cancel</button>
          <button type="submit" className="k-btn k-btn-primary" disabled={!ready || busy}>
            {busy ? "Sending…" : valid.length > 1 ? `Send ${valid.length} invites` : "Send invite"}
          </button>
        </div>
      </form>
    </InfoDialog>
  );
}

/** Invites nobody has used yet, with Resend (a new link) and Cancel. */
export function PendingInvites({ invites, onChanged }: {
  invites: Invite[]; onChanged: (tone: "success" | "error", message: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [cancel, setCancel] = useState<Invite | null>(null);
  if (!invites.length) return null;
  const now = Date.now();

  const resend = async (i: Invite) => {
    setBusy(i.id);
    try {
      await callFunction("invites", { action: "resend", id: i.id });
      await onChanged("success", `Sent a new invite to ${i.email}. The earlier link no longer works.`);
    } catch (err) {
      await onChanged("error", `${i.email}: ${err instanceof Error ? err.message : friendlyError(err)}`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div style={{ marginBottom: 20 }}>
      <Panel icon={MailPlus} title="Waiting to join" count={invites.length} padded={false}>
        <div className="k-table-wrap">
          <table className="k-table">
            <thead><tr><th scope="col">Email</th><th scope="col">Role</th><th scope="col">Invite</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {invites.map((i) => {
                const expired = new Date(i.expires_at).getTime() <= now;
                return (
                  <tr key={i.id}>
                    <td data-label="Email"><strong style={{ overflowWrap: "anywhere" }}>{i.email}</strong></td>
                    <td data-label="Role">
                      <span>{roleLabel[i.role]}{canTakeContribute(i.role) && i.can_contribute && <span className="k-cell-sub">Can also edit workers</span>}</span>
                    </td>
                    <td data-label="Invite">
                      <span style={{ display: "grid", gap: 4, justifyItems: "start" }}>
                        <StatusPill status={expired ? "Link expired" : "Sent"} tone={expired ? "warning" : "info"} />
                        <span className="k-cell-sub">{formatDateTime(i.sent_at)}</span>
                      </span>
                    </td>
                    <td data-label="Actions">
                      <span className="k-toolbar-row" style={{ justifyContent: "flex-end" }}>
                        <button type="button" className="k-btn k-btn-outline" disabled={busy === i.id}
                          aria-label={`Resend invite to ${i.email}`} onClick={() => void resend(i)}>{busy === i.id ? "Sending…" : "Resend"}</button>
                        <button type="button" className="k-btn k-btn-danger-outline" disabled={busy === i.id}
                          aria-label={`Cancel invite to ${i.email}`} onClick={() => setCancel(i)}>Cancel invite</button>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>
      <ConfirmDialog open={Boolean(cancel)} onOpenChange={(o) => !o && setCancel(null)}
        title={`Cancel the invite to ${cancel?.email ?? ""}?`} cancelLabel="Keep invite" confirmLabel="Cancel invite"
        busyLabel="Cancelling…" danger
        onConfirm={async () => {
          if (!cancel) return;
          await callFunction("invites", { action: "cancel", id: cancel.id });
          await onChanged("success", `Cancelled the invite to ${cancel.email}. Its link no longer works.`);
        }}>
        The link in their email stops working. You can invite them again later.
      </ConfirmDialog>
    </div>
  );
}

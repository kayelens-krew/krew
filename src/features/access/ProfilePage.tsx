import { useState, type FormEvent } from "react";
import { UserRound, KeyRound } from "lucide-react";
import { PageHeader } from "@/components/kova/PageHeader";
import { Panel } from "@/components/kova/Panel";
import { Notice } from "@/components/kova/Notice";
import { useAuth, useRealRole } from "@/lib/auth";
import { friendlyError, must } from "@/lib/errors";
import { roleLabel, type Role } from "@/lib/roles";
import { accountLabel } from "@/lib/accounts";
import { supabase } from "@/lib/supabase";

export function ProfilePage() {
  const { profile, reloadProfile, previewRole, setPreviewRole } = useAuth();
  const realRole = useRealRole();
  const [name, setName] = useState(profile?.display_name ?? "");
  const [savingName, setSavingName] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [savingPw, setSavingPw] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const saveName = async (e: FormEvent) => {
    e.preventDefault();
    if (!profile || !name.trim() || savingName) return;
    setSavingName(true);
    setError(null);
    try {
      must(await supabase!.from("profiles").update({ display_name: name.trim() }).eq("id", profile.id));
      await reloadProfile();
      setNotice("Your name was updated.");
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSavingName(false);
    }
  };

  const pwProblem = password && password.length < 8 ? "Use at least 8 characters." : confirm && password !== confirm ? "The passwords don’t match." : null;
  const savePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!password || pwProblem || savingPw) return;
    setSavingPw(true);
    setError(null);
    try {
      const { error: err } = await supabase!.auth.updateUser({ password });
      if (err) throw err;
      // Other phones or computers still signed in with the old password are signed out.
      const { error: othersError } = await supabase!.auth.signOut({ scope: "others" });
      setPassword("");
      setConfirm("");
      setNotice(othersError
        ? "Your password was changed."
        : "Your password was changed. Any other device signed in to your account was signed out.");
    } catch (err) {
      const m = (err as { message?: string }).message ?? "";
      setError(/different from the old|same password/i.test(m) ? "Choose a password different from your current one."
        : /weak|at least/i.test(m) ? "That password is too weak. Use at least 8 characters." : friendlyError(err));
    } finally {
      setSavingPw(false);
    }
  };

  if (!profile) return null;
  return (
    <div className="settings-shell">
      <PageHeader eyebrow="Account" title="Your profile" description={`Signed in as ${accountLabel(profile.email)}`} back="/" />
      <div className="k-stack" style={{ marginBottom: 20 }}>
        {notice && <Notice tone="success" onDismiss={() => setNotice(null)}>{notice}</Notice>}
        {error && <Notice tone="error">{error}</Notice>}
      </div>
      <div className="k-detail-grid">
        <div className="k-col">
          <Panel icon={UserRound} title="Details">
            <form className="k-stack" onSubmit={(e) => void saveName(e)}>
              <div className="k-field" style={{ maxWidth: 420 }}>
                <label className="k-label" htmlFor="pf-name">Display name</label>
                <input id="pf-name" className="k-input" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
              </div>
              <p className="k-helper" style={{ margin: 0 }}>Role: {roleLabel[realRole]}. Only another Admin can change roles.</p>
              <div><button type="submit" className="k-btn k-btn-primary" disabled={!name.trim() || name.trim() === profile.display_name || savingName}>{savingName ? "Saving…" : "Save name"}</button></div>
            </form>
          </Panel>
          <Panel icon={KeyRound} title="Password">
            <form className="k-stack" onSubmit={(e) => void savePassword(e)}>
              <div className="k-grid">
                <div className="k-field">
                  <label className="k-label" htmlFor="pf-pw">New password</label>
                  <input id="pf-pw" className="k-input" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
                </div>
                <div className="k-field">
                  <label className="k-label" htmlFor="pf-pw2">Repeat new password</label>
                  <input id="pf-pw2" className="k-input" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
                </div>
              </div>
              {pwProblem && <p className="k-field-error" style={{ margin: 0 }}>{pwProblem}</p>}
              <p className="k-helper" style={{ margin: 0 }}>Forgot your password? Use “Forgot your password?” on the sign-in page if your account has an email, or ask an Admin to set a new one in User access.</p>
              <div><button type="submit" className="k-btn k-btn-primary" disabled={!password || !confirm || Boolean(pwProblem) || savingPw}>{savingPw ? "Saving…" : "Change password"}</button></div>
            </form>
          </Panel>
        </div>
        {realRole === "admin" && (
          <div className="k-col">
            <Panel title="View as">
              <div className="k-stack">
                <p className="k-helper" style={{ margin: 0 }}>See the app as another role would. Your access doesn’t change and everything you do is still recorded as you.</p>
                <div className="k-field">
                  <label className="k-label" htmlFor="pf-viewas">Show screens as</label>
                  <select id="pf-viewas" className="k-select" value={previewRole ?? "admin"} onChange={(e) => setPreviewRole(e.target.value === "admin" ? null : e.target.value as Role)}>
                    <option value="admin">Admin (you)</option>
                    <option value="contributor">Contributor</option>
                    <option value="owner">Project owner</option>
                    <option value="deployer">Deployer</option>
                    <option value="viewer">Viewer</option>
                  </select>
                </div>
              </div>
            </Panel>
          </div>
        )}
      </div>
    </div>
  );
}

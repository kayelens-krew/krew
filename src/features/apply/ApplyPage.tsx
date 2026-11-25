import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useParams } from "react-router-dom";
import { CircleCheck, MapPin } from "lucide-react";
import { Notice } from "@/components/kova/Notice";
import { FormSection } from "@/components/kova/Steps";
import { ProvinceCityFields } from "@/components/ProvinceCityFields";
import { Brand } from "@/features/auth/shared";
import { friendlyError } from "@/lib/errors";
import { formatDay } from "@/lib/time";
import { emptyAnswers, getApplyInfo, submitApplication, type ApplyAnswers, type ApplyInfo } from "./api";

/**
 * The public application form behind an apply link (/apply/:token). No account needed;
 * it only ever creates a New application for staff to review. Labels are in Filipino
 * with English below, for workers who read either.
 */
export function ApplyPage() {
  const { token = "" } = useParams();
  const [info, setInfo] = useState<ApplyInfo | null>(null);
  const [closed, setClosed] = useState<string | null>(null);
  const [a, setA] = useState<ApplyAnswers>(emptyAnswers);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<null | { already: boolean }>(null);

  useEffect(() => {
    let live = true;
    getApplyInfo(token)
      .then((i) => { if (live) setInfo(i); })
      .catch((e) => { if (live) setClosed(friendlyError(e)); });
    return () => { live = false; };
  }, [token]);

  const set = <K extends keyof ApplyAnswers>(k: K, v: ApplyAnswers[K]) => setA((d) => ({ ...d, [k]: v }));
  const digits = a.phone.replace(/\D/g, "");
  const missing = {
    name: a.full_name.trim().length < 2,
    phone: digits.length < 10 || digits.length > 13,
    skills: a.skill_ids.length === 0,
  };
  const ok = !missing.name && !missing.phone && !missing.skills;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!ok || busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await submitApplication(token, a);
      setDone({ already: Boolean(r.already) });
      window.scrollTo({ top: 0 });
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  const shell = (body: ReactNode) => (
    <main className="signin-shell">
      <div className="k-signin-card k-apply-card">
        <Brand />
        {body}
      </div>
    </main>
  );

  if (closed) {
    return shell(<>
      <h1 className="k-signin-title">Sarado na ang link na ito<span className="title-dot" aria-hidden="true">.</span></h1>
      <p className="k-helper">This link is closed. Ask whoever shared it for a new one.</p>
    </>);
  }
  if (!info) return shell(<p className="k-helper" role="status">Loading…</p>);
  if (done) {
    return shell(<>
      <CircleCheck size={40} className="k-apply-done-icon" aria-hidden="true" />
      <h1 className="k-signin-title">Salamat, {a.full_name.trim().split(" ")[0]}<span className="title-dot" aria-hidden="true">!</span></h1>
      <p className="k-body" style={{ margin: "12px 0 0" }}>
        {done.already
          ? "Natanggap na namin ang application mo kanina. Hindi na kailangang magpadala ulit."
          : "Natanggap na namin ang application mo. Tatawagan o ite-text ka namin sa numerong ibinigay mo kapag may trabahong bagay sa iyo."}
      </p>
      <p className="k-helper" style={{ margin: "8px 0 0" }}>
        {done.already ? "We already have your application from today." : "We’ve received your application. We’ll call or text you when there’s work that fits."}
      </p>
    </>);
  }

  const needed = new Set(info.needed);
  const skills = [...info.skills].sort((x, y) => Number(needed.has(y.id)) - Number(needed.has(x.id)));
  const p = info.project;

  return (
    <main className="signin-shell">
      <form className="k-signin-card k-apply-card" onSubmit={(e) => void submit(e)} noValidate>
        <Brand />
        <h1 className="k-signin-title">Mag-apply sa Kayelen’s Construction<span className="title-dot" aria-hidden="true">.</span></h1>
        <p className="k-helper" style={{ margin: "8px 0 0" }}>Apply for construction work. It takes about 2 minutes. No account needed.</p>
        {p && (
          <div className="k-apply-project">
            <strong>{p.name}</strong>
            <span>
              {[p.city, p.province].filter(Boolean).length > 0 && <><MapPin size={14} aria-hidden="true" />{[p.city, p.province].filter(Boolean).join(", ")}</>}
              {p.start_date && <> · Simula / Starts {formatDay(p.start_date)}</>}
            </span>
          </div>
        )}

        <div className="k-stack" style={{ marginTop: 24 }}>
          <FormSection n={1} title="Tungkol sa iyo" hint="About you. Kailangan ang pangalan at mobile number.">
            <div className="k-field">
              <label className="k-label" htmlFor="ap-name">Buong pangalan <span className="k-apply-en">Full name</span></label>
              <input id="ap-name" className="k-input" value={a.full_name} maxLength={160} autoComplete="name"
                aria-invalid={tried && missing.name} onChange={(e) => set("full_name", e.target.value)} />
              {tried && missing.name && <span className="k-field-error">Ilagay ang buong pangalan mo. Enter your full name.</span>}
            </div>
            <div className="k-field">
              <label className="k-label" htmlFor="ap-phone">Mobile number</label>
              <input id="ap-phone" className="k-input" type="tel" inputMode="tel" value={a.phone} maxLength={40} autoComplete="tel"
                placeholder="0917 123 4567" aria-invalid={tried && missing.phone} onChange={(e) => set("phone", e.target.value)} />
              {tried && missing.phone && <span className="k-field-error">Ilagay ang numerong matatawagan. Enter a number we can call.</span>}
            </div>
            <div className="k-field">
              <label className="k-label" htmlFor="ap-email">Email <span className="k-apply-en">(optional / hindi kailangan)</span></label>
              <input id="ap-email" className="k-input" type="email" value={a.email} maxLength={254} autoComplete="email" onChange={(e) => set("email", e.target.value)} />
            </div>
          </FormSection>

          <FormSection n={2} title="Saan ka nakatira?" hint="Where do you live? Piliin muna ang province.">
            <ProvinceCityFields province={a.province} city={a.city} onChange={(pl) => setA((d) => ({ ...d, ...pl }))}
              provinceId="ap-province" cityId="ap-city" cityLabel="City o bayan" layoutClassName="k-stack" />
          </FormSection>

          <FormSection n={3} title="Anong trabaho ang alam mo?" hint="Your skills. Pindutin lahat ng alam mo (kahit isa).">
            <div className="k-skill-pick" role="group" aria-label="Skills" aria-invalid={tried && missing.skills}>
              {skills.map((s) => (
                <button key={s.id} type="button" className="k-skill-chip" aria-pressed={a.skill_ids.includes(s.id)}
                  onClick={() => set("skill_ids", a.skill_ids.includes(s.id) ? a.skill_ids.filter((x) => x !== s.id) : [...a.skill_ids, s.id])}>
                  {s.label}{needed.has(s.id) && <span className="k-apply-needed"> · kailangan ngayon</span>}
                </button>
              ))}
            </div>
            {tried && missing.skills && <span className="k-field-error">Pumili ng kahit isang skill. Choose at least one skill.</span>}
            <div className="k-field">
              <label className="k-label" htmlFor="ap-exp">Ilang taon ka nang nagtatrabaho? <span className="k-apply-en">Years of experience</span></label>
              <input id="ap-exp" className="k-input" style={{ maxWidth: 140 }} type="number" inputMode="decimal" min={0} max={70} step={0.5}
                value={a.experience_years} onChange={(e) => set("experience_years", e.target.value)} />
            </div>
          </FormSection>

          <FormSection n={4} title="Kailan ka puwedeng magsimula?" hint="When can you start? Iwanang blangko kung puwede na ngayon.">
            <div className="k-field">
              <label className="k-label" htmlFor="ap-from">Puwedeng magsimula sa <span className="k-apply-en">Can start on</span></label>
              <input id="ap-from" className="k-input" style={{ maxWidth: 220 }} type="date" value={a.available_from} onChange={(e) => set("available_from", e.target.value)} />
            </div>
            <label className="k-check">
              <input type="checkbox" checked={a.willing_to_travel} onChange={(e) => set("willing_to_travel", e.target.checked)} />
              <span>Puwede akong magtrabaho sa ibang lugar <span className="k-apply-en">I can work in other places</span></span>
            </label>
            <div className="k-field">
              <label className="k-label" htmlFor="ap-notes">Iba pang gusto mong sabihin <span className="k-apply-en">Anything else? (optional)</span></label>
              <textarea id="ap-notes" className="k-textarea" rows={3} maxLength={1000} value={a.notes}
                placeholder="hal. dating proyekto, TESDA NC II, may sariling gamit" onChange={(e) => set("notes", e.target.value)} />
            </div>
          </FormSection>

          {/* Hidden from people; bots fill it in. */}
          <div className="k-apply-trap" aria-hidden="true">
            <label htmlFor="ap-website">Website</label>
            <input id="ap-website" tabIndex={-1} autoComplete="off" value={a.website} onChange={(e) => set("website", e.target.value)} />
          </div>

          <p className="k-helper" style={{ margin: 0 }}>
            Ang mga detalye mo ay makikita lang ng staff ng Kayelen’s Construction para makontak ka tungkol sa trabaho.
            {" "}Only Kayelen’s Construction staff see your details, to contact you about work.
          </p>
          {error && <Notice tone="error">{error}</Notice>}
          <button type="submit" className="k-btn k-btn-primary k-btn-block k-signin-submit" disabled={busy}>
            {busy ? "Ipinapadala… / Sending…" : "Ipadala ang application / Send"}
          </button>
        </div>
      </form>
    </main>
  );
}

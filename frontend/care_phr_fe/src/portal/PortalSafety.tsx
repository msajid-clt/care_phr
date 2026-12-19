// Patient portal: safety notices (contact us about a result, give a sample again), how to prepare for tests and
// operations, signed e-prescriptions, and privacy (DPDP notice, my data, withdraw, close account).
// Backend: patient_alerts.py, preparation.py, esign.py, privacy.py. Styles: the portal's scoped .pp CSS.
import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, ChevronDown, Download, FileSignature, Phone, ShieldCheck, Utensils } from "lucide-react";

import { dmy, hhmm, portalApi, portalDownload } from "../opdApi";

// ---------------------------------------------------------------- privacy notice

export type PrivacyStatus = {
  state: "active" | "needs_notice" | "withdrawn" | "closed"; version: string; accepted_version: string;
  accepted: string | null; language: string; withdrawn: string | null; closed: string | null;
  events: { at: string; what: string }[];
};
type Notice = {
  version: string; language: string; title: string; intro: string; agree: string;
  sections: { heading: string; text: string }[]; languages: { code: string; label: string }[];
  erased_on_close: string[]; kept_on_close: string[]; retention_years: number;
};
type PrivacyResp = { notice: Notice; status: PrivacyStatus };

export function usePrivacy() {
  const [data, setData] = useState<PrivacyResp | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async (lang?: string) => {
    try { setData(await portalApi<PrivacyResp>(`/api/care_quota/portal/privacy/${lang ? `?lang=${lang}` : ""}`)); setError(null); }
    catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const act = async (body: Record<string, unknown>) => {
    const r = await portalApi<PrivacyResp>("/api/care_quota/portal/privacy/", { method: "POST", body: JSON.stringify(body) });
    setData(r);
    return r;
  };
  return { data, error, load, act };
}

function NoticeText({ n }: { n: Notice }) {
  return (
    <div className="pp-stack-s">
      <p className="pp-sm" style={{ margin: 0 }}>{n.intro}</p>
      {n.sections.map((s) => (
        <div key={s.heading}>
          <div className="pp-sm" style={{ fontWeight: 700 }}>{s.heading}</div>
          <p className="pp-sm" style={{ margin: "2px 0 0" }}>{s.text}</p>
        </div>
      ))}
    </div>
  );
}

/** Shown instead of the portal until the current privacy notice is accepted. */
export function PrivacyGate({ p }: { p: ReturnType<typeof usePrivacy> }) {
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!p.data) return <div className="pp-main"><div className="pp-card pp-sm">{p.error ?? "Loading…"}</div></div>;
  const { notice: n, status: s } = p.data;
  const accept = async () => {
    setBusy(true);
    setErr(null);
    try { await p.act({ action: "accept", agree: true, language: n.language }); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <div className="pp-main">
      <section className="pp-card" style={{ maxWidth: 760, margin: "0 auto" }}>
        <div className="pp-between" style={{ alignItems: "center" }}>
          <h1 className="pp-h2" style={{ margin: 0 }}><ShieldCheck size={20} style={{ color: "var(--teal)", verticalAlign: "-3px" }} /> {n.title}</h1>
          <div className="pp-seg" role="group" aria-label="Language">
            {n.languages.map((l) => (
              <button key={l.code} type="button" aria-pressed={n.language === l.code} onClick={() => p.load(l.code)}>{l.label}</button>
            ))}
          </div>
        </div>
        {s.state === "closed" && (
          <div className="pp-subtle pp-sm" style={{ marginTop: 10 }}>You closed your portal account on {dmy(s.closed!)}. Agree below to open a new one.</div>
        )}
        {s.state === "withdrawn" && (
          <div className="pp-subtle pp-sm" style={{ marginTop: 10 }}>You withdrew your consent on {dmy(s.withdrawn!)}. Agree below to use the portal again.</div>
        )}
        {s.state === "needs_notice" && s.accepted && (
          <div className="pp-subtle pp-sm" style={{ marginTop: 10 }}>The privacy notice has changed since you agreed on {dmy(s.accepted)}. Please read it again.</div>
        )}
        <div style={{ marginTop: 12 }}><NoticeText n={n} /></div>
        <label className="pp-row pp-sm" style={{ marginTop: 14, gap: 8, alignItems: "flex-start", flexWrap: "nowrap" }}>
          <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} style={{ marginTop: 3 }} />
          <span>{n.agree}</span>
        </label>
        {err && <p className="pp-sm" style={{ color: "var(--rose)" }}>{err}</p>}
        <div className="pp-row" style={{ marginTop: 12 }}>
          <button type="button" className="pp-btn" disabled={!agree || busy} onClick={accept}>{busy ? "Saving…" : "Agree and continue"}</button>
          <span className="pp-xs pp-muted">Notice version {n.version}. If you do not agree, you can still get care at the hospital; only the portal stays closed.</span>
        </div>
      </section>
    </div>
  );
}

/** "Privacy and my data" card (Reports & consent tab). */
export function PrivacyAndData({ p, patientId, onClosed }: { p: ReturnType<typeof usePrivacy>; patientId?: string; onClosed: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [wOtpSent, setWOtpSent] = useState(false);
  const [wOtp, setWOtp] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  if (!p.data) return null;
  const { notice: n, status: s } = p.data;
  const run = async (what: string, f: () => Promise<unknown>) => {
    setBusy(what);
    setErr(null);
    try { await f(); } catch (e) { setErr((e as Error).message); } finally { setBusy(null); }
  };
  return (
    <section className="pp-card">
      <h3 className="pp-h3"><ShieldCheck size={16} style={{ color: "var(--teal)" }} /> Privacy and my data</h3>
      <p className="pp-sm" style={{ margin: "6px 0 0" }}>
        You agreed to the privacy notice (version {s.accepted_version}) on {s.accepted ? `${dmy(s.accepted)} ${hhmm(s.accepted)}` : "–"}.{" "}
        <button type="button" className="pp-link" onClick={() => setShow(!show)}>{show ? "Hide the notice" : "Read the notice"}</button>
      </p>
      {show && <div className="pp-subtle" style={{ marginTop: 8 }}><NoticeText n={n} /></div>}
      <div className="pp-stack-s" style={{ marginTop: 12 }}>
        <div className="pp-row">
          <button type="button" className="pp-btn-o" disabled={busy === "export"}
            onClick={() => run("export", () => portalDownload("/api/care_quota/portal/privacy/export/", `my-aiims-data-${new Date().toISOString().slice(0, 10)}.json`))}>
            <Download size={14} /> {busy === "export" ? "Preparing…" : "Download my data"}
          </button>
          <span className="pp-xs pp-muted">A file with your details, visits, medicines, reports, bills, messages and choices, for everyone on this mobile number.</span>
        </div>
        <div className="pp-xs pp-muted">To correct your details, ask at the registration desk with your AIIMS card.</div>
        <div className="pp-row">
          <button type="button" className="pp-btn-o" disabled={!!busy}
            onClick={() => { setWithdrawing(!withdrawing); setWOtpSent(false); setWOtp(""); setErr(null); }}>
            Withdraw my consent
          </button>
          <button type="button" className="pp-btn-o" style={{ color: "var(--rose)" }} disabled={!!busy} onClick={() => setClosing(!closing)}>
            Close my portal account
          </button>
        </div>
        {withdrawing && (
          <div className="pp-subtle pp-stack-s" style={{ borderColor: "var(--amber)" }}>
            <div className="pp-sm" style={{ fontWeight: 700 }}>Verify with OTP to withdraw privacy consent</div>
            <div className="pp-xs pp-muted">
              Withdrawing consent closes the portal for this mobile number and stops optional SMS / WhatsApp messages. Your care at the hospital does not change.
            </div>
            <div className="pp-row">
              <button type="button" className="pp-btn-o" disabled={!!busy || !patientId}
                onClick={() => run("otp", async () => {
                  await portalApi("/api/care_quota/portal/message_prefs/otp/", {
                    method: "POST",
                    body: JSON.stringify({ patient: patientId }),
                  });
                  setWOtpSent(true);
                })}>
                {wOtpSent ? "Resend OTP" : "Send OTP"}
              </button>
              {wOtpSent && (
                <>
                  <input className="pp-input" style={{ width: 110 }} inputMode="numeric" maxLength={6} placeholder="OTP"
                    value={wOtp} onChange={(e) => setWOtp(e.target.value.replace(/\D/g, ""))} />
                  <button type="button" className="pp-btn" disabled={!!busy || wOtp.length < 4}
                    onClick={() => run("withdraw", async () => {
                      await p.act({ action: "withdraw", otp: wOtp });
                      setWithdrawing(false);
                      onClosed();
                    })}>
                    {busy === "withdraw" ? "Withdrawing…" : "Confirm withdraw"}
                  </button>
                </>
              )}
            </div>
          </div>
        )}
        {closing && (
          <div className="pp-subtle pp-stack-s" style={{ borderColor: "var(--rose)" }}>
            <div className="pp-sm" style={{ fontWeight: 700 }}>Closing deletes:</div>
            <ul className="pp-sm" style={{ margin: 0, paddingLeft: 18 }}>{n.erased_on_close.map((x) => <li key={x}>{x}</li>)}</ul>
            <div className="pp-sm" style={{ fontWeight: 700 }}>It does not delete:</div>
            <ul className="pp-sm" style={{ margin: 0, paddingLeft: 18 }}>{n.kept_on_close.map((x) => <li key={x}>{x}</li>)}</ul>
            <label className="pp-row pp-sm" style={{ gap: 8, cursor: "pointer" }}>
              <input type="checkbox" checked={confirm === "CLOSE"} onChange={(e) => setConfirm(e.target.checked ? "CLOSE" : "")} />
              I understand and want to close my portal account
            </label>
            <div className="pp-row">
              <button type="button" className="pp-btn" style={{ background: "var(--rose)" }} disabled={confirm !== "CLOSE" || !!busy}
                onClick={() => run("close", async () => { await p.act({ action: "close", confirm: "CLOSE" }); onClosed(); })}>
                {busy === "close" ? "Closing…" : "Confirm close portal account"}
              </button>
              <span className="pp-xs pp-muted">You can open a new account later by signing in again.</span>
            </div>
          </div>
        )}
        {err && <p className="pp-sm" style={{ color: "var(--rose)", margin: 0 }}>{err}</p>}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- notices

export type PatientNotice = {
  id: string; kind: "critical_result" | "recollect"; title: string; text: string; status: string;
  answer: string; answer_text: string; answered: string | null; created: string; contact_phone: string;
  details: { test?: string; reason?: string; where?: string; preparation?: Prep | null };
};
const ANSWERS: { key: string; label: string }[] = [
  { key: "called", label: "I have called the hospital" },
  { key: "coming", label: "I am coming to the hospital" },
  { key: "cannot", label: "I cannot come: please call me" },
];

export function NoticeCards({ notices, onChanged }: { notices: PatientNotice[]; onChanged: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  if (!notices.length) return null;
  const answer = async (n: PatientNotice, a: string) => {
    setBusy(n.id + a);
    setErr(null);
    try {
      await portalApi("/api/care_quota/portal/notice/answer/", { method: "POST", body: JSON.stringify({ notice: n.id, answer: a }) });
      onChanged();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(null); }
  };
  return (
    <div className="pp-stack-s">
      {notices.map((n) => {
        const critical = n.kind === "critical_result";
        const colour = critical ? "var(--rose)" : "var(--amber)";
        return (
          <section key={n.id} className="pp-card-s" role="alert"
            style={{ borderColor: colour, borderWidth: 2, background: critical ? "var(--rose-soft)" : "var(--amber-soft)" }}>
            <div className="pp-row" style={{ gap: 8, color: colour, fontWeight: 700 }}><AlertTriangle size={18} /> {n.title}</div>
            {critical ? (
              <p className="pp-sm" style={{ margin: "6px 0 0" }}>
                One of your recent test results needs your doctor's attention. Please {n.contact_phone ? <>call <a href={`tel:${n.contact_phone.replace(/[^\d+]/g, "")}`}><b>{n.contact_phone}</b></a> or come to the hospital today</> : "contact or come to the hospital today"}.
                {" "}<b>If you feel unwell, go to the Emergency department at once.</b>
              </p>
            ) : (
              <div className="pp-stack-s" style={{ marginTop: 6 }}>
                <p className="pp-sm" style={{ margin: 0 }}>
                  Your sample for <b>{n.details.test}</b> could not be tested ({n.details.reason}). We are sorry. Please come again to give a new sample.
                </p>
                {n.details.where && <p className="pp-sm" style={{ margin: 0 }}><b>Where and when:</b> {n.details.where}</p>}
                {n.details.preparation && <PrepSteps p={n.details.preparation} />}
              </div>
            )}
            <div className="pp-xs pp-muted" style={{ marginTop: 6 }}>Sent {dmy(n.created)} {hhmm(n.created)}</div>
            {critical && (n.answer ? (
              <div className="pp-sm" style={{ marginTop: 8, fontWeight: 600 }}>Your answer: {n.answer_text} ({hhmm(n.answered!)}). The hospital will close this once you have been seen.</div>
            ) : (
              <div className="pp-row" style={{ marginTop: 8 }}>
                {n.contact_phone && <a className="pp-btn" href={`tel:${n.contact_phone.replace(/[^\d+]/g, "")}`}><Phone size={14} /> Call now</a>}
                {ANSWERS.map((a) => (
                  <button key={a.key} type="button" className="pp-btn-o" disabled={!!busy} onClick={() => answer(n, a.key)}>{a.label}</button>
                ))}
              </div>
            ))}
            {!critical && n.answer && (
              <div className="pp-sm" style={{ marginTop: 8, fontWeight: 600 }}>Your answer: {n.answer === "coming" ? "I will come for the sample" : n.answer_text} ({hhmm(n.answered!)}).</div>
            )}
            {!critical && !n.answer && (
              <div className="pp-row" style={{ marginTop: 8 }}>
                <button type="button" className="pp-btn-o" disabled={!!busy} onClick={() => answer(n, "coming")}>I will come for the sample</button>
                <button type="button" className="pp-btn-o" disabled={!!busy} onClick={() => answer(n, "cannot")}>I cannot come: please call me</button>
              </div>
            )}
          </section>
        );
      })}
      {err && <p className="pp-sm" style={{ color: "var(--rose)" }}>{err}</p>}
    </div>
  );
}

// ---------------------------------------------------------------- preparation

export type Prep = { title: string; test: string; fasting_hours: number | null; steps: string[]; source: string; order?: string; admission?: string };

export function PrepSteps({ p, open = true }: { p: Prep; open?: boolean }) {
  return (
    <details open={open} className="pp-subtle pp-prep" style={{ marginTop: 6 }}>
      <summary className="pp-sm" style={{ cursor: "pointer", fontWeight: 700, color: "var(--teal-ink)", display: "flex",
        alignItems: "center", gap: 6, listStyle: "none" }}>
        <Utensils size={14} style={{ flex: "none" }} />
        <span style={{ flex: 1 }}>How to prepare{p.fasting_hours ? `: no food for ${p.fasting_hours} hours before` : ""}</span>
        <ChevronDown size={16} className="pp-prep-chev" style={{ flex: "none" }} />
      </summary>
      <ol className="pp-sm" style={{ margin: "6px 0 0", paddingLeft: 20, listStyle: "decimal" }}>{p.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
      {p.source.includes("library") && (
        <div className="pp-xs pp-muted" style={{ marginTop: 4 }}>General hospital advice. If your doctor told you something different, follow your doctor.</div>
      )}
    </details>
  );
}

// ---------------------------------------------------------------- signed e-prescriptions

type SignedDoc = {
  id: string; signed: string; doctor: string; registration: string; test: boolean; date: string; mode: string;
  medicines: number; revoked: string | null; revoked_reason: string; verify_url: string;
};

export function EPrescriptions({ patientId }: { patientId: string }) {
  const [docs, setDocs] = useState<SignedDoc[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    portalApi<{ documents: SignedDoc[] }>(`/api/care_quota/portal/esign/?patient=${patientId}`)
      .then((r) => setDocs(r.documents), (e) => setErr((e as Error).message));
  }, [patientId]);
  if (err) return <p className="pp-sm" style={{ color: "var(--rose)" }}>{err}</p>;
  if (!docs) return <p className="pp-sm pp-muted">Loading…</p>;
  if (!docs.length) return <p className="pp-sm pp-muted" style={{ margin: 0 }}>No signed e-prescriptions yet. You get one after each teleconsultation.</p>;
  return (
    <ul className="pp-stack-s" style={{ margin: 0, padding: 0, listStyle: "none" }}>
      {docs.map((d) => (
        <li key={d.id} className="pp-subtle" style={d.revoked ? { opacity: 0.7 } : undefined}>
          <div className="pp-between" style={{ alignItems: "center" }}>
            <div>
              <div className="pp-sm" style={{ fontWeight: 700, textDecoration: d.revoked ? "line-through" : undefined }}>
                <FileSignature size={14} style={{ verticalAlign: "-2px", color: "var(--teal)" }} /> {d.mode} · {d.date}
              </div>
              <div className="pp-xs pp-muted">Signed by Dr {d.doctor} (Reg. {d.registration}) · {d.medicines} medicine{d.medicines === 1 ? "" : "s"}</div>
              {d.revoked && <div className="pp-xs" style={{ color: "var(--rose)" }}>Withdrawn by the doctor on {dmy(d.revoked)}: {d.revoked_reason}. Do not use it.</div>}
              {d.test && !d.revoked && <div className="pp-xs" style={{ color: "var(--amber)" }}>Test signature: the hospital's e-Sign is not connected yet.</div>}
            </div>
            <button type="button" className="pp-btn-o" onClick={() => portalDownload(`/api/care_quota/portal/esign/?document=${d.id}`, `e-prescription-${d.id.slice(0, 8)}.pdf`, true).catch((e) => setErr((e as Error).message))}>
              <Download size={14} /> PDF
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}

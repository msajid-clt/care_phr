// After care: medicine reminders (portal, My medicines), recovery check-ins after discharge (portal, Home) and the
// staff list of check-ins to call back (/facility/:id/recovery-checkins). Backend: care_quota aftercare.py.
import { useCallback, useEffect, useState } from "react";

import { btn, card, input, portalApi } from "../opdApi";

export const errText = (e: unknown) => (e as Error).message;
const SLOTS: [string, string][] = [["morning", "Morning"], ["afternoon", "Afternoon"], ["evening", "Evening"], ["night", "Night"]];

type Prefs = { on: boolean; times: Record<string, string>; enabled_slots?: Record<string, boolean>; until_date?: string };

/** Portal: switch medicine reminders on and set the time of each part of the day. */
export function MedReminders({ patientId }: { patientId: string }) {
  const [p, setP] = useState<Prefs | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    portalApi<Prefs>(`/api/care_quota/portal/med_reminders/?patient=${patientId}`).then(setP, (e) => setMsg(errText(e)));
  }, [patientId]);
  if (!p) return msg ? <div className="pp-card-s pp-sm" style={{ color: "var(--rose)" }}>{msg}</div> : null;
  const save = async (next: Prefs) => {
    setBusy(true); setMsg(null);
    try {
      setP(await portalApi<Prefs>("/api/care_quota/portal/med_reminders/", { method: "POST", body: JSON.stringify({ patient: patientId, ...next }) }));
      setMsg(next.on ? "Saved. You will be reminded at your active times." : "Reminders are off.");
    } catch (e) { setMsg(errText(e)); } finally { setBusy(false); }
  };
  return (
    <section className="pp-card pp-stack-s">
      <div className="pp-between" style={{ alignItems: "center" }}>
        <h3 className="pp-h3">Medicine reminders</h3>
        <label className="pp-row pp-sm" style={{ gap: 6, fontWeight: 600 }}>
          <input type="checkbox" checked={p.on} disabled={busy} onChange={(e) => save({ ...p, on: e.target.checked })} />
          {p.on ? "On" : "Off"}
        </label>
      </div>
      <p className="pp-xs pp-muted" style={{ margin: 0 }}>
        Enable or stop individual reminder slots and set an optional end date for your medicine course.
      </p>
      <div className="pp-row" style={{ gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
        {SLOTS.map(([k, t]) => {
          const slotOn = p.enabled_slots?.[k] ?? true;
          return (
            <div key={k} className="pp-xs pp-muted" style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <label className="pp-row" style={{ gap: 4, cursor: "pointer" }}>
                <input type="checkbox" checked={slotOn} disabled={busy}
                  onChange={(e) => setP({ ...p, enabled_slots: { ...(p.enabled_slots ?? {}), [k]: e.target.checked } })} />
                {t}
              </label>
              <input type="time" className="pp-input" value={p.times[k]} disabled={busy || !slotOn}
                onChange={(e) => setP({ ...p, times: { ...p.times, [k]: e.target.value } })} />
            </div>
          );
        })}
        <label className="pp-xs pp-muted" style={{ display: "flex", flexDirection: "column", gap: 4 }}>Give until date
          <input type="date" className="pp-input" value={p.until_date ?? ""} disabled={busy}
            onChange={(e) => setP({ ...p, until_date: e.target.value })} />
        </label>
        <button type="button" className="pp-btn-o" disabled={busy} onClick={() => save(p)}>Save reminders</button>
      </div>
      {msg && <div className="pp-xs" style={{ color: "var(--teal-ink)" }}>{msg}</div>}
    </section>
  );
}

export type Question = { key: string; q: string; type: "choice" | "yesno" | "text"; options?: [string, string][] };
export type Checkin = { id: string; day: number; due: string; status: string; answers: Record<string, string | boolean> | null; flags: string[]; level: string; answered: string | null };
type CheckinData = { questions: Question[]; patients: { patient: { id: string; name: string }; due: Checkin[]; recent: Checkin[] }[] };

/** Portal Home: the recovery check-in due now (after discharge home), with the advice after answering. */
export function RecoveryCheckinCard({ patientId }: { patientId: string }) {
  const [data, setData] = useState<CheckinData | null>(null);
  const [answers, setAnswers] = useState<Record<string, string | boolean>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ level: string; advice: string; flags: string[] } | null>(null);
  const load = useCallback(() => portalApi<CheckinData>("/api/care_quota/portal/checkins/").then(setData, () => undefined), []);
  useEffect(() => { load(); }, [load]);
  const mine = data?.patients.find((x) => x.patient.id === patientId);
  const c = mine?.due[0];
  if (result) {
    const urgent = result.level === "urgent";
    return (
      <section className="pp-card pp-stack-s" role="alert" style={{ borderColor: urgent ? "var(--rose)" : "var(--teal-line)", background: urgent ? "color-mix(in srgb, var(--rose) 8%, white)" : undefined }}>
        <h3 className="pp-h3" style={{ color: urgent ? "var(--rose)" : undefined }}>{urgent ? "Please get help now" : "Thank you"}</h3>
        {result.flags.length > 0 && <p className="pp-sm" style={{ margin: 0 }}>Warning signs: {result.flags.join(", ")}.</p>}
        <p className="pp-sm" style={{ margin: 0, fontWeight: urgent ? 700 : 400 }}>{result.advice}</p>
        {urgent && <a className="pp-btn" href="tel:112" style={{ alignSelf: "flex-start" }}>Call 112</a>}
      </section>
    );
  }
  if (!data || !c) return null;
  const submit = async () => {
    setBusy(true); setError(null);
    try {
      setResult(await portalApi("/api/care_quota/portal/checkins/", { method: "POST", body: JSON.stringify({ checkin: c.id, answers }) }));
    } catch (e) { setError(errText(e)); } finally { setBusy(false); }
  };
  const ready = data.questions.every((q) => q.type === "text" || answers[q.key] !== undefined);
  return (
    <section className="pp-card pp-stack-s" style={{ borderColor: "var(--teal-line)" }}>
      <span className="pp-pill pp-teal" style={{ alignSelf: "flex-start" }}>Recovery check-in · day {c.day} after going home</span>
      <h3 className="pp-h3">How are you feeling?</h3>
      <p className="pp-xs pp-muted" style={{ margin: 0 }}>A few questions for your doctors. If you feel very unwell, do not wait: come to the Emergency or call 112.</p>
      {data.questions.map((q) => (
        <fieldset key={q.key} className="pp-stack-s" style={{ border: 0, padding: 0, margin: "6px 0 0" }}>
          <legend className="pp-sm" style={{ fontWeight: 600 }}>{q.q}</legend>
          {q.type === "text" ? (
            <textarea className="pp-input" rows={2} value={String(answers[q.key] ?? "")} onChange={(e) => setAnswers({ ...answers, [q.key]: e.target.value })} />
          ) : (
            <div className="pp-row" style={{ gap: 6, flexWrap: "wrap" }}>
              {(q.type === "yesno" ? [["yes", "Yes"], ["no", "No"]] as [string, string][] : q.options!).map(([v, t]) => {
                const on = answers[q.key] === v;
                return <button key={v} type="button" aria-pressed={on} className={on ? "pp-btn" : "pp-btn-o"} onClick={() => setAnswers({ ...answers, [q.key]: v })}>{t}</button>;
              })}
            </div>
          )}
        </fieldset>
      ))}
      {error && <div className="pp-sm" style={{ color: "var(--rose)" }}>{error}</div>}
      <button type="button" className="pp-btn" style={{ alignSelf: "flex-start" }} disabled={busy || !ready} onClick={submit}>{busy ? "Sending…" : "Send my answers"}</button>
    </section>
  );
}

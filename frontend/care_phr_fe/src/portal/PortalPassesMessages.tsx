// Attendant / visitor passes (MOB-PAT/39) and two-way messages with the care team (MOB-PAT/31).
// Backend: care_quota passes.py, care_messages.py.
import { QRCodeSVG } from "qrcode.react";
import { useCallback, useEffect, useState } from "react";

import { btn, card, dmy, input, istToday, portalApi } from "../opdApi";

export const errText = (e: unknown) => (e as Error).message;
const at = (iso: string) => `${dmy(iso)} ${new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata" })}`;

export type Pass = { id: string; code: string; kind: string; kind_label: string; name: string; relation: string; phone: string; id_proof: string;
  valid_on: string | null; status: string; valid: boolean; why: string; issued: string; revoked_by?: string; checks?: number; last_check?: string | null };
type Adm = { id: string; patient: { id: string; name: string }; facility: string; ward: string; bed: string; passes: Pass[] };
type PassData = { admissions: Adm[]; hours: string; attendants: number; visitors_per_day: number; id_types: { key: string; label: string }[] };

const blank = { name: "", relation: "", phone: "", id_type: "aadhaar", id_last4: "", valid_on: istToday() };

/** Portal: passes for a current admission. */
export function PortalPasses({ patientId }: { patientId: string }) {
  const [d, setD] = useState<PassData | null>(null);
  const [form, setForm] = useState<"" | "attendant" | "visitor" | "replace">("");
  const [f, setF] = useState(blank);
  const [show, setShow] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const load = useCallback(() => portalApi<PassData>("/api/care_quota/portal/passes/").then(setD, () => undefined), []);
  useEffect(() => { load(); }, [load]);
  const adm = d?.admissions.find((a) => a.patient.id === patientId);
  if (!d || !adm) return null;
  const att = adm.passes.filter((p) => p.kind === "attendant");
  const vis = adm.passes.filter((p) => p.kind === "visitor");
  const send = async (body: object, ok: string) => {
    setBusy(true); setMsg(null);
    try { const p = await portalApi<Pass>("/api/care_quota/portal/passes/", { method: "POST", body: JSON.stringify(body) }); setMsg({ ok: true, text: ok }); setForm(""); setF(blank); if (p?.id && (body as { action: string }).action !== "withdraw") setShow(p.id); }
    catch (e) { setMsg({ ok: false, text: errText(e) }); } finally { setBusy(false); load(); }
  };
  const row = (p: Pass) => (
    <div key={p.id} className="pp-subtle pp-stack-s">
      <div className="pp-between" style={{ alignItems: "center", gap: 8 }}>
        <div className="pp-sm"><b>{p.kind_label}: {p.name}</b> <span className="pp-muted">({p.relation})</span>
          <div className="pp-xs pp-muted">{p.kind === "visitor" ? `For ${dmy(p.valid_on!)}, visiting hours ${d.hours}` : "Until discharge"} · code <b>{p.code}</b> · {p.id_proof}</div></div>
        <div className="pp-row" style={{ gap: 6 }}>
          <button type="button" className="pp-btn-o" onClick={() => setShow(show === p.id ? null : p.id)}>{show === p.id ? "Hide" : "Show pass"}</button>
          <button type="button" className="pp-btn-o" disabled={busy} onClick={() => send({ action: "withdraw", id: p.id }, "Pass withdrawn.")}>Withdraw</button>
        </div>
      </div>
      {show === p.id && (
        <div className="pp-row" style={{ gap: 16, alignItems: "center", background: "#fff", padding: 12, borderRadius: 12, border: "1px solid var(--border, #e2e8f0)" }}>
          <QRCodeSVG value={p.code} size={140} style={{ display: "inline-block" }} />
          <div className="pp-stack-s">
            <div style={{ fontSize: 22, fontWeight: 700, letterSpacing: 2 }}>{p.code}</div>
            <div className="pp-sm"><b>{p.name}</b> · {p.kind_label} of {adm.patient.name}</div>
            <div className="pp-xs pp-muted">{adm.ward}{adm.bed && `, bed ${adm.bed}`} · {adm.facility}</div>
            <div className="pp-xs pp-muted">Show this at the ward with the {p.id_proof} ID.</div>
          </div>
        </div>
      )}
    </div>
  );
  const kindNow = form === "replace" ? "attendant" : form;
  return (
    <section className="pp-card pp-stack-s">
      <h3 className="pp-h3">Attendant and visitor passes</h3>
      <div className="pp-xs pp-muted">{adm.patient.name} is admitted in {adm.ward || "the ward"}{adm.bed && `, bed ${adm.bed}`}. {d.attendants} attendant pass (until discharge) and {d.visitors_per_day} visitor passes a day ({d.hours}). Staff check the pass and the ID at the ward.</div>
      {att.map(row)}
      {vis.map(row)}
      <div className="pp-row" style={{ gap: 6, flexWrap: "wrap" }}>
        {att.length < d.attendants ? <button type="button" className="pp-btn" onClick={() => setForm("attendant")}>Attendant pass</button>
          : <button type="button" className="pp-btn-o" onClick={() => setForm("replace")}>Change the attendant</button>}
        <button type="button" className="pp-btn-o" onClick={() => setForm("visitor")}>Visitor pass</button>
      </div>
      {form && (
        <div className="pp-subtle pp-stack-s">
          <div className="pp-sm" style={{ fontWeight: 600 }}>{form === "replace" ? "New attendant (the current pass stops working)" : form === "attendant" ? "Attendant" : "Visitor"}</div>
          <div className="pp-row" style={{ gap: 6, flexWrap: "wrap" }}>
            <input className="pp-input" placeholder="Full name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
            <input className="pp-input" placeholder="Relation (e.g. son)" value={f.relation} onChange={(e) => setF({ ...f, relation: e.target.value })} />
            <input className="pp-input" placeholder="Mobile number" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
          </div>
          <div className="pp-row" style={{ gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            <select className="pp-input" value={f.id_type} onChange={(e) => setF({ ...f, id_type: e.target.value })}>
              {d.id_types.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
            </select>
            <input className="pp-input" style={{ width: 150 }} maxLength={4} placeholder="Last 4 of the ID" value={f.id_last4} onChange={(e) => setF({ ...f, id_last4: e.target.value })} />
            {kindNow === "visitor" && <input className="pp-input" type="date" min={istToday()} value={f.valid_on} onChange={(e) => setF({ ...f, valid_on: e.target.value })} />}
          </div>
          <div className="pp-xs pp-muted">Only the last 4 characters of the ID are kept, never the full number.</div>
          <div className="pp-row" style={{ gap: 6 }}>
            <button type="button" className="pp-btn" disabled={busy} onClick={() => send({ action: form === "replace" ? "replace" : "issue", admission: adm.id, kind: kindNow, ...f }, "Pass ready. Show it at the ward.")}>Get the pass</button>
            <button type="button" className="pp-btn-o" onClick={() => setForm("")}>Cancel</button>
          </div>
        </div>
      )}
      {msg && <div className="pp-xs" style={{ color: msg.ok ? "var(--teal-ink)" : "var(--rose)" }}>{msg.text}</div>}
    </section>
  );
}

type Msg = { patient: boolean; by: string; text: string; at: string };
export type Thread = { id: string; subject: string; status: string; team: string; doctor: string; started: string; last: string; waiting: boolean;
  messages: Msg[]; patient: string | { id: string; name: string; phone: string }; visit?: string | null; late?: boolean };
type Visit = { id: string; patient: string; date: string; kind: string; department: string; doctor: string };

export function Bubbles({ messages }: { messages: Msg[] }) {
  return (
    <div className="pp-stack-s">
      {messages.map((m, i) => (
        <div key={i} className="pp-xs" style={{ alignSelf: m.patient ? "flex-end" : "flex-start", maxWidth: "85%", padding: "6px 10px", borderRadius: 10,
          background: m.patient ? "#e0f2fe" : "#f1f5f9" }}>
          <b>{m.by}</b> <span style={{ color: "#64748b" }}>{at(m.at)}</span>
          <div style={{ whiteSpace: "pre-wrap" }}>{m.text}</div>
        </div>
      ))}
    </div>
  );
}

export const STATUS: Record<string, string> = { open: "Waiting for the care team", answered: "Replied", closed: "Closed" };

/** Portal Messages: ask your care team. */
export function CareMessages({ patientId }: { patientId: string }) {
  const [threads, setThreads] = useState<Thread[] | null>(null);
  const [visits, setVisits] = useState<Visit[]>([]);
  const [warning, setWarning] = useState("");
  const [form, setForm] = useState(false);
  const [visit, setVisit] = useState("");
  const [subject, setSubject] = useState("");
  const [text, setText] = useState("");
  const [reply, setReply] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const load = useCallback(() => portalApi<{ threads: Thread[]; visits: Visit[]; warning: string }>("/api/care_quota/portal/care_messages/")
    .then((d) => { setThreads(d.threads.filter((t) => t.patient === patientId)); setVisits(d.visits.filter((v) => v.patient === patientId)); setWarning(d.warning); }, () => undefined), [patientId]);
  useEffect(() => { load(); }, [load]);
  const call = async (body: object, ok: string) => {
    setBusy(true); setMsg(null);
    try { await portalApi("/api/care_quota/portal/care_messages/", { method: "POST", body: JSON.stringify(body) }); setMsg({ ok: true, text: ok }); return true; }
    catch (e) { setMsg({ ok: false, text: errText(e) }); return false; } finally { setBusy(false); load(); }
  };
  if (!threads) return null;
  if (!threads.length && !visits.length) return null;
  return (
    <section className="pp-card pp-stack-s">
      <div className="pp-between" style={{ alignItems: "center" }}>
        <h3 className="pp-h3">Ask your care team</h3>
        {visits.length > 0 && <button type="button" className="pp-btn" onClick={() => setForm(!form)}>New message</button>}
      </div>
      <div className="pp-xs" style={{ color: "var(--rose)" }}>{warning}</div>
      {form && (
        <div className="pp-subtle pp-stack-s">
          <select className="pp-input" value={visit} onChange={(e) => setVisit(e.target.value)}>
            <option value="">About which visit?</option>
            {visits.map((v) => <option key={v.id} value={v.id}>{dmy(v.date)} · {v.department || (v.kind === "stay" ? "Admission" : "Visit")}{v.doctor && ` · ${v.doctor}`}</option>)}
          </select>
          <input className="pp-input" maxLength={120} placeholder="Subject (e.g. Question about my tablets)" value={subject} onChange={(e) => setSubject(e.target.value)} />
          <textarea className="pp-input" rows={3} maxLength={2000} placeholder="Your message" value={text} onChange={(e) => setText(e.target.value)} />
          <button type="button" className="pp-btn" style={{ alignSelf: "flex-start" }} disabled={busy || !visit || subject.trim().length < 3 || text.trim().length < 5}
            onClick={async () => { if (await call({ action: "start", visit, subject, text }, "Sent to your care team.")) { setForm(false); setSubject(""); setText(""); setVisit(""); } }}>Send</button>
        </div>
      )}
      {threads.map((t) => (
        <details key={t.id} className="pp-subtle" open={t.status === "answered"}>
          <summary className="pp-sm" style={{ cursor: "pointer" }}><b>{t.subject}</b> · {t.doctor || t.team || "Care team"} · <span style={{ color: t.status === "answered" ? "var(--teal-ink)" : undefined }}>{STATUS[t.status]}</span></summary>
          <div className="pp-stack-s" style={{ marginTop: 8 }}>
            <Bubbles messages={t.messages} />
            {t.status !== "closed" && (
              <div className="pp-row" style={{ gap: 6 }}>
                <input className="pp-input" style={{ flex: 1 }} placeholder="Reply" value={reply[t.id] ?? ""} onChange={(e) => setReply({ ...reply, [t.id]: e.target.value })} />
                <button type="button" className="pp-btn-o" disabled={busy || (reply[t.id] ?? "").trim().length < 2}
                  onClick={async () => { if (await call({ action: "reply", id: t.id, text: reply[t.id] }, "Sent.")) setReply({ ...reply, [t.id]: "" }); }}>Send</button>
                <button type="button" className="pp-btn-o" disabled={busy} onClick={() => call({ action: "close", id: t.id }, "Conversation closed.")}>Close</button>
              </div>
            )}
          </div>
        </details>
      ))}
      {msg && <div className="pp-xs" style={{ color: msg.ok ? "var(--teal-ink)" : "var(--rose)" }}>{msg.text}</div>}
    </section>
  );
}

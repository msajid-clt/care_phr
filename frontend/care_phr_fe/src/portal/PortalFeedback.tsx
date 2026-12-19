// Patient feedback (MOB-PAT/12) and grievances (MOB-PAT/44). Backend: care_quota feedback.py.
import { useCallback, useEffect, useState } from "react";

import { btn, card, dmy, input, portalApi } from "../opdApi";

export const errText = (e: unknown) => (e as Error).message;
const hhmmDmy = (iso: string) => `${dmy(iso)} ${new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata" })}`;

export type Question = { key: string; label: string };
type Due = { id: string; date: string; kind: string; department: string; facility: string };

function Stars({ value, onChange, label }: { value: number; onChange: (v: number) => void; label: string }) {
  return (
    <span role="radiogroup" aria-label={label} style={{ display: "inline-flex", gap: 2 }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} of 5`} onClick={() => onChange(n)}
          style={{ fontSize: 22, lineHeight: 1, padding: "0 2px", background: "none", border: 0, cursor: "pointer", color: n <= value ? "#f59e0b" : "#cbd5e1" }}>★</button>
      ))}
    </span>
  );
}

/** Portal Home: "How was your visit?" for a visit / stay that ended recently. */
export function VisitFeedbackCard({ patientId }: { patientId: string }) {
  const [due, setDue] = useState<Due[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [overall, setOverall] = useState(0);
  const [scores, setScores] = useState<Record<string, number>>({});
  const [recommend, setRecommend] = useState<boolean | null>(null);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const load = useCallback(() => portalApi<{ due: Due[]; questions: Question[] }>(`/api/care_quota/portal/feedback/?patient=${patientId}`)
    .then((d) => { setDue(d.due); setQuestions(d.questions); }, () => undefined), [patientId]);
  useEffect(() => { load(); }, [load]);
  const v = due[0];
  if (!v) return msg ? <section className="pp-card"><div className="pp-sm" style={{ color: "var(--teal-ink)" }}>{msg.text}</div></section> : null;
  const send = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await portalApi<{ follow_up: boolean }>("/api/care_quota/portal/feedback/", {
        method: "POST", body: JSON.stringify({ patient: patientId, encounter: v.id, overall, scores, recommend, comment }),
      });
      setMsg({ ok: true, text: r.follow_up ? "Thank you. We are sorry it was not better; the hospital's patient relations team will look at what you said."
        : "Thank you for your feedback." });
      setOverall(0); setScores({}); setRecommend(null); setComment(""); load();
    } catch (e) { setMsg({ ok: false, text: errText(e) }); } finally { setBusy(false); }
  };
  return (
    <section className="pp-card pp-stack-s">
      <h3 className="pp-h3">{v.kind === "stay" ? "How was your stay?" : "How was your visit?"}</h3>
      <div className="pp-xs pp-muted">{v.department || v.facility} · {dmy(v.date)}{due.length > 1 ? ` · ${due.length - 1} more to rate` : ""}</div>
      <div className="pp-row" style={{ alignItems: "center", gap: 8 }}><span className="pp-sm" style={{ width: 190, flexShrink: 0 }}>Overall</span><Stars value={overall} onChange={setOverall} label="Overall" /></div>
      {overall > 0 && (
        <>
          {questions.map((q) => (
            <div key={q.key} className="pp-row" style={{ alignItems: "center", gap: 8 }}>
              <span className="pp-xs pp-muted" style={{ width: 190, flexShrink: 0 }}>{q.label}</span>
              <Stars value={scores[q.key] ?? 0} onChange={(n) => setScores({ ...scores, [q.key]: n })} label={q.label} />
            </div>
          ))}
          <div className="pp-row" style={{ alignItems: "center", gap: 8 }}>
            <span className="pp-xs pp-muted" style={{ width: 190, flexShrink: 0 }}>Would you recommend us?</span>
            <button type="button" className={recommend === true ? "pp-btn" : "pp-btn-o"} onClick={() => setRecommend(true)}>Yes</button>
            <button type="button" className={recommend === false ? "pp-btn" : "pp-btn-o"} onClick={() => setRecommend(false)}>No</button>
          </div>
          <textarea className="pp-input" rows={2} maxLength={1000} placeholder="Anything you want to tell us (optional)" value={comment} onChange={(e) => setComment(e.target.value)} />
          <div className="pp-row" style={{ gap: 8 }}>
            <button type="button" className="pp-btn" disabled={busy} onClick={send}>{busy ? "Sending…" : "Send"}</button>
          </div>
          <div className="pp-xs pp-muted">To complain about something that went wrong, use "Complaints" in Messages: it gets a number and an answer.</div>
        </>
      )}
      {msg && <div className="pp-xs" style={{ color: msg.ok ? "var(--teal-ink)" : "var(--rose)" }}>{msg.text}</div>}
    </section>
  );
}

type Note = { by: string; patient: boolean; internal: boolean; text: string; at: string };
export type Grv = {
  id: string; number: string; category: string; category_label: string; subject: string; status: string; status_label: string;
  lodged: string; due: string; overdue: boolean; reopened: number; resolution: string; resolved: string | null; can_reopen: boolean;
  notes: Note[]; patient?: { id: string; name: string } | string; assigned?: string;
};

export function Thread({ notes }: { notes: Note[] }) {
  return (
    <div className="pp-stack-s">
      {notes.map((n, i) => (
        <div key={i} className="pp-xs" style={{ padding: "6px 8px", borderRadius: 8, background: n.internal ? "#fef9c3" : n.patient ? "var(--surface-2, #f1f5f9)" : "#e0f2fe" }}>
          <b>{n.internal ? `Internal note · ${n.by}` : n.by}</b> <span className="pp-muted">{hhmmDmy(n.at)}</span>
          <div style={{ whiteSpace: "pre-wrap" }}>{n.text}</div>
        </div>
      ))}
    </div>
  );
}

/** Portal Messages: complaints (lodge, follow, answer, accept or reopen) and general feedback. */
export function Complaints({ patientId }: { patientId: string }) {
  const [rows, setRows] = useState<Grv[] | null>(null);
  const [cats, setCats] = useState<{ key: string; label: string }[]>([]);
  const [days, setDays] = useState(7);
  const [form, setForm] = useState<"" | "complaint" | "feedback">("");
  const [cat, setCat] = useState("");
  const [text, setText] = useState("");
  const [stars, setStars] = useState(0);
  const [reply, setReply] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const load = useCallback(() => portalApi<{ grievances: Grv[]; categories: { key: string; label: string }[]; resolve_days: number }>("/api/care_quota/portal/grievances/")
    .then((d) => { setRows(d.grievances.filter((g) => g.patient === patientId)); setCats(d.categories); setDays(d.resolve_days); }, (e) => setMsg({ ok: false, text: errText(e) })), [patientId]);
  useEffect(() => { load(); }, [load]);
  const call = async (body: object, ok: string, path = "grievances") => {
    setBusy(true); setMsg(null);
    try { await portalApi(`/api/care_quota/portal/${path}/`, { method: "POST", body: JSON.stringify(body) }); setMsg({ ok: true, text: ok }); return true; }
    catch (e) { setMsg({ ok: false, text: errText(e) }); return false; }
    finally { setBusy(false); load(); }
  };
  return (
    <section className="pp-card pp-stack-s">
      <div className="pp-between" style={{ alignItems: "center", gap: 8 }}>
        <h3 className="pp-h3">Complaints and feedback</h3>
        <div className="pp-row" style={{ gap: 6 }}>
          <button type="button" className="pp-btn-o" onClick={() => setForm(form === "feedback" ? "" : "feedback")}>Give feedback</button>
          <button type="button" className="pp-btn" onClick={() => setForm(form === "complaint" ? "" : "complaint")}>Make a complaint</button>
        </div>
      </div>
      {form === "complaint" && (
        <div className="pp-subtle pp-stack-s">
          <div className="pp-xs pp-muted">You get a complaint number at once, and an answer within {days} days. Your name would be confidential.</div>
          <select className="pp-input" value={cat} onChange={(e) => setCat(e.target.value)}>
            <option value="">What is it about?</option>
            {cats.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
          </select>
          <textarea className="pp-input" rows={4} maxLength={3000} placeholder="What happened, when and where" value={text} onChange={(e) => setText(e.target.value)} />
          <button type="button" className="pp-btn" style={{ alignSelf: "flex-start" }} disabled={busy || !cat || text.trim().length < 20}
            onClick={async () => { if (await call({ action: "lodge", patient: patientId, category: cat, description: text }, "Complaint lodged. Your number is in Messages.")) { setForm(""); setCat(""); setText(""); } }}>
            Lodge the complaint</button>
        </div>
      )}
      {form === "feedback" && (
        <div className="pp-subtle pp-stack-s">
          <div className="pp-row" style={{ alignItems: "center", gap: 8 }}><span className="pp-sm">Overall</span><Stars value={stars} onChange={setStars} label="Overall" /></div>
          <textarea className="pp-input" rows={3} maxLength={1000} placeholder="Tell us what went well or what we could do better" value={text} onChange={(e) => setText(e.target.value)} />
          <button type="button" className="pp-btn" style={{ alignSelf: "flex-start" }} disabled={busy || !stars || !text.trim()}
            onClick={async () => { if (await call({ patient: patientId, overall: stars, comment: text }, "Thank you for your feedback.", "feedback")) { setForm(""); setText(""); setStars(0); } }}>
            Send feedback</button>
        </div>
      )}
      {rows?.map((g) => (
        <details key={g.id} className="pp-subtle" open={g.status === "resolved"}>
          <summary className="pp-sm" style={{ cursor: "pointer" }}>
            <b>{g.number}</b> · {g.category_label} · <span style={{ color: g.status === "resolved" ? "var(--teal-ink)" : undefined }}>{g.status_label}</span>
            <span className="pp-xs pp-muted"> · lodged {dmy(g.lodged)}{g.status === "received" || g.status === "in_review" ? `, answer by ${dmy(g.due)}` : ""}</span>
          </summary>
          <div className="pp-stack-s" style={{ marginTop: 8 }}>
            <Thread notes={g.notes} />
            {g.status !== "closed" && (
              <div className="pp-row" style={{ gap: 6 }}>
                <input className="pp-input" style={{ flex: 1 }} placeholder={g.can_reopen ? "Why you are not satisfied" : "Add a message"} value={reply[g.id] ?? ""}
                  onChange={(e) => setReply({ ...reply, [g.id]: e.target.value })} />
                {g.can_reopen ? (
                  <button type="button" className="pp-btn-o" disabled={busy || (reply[g.id] ?? "").trim().length < 10}
                    onClick={async () => { if (await call({ action: "reopen", id: g.id, text: reply[g.id] }, "Reopened. We will look at it again.")) setReply({ ...reply, [g.id]: "" }); }}>Not satisfied</button>
                ) : (
                  <button type="button" className="pp-btn-o" disabled={busy || (reply[g.id] ?? "").trim().length < 2}
                    onClick={async () => { if (await call({ action: "reply", id: g.id, text: reply[g.id] }, "Sent.")) setReply({ ...reply, [g.id]: "" }); }}>Send</button>
                )}
              </div>
            )}
            {g.can_reopen && <button type="button" className="pp-btn" style={{ alignSelf: "flex-start" }} disabled={busy} onClick={() => call({ action: "satisfied", id: g.id }, "Thank you. The complaint is closed.")}>I am satisfied</button>}
          </div>
        </details>
      ))}
      {msg && <div className="pp-xs" style={{ color: msg.ok ? "var(--teal-ink)" : "var(--rose)" }}>{msg.text}</div>}
    </section>
  );
}

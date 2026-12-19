// Assistance needs and priority (MOB-PAT/06) and the OPD / clinic waiting list (MOB-PAT/05).
// Backend: care_quota assist_waitlist.py.
import { useCallback, useEffect, useState } from "react";

import { btn, card, dmy, hhmm, input, istToday, portalApi, primaryBtn } from "../opdApi";

export const errText = (e: unknown) => (e as Error).message;
const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00`); d.setDate(d.getDate() + n);
  return d.toLocaleDateString("en-CA");
};

export type Assist = {
  needs: string[]; language: string; note: string; priority: string; priority_status: string; priority_note: string;
  verified_by: string; senior_by_age: boolean;
  needs_list?: { key: string; label: string }[]; priority_list?: { key: string; label: string }[]; badges?: string[];
};

export const PRIO_STATUS: Record<string, string> = { claimed: "to be checked at the counter (bring proof)", verified: "verified", rejected: "not accepted" };

/** Portal: help I need at the hospital, and a priority category. */
export function AssistanceCard({ patientId }: { patientId: string }) {
  const [a, setA] = useState<Assist | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    portalApi<Assist>(`/api/care_quota/portal/assistance/?patient=${patientId}`).then(setA, (e) => setMsg({ ok: false, text: errText(e) }));
  }, [patientId]);
  if (!a) return msg ? <p className="pp-sm" style={{ color: "var(--rose)" }}>{msg.text}</p> : null;
  const toggle = (k: string) => setA({ ...a, needs: a.needs.includes(k) ? a.needs.filter((x) => x !== k) : [...a.needs, k] });
  const save = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await portalApi<Assist>("/api/care_quota/portal/assistance/", { method: "POST", body: JSON.stringify({ patient: patientId, ...a }) });
      setA({ ...a, ...r }); setMsg({ ok: true, text: "Saved. Staff will see this when you come." });
    } catch (e) { setMsg({ ok: false, text: errText(e) }); } finally { setBusy(false); }
  };
  return (
    <div className="pp-stack-s">
      <p className="pp-xs pp-muted" style={{ margin: 0 }}>Tell us what help you need when you come. Counter staff, nurses and your doctor see it with your token.</p>
      <div className="pp-row" style={{ gap: 6, flexWrap: "wrap" }}>
        {a.needs_list?.map((n) => {
          const on = a.needs.includes(n.key);
          return <button key={n.key} type="button" aria-pressed={on} className={on ? "pp-btn" : "pp-btn-o"} onClick={() => toggle(n.key)}>{on ? "✓ " : ""}{n.label}</button>;
        })}
      </div>
      {a.needs.includes("interpreter") && (
        <label className="pp-xs pp-muted" style={{ display: "flex", flexDirection: "column", gap: 2, maxWidth: 260 }}>Interpreter for which language?
          <input className="pp-input" value={a.language} onChange={(e) => setA({ ...a, language: e.target.value })} placeholder="e.g. Tamil, Bengali" /></label>
      )}
      {(a.needs.includes("other") || a.note) && (
        <label className="pp-xs pp-muted" style={{ display: "flex", flexDirection: "column", gap: 2 }}>Anything else staff should know
          <input className="pp-input" value={a.note} maxLength={300} onChange={(e) => setA({ ...a, note: e.target.value })} /></label>
      )}
      <label className="pp-xs pp-muted" style={{ display: "flex", flexDirection: "column", gap: 2, maxWidth: 320 }}>Priority category
        <select className="pp-input" value={a.priority} onChange={(e) => setA({ ...a, priority: e.target.value })}>
          <option value="">None</option>
          {a.priority_list?.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
        </select></label>
      {a.priority && a.priority_status && (
        <div className="pp-xs" style={{ color: a.priority_status === "rejected" ? "var(--rose)" : "var(--teal-ink)" }}>
          Priority {PRIO_STATUS[a.priority_status] ?? a.priority_status}{a.verified_by && a.priority_status !== "claimed" ? ` (${a.verified_by})` : ""}{a.priority_note && `: ${a.priority_note}`}
        </div>
      )}
      <button type="button" className="pp-btn" style={{ alignSelf: "flex-start" }} disabled={busy} onClick={save}>{busy ? "Saving…" : "Save"}</button>
      {msg && <div className="pp-xs" style={{ color: msg.ok ? "var(--teal-ink)" : "var(--rose)" }}>{msg.text}</div>}
    </div>
  );
}

/** Portal booking: join the waiting list of the chosen OPD / clinic. */
export function WaitlistJoin({ patientId, unit, day, onJoined }: {
  patientId: string; unit: { id: string; facility: string; name: string }; day: string; onJoined: (m: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState(addDays(day, 6));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { setTo(addDays(day, 6)); }, [day]);
  if (!open) return <button type="button" className="text-sm font-medium text-primary-700 underline" onClick={() => setOpen(true)}>No time that suits you? Join the waiting list for {unit.name}</button>;
  return (
    <div className="space-y-2 rounded border border-gray-200 bg-gray-50 p-3 text-sm">
      <div>We offer you a place when one is free between these days (a cancellation, for example). You get a message and accept it on the portal.</div>
      <div className="flex flex-wrap items-end gap-3">
        <span className="text-xs text-gray-600">From <b>{dmy(day)}</b></span>
        <label className="text-xs text-gray-600">Until
          <input type="date" className={`${input} block`} value={to} min={day} max={addDays(day, 13)} onChange={(e) => setTo(e.target.value)} /></label>
        <button type="button" className={primaryBtn} disabled={busy} onClick={async () => {
          setBusy(true); setError(null);
          try {
            await portalApi("/api/care_quota/portal/waitlist/", { method: "POST", body: JSON.stringify({ action: "join", patient: patientId, facility: unit.facility, unit: unit.id, from: day, to }) });
            onJoined(`On the waiting list for ${unit.name}, ${dmy(day)} to ${dmy(to)}. If a place is free you get a message (also below under Waiting list).`);
            setOpen(false);
          } catch (e) { setError(errText(e)); } finally { setBusy(false); }
        }}>Join the waiting list</button>
        <button type="button" className={btn} onClick={() => setOpen(false)}>Cancel</button>
      </div>
      {error && <p className="text-sm text-red-700">{error}</p>}
    </div>
  );
}

export type Entry = {
  id: string; patient: { id: string; name: string }; unit_name: string; facility_name: string; from: string; to: string;
  status: string; offer: { start: string; expires: string } | null; booked: string | null;
};
export const STATUS: Record<string, string> = { waiting: "Waiting", offered: "Place offered", booked: "Booked", left: "Left", expired: "Ended" };

/** Portal Appointments: my waiting lists, with offers to accept. */
export function MyWaitlist({ patientId, onBooked, refresh }: { patientId: string; onBooked: () => void; refresh?: unknown }) {
  const [rows, setRows] = useState<Entry[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const load = useCallback(() => portalApi<{ entries: Entry[] }>("/api/care_quota/portal/waitlist/").then((d) => setRows(d.entries), () => undefined), []);
  useEffect(() => { load(); }, [load, refresh]);
  const mine = (rows ?? []).filter((e) => e.patient.id === patientId && (e.status !== "left" && e.status !== "expired" || e.to >= istToday()));
  if (!mine.length) return null;
  const act = async (e: Entry, action: string) => {
    setBusy(true); setMsg(null);
    try {
      const r = await portalApi<{ slot_start?: string; doctor?: string; clinic?: string }>("/api/care_quota/portal/waitlist/", { method: "POST", body: JSON.stringify({ action, entry: e.id }) });
      if (action === "accept" && r.slot_start) { setMsg({ ok: true, text: `Booked: ${r.clinic}, ${dmy(r.slot_start)} at ${hhmm(r.slot_start)} with ${r.doctor}.` }); onBooked(); }
    } catch (err) { setMsg({ ok: false, text: errText(err) }); } finally { setBusy(false); load(); }
  };
  return (
    <section className="pp-card pp-stack-s">
      <h3 className="pp-h3">Waiting list</h3>
      {mine.map((e) => (
        <div key={e.id} className="pp-subtle pp-stack-s">
          <div className="pp-between" style={{ alignItems: "center", gap: 8 }}>
            <div className="pp-sm"><b>{e.unit_name}</b> <span className="pp-muted">· {dmy(e.from)} to {dmy(e.to)}</span>
              <div className="pp-xs pp-muted">{STATUS[e.status] ?? e.status}{e.booked && `: ${dmy(e.booked)}`}</div></div>
            {(e.status === "waiting" || e.status === "offered") && <button type="button" className="pp-btn-o" disabled={busy} onClick={() => act(e, "leave")}>Leave</button>}
          </div>
          {e.offer && (
            <div className="pp-stack-s" style={{ borderTop: "1px solid var(--border)", paddingTop: 6 }}>
              <div className="pp-sm" style={{ fontWeight: 600 }}>A place is free on {dmy(e.offer.start)}, session from {hhmm(e.offer.start)}.</div>
              <div className="pp-xs pp-muted">Accept by {hhmm(e.offer.expires)} ({dmy(e.offer.expires)}), or it goes to the next patient.</div>
              <div className="pp-row" style={{ gap: 8 }}>
                <button type="button" className="pp-btn" disabled={busy} onClick={() => act(e, "accept")}>Accept and book</button>
                <button type="button" className="pp-btn-o" disabled={busy} onClick={() => act(e, "decline")}>Not this one</button>
              </div>
            </div>
          )}
        </div>
      ))}
      {msg && <div className="pp-sm" style={{ color: msg.ok ? "var(--teal-ink)" : "var(--rose)" }}>{msg.text}</div>}
    </section>
  );
}

type OtWaitItem = {
  id: string; source: "admission" | "service_request"; title: string; department: string;
  facility: string; status: string; priority: string; queue_position: number | null;
  tentative_date: string | null; requested_on: string; note: string;
};

/** Surgical / OT waiting list status and tentative dates for the patient (MOB-PAT/18). */
export function OtWaitlistCard({ patientId }: { patientId: string }) {
  const [items, setItems] = useState<OtWaitItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    portalApi<{ items: OtWaitItem[] }>(`/api/care_quota/portal/ot_waitlist/?patient=${patientId}`)
      .then((d) => setItems(d.items))
      .catch((e) => setError(e instanceof Error ? e.message : "Could not load surgical waiting list."));
  }, [patientId]);

  if (items === null && !error) return null;
  if (items && !items.length && !error) return null;

  return (
    <section className="pp-card pp-stack">
      <div>
        <h3 className="pp-h3">Surgical & OT waiting list</h3>
        <p className="pp-xs pp-muted" style={{ margin: "2px 0 0" }}>
          Your planned surgeries / procedures, queue position, and tentative dates.
        </p>
      </div>
      {error && <div className="pp-xs" style={{ color: "var(--amber)" }}>{error}</div>}
      {(items || []).map((it) => (
        <div key={it.id} className="pp-card-s pp-stack-s">
          <div className="pp-between" style={{ alignItems: "center" }}>
            <span className="pp-sm" style={{ fontWeight: 700 }}>{it.title}</span>
            <div className="pp-row">
              {it.queue_position !== null && (
                <span className="pp-pill pp-sage">Queue #{it.queue_position}</span>
              )}
              <span className="pp-pill pp-grey">{it.status}</span>
            </div>
          </div>
          <div className="pp-xs pp-muted">
            {[it.department, it.facility].filter(Boolean).join(" · ")} · Requested {dmy(it.requested_on)}
            {it.tentative_date && ` · Tentative date: ${dmy(it.tentative_date)}`}
          </div>
          {it.note && <div className="pp-xs pp-muted">{it.note}</div>}
        </div>
      ))}
    </section>
  );
}

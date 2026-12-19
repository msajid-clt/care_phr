// Records batch (care_quota family.py, access_log.py, records.py):
// * FirstVisitDocs: portal Home, before the first visit: upload a referral letter and a photo ID (MOB-PAT/01)
// * FamilyLinks: portal Consents tab: manage a family member on another number, with their consent by code (/07)
// * AccessLog: portal Records tab: who opened my record (/19)
// * StaffRecordsPanel: patient page (staff): documents from the patient, family links, access log (admins)
import { useCallback, useEffect, useState } from "react";

import { btn, card, dmy, hhmm, input, portalApi, portalUpload } from "../opdApi";

export const errText = (e: unknown) => (e as Error).message;
const ACCEPT = ".pdf,.jpg,.jpeg,.png";

export type Kind = { key: string; label: string; done: boolean };

/** Portal Home: before the first visit, ask for a referral letter and a photo ID. */
export function FirstVisitDocs({ patientId, kinds, onDone }: { patientId: string; kinds: Kind[]; onDone: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const upload = async (k: Kind, file: File | undefined) => {
    if (!file) return;
    setBusy(k.key); setMsg(null);
    const fd = new FormData();
    fd.append("patient", patientId); fd.append("kind", k.key); fd.append("title", file.name.replace(/\.[^.]+$/, "")); fd.append("file", file);
    try {
      await portalUpload("/api/care_quota/portal/records/", fd);
      setMsg({ ok: true, text: `${k.label} uploaded. The registration counter and your doctor can see it.` });
      onDone();
    } catch (e) { setMsg({ ok: false, text: errText(e) }); } finally { setBusy(null); }
  };
  if (kinds.every((k) => k.done)) return null;
  return (
    <section className="pp-card pp-stack-s">
      <span className="pp-pill pp-teal" style={{ alignSelf: "flex-start" }}>Before your first visit</span>
      <h3 className="pp-h3">Upload your documents now, save time at the counter</h3>
      <p className="pp-xs pp-muted" style={{ margin: 0 }}>
        A clear photo or PDF (up to 10 MB). For an Aadhaar card, cover the first 8 digits: we only need the last 4.
        Bring the originals on the day.
      </p>
      {kinds.map((k) => (
        <div key={k.key} className="pp-between" style={{ alignItems: "center", gap: 8 }}>
          <span className="pp-sm" style={{ fontWeight: 600 }}>{k.done ? "✓ " : ""}{k.label}{k.key === "referral" && <span className="pp-xs pp-muted" style={{ fontWeight: 400 }}> (from your doctor, if you have one)</span>}</span>
          {k.done ? <span className="pp-xs" style={{ color: "var(--teal-ink)" }}>Uploaded</span> : (
            <label className="pp-btn-o" style={{ cursor: "pointer" }}>
              {busy === k.key ? "Uploading…" : "Choose file"}
              <input type="file" accept={ACCEPT} style={{ display: "none" }} disabled={!!busy} onChange={(e) => upload(k, e.target.files?.[0])} />
            </label>
          )}
        </div>
      ))}
      {msg && <div className="pp-xs" style={{ color: msg.ok ? "var(--teal-ink)" : "var(--rose)" }}>{msg.text}</div>}
    </section>
  );
}

export type Link = {
  id: string; relation: string; status: string; created: string; approved: string | null; ended: string | null; ended_by: string;
  patient: { id: string; name: string; age?: number | null; phone?: string }; head_phone?: string;
};
type FamilyState = { relations: { key: string; label: string }[]; i_manage: Link[]; manage_me: Link[] };

const STATUS: Record<string, string> = { active: "Linked", ended: "Ended", renewal: "Turned 18: needs their consent again", expired: "Expired" };

/** Portal: family members on other numbers that I manage, and who can manage my record. */
export function FamilyLinks({ onChanged }: { onChanged: () => void }) {
  const [s, setS] = useState<FamilyState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ phone: "", relation: "", uhid: "", born: "" });
  const [pending, setPending] = useState<{ link: string; name: string; phone: string; minutes: number; test_code?: string } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => portalApi<FamilyState>("/api/care_quota/portal/family/").then(setS, (e) => setError(errText(e))), []);
  useEffect(() => { load(); }, [load]);
  const post = async (body: object) => {
    setBusy(true); setError(null);
    try { return await portalApi<never>("/api/care_quota/portal/family/", { method: "POST", body: JSON.stringify(body) }); }
    catch (e) { setError(errText(e)); return null; } finally { setBusy(false); }
  };
  if (!s) return error ? <p className="pp-sm" style={{ color: "var(--rose)" }}>{error}</p> : null;
  const shown = s.i_manage.filter((l) => l.status !== "ended").concat(s.i_manage.filter((l) => l.status === "ended").slice(0, 3));
  return (
    <section className="pp-card pp-stack-s">
      <h3 className="pp-h3">Family members on other numbers</h3>
      <p className="pp-xs pp-muted" style={{ margin: 0 }}>
        Everyone registered on your own mobile number is already in the switcher at the top. To manage a family member
        registered on another number, we send a code to their number: they give it to you only if they agree. They can
        end it at any time. A link made for a child ends when they turn 18.
      </p>
      {shown.map((l) => (
        <div key={l.id} className="pp-subtle pp-between" style={{ alignItems: "center", gap: 8 }}>
          <div className="pp-sm"><b>{l.patient.name}</b> <span className="pp-muted">· {l.relation} · mobile ending {l.patient.phone}</span>
            <div className="pp-xs pp-muted">{STATUS[l.status] ?? l.status}{l.approved && ` since ${dmy(l.approved)}`}{l.ended && ` · ended ${dmy(l.ended)}${l.ended_by ? ` (${l.ended_by})` : ""}`}</div></div>
          {l.status === "active" && <button type="button" className="pp-btn-o" disabled={busy} onClick={async () => { if (await post({ action: "end", link: l.id }) !== null) { load(); onChanged(); } }}>End</button>}
        </div>
      ))}
      {!pending ? (
        <form className="pp-stack-s" onSubmit={async (e) => {
          e.preventDefault();
          const r = await post({ action: "request", ...form });
          if (r) { setPending(r); setCode(""); }
        }}>
          <div className="pp-row" style={{ gap: 10, flexWrap: "wrap" }}>
            <label className="pp-xs pp-muted" style={{ display: "flex", flexDirection: "column", gap: 2 }}>Their mobile number
              <input className="pp-input" inputMode="numeric" maxLength={13} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required /></label>
            <label className="pp-xs pp-muted" style={{ display: "flex", flexDirection: "column", gap: 2 }}>Their UHID
              <input className="pp-input" value={form.uhid} onChange={(e) => setForm({ ...form, uhid: e.target.value })} placeholder="on their AIIMS card" /></label>
            <label className="pp-xs pp-muted" style={{ display: "flex", flexDirection: "column", gap: 2 }}>or birth date
              <input className="pp-input" type="date" value={form.born} onChange={(e) => setForm({ ...form, born: e.target.value })} /></label>
            <label className="pp-xs pp-muted" style={{ display: "flex", flexDirection: "column", gap: 2 }}>They are my
              <select className="pp-input" value={form.relation} onChange={(e) => setForm({ ...form, relation: e.target.value })} required>
                <option value="">Choose…</option>{s.relations.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
              </select></label>
          </div>
          <button className="pp-btn" style={{ alignSelf: "flex-start" }} disabled={busy || !form.phone || !form.relation || (!form.uhid && !form.born)}>Send them a code</button>
        </form>
      ) : (
        <div className="pp-subtle pp-stack-s">
          <div className="pp-sm">We sent a code to <b>{pending.name}</b>'s mobile ending {pending.phone}. Ask them for it (valid {pending.minutes} minutes).</div>
          {pending.test_code && <div className="pp-xs" style={{ color: "var(--amber-ink, #92400e)" }}>TEST: no SMS gateway yet, the code is <b>{pending.test_code}</b></div>}
          <div className="pp-row" style={{ gap: 8 }}>
            <input className="pp-input" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} placeholder="6-digit code" aria-label="Code" />
            <button type="button" className="pp-btn" disabled={busy || code.length !== 6} onClick={async () => {
              if (await post({ action: "confirm", link: pending.link, code }) !== null) { setPending(null); setForm({ phone: "", relation: "", uhid: "", born: "" }); load(); onChanged(); }
            }}>Link</button>
            <button type="button" className="pp-btn-o" onClick={() => setPending(null)}>Cancel</button>
          </div>
        </div>
      )}
      {s.manage_me.length > 0 && (
        <div className="pp-stack-s" style={{ marginTop: 6 }}>
          <div className="pp-sm" style={{ fontWeight: 600 }}>Who can manage your records</div>
          {s.manage_me.map((l) => (
            <div key={l.id} className="pp-subtle pp-between" style={{ alignItems: "center", gap: 8 }}>
              <div className="pp-sm">Mobile {l.head_phone} can manage <b>{l.patient.name}</b>'s records <span className="pp-muted">({STATUS[l.status] ?? l.status}{l.approved && ` since ${dmy(l.approved)}`})</span></div>
              {l.status === "active" && <button type="button" className="pp-btn-o" disabled={busy} onClick={async () => { if (await post({ action: "end", link: l.id }) !== null) load(); }}>End</button>}
            </div>
          ))}
        </div>
      )}
      {error && <div className="pp-sm" style={{ color: "var(--rose)" }}>{error}</div>}
    </section>
  );
}

export type Access = { day: string; first: string; last: string; count: number; areas: string[]; who: string; role: string };

function AccessRows({ rows }: { rows: Access[] }) {
  return (
    <ul className="pp-stack-s" style={{ listStyle: "none", padding: 0, margin: 0 }}>
      {rows.map((r, i) => (
        <li key={i} className="pp-subtle pp-sm">
          <b>{r.who}</b> <span className="pp-muted">· {r.role}</span>
          <div className="pp-xs pp-muted">{dmy(r.day)}, {hhmm(r.first)}{r.last !== r.first && `–${hhmm(r.last)}`} · {r.areas.join(", ")}</div>
        </li>
      ))}
    </ul>
  );
}

/** Portal Records tab: who opened my record. */
export function AccessLog({ patientId }: { patientId: string }) {
  const [d, setD] = useState<{ days: number; patients: { patient: { id: string }; log: Access[] }[] } | null>(null);
  useEffect(() => { portalApi<typeof d>("/api/care_quota/portal/access_log/").then(setD, () => undefined); }, []);
  if (!d) return null;
  const rows = d.patients.find((x) => x.patient.id === patientId)?.log ?? [];
  return (
    <details className="pp-card">
      <summary className="pp-h3" style={{ cursor: "pointer" }}>Who opened my record ({rows.length ? `${new Set(rows.map((r) => r.who)).size} staff` : "nobody"}, last {d.days} days)</summary>
      <p className="pp-xs pp-muted" style={{ margin: "8px 0" }}>
        Every time hospital staff open your record we note who, when and which part. Doctors, nurses and counter staff
        caring for you need to. If something looks wrong, tell the registration counter or write to the hospital's
        privacy officer. ABDM consent history appears here once ABDM is switched on.
      </p>
      {rows.length ? <AccessRows rows={rows} /> : <p className="pp-sm pp-muted">Nobody has opened your record in this time.</p>}
    </details>
  );
}

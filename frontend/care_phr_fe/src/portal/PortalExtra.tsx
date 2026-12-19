// Patient portal pieces added 15 Dec 2026: My appointments (cancel / reschedule), booking for an OPD / clinic
// (the default), and My AIIMS card. Backend: portal_extra.py.
import { useNavigate } from "@tanstack/react-router";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useMemo, useRef, useState } from "react";

import { btn, dmy, hhmm, input, istToday, portalApi, primaryBtn } from "../opdApi";
import { WaitlistJoin } from "./PortalAssistWaitlist";
import { PORTAL_LANGUAGES, type Lang, usePortalLang } from "./portalI18n";

export type PortalAppt = {
  id: string; status: string; note: string; slot_start: string; doctor: string; doctor_id: string | null;
  clinic: string; unit_id: string | null; department: string | null; facility: string; facility_name: string;
  can_cancel: boolean; can_reschedule: boolean;
};
type PastAppt = { id: string; status: string; note: string; slot_start: string; doctor: string; clinic: string;
  department: string | null };
type ApptList = { patients: { patient: { id: string; name: string }; appointments: PortalAppt[]; history?: PastAppt[] }[] };
const PAST_STATUS: Record<string, { text: string; cls: string }> = {
  cancelled: { text: "Cancelled", cls: "bg-red-100 text-red-800" },
  rescheduled: { text: "Rescheduled", cls: "bg-amber-100 text-amber-800" },
  fulfilled: { text: "Seen", cls: "bg-green-100 text-green-800" },
  checked_in: { text: "Checked in", cls: "bg-green-100 text-green-800" },
  in_consultation: { text: "Seen", cls: "bg-green-100 text-green-800" },
  noshow: { text: "Not attended", cls: "bg-gray-100 text-gray-700" },
  booked: { text: "Not attended", cls: "bg-gray-100 text-gray-700" },
};
type Unit = {
  id: string; name: string; code: string | null; facility: string; facility_name: string;
  sessions: { start: string; end: string; ended: boolean; doctors: number; left: number }[];
};

const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** Book with an OPD / clinic (the default): the patient gets its least busy doctor. With `reschedule`, the old
 *  appointment is cancelled once the new one is made. */
export function DepartmentBook({ patientId, reschedule, onDone }: {
  patientId: string; reschedule?: PortalAppt; onDone: (msg: string) => void;
}) {
  const [day, setDay] = useState(istToday());
  const [units, setUnits] = useState<Unit[] | null>(null);
  const [maxDays, setMaxDays] = useState(30);
  const [q, setQ] = useState(reschedule?.clinic ?? "");
  const [open, setOpen] = useState(false);
  const [unitKey, setUnitKey] = useState(reschedule?.unit_id ? `${reschedule.facility}|${reschedule.unit_id}` : "");
  const [start, setStart] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [consulted, setConsulted] = useState<string[]>([]);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (reschedule) return;
    portalApi<ApptList>("/api/care_quota/portal/appointments/")
      .then((d) => {
        const block = d.patients.find((p) => p.patient.id === patientId);
        if (!block) return;
        const names: string[] = [];
        for (const a of [...(block.history ?? []), ...(block.appointments ?? [])]) {
          const label = (a.clinic || a.department || "").trim();
          if (label && !names.includes(label)) names.push(label);
        }
        setConsulted(names.slice(0, 8));
      })
      .catch(() => {});
  }, [patientId, reschedule]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  useEffect(() => {
    let live = true;
    setUnits(null); setStart(""); setError(null);
    portalApi<{ units: Unit[]; max_days: number }>(`/api/care_quota/portal/department/sessions/?date=${day}`)
      .then((d) => { if (live) { setUnits(d.units); setMaxDays(d.max_days); } },
        (e) => { if (live) setError((e as Error).message); });
    return () => { live = false; };
  }, [day]);

  const shown = useMemo(() => (units ?? []).filter((u) =>
    !q || `${u.name} ${u.code ?? ""}`.toLowerCase().includes(q.toLowerCase())), [units, q]);
  const unit = units?.find((u) => `${u.facility}|${u.id}` === unitKey);
  const many = new Set((units ?? []).map((u) => u.facility)).size > 1;

  const book = async () => {
    if (!unit || !start) return;
    setBusy(true); setError(null);
    try {
      const b = await portalApi<{ slot_start: string; doctor: string; clinic: string }>("/api/care_quota/portal/department/book/", {
        method: "POST",
        body: JSON.stringify({ patient: patientId, facility: unit.facility, unit: unit.id, start, reschedule: reschedule?.id }),
      });
      onDone(`${reschedule ? "Rescheduled" : "Booked"}: ${b.clinic}, ${dmy(b.slot_start)} at ${hhmm(b.slot_start)} with ${b.doctor}.`);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };

  const labelOf = (u: Unit) => `${u.name}${u.code ? ` (${u.code})` : ""}${many ? ` · ${u.facility_name}` : ""}`;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs text-gray-600">Date
          <input type="date" className={`${input} block`} value={day} min={istToday()} max={addDays(istToday(), maxDays)}
            onChange={(e) => setDay(e.target.value || istToday())} />
        </label>
      </div>
      {!reschedule && consulted.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-xs font-medium text-gray-700">Follow-up with an OPD / clinic you have consulted</div>
          <div className="flex flex-wrap gap-2">
            {consulted.map((name) => {
              const matched = (units ?? []).find((u) => u.name.toLowerCase() === name.toLowerCase() || name.toLowerCase().includes(u.name.toLowerCase()));
              const active = matched ? `${matched.facility}|${matched.id}` === unitKey : false;
              return (
                <button
                  key={name}
                  type="button"
                  className={`pp-filter ${active ? "" : ""}`}
                  aria-pressed={active}
                  onClick={() => {
                    if (matched) {
                      setUnitKey(`${matched.facility}|${matched.id}`);
                      setQ(labelOf(matched));
                      setStart("");
                      setOpen(false);
                    } else {
                      setUnitKey("");
                      setQ(name);
                      setStart("");
                      setOpen(true);
                    }
                  }}
                >
                  {name}
                </button>
              );
            })}
          </div>
        </div>
      )}
      <div ref={boxRef} className="relative">
        <label className="block text-xs text-gray-600">OPD / clinic
          <input
            type="text"
            role="combobox"
            aria-expanded={open}
            aria-autocomplete="list"
            className={`${input} block w-full`}
            disabled={!!reschedule?.unit_id}
            value={unit && !open ? labelOf(unit) : q}
            placeholder={units ? (units.length ? "Type to search or choose the OPD / clinic (e.g. Cardiology)" : "No OPD / clinic sessions on this day") : "Loading…"}
            onFocus={() => {
              if (!reschedule?.unit_id) {
                if (unit) setQ("");
                setOpen(true);
              }
            }}
            onChange={(e) => {
              setQ(e.target.value);
              setUnitKey("");
              setStart("");
              setOpen(true);
            }}
          />
        </label>
        {open && !reschedule?.unit_id && units && (
          <ul role="listbox" className="absolute z-30 mt-1 max-h-56 w-full overflow-y-auto rounded-lg border border-gray-200 bg-white py-1 text-sm shadow-lg">
            {shown.length ? shown.map((u) => {
              const k = `${u.facility}|${u.id}`;
              const active = k === unitKey;
              return (
                <li key={k} role="option" aria-selected={active}>
                  <button
                    type="button"
                    className={`block w-full px-3 py-2 text-left hover:bg-gray-100 ${active ? "bg-primary-50 font-semibold text-primary-700" : "text-gray-800"}`}
                    onClick={() => {
                      setUnitKey(k);
                      setQ(labelOf(u));
                      setStart("");
                      setOpen(false);
                    }}
                  >
                    {labelOf(u)}
                  </button>
                </li>
              );
            }) : (
              <li className="px-3 py-2 text-xs text-gray-500">No matching OPD / clinic on this day.</li>
            )}
          </ul>
        )}
      </div>
      {reschedule?.unit_id && units && !unit && <p className="text-sm text-gray-600">{reschedule.clinic} has no session on this day. Choose another date.</p>}
      {unit && (
        <div className="flex flex-wrap gap-2">
          {unit.sessions.map((s) => (
            <button key={s.start} type="button" disabled={s.ended || s.left === 0} onClick={() => setStart(s.start)}
              className={"rounded border px-3 py-2 text-left text-sm " + (start === s.start
                ? "border-green-600 bg-green-50 text-green-800"
                : !s.ended && s.left ? "border-gray-300 bg-white text-gray-800" : "border-gray-200 bg-gray-100 text-gray-400")}>
              <span className="block font-semibold">{hhmm(s.start)}–{hhmm(s.end)}</span>
              <span className="block text-xs">{s.ended ? "Over" : s.left ? `${s.left} places` : "Full"}</span>
            </button>
          ))}
        </div>
      )}
      {unit && !reschedule && <WaitlistJoin patientId={patientId} unit={unit} day={day} onJoined={onDone} />}
      {unit && start && (
        <button className={primaryBtn} disabled={busy} onClick={book}>
          {busy ? "Booking…" : reschedule ? `Move my appointment to ${dmy(start)}` : `Book ${unit.name} on ${dmy(start)}`}
        </button>
      )}
      <p className="text-xs text-gray-500">You get the earliest free time in that session with the doctor who has the fewest
        patients. Your exact time is shown after booking.</p>
      {error && <p className="text-sm text-red-700">{error}</p>}
    </div>
  );
}

/** My appointments: today's and later ones, with Reschedule and Cancel; then past and cancelled ones. */
export function MyAppointments({ patientId, onChanged }: { patientId?: string; onChanged?: () => void }) {
  const navigate = useNavigate();
  const [data, setData] = useState<ApptList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [moving, setMoving] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = () => portalApi<ApptList>("/api/care_quota/portal/appointments/").then(setData, (e) => setError((e as Error).message));
  useEffect(() => { load(); }, []);

  const cancel = async (a: PortalAppt) => {
    setBusy(true); setError(null);
    try {
      await portalApi("/api/care_quota/portal/appointments/cancel/", { method: "POST", body: JSON.stringify({ appointment: a.id }) });
      setNotice(`Cancelled: ${a.clinic}, ${dmy(a.slot_start)} at ${hhmm(a.slot_start)}.`);
      setAsking(null);
      await load(); onChanged?.();
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };

  if (!data) return error ? <p className="text-sm text-red-700">{error}</p> : <p className="text-sm text-gray-500">Loading…</p>;
  const blocks = data.patients.filter((b) => !patientId || b.patient.id === patientId);
  return (
    <div className="space-y-4">
      {notice && <p className="rounded border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">{notice}</p>}
      {error && <p className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {blocks.map((b) => (
        <div key={b.patient.id} className="space-y-2">
          {data.patients.length > 1 && !patientId && <h3 className="text-sm font-semibold text-gray-800">{b.patient.name}</h3>}
          {!b.appointments.length && <p className="text-sm text-gray-500">No upcoming appointments.</p>}
          {b.appointments.map((a) => (
            <div key={a.id} className="rounded-lg border border-gray-200 bg-white p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-gray-900">{dmy(a.slot_start)} · {hhmm(a.slot_start)}</div>
                  <div className="text-sm text-gray-800">{a.department ? `${a.department} / ` : ""}{a.clinic}</div>
                  <div className="text-xs text-gray-600">{a.doctor}{a.status === "checked_in" ? " · checked in" : ""}</div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {a.can_reschedule && (
                    <button className={btn} onClick={() => { setMoving(moving === a.id ? null : a.id); setAsking(null); setNotice(null); }}>
                      {moving === a.id ? "Close" : "Reschedule"}
                    </button>
                  )}
                  {a.can_cancel && (
                    <button className={`${btn} text-red-700`} onClick={() => { setAsking(asking === a.id ? null : a.id); setMoving(null); setNotice(null); }}>
                      Cancel
                    </button>
                  )}
                </div>
              </div>
              {asking === a.id && (
                <div className="mt-3 flex flex-wrap items-center gap-2 rounded border border-red-200 bg-red-50 p-2 text-sm text-red-900">
                  Cancel this appointment? This cannot be undone.
                  <button className={`${primaryBtn} bg-red-700 hover:bg-red-800`} disabled={busy} onClick={() => cancel(a)}>
                    {busy ? "Cancelling…" : "Yes, cancel it"}
                  </button>
                  <button className={btn} onClick={() => setAsking(null)}>No, keep it</button>
                </div>
              )}
              {moving === a.id && (
                <div className="mt-3 space-y-2 rounded border border-gray-200 bg-gray-50 p-3">
                  {a.unit_id ? (
                    <DepartmentBook patientId={b.patient.id} reschedule={a}
                      onDone={(m) => { setMoving(null); setNotice(m); load(); onChanged?.(); }} />
                  ) : <p className="text-sm text-gray-600">Choose a new time with the same doctor.</p>}
                  {a.doctor_id && (
                    <button className="text-sm font-medium text-primary-700 hover:underline"
                      onClick={() => navigate({ to: `/facility/${a.facility}/appointments/${a.doctor_id}/reschedule/${a.id}` as string })}>
                      {a.unit_id ? `Or keep ${a.doctor} and choose a time →` : `Choose a time with ${a.doctor} →`}
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
          {!!b.history?.length && (() => {
            const past = b.history.filter((a) => a.status !== "cancelled" && a.status !== "rescheduled");
            const rescheduled = b.history.filter((a) => a.status === "rescheduled");
            const cancelled = b.history.filter((a) => a.status === "cancelled");
            const renderGroup = (title: string, rows: PastAppt[]) => rows.length > 0 && (
              <div className="space-y-1 pt-3">
                <h3 className="text-sm font-semibold text-gray-800">{title}</h3>
                <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200 bg-white">
                  {rows.map((a) => {
                    const st = PAST_STATUS[a.status] ?? { text: a.status, cls: "bg-gray-100 text-gray-700" };
                    return (
                      <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                        <div>
                          <span className="font-medium text-gray-900">{dmy(a.slot_start)} · {hhmm(a.slot_start)}</span>
                          <span className="text-gray-700"> · {a.department ? `${a.department} / ` : ""}{a.clinic}</span>
                          {a.doctor && <span className="text-xs text-gray-500"> · {a.doctor}</span>}
                        </div>
                        <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${st.cls}`}>{st.text}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
            return (
              <>
                {renderGroup("Past appointments", past)}
                {renderGroup("Rescheduled appointments", rescheduled)}
                {renderGroup("Cancelled appointments", cancelled)}
              </>
            );
          })()}
        </div>
      ))}
    </div>
  );
}

export type CardPatient = { id: string; uhid: string; name: string; gender: string; age: number | null;
  date_of_birth: string | null; year_of_birth: number | null; blood_group: string | null; phone: string; address: string;
  pincode: number | null; registered: string | null; photo?: string | null };
export type CardData = { hospital: string; patients: CardPatient[] };
const SEX: Record<string, string> = { male: "Male", female: "Female", transgender: "Transgender", non_binary: "Non-binary" };
const BLOOD: Record<string, string> = {
  A_negative: "A−", A_positive: "A+", B_negative: "B−", B_positive: "B+", AB_negative: "AB−", AB_positive: "AB+",
  O_negative: "O−", O_positive: "O+", unknown: "Not known",
};

/** Prints one card (the element's own inline styles) in a small window of its own. */
export function printCard(el: HTMLElement | null) {
  const w = window.open("", "_blank", "width=720,height=520");
  if (!el || !w) return;
  w.opener = null;
  w.document.write(`<!doctype html><html><head><title>AIIMS card</title><style>body{margin:24px;font-family:Arial,sans-serif}
    @media print{body{margin:0}}</style></head><body>${el.outerHTML}</body></html>`);
  w.document.close();
  w.focus();
  w.print();
}

/** The AIIMS registration card: inline styles only, so it prints the same in a window of its own. */
export function CardFace({ hospital, p, innerRef }: {
  hospital: string; p: CardPatient; innerRef?: (el: HTMLDivElement | null) => void;
}) {
  const line = (k: string, v: string | null | undefined) => v ? (
    <tr><td style={{ color: "#555", padding: "2px 10px 2px 0", verticalAlign: "top", whiteSpace: "nowrap" }}>{k}</td>
      <td style={{ color: "#111", padding: "2px 0", fontWeight: 600 }}>{v}</td></tr>) : null;
  return (
    <div ref={innerRef}
      style={{ width: 520, maxWidth: "100%", border: "2px solid #7a1f1f", borderRadius: 12, overflow: "hidden",
        background: "#fff", fontFamily: "Arial, sans-serif", boxShadow: "0 1px 3px rgba(0,0,0,.12)" }}>
      <div style={{ background: "#7a1f1f", color: "#fff", padding: "10px 14px" }}>
        <div style={{ fontSize: 16, fontWeight: 700 }}>{hospital}</div>
        <div style={{ fontSize: 12, opacity: 0.9 }}>Patient registration card</div>
      </div>
      <div style={{ display: "flex", gap: 14, padding: 14, alignItems: "flex-start" }}>
        {p.photo ? (
          <img src={p.photo} alt={`Photo of ${p.name}`}
            style={{ width: 96, height: 120, flex: "none", objectFit: "cover", border: "1px solid #ccc", borderRadius: 6 }} />
        ) : (
          <div style={{ width: 96, height: 120, flex: "none", border: "1px dashed #999", borderRadius: 6, display: "flex",
            alignItems: "center", justifyContent: "center", textAlign: "center", color: "#888", fontSize: 11, background: "#fafafa" }}>
            Photo
          </div>
        )}
        <div style={{ flex: 1, minWidth: 0, fontSize: 13 }}>
          <div style={{ fontSize: 11, color: "#555" }}>UHID</div>
          <div style={{ fontSize: 22, fontWeight: 700, letterSpacing: 1, color: "#111", fontVariantNumeric: "tabular-nums" }}>{p.uhid}</div>
          <table style={{ marginTop: 6, borderCollapse: "collapse" }}>
            <tbody>
              {line("Name", p.name)}
              {line("Age / sex", `${p.age ?? "—"} y / ${SEX[p.gender] ?? p.gender}`)}
              {line("Date of birth", p.date_of_birth ? dmy(p.date_of_birth) : p.year_of_birth ? `Year ${p.year_of_birth}` : null)}
              {line("Blood group", p.blood_group ? BLOOD[p.blood_group] ?? p.blood_group : null)}
              {line("Mobile", p.phone)}
              {line("Address", [p.address, p.pincode || null].filter(Boolean).join(" - "))}
              {line("Registered", p.registered ? dmy(p.registered) : null)}
            </tbody>
          </table>
        </div>
        <div style={{ flex: "none", textAlign: "center" }}>
          {/* the UHID only: CARE's patient search looks it up as if typed (the counter needs no patient-record rights) */}
          <QRCodeSVG value={p.uhid} size={96} />
          <div style={{ fontSize: 10, color: "#555", marginTop: 2 }}>Scan at the counter</div>
        </div>
      </div>
    </div>
  );
}

/** My AIIMS card: a registration card with the UHID and a QR code, to show or print. */
export function AimsCard({ patientId }: { patientId?: string }) {
  const [data, setData] = useState<CardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const refs = useRef<Record<string, HTMLDivElement | null>>({});
  useEffect(() => { portalApi<CardData>("/api/care_quota/portal/card/").then(setData, (e) => setError((e as Error).message)); }, []);

  if (!data) return error ? <p className="text-sm text-red-700">{error}</p> : <p className="text-sm text-gray-500">Loading…</p>;
  const rows = data.patients.filter((p) => !patientId || p.id === patientId);
  return (
    <div className="space-y-6">
      {rows.map((p) => (
        <div key={p.id} className="space-y-2">
          <CardFace hospital={data.hospital} p={p} innerRef={(el) => { refs.current[p.id] = el; }} />
          <div className="flex gap-2">
            <button className={btn} onClick={() => printCard(refs.current[p.id])}>Print card</button>
          </div>
        </div>
      ))}
      <p className="text-xs text-gray-500">Show this card at the registration counter.{rows.some((p) => !p.photo) ? " The photo is added at the hospital." : ""}</p>
    </div>
  );
}

/** My Profile tab: displays all demographic and contact information about the patient. */
export function PatientProfileCard({ patientId, abha }: {
  patientId: string;
  abha?: { abha_number?: string | null; abha_address?: string | null };
}) {
  const [lang, setLang] = usePortalLang();
  const [data, setData] = useState<CardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    portalApi<CardData>("/api/care_quota/portal/card/").then(setData, (e) => setError((e as Error).message));
  }, [patientId]);

  if (!data) return error ? <p className="pp-sm" style={{ color: "var(--rose)" }}>{error}</p> : <p className="pp-sm pp-muted">Loading…</p>;
  const p = data.patients.find((x) => x.id === patientId) ?? data.patients[0];
  if (!p) return <p className="pp-sm pp-muted">Profile details unavailable.</p>;

  const fields: [string, string][] = [
    ["Full name", p.name],
    ["UHID", p.uhid || "—"],
    ["Gender", SEX[p.gender] ?? (p.gender || "—")],
    ["Date of birth", p.date_of_birth ? dmy(p.date_of_birth) : p.year_of_birth ? `Year ${p.year_of_birth}` : "—"],
    ["Age", p.age != null ? `${p.age} years` : "—"],
    ["Blood group", p.blood_group ? BLOOD[p.blood_group] ?? p.blood_group : "—"],
    ["Mobile number", p.phone || "—"],
    ["Address", [p.address, p.pincode || null].filter(Boolean).join(" - ") || "—"],
    ["Registered on", p.registered ? dmy(p.registered) : "—"],
    ["Hospital", data.hospital || "AIIMS-CARE"],
    ...(abha?.abha_number ? [["ABHA number", abha.abha_number] as [string, string]] : []),
    ...(abha?.abha_address ? [["ABHA address", abha.abha_address] as [string, string]] : []),
  ];

  return (
    <div className="pp-stack">
      <section className="pp-card pp-stack">
        <div className="pp-between" style={{ alignItems: "center" }}>
          <div>
            <h3 className="pp-h3">Demographic & contact details</h3>
            <p className="pp-xs pp-muted" style={{ margin: "2px 0 0" }}>
              To update your demographic or contact details, please visit the hospital registration desk with your AIIMS card.
            </p>
          </div>
          {p.photo && (
            <img src={p.photo} alt={p.name}
              style={{ width: 64, height: 80, objectFit: "cover", borderRadius: 10, border: "1px solid var(--border)" }} />
          )}
        </div>
        <div className="pp-grid2">
          {fields.map(([label, val]) => (
            <div key={label} className="pp-subtle">
              <div className="pp-xs pp-muted">{label}</div>
              <div className="pp-sm" style={{ fontWeight: 700, marginTop: 2 }}>{val}</div>
            </div>
          ))}
          <div className="pp-subtle">
            <label className="pp-xs pp-muted" htmlFor="pp-pref-lang">Preferred language</label>
            <select id="pp-pref-lang" data-no-translate className="pp-input" style={{ display: "block", width: "100%", marginTop: 4 }}
              value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
              {PORTAL_LANGUAGES.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
            </select>
          </div>
        </div>
      </section>
      <section className="pp-card">
        <h3 className="pp-h3" style={{ marginBottom: 12 }}>My AIIMS card</h3>
        <div className="pp-paper"><AimsCard patientId={p.id} /></div>
      </section>
    </div>
  );
}

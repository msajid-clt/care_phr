// Patient portal: bills and online payment, my medical records, tests done at an outside facility, and ABHA (ABDM).
// Backend: care_quota payments.py, records.py, integrations.py.
import { useEffect, useState } from "react";

import { btn, dmy, portalApi, portalUpload, primaryBtn } from "../opdApi";
import { Receipts } from "./PortalAdmission";

const rupees = (n: number) => `₹${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const errText = (e: unknown) => (e as Error).message;

function Loading({ error }: { error: string | null }) {
  return error ? <p className="text-sm text-red-700">{error}</p> : <p className="text-sm text-gray-500">Loading…</p>;
}

/** The "not active" notice of an integration the hospital has not switched on. */
export function NotActive({ message, children }: { message: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
      <strong>{message}.</strong> {children}
    </div>
  );
}

// ---------------------------------------------------------------- bills and payment

type Bill = {
  id: string; number: string | null; title: string | null; status: "issued" | "balanced"; date: string;
  facility_name: string; total: number; paid: number; balance: number;
  items: { title: string; quantity: string | number | null; total: number }[];
};
type BillsData = {
  payment: { active: boolean; message: string; mode?: string; methods: { key: string; label: string }[] };
  patients: {
    patient: { id: string; name: string };
    pending: { id: string; title: string; quantity: number; total: number; date: string; facility_name: string; account: string | null }[];
    pending_total: number; bills: Bill[]; due_total: number;
    payments: { id: string; invoice: string | null; kind?: string; amount: number; method: string; status: string; test: boolean; ref: string; at: string }[];
  }[];
};

// What is paid: an issued bill ({invoice}) or the services not yet on a bill on one account ({patient, account}),
// which the server first puts on a bill.
export type PayTarget = { key: string; amount: number; body: Record<string, string> };

export function Checkout({ target, methods, onDone, onClose }: {
  target: PayTarget; methods: { key: string; label: string }[]; onDone: (msg: string) => void; onClose: () => void;
}) {
  const [method, setMethod] = useState(methods[0]?.key ?? "");
  const [pay, setPay] = useState<{ payment: string; amount: number; test: boolean; method: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = async () => {
    setBusy(true); setError(null);
    try {
      setPay(await portalApi("/api/care_quota/portal/pay/start/", { method: "POST", body: JSON.stringify({ ...target.body, method }) }));
    } catch (e) { setError(errText(e)); } finally { setBusy(false); }
  };
  const finish = async (outcome: "success" | "failure") => {
    if (!pay) return;
    setBusy(true); setError(null);
    try {
      const r = await portalApi<{ status: string; ref: string }>("/api/care_quota/portal/pay/complete/",
        { method: "POST", body: JSON.stringify({ payment: pay.payment, outcome }) });
      if (r.status === "paid") onDone(`Paid ${rupees(pay.amount)} by ${pay.method}. Reference ${r.ref}.`);
      else { setError(`The payment did not go through (reference ${r.ref}). Nothing was taken. You can try again.`); setPay(null); }
    } catch (e) { setError(errText(e)); } finally { setBusy(false); }
  };

  return (
    <div className="mt-3 space-y-3 rounded-lg border border-primary-200 bg-primary-50 p-3">
      {!pay ? (
        <>
          <div className="text-sm font-semibold text-gray-900">Pay {rupees(target.amount)}</div>
          <fieldset className="flex flex-wrap gap-2">
            <legend className="sr-only">Payment mode</legend>
            {methods.map((m) => (
              <label key={m.key} className={`cursor-pointer rounded border px-3 py-2 text-sm ${method === m.key ? "border-primary-600 bg-white font-semibold" : "border-gray-300 bg-white"}`}>
                <input type="radio" name={`m-${target.key}`} className="mr-2" checked={method === m.key} onChange={() => setMethod(m.key)} />
                {m.label}
              </label>
            ))}
          </fieldset>
          <div className="flex gap-2">
            <button className={primaryBtn} disabled={busy || !method} onClick={start}>{busy ? "Starting…" : "Continue to pay"}</button>
            <button className={btn} onClick={onClose}>Cancel</button>
          </div>
        </>
      ) : (
        <div className="space-y-2">
          {pay.test && (
            <p className="rounded border border-amber-300 bg-amber-50 px-2 py-1 text-xs text-amber-900">
              Test payment gateway: no money moves. A live payment provider is not connected yet.
            </p>
          )}
          <div className="text-sm text-gray-900">Paying <strong>{rupees(pay.amount)}</strong> by <strong>{pay.method}</strong>.</div>
          <div className="flex flex-wrap gap-2">
            <button className={primaryBtn} disabled={busy} onClick={() => finish("success")}>{busy ? "Paying…" : "Approve payment"}</button>
            <button className={btn} disabled={busy} onClick={() => finish("failure")}>Decline (test a failed payment)</button>
          </div>
        </div>
      )}
      {error && <p className="text-sm text-red-700">{error}</p>}
    </div>
  );
}

export function BillsAndPayments({ patientId }: { patientId?: string }) {
  const [data, setData] = useState<BillsData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [paying, setPaying] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const load = () => portalApi<BillsData>("/api/care_quota/portal/bills/").then(setData, (e) => setError(errText(e)));
  useEffect(() => { load(); }, []);
  if (!data) return <Loading error={error} />;

  return (
    <div className="space-y-5">
      {notice && <p className="rounded border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">{notice}</p>}
      {!data.payment.active && <NotActive message={data.payment.message}>You can pay at the hospital's billing counter.</NotActive>}
      {data.patients.filter((b) => !patientId || b.patient.id === patientId).map((b) => {
        const due = b.bills.filter((x) => x.status === "issued" && x.balance > 0);
        const paid = b.bills.filter((x) => !(x.status === "issued" && x.balance > 0));
        // Services ordered but not on a bill yet, by account (one bill per account).
        const groups = Object.values(b.pending.reduce<Record<string, { account: string | null; items: typeof b.pending; total: number }>>((acc, c) => {
          const k = c.account ?? "none";
          acc[k] ??= { account: c.account, items: [], total: 0 };
          acc[k].items.push(c); acc[k].total += Number(c.total);
          return acc;
        }, {}));
        const toPay = b.due_total + b.pending_total;
        const groupRow = (g: (typeof groups)[number]) => {
          const key = `pending-${g.account ?? "none"}`;
          return (
            <li key={key} className="py-2">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-gray-900">Services not yet billed</div>
                  <div className="text-xs text-gray-600">{g.items.length} item{g.items.length === 1 ? "" : "s"} · ordered for you</div>
                </div>
                <div className="text-right">
                  <div className="text-sm font-semibold tabular-nums">{rupees(g.total)}</div>
                  <div className="text-xs font-medium text-red-700 tabular-nums">To pay {rupees(g.total)}</div>
                </div>
              </div>
              <ul className="mt-2 space-y-0.5 rounded bg-gray-50 p-2 text-xs text-gray-700">
                {g.items.map((c) => (
                  <li key={c.id} className="flex justify-between gap-2">
                    <span>{c.title}{c.quantity !== 1 ? ` × ${c.quantity}` : ""} · {dmy(c.date)}</span>
                    <span className="tabular-nums">{rupees(c.total)}</span>
                  </li>
                ))}
              </ul>
              {!g.account ? <p className="mt-1 text-xs text-gray-500">Pay these at the billing counter.</p>
                : data.payment.active && paying !== key && (
                  <button className={`${primaryBtn} mt-2`} onClick={() => { setPaying(key); setNotice(null); }}>Pay {rupees(g.total)} online</button>
                )}
              {paying === key && g.account && (
                <Checkout target={{ key, amount: g.total, body: { patient: b.patient.id, account: g.account } }} methods={data.payment.methods}
                  onClose={() => setPaying(null)} onDone={(m) => { setPaying(null); setNotice(m); load(); }} />
              )}
            </li>
          );
        };
        const billRow = (x: Bill) => (
          <li key={x.id} className="py-2">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <button className="text-left" onClick={() => setOpen(open === x.id ? null : x.id)}>
                <div className="text-sm font-semibold text-gray-900">{x.number || "Bill"} · {dmy(x.date)}</div>
                <div className="text-xs text-gray-600">{x.title || x.facility_name} · {x.items.length} item{x.items.length === 1 ? "" : "s"} · {open === x.id ? "hide" : "show"} details</div>
              </button>
              <div className="text-right">
                <div className="text-sm font-semibold tabular-nums">{rupees(x.total)}</div>
                {x.balance > 0
                  ? <div className="text-xs font-medium text-red-700 tabular-nums">To pay {rupees(x.balance)}</div>
                  : <div className="text-xs font-medium text-green-700">Paid</div>}
              </div>
            </div>
            {open === x.id && (
              <ul className="mt-2 space-y-0.5 rounded bg-gray-50 p-2 text-xs text-gray-700">
                {x.items.map((i, n) => (
                  <li key={n} className="flex justify-between gap-2"><span>{i.title}{i.quantity && Number(i.quantity) !== 1 ? ` × ${Number(i.quantity)}` : ""}</span><span className="tabular-nums">{rupees(i.total)}</span></li>
                ))}
                {x.paid > 0 && <li className="flex justify-between border-t border-gray-200 pt-1"><span>Paid so far</span><span className="tabular-nums">{rupees(x.paid)}</span></li>}
              </ul>
            )}
            {x.balance > 0 && data.payment.active && paying !== x.id && (
              <button className={`${primaryBtn} mt-2`} onClick={() => { setPaying(x.id); setNotice(null); }}>Pay {rupees(x.balance)} online</button>
            )}
            {paying === x.id && (
              <Checkout target={{ key: x.id, amount: x.balance, body: { invoice: x.id } }} methods={data.payment.methods} onClose={() => setPaying(null)}
                onDone={(m) => { setPaying(null); setNotice(m); load(); }} />
            )}
          </li>
        );
        return (
          <div key={b.patient.id} className="space-y-4">
            {data.patients.length > 1 && !patientId && <h3 className="text-sm font-semibold">{b.patient.name}</h3>}
            <section className="space-y-1">
              <h3 className="text-sm font-semibold text-gray-800">To pay {toPay > 0 && <span className="text-red-700">· {rupees(toPay)}</span>}</h3>
              {due.length || groups.length ? (
                <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200 bg-white px-3">{due.map(billRow)}{groups.map(groupRow)}</ul>
              ) : <p className="text-sm text-gray-500">Nothing to pay.</p>}
            </section>
            {paid.length > 0 && (
              <section className="space-y-1">
                <h3 className="text-sm font-semibold text-gray-800">Paid bills</h3>
                <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200 bg-white px-3">{paid.map(billRow)}</ul>
              </section>
            )}
            <Receipts patientId={b.patient.id} />
            {b.payments.length > 0 && (
              <section className="space-y-1">
                <h3 className="text-sm font-semibold text-gray-800">My online payments</h3>
                <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200 bg-white px-3 text-sm">
                  {b.payments.map((o) => (
                    <li key={o.id} className="flex flex-wrap justify-between gap-2 py-1.5">
                      <span>{dmy(o.at)} · {o.method}{o.ref ? ` · ${o.ref}` : ""}{o.test ? " · test" : ""}</span>
                      <span className="tabular-nums">{rupees(o.amount)} · <span className={o.status === "paid" ? "text-green-700" : "text-gray-600"}>{o.status === "paid" ? "Paid" : o.status === "failed" ? "Failed" : o.status === "abandoned" ? "Not completed" : "Started"}</span></span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- my records

type FileRow = { id: string; name: string; kind: string; by_patient: boolean; patient_provided?: boolean; fhir_hi_type?: string; date: string; type: string | null; url: string | null };
type RecordsData = { kinds: { key: string; label: string }[]; patients: { patient: { id: string; name: string }; files: FileRow[] }[] };
type WellnessEntry = {
  id: string; category: string; category_label: string; title: string; value: string; unit: string; notes: string;
  observed_on: string; date: string; fhir_hi_type: string; patient_provided: boolean; url: string | null;
  fhir_bundle?: Record<string, unknown>;
};
type WellnessData = {
  categories: { key: string; label: string }[];
  patients: { patient: { id: string; name: string }; entries: WellnessEntry[] }[];
};

const ACCEPT = ".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png";

function FileLink({ f }: { f: FileRow }) {
  return f.url ? <a className="font-medium text-primary-700 hover:underline" href={f.url} target="_blank" rel="noreferrer">{f.name}</a>
    : <span className="font-medium">{f.name}</span>;
}

export function MyRecords({ patientId }: { patientId?: string }) {
  const [data, setData] = useState<RecordsData | null>(null);
  const [wellness, setWellness] = useState<WellnessData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<{ kind: string; title: string; file: File | null }>({ kind: "", title: "", file: null });
  const [wForm, setWForm] = useState({ category: "vital", title: "", value: "", unit: "", notes: "", observed_on: "" });
  const [busy, setBusy] = useState(false);
  const [wBusy, setWBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [wNotice, setWNotice] = useState<string | null>(null);
  const [wError, setWError] = useState<string | null>(null);
  const [openBundle, setOpenBundle] = useState<string | null>(null);
  const [inputKey, setInputKey] = useState(0);
  const load = () => Promise.all([
    portalApi<RecordsData>("/api/care_quota/portal/records/").then(setData),
    portalApi<WellnessData>("/api/care_quota/portal/wellness/").then(setWellness).catch(() => setWellness(null)),
  ]).catch((e) => setError(errText(e)));
  useEffect(() => { load(); }, []);
  if (!data) return <Loading error={error} />;
  const blocks = data.patients.filter((b) => !patientId || b.patient.id === patientId);

  const upload = async (pid: string) => {
    if (!form.file || !form.kind) return;
    setBusy(true); setError(null); setNotice(null);
    const fd = new FormData();
    fd.append("patient", pid); fd.append("kind", form.kind); fd.append("title", form.title); fd.append("file", form.file);
    try {
      await portalUpload("/api/care_quota/portal/records/", fd);
      setNotice("Uploaded. Your doctors can see it in your record.");
      setForm({ kind: "", title: "", file: null }); setInputKey((k) => k + 1);
      await load();
    } catch (e) { setError(errText(e)); } finally { setBusy(false); }
  };

  const saveWellness = async (pid: string) => {
    if (!wForm.title.trim()) return;
    setWBusy(true); setWError(null); setWNotice(null);
    try {
      await portalApi("/api/care_quota/portal/wellness/", {
        method: "POST",
        body: JSON.stringify({ patient: pid, ...wForm }),
      });
      setWNotice("Saved as a patient-provided WellnessRecord in your AIIMS-CARE chart.");
      setWForm({ category: wForm.category, title: "", value: "", unit: "", notes: "", observed_on: "" });
      await load();
    } catch (e) { setWError(errText(e)); } finally { setWBusy(false); }
  };

  const removeWellness = async (id: string) => {
    setWBusy(true); setWError(null);
    try {
      await portalApi(`/api/care_quota/portal/wellness/?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      await load();
    } catch (e) { setWError(errText(e)); } finally { setWBusy(false); }
  };

  return (
    <div className="space-y-5">
      {blocks.map((b) => {
        const wBlock = wellness?.patients.find((w) => w.patient.id === b.patient.id);
        return (
        <div key={b.patient.id} className="space-y-4">
          <form className="space-y-2 rounded-lg border border-gray-200 bg-white p-3" onSubmit={(e) => { e.preventDefault(); upload(b.patient.id); }}>
            <div className="text-sm font-semibold text-gray-900">Upload a document</div>
            <div className="grid gap-2 sm:grid-cols-3">
              <label className="text-sm">What is it?
                <select className="mt-1 block w-full rounded border border-gray-300 px-2 py-1.5" value={form.kind}
                  onChange={(e) => setForm({ ...form, kind: e.target.value })} required>
                  <option value="">Choose…</option>
                  {data.kinds.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
                </select>
              </label>
              <label className="text-sm">Title (optional)
                <input className="mt-1 block w-full rounded border border-gray-300 px-2 py-1.5" value={form.title} maxLength={120}
                  placeholder="e.g. Blood test, City Lab, Nov 2026" onChange={(e) => setForm({ ...form, title: e.target.value })} />
              </label>
              <label className="text-sm">File (PDF, JPEG or PNG, up to 10 MB)
                <input key={inputKey} type="file" accept={ACCEPT} className="mt-1 block w-full text-sm" required
                  onChange={(e) => setForm({ ...form, file: e.target.files?.[0] ?? null })} />
              </label>
            </div>
            <button className={primaryBtn} disabled={busy || !form.file || !form.kind}>{busy ? "Uploading…" : "Upload"}</button>
            {notice && <p className="text-sm text-green-700">{notice}</p>}
            {error && <p className="text-sm text-red-700">{error}</p>}
          </form>
          {b.files.length ? (
            <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200 bg-white px-3 text-sm">
              {b.files.map((f) => (
                <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <FileLink f={f} />
                    {(f.patient_provided || f.by_patient) && (
                      <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-800 ring-1 ring-amber-200">
                        Patient-provided
                      </span>
                    )}
                    {f.fhir_hi_type && (
                      <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[11px] font-medium text-sky-800 ring-1 ring-sky-200">
                        {f.fhir_hi_type}
                      </span>
                    )}
                  </div>
                  <span className="text-xs text-gray-500">{f.kind} · {dmy(f.date)} · {f.by_patient ? "uploaded by you" : "from the hospital"}</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-gray-500">No documents yet.</p>}

          {wellness && (
            <div className="space-y-3 rounded-lg border border-gray-200 bg-white p-3">
              <div>
                <div className="text-sm font-semibold text-gray-900">Self-reported wellness & allergies</div>
                <p className="text-xs text-gray-500">
                  Log home vitals, allergies, or wellness notes. Tagged as <span className="font-medium">Patient-provided</span> · <span className="font-medium">WellnessRecord</span> (FHIR R4).
                </p>
              </div>
              <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); saveWellness(b.patient.id); }}>
                <div className="grid gap-2 sm:grid-cols-4">
                  <label className="text-xs text-gray-700">Category
                    <select className="mt-1 block w-full rounded border border-gray-300 px-2 py-1.5 text-sm" value={wForm.category}
                      onChange={(e) => setWForm({ ...wForm, category: e.target.value })}>
                      {wellness.categories.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                    </select>
                  </label>
                  <label className="text-xs text-gray-700 sm:col-span-2">Name / measurement
                    <input className="mt-1 block w-full rounded border border-gray-300 px-2 py-1.5 text-sm" required maxLength={120}
                      placeholder="e.g. Blood pressure, Penicillin allergy, Morning walk" value={wForm.title}
                      onChange={(e) => setWForm({ ...wForm, title: e.target.value })} />
                  </label>
                  <label className="text-xs text-gray-700">Date
                    <input type="date" className="mt-1 block w-full rounded border border-gray-300 px-2 py-1.5 text-sm" value={wForm.observed_on}
                      onChange={(e) => setWForm({ ...wForm, observed_on: e.target.value })} />
                  </label>
                </div>
                <div className="grid gap-2 sm:grid-cols-3">
                  <label className="text-xs text-gray-700">Value (optional)
                    <input className="mt-1 block w-full rounded border border-gray-300 px-2 py-1.5 text-sm" maxLength={80}
                      placeholder="e.g. 120/80 or Severe" value={wForm.value}
                      onChange={(e) => setWForm({ ...wForm, value: e.target.value })} />
                  </label>
                  <label className="text-xs text-gray-700">Unit (optional)
                    <input className="mt-1 block w-full rounded border border-gray-300 px-2 py-1.5 text-sm" maxLength={30}
                      placeholder="e.g. mmHg, kg, min" value={wForm.unit}
                      onChange={(e) => setWForm({ ...wForm, unit: e.target.value })} />
                  </label>
                  <label className="text-xs text-gray-700">Notes (optional)
                    <input className="mt-1 block w-full rounded border border-gray-300 px-2 py-1.5 text-sm" maxLength={500}
                      placeholder="Any context for your doctor" value={wForm.notes}
                      onChange={(e) => setWForm({ ...wForm, notes: e.target.value })} />
                  </label>
                </div>
                <button className={primaryBtn} disabled={wBusy || !wForm.title.trim()}>{wBusy ? "Saving…" : "Save wellness entry"}</button>
                {wNotice && <p className="text-sm text-green-700">{wNotice}</p>}
                {wError && <p className="text-sm text-red-700">{wError}</p>}
              </form>

              {wBlock?.entries.length ? (
                <ul className="divide-y divide-gray-100 border-t border-gray-100 pt-2 text-sm">
                  {wBlock.entries.map((entry) => (
                    <li key={entry.id} className="space-y-1 py-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-gray-900">{entry.title}</span>
                          {(entry.value || entry.unit) && (
                            <span className="text-gray-700">({[entry.value, entry.unit].filter(Boolean).join(" ")})</span>
                          )}
                          <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-800 ring-1 ring-amber-200">
                            Patient-provided
                          </span>
                          <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[11px] font-medium text-sky-800 ring-1 ring-sky-200">
                            {entry.fhir_hi_type}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-xs text-gray-500">
                          <span>{entry.category_label} · {dmy(entry.observed_on)}</span>
                          {entry.fhir_bundle && (
                            <button type="button" className="text-primary-700 hover:underline"
                              onClick={() => setOpenBundle(openBundle === entry.id ? null : entry.id)}>
                              {openBundle === entry.id ? "Hide FHIR" : "View FHIR"}
                            </button>
                          )}
                          <button type="button" className="text-red-700 hover:underline" disabled={wBusy}
                            onClick={() => removeWellness(entry.id)}>Remove</button>
                        </div>
                      </div>
                      {entry.notes && <p className="text-xs text-gray-600">{entry.notes}</p>}
                      {openBundle === entry.id && entry.fhir_bundle && (
                        <pre className="max-h-56 overflow-auto rounded bg-gray-900 p-2 text-[11px] text-gray-100">
                          {JSON.stringify(entry.fhir_bundle, null, 2)}
                        </pre>
                      )}
                    </li>
                  ))}
                </ul>
              ) : <p className="text-xs text-gray-500">No self-reported wellness entries yet.</p>}
            </div>
          )}
        </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- tests done at an outside facility

type Order = {
  id: string; title: string; category: string; status: string; ordered: string; facility_name: string; doctor: string | null;
  outside: null | { lab_name: string; done_on: string; report: FileRow | null; reviewed: boolean; can_undo: boolean };
};
type InvData = { patients: { patient: { id: string; name: string }; pending: Order[]; outside: Order[] }[] };

export function OutsideTests({ patientId }: { patientId?: string }) {
  const [data, setData] = useState<InvData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [marking, setMarking] = useState<string | null>(null);
  const [form, setForm] = useState<{ lab: string; date: string; file: File | null }>({ lab: "", date: "", file: null });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const load = () => portalApi<InvData>("/api/care_quota/portal/investigations/").then(setData, (e) => setError(errText(e)));
  useEffect(() => { load(); }, []);
  if (!data) return <Loading error={error} />;
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

  const submit = async (o: Order) => {
    if (!form.file) return;
    setBusy(true); setError(null);
    const fd = new FormData();
    fd.append("order", o.id); fd.append("lab_name", form.lab); fd.append("done_on", form.date); fd.append("file", form.file);
    try {
      await portalUpload("/api/care_quota/portal/investigations/outside/", fd);
      setNotice(`${o.title}: marked as done at ${form.lab}. Your doctor will review the report.`);
      setMarking(null); setForm({ lab: "", date: "", file: null });
      await load();
    } catch (e) { setError(errText(e)); } finally { setBusy(false); }
  };
  const undo = async (o: Order) => {
    setBusy(true); setError(null);
    const fd = new FormData(); fd.append("order", o.id);
    try {
      await portalUpload("/api/care_quota/portal/investigations/outside/", fd, "DELETE");
      setNotice(`${o.title}: back to "to be done".`);
      await load();
    } catch (e) { setError(errText(e)); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-3">
      {notice && <p className="rounded border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">{notice}</p>}
      {error && <p className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {data.patients.filter((b) => !patientId || b.patient.id === patientId).map((b) => (
        <div key={b.patient.id} className="space-y-3">
          {b.pending.length > 0 && (
            <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200 bg-white px-3">
              {b.pending.map((o) => (
                <li key={o.id} className="py-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-gray-900">{o.title}</div>
                      <div className="text-xs text-gray-600">Ordered {dmy(o.ordered)}{o.doctor ? ` by ${o.doctor}` : ""}</div>
                    </div>
                    {marking !== o.id && (
                      <button className={btn} onClick={() => { setMarking(o.id); setNotice(null); setForm({ lab: "", date: today, file: null }); }}>
                        Done at another lab?
                      </button>
                    )}
                  </div>
                  {marking === o.id && (
                    <form className="mt-2 space-y-2 rounded border border-gray-200 bg-gray-50 p-3" onSubmit={(e) => { e.preventDefault(); submit(o); }}>
                      <p className="text-xs text-gray-700">If you had this test done at a laboratory or centre outside AIIMS, tell us where and when and upload the report. It will no longer be pending here, and your doctor will review the report.</p>
                      <div className="grid gap-2 sm:grid-cols-3">
                        <label className="text-sm">Laboratory / centre
                          <input className="mt-1 block w-full rounded border border-gray-300 px-2 py-1.5" required minLength={3} maxLength={200}
                            value={form.lab} onChange={(e) => setForm({ ...form, lab: e.target.value })} />
                        </label>
                        <label className="text-sm">Date done
                          <input type="date" className="mt-1 block w-full rounded border border-gray-300 px-2 py-1.5" required
                            min={o.ordered} max={today} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
                        </label>
                        <label className="text-sm">Report (PDF, JPEG or PNG)
                          <input type="file" accept={ACCEPT} className="mt-1 block w-full text-sm" required
                            onChange={(e) => setForm({ ...form, file: e.target.files?.[0] ?? null })} />
                        </label>
                      </div>
                      <div className="flex gap-2">
                        <button className={primaryBtn} disabled={busy || !form.file || form.lab.trim().length < 3 || !form.date}>
                          {busy ? "Saving…" : "Mark as done and upload"}
                        </button>
                        <button type="button" className={btn} onClick={() => setMarking(null)}>Cancel</button>
                      </div>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          )}
          {b.outside.length > 0 && (
            <section className="space-y-1">
              <h3 className="text-sm font-semibold text-gray-800">Done at an outside facility</h3>
              <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200 bg-white px-3 text-sm">
                {b.outside.map((o) => (
                  <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <div>
                      <div className="font-medium text-gray-900">{o.title}</div>
                      <div className="text-xs text-gray-600">{o.outside!.lab_name} · {dmy(o.outside!.done_on)} · {o.outside!.reviewed ? "reviewed by your doctor" : "waiting for your doctor's review"}</div>
                      {o.outside!.report && <div className="text-xs"><FileLink f={o.outside!.report} /></div>}
                    </div>
                    {o.outside!.can_undo && <button className={btn} disabled={busy} onClick={() => undo(o)}>Undo</button>}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- ABHA (ABDM)

type AbhaData = {
  abdm: { active: boolean; message: string };
  patients: { patient: { id: string; name: string }; abha_number?: string | null; abha_address?: string | null; can_link?: boolean }[];
};

export const ABHA_LINKED_EVENT = "care_quota:abha-linked";
type LinkStep = { txn_id?: string; accounts?: { abha_number: string; abha_address?: string | null; name?: string | null }[] };
const HINTS: [string, string, string][] = [
  ["abha-address", "ABHA address", "name@abdm"],
  ["abha-number", "ABHA number", "91-1234-5678-9012"],
  ["mobile", "Mobile number", "10-digit mobile"],
];

/** Link the ABHA the patient already has (OTP to the ABHA's mobile; backend portal_abha.py). */
function LinkAbha({ patientId, onLinked }: { patientId: string; onLinked: () => void }) {
  const [hint, setHint] = useState("abha-address");
  const [loginId, setLoginId] = useState("");
  const [otp, setOtp] = useState("");
  const [step, setStep] = useState<LinkStep>({});
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const send = async (body: Record<string, string>) => {
    setBusy(true);
    setError(null);
    try {
      const res = await portalApi<LinkStep & { linked?: boolean; message?: string }>("/api/care_quota/portal/abha_link/", {
        method: "POST", body: JSON.stringify({ patient: patientId, ...body }),
      });
      if (res.linked) { onLinked(); window.dispatchEvent(new Event(ABHA_LINKED_EVENT)); }
      else { setStep(res); if (res.message) setNote(res.message); }
    } catch (e) { setError(errText(e)); }
    setBusy(false);
  };
  const restart = () => { setStep({}); setOtp(""); setNote(null); setError(null); };
  const placeholder = HINTS.find(([k]) => k === hint)?.[2] ?? "";
  return (
    <div className="space-y-2 rounded border border-gray-200 bg-gray-50 p-3">
      <div className="font-semibold text-gray-900">Link the ABHA you already have</div>
      {!step.txn_id && (
        <>
          <div className="flex flex-wrap gap-3" role="radiogroup" aria-label="Find my ABHA by">
            {HINTS.map(([k, label]) => (
              <label key={k} className="flex items-center gap-1">
                <input type="radio" name={`abha-hint-${patientId}`} checked={hint === k} onChange={() => { setHint(k); setLoginId(""); }} />
                {label}
              </label>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <input className="pp-input min-w-0 flex-1" value={loginId} placeholder={placeholder} aria-label="My ABHA address, ABHA number or mobile"
              onChange={(e) => setLoginId(e.target.value)} />
            <button className={primaryBtn} disabled={busy || loginId.trim().length < 3}
              onClick={() => send({ step: "otp", hint, login_id: loginId })}>Send OTP</button>
          </div>
          <p className="text-xs text-gray-600">ABDM sends a one-time password (OTP) to the mobile number registered with your ABHA.</p>
        </>
      )}
      {step.txn_id && !step.accounts && (
        <>
          {note && <p className="text-xs text-gray-700">{note}</p>}
          <div className="flex flex-wrap gap-2">
            <input className="pp-input w-32 tabular-nums" inputMode="numeric" maxLength={6} value={otp} placeholder="6-digit OTP" aria-label="OTP"
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} />
            <button className={primaryBtn} disabled={busy || otp.length !== 6} onClick={() => send({ step: "verify", txn_id: step.txn_id!, otp })}>Verify and link</button>
            <button className={btn} disabled={busy} onClick={restart}>Start again</button>
          </div>
        </>
      )}
      {step.txn_id && step.accounts && (
        <>
          <p className="text-gray-700">More than one ABHA uses this mobile number. Choose yours:</p>
          <ul className="space-y-1">
            {step.accounts.map((a) => (
              <li key={a.abha_number}>
                <button className={`${btn} w-full text-left`} disabled={busy} onClick={() => send({ step: "select", txn_id: step.txn_id!, abha_number: a.abha_number })}>
                  <strong>{a.name}</strong> · <span className="tabular-nums">{a.abha_number}</span>{a.abha_address && ` · ${a.abha_address}`}
                </button>
              </li>
            ))}
          </ul>
          <button className={btn} disabled={busy} onClick={restart}>Start again</button>
        </>
      )}
      {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
    </div>
  );
}

type AbhaAddressInfo = { abha_number?: string | null; abha_address?: string | null; addresses: string[] };

function ManageAbhaAddresses({ patientId, canManage, onChanged }: { patientId: string; canManage?: boolean; onChanged: () => void }) {
  const [info, setInfo] = useState<AbhaAddressInfo | null>(null);
  const [newAddr, setNewAddr] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const load = () => portalApi<AbhaAddressInfo>(`/api/care_quota/portal/abha_addresses/?patient=${patientId}`)
    .then(setInfo, (e) => setErr(errText(e)));
  useEffect(() => { load(); }, [patientId]);

  const act = async (action: "add" | "set_preferred" | "remove", addr: string) => {
    setBusy(true); setErr(null); setMsg(null);
    try {
      const res = await portalApi<AbhaAddressInfo>("/api/care_quota/portal/abha_addresses/", {
        method: "POST",
        body: JSON.stringify({ patient: patientId, action, abha_address: addr }),
      });
      setInfo(res);
      if (action === "add") setNewAddr("");
      setMsg(action === "set_preferred" ? `Preferred ABHA address switched to ${addr}.`
        : action === "add" ? "ABHA address added." : "Secondary ABHA address removed.");
      onChanged();
      window.dispatchEvent(new Event(ABHA_LINKED_EVENT));
    } catch (e) { setErr(errText(e)); }
    setBusy(false);
  };

  if (!info) return null;
  return (
    <div className="space-y-2 rounded border border-gray-200 bg-gray-50 p-2.5 text-xs">
      <div className="font-semibold text-gray-800">ABHA addresses on this record</div>
      <ul className="space-y-1">
        {info.addresses.map((addr) => {
          const isPref = addr === info.abha_address;
          return (
            <li key={addr} className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium text-gray-900">
                {addr} {isPref && <span className="ml-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] text-emerald-800">Preferred</span>}
              </span>
              {canManage && !isPref && (
                <span className="flex gap-2">
                  <button type="button" className="text-primary-700 hover:underline" disabled={busy}
                    onClick={() => act("set_preferred", addr)}>Set preferred</button>
                  <button type="button" className="text-red-700 hover:underline" disabled={busy}
                    onClick={() => act("remove", addr)}>Remove</button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {canManage && (
        <form className="flex flex-wrap gap-2 pt-1" onSubmit={(e) => { e.preventDefault(); if (newAddr.trim()) act("add", newAddr.trim()); }}>
          <input className="pp-input min-w-0 flex-1" placeholder="Add secondary ABHA address (e.g. name.aiims@sbx)"
            value={newAddr} onChange={(e) => setNewAddr(e.target.value)} />
          <button className={btn} disabled={busy || newAddr.trim().length < 4}>Add address</button>
        </form>
      )}
      {msg && <p className="text-green-700">{msg}</p>}
      {err && <p className="text-red-700">{err}</p>}
    </div>
  );
}

/** Sign in to the AIIMS-CARE patient portal using an ABHA address / number + ABDM OTP (MOB-PAT/46). */
export function AbhaSignInCard({ onSignedIn }: { onSignedIn?: (res: { token: string; phone_number: string }) => void }) {
  const [hint, setHint] = useState("abha-address");
  const [loginId, setLoginId] = useState("");
  const [otp, setOtp] = useState("");
  const [step, setStep] = useState<LinkStep>({});
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const send = async (body: Record<string, string>) => {
    setBusy(true); setError(null);
    try {
      const res = await portalApi<LinkStep & { authenticated?: boolean; token?: string; phone_number?: string; message?: string }>(
        "/api/care_quota/portal/abha_login/",
        { method: "POST", body: JSON.stringify(body) },
      );
      if (res.authenticated && res.token && res.phone_number) {
        localStorage.setItem("care_patient_token", JSON.stringify({ token: res.token, phone_number: res.phone_number }));
        onSignedIn?.({ token: res.token, phone_number: res.phone_number });
      } else {
        setStep(res);
        if (res.message) setNote(res.message);
      }
    } catch (e) { setError(errText(e)); }
    setBusy(false);
  };

  const placeholder = HINTS.find(([k]) => k === hint)?.[2] ?? "";
  return (
    <div className="space-y-2 rounded-lg border border-gray-200 bg-white p-3 text-sm">
      <div className="font-semibold text-gray-900">Sign in with ABHA</div>
      {!step.txn_id ? (
        <>
          <div className="flex flex-wrap gap-3">
            {HINTS.map(([k, label]) => (
              <label key={k} className="flex items-center gap-1">
                <input type="radio" name="abha-login-hint" checked={hint === k} onChange={() => { setHint(k); setLoginId(""); }} />
                {label}
              </label>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <input className="pp-input min-w-0 flex-1" value={loginId} placeholder={placeholder}
              onChange={(e) => setLoginId(e.target.value)} />
            <button className={primaryBtn} disabled={busy || loginId.trim().length < 3}
              onClick={() => send({ step: "otp", hint, login_id: loginId })}>Send ABDM OTP</button>
          </div>
        </>
      ) : !step.accounts ? (
        <div className="flex flex-wrap items-center gap-2">
          {note && <p className="w-full text-xs text-gray-700">{note}</p>}
          <input className="pp-input w-32 tabular-nums" inputMode="numeric" maxLength={6} value={otp} placeholder="6-digit OTP"
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} />
          <button className={primaryBtn} disabled={busy || otp.length !== 6}
            onClick={() => send({ step: "verify", txn_id: step.txn_id!, otp })}>Verify & sign in</button>
          <button className={btn} disabled={busy} onClick={() => { setStep({}); setOtp(""); setNote(null); }}>Start again</button>
        </div>
      ) : (
        <ul className="space-y-1">
          {step.accounts.map((a) => (
            <li key={a.abha_number}>
              <button className={`${btn} w-full text-left`} disabled={busy}
                onClick={() => send({ step: "select", txn_id: step.txn_id!, abha_number: a.abha_number })}>
                <strong>{a.name}</strong> · {a.abha_number}{a.abha_address && ` · ${a.abha_address}`}
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
    </div>
  );
}

export function MyAbha({ patientId }: { patientId?: string }) {
  const [data, setData] = useState<AbhaData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [unlinkFor, setUnlinkFor] = useState<string | null>(null);
  const [unlinkOtpSent, setUnlinkOtpSent] = useState(false);
  const [unlinkOtp, setUnlinkOtp] = useState("");
  const [unlinking, setUnlinking] = useState<string | null>(null);
  const load = () => portalApi<AbhaData>("/api/care_quota/portal/abha/").then(setData, (e) => setError(errText(e)));
  useEffect(() => { load(); }, []);

  const sendUnlinkOtp = async (pid: string) => {
    setUnlinking(pid); setError(null);
    try {
      await portalApi("/api/care_quota/portal/message_prefs/otp/", {
        method: "POST",
        body: JSON.stringify({ patient: pid }),
      });
      setUnlinkOtpSent(true);
    } catch (e) { setError(errText(e)); }
    setUnlinking(null);
  };

  const unlink = async (pid: string) => {
    setUnlinking(pid); setError(null);
    try {
      await portalApi("/api/care_quota/portal/abha_unlink/", {
        method: "POST",
        body: JSON.stringify({ patient: pid, otp: unlinkOtp }),
      });
      setUnlinkFor(null); setUnlinkOtpSent(false); setUnlinkOtp("");
      await load();
      window.dispatchEvent(new Event(ABHA_LINKED_EVENT));
    } catch (e) { setError(errText(e)); }
    setUnlinking(null);
  };

  if (!data) return <Loading error={error} />;
  if (!data.abdm.active) {
    return (
      <NotActive message={data.abdm.message}>
        Your ABHA (Ayushman Bharat Health Account) cannot be created, linked or used for sharing records here until the
        hospital switches it on.
      </NotActive>
    );
  }
  return (
    <div className="space-y-3">
      {data.patients.filter((b) => !patientId || b.patient.id === patientId).map((b) => (
        <div key={b.patient.id} className="space-y-2 rounded-lg border border-gray-200 bg-white p-3 text-sm">
          {b.abha_number || b.abha_address ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold text-gray-900">Your ABHA is linked to your AIIMS-CARE record</div>
                {b.can_link && (
                  <button type="button" className="text-xs text-red-700 hover:underline"
                    disabled={unlinking === b.patient.id}
                    onClick={() => { setUnlinkFor(unlinkFor === b.patient.id ? null : b.patient.id); setUnlinkOtpSent(false); setUnlinkOtp(""); }}>
                    {unlinkFor === b.patient.id ? "Cancel unlink" : "Unlink ABHA"}
                  </button>
                )}
              </div>
              {unlinkFor === b.patient.id && (
                <div className="space-y-2 rounded border border-red-200 bg-red-50 p-2.5 text-xs">
                  <div className="font-medium text-red-900">Verify with OTP to unlink your ABHA from this record</div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" className={btn} disabled={unlinking === b.patient.id} onClick={() => sendUnlinkOtp(b.patient.id)}>
                      {unlinkOtpSent ? "Resend OTP" : "Send OTP"}
                    </button>
                    {unlinkOtpSent && (
                      <>
                        <input className="pp-input w-28 tabular-nums" inputMode="numeric" maxLength={6} value={unlinkOtp}
                          placeholder="OTP" onChange={(e) => setUnlinkOtp(e.target.value.replace(/\D/g, ""))} />
                        <button type="button" className={`${primaryBtn} bg-red-700 hover:bg-red-800`}
                          disabled={unlinking === b.patient.id || unlinkOtp.length < 4} onClick={() => unlink(b.patient.id)}>
                          {unlinking === b.patient.id ? "Unlinking…" : "Confirm unlink"}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )}
              {error && <p className="text-xs text-red-700">{error}</p>}
              {b.abha_number && <div>ABHA number: <strong className="tabular-nums">{b.abha_number}</strong></div>}
              {b.abha_address && <div>Preferred ABHA address: <strong>{b.abha_address}</strong></div>}
              <ManageAbhaAddresses patientId={b.patient.id} canManage={b.can_link} onChanged={load} />
              <p className="text-xs text-gray-600">Records of your visits are linked to your ABHA. You see them, and approve who else may see them, in your ABHA app (for example the ABHA app or Aarogya Setu).</p>
            </>
          ) : (
            <>
              <div className="font-semibold text-gray-900">No ABHA linked yet</div>
              {b.can_link && <LinkAbha patientId={b.patient.id} onLinked={load} />}
              <p className="text-gray-700">No ABHA yet? At the registration counter, the staff can create one for you with your Aadhaar. You can also scan the counter's "Scan and Share" QR code with your ABHA app.</p>
            </>
          )}
        </div>
      ))}
    </div>
  );
}

// Patient portal: getting ready for an admission (pre-admission form, consent forms in English / Hindi with a
// one-time code, deposit and running bill) and payment receipts. Backend: care_quota admission_extra.py.
import { useEffect, useState } from "react";

import { btn, dmy, portalApi, portalDownload, primaryBtn } from "../opdApi";
import { Checkout } from "./PortalServices";

const rupees = (n: number) => `₹${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const errText = (e: unknown) => (e as Error).message;
const field = "mt-1 w-full rounded border border-gray-300 px-2 py-1.5 text-sm";
const lbl = "block text-sm font-medium text-gray-800";

type Lang = "en" | "hi";
type FormText = { title: string; paragraphs: string[]; agree: string; version: string };
type Signed = { id: string; form: string; language: Lang; signer: string; relation: string; signed: string; test: boolean };
type FormData = {
  attendant: { name: string; relation: string; phone: string }; allergies: string; no_allergies: boolean;
  medicines: string; conditions: string[]; other_conditions: string; surgeries: string; diet: string; payer: string;
  scheme_number: string; needs: string[]; needs_note: string; address_ok: boolean;
};
type Prep = {
  form: { data: FormData; submitted: string; updated: string | null } | null; form_open: boolean;
  consents: { form: string; title: Record<Lang, string>; version: string; signed: Signed | null }[];
  stay: { account: string | null; charges: number; deposits: number; balance: number; suggested_deposit: number;
    items: { title: string; quantity: number; total: number; date: string; billed: boolean }[] };
  texts: Record<string, Record<Lang, FormText>>;
  payment: { active: boolean; message: string; methods: { key: string; label: string }[] };
};

const CONDITIONS: [string, string][] = [["diabetes", "Diabetes (sugar)"], ["high_bp", "High blood pressure"], ["heart", "Heart disease"],
  ["asthma_copd", "Asthma / COPD"], ["kidney", "Kidney disease"], ["liver", "Liver disease"], ["epilepsy", "Epilepsy (fits)"],
  ["tb", "Tuberculosis"], ["pregnant", "Pregnant now"], ["hiv_hep", "HIV / hepatitis B or C"]];
const DIETS: [string, string][] = [["veg", "Vegetarian"], ["nonveg", "Non-vegetarian"], ["egg", "Eggetarian"], ["jain", "Jain"], ["other", "Other"]];
const PAYERS: [string, string][] = [["self", "I will pay myself"], ["cghs", "CGHS"], ["pmjay", "Ayushman Bharat PM-JAY"], ["echs", "ECHS"],
  ["employer", "My employer"], ["insurance", "Health insurance"], ["other", "Other scheme"]];
const NEEDS: [string, string][] = [["wheelchair", "Wheelchair"], ["stretcher", "Stretcher"], ["interpreter", "Interpreter"],
  ["hearing", "Hearing help"], ["vision", "Vision help"], ["dementia", "Memory problems / dementia"]];

const EMPTY: FormData = {
  attendant: { name: "", relation: "", phone: "" }, allergies: "", no_allergies: false, medicines: "", conditions: [],
  other_conditions: "", surgeries: "", diet: "", payer: "", scheme_number: "", needs: [], needs_note: "", address_ok: false,
};

function Step({ n, title, done, children }: { n: number; title: string; done: boolean; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-gray-200 bg-white p-3">
      <div className="mb-2 flex items-center gap-2">
        <span className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${done ? "bg-green-600 text-white" : "bg-gray-200 text-gray-700"}`}>{done ? "✓" : n}</span>
        <h4 className="text-sm font-semibold text-gray-900">{title}</h4>
      </div>
      {children}
    </section>
  );
}

function IntakeForm({ admission, prep, onSaved }: { admission: string; prep: Prep; onSaved: () => void }) {
  const [f, setF] = useState<FormData>(prep.form?.data ?? EMPTY);
  const [editing, setEditing] = useState(!prep.form);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toggle = (k: "conditions" | "needs", v: string) =>
    setF({ ...f, [k]: f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v] });
  const save = async () => {
    setBusy(true); setError(null);
    try {
      await portalApi("/api/care_quota/portal/admission/", { method: "POST", body: JSON.stringify({ admission, form: f }) });
      setEditing(false); onSaved();
    } catch (e) { setError(errText(e)); } finally { setBusy(false); }
  };
  if (!editing && prep.form) {
    const d = prep.form.data;
    return (
      <div className="space-y-1 text-sm text-gray-700">
        <p>Sent {dmy(prep.form.updated ?? prep.form.submitted)}. Attendant: <b>{d.attendant.name}</b>{d.attendant.relation && ` (${d.attendant.relation})`} · {d.attendant.phone}</p>
        <p>Allergies: {d.no_allergies ? "none known" : d.allergies} · Paid by: {PAYERS.find(([k]) => k === d.payer)?.[1]}</p>
        {prep.form_open ? <button type="button" className={btn} onClick={() => setEditing(true)}>Change the form</button>
          : <p className="text-xs text-gray-500">You are admitted: tell the nurse about any change.</p>}
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <p className="text-xs text-gray-600">This helps the ward get ready for you. Fill it in before you come; you can change it until you are admitted.</p>
      <fieldset className="grid gap-2 sm:grid-cols-3">
        <label className={lbl}>Attendant's name *<input className={field} value={f.attendant.name} onChange={(e) => setF({ ...f, attendant: { ...f.attendant, name: e.target.value } })} /></label>
        <label className={lbl}>Relation<input className={field} value={f.attendant.relation} placeholder="e.g. son" onChange={(e) => setF({ ...f, attendant: { ...f.attendant, relation: e.target.value } })} /></label>
        <label className={lbl}>Attendant's mobile *<input className={field} inputMode="tel" value={f.attendant.phone} onChange={(e) => setF({ ...f, attendant: { ...f.attendant, phone: e.target.value } })} /></label>
      </fieldset>
      <div>
        <label className={lbl}>Allergies (medicines, food, other) *
          <input className={field} disabled={f.no_allergies} value={f.allergies} onChange={(e) => setF({ ...f, allergies: e.target.value })} />
        </label>
        <label className="mt-1 flex items-center gap-2 text-sm"><input type="checkbox" checked={f.no_allergies} onChange={(e) => setF({ ...f, no_allergies: e.target.checked })} /> No known allergies</label>
      </div>
      <label className={lbl}>Medicines you take now (name, dose, how often)
        <textarea className={field} rows={2} value={f.medicines} onChange={(e) => setF({ ...f, medicines: e.target.value })} />
      </label>
      <div>
        <span className={lbl}>Illnesses you have or had</span>
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
          {CONDITIONS.map(([k, t]) => <label key={k} className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={f.conditions.includes(k)} onChange={() => toggle("conditions", k)} />{t}</label>)}
        </div>
        <input className={field} placeholder="Any other illness" value={f.other_conditions} onChange={(e) => setF({ ...f, other_conditions: e.target.value })} />
      </div>
      <label className={lbl}>Operations you had before (what, when)
        <input className={field} value={f.surgeries} onChange={(e) => setF({ ...f, surgeries: e.target.value })} />
      </label>
      <div className="grid gap-2 sm:grid-cols-3">
        <label className={lbl}>Diet
          <select className={field} value={f.diet} onChange={(e) => setF({ ...f, diet: e.target.value })}>
            <option value="">—</option>{DIETS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
          </select>
        </label>
        <label className={lbl}>How the stay is paid *
          <select className={field} value={f.payer} onChange={(e) => setF({ ...f, payer: e.target.value })}>
            <option value="">—</option>{PAYERS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
          </select>
        </label>
        {f.payer && f.payer !== "self" && (
          <label className={lbl}>Card / policy number<input className={field} value={f.scheme_number} onChange={(e) => setF({ ...f, scheme_number: e.target.value })} /></label>
        )}
      </div>
      <div>
        <span className={lbl}>Help you need</span>
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
          {NEEDS.map(([k, t]) => <label key={k} className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={f.needs.includes(k)} onChange={() => toggle("needs", k)} />{t}</label>)}
        </div>
        <input className={field} placeholder="Anything else the ward should know" value={f.needs_note} onChange={(e) => setF({ ...f, needs_note: e.target.value })} />
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.address_ok} onChange={(e) => setF({ ...f, address_ok: e.target.checked })} /> My address and mobile number in the hospital record are correct</label>
      {error && <p className="text-sm text-red-700">{error}</p>}
      <div className="flex gap-2">
        <button type="button" className={primaryBtn} disabled={busy} onClick={save}>{busy ? "Sending…" : "Send the form"}</button>
        {prep.form && <button type="button" className={btn} onClick={() => setEditing(false)}>Cancel</button>}
      </div>
    </div>
  );
}

function ConsentForm({ admission, c, texts, onSigned }: {
  admission: string; c: Prep["consents"][number]; texts: Record<Lang, FormText>; onSigned: () => void;
}) {
  const [lang, setLang] = useState<Lang>("en");
  const [open, setOpen] = useState(false);
  const [relative, setRelative] = useState(false);
  const [signer, setSigner] = useState("");
  const [relation, setRelation] = useState("");
  const [read, setRead] = useState(false);
  const [otp, setOtp] = useState<{ signature: string; phone: string; minutes: number; test_code?: string } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const t = texts[lang];

  if (c.signed) {
    return (
      <li className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
        <span><b>{c.title.en}</b> <span className="text-gray-500">· {c.title.hi}</span><br />
          <span className="text-xs text-green-700">Signed {dmy(c.signed.signed)} by {c.signed.signer}{c.signed.relation ? ` (${c.signed.relation})` : ""} · {c.signed.language === "hi" ? "हिन्दी" : "English"}{c.signed.test ? " · test signature" : ""}</span></span>
        <button type="button" className={btn} onClick={() => portalDownload(`/api/care_quota/portal/admission/consent/${c.signed!.id}/`, `consent-${c.form}.pdf`, true).catch((e) => setError(errText(e)))}>PDF</button>
        {error && <span className="w-full text-xs text-red-700">{error}</span>}
      </li>
    );
  }
  const send = async () => {
    setBusy(true); setError(null);
    try {
      setOtp(await portalApi("/api/care_quota/portal/admission/consent/", { method: "POST",
        body: JSON.stringify({ admission, form: c.form, language: lang, signer_name: relative ? signer : "", relation: relative ? relation : "" }) }));
      setCode("");
    } catch (e) { setError(errText(e)); } finally { setBusy(false); }
  };
  const sign = async () => {
    if (!otp) return;
    setBusy(true); setError(null);
    try {
      await portalApi("/api/care_quota/portal/admission/consent/", { method: "POST", body: JSON.stringify({ signature: otp.signature, code }) });
      onSigned();
    } catch (e) { setError(errText(e)); } finally { setBusy(false); }
  };
  return (
    <li className="py-2 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span><b>{c.title.en}</b> <span className="text-gray-500">· {c.title.hi}</span></span>
        {!open && <button type="button" className={primaryBtn} onClick={() => setOpen(true)}>Read and sign</button>}
      </div>
      {open && (
        <div className="mt-2 space-y-2 rounded border border-gray-200 bg-gray-50 p-3">
          <div className="flex gap-1" role="group" aria-label="Language">
            {(["en", "hi"] as Lang[]).map((l) => (
              <button key={l} type="button" onClick={() => { setLang(l); setOtp(null); }}
                className={`rounded border px-3 py-1 text-xs font-medium ${lang === l ? "border-primary-600 bg-white text-primary-800" : "border-gray-300 bg-white text-gray-600"}`}>
                {l === "en" ? "English" : "हिन्दी"}
              </button>
            ))}
          </div>
          <h5 className="font-semibold text-gray-900" lang={lang}>{t.title}</h5>
          <ol lang={lang} style={{ listStyle: "decimal", paddingLeft: "1.25rem" }} className="space-y-1 text-gray-800">
            {t.paragraphs.map((p, i) => <li key={i}>{p}</li>)}
          </ol>
          <p className="text-xs text-gray-500">Form version {t.version}. Draft wording, for the hospital to approve.</p>
          <label className="flex items-center gap-2"><input type="checkbox" checked={relative} onChange={(e) => setRelative(e.target.checked)} /> A relative signs for the patient</label>
          {relative && (
            <div className="grid gap-2 sm:grid-cols-2">
              <label className={lbl}>Relative's name<input className={field} value={signer} onChange={(e) => setSigner(e.target.value)} /></label>
              <label className={lbl}>Relation to the patient<input className={field} value={relation} onChange={(e) => setRelation(e.target.value)} /></label>
            </div>
          )}
          <label className="flex items-start gap-2 font-medium" lang={lang}><input type="checkbox" className="mt-1" checked={read} onChange={(e) => setRead(e.target.checked)} /> {t.agree}</label>
          {!otp ? (
            <button type="button" className={primaryBtn} disabled={busy || !read || (relative && (signer.trim().length < 3 || !relation.trim()))} onClick={send}>
              {busy ? "Sending…" : "Send me a code to sign"}
            </button>
          ) : (
            <div className="space-y-2">
              {otp.test_code && (
                <p className="rounded border-2 border-red-600 bg-white px-2 py-1 text-sm font-semibold text-red-700">
                  TEST: no SMS gateway is live, so your code is shown here: {otp.test_code}
                </p>
              )}
              <p>Enter the 6-digit code sent to your mobile ending {otp.phone}. It is valid for {otp.minutes} minutes.</p>
              <div className="flex gap-2">
                <input className={`${field} w-32 tracking-widest`} inputMode="numeric" maxLength={6} value={code} aria-label="Code" onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
                <button type="button" className={primaryBtn} disabled={busy || code.length !== 6} onClick={sign}>{busy ? "Signing…" : "Sign"}</button>
                <button type="button" className={btn} disabled={busy} onClick={send}>New code</button>
              </div>
            </div>
          )}
          {error && <p className="text-sm text-red-700">{error}</p>}
        </div>
      )}
    </li>
  );
}

function StayBill({ admission, prep, onPaid }: { admission: string; prep: Prep; onPaid: (m: string) => void }) {
  const s = prep.stay;
  const [amount, setAmount] = useState(String(s.suggested_deposit || ""));
  useEffect(() => { setAmount(String(s.suggested_deposit || "")); }, [s.suggested_deposit, s.deposits]);
  const [paying, setPaying] = useState(false);
  const [showItems, setShowItems] = useState(false);
  const n = Number(amount);
  return (
    <div className="space-y-2 text-sm">
      <dl className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded bg-gray-50 p-2"><dt className="text-xs text-gray-500">Charges so far</dt><dd className="font-semibold tabular-nums">{rupees(s.charges)}</dd></div>
        <div className="rounded bg-gray-50 p-2"><dt className="text-xs text-gray-500">Deposits paid</dt><dd className="font-semibold tabular-nums text-green-700">{rupees(s.deposits)}</dd></div>
        <div className="rounded bg-gray-50 p-2"><dt className="text-xs text-gray-500">{s.balance >= 0 ? "Estimated to pay" : "Estimated to refund"}</dt>
          <dd className={`font-semibold tabular-nums ${s.balance > 0 ? "text-red-700" : ""}`}>{rupees(Math.abs(s.balance))}</dd></div>
      </dl>
      <p className="text-xs text-gray-500">An estimate of this stay so far. Scheme cover (CGHS, PM-JAY …) is set off at discharge; the final bill is what counts.</p>
      {s.items.length > 0 && (
        <button type="button" className="text-xs text-primary-700 underline" onClick={() => setShowItems(!showItems)}>{showItems ? "Hide" : "Show"} the {s.items.length} charges</button>
      )}
      {showItems && (
        <ul className="space-y-0.5 rounded bg-gray-50 p-2 text-xs text-gray-700">
          {s.items.map((i, k) => <li key={k} className="flex justify-between gap-2"><span>{dmy(i.date)} · {i.title}{i.quantity !== 1 ? ` × ${i.quantity}` : ""}</span><span className="tabular-nums">{rupees(i.total)}</span></li>)}
        </ul>
      )}
      {!prep.payment.active ? <p className="text-xs text-gray-600">Pay a deposit at the admission counter. ({prep.payment.message})</p> : !paying ? (
        <div className="flex flex-wrap items-end gap-2">
          <label className={lbl}>Pay a deposit (₹)
            <input className={`${field} w-36`} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} />
          </label>
          <button type="button" className={primaryBtn} disabled={!(n >= 100)} onClick={() => setPaying(true)}>Pay {n >= 100 ? rupees(n) : ""} online</button>
          {s.suggested_deposit > 0 && <span className="w-full text-xs text-gray-500">The hospital asks for a deposit of {rupees(s.suggested_deposit + s.deposits)} for an admission.</span>}
        </div>
      ) : (
        <Checkout target={{ key: `dep-${admission}`, amount: n, body: { admission, deposit: String(n) } }} methods={prep.payment.methods}
          onClose={() => setPaying(false)} onDone={(m) => { setPaying(false); onPaid(`${m} Your receipt is under Bills and payments.`); }} />
      )}
    </div>
  );
}

/** The three steps before (and during) an admission, on the portal. */
export function AdmissionPrep({ admission, status }: { admission: string; status: string }) {
  const [prep, setPrep] = useState<Prep | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const load = () => portalApi<Prep>(`/api/care_quota/portal/admission/?admission=${admission}`).then(setPrep, (e) => setError(errText(e)));
  useEffect(() => { load(); }, [admission]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!prep) return error ? <p className="text-sm text-red-700">{error}</p> : <p className="text-sm text-gray-500">Loading…</p>;
  const signed = prep.consents.filter((c) => c.signed).length;
  return (
    <div className="mt-2 space-y-2">
      {notice && <p className="rounded border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">{notice}</p>}
      {(status === "planned" || prep.form) && (
        <Step n={1} title="Pre-admission form" done={!!prep.form}><IntakeForm admission={admission} prep={prep} onSaved={load} /></Step>
      )}
      <Step n={2} title={`Consent forms (${signed} of ${prep.consents.length} signed)`} done={signed === prep.consents.length}>
        <p className="text-xs text-gray-600">Read each form in English or हिन्दी and sign it with a code sent to your mobile. You can also sign on paper at the admission counter.</p>
        <ul className="divide-y divide-gray-100">
          {prep.consents.map((c) => <ConsentForm key={c.form} admission={admission} c={c} texts={prep.texts[c.form]} onSigned={load} />)}
        </ul>
      </Step>
      <Step n={3} title="Deposit and running bill" done={prep.stay.deposits > 0}>
        <StayBill admission={admission} prep={prep} onPaid={(m) => { setNotice(m); load(); }} />
      </Step>
    </div>
  );
}

type Receipt = { id: string; number: string; date: string; amount: number; refund: boolean; method: string; reference: string; against: string; facility_name: string; test: boolean };

/** Every payment on the patient's accounts, each with a PDF receipt. */
export function Receipts({ patientId }: { patientId?: string }) {
  const [data, setData] = useState<{ patients: { patient: { id: string; name: string }; receipts: Receipt[] }[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { portalApi<NonNullable<typeof data>>("/api/care_quota/portal/receipts/").then(setData, (e) => setError(errText(e))); }, []);
  const list = data?.patients.filter((b) => !patientId || b.patient.id === patientId).flatMap((b) => b.receipts) ?? [];
  if (!data) return error ? <p className="text-sm text-red-700">{error}</p> : null;
  return (
    <section className="space-y-1">
      <h3 className="text-sm font-semibold text-gray-800">Receipts</h3>
      {!list.length ? <p className="text-sm text-gray-500">No payments yet.</p> : (
        <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200 bg-white px-3 text-sm">
          {list.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
              <span>{dmy(r.date)} · {r.refund ? "Refund" : r.against} · {r.method}{r.test ? " · test" : ""}<span className="block text-xs text-gray-500">{r.number}{r.reference ? ` · ref ${r.reference}` : ""}</span></span>
              <span className="flex items-center gap-2"><span className="tabular-nums">{r.refund ? "−" : ""}{rupees(r.amount)}</span>
                <button type="button" className={btn} onClick={() => portalDownload(`/api/care_quota/portal/receipts/${r.id}/`, `receipt-${r.number}.pdf`, true).catch((e) => setError(errText(e)))}>Receipt PDF</button></span>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="text-xs text-red-700">{error}</p>}
    </section>
  );
}

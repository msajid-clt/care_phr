import { useEffect, useRef, useState } from "react";

import { card, dmy, hhmm, portalApi, primaryBtn, btn, staffApi } from "./opdApi";
import { initialLang } from "./portal/portalI18n";

/* Patient message preferences and consent (DPDP Act 2023), after the AIIMS design
 * (aiims_structure/Patient/PatientConsentPreferences.tsx). Used on the patient portal (#prefs) and by front-desk
 * staff on the patient's behalf (/facility/:facilityId/message-preferences/:patientId).
 * Every SMS / WhatsApp to the patient follows what is saved here (backend consent.py). */

type Ch = "sms" | "whatsapp";
type Cats = Record<string, Record<Ch, boolean>>;
export type Consent = {
  id: string; consent: boolean; report_print: boolean | null; print_ready_sms: boolean;
  report_channel: "" | "sms_link" | "whatsapp_pdf"; whatsapp_number: string; categories: Cats;
  language: "en" | "hi"; method: string; proof: string; mode: "portal" | "desk"; captured_by: string | null; at: string;
};
type State = {
  patient: { id: string; name: string; phone: string }; current: Consent | null; history: Consent[];
  require_consent: boolean; gateways_live: Record<Ch, boolean>; otp_length: number; token_alert_ahead?: number;
};

export const CATEGORIES: { id: string; short: string; title: string; desc: string; sentNow: boolean }[] = [
  { id: "appt_confirm", short: "Confirmations", title: "Appointment confirmations and changes",
    desc: "When an appointment is booked, moved to another time or cancelled.", sentNow: true },
  { id: "appt_reminder", short: "Reminders", title: "Appointment reminders",
    desc: "A reminder about 24 hours before your appointment.", sentNow: true },
  { id: "opd_token", short: "Token alerts", title: "OPD queue and token alerts",
    desc: "When {n} or fewer patients are ahead of you in the doctor's queue, and when it is your turn (with the room).", sentNow: true },
  { id: "lab_ready", short: "Results", title: "Diagnostic results ready",
    desc: "When your doctor has reviewed your lab, radiology or other diagnostic results and they are on the Patient Portal.", sentNow: true },
  { id: "ipd_discharge", short: "Admission", title: "Admission, discharge and follow-up",
    desc: "When a bed is reserved for your admission (where and when to come), if that reservation changes, when you are admitted to the ward, when your discharge is planned and on the day you are discharged, with your follow-up appointment.", sentNow: true },
  { id: "care_followup", short: "Medicines & recovery", title: "Medicine reminders and recovery check-ins",
    desc: "At the medicine times you set on the Patient Portal, and after you go home from an admission, a few short questions on how you are recovering (with urgent advice if needed).", sentNow: true },
];

// Consent text: the AIIMS design's bilingual notice. The "document security" point is replaced: messages carry no
// report and no values yet, only a pointer to the Patient Portal (OTP sign-in). Hindi wording to be checked by AIIMS.
const DECL = {
  en: {
    label: "English",
    title: "Consent notice and data privacy (DPDP Act, 2023)",
    intro: "Under the Digital Personal Data Protection (DPDP) Act, 2023 and ABDM guidelines, the hospital asks your "
      + "explicit permission to send diagnostic report and hospital care messages to your mobile number:",
    bullets: [
      "Purpose limitation: your mobile number and WhatsApp will be used only for your reports, appointments, OPD "
        + "token alerts and care follow-up reminders. No promotional or third-party marketing messages will be sent.",
      "Your results stay private: messages contain no test values. They tell you that a report is ready on the "
        + "Patient Portal, which opens only after you sign in with an OTP sent to your mobile number.",
      "Right to withdraw or change: this consent is voluntary. You may change or withdraw it at any time on the "
        + "Patient Portal or at any registration counter, without any effect on your treatment.",
    ],
    agree: "I have read and understood this notice and I agree to receive my diagnostic reports and the hospital "
      + "messages chosen above, on the channels chosen above.",
  },
  hi: {
    label: "हिन्दी",
    title: "सहमति सूचना एवं डेटा गोपनीयता (DPDP अधिनियम, 2023)",
    intro: "डिजिटल व्यक्तिगत डेटा संरक्षण (DPDP) अधिनियम, 2023 और ABDM दिशानिर्देशों के अनुसार, अस्पताल आपके मोबाइल नंबर पर "
      + "जांच रिपोर्ट (लैब, रेडियोलॉजी आदि) और अस्पताल सूचनाएं भेजने के लिए आपकी स्पष्ट सहमति का अनुरोध करता है:",
    bullets: [
      "उद्देश्य की सीमा: आपके मोबाइल नंबर और व्हाट्सएप का उपयोग केवल आपकी जांच रिपोर्ट, अपॉइंटमेंट, ओपीडी टोकन अलर्ट और "
        + "उपचार अनुवर्ती (Follow-up) संदेशों के लिए किया जाएगा। कोई प्रचार संदेश नहीं भेजा जाएगा।",
      "आपके परिणाम सुरक्षित: संदेशों में जांच के मान नहीं होते। वे केवल यह बताते हैं कि आपकी रिपोर्ट रोगी पोर्टल पर उपलब्ध है, "
        + "जो आपके मोबाइल नंबर पर भेजे गए OTP से साइन-इन करने के बाद ही खुलता है।",
      "सहमति वापस लेने का अधिकार: यह सहमति स्वैच्छिक है। आप किसी भी समय रोगी पोर्टल या किसी भी पंजीकरण काउंटर पर इसे बदल या "
        + "वापस ले सकते हैं, इससे आपके उपचार पर कोई प्रभाव नहीं पड़ेगा।",
    ],
    agree: "मैंने उपरोक्त सूचना को पढ़ और समझ लिया है और मैं ऊपर चुने गए माध्यमों से अपनी जांच रिपोर्ट और चुनी गई अस्पताल "
      + "सूचनाएं प्राप्त करने के लिए स्वेच्छा से सहमति देता/देती हूँ।",
  },
};

const blank = (): Cats => Object.fromEntries(CATEGORIES.map((c) => [c.id, { sms: false, whatsapp: false }]));
/** A new consent starts with every message on SMS (the patient can change each one before saving). */
const allSms = (): Cats => Object.fromEntries(CATEGORIES.map((c) => [c.id, { sms: true, whatsapp: false }]));
const CH: Record<Ch, string> = { sms: "SMS", whatsapp: "WhatsApp" };

/** "14 Dec 2026 at 10:32" (IST). */
export const when = (iso: string) => `${dmy(iso)} at ${hhmm(iso)}`;

/** One line for staff and the patient: what is in force. */
export function consentSummary(c: Consent | null, requireConsent = true) {
  if (!c) return requireConsent ? "No consent recorded: no SMS or WhatsApp messages are sent." : "No preferences recorded.";
  if (!c.consent) return `Consent withdrawn on ${when(c.at)}: no SMS or WhatsApp messages are sent.`;
  const on = CATEGORIES.map((k) => {
    const chs = (["sms", "whatsapp"] as Ch[]).filter((ch) => c.categories[k.id]?.[ch]).map((ch) => CH[ch]);
    return chs.length ? `${k.short}: ${chs.join(" + ")}` : null;
  }).filter(Boolean);
  const report = c.report_print ? "printed reports" : c.report_channel === "sms_link" ? "paperless reports by SMS"
    : "paperless reports on WhatsApp";
  return `Consent given on ${when(c.at)} · ${report}${on.length ? ` · ${on.join(" · ")}` : " · no other messages"}`;
}

function Choice({ on, onClick, title, text }: { on: boolean; onClick: () => void; title: string; text: string }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} aria-label={`${title}. ${text}`}
      className="rounded-lg border bg-white p-3 text-left"
      style={{ borderWidth: 2, borderColor: on ? "var(--color-primary-700, #0f766e)" : "#e5e7eb" }}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-gray-900">{title}</span>
        <span aria-hidden style={{ width: 16, height: 16, borderRadius: 999, border: "2px solid",
          borderColor: on ? "var(--color-primary-700, #0f766e)" : "#d1d5db",
          background: on ? "var(--color-primary-700, #0f766e)" : "white", boxShadow: on ? "inset 0 0 0 2px white" : undefined }} />
      </div>
      <p className="mt-1 text-xs text-gray-600">{text}</p>
    </button>
  );
}

function Pill({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on}
      className="rounded-lg border px-3 py-1.5 text-xs font-semibold"
      style={on ? { background: "var(--color-primary-700, #0f766e)", color: "white", borderColor: "transparent" }
        : { background: "white", color: "#374151", borderColor: "#e5e7eb" }}>
      {on ? "✓ " : ""}{children}
    </button>
  );
}

export default function MessagePrefs({ mode, patientId, onSaved }: {
  mode: "portal" | "desk"; patientId: string; onSaved?: () => void;
}) {
  const api = mode === "portal" ? portalApi : staffApi;
  const base = mode === "portal" ? "/api/care_quota/portal/message_prefs/" : "/api/care_quota/message_prefs/";
  const [st, setSt] = useState<State | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<Consent | null>(null);
  const [busy, setBusy] = useState(false);
  const top = useRef<HTMLDivElement>(null);

  const portalPref = (): "en" | "hi" => (initialLang() === "hi" ? "hi" : "en");
  const [lang, setLang] = useState<"en" | "hi">(mode === "portal" ? portalPref : "en");
  useEffect(() => {
    if (mode !== "portal") return;
    const sync = () => setLang(portalPref());
    window.addEventListener("care_quota:lang-changed", sync);
    return () => window.removeEventListener("care_quota:lang-changed", sync);
  }, [mode]);
  const [print, setPrint] = useState<boolean | null>(null);
  const [printSms, setPrintSms] = useState(true);
  const [repCh, setRepCh] = useState<"" | "sms_link" | "whatsapp_pdf">("");
  const [sameWa, setSameWa] = useState(true);
  const [wa, setWa] = useState("");
  const [cats, setCats] = useState<Cats>(allSms);
  const [agree, setAgree] = useState(false);
  const [method, setMethod] = useState<"otp" | "signature">("otp");
  const [otpSent, setOtpSent] = useState(false);
  const [otp, setOtp] = useState("");
  const [sig, setSig] = useState("");
  const [hideHistory, setHideHistory] = useState(false);

  const fill = (s: State) => {
    setSt(s);
    const c = s.current?.consent ? s.current : null;
    setLang(mode === "portal" ? portalPref() : (s.current?.language ?? "en"));
    setPrint(c ? c.report_print : null);
    setPrintSms(c ? c.print_ready_sms || !c.report_print : true);
    setRepCh(c?.report_channel ?? "");
    setSameWa(!c?.whatsapp_number);
    setWa(c?.whatsapp_number ?? "");
    setCats(c ? { ...blank(), ...c.categories } : allSms());
    setAgree(false); setOtpSent(false); setOtp(""); setSig("");
  };
  useEffect(() => {
    api<State>(`${base}?patient=${patientId}`).then(fill, (e) => setError((e as Error).message));
  }, [patientId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error && !st) return <p className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>;
  if (!st) return <p className="text-sm text-gray-500">Loading…</p>;
  const d = DECL[lang];
  const phone = st.patient.phone;
  const touch = () => { setSaved(null); setError(null); };
  const toggle = (id: string, ch: Ch) => { touch(); setCats((p) => ({ ...p, [id]: { ...p[id], [ch]: !p[id][ch] } })); };
  const setAll = (sms: boolean, whatsapp = sms) => {
    touch(); setCats(Object.fromEntries(CATEGORIES.map((c) => [c.id, { sms, whatsapp }])));
  };

  const sendOtp = async () => {
    setBusy(true); setError(null);
    try {
      await api(`${base}otp/`, { method: "POST", body: JSON.stringify({ patient: patientId }) });
      setOtpSent(true);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const post = async (body: object) => {
    setBusy(true); setError(null);
    try {
      const s = await api<State>(base, { method: "POST", body: JSON.stringify({ patient: patientId, ...body }) });
      fill(s); setSaved(s.current); onSaved?.();
      top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const save = () => {
    if (print === null) return setError("Choose whether a printed copy of diagnostic reports is needed (Yes or No).");
    if (print === false && !repCh) return setError("You chose no printout: choose SMS link or WhatsApp for your reports.");
    if (!agree) return setError("Tick the consent declaration before saving.");
    if (method === "otp" && !otp) return setError("Send the OTP and enter it.");
    if (method === "signature" && sig.trim().length < 3) return setError("Type the patient's full name as the signature.");
    post({ report_print: print, print_ready_sms: print && printSms, report_channel: print ? "" : repCh,
      whatsapp_number: sameWa ? "" : wa, categories: cats, language: lang, agree, method,
      otp: method === "otp" ? otp : undefined, signature: method === "signature" ? sig : undefined });
  };
  const withdraw = () => {
    if (mode === "desk") {
      const s = window.prompt("Withdraw consent: type the patient's full name to confirm.");
      if (s && s.trim()) post({ withdraw: true, signature: s.trim(), language: lang });
    } else {
      if (!otpSent || otp.trim().length < st.otp_length) {
        setMethod("otp");
        setError("To withdraw consent, click Send OTP, enter the OTP sent to your mobile, then click Withdraw consent again.");
        return;
      }
      if (window.confirm("Stop all SMS and WhatsApp messages from the hospital? You can agree again at any time.")) {
        post({ withdraw: true, otp, language: lang });
      }
    }
  };
  const waNumber = sameWa ? phone : wa;
  const stubbed = !st.gateways_live.sms || !st.gateways_live.whatsapp;

  return (
    <div ref={top} className="space-y-4">
      {mode === "desk" && (
        <p className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-900">
          <strong>Front desk, on the patient's behalf.</strong> Go through the choices with the patient. Saving needs the
          patient's OTP (sent to their mobile) or the patient's name typed as signature. Your name is recorded with it.
        </p>
      )}
      {saved && (
        <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900" role="status">
          <strong>{saved.consent ? "Preferences and consent saved." : "Consent withdrawn."}</strong> Record {saved.id.slice(0, 8)} ·{" "}
          {when(saved.at)} · {saved.proof}
        </div>
      )}

      <div className={card}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Messages and diagnostic report delivery</h2>
            <p className="text-sm text-gray-600">{st.patient.name} · mobile {phone || "not recorded"}</p>
          </div>
        </div>
        {st.current ? (
          <p className="mt-3 rounded border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-800" data-testid="consent-recorded">
            <strong>{st.current.consent ? "Consent given" : "Consent withdrawn"}</strong> on{" "}
            <strong>{when(st.current.at)}</strong> (IST) · {st.current.mode === "desk"
              ? `at the hospital's front desk${st.current.captured_by ? ` (${st.current.captured_by})` : ""}`
              : "on the Patient Portal"} · {st.current.proof}
          </p>
        ) : (
          <p className="mt-3 text-sm text-gray-600">{consentSummary(null, st.require_consent)}</p>
        )}
        {stubbed && (
          <p className="mt-2 text-xs text-amber-800">
            The hospital's SMS and WhatsApp services are not connected yet, so for now messages are recorded but do not reach
            the phone. Your choices here will apply as soon as they are connected.
          </p>
        )}
      </div>

      {/* A. diagnostic reports */}
      <div className={`${card} space-y-3`}>
        <h3 className="text-base font-semibold text-gray-900">A. Diagnostic reports (lab, radiology, ECG, echo and others): do you need a printed copy?</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <Choice on={print === true} onClick={() => { touch(); setPrint(true); }} title="Yes, I need a printout"
            text="Printed copies for collection at the hospital's report counters. Reports, PDFs and images (where available) are also on the Patient Portal." />
          <Choice on={print === false} onClick={() => { touch(); setPrint(false); }} title="No, go paperless"
            text="No printout. I get my reports on my phone." />
        </div>
        {print === true && (
          <label className="flex items-center gap-2 text-sm text-gray-800">
            <input type="checkbox" checked={printSms} onChange={(e) => { touch(); setPrintSms(e.target.checked); }} />
            Also send an SMS to {phone || "my mobile"} when the printed report is ready for collection
          </label>
        )}
        {print === false && (
          <div className="space-y-2">
            <p className="text-sm font-medium text-gray-900">Get my reports by:</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Choice on={repCh === "sms_link"} onClick={() => { touch(); setRepCh("sms_link"); }} title="SMS with a link"
                text={`An SMS to ${phone || "my mobile"} when a report is ready, with a link to view it after OTP sign-in.`} />
              <Choice on={repCh === "whatsapp_pdf"} onClick={() => { touch(); setRepCh("whatsapp_pdf"); }} title="WhatsApp"
                text={`A WhatsApp message to ${waNumber || "my number"} when a report is ready.`} />
            </div>
            <p className="text-xs text-gray-500">
              For now the message tells you the report is ready on the Patient Portal. A report link or PDF will be added when the
              hospital's SMS and WhatsApp services are connected.
            </p>
          </div>
        )}
        <div className="border-t border-gray-100 pt-3">
          <label className="flex items-center gap-2 text-sm text-gray-800">
            <input type="checkbox" checked={sameWa} onChange={(e) => { touch(); setSameWa(e.target.checked); }} />
            My WhatsApp number is the same as my mobile number{phone ? ` (${phone})` : ""}
          </label>
          {!sameWa && (
            <input className="mt-2 w-full rounded border border-gray-300 px-2 py-1.5 text-sm sm:w-64" placeholder="+91 98XXXXXXXX"
              value={wa} onChange={(e) => { touch(); setWa(e.target.value); }} aria-label="WhatsApp number" />
          )}
        </div>
      </div>

      {/* B. which messages */}
      <div className={`${card} space-y-1`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-gray-900">B. Which messages, and how?</h3>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btn} onClick={() => setAll(true, false)}>All on SMS only</button>
            <button type="button" className={btn} onClick={() => setAll(false, true)}>All on WhatsApp only</button>
            <button type="button" className={btn} onClick={() => setAll(true)}>All on SMS and WhatsApp</button>
            <button type="button" className={btn} onClick={() => setAll(false)}>None</button>
          </div>
        </div>
        {CATEGORIES.map((c) => {
          const p = cats[c.id];
          return (
            <div key={c.id} className="flex flex-col gap-2 border-t border-gray-100 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="text-sm font-semibold text-gray-900">{c.title}</div>
                <div className="text-xs text-gray-600">{c.desc.replace("{n}", String(st.token_alert_ahead ?? 2))}</div>
              </div>
              <div className="flex shrink-0 gap-2">
                <Pill on={p.sms} onClick={() => toggle(c.id, "sms")}>SMS</Pill>
                <Pill on={p.whatsapp} onClick={() => toggle(c.id, "whatsapp")}>WhatsApp</Pill>
                <Pill on={!p.sms && !p.whatsapp} onClick={() => { touch(); setCats((x) => ({ ...x, [c.id]: { sms: false, whatsapp: false } })); }}>
                  Do not send
                </Pill>
              </div>
            </div>
          );
        })}
        <p className="rounded bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <strong>Safety:</strong> whatever you choose here, an urgent (critical) test result is always told to you or your
          doctor directly by hospital staff by phone.
        </p>
      </div>

      {/* C. consent */}
      <div className={`${card} space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-gray-900">C. {d.title}</h3>
          {mode === "desk" && (
            <div className="flex gap-1">
              {(["en", "hi"] as const).map((l) => (
                <Pill key={l} on={lang === l} onClick={() => setLang(l)}>{DECL[l].label}</Pill>
              ))}
            </div>
          )}
        </div>
        <div className="rounded bg-gray-50 p-3 text-sm text-gray-700">
          <p className="font-medium text-gray-900">{d.intro}</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">{d.bullets.map((b) => <li key={b}>{b}</li>)}</ul>
        </div>
        <label className="flex items-start gap-2 text-sm font-medium text-gray-900">
          <input type="checkbox" className="mt-1" aria-label="I agree to the consent declaration" checked={agree} onChange={(e) => { touch(); setAgree(e.target.checked); }} />
          {d.agree}
        </label>
        <div className="space-y-2 rounded border border-gray-200 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium text-gray-900">Confirm with:</span>
            <Pill on={method === "otp"} onClick={() => setMethod("otp")}>OTP to {mode === "desk" ? "patient's" : "my"} mobile</Pill>
            <Pill on={method === "signature"} onClick={() => setMethod("signature")}>Typed signature</Pill>
          </div>
          {method === "otp" ? (
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className={btn} disabled={busy || !phone} onClick={sendOtp}>
                {otpSent ? "Send the OTP again" : "Send OTP"}
              </button>
              {otpSent && (
                <>
                  <span className="text-xs text-gray-600">Sent to {phone}.</span>
                  <input className="w-28 rounded border border-gray-300 px-2 py-1.5 text-center text-sm tracking-widest"
                    inputMode="numeric" maxLength={st.otp_length} value={otp} placeholder="OTP" aria-label="OTP"
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} />
                </>
              )}
            </div>
          ) : (
            <input className="w-full rounded border border-gray-300 px-2 py-1.5 text-sm italic sm:w-80"
              placeholder={mode === "desk" ? "Patient's full name" : "Your full name"} aria-label="Typed signature"
              value={sig} onChange={(e) => { touch(); setSig(e.target.value); }} />
          )}
        </div>
        {error && <p className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}
        <div className="flex flex-wrap items-center justify-between gap-2">
          {st.current?.consent ? (
            <button type="button" className="text-sm text-red-700 hover:underline" disabled={busy} onClick={withdraw}>
              Withdraw consent (stop all messages)
            </button>
          ) : <span />}
          <button type="button" className={primaryBtn} disabled={busy} onClick={save}>
            {busy ? "Saving…" : "Save preferences and consent"}
          </button>
        </div>
      </div>

      {st.history.length > 0 && (
        <div className={card}>
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-gray-900">{mode === "desk" ? "History" : "Your consent history"}</h3>
            <button type="button" className="text-xs text-primary-700 hover:underline" onClick={() => setHideHistory((v) => !v)}>
              {hideHistory ? "Show history" : "Clear all"}
            </button>
          </div>
          {!hideHistory && (
            <ul className="divide-y divide-gray-100 text-sm">
              {st.history.map((h) => (
                <li key={h.id} className="py-1.5">
                  <span className="font-medium">{h.consent ? "Consent given" : "Withdrawn"}</span> · {when(h.at)} ·{" "}
                  {h.mode === "desk" ? "front desk" : "patient portal"} · <span className="text-gray-600">{h.proof}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

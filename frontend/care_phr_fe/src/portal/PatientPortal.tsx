// Patient portal (CARE slot PatientPortalHome), calm design from aiims_structure/EMR Screen Design/04: low-glare
// daylight / evening themes, text size, family switcher and 7 tabs. The portal's earlier screens (booking, my
// appointments, bills, records, ABHA, message preferences...) live inside the tabs, restyled by portalStyle.ts.
// See PATIENT_PORTAL.md.
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "@tanstack/react-router";
import {
  Bell, Calendar, CheckCircle2, Clock, CreditCard, FileSignature, FileText, FlaskConical, Heart, Home, MessageSquare, Moon, Pill,
  Phone, QrCode, ShieldCheck, Sun, User, Users, Video, X,
} from "lucide-react";

import {
  clearPortalSession, dmy, hhmm, orderStatus, portalApi,
  type AdmissionRequest, type Order, type PatientLite, type QueueBoard, type TokenRow,
} from "../opdApi";
import MessagePrefs, { consentSummary, type Consent } from "../MessagePrefs";
import { BookAppointment, type Report } from "./PortalReports";
import { ABHA_LINKED_EVENT, BillsAndPayments, MyAbha, MyRecords, OutsideTests } from "./PortalServices";
import { AimsCard, DepartmentBook, MyAppointments, PatientProfileCard } from "./PortalExtra";
import { ImmunisationCard, LatestUpdate, MedicinesTab, PharmacyStockCard, RecordsTab, TodayMedicines, useMeds } from "./PortalHealth";
import { PORTAL_CSS } from "./portalStyle";
import { AdmissionPrep } from "./PortalAdmission";
import { MedReminders, RecoveryCheckinCard } from "./PortalAftercare";
import { AccessLog, FamilyLinks, FirstVisitDocs } from "./PortalRecordsExtra";
import { AssistanceCard, MyWaitlist, OtWaitlistCard } from "./PortalAssistWaitlist";
import { Complaints, VisitFeedbackCard } from "./PortalFeedback";
import { CareMessages, PortalPasses } from "./PortalPassesMessages";
import { PushAlerts } from "./PortalPush";
import { PORTAL_LANGUAGES, type Lang, useDomTranslate, usePortalLang } from "./portalI18n";
import { PhrConsentManagerPanel, PhrLockerPanel, PhrScanSharePanel } from "./PhrPanels";
import {
  EPrescriptions, NoticeCards, PrepSteps, PrivacyAndData, PrivacyGate, usePrivacy, type PatientNotice, type Prep,
} from "./PortalSafety";

type TodayRow = {
  id: string; status: string; doctor: string; clinic: string; slot_start: string; facility: string;
  can_check_in: boolean; check_in_note: string | null; token: TokenRow | null;
  can_join_remotely?: boolean; join_note?: string | null;
  teleconsult?: { mode: "video" | "phone"; link: string; opens: string; open_now: boolean; phone: string } | null;
};
type Rx = { visit: string; date: string; doctor: string; items: { name: string; dosage: string; note: string; status: string }[] };
type PatientBlock = {
  patient: PatientLite; today: TodayRow[]; upcoming?: Upcoming[]; review_tokens: TokenRow[]; investigations: Order[]; results_ready: Order[];
  admissions: { id: string; status: string; started: string; request: AdmissionRequest }[]; prescriptions: Rx[];
  reports: Report[]; held_reports?: HeldReport[]; messages?: Msg[]; message_prefs?: Consent | null;
  messages_seen_at?: string | null; uhid?: string; blood_group?: string;
  notices?: PatientNotice[]; preparation?: Prep[];
  first_visit_docs?: { kinds: { key: string; label: string; done: boolean }[] } | null;
};
type Msg = { channel?: "sms" | "whatsapp" | "portal"; to: string; text: string; at: string; status: "stub" | "sent" | "failed" | "delivered"; caveat?: string };
type HeldReport = { id: string; title: string; category: string; date: string; ordered_by: string };
type Upcoming = { id: string; status: string; doctor: string; clinic: string; slot_start: string };
type Summary = { date: string; now: string; radius_m: number; patients: PatientBlock[] };
type Abha = { abdm: { active: boolean }; patients: { patient: { id: string }; abha_number?: string | null; abha_address?: string | null }[] };
type AbhaShare = { choices: Record<string, boolean>; saved_at: string | null };

type Tab = "home" | "appointments" | "records" | "meds" | "bills" | "messages" | "consents" | "scan_share" | "phr_locker" | "abha" | "profile";
const TABS_ROW_1: { id: Tab; label: string; icon: typeof Home }[] = [
  { id: "home", label: "Home and Next Steps", icon: Home },
  { id: "appointments", label: "Appointments", icon: Calendar },
  { id: "records", label: "Lab results & visits", icon: FlaskConical },
  { id: "meds", label: "My medicines", icon: Pill },
  { id: "bills", label: "Bills & Payments", icon: CreditCard },
  { id: "messages", label: "Messages", icon: MessageSquare },
];
const TABS_ROW_2: { id: Tab; label: string; icon: typeof Home }[] = [
  { id: "consents", label: "Reports & Privacy", icon: FileSignature },
  { id: "scan_share", label: "Scan & Share", icon: QrCode },
  { id: "phr_locker", label: "PHR Health Locker", icon: FileText },
  { id: "abha", label: "ABHA Consent", icon: ShieldCheck },
  { id: "profile", label: "My Profile", icon: User },
];
const TABS = [...TABS_ROW_1, ...TABS_ROW_2];
// links into the earlier portal (CARE's own "Book appointment" button goes to #book)
const OLD_HASH: Record<string, Tab> = {
  book: "appointments", admission: "appointments", reports: "records", tests: "records", records: "records", rx: "meds",
  prefs: "consents", abha: "abha", card: "home",
};
const BLOOD: Record<string, string> = {
  A_positive: "A+", A_negative: "A−", B_positive: "B+", B_negative: "B−", AB_positive: "AB+", AB_negative: "AB−",
  O_positive: "O+", O_negative: "O−",
};
const THEME_KEY = "care_portal_theme";
const SIZE_KEY = "care_portal_text_size";
const SIZES = [100, 112, 125];

const TOKEN_STATUS: Record<string, string> = {
  CREATED: "Waiting", IN_PROGRESS: "Your turn: please go in", FULFILLED: "Seen", CANCELLED: "Cancelled",
};
const STAGE_TEXT: Record<string, string> = {
  with_resident: "Your turn: the resident is examining you, before the doctor",
  ready: "Examined by the resident: please wait to be called by the doctor",
  with_doctor: "With the doctor",
  verified: "With the doctor",
};

/** The doctor's live queue, token numbers only, with the patient's own token highlighted. */
function QueueStrip({ q, doctor }: { q: QueueBoard; doctor: string }) {
  const hidden = q.waiting_total - q.waiting.length;
  return (
    <div className="pp-subtle pp-stack-s" style={{ marginTop: 10 }}>
      <div className="pp-between">
        <div className="pp-sm" style={{ fontWeight: 700 }}>Queue for {doctor}</div>
        <div className="pp-xs pp-muted">{q.seen} seen · {q.waiting_total} waiting</div>
      </div>
      <div className="pp-row">
        <span className="pp-xs pp-muted" style={{ minWidth: 92 }}>Being seen</span>
        {q.serving.length ? q.serving.map((l) => <span key={l} className="pp-pill pp-sage">{l}</span>)
          : <span className="pp-xs pp-muted">No one yet</span>}
      </div>
      <div className="pp-row">
        <span className="pp-xs pp-muted" style={{ minWidth: 92 }}>Waiting, in order</span>
        {q.waiting.length === 0 && <span className="pp-xs pp-muted">No one waiting</span>}
        {q.waiting.map((w, i) => (
          <span key={w.label + i} className={`pp-pill ${w.you ? "" : "pp-grey"}`} title={w.review ? "Results review" : undefined}
            style={w.you ? { background: "var(--teal)", color: "#fff" } : undefined}>
            {w.label}{w.you && " · you"}
          </span>
        ))}
        {hidden > 0 && <span className="pp-xs pp-muted">+{hidden} more</span>}
      </div>
      <div className="pp-xs pp-muted">Shown in the order patients joined. The doctor may call some tokens out of turn, such as results reviews (R).</div>
    </div>
  );
}

function TokenCard({ t, title, onArrived, busy }: { t: TokenRow; title: string; onArrived?: () => void; busy?: boolean }) {
  const turn = t.status === "IN_PROGRESS" && t.stage !== "ready";
  if (t.status !== "IN_PROGRESS" && t.status !== "CREATED") {
    return <div className="pp-subtle pp-sm">Token <b>{t.label}</b> · {TOKEN_STATUS[t.status] ?? t.status} · {t.doctor}</div>;
  }
  return (
    <div className="pp-card-s" style={{ borderColor: turn ? "var(--sage)" : "var(--teal-line)", background: turn ? "var(--sage-soft)" : "var(--teal-soft)" }}>
      <div className="pp-label pp-muted">{title}</div>
      <div className="pp-row" style={{ gap: 28, alignItems: "flex-end", marginTop: 6 }}>
        <div><div className="pp-xs pp-muted">Your token</div><div style={{ fontSize: "2.4rem", fontWeight: 800, lineHeight: 1, color: "var(--teal-ink)" }}>{t.label}</div></div>
        <div><div className="pp-xs pp-muted">Now serving</div><div style={{ fontSize: "1.7rem", fontWeight: 700, lineHeight: 1 }}>{t.now_serving ?? "—"}</div></div>
        {t.status === "CREATED" && <div><div className="pp-xs pp-muted">Ahead of you</div><div style={{ fontSize: "1.7rem", fontWeight: 700, lineHeight: 1 }}>{t.ahead}</div></div>}
      </div>
      <div className="pp-sm" style={{ marginTop: 8, fontWeight: 600, color: turn ? "var(--sage)" : "var(--ink)" }}>
        {(t.stage && STAGE_TEXT[t.stage]) || TOKEN_STATUS[t.status] || t.status} · {t.doctor}
      </div>
      {t.wait && t.status === "CREATED" && (
        <div className="pp-sm" style={{ marginTop: 4 }}>
          <Clock size={14} style={{ display: "inline", verticalAlign: "-2px" }} /> About <b>{t.wait.minutes < 5 ? "a few" : t.wait.minutes} minutes</b> (around {hhmm(t.wait.at)})
          <span className="pp-xs pp-muted"> · {t.wait.basis === "today" ? `the doctor is seeing a patient every ${Math.round(t.wait.per_patient)} minutes today` : "an estimate until the doctor has seen a few patients"}</span>
        </div>
      )}
      {t.arrival && !t.arrival.arrived && (
        <div className="pp-subtle pp-sm" style={{ marginTop: 6, borderColor: "var(--amber)" }}>
          You joined the queue from home. <b>Come to the clinic in time</b>: the doctor calls tokens in order, and a
          token that is called when you are not there is marked missed.
          {onArrived && (
            <div className="pp-row" style={{ marginTop: 6 }}>
              <button type="button" className="pp-btn" disabled={busy} onClick={onArrived}><CheckCircle2 size={16} /> I am at the hospital now</button>
              <span className="pp-xs pp-muted">Or scan your AIIMS card at a kiosk, or tell the nurse at the clinic door.</span>
            </div>
          )}
        </div>
      )}
      {t.note && <div className="pp-xs pp-muted">{t.note}</div>}
      {t.queue_board && <QueueStrip q={t.queue_board} doctor={t.doctor} />}
    </div>
  );
}

function Card({ title, children, icon, aside }: { title: string; children: ReactNode; icon?: ReactNode; aside?: ReactNode }) {
  return (
    <section className="pp-card pp-stack">
      <div className="pp-between" style={{ alignItems: "center" }}>
        <h3 className="pp-h3">{icon}{title}</h3>{aside}
      </div>
      <div className="pp-legacy">{children}</div>
    </section>
  );
}

function greeting(now: Date) {
  const h = now.getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export default function PatientPortal({ selectedPatientId, selectPatient }: {
  selectedPatientId?: string; selectPatient?: (id: string) => void;
}) {
  const [data, setData] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [ownPick, setOwnPick] = useState<string | null>(null);
  const [evening, setEvening] = useState(() => localStorage.getItem(THEME_KEY) === "evening");
  const [lang, setLang] = usePortalLang();
  const [idleExpired, setIdleExpired] = useState(false);
  const [msgRange, setMsgRange] = useState<"all" | "today" | "week" | "month">("all");
  const [msgClearedAt, setMsgClearedAt] = useState<number>(() => {
    const saved = Number(localStorage.getItem("care_portal_msg_cleared_at") || "0");
    return Number.isFinite(saved) ? saved : 0;
  });
  const clearMessagesBefore = (cutoffMs: number) => {
    const next = Math.max(msgClearedAt, cutoffMs);
    localStorage.setItem("care_portal_msg_cleared_at", String(next));
    setMsgClearedAt(next);
  };

  // FB-04: keep header, left nav, and main panel theme synchronized.
  useEffect(() => {
    document.documentElement.classList.toggle("dark", evening);
    document.documentElement.style.colorScheme = evening ? "dark" : "light";
  }, [evening]);

  // FB-03: 15-minute inactivity timeout for patient portal sessions.
  useEffect(() => {
    let timer: number | undefined;
    const reset = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        portalApi("/api/care_quota/portal/logout/", { method: "POST" }).catch(() => {});
        clearPortalSession();
        setIdleExpired(true);
      }, 15 * 60 * 1000);
    };
    const evs = ["mousemove", "keydown", "click", "touchstart"];
    evs.forEach((ev) => window.addEventListener(ev, reset, { passive: true }));
    reset();
    return () => {
      window.clearTimeout(timer);
      evs.forEach((ev) => window.removeEventListener(ev, reset));
    };
  }, []);
  const rootRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(() => Number(localStorage.getItem(SIZE_KEY)) || 100);
  const [qr, setQr] = useState(false);
  const [abha, setAbha] = useState<Abha | null>(null);
  const [hash, setHash] = useState(() => window.location.hash.slice(1));
  const [booked, setBooked] = useState<string | null>(null);
  const [byDoctor, setByDoctor] = useState(false);
  const privacy = usePrivacy();
  const privacyOk = privacy.data?.status.state === "active";
  useDomTranslate(rootRef, lang, `${privacyOk}|${!!data}|${!!privacy.data}`);

  // text size scales CARE's whole page (its sizes are rem); put back on leaving
  useEffect(() => {
    document.documentElement.style.fontSize = size === 100 ? "" : `${size}%`;
    localStorage.setItem(SIZE_KEY, String(size));
    return () => { document.documentElement.style.fontSize = ""; };
  }, [size]);
  useEffect(() => { localStorage.setItem(THEME_KEY, evening ? "evening" : "daylight"); }, [evening]);

  useEffect(() => {
    const on = () => setHash(window.location.hash.slice(1));
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  // links from CARE's own page change the hash through the router, which fires no hashchange
  const routerHash = useLocation({ select: (l) => l.hash });
  useEffect(() => { setHash(window.location.hash.slice(1)); }, [routerHash]);
  useEffect(() => { if (hash === "card") setQr(true); }, [hash]);
  const go = (v: Tab | "book") => {
    if (v === "home") {
      if (window.location.hash) window.history.pushState(null, "", window.location.pathname + window.location.search);
      setHash("");
    } else window.location.hash = v;
    window.scrollTo({ top: 0 });
  };

  const load = useCallback(async () => {
    try { setData(await portalApi<Summary>("/api/care_quota/portal/summary/")); setError(null); }
    catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => {
    if (!privacyOk) return;
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, [load, privacyOk]);
  useEffect(() => {
    if (!privacyOk) return;
    const get = () => portalApi<Abha>("/api/care_quota/portal/abha/").then(setAbha).catch(() => setAbha(null));
    get();
    window.addEventListener(ABHA_LINKED_EVENT, get);  // the patient linked an ABHA (PortalServices LinkAbha)
    return () => window.removeEventListener(ABHA_LINKED_EVENT, get);
  }, [privacyOk]);

  const pid = selectedPatientId ?? ownPick ?? data?.patients[0]?.patient.id;
  const b = data?.patients.find((x) => x.patient.id === pid) ?? data?.patients[0];
  const meds = useMeds(b?.patient.id);

  const checkIn = async (row: TodayRow) => {
    setBusy(row.id);
    setError(null);
    const send = async (coords?: GeolocationCoordinates) => {
      try {
        await portalApi("/api/care_quota/portal/check_in/", {
          method: "POST", body: JSON.stringify({ appointment: row.id, latitude: coords?.latitude, longitude: coords?.longitude }),
        });
        await load();
      } catch (e) { setError((e as Error).message); }
      finally { setBusy(null); }
    };
    if (!data?.radius_m || !navigator.geolocation) return send();
    navigator.geolocation.getCurrentPosition((pos) => send(pos.coords), () => send(), { enableHighAccuracy: true, timeout: 15000 });
  };

  const located = (then: (coords?: GeolocationCoordinates) => void) => {
    if (!data?.radius_m || !navigator.geolocation) return then();
    navigator.geolocation.getCurrentPosition((pos) => then(pos.coords), () => then(), { enableHighAccuracy: true, timeout: 15000 });
  };
  const queueJoin = (row: TodayRow, arrived: boolean) => {
    setBusy(row.id);
    setError(null);
    const send = async (coords?: GeolocationCoordinates) => {
      try {
        await portalApi("/api/care_quota/portal/queue/join/", {
          method: "POST", body: JSON.stringify({ appointment: row.id, arrived, latitude: coords?.latitude, longitude: coords?.longitude }),
        });
        await load();
      } catch (e) { setError((e as Error).message); }
      finally { setBusy(null); }
    };
    if (!arrived) return send();
    located(send);
  };

  const root = (inner: ReactNode) => (
    <div ref={rootRef} className={`pp ${evening ? "pp-evening" : ""}`}>
      <style>{PORTAL_CSS}</style>
      {inner}
    </div>
  );
  // DPDP: nothing of the portal until the privacy notice is accepted (privacy.py)
  if (!privacyOk) return root(<PrivacyGate p={privacy} />);
  if (!data || !b) return error ? root(<div className="pp-main"><div className="pp-card pp-sm" style={{ color: "var(--rose)" }}>{error}</div></div>) : null;

  const tab: Tab = (TABS.some((t) => t.id === hash) ? hash : OLD_HASH[hash] ?? "home") as Tab;
  const showBook = hash === "book";
  const pick = (id: string) => { setOwnPick(id); selectPatient?.(id); };
  const myAbha = abha?.abdm.active ? abha.patients.find((x) => x.patient.id === b.patient.id) : undefined;
  const visibleMessages = (b.messages ?? []).filter((m) => {
    const ts = new Date(m.at).getTime();
    if (msgClearedAt > 0 && ts <= msgClearedAt) return false;
    if (msgRange === "today") return Date.now() - ts <= 864e5;
    if (msgRange === "week") return Date.now() - ts <= 7 * 864e5;
    if (msgRange === "month") return Date.now() - ts <= 30 * 864e5;
    return true;
  });
  const unseen = visibleMessages.filter((m) => !b.messages_seen_at || m.at > b.messages_seen_at);
  const first = b.patient.name.split(" ")[0];

  const markSeen = async () => {
    setBusy("seen");
    try {
      await portalApi("/api/care_quota/portal/messages/seen/", { method: "POST", body: JSON.stringify({ patient: b.patient.id }) });
      await load();
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(null); }
  };

  // the same message goes out by SMS and WhatsApp: one notice per message, listing the channels
  const messageList = (all: boolean) => {
    const groups: { text: string; at: string; to: string; msgs: Msg[] }[] = [];
    for (const m of all ? visibleMessages : unseen) {
      const g = groups.find((x) => x.text === m.text && Math.abs(new Date(x.at).getTime() - new Date(m.at).getTime()) < 36e5);
      if (g) { g.msgs.push(m); if (!g.to) g.to = m.to; } else groups.push({ text: m.text, at: m.at, to: m.to, msgs: [m] });
    }
    if (!groups.length) return all ? <div className="pp-card pp-sm pp-muted">No messages in the last 90 days.</div> : null;
    const names = (ms: Msg[]) => ms.map((m) => (m.channel === "whatsapp" ? "WhatsApp" : "SMS")).join(" and ");
    return (
      <div className="pp-stack-s">
        {groups.map((g) => {
          const phone = g.msgs.filter((m) => m.channel !== "portal");
          const ok = phone.filter((m) => m.status !== "failed");
          const stub = phone.filter((m) => m.status === "stub");
          return (
            <div key={g.at + g.text} className="pp-card-s" style={{ borderColor: "color-mix(in srgb, var(--sky) 30%, transparent)" }}>
              <div className="pp-between">
                <div className="pp-sm" style={{ fontWeight: 700, color: "var(--sky)" }}>
                  {!phone.length ? "Message from the hospital" : ok.length ? `${names(ok)} sent to your mobile ${g.to}` : `We could not message your mobile ${g.to}`}
                </div>
                <div className="pp-xs pp-muted">{dmy(g.at)} {hhmm(g.at)}</div>
              </div>
              <p className="pp-sm" style={{ margin: "6px 0 0" }}>“{g.text}”</p>
              {stub.length > 0 && (
                <p className="pp-xs" style={{ margin: "6px 0 0", color: "var(--amber)" }}>
                  {names(stub)} sending is not yet connected at the hospital, so this has not reached your phone. It is shown here instead.
                </p>
              )}
            </div>
          );
        })}
        {!all && (
          <div className="pp-row">
            <button type="button" className="pp-btn" disabled={busy === "seen"} onClick={markSeen}>
              {busy === "seen" ? "Saving…" : groups.length > 1 ? `I have seen these ${groups.length} messages` : "I have seen this message"}
            </button>
            <span className="pp-xs pp-muted">They stay under Messages.</span>
          </div>
        )}
      </div>
    );
  };

  // ---------------------------------------------------------------- home
  const live = b.today.find((r) => r.token && ["CREATED", "IN_PROGRESS"].includes(r.token.status));
  const todayBooked = b.today.find((r) => r.status === "booked");
  const next = b.upcoming?.[0];
  const planned = b.admissions.find((a) => a.status === "planned" || a.status === "in_progress");
  const prepFor = (k: { order?: string; admission?: string }) =>
    (b.preparation ?? []).find((x) => (k.order && x.order === k.order) || (k.admission && x.admission === k.admission));
  const hero = (
    <section className="pp-card">
      {b.today.length || b.review_tokens.length ? (
        <div className="pp-stack">
          <div className="pp-row"><span className="pp-pill pp-teal">Today at the hospital</span></div>
          {b.today.map((r) => (
            <div key={r.id} className="pp-stack-s">
              <div className="pp-h2">{r.clinic}</div>
              <div className="pp-sm pp-muted">{r.doctor} · {r.facility}</div>
              <div className="pp-row pp-sm" style={{ fontWeight: 600, gap: 16 }}>
                <span className="pp-row" style={{ gap: 6, color: "var(--teal-ink)" }}><Calendar size={16} /> Today</span>
                <span className="pp-row" style={{ gap: 6 }}><Clock size={16} className="pp-muted" /> {hhmm(r.slot_start)}</span>
              </div>
              {r.teleconsult ? (
                <div className="pp-subtle pp-stack-s" style={{ marginTop: 4 }}>
                  {r.teleconsult.mode === "video" ? (
                    r.teleconsult.open_now && r.teleconsult.link ? (
                      <a className="pp-btn" href={r.teleconsult.link} target="_blank" rel="noreferrer" style={{ alignSelf: "flex-start" }}>
                        <Video size={16} /> Join the video consultation
                      </a>
                    ) : <div className="pp-sm"><Video size={14} style={{ display: "inline", verticalAlign: "-2px" }} /> The Join button appears here at {hhmm(r.teleconsult.opens)}.</div>
                  ) : (
                    <div className="pp-sm"><Phone size={14} style={{ display: "inline", verticalAlign: "-2px" }} /> The doctor will phone you on your mobile number ending {r.teleconsult.phone} at about {hhmm(r.slot_start)}. Keep your phone with you, in a quiet place.</div>
                  )}
                  <div className="pp-xs pp-muted">If the video does not work, the doctor will phone you instead (audio only).</div>
                </div>
              ) : r.token ? <TokenCard t={r.token} title="Consultation" busy={busy === r.id} onArrived={() => queueJoin(r, true)} /> : r.status === "booked" ? (
                <div className="pp-row" style={{ marginTop: 4 }}>
                  <button type="button" className="pp-btn" disabled={!r.can_check_in || busy === r.id} onClick={() => checkIn(r)}>
                    <CheckCircle2 size={16} /> {busy === r.id ? "Checking in…" : "I have arrived: check in"}
                  </button>
                  {r.can_join_remotely && (
                    <button type="button" className="pp-btn-o" disabled={busy === r.id} onClick={() => queueJoin(r, false)}>
                      <Home size={14} style={{ color: "var(--teal)" }} /> Join the queue from home
                    </button>
                  )}
                  <button type="button" className="pp-btn-o" onClick={() => setQr(true)}><QrCode size={14} style={{ color: "var(--teal)" }} /> Show OPD pass QR</button>
                  <span className="pp-xs pp-muted" style={{ flexBasis: "100%" }}>
                    {r.check_in_note ?? "We use your phone's location to confirm you are at the hospital."}
                  </span>
                </div>
              ) : <div className="pp-xs pp-muted">Status: {r.status.replace("_", " ")}</div>}
            </div>
          ))}
          {b.review_tokens.map((t) => <TokenCard key={t.id} t={t} title="Results review: your reports are ready" />)}
        </div>
      ) : next ? (
        <div className="pp-stack">
          <div className="pp-between">
            <div className="pp-stack-s">
              <div className="pp-row"><span className="pp-pill pp-teal">Upcoming OPD appointment</span></div>
              <div className="pp-h2">{next.clinic}</div>
              <div className="pp-sm pp-muted">{next.doctor}</div>
              <div className="pp-row pp-sm" style={{ fontWeight: 600, gap: 16 }}>
                <span className="pp-row" style={{ gap: 6, color: "var(--teal-ink)" }}><Calendar size={16} /> {new Date(next.slot_start).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</span>
                <span className="pp-row" style={{ gap: 6 }}><Clock size={16} className="pp-muted" /> {hhmm(next.slot_start)}</span>
              </div>
            </div>
            <div className="pp-stack-s" style={{ alignItems: "flex-end" }}>
              <button type="button" className="pp-btn-o" onClick={() => setQr(true)}><QrCode size={14} style={{ color: "var(--teal)" }} /> Show OPD pass QR</button>
              <button type="button" className="pp-link" onClick={() => go("appointments")}>Change or cancel</button>
            </div>
          </div>
          {(b.upcoming ?? []).slice(1).map((u) => (
            <div key={u.id} className="pp-card-s pp-between" style={{ alignItems: "center" }}>
              <div className="pp-stack-s" style={{ gap: 2 }}>
                <div className="pp-sm" style={{ fontWeight: 700 }}>{u.clinic}{u.doctor ? ` · ${u.doctor}` : ""}</div>
                <div className="pp-xs pp-muted">
                  {new Date(u.slot_start).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" })} · {hhmm(u.slot_start)}
                </div>
              </div>
              <button type="button" className="pp-link" onClick={() => go("appointments")}>View ›</button>
            </div>
          ))}
        </div>
      ) : (
        <div className="pp-between" style={{ alignItems: "center" }}>
          <div className="pp-stack-s">
            <div className="pp-row"><span className="pp-pill pp-grey">No upcoming appointment</span></div>
            <div className="pp-sm pp-muted">Book a visit to an OPD or clinic, or with a particular doctor.</div>
          </div>
          <div className="pp-row">
            <button type="button" className="pp-btn" onClick={() => go("book")}><Calendar size={14} /> Book an appointment</button>
            <button type="button" className="pp-btn-o" onClick={() => setQr(true)}><QrCode size={14} style={{ color: "var(--teal)" }} /> My AIIMS card</button>
          </div>
        </div>
      )}
      {(todayBooked || next) && !live && (
        <div className="pp-subtle pp-xs" style={{ marginTop: 14 }}>
          <b>Visit preparation:</b> bring your AIIMS card (or show its QR), your earlier reports and the medicines you take. Arrive a little before your time to check in.
        </div>
      )}
    </section>
  );
  const prefsNudge = b.message_prefs?.consent ? null : (
    <button type="button" className="pp-card-s pp-click" onClick={() => go("consents")}
      style={{ textAlign: "left", borderColor: "color-mix(in srgb, var(--amber) 40%, transparent)", background: "var(--amber-soft)", color: "var(--ink)", width: "100%" }}>
      <b className="pp-sm">Choose how the hospital may message you.</b>{" "}
      <span className="pp-xs">{consentSummary(b.message_prefs ?? null)}</span>{" "}
      <span className="pp-xs">Tap to choose SMS or WhatsApp for appointments, token alerts and results.</span>
    </button>
  );
  const homeTab = (
    <>
      <div>
        <h1 className="pp-h1"><span>{greeting(new Date())}</span>, {first}</h1>
        <p className="pp-sm pp-muted" style={{ margin: "2px 0 0" }}>Here is your next hospital visit and today's care plan.</p>
      </div>
      <NoticeCards notices={b.notices ?? []} onChanged={load} />
      {hero}
      {prefsNudge}
      {unseen.length > 0 && (
        <section className="pp-stack-s">
          <h3 className="pp-h3"><Bell size={16} style={{ color: "var(--sky)" }} /> New messages</h3>
          {messageList(false)}
        </section>
      )}
      <RecoveryCheckinCard key={b.patient.id} patientId={b.patient.id} />
      <VisitFeedbackCard key={`fb-${b.patient.id}`} patientId={b.patient.id} />
      <PortalPasses key={`vp-${b.patient.id}`} patientId={b.patient.id} />
      {b.first_visit_docs && <FirstVisitDocs patientId={b.patient.id} kinds={b.first_visit_docs.kinds} onDone={load} />}
      {planned && (
        <section className="pp-card-s pp-click" role="button" tabIndex={0} onClick={() => go("appointments")}
          style={{ borderColor: "color-mix(in srgb, var(--amber) 40%, transparent)" }}>
          <div className="pp-sm" style={{ fontWeight: 700 }}>{planned.status === "planned" ? "Admission advised" : "You are admitted"}</div>
          <div className="pp-xs pp-muted">{dmy(planned.started)}{planned.request.ward && ` · ${planned.request.ward}`}{planned.request.expected_date && ` · admit on ${planned.request.expected_date}`}
            {planned.status === "planned" && " · please bring this to the admission counter"}</div>
          <div className="pp-xs" style={{ color: "var(--teal-ink)", fontWeight: 600, marginTop: 4 }}>
            {planned.status === "planned" ? "Before you come: fill in the form, sign the consent forms and pay a deposit ›" : "Running bill and deposits ›"}
          </div>
          {planned.status === "planned" && prepFor({ admission: planned.id }) && (
            <div onClick={(e) => e.stopPropagation()}><PrepSteps p={prepFor({ admission: planned.id })!} open={false} /></div>
          )}
        </section>
      )}
      <div className="pp-grid2">
        <TodayMedicines m={meds} onAll={() => go("meds")} />
        <LatestUpdate reports={b.reports ?? []} onOpen={() => go("records")} />
      </div>
    </>
  );

  // ---------------------------------------------------------------- appointments
  const bookCard = (
    <Card title="Book an appointment" icon={<Calendar size={16} style={{ color: "var(--teal)" }} />}>
      <div className="pp-stack">
        {booked && (
          <div className="pp-subtle pp-sm" style={{ background: "var(--sage-soft)", color: "var(--sage)" }}>
            {booked} <button type="button" className="pp-link" onClick={() => { setBooked(null); go("appointments"); }}>See my appointments</button>
          </div>
        )}
        <div className="pp-seg" style={{ alignSelf: "flex-start" }}>
          <button type="button" aria-pressed={!byDoctor} onClick={() => setByDoctor(false)}>OPD / clinic (department)</button>
          <button type="button" aria-pressed={byDoctor} onClick={() => setByDoctor(true)}>A particular doctor</button>
        </div>
        {byDoctor ? <BookAppointment /> : (
          <DepartmentBook key={b.patient.id} patientId={b.patient.id} onDone={(m) => { setBooked(m); load(); }} />
        )}
      </div>
    </Card>
  );
  const appointmentsTab = (
    <>
      <div className="pp-between" style={{ alignItems: "center" }}>
        <div>
          <h2 className="pp-h2">Appointments</h2>
          <p className="pp-sm pp-muted" style={{ margin: "2px 0 0" }}>Your visits, your place in today's queue, and booking.</p>
        </div>
        {!showBook && <button type="button" className="pp-btn" onClick={() => go("book")}><Calendar size={14} /> Book an appointment</button>}
      </div>
      {showBook && bookCard}
      {(b.today.length > 0 || b.review_tokens.length > 0) && hero}
      <Card title="My appointments"><MyAppointments patientId={b.patient.id} onChanged={load} /></Card>
      <MyWaitlist key={`wl-${b.patient.id}`} patientId={b.patient.id} onBooked={load} refresh={booked} />
      <OtWaitlistCard key={`ot-${b.patient.id}`} patientId={b.patient.id} />
      <Card title="Help at the hospital"><AssistanceCard key={`as-${b.patient.id}`} patientId={b.patient.id} /></Card>
      <Card title="Admission">
        {!b.admissions.length ? <p className="pp-sm pp-muted" style={{ margin: 0 }}>No admission advised.</p> : (
          <ul className="pp-stack-s pp-sm" style={{ margin: 0, padding: 0, listStyle: "none" }}>
            {b.admissions.map((a) => (
              <li key={a.id}>
                <b>{a.status === "planned" ? "Admission advised" : a.status === "in_progress" ? "Admitted" : a.status}</b>
                {" "}on {dmy(a.started)}{a.request.requested_by && ` by ${a.request.requested_by}`}
                {a.request.ward && ` · ${a.request.ward}`}{a.request.expected_date && ` · admit on ${a.request.expected_date}`}
                <div className="pp-xs pp-muted">{a.request.reason}</div>
                {a.status === "planned" && <div className="pp-xs pp-muted">Please bring this to the admission counter.</div>}
                {a.status === "planned" && prepFor({ admission: a.id }) && <PrepSteps p={prepFor({ admission: a.id })!} />}
                {(a.status === "planned" || a.status === "in_progress") && <AdmissionPrep admission={a.id} status={a.status} />}
              </li>
            ))}
          </ul>
        )}
      </Card>
      {!showBook && bookCard}
    </>
  );

  // ---------------------------------------------------------------- records
  const held = (b.held_reports?.length ?? 0) > 0 && (
    <div className="pp-card-s" style={{ borderColor: "color-mix(in srgb, var(--amber) 35%, transparent)", background: "var(--amber-soft)" }}>
      <div className="pp-sm" style={{ fontWeight: 700, color: "var(--amber)" }}>Ready, waiting for your doctor's review</div>
      <p className="pp-xs" style={{ margin: "2px 0 6px" }}>Your doctor will go over these results with you at your results review. They appear here after that.</p>
      {b.held_reports!.map((h) => <div key={h.id} className="pp-sm">{h.title}<span className="pp-xs pp-muted"> · {h.category} · {dmy(h.date)}{h.ordered_by && ` · ordered by ${h.ordered_by}`}</span></div>)}
    </div>
  );
  const recordsExtra = (
    <>
      <Card title="Tests to be done" icon={<FlaskConical size={16} style={{ color: "var(--teal)" }} />}>
        {!b.investigations.length ? <p className="pp-sm pp-muted" style={{ margin: 0 }}>None pending.</p> : (
          <ul className="pp-stack-s" style={{ margin: 0, padding: 0, listStyle: "none" }}>
            {b.investigations.map((o) => (
              <li key={o.id} className="pp-subtle">
                <div className="pp-sm" style={{ fontWeight: 700 }}>{o.title}</div>
                <div className="pp-xs pp-muted">{orderStatus[o.status] ?? o.status}{o.where && ` · go to ${o.where}`} · ordered {dmy(o.ordered)}{o.ordered_by && ` by ${o.ordered_by}`}</div>
                {prepFor({ order: o.id }) ? <PrepSteps p={prepFor({ order: o.id })!} open={false} />
                  : o.instructions && <div className="pp-xs">{o.instructions}</div>}
              </li>
            ))}
          </ul>
        )}
        {b.results_ready.length > 0 && (
          <p className="pp-xs pp-muted" style={{ margin: "8px 0 0" }}>
            Done in the last 30 days: {b.results_ready.map((o) => o.title).join(", ")}. When all are done you get a results-review token for your doctor.
          </p>
        )}
      </Card>
      <Card title="Signed e-prescriptions" icon={<FileSignature size={16} style={{ color: "var(--teal)" }} />}>
        <EPrescriptions patientId={b.patient.id} />
      </Card>
      <Card title="Done at another laboratory?"><OutsideTests patientId={b.patient.id} /></Card>
      <Card title="My uploaded documents"><MyRecords patientId={b.patient.id} /></Card>
      <ImmunisationCard key={`imm-${b.patient.id}`} patientId={b.patient.id} />
      <AccessLog key={`log-${b.patient.id}`} patientId={b.patient.id} />
    </>
  );

  const downloadRx = (v: Rx) => {
    const w = window.open("", "_blank", "width=760,height=900");
    if (!w) return;
    w.opener = null;
    const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
    const rows = v.items.map((i) =>
      `<tr><td><b>${esc(i.name)}</b></td><td>${esc(i.dosage || "As directed")}</td><td>${esc(i.status || "active")}</td><td>${esc(i.note || "—")}</td></tr>`
    ).join("");
    w.document.write(`<!doctype html><html><head><title>AIIMS-CARE Prescription</title><style>body{font:14px/1.5 system-ui,sans-serif;color:#111;margin:32px}h1{font-size:18px;margin:0 0 4px}.m{color:#555;font-size:12px;margin-bottom:16px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #cbd5e1;padding:8px;text-align:left;font-size:13px}th{background:#f1f5f9}</style></head><body><h1>AIIMS-CARE Outpatient Prescription</h1><div class="m">Patient: ${esc(b.patient.name)}${b.uhid ? ` · UHID: ${esc(b.uhid)}` : ""} · Date: ${esc(dmy(v.date))}${v.doctor ? ` · Doctor: ${esc(v.doctor)}` : ""}</div><table><tr><th>Medicine</th><th>Dosage & Schedule</th><th>Status</th><th>Instructions / Notes</th></tr>${rows}</table></body></html>`);
    w.document.close();
    w.focus();
    w.print();
  };

  // ---------------------------------------------------------------- medicines: earlier prescriptions by visit
  const rxHistory = b.prescriptions.length > 0 && (
    <details className="pp-card" open>
      <summary className="pp-h3" style={{ cursor: "pointer" }}>Prescriptions by visit (last 6 months)</summary>
      <div className="pp-stack" style={{ marginTop: 12 }}>
        {b.prescriptions.slice(0, 8).map((v) => (
          <div key={v.visit} className="pp-subtle pp-stack-s">
            <div className="pp-between" style={{ alignItems: "center" }}>
              <div className="pp-xs pp-muted">{dmy(v.date)}{v.doctor && ` · Dr ${v.doctor}`}</div>
              <button type="button" className="pp-btn-o" onClick={() => downloadRx(v)}>Download prescription</button>
            </div>
            <ul style={{ margin: "4px 0 0", paddingLeft: 18 }} className="pp-sm">
              {v.items.map((i, n) => (
                <li key={n} style={{ marginBottom: 4 }}>
                  <b>{i.name}</b>
                  {i.dosage ? <span className="pp-muted"> · {i.dosage}</span> : <span className="pp-muted"> · As directed</span>}
                  {i.status && <span className="pp-pill pp-grey" style={{ marginLeft: 6 }}>{i.status}</span>}
                  {i.note && <div className="pp-xs pp-muted">Note: {i.note}</div>}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </details>
  );

  const body: Record<Tab, ReactNode> = {
    profile: (
      <>
        <div><h2 className="pp-h2">My profile</h2><p className="pp-sm pp-muted" style={{ margin: "2px 0 0" }}>Your demographic, contact, and hospital registration details.</p></div>
        <PatientProfileCard patientId={b.patient.id} abha={myAbha} />
      </>
    ),
    home: homeTab,
    appointments: appointmentsTab,
    records: <RecordsTab key={b.patient.id} patientId={b.patient.id} patientName={b.patient.name} reports={b.reports ?? []} held={held} extra={recordsExtra} />,
    phr_locker: (
      <>
        <div><h2 className="pp-h2">PHR Health Locker</h2><p className="pp-sm pp-muted" style={{ margin: "2px 0 0" }}>Unified FHIR records across AIIMS-CARE and linked external hospitals (HIPs).</p></div>
        <PhrLockerPanel patientId={b.patient.id} />
      </>
    ),
    meds: <><MedicinesTab m={meds} history={rxHistory} onBook={() => go("book")} /><div style={{ marginTop: 22 }}><MedReminders patientId={b.patient.id} /></div><div style={{ marginTop: 22 }}><PharmacyStockCard patientId={b.patient.id} /></div></>,
    bills: (
      <>
        <div><h2 className="pp-h2">Bills & payments</h2><p className="pp-sm pp-muted" style={{ margin: "2px 0 0" }}>Services to pay for, your bills and receipts.</p></div>
        <Card title="Bills and payments" icon={<CreditCard size={16} style={{ color: "var(--teal)" }} />}><BillsAndPayments patientId={b.patient.id} /></Card>
      </>
    ),
    messages: (
      <>
        <div className="pp-between" style={{ alignItems: "center" }}>
          <div><h2 className="pp-h2">Messages</h2><p className="pp-sm pp-muted" style={{ margin: "2px 0 0" }}>Hospital notifications, visit messages, and alerts.</p></div>
          <div className="pp-row">
            {(["all", "today", "week", "month"] as const).map((r) => (
              <button key={r} type="button" className="pp-filter" aria-pressed={msgRange === r} onClick={() => setMsgRange(r)}>
                {r === "all" ? "Last 90 days" : r === "today" ? "Today" : r === "week" ? "This week" : "This month"}
              </button>
            ))}
          </div>
        </div>
        <div className="pp-card-s pp-row" style={{ justifyContent: "space-between" }}>
          <span className="pp-xs pp-muted" style={{ fontWeight: 700 }}>Clear messages:</span>
          <div className="pp-row">
            <button type="button" className="pp-btn-o" onClick={() => clearMessagesBefore(Date.now())}>Clear all</button>
            <button type="button" className="pp-btn-o" onClick={() => clearMessagesBefore(Date.now() - 7 * 864e5)}>Older than 1 week</button>
            <button type="button" className="pp-btn-o" onClick={() => clearMessagesBefore(Date.now() - 30 * 864e5)}>Older than 1 month</button>
            <button type="button" className="pp-btn-o" onClick={() => clearMessagesBefore(Date.now() - 90 * 864e5)}>Older than 3 months</button>
          </div>
        </div>
        <PushAlerts />
        {unseen.length > 0 && messageList(false)}
        {messageList(true)}
        <CareMessages key={`cm-${b.patient.id}`} patientId={b.patient.id} />
        <Complaints key={`gr-${b.patient.id}`} patientId={b.patient.id} />
      </>
    ),
    consents: (
      <>
        <div><h2 className="pp-h2">Reports & privacy</h2><p className="pp-sm pp-muted" style={{ margin: "2px 0 0" }}>Report delivery and messages, family access, and your data privacy.</p></div>
        <div className="pp-stack">
          <Card title="Report delivery and messages" icon={<MessageSquare size={16} style={{ color: "var(--teal)" }} />}>
            <MessagePrefs mode="portal" patientId={b.patient.id} onSaved={load} />
          </Card>
          <FamilyLinks onChanged={load} />
          <PrivacyAndData p={privacy} patientId={b.patient.id} onClosed={() => { setData(null); privacy.load(); }} />
        </div>
      </>
    ),
    abha: (
      <>
        <div><h2 className="pp-h2">ABHA consent</h2><p className="pp-sm pp-muted" style={{ margin: "2px 0 0" }}>Manage your ABHA digital health locker, linked records, and ABDM consent requests.</p></div>
        <div className="pp-stack">
          <PhrConsentManagerPanel patientId={b.patient.id} />
          <AbhaLocker patientId={b.patient.id} abha={myAbha} active={!!abha?.abdm.active} onQr={() => setQr(true)} />
        </div>
      </>
    ),
    scan_share: (
      <>
        <div><h2 className="pp-h2">ABDM Scan & Share</h2><p className="pp-sm pp-muted" style={{ margin: "2px 0 0" }}>Share your verified ABHA demographics with a facility registration counter for an instant OPD token.</p></div>
        <PhrScanSharePanel patientId={b.patient.id} />
      </>
    ),
  };

  return root(
    <>
      <header className="pp-head">
        <div className="pp-wrap pp-between" style={{ alignItems: "center" }}>
          <div className="pp-row" style={{ gap: 12, flexWrap: "nowrap" }}>
            <div className="pp-mark"><Heart size={20} /></div>
            <div>
              <div className="pp-row" style={{ gap: 8 }}>
                <span className="pp-brand">{b.patient.name}</span>
                {myAbha?.abha_number || myAbha?.abha_address ? <span className="pp-pill pp-teal">ABHA linked</span> : null}
              </div>
              <div className="pp-xs pp-muted" style={{ fontVariantNumeric: "tabular-nums" }}>
                {[b.uhid && `UHID ${b.uhid}`, b.patient.age != null && `${b.patient.age} y`,
                  b.patient.gender && b.patient.gender[0].toUpperCase() + b.patient.gender.slice(1), b.blood_group && `Blood group ${BLOOD[b.blood_group] ?? b.blood_group}`]
                  .filter(Boolean).join(" · ")}
              </div>
            </div>
          </div>
          <div className="pp-row">
            {data.patients.length > 1 && (
              <div className="pp-seg" role="group" aria-label="Whose records">
                <Users size={14} style={{ color: "var(--teal)", margin: "0 4px 0 6px" }} />
                {data.patients.map((x) => (
                  <button key={x.patient.id} type="button" aria-pressed={x.patient.id === b.patient.id} onClick={() => pick(x.patient.id)}>
                    {x.patient.name.split(" ")[0]}
                  </button>
                ))}
              </div>
            )}
            <select className="pp-btn-o" data-no-translate aria-label="Language" value={lang}
              onChange={(e) => setLang(e.target.value as Lang)}>
              {PORTAL_LANGUAGES.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
            </select>
            <button type="button" className="pp-btn-o" title="Text size" aria-label={`Text size ${size}%`}
              onClick={() => setSize(SIZES[(SIZES.indexOf(size) + 1) % SIZES.length])}>A+ ({size}%)</button>
            <button type="button" className="pp-btn-o" aria-pressed={evening} onClick={() => setEvening(!evening)}>
              {evening ? <><Sun size={14} style={{ color: "#FBBF24" }} /> Daylight</> : <><Moon size={14} /> Evening</>}
            </button>
          </div>
        </div>
        <nav className="pp-wrap pp-tabs-rows" role="tablist" aria-label="Patient portal">
          {[TABS_ROW_1, TABS_ROW_2].map((row, ri) => (
            <div key={ri} className="pp-tabs-row">
              {row.map((t) => {
                const Icon = t.icon;
                const n = t.id === "messages" ? unseen.length : t.id === "meds" ? (meds.meds?.active.filter((x) => x.refill?.status === "visit").length ?? 0) : 0;
                return (
                  <button key={t.id} type="button" role="tab" className="pp-tab" aria-selected={tab === t.id} onClick={() => go(t.id)}>
                    <Icon size={16} /> {t.label}{n > 0 && <span className="pp-badge">{n}</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
      </header>
      <main className="pp-main">
        {error && <div className="pp-card-s pp-sm" style={{ color: "var(--rose)" }}>{error}</div>}
        {body[tab]}
      </main>
      {qr && (
        <div className="pp-overlay" onClick={() => { setQr(false); if (hash === "card") go("home"); }}>
          <div className="pp-modal" role="dialog" aria-modal="true" aria-label="My AIIMS card" onClick={(e) => e.stopPropagation()}>
            <div className="pp-between" style={{ alignItems: "center" }}>
              <span className="pp-label" style={{ color: "var(--teal-ink)" }}>AIIMS card & OPD pass</span>
              <button type="button" className="pp-iconbtn" aria-label="Close" onClick={() => { setQr(false); if (hash === "card") go("home"); }}><X size={16} /></button>
            </div>
            <div className="pp-paper"><AimsCard patientId={b.patient.id} /></div>
            <p className="pp-xs pp-muted" style={{ margin: 0, textAlign: "center" }}>Show this QR at the registration counter, OPD or pharmacy.</p>
          </div>
        </div>
      )}
    </>,
  );
}

type AbhaConsentItem = {
  consent_id: string;
  status: string;
  hiu_name: string;
  purpose_code: string;
  hi_types: string[];
  date_from: string | null;
  date_to: string | null;
  data_erase_at: string | null;
  notified_at: string | null;
};
type AbhaContextItem = {
  reference_number: string;
  display: string;
  hi_types: string[];
  status: string;
  linked_via: string;
  linked_at: string | null;
};
type AbhaConsents = { active: boolean; consents: AbhaConsentItem[]; linked_contexts: AbhaContextItem[] };

/** ABHA locker: the existing ABHA screen, plus which kinds of record the hospital may link to the ABHA. */
function AbhaLocker({ patientId, abha, active, onQr }: {
  patientId: string; abha?: { abha_number?: string | null; abha_address?: string | null }; active: boolean; onQr: () => void;
}) {
  const [share, setShare] = useState<AbhaShare | null>(null);
  const [consents, setConsents] = useState<AbhaConsents | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    portalApi<AbhaShare>(`/api/care_quota/portal/abha_share/?patient=${patientId}`).then(setShare).catch((e) => setError((e as Error).message));
    if (active) {
      portalApi<AbhaConsents>(`/api/care_quota/portal/abha_consents/?patient=${patientId}`).then(setConsents).catch(() => setConsents(null));
    } else {
      setConsents(null);
    }
  }, [patientId, active]);
  const toggle = async (k: string) => {
    if (!share) return;
    const choices = { ...share.choices, [k]: !share.choices[k] };
    setShare({ ...share, choices });
    try {
      setShare(await portalApi<AbhaShare>("/api/care_quota/portal/abha_share/", { method: "POST", body: JSON.stringify({ patient: patientId, ...choices }) }));
    } catch (e) { setError((e as Error).message); }
  };
  const KINDS: [string, string][] = [["lab_reports", "Lab and diagnostic reports"], ["discharge_summaries", "Discharge summaries"], ["prescriptions", "OPD prescriptions"]];
  return (
    <section className="pp-card pp-stack">
      <div className="pp-between">
        <div>
          <h3 className="pp-h3"><ShieldCheck size={16} style={{ color: "var(--teal)" }} /> ABHA digital health locker</h3>
          <p className="pp-xs pp-muted" style={{ margin: "4px 0 0", fontVariantNumeric: "tabular-nums" }}>
            {abha?.abha_number || abha?.abha_address ? <>ABHA: <b>{abha.abha_number}</b>{abha.abha_address && ` (${abha.abha_address})`}</> : "No ABHA linked yet."}
          </p>
        </div>
        <button type="button" className="pp-btn" onClick={onQr}><QrCode size={14} /> Show my QR</button>
      </div>
      <div className="pp-legacy"><MyAbha patientId={patientId} /></div>
      <hr className="pp-hr" />
      <div className="pp-stack-s">
        <div className="pp-sm" style={{ fontWeight: 700 }}>Records to link to my ABHA</div>
        <div className="pp-xs pp-muted">
          {active ? "New records of these kinds are linked to your ABHA, so you can share them with other hospitals and doctors."
            : "Saved now; used once the hospital switches on ABHA. Nothing is shared until then."}
        </div>
        {KINDS.map(([k, l]) => {
          const on = share?.choices[k] ?? true;
          return (
            <button key={k} type="button" className={`pp-switch ${on ? "pp-switch-on" : ""}`} aria-pressed={on} disabled={!share} onClick={() => toggle(k)}>
              <span className="pp-sm" style={{ fontWeight: 600 }}>{l}</span>
              <span className="pp-knob">{on ? "ON" : "OFF"}</span>
            </button>
          );
        })}
        {share?.saved_at && <div className="pp-xs pp-muted">Saved {dmy(share.saved_at)} {hhmm(share.saved_at)}</div>}
        {error && <div className="pp-xs" style={{ color: "var(--rose)" }}>{error}</div>}
      </div>
      {active && consents && (
        <>
          <hr className="pp-hr" />
          <div className="pp-stack-s">
            <div className="pp-sm" style={{ fontWeight: 700 }}>Linked hospital visits ({consents.linked_contexts.length})</div>
            {consents.linked_contexts.length === 0 ? (
              <div className="pp-xs pp-muted">No visits linked to your ABHA yet.</div>
            ) : (
              <ul className="pp-stack-s" style={{ listStyle: "none", padding: 0, margin: 0 }}>
                {consents.linked_contexts.map((ctx) => (
                  <li key={ctx.reference_number} className="pp-subtle pp-sm">
                    <div className="pp-between">
                      <b>{ctx.display || ctx.reference_number}</b>
                      <span className={`pp-pill ${ctx.status === "LINKED" ? "pp-pill-ok" : "pp-pill-warn"}`}>{ctx.status}</span>
                    </div>
                    <div className="pp-xs pp-muted">
                      {ctx.hi_types.join(", ") || "Visit"}
                      {ctx.linked_at && ` · Linked ${dmy(ctx.linked_at)}`}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <hr className="pp-hr" />
          <div className="pp-stack-s">
            <div className="pp-sm" style={{ fontWeight: 700 }}>ABDM consent history ({consents.consents.length})</div>
            {consents.consents.length === 0 ? (
              <div className="pp-xs pp-muted">No other hospital or doctor has requested your records yet.</div>
            ) : (
              <ul className="pp-stack-s" style={{ listStyle: "none", padding: 0, margin: 0 }}>
                {consents.consents.map((c) => (
                  <li key={c.consent_id} className="pp-subtle pp-sm">
                    <div className="pp-between">
                      <b>{c.hiu_name || "External provider"}</b>
                      <span className={`pp-pill ${c.status === "GRANTED" ? "pp-pill-ok" : "pp-pill-warn"}`}>{c.status}</span>
                    </div>
                    <div className="pp-xs pp-muted">
                      {c.hi_types.join(", ")}
                      {c.date_from && c.date_to && ` · ${dmy(c.date_from)}–${dmy(c.date_to)}`}
                      {c.notified_at && ` · ${dmy(c.notified_at)}`}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}

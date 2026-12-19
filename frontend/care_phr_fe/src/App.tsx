import { useEffect, useState } from "react";
import {
  Building2, Calendar, CheckCircle2, FileText, Heart, LogOut, Moon, Pill, QrCode, Search, ShieldCheck, Sun, User,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { apiCall, clearPatientToken, dmy, getPatientToken, setPatientToken } from "./api";

type Lang = "en" | "hi" | "ta" | "ml" | "mr" | "kn";
const LANGS: [Lang, string][] = [
  ["en", "English"], ["hi", "हिन्दी"], ["ta", "தமிழ்"], ["ml", "മലയാളം"], ["mr", "मराठी"], ["kn", "ಕನ್ನಡ"],
];

type Tab = "profile" | "locker" | "consents" | "scan_share" | "appointments" | "medicines";

type PhrProfile = {
  abdm_active: boolean;
  patient: { id: string; name: string; uhid: string; gender: string; phone: string; date_of_birth: string | null; year_of_birth: number | null; address: string; pincode: number | null };
  abha: { abha_number: string | null; abha_address: string | null; addresses: string[] };
  stats: { pending_consents: number; linked_contexts: number };
};

type LockerItem = {
  id: string; hi_type: string; title: string; date: string; source: string; provider: string;
  patient_provided: boolean; url: string | null; summary: string;
};

type ConsentRow = {
  id: string; consent_id: string; status: string; hiu_id: string; hiu_name: string; purpose_code: string;
  hi_types: string[]; date_from: string | null; date_to: string | null; data_erase_at: string | null;
};

type Provider = { id: string; name: string; type?: string };

type StockItem = {
  id: string; name: string; unit: string; facility: string; locations: string[];
  unit_price: number | null; prescribed: boolean; availability: string;
};

function LoginScreen({ onLoggedIn }: { onLoggedIn: () => void }) {
  const [mode, setMode] = useState<"mobile" | "abha">("mobile");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [sent, setSent] = useState(false);
  const [hint, setHint] = useState<"abha-address" | "abha-number">("abha-address");
  const [loginId, setLoginId] = useState("");
  const [txnId, setTxnId] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const normPhone = (raw: string) => {
    const digits = raw.replace(/\D/g, "");
    return digits.length === 10 ? `+91${digits}` : raw.trim();
  };

  const sendMobileOtp = async () => {
    setBusy(true); setErr(null);
    try {
      await apiCall("/api/v1/otp/send/", { method: "POST", body: JSON.stringify({ phone_number: normPhone(phone) }) }, false);
      setSent(true);
      setNote("OTP sent to your mobile number.");
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };

  const verifyMobileOtp = async () => {
    setBusy(true); setErr(null);
    try {
      const res = await apiCall<{ access: string }>("/api/v1/otp/login/", {
        method: "POST",
        body: JSON.stringify({ phone_number: normPhone(phone), otp }),
      }, false);
      setPatientToken(res.access, normPhone(phone));
      onLoggedIn();
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };

  const sendAbhaOtp = async () => {
    setBusy(true); setErr(null);
    try {
      const res = await apiCall<{ txn_id: string; message?: string }>("/api/care_quota/portal/abha_login/", {
        method: "POST",
        body: JSON.stringify({ step: "otp", hint, login_id: loginId }),
      }, false);
      setTxnId(res.txn_id);
      setNote(res.message || "ABDM OTP sent to your ABHA-registered mobile.");
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };

  const verifyAbhaOtp = async () => {
    setBusy(true); setErr(null);
    try {
      const res = await apiCall<{ authenticated?: boolean; token?: string; phone_number?: string }>("/api/care_quota/portal/abha_login/", {
        method: "POST",
        body: JSON.stringify({ step: "verify", txn_id: txnId, otp }),
      }, false);
      if (res.authenticated && res.token && res.phone_number) {
        setPatientToken(res.token, res.phone_number);
        onLoggedIn();
      }
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };

  return (
    <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 20 }}>
      <div className="phr-card phr-stack" style={{ width: "100%", maxWidth: 440, borderTop: "4px solid var(--primary)" }}>
        <div className="phr-row">
          <Heart size={22} style={{ color: "var(--primary)" }} />
          <div>
            <div style={{ fontWeight: 700, fontSize: "1.1rem" }}>AIIMS-CARE Patient Portal & PHR</div>
            <div className="phr-muted">Sign in with your Mobile OTP or ABHA</div>
          </div>
        </div>
        <div className="phr-row">
          <button type="button" className={mode === "mobile" ? "phr-btn" : "phr-btn-o"} onClick={() => { setMode("mobile"); setErr(null); setNote(null); }}>Mobile OTP</button>
          <button type="button" className={mode === "abha" ? "phr-btn" : "phr-btn-o"} onClick={() => { setMode("abha"); setErr(null); setNote(null); }}>ABHA Sign-In</button>
        </div>

        {mode === "mobile" ? (
          <div className="phr-stack">
            <input className="phr-input" placeholder="10-digit mobile number" value={phone} onChange={(e) => setPhone(e.target.value)} />
            {!sent ? (
              <button type="button" className="phr-btn" disabled={busy || phone.replace(/\D/g, "").length < 10} onClick={sendMobileOtp}>
                {busy ? "Sending…" : "Send OTP"}
              </button>
            ) : (
              <>
                <input className="phr-input" placeholder="Enter OTP" inputMode="numeric" value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} />
                <div className="phr-row">
                  <button type="button" className="phr-btn" disabled={busy || otp.length < 4} onClick={verifyMobileOtp}>Verify & sign in</button>
                  <button type="button" className="phr-btn-o" disabled={busy} onClick={() => { setSent(false); setOtp(""); }}>Change number</button>
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="phr-stack">
            <div className="phr-row">
              <label className="phr-row"><input type="radio" checked={hint === "abha-address"} onChange={() => setHint("abha-address")} /> ABHA address</label>
              <label className="phr-row"><input type="radio" checked={hint === "abha-number"} onChange={() => setHint("abha-number")} /> ABHA number</label>
            </div>
            <input className="phr-input" placeholder={hint === "abha-address" ? "name@sbx" : "91-1234-5678-9012"} value={loginId} onChange={(e) => setLoginId(e.target.value)} />
            {!txnId ? (
              <button type="button" className="phr-btn" disabled={busy || loginId.trim().length < 4} onClick={sendAbhaOtp}>
                {busy ? "Sending…" : "Send ABDM OTP"}
              </button>
            ) : (
              <>
                <input className="phr-input" placeholder="6-digit ABDM OTP" inputMode="numeric" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} />
                <button type="button" className="phr-btn" disabled={busy || otp.length !== 6} onClick={verifyAbhaOtp}>Verify & sign in</button>
              </>
            )}
          </div>
        )}
        {note && <div className="phr-pill phr-pill-g">{note}</div>}
        {err && <div className="phr-pill phr-pill-r">{err}</div>}
      </div>
    </div>
  );
}

export default function App() {
  const [authed, setAuthed] = useState(() => !!getPatientToken());
  const [dark, setDark] = useState(() => localStorage.getItem("care_portal_theme") === "evening");
  const [lang, setLang] = useState<Lang>(() => (localStorage.getItem("care_quota_portal_lang") as Lang) || "en");
  const [tab, setTab] = useState<Tab>("profile");
  const [profile, setProfile] = useState<PhrProfile | null>(null);
  const [locker, setLocker] = useState<{ hi_types: string[]; items: LockerItem[] } | null>(null);
  const [hiFilter, setHiFilter] = useState("");
  const [consents, setConsents] = useState<ConsentRow[]>([]);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [provQ, setProvQ] = useState("");
  const [hipId, setHipId] = useState("IN0736390463");
  const [counterId, setCounterId] = useState("OPD-1");
  const [scanResult, setScanResult] = useState<{ token_number: string; message: string } | null>(null);
  const [stock, setStock] = useState<StockItem[]>([]);
  const [stockQ, setStockQ] = useState("");
  const [appts, setAppts] = useState<{ id: string; clinic: string; doctor: string; slot_start: string; status: string }[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    localStorage.setItem("care_portal_theme", dark ? "evening" : "daylight");
  }, [dark]);

  const changeLang = (l: Lang) => {
    setLang(l);
    localStorage.setItem("care_quota_portal_lang", l);
    localStorage.setItem("i18nextLng", l);
  };

  const loadAll = async () => {
    setErr(null);
    try {
      const p = await apiCall<PhrProfile>("/api/care_phr/phr/profile/");
      setProfile(p);
      const pid = p.patient.id;
      const [lk, cs, ap, st] = await Promise.all([
        apiCall<{ hi_types: string[]; items: LockerItem[] }>(`/api/care_phr/phr/locker/?patient=${pid}`),
        apiCall<{ consents: ConsentRow[] }>(`/api/care_phr/phr/consents/?patient=${pid}`),
        apiCall<{ patients: { patient: { id: string }; appointments: { id: string; clinic: string; doctor: string; slot_start: string; status: string }[] }[] }>("/api/care_quota/portal/appointments/").catch(() => ({ patients: [] })),
        apiCall<{ items: StockItem[] }>(`/api/care_quota/portal/pharmacy_stock/?patient=${pid}`).catch(() => ({ items: [] })),
      ]);
      setLocker(lk);
      setConsents(cs.consents);
      setAppts(ap.patients.find((x) => x.patient.id === pid)?.appointments ?? []);
      setStock(st.items);
    } catch (e) {
      setErr((e as Error).message);
      if (!getPatientToken()) setAuthed(false);
    }
  };

  useEffect(() => { if (authed) loadAll(); }, [authed]);

  const signOut = async () => {
    await apiCall("/api/care_quota/portal/logout/", { method: "POST" }).catch(() => {});
    clearPatientToken();
    setAuthed(false);
    setProfile(null);
  };

  const consentAct = async (consentId: string, action: "approve" | "deny" | "revoke") => {
    if (!profile) return;
    setErr(null); setMsg(null);
    try {
      await apiCall("/api/care_phr/phr/consents/action/", {
        method: "POST",
        body: JSON.stringify({ patient: profile.patient.id, consent_id: consentId, action }),
      });
      setMsg(`Consent ${consentId} marked ${action}.`);
      await loadAll();
    } catch (e) { setErr((e as Error).message); }
  };

  const searchProviders = async () => {
    try {
      const r = await apiCall<{ providers: Provider[] }>(`/api/care_phr/phr/providers/?q=${encodeURIComponent(provQ)}`);
      setProviders(r.providers);
    } catch (e) { setErr((e as Error).message); }
  };

  const linkProvider = async (p: Provider) => {
    if (!profile) return;
    setErr(null); setMsg(null);
    try {
      await apiCall("/api/care_phr/phr/discover/", {
        method: "POST",
        body: JSON.stringify({ patient: profile.patient.id, hip_id: p.id, hip_name: p.name }),
      });
      setMsg(`Linked external records from ${p.name}.`);
      await loadAll();
    } catch (e) { setErr((e as Error).message); }
  };

  const doScanShare = async () => {
    if (!profile) return;
    setErr(null); setScanResult(null);
    try {
      const res = await apiCall<{ token_number: string; message: string }>("/api/care_phr/phr/scan_share/", {
        method: "POST",
        body: JSON.stringify({ patient: profile.patient.id, hip_id: hipId, counter_id: counterId }),
      });
      setScanResult(res);
    } catch (e) { setErr((e as Error).message); }
  };

  const searchStock = async () => {
    if (!profile) return;
    const r = await apiCall<{ items: StockItem[] }>(`/api/care_quota/portal/pharmacy_stock/?patient=${profile.patient.id}&q=${encodeURIComponent(stockQ)}`);
    setStock(r.items);
  };

  if (!authed) return <LoginScreen onLoggedIn={() => setAuthed(true)} />;

  const TABS: { id: Tab; label: string; icon: typeof User }[] = [
    { id: "profile", label: "My Profile", icon: User },
    { id: "locker", label: "PHR Health Locker", icon: FileText },
    { id: "consents", label: "Consent Manager", icon: ShieldCheck },
    { id: "scan_share", label: "Scan & Share", icon: QrCode },
    { id: "appointments", label: "Appointments", icon: Calendar },
    { id: "medicines", label: "Medicines & Pharmacy", icon: Pill },
  ];

  const shownLocker = (locker?.items ?? []).filter((i) => !hiFilter || i.hi_type === hiFilter);

  return (
    <div className="phr-shell">
      <header className="phr-header">
        <div className="phr-wrap">
          <div className="phr-between">
            <div className="phr-row">
              <Heart size={20} style={{ color: "var(--primary)" }} />
              <div>
                <div style={{ fontWeight: 700 }}>{profile?.patient.name || "AIIMS-CARE Patient Portal & PHR"}</div>
                <div className="phr-muted">
                  {profile?.patient.uhid ? `UHID ${profile.patient.uhid}` : "AIIMS New Delhi"}
                  {profile?.abha.abha_address ? ` · ${profile.abha.abha_address}` : ""}
                </div>
              </div>
            </div>
            <div className="phr-row">
              <select className="phr-btn-o" value={lang} onChange={(e) => changeLang(e.target.value as Lang)}>
                {LANGS.map(([c, l]) => <option key={c} value={c}>{l}</option>)}
              </select>
              <button type="button" className="phr-btn-o" onClick={() => setDark(!dark)}>
                {dark ? <><Sun size={14} /> Daylight</> : <><Moon size={14} /> Evening</>}
              </button>
              <button type="button" className="phr-btn-o" onClick={signOut}><LogOut size={14} /> Sign out</button>
            </div>
          </div>
          <nav className="phr-tabs" role="tablist">
            {TABS.map((t) => {
              const Icon = t.icon;
              return (
                <button key={t.id} type="button" role="tab" className="phr-tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>
                  <Icon size={15} /> {t.label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="phr-main">
        {msg && <div className="phr-pill phr-pill-g">{msg}</div>}
        {err && <div className="phr-pill phr-pill-r">{err}</div>}

        {tab === "profile" && profile && (
          <div className="phr-stack">
            <section className="phr-card phr-stack">
              <div className="phr-between">
                <h2 style={{ margin: 0 }}>My Profile & ABHA Identity</h2>
                <span className="phr-pill phr-pill-p">{profile.stats.linked_contexts} Linked Contexts · {profile.stats.pending_consents} Pending Consents</span>
              </div>
              <div className="phr-grid2">
                {[
                  ["Full Name", profile.patient.name],
                  ["UHID", profile.patient.uhid || "—"],
                  ["Gender", profile.patient.gender || "—"],
                  ["Date of Birth", profile.patient.date_of_birth ? dmy(profile.patient.date_of_birth) : String(profile.patient.year_of_birth || "—")],
                  ["Mobile", profile.patient.phone || "—"],
                  ["Address", [profile.patient.address, profile.patient.pincode].filter(Boolean).join(" - ") || "—"],
                  ["ABHA Number", profile.abha.abha_number || "Not linked"],
                  ["Preferred ABHA Address", profile.abha.abha_address || "Not linked"],
                ].map(([k, v]) => (
                  <div key={k} className="phr-subtle">
                    <div className="phr-muted">{k}</div>
                    <div style={{ fontWeight: 700, marginTop: 2 }}>{v}</div>
                  </div>
                ))}
              </div>
              {profile.patient.uhid && (
                <div className="phr-row" style={{ marginTop: 8 }}>
                  <div style={{ background: "#fff", padding: 10, borderRadius: 10, border: "1px solid var(--border)" }}>
                    <QRCodeSVG value={profile.abha.abha_address || profile.patient.uhid} size={96} />
                  </div>
                  <div className="phr-muted">Show this QR at any ABDM-enabled hospital registration desk.</div>
                </div>
              )}
            </section>
          </div>
        )}

        {tab === "locker" && (
          <div className="phr-stack">
            <section className="phr-card phr-stack">
              <h2 style={{ margin: 0 }}>PHR Health Locker (Multi-HIP FHIR Records)</h2>
              <div className="phr-row">
                <button type="button" className={hiFilter === "" ? "phr-btn" : "phr-btn-o"} onClick={() => setHiFilter("")}>All</button>
                {(locker?.hi_types ?? []).map((t) => (
                  <button key={t} type="button" className={hiFilter === t ? "phr-btn" : "phr-btn-o"} onClick={() => setHiFilter(t)}>{t}</button>
                ))}
              </div>
              {shownLocker.length ? (
                <div className="phr-stack">
                  {shownLocker.map((it) => (
                    <div key={it.id} className="phr-subtle phr-between">
                      <div>
                        <div className="phr-row">
                          <strong>{it.title}</strong>
                          <span className="phr-pill phr-pill-p">{it.hi_type}</span>
                          {it.patient_provided && <span className="phr-pill phr-pill-a">Patient-provided</span>}
                        </div>
                        <div className="phr-muted">{dmy(it.date)} · {it.provider}{it.summary ? ` · ${it.summary}` : ""}</div>
                      </div>
                      {it.url && <a className="phr-btn-o" href={it.url} target="_blank" rel="noreferrer">Open</a>}
                    </div>
                  ))}
                </div>
              ) : <div className="phr-muted">No health records match this filter yet.</div>}
            </section>

            <section className="phr-card phr-stack">
              <h3 style={{ margin: 0 }}><Building2 size={16} /> Link External Hospital (HIP)</h3>
              <div className="phr-row">
                <input className="phr-input" style={{ flex: 1 }} placeholder="Search hospital name or HIP ID (e.g. AIIMS)" value={provQ} onChange={(e) => setProvQ(e.target.value)} />
                <button type="button" className="phr-btn" onClick={searchProviders}><Search size={14} /> Search HIPs</button>
              </div>
              {providers.map((p) => (
                <div key={p.id} className="phr-subtle phr-between">
                  <div><strong>{p.name}</strong> <span className="phr-muted">({p.id})</span></div>
                  <button type="button" className="phr-btn-o" onClick={() => linkProvider(p)}>Discover & Link</button>
                </div>
              ))}
            </section>
          </div>
        )}

        {tab === "consents" && (
          <section className="phr-card phr-stack">
            <h2 style={{ margin: 0 }}>ABDM PHR Consent Manager</h2>
            {consents.length ? consents.map((c) => (
              <div key={c.id} className="phr-subtle phr-between">
                <div>
                  <div className="phr-row">
                    <strong>{c.hiu_name}</strong>
                    <span className={`phr-pill ${c.status === "GRANTED" ? "phr-pill-g" : c.status === "REVOKED" || c.status === "DENIED" ? "phr-pill-r" : "phr-pill-a"}`}>{c.status}</span>
                  </div>
                  <div className="phr-muted">ID: {c.consent_id} · HI Types: {(c.hi_types || []).join(", ") || "All"}</div>
                  <div className="phr-muted">Range: {dmy(c.date_from)} to {dmy(c.date_to)} · Expires: {dmy(c.data_erase_at)}</div>
                </div>
                <div className="phr-row">
                  {c.status.toUpperCase() === "REQUESTED" && (
                    <>
                      <button type="button" className="phr-btn" onClick={() => consentAct(c.consent_id, "approve")}>Approve</button>
                      <button type="button" className="phr-btn-o" onClick={() => consentAct(c.consent_id, "deny")}>Deny</button>
                    </>
                  )}
                  {c.status.toUpperCase() === "GRANTED" && (
                    <button type="button" className="phr-btn-o" style={{ color: "var(--rose)" }} onClick={() => consentAct(c.consent_id, "revoke")}>Revoke</button>
                  )}
                </div>
              </div>
            )) : <div className="phr-muted">No ABDM consent requests or active consents yet.</div>}
          </section>
        )}

        {tab === "scan_share" && (
          <section className="phr-card phr-stack">
            <h2 style={{ margin: 0 }}>ABDM Scan & Share (Express OPD Registration)</h2>
            <p className="phr-muted" style={{ margin: 0 }}>Share your verified ABHA profile with an OPD registration counter to receive an instant queue token.</p>
            <div className="phr-row">
              <input className="phr-input" placeholder="Facility HIP ID" value={hipId} onChange={(e) => setHipId(e.target.value)} />
              <input className="phr-input" placeholder="Counter ID" value={counterId} onChange={(e) => setCounterId(e.target.value)} />
              <button type="button" className="phr-btn" onClick={doScanShare}><QrCode size={14} /> Share ABHA Profile</button>
            </div>
            {scanResult && (
              <div className="phr-subtle phr-row">
                <CheckCircle2 size={20} style={{ color: "var(--sage)" }} />
                <div>
                  <div style={{ fontWeight: 700 }}>Token: {scanResult.token_number}</div>
                  <div className="phr-muted">{scanResult.message}</div>
                </div>
              </div>
            )}
          </section>
        )}

        {tab === "appointments" && (
          <section className="phr-card phr-stack">
            <h2 style={{ margin: 0 }}>Upcoming OPD Appointments</h2>
            {appts.length ? appts.map((a) => (
              <div key={a.id} className="phr-subtle phr-between">
                <div>
                  <strong>{a.clinic}</strong> · {a.doctor}
                  <div className="phr-muted">{dmy(a.slot_start)}</div>
                </div>
                <span className="phr-pill phr-pill-p">{a.status}</span>
              </div>
            )) : <div className="phr-muted">No upcoming OPD appointments.</div>}
          </section>
        )}

        {tab === "medicines" && (
          <section className="phr-card phr-stack">
            <h2 style={{ margin: 0 }}>Hospital Pharmacy Stock & Prices</h2>
            <div className="phr-row">
              <input className="phr-input" style={{ flex: 1 }} placeholder="Search medicine name" value={stockQ} onChange={(e) => setStockQ(e.target.value)} />
              <button type="button" className="phr-btn" onClick={searchStock}>Search</button>
            </div>
            <table className="phr-table">
              <thead><tr><th>Medicine</th><th>Location</th><th>Status</th><th style={{ textAlign: "right" }}>Price</th></tr></thead>
              <tbody>
                {stock.slice(0, 10).map((s) => (
                  <tr key={s.id}>
                    <td><strong>{s.name}</strong>{s.prescribed && <span className="phr-pill phr-pill-g" style={{ marginLeft: 6 }}>Prescribed</span>}</td>
                    <td className="phr-muted">{s.locations.join(", ") || s.facility}</td>
                    <td><span className="phr-pill phr-pill-p">{s.availability}</span></td>
                    <td style={{ textAlign: "right", fontWeight: 700 }}>{s.unit_price !== null ? `₹${s.unit_price.toFixed(2)} / ${s.unit}` : "Price at counter"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </main>
    </div>
  );
}

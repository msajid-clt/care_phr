import { useState } from "react";
import { Heart, LogOut } from "lucide-react";
import { apiCall, clearPatientToken, getPatientToken, setPatientToken } from "./api";
import PatientPortal from "./portal/PatientPortal";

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

  const signOut = async () => {
    await apiCall("/api/care_quota/portal/logout/", { method: "POST" }).catch(() => {});
    clearPatientToken();
    setAuthed(false);
  };

  if (!authed) return <LoginScreen onLoggedIn={() => setAuthed(true)} />;

  return (
    <div style={{ minHeight: "100vh", padding: "8px 12px 24px" }}>
      <div style={{ maxWidth: "68rem", margin: "0 auto 8px", display: "flex", justifyContent: "flex-end" }}>
        <button type="button" className="phr-btn-o" onClick={signOut}>
          <LogOut size={14} /> Sign out
        </button>
      </div>
      <PatientPortal />
    </div>
  );
}

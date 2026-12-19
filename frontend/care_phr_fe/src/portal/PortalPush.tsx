// Alerts on this phone (web push). Backend: care_quota push.py. CARE's own service worker (src/service-worker.ts)
// shows the alert and opens the portal's Messages tab when it is tapped.
import { useCallback, useEffect, useState } from "react";

import { dmy, portalApi } from "../opdApi";

type Device = { id: string; label: string; added: string; last_sent: string | null; this_device: boolean; problem: string };
type State = { available: boolean; message: string; public_key: string; devices: Device[] };

const errText = (e: unknown) => (e as Error).message;
const API = "/api/care_quota/portal/push/";

const supported = () => typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent);
const installed = () =>
  window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

function keyBytes(b64: string) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!supported()) return null;
  const timeout = new Promise<null>((r) => setTimeout(() => r(null), 5000));
  return Promise.race([navigator.serviceWorker.ready, timeout]);
}

/** Portal Messages: turn alerts on or off for this phone, send a test, and see the other phones that get alerts. */
export function PushAlerts() {
  const [s, setS] = useState<State | null>(null);
  const [sub, setSub] = useState<PushSubscription | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    const reg = await registration();
    const cur = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
    setSub(cur);
    const q = cur ? `?endpoint=${encodeURIComponent(cur.endpoint)}` : "";
    setS(await portalApi<State>(`${API}${q}`));
  }, []);
  useEffect(() => { load().catch((e) => setMsg({ ok: false, text: errText(e) })); }, [load]);

  if (!s || !s.available) return null;
  const here = s.devices.find((d) => d.this_device);
  const others = s.devices.filter((d) => !d.this_device);
  const run = async (f: () => Promise<string | void>) => {
    setBusy(true); setMsg(null);
    try { const t = await f(); if (t) setMsg({ ok: true, text: t }); await load(); }
    catch (e) { setMsg({ ok: false, text: errText(e) }); } finally { setBusy(false); }
  };

  const turnOn = () => run(async () => {
    const reg = await registration();
    if (!reg) throw new Error("This browser cannot show alerts from the portal.");
    const perm = await Notification.requestPermission();
    if (perm !== "granted") throw new Error("Alerts are blocked for this site. Allow notifications in the browser's site settings, then try again.");
    const old = await reg.pushManager.getSubscription();
    const fresh = old ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(s.public_key) });
    await portalApi(API, { method: "POST", body: JSON.stringify({ action: "add", subscription: fresh.toJSON() }) });
    return "Alerts are on for this phone.";
  });
  const turnOff = () => run(async () => {
    if (sub) {
      await portalApi(API, { method: "POST", body: JSON.stringify({ action: "remove", endpoint: sub.endpoint }) });
      await sub.unsubscribe().catch(() => undefined);
    }
    return "Alerts are off for this phone.";
  });
  const test = () => run(async () => {
    await portalApi(API, { method: "POST", body: JSON.stringify({ action: "test", endpoint: sub?.endpoint }) });
    return "Test alert sent. It should appear in a few seconds.";
  });
  const remove = (id: string) => run(async () => {
    await portalApi(API, { method: "POST", body: JSON.stringify({ action: "remove", id }) });
  });

  const on = !!(sub && here);
  return (
    <section className="pp-card pp-stack-s">
      <div className="pp-between" style={{ alignItems: "center" }}>
        <h3 className="pp-h3">Alerts on this phone</h3>
        <span className="pp-xs" style={{ color: on ? "var(--teal-ink)" : "var(--muted)", fontWeight: 600 }}>{on ? "On" : "Off"}</span>
      </div>
      <p className="pp-xs pp-muted" style={{ margin: 0 }}>
        Get a short alert on this phone when the hospital sends you a message: appointment and token updates, medicine reminders, results and notices.
        The alert does not show any health details; you read the message here after signing in.
      </p>
      {!supported() ? (
        isApple() && !installed() ? (
          <p className="pp-xs" style={{ margin: 0 }}>On iPhone or iPad: tap Share, then “Add to Home Screen”, open the portal from the new icon and turn alerts on there.</p>
        ) : (
          <p className="pp-xs pp-muted" style={{ margin: 0 }}>This browser cannot show alerts. Try Chrome, Edge, Firefox or Safari.</p>
        )
      ) : (
        <div className="pp-row" style={{ gap: 8, flexWrap: "wrap" }}>
          {on ? (
            <>
              <button type="button" className="pp-btn-o" disabled={busy} onClick={test}>Send a test alert</button>
              <button type="button" className="pp-btn-o" disabled={busy} onClick={turnOff}>Turn off</button>
            </>
          ) : (
            <button type="button" className="pp-btn" disabled={busy} onClick={turnOn}>{busy ? "Please wait…" : "Turn on alerts"}</button>
          )}
        </div>
      )}
      {here?.problem && <div className="pp-xs" style={{ color: "var(--rose)" }}>{here.problem}. Turn alerts off and on again.</div>}
      {others.length > 0 && (
        <div className="pp-stack-s">
          <div className="pp-xs pp-muted">Other phones and browsers that get your alerts</div>
          {others.map((d) => (
            <div key={d.id} className="pp-between pp-xs" style={{ alignItems: "center" }}>
              <span>{d.label} · added {dmy(d.added)}{d.problem ? ` · ${d.problem}` : ""}</span>
              <button type="button" className="pp-btn-o" disabled={busy} onClick={() => remove(d.id)}>Remove</button>
            </div>
          ))}
        </div>
      )}
      {msg && <div className="pp-xs" style={{ color: msg.ok ? "var(--teal-ink)" : "var(--rose)" }}>{msg.text}</div>}
    </section>
  );
}

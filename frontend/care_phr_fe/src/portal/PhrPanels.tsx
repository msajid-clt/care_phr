import { useEffect, useState } from "react";
import { Building2, CheckCircle2, Eye, FileText, QrCode, Search, ShieldCheck, X } from "lucide-react";
import { dmy, portalApi } from "../opdApi";

type LockerContent = {
  type?: string;
  doctor?: string;
  department?: string;
  facility?: string;
  status?: string;
  conclusion?: string;
  note?: string;
  advice?: string;
  diagnoses?: string[];
  items?: { name: string; dosage: string; status: string; note: string }[];
  results?: { name: string; value: string; unit: string; range: string; interpretation: string }[];
  notes?: { title: string; entries: { label: string; value: string }[] }[];
  reference_number?: string;
  display?: string;
  hi_types?: string[];
  linked_via?: string;
  linked_at?: string | null;
  entry?: Record<string, string>;
  url?: string | null;
};

type LockerItem = {
  id: string; hi_type: string; title: string; date: string; source: string; provider: string;
  patient_provided: boolean; url: string | null; summary: string; content?: LockerContent;
};
type ConsentRow = {
  id: string; consent_id: string; status: string; hiu_id: string; hiu_name: string; purpose_code: string;
  hi_types: string[]; date_from: string | null; date_to: string | null; data_erase_at: string | null;
};
type Provider = { id: string; name: string; type?: string };

export function PhrLockerPanel({ patientId }: { patientId: string }) {
  const [locker, setLocker] = useState<{ hi_types: string[]; items: LockerItem[] } | null>(null);
  const [hiFilter, setHiFilter] = useState("");
  const [viewing, setViewing] = useState<LockerItem | null>(null);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [provQ, setProvQ] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = () => portalApi<{ hi_types: string[]; items: LockerItem[] }>(`/api/care_phr/phr/locker/?patient=${patientId}`)
    .then(setLocker, (e) => setErr((e as Error).message));

  useEffect(() => { load(); }, [patientId]);

  const searchProviders = async () => {
    setErr(null);
    try {
      const r = await portalApi<{ providers: Provider[] }>(`/api/care_phr/phr/providers/?q=${encodeURIComponent(provQ)}`);
      setProviders(r.providers);
    } catch (e) { setErr((e as Error).message); }
  };

  const linkProvider = async (p: Provider) => {
    setErr(null); setMsg(null);
    try {
      await portalApi("/api/care_phr/phr/discover/", {
        method: "POST",
        body: JSON.stringify({ patient: patientId, hip_id: p.id, hip_name: p.name }),
      });
      setMsg(`Linked external records from ${p.name}.`);
      await load();
    } catch (e) { setErr((e as Error).message); }
  };

  const shown = (locker?.items ?? []).filter(
    (i) => !hiFilter || i.hi_type === hiFilter || (i.content?.hi_types ?? []).includes(hiFilter)
  );

  return (
    <div className="pp-stack">
      <section className="pp-card pp-stack">
        <h3 className="pp-h3"><FileText size={16} style={{ color: "var(--teal)" }} /> PHR Health Locker (Multi-HIP FHIR Records)</h3>
        <div className="pp-row">
          <button type="button" className="pp-filter" aria-pressed={hiFilter === ""} onClick={() => setHiFilter("")}>All ({locker?.items.length ?? 0})</button>
          {(locker?.hi_types ?? []).map((t) => (
            <button key={t} type="button" className="pp-filter" aria-pressed={hiFilter === t} onClick={() => setHiFilter(t)}>{t}</button>
          ))}
        </div>
        {msg && <div className="pp-xs" style={{ color: "var(--sage)", fontWeight: 700 }}>{msg}</div>}
        {err && <div className="pp-xs" style={{ color: "var(--rose)" }}>{err}</div>}
        {shown.length ? (
          <div className="pp-stack-s">
            {shown.map((it) => (
              <div key={it.id} className="pp-subtle pp-between" style={{ alignItems: "center" }}>
                <div>
                  <div className="pp-row">
                    <strong className="pp-sm">{it.title}</strong>
                    <span className="pp-pill pp-teal">{it.hi_type}</span>
                    {it.patient_provided && <span className="pp-pill pp-amber">Patient-provided</span>}
                  </div>
                  <div className="pp-xs pp-muted">{dmy(it.date)} · {it.provider}{it.summary ? ` · ${it.summary}` : ""}</div>
                </div>
                <div className="pp-row">
                  <button type="button" className="pp-btn-o" onClick={() => setViewing(it)}>
                    <Eye size={14} /> View
                  </button>
                  {it.url && <a className="pp-btn-o" href={it.url} target="_blank" rel="noreferrer">Open file</a>}
                </div>
              </div>
            ))}
          </div>
        ) : <div className="pp-sm pp-muted">No health records match this filter yet.</div>}
      </section>

      {viewing && (
        <div className="pp-overlay" onClick={() => setViewing(null)}>
          <div className="pp-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="pp-between" style={{ alignItems: "center" }}>
              <div>
                <div className="pp-row">
                  <span className="pp-pill pp-teal">{viewing.hi_type}</span>
                  <span className="pp-xs pp-muted">{dmy(viewing.date)} · {viewing.provider}</span>
                </div>
                <h3 className="pp-h2" style={{ marginTop: 4 }}>{viewing.title}</h3>
              </div>
              <button type="button" className="pp-iconbtn" aria-label="Close" onClick={() => setViewing(null)}><X size={16} /></button>
            </div>

            {viewing.content?.type === "prescription" && (
              <div className="pp-stack-s">
                {viewing.content.doctor && <div className="pp-xs pp-muted">Prescribed by Dr {viewing.content.doctor}</div>}
                <table className="phr-table">
                  <thead><tr><th>Medicine</th><th>Dosage & Schedule</th><th>Status</th><th>Notes</th></tr></thead>
                  <tbody>
                    {(viewing.content.items ?? []).map((m, idx) => (
                      <tr key={idx}>
                        <td><strong>{m.name}</strong></td>
                        <td>{m.dosage || "As directed"}</td>
                        <td><span className="pp-pill pp-grey">{m.status}</span></td>
                        <td className="pp-xs pp-muted">{m.note || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {viewing.content?.type === "diagnostic_report" && (
              <div className="pp-stack-s">
                {viewing.content.status && <div className="pp-xs pp-muted">Report status: <b>{viewing.content.status}</b></div>}
                {viewing.content.conclusion && <div className="pp-subtle pp-sm"><b>Conclusion:</b> {viewing.content.conclusion}</div>}
                {(viewing.content.results ?? []).length > 0 ? (
                  <table className="phr-table">
                    <thead><tr><th>Test Parameter</th><th>Result</th><th>Reference Range</th><th>Interpretation</th></tr></thead>
                    <tbody>
                      {(viewing.content.results ?? []).map((r, idx) => (
                        <tr key={idx}>
                          <td><strong>{r.name}</strong></td>
                          <td>{r.value} {r.unit}</td>
                          <td className="pp-xs pp-muted">{r.range || "—"}</td>
                          <td className="pp-xs">{r.interpretation || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : <p className="pp-sm pp-muted">No individual lab parameters recorded yet.</p>}
                {viewing.content.note && <div className="pp-xs pp-muted">Note: {viewing.content.note}</div>}
              </div>
            )}

            {viewing.content?.type === "consultation" && (
              <div className="pp-stack-s">
                {viewing.content.doctor && <div className="pp-sm"><b>Doctor:</b> {viewing.content.doctor}</div>}
                {viewing.content.department && <div className="pp-sm"><b>Department:</b> {viewing.content.department}</div>}
                {(viewing.content.diagnoses ?? []).length > 0 && (
                  <div className="pp-subtle pp-sm"><b>Diagnoses:</b> {viewing.content.diagnoses!.join(", ")}</div>
                )}
                {viewing.content.advice && (
                  <div className="pp-subtle pp-sm" style={{ whiteSpace: "pre-wrap" }}><b>Advice:</b> {viewing.content.advice}</div>
                )}
                {(viewing.content.notes ?? []).map((n, idx) => (
                  <div key={idx} className="pp-subtle pp-stack-s">
                    <div className="pp-sm" style={{ fontWeight: 700 }}>{n.title}</div>
                    {n.entries.map((e, j) => (
                      <div key={j} className="pp-xs"><b>{e.label}:</b> {e.value}</div>
                    ))}
                  </div>
                ))}
                {!viewing.content.diagnoses?.length && !viewing.content.advice && !viewing.content.notes?.length && (
                  <div className="pp-sm pp-muted">{viewing.summary || "Consultation recorded in AIIMS-CARE."}</div>
                )}
              </div>
            )}

            {viewing.content?.type === "care_context" && (
              <div className="pp-subtle pp-stack-s pp-sm">
                <div><b>Care Context Ref:</b> {viewing.content.reference_number}</div>
                <div><b>Status:</b> {viewing.content.status}</div>
                <div><b>Linked via:</b> {viewing.content.linked_via}</div>
                <div><b>HI Types:</b> {(viewing.content.hi_types ?? []).join(", ")}</div>
                {viewing.content.linked_at && <div><b>Linked on:</b> {dmy(viewing.content.linked_at)}</div>}
              </div>
            )}

            {viewing.content?.type === "document" && (
              <div className="pp-subtle pp-stack-s pp-sm">
                <div><b>Type:</b> {viewing.content.entry?.category || viewing.content.kind || "Document"}</div>
                {viewing.content.entry?.value && <div><b>Value:</b> {viewing.content.entry.value} {viewing.content.entry.unit || ""}</div>}
                {viewing.content.entry?.notes && <div><b>Notes:</b> {viewing.content.entry.notes}</div>}
                {viewing.url && <a className="pp-btn" style={{ alignSelf: "flex-start" }} href={viewing.url} target="_blank" rel="noreferrer">Open document</a>}
              </div>
            )}
          </div>
        </div>
      )}

      <section className="pp-card pp-stack">
        <h3 className="pp-h3"><Building2 size={16} style={{ color: "var(--teal)" }} /> Link External Hospital (HIP)</h3>
        <div className="pp-row">
          <input className="pp-input" style={{ flex: 1, minWidth: 200 }} placeholder="Search hospital name or HIP ID (e.g. AIIMS)"
            value={provQ} onChange={(e) => setProvQ(e.target.value)} />
          <button type="button" className="pp-btn" onClick={searchProviders}><Search size={14} /> Search HIPs</button>
        </div>
        {providers.map((p) => (
          <div key={p.id} className="pp-subtle pp-between" style={{ alignItems: "center" }}>
            <div className="pp-sm"><strong>{p.name}</strong> <span className="pp-xs pp-muted">({p.id})</span></div>
            <button type="button" className="pp-btn-o" onClick={() => linkProvider(p)}>Discover & Link</button>
          </div>
        ))}
      </section>
    </div>
  );
}

export function PhrConsentManagerPanel({ patientId }: { patientId: string }) {
  const [consents, setConsents] = useState<ConsentRow[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = () => portalApi<{ consents: ConsentRow[] }>(`/api/care_phr/phr/consents/?patient=${patientId}`)
    .then((r) => setConsents(r.consents), (e) => setErr((e as Error).message));

  useEffect(() => { load(); }, [patientId]);

  const act = async (consentId: string, action: "approve" | "deny" | "revoke") => {
    setErr(null); setMsg(null);
    try {
      await portalApi("/api/care_phr/phr/consents/action/", {
        method: "POST",
        body: JSON.stringify({ patient: patientId, consent_id: consentId, action }),
      });
      setMsg(`Consent ${consentId} updated (${action}).`);
      await load();
    } catch (e) { setErr((e as Error).message); }
  };

  return (
    <section className="pp-card pp-stack">
      <h3 className="pp-h3"><ShieldCheck size={16} style={{ color: "var(--teal)" }} /> PHR Consent Manager (Approve / Deny / Revoke)</h3>
      {msg && <div className="pp-xs" style={{ color: "var(--sage)", fontWeight: 700 }}>{msg}</div>}
      {err && <div className="pp-xs" style={{ color: "var(--rose)" }}>{err}</div>}
      {consents.length ? consents.map((c) => (
        <div key={c.id} className="pp-subtle pp-between" style={{ alignItems: "center" }}>
          <div>
            <div className="pp-row">
              <strong className="pp-sm">{c.hiu_name}</strong>
              <span className={`pp-pill ${c.status === "GRANTED" ? "pp-sage" : c.status === "REVOKED" || c.status === "DENIED" ? "pp-rose" : "pp-amber"}`}>{c.status}</span>
            </div>
            <div className="pp-xs pp-muted">ID: {c.consent_id} · HI Types: {(c.hi_types || []).join(", ") || "All"}</div>
            <div className="pp-xs pp-muted">Range: {c.date_from ? dmy(c.date_from) : "—"} to {c.date_to ? dmy(c.date_to) : "—"}</div>
          </div>
          <div className="pp-row">
            {c.status.toUpperCase() === "REQUESTED" && (
              <>
                <button type="button" className="pp-btn" onClick={() => act(c.consent_id, "approve")}>Approve</button>
                <button type="button" className="pp-btn-o" onClick={() => act(c.consent_id, "deny")}>Deny</button>
              </>
            )}
            {c.status.toUpperCase() === "GRANTED" && (
              <button type="button" className="pp-btn-o" style={{ color: "var(--rose)" }} onClick={() => act(c.consent_id, "revoke")}>Revoke</button>
            )}
          </div>
        </div>
      )) : <div className="pp-sm pp-muted">No ABDM consent requests or active consents yet.</div>}
    </section>
  );
}

export function PhrScanSharePanel({ patientId }: { patientId: string }) {
  const [hipId, setHipId] = useState("IN0736390463");
  const [counterId, setCounterId] = useState("OPD-1");
  const [res, setRes] = useState<{ token_number: string; message: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const share = async () => {
    setBusy(true); setErr(null); setRes(null);
    try {
      setRes(await portalApi("/api/care_phr/phr/scan_share/", {
        method: "POST",
        body: JSON.stringify({ patient: patientId, hip_id: hipId, counter_id: counterId }),
      }));
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };

  return (
    <section className="pp-card pp-stack">
      <h3 className="pp-h3"><QrCode size={16} style={{ color: "var(--teal)" }} /> ABDM Scan & Share (Express OPD Token)</h3>
      <p className="pp-xs pp-muted" style={{ margin: 0 }}>Share your verified ABHA profile with an OPD registration counter to receive an instant queue token.</p>
      <div className="pp-row">
        <input className="pp-input" placeholder="Facility HIP ID" value={hipId} onChange={(e) => setHipId(e.target.value)} />
        <input className="pp-input" placeholder="Counter ID" value={counterId} onChange={(e) => setCounterId(e.target.value)} />
        <button type="button" className="pp-btn" disabled={busy || !hipId.trim()} onClick={share}>
          <QrCode size={14} /> {busy ? "Sharing…" : "Share ABHA Profile"}
        </button>
      </div>
      {err && <div className="pp-xs" style={{ color: "var(--rose)" }}>{err}</div>}
      {res && (
        <div className="pp-subtle pp-row">
          <CheckCircle2 size={20} style={{ color: "var(--sage)" }} />
          <div>
            <div className="pp-sm" style={{ fontWeight: 700 }}>Token: {res.token_number}</div>
            <div className="pp-xs pp-muted">{res.message}</div>
          </div>
        </div>
      )}
    </section>
  );
}

import { useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";

import { btn, dmy, hhmm, input, portalApi, primaryBtn } from "../opdApi";
import PacsPlaceholder, { Modality, PacsNotice } from "../PacsPlaceholder";

export type ResultRow = { name: string; value: string; unit: string; range: string; flag: string };
export type Report = {
  id: string; title: string; category: string; ordered_by: string; reported_by: string; date: string;
  conclusion: string; note: string; results: ResultRow[]; texts: { name: string; text: string }[];
  department?: string; files?: { id: string; name: string; kind: string }[]; images?: string | null;
  modality?: Modality | null; pacs_live?: boolean;
};

/** Opens a file attached to the report (e.g. a microbiology PDF): the link is signed and short-lived, so it is
 *  fetched on click. The window is opened first so pop-up blockers allow it. */
async function openFile(id: string) {
  const w = window.open("", "_blank");
  try {
    const f = await portalApi<{ url: string }>(`/api/care_quota/portal/report_file/?id=${id}`);
    if (w) w.location.href = f.url; else window.location.href = f.url;
  } catch (e) {
    w?.close();
    window.alert((e as Error).message);
  }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

/** A plain printable copy of one report, opened in its own window. */
function printReport(r: Report, patient: string) {
  const rows = r.results.map((x) => `<tr><td>${esc(x.name)}</td><td class="${x.flag ? "flag" : ""}">${esc(x.value)} ${esc(x.unit)}${
    x.flag ? ` (${esc(x.flag)})` : ""}</td><td>${esc(x.range)}</td></tr>`).join("");
  const texts = r.texts.map((t) => `<h3>${esc(t.name)}</h3><p>${esc(t.text)}</p>`).join("");
  const w = window.open("", "_blank", "width=800,height=900");
  if (!w) return;
  w.document.write(`<!doctype html><html><head><title>${esc(r.title)} · ${esc(patient)}</title><style>
    body{font-family:Arial,sans-serif;margin:32px;color:#111} h1{font-size:20px;margin:0} h2{font-size:16px;margin:16px 0 4px}
    h3{font-size:14px;margin:12px 0 4px} .meta{color:#444;font-size:13px} table{border-collapse:collapse;width:100%;margin-top:12px;font-size:14px}
    td,th{border:1px solid #ccc;padding:6px 8px;text-align:left} .flag{font-weight:700;color:#b91c1c} p{font-size:14px;white-space:pre-wrap}
  </style></head><body>
    <h1>${esc(r.title)}</h1>
    <div class="meta">${esc(patient)} · ${esc(r.category)} · reported ${esc(dmy(r.date))} ${esc(hhmm(r.date))}</div>
    <div class="meta">${r.ordered_by ? `Ordered by ${esc(r.ordered_by)} · ` : ""}${r.reported_by ? `Reported by ${esc(r.reported_by)}` : ""}</div>
    ${rows ? `<table><tr><th>Test</th><th>Result</th><th>Normal range</th></tr>${rows}</table>` : ""}
    ${texts}
    ${r.conclusion ? `<h2>Comment</h2><p>${esc(r.conclusion)}</p>` : ""}
    <p class="meta">Patient copy from the patient portal. Please discuss these results with your doctor.</p>
  </body></html>`);
  w.document.close();
  w.focus();
  w.print();
}

function ReportCard({ r, patient }: { r: Report; patient: string }) {
  const flagged = r.results.filter((x) => x.flag);
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState(false);
  // until the PACS is integrated, X-ray / CT / MRI show a sample picture and no PACS links are offered
  const sample = !r.pacs_live && r.modality ? r.modality : null;
  const link = r.pacs_live ? r.images : null;
  const hasImages = !!(link || sample);
  return (
    <details className="rounded-md border border-gray-200 bg-white" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-3 py-2">
        <div>
          <div className="text-sm font-medium text-gray-900">{r.title}</div>
          <div className="text-xs text-gray-600">{r.category} · {dmy(r.date)}{r.ordered_by && ` · ordered by ${r.ordered_by}`}</div>
          {(r.files?.length || hasImages) ? (
            <div className="text-xs text-gray-600">
              {r.files?.length ? `${r.files.length} PDF${r.files.length > 1 ? "s" : ""}` : ""}
              {r.files?.length && hasImages ? " · " : ""}{link ? "Images available" : sample ? "Images (sample picture)" : ""}
            </div>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          {flagged.length > 0 && (
            <span className="rounded bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-800 ring-1 ring-red-200">
              {flagged.length} outside normal range
            </span>
          )}
          <span className="text-xs font-medium text-primary-700">{open ? "Hide" : "View report"}</span>
        </div>
      </summary>
      <div className="border-t border-gray-100 px-3 py-3 text-sm">
        {r.results.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="text-xs text-gray-600">
                  <th className="py-1 pr-3 font-medium">Test</th>
                  <th className="py-1 pr-3 font-medium">Result</th>
                  <th className="py-1 font-medium">Normal range</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {r.results.map((x, i) => (
                  <tr key={i}>
                    <td className="py-1.5 pr-3 text-gray-800">{x.name}</td>
                    <td className={`py-1.5 pr-3 tabular-nums ${x.flag ? "font-semibold text-red-700" : "text-gray-900"}`}>
                      {x.value} {x.unit}{x.flag && <span className="ml-1 text-xs">({x.flag})</span>}
                    </td>
                    <td className="py-1.5 tabular-nums text-gray-600">{x.range ? `${x.range} ${x.unit}` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {r.texts.map((t, i) => (
          <div key={i} className="mt-2">
            <div className="text-xs font-medium text-gray-600">{t.name}</div>
            <p className="whitespace-pre-wrap text-gray-900">{t.text}</p>
          </div>
        ))}
        {r.conclusion && (
          <div className="mt-3 rounded bg-gray-50 px-3 py-2">
            <div className="text-xs font-medium text-gray-600">Comment</div>
            <p className="text-gray-900">{r.conclusion}</p>
          </div>
        )}
        {sample && (
          <div className="mt-3">
            <PacsPlaceholder modality={sample} />
          </div>
        )}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-gray-600">
            {r.reported_by && `Reported by ${r.reported_by} · `}{dmy(r.date)} {hhmm(r.date)}. Please discuss these results with your doctor.
          </span>
          <div className="flex flex-wrap gap-2">
            {r.files?.map((f) => (
              <button key={f.id} className={btn} onClick={() => openFile(f.id)}>
                View {f.kind === "PDF" || !f.kind ? "PDF" : f.kind}{r.files!.length > 1 ? `: ${f.name}` : " report"}
              </button>
            ))}
            {link && (
              <a className={btn} href={link} target="_blank" rel="noopener noreferrer">View images (PACS)</a>
            )}
            {sample && <button className={btn} onClick={() => setNotice(true)}>View images (PACS)</button>}
            {(r.results.length > 0 || r.texts.length > 0 || r.conclusion) && (
              <button className={btn} onClick={() => printReport(r, patient)}>Print or save</button>
            )}
          </div>
        </div>
      </div>
      {notice && <PacsNotice onClose={() => setNotice(false)} />}
    </details>
  );
}

const DEPT_ORDER = ["Laboratory", "Pathology", "Microbiology", "Radiology", "Nuclear medicine", "Cardiology (ECG, echo)",
  "Pulmonary function", "Neurophysiology", "Audiology"];

/** Reports of every diagnostic department, newest first, with a department filter and headings. */
export function ReportsList({ reports, patient }: { reports: Report[]; patient: string }) {
  const [all, setAll] = useState(false);
  const [dept, setDept] = useState("");
  const depts = useMemo(() => [...new Set(reports.map((r) => r.department || "Other"))]
    .sort((a, b) => ((DEPT_ORDER.indexOf(a) + 1 || 99) - (DEPT_ORDER.indexOf(b) + 1 || 99))), [reports]);
  const list = dept ? reports.filter((r) => (r.department || "Other") === dept) : reports;
  const shown = all || dept ? list : list.slice(0, 10);
  const groups = depts.map((d) => [d, shown.filter((r) => (r.department || "Other") === d)] as const).filter(([, rs]) => rs.length);
  return (
    <div className="space-y-3">
      {depts.length > 1 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Department">
          {["", ...depts].map((d) => {
            const n = d ? reports.filter((r) => (r.department || "Other") === d).length : reports.length;
            return (
              <button key={d || "all"} type="button" aria-pressed={dept === d} onClick={() => setDept(d)}
                className="rounded-full border px-3 py-1 text-xs font-medium"
                style={dept === d ? { background: "var(--color-primary-700, #0f766e)", color: "white", borderColor: "transparent" }
                  : { background: "white", color: "#374151", borderColor: "#d1d5db" }}>
                {d || "All"} ({n})
              </button>
            );
          })}
        </div>
      )}
      {groups.map(([d, rs]) => (
        <div key={d} className="space-y-2">
          {depts.length > 1 && <h3 className="text-sm font-semibold text-gray-700">{d}</h3>}
          {rs.map((r) => <ReportCard key={r.id} r={r} patient={patient} />)}
        </div>
      ))}
      {list.length > shown.length && (
        <button className="text-sm font-medium text-primary-700 underline" onClick={() => setAll(true)}>
          Show all {list.length} reports
        </button>
      )}
    </div>
  );
}

type Doctor = { id: string; name: string; facility: string; facility_name: string; department: string; clinics: string[] };

/** Pick a doctor here; CARE's own booking pages then show the free slots and book the appointment. */
export function BookAppointment() {
  const navigate = useNavigate();
  const [data, setData] = useState<{ doctors: Doctor[]; recent: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [dept, setDept] = useState("");
  const [q, setQ] = useState("");

  useEffect(() => {
    portalApi<{ doctors: Doctor[]; recent: string[] }>("/api/care_quota/portal/doctors/")
      .then(setData).catch((e) => setError((e as Error).message));
  }, []);

  const depts = useMemo(() => [...new Set((data?.doctors ?? []).map((d) => d.department))].sort(), [data]);
  const recent = (data?.recent ?? []).map((id) => data!.doctors.find((d) => d.id === id)).filter(Boolean) as Doctor[];
  const matches = (data?.doctors ?? []).filter((d) => (!dept || d.department === dept) &&
    (!q || `${d.name} ${d.department} ${d.clinics.join(" ")}`.toLowerCase().includes(q.toLowerCase())));
  const book = (d: Doctor) => navigate({ to: `/facility/${d.facility}/appointments/${d.id}/book-appointment` as string });

  if (error) return <p className="text-sm text-red-700">{error}</p>;
  if (!data) return <p className="text-sm text-gray-500">Loading doctors…</p>;
  return (
    <div className="space-y-3">
      {recent.length > 0 && (
        <div>
          <div className="mb-1 text-xs text-gray-600">Follow-up with a doctor you have seen</div>
          <div className="flex flex-wrap gap-2">
            {recent.map((d) => (
              <button key={d.id} className={primaryBtn} onClick={() => book(d)}>
                {d.name} · {d.department}
              </button>
            ))}
          </div>
        </div>
      )}
      {!open ? (
        <button className={btn} onClick={() => setOpen(true)}>
          {recent.length ? "Book with another doctor" : "Choose a department and doctor"}
        </button>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-3">
            <label className="text-xs text-gray-600">Department
              <select className={`${input} block min-w-56`} value={dept} onChange={(e) => setDept(e.target.value)}>
                <option value="">All departments</option>
                {depts.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </label>
            <label className="text-xs text-gray-600">Doctor or clinic
              <input className={`${input} block`} value={q} placeholder="Type a name" onChange={(e) => setQ(e.target.value)} />
            </label>
          </div>
          <ul className="max-h-80 divide-y divide-gray-100 overflow-y-auto rounded border border-gray-200">
            {matches.length === 0 && <li className="px-3 py-2 text-sm text-gray-500">No doctor matches.</li>}
            {matches.map((d) => (
              <li key={d.id + d.facility} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <div>
                  <div className="text-sm font-medium text-gray-900">{d.name}</div>
                  <div className="text-xs text-gray-600">{d.department} · {d.clinics.join(", ")}</div>
                </div>
                <button className={btn} onClick={() => book(d)}>Choose a time</button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-xs text-gray-500">You choose a date and time on the next page. Your booked appointments are listed under Appointments.</p>
    </div>
  );
}

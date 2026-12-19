// Patient portal, calm design: "Lab results & visits" (plain-language lab gauges, medical-term guide, visits and
// summaries with the original report) and "My medicines" (today's ticks, refill requests, stopped medicines).
// The guide's wording and the gauge rules are MY ASSUMPTIONS, written for patients; see PATIENT_PORTAL.md.
import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity, Check, ChevronRight, FlaskConical, HelpCircle, Pill, Printer, ShieldCheck, X,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";

import { dmy, portalApi } from "../opdApi";
import { usePortalLang } from "./portalI18n";
import { ReportsList, type Report } from "./PortalReports";

// ---------------------------------------------------------------- plain-language guide

type Term = { term: string; title: string; text: string; match: RegExp };
const T = (term: string, title: string, text: string, match: RegExp): Term => ({ term, title, text, match });
export const GLOSSARY: Term[] = [
  T("HbA1c", "3-month average blood sugar", "A blood test that shows your average blood sugar over the last 2 to 3 months, by measuring sugar stuck to red blood cells. It is the main check of diabetes control.", /\bhba1c\b|glycated|glycosylated/i),
  T("NT-proBNP", "Heart strain marker", "A protein the heart releases when it is working harder than usual. A falling number usually means heart medicines are helping.", /nt-?pro-?bnp|\bbnp\b/i),
  T("eGFR", "Kidney filtration score", "Estimated glomerular filtration rate: how much blood your kidneys clean each minute. Higher is better; it falls as kidney function drops.", /\begfr\b|glomerular filtration/i),
  T("Creatinine", "Kidney waste marker", "A waste product from muscles that healthy kidneys remove from the blood. A higher number can mean the kidneys are filtering less.", /creatinine(?!.*ratio)/i),
  T("Urine albumin/creatinine", "Protein leak in urine", "Checks whether the kidneys are letting a protein called albumin leak into the urine. It is an early sign of kidney strain, often from diabetes or high blood pressure.", /albumin.*creatinine|\bacr\b|\buacr\b|microalbumin/i),
  T("Potassium", "Potassium (a body salt)", "A mineral your heart and muscles need. Levels that are too high or too low can affect the heartbeat, so it is checked with some heart and kidney medicines.", /potassium|\bk\+?\b/i),
  T("Sodium", "Sodium (a body salt)", "Helps control the water balance in your body. Some water tablets and illnesses can make it go low.", /sodium|\bna\+?\b/i),
  T("Haemoglobin", "Oxygen carrier in blood", "The protein in red blood cells that carries oxygen. A low number is called anaemia and can cause tiredness or breathlessness.", /ha?emoglobin|\bhb\b(?!a1c)/i),
  T("Blood sugar", "Blood sugar (glucose)", "The amount of sugar in your blood at the time of the test. Fasting and after-meal values are read differently.", /glucose|blood sugar|\bfbs\b|\bppbs\b|\brbs\b/i),
  T("LDL cholesterol", "'Bad' cholesterol", "Cholesterol that can build up in blood vessel walls. Keeping it low protects the heart and brain.", /\bldl\b/i),
  T("HDL cholesterol", "'Good' cholesterol", "Cholesterol that helps clear fat from blood vessels. Higher is generally better.", /\bhdl\b/i),
  T("Cholesterol", "Total cholesterol", "All the cholesterol in your blood. Your doctor reads it with LDL, HDL and triglycerides.", /total cholesterol|^cholesterol/i),
  T("Triglycerides", "Blood fats", "A type of fat in the blood that rises with sugary or fatty food, alcohol and diabetes.", /triglyceride/i),
  T("TSH", "Thyroid control hormone", "A hormone from the brain that tells the thyroid gland how hard to work. It is the main thyroid check.", /\btsh\b|thyroid stimulating/i),
  T("Platelets", "Clotting cells", "Small blood cells that help stop bleeding.", /platelet/i),
  T("White cells", "Infection-fighting cells", "White blood cells fight infection. A high count can mean infection or inflammation.", /\bwbc\b|white (blood )?cell|leu[ck]ocyte/i),
  T("Urea", "Urea (a kidney waste)", "A waste product cleared by the kidneys. It rises with dehydration or reduced kidney function.", /\burea\b|\bbun\b/i),
  T("Bilirubin", "Liver pigment", "A yellow pigment cleared by the liver. A high level can cause jaundice.", /bilirubin/i),
  T("ALT / AST", "Liver enzymes", "Enzymes that leak from liver cells when the liver is irritated or inflamed.", /\balt\b|\bast\b|sgpt|sgot/i),
  T("Troponin", "Heart muscle damage marker", "A protein released when heart muscle is injured, as in a heart attack.", /troponin/i),
  T("CRP", "Inflammation marker", "C-reactive protein rises with infection or inflammation anywhere in the body.", /\bcrp\b|c-reactive/i),
  T("INR", "Blood clotting time", "Shows how long your blood takes to clot; used to adjust blood-thinning tablets such as warfarin.", /\binr\b|prothrombin/i),
  T("Uric acid", "Uric acid", "A waste product that can cause gout when it is high.", /uric acid/i),
  T("Vitamin D", "Vitamin D", "Needed for strong bones and muscles; it is often low in people who get little sun.", /vitamin d|25-?oh/i),
  T("Vitamin B12", "Vitamin B12", "Needed for healthy nerves and blood. Low levels can cause tingling, tiredness or anaemia.", /b12|cobalamin/i),
  // words in visit summaries
  T("LVEF", "Heart pumping strength", "Left ventricular ejection fraction: the share of blood the heart's main chamber pushes out with each beat. About 55 to 70% is usual.", /\blvef\b|ejection fraction/i),
  T("Heart failure", "Heart failure", "The heart is not pumping as well as it should, so fluid can build up and cause breathlessness or swelling. Medicines and daily habits can control it well.", /heart failure|\bhfref\b|\bhfpef\b/i),
  T("Chronic kidney disease", "Long-term kidney weakness", "The kidneys have been filtering less than usual for over 3 months. Stages 1 to 5 show how much; early stages are managed with medicines and check-ups.", /chronic kidney disease|\bckd\b/i),
  T("Hypertension", "High blood pressure", "Blood pressure that stays higher than normal. Over years it strains the heart, kidneys and brain, so it is kept under control with tablets and habits.", /hypertension/i),
  T("Diabetes mellitus", "Diabetes", "The body cannot keep blood sugar in the normal range on its own. Type 2 is managed with diet, exercise and medicines.", /diabetes mellitus|type 2 diabetes|\bt2dm\b/i),
  T("Echocardiography", "Heart ultrasound", "An ultrasound scan of the heart that shows how it pumps and how its valves work. It does not use radiation.", /echocardiogra|\becho\b/i),
  T("Angiography", "Heart blood-vessel X-ray", "Dye is passed through a thin tube to show the heart's blood vessels on X-ray and find narrowed arteries.", /angiogra/i),
  // expanded glossary (MOB-PAT/22)
  T("Ferritin", "Iron store marker", "Shows how much iron is stored in your body. Low ferritin is an early sign of iron deficiency.", /\bferritin\b/i),
  T("Calcium", "Calcium", "A mineral needed for strong bones, nerves and muscle movement.", /\bcalcium\b/i),
  T("Albumin", "Blood protein", "The main protein made by the liver; low levels can reflect nutrition, liver or kidney health.", /\balbumin\b(?!.*creatinine)/i),
  T("Alkaline phosphatase", "Bone & bile duct enzyme", "An enzyme found mainly in the liver, bile ducts and bones.", /alkaline phosphatase|\balp\b/i),
  T("LDH", "Tissue breakdown enzyme", "Lactate dehydrogenase rises when cells anywhere in the body are stressed or inflamed.", /\bldh\b|lactate dehydrogenase/i),
  T("D-dimer", "Clot breakdown marker", "A protein fragment tested to help rule out blood clots in veins or lungs.", /\bd-?dimer\b/i),
  T("Procalcitonin", "Bacterial infection marker", "Rises during bacterial infections and helps doctors decide whether antibiotics are needed.", /procalcitonin|\bpct\b/i),
  T("PT / aPTT", "Clotting time tests", "Measure how quickly blood clots before procedures or during blood-thinner treatment.", /\baptt\b|\bpt\/?inr\b|prothrombin time/i),
  T("ESR", "Inflammation rate", "Erythrocyte sedimentation rate: a general blood check for inflammation in the body.", /\besr\b|sedimentation rate/i),
  T("PSA", "Prostate check", "Prostate-specific antigen: a blood protein checked for prostate health.", /\bpsa\b|prostate/i),
  T("Coronary artery disease", "Narrowed heart arteries", "Fatty plaque builds up in the heart's own blood vessels, reducing blood flow to the heart muscle.", /coronary artery disease|\bcad\b|ischaemic heart|ischemic heart/i),
  T("Atrial fibrillation", "Irregular heartbeat", "An uneven heart rhythm from the heart's upper chambers; often managed with medicines to control rate and prevent clots.", /atrial fibrillation|\bafib\b/i),
  T("COPD", "Long-term lung narrowing", "Chronic obstructive pulmonary disease makes breathing out harder over time; inhalers and stopping smoke help.", /\bcopd\b|chronic obstructive/i),
  T("Asthma", "Airway sensitivity", "Airways narrow temporarily and cause wheezing or cough, controlled with preventer and reliever inhalers.", /\basthma\b/i),
  T("Hypothyroidism", "Underactive thyroid", "The thyroid gland makes too little hormone, causing tiredness or weight gain; treated with a daily tablet.", /hypothyroid/i),
  T("Hyperthyroidism", "Overactive thyroid", "The thyroid gland makes too much hormone, causing fast heartbeat or weight loss.", /hyperthyroid/i),
  T("Anaemia", "Low haemoglobin", "Fewer or weaker red blood cells carrying oxygen, causing tiredness or pale skin.", /an(a)?emia/i),
  T("Fatty liver", "Extra fat in the liver", "Fat build-up in liver cells, often linked to weight, diabetes or cholesterol; diet and exercise help reverse it.", /fatty liver|\bnafld\b|\bmasld\b/i),
  T("ECG", "Heart electrical trace", "A quick, painless tracing of the heart's electrical rhythm using sticky pads on the chest.", /\becg\b|\bekg\b|electrocardiogram/i),
  T("CT scan", "Detailed X-ray scan", "Takes cross-section X-ray pictures of organs inside the body in a few minutes.", /\bct scan\b|\bncct\b|\bcect\b|computed tomography/i),
  T("MRI", "Magnetic body scan", "Uses magnets and radio waves—no X-rays—to take detailed pictures of the brain, spine or joints.", /\bmri\b|magnetic resonance/i),
];
const WORD_TERMS = GLOSSARY.filter((g) => [
  "LVEF", "Heart failure", "Chronic kidney disease", "Hypertension", "Diabetes mellitus",
  "Echocardiography", "Angiography", "HbA1c", "NT-proBNP", "eGFR",
  "Coronary artery disease", "Atrial fibrillation", "COPD", "Asthma",
  "Hypothyroidism", "Hyperthyroidism", "Anaemia", "Fatty liver", "ECG", "CT scan", "MRI",
].includes(g.term));
export const termFor = (name: string) => GLOSSARY.find((g) => g.match.test(name));

/** Text with known medical words underlined; tapping one opens the guide. */
export function WithTerms({ text, onTerm }: { text: string; onTerm: (t: Term) => void }) {
  const parts: ReactNode[] = [];
  let rest = text;
  for (let guard = 0; rest && guard < 40; guard++) {
    let best: { i: number; len: number; t: Term } | null = null;
    for (const t of WORD_TERMS) {
      const m = new RegExp(t.match.source, "i").exec(rest);
      if (m && (!best || m.index < best.i)) best = { i: m.index, len: m[0].length, t };
    }
    if (!best) { parts.push(rest); break; }
    if (best.i) parts.push(rest.slice(0, best.i));
    const word = rest.slice(best.i, best.i + best.len);
    const t = best.t;
    parts.push(<button key={parts.length} type="button" className="pp-term" onClick={(e) => { e.stopPropagation(); onTerm(t); }}
      title={`What is ${t.term}?`}>{word}</button>);
    rest = rest.slice(best.i + best.len);
  }
  return <>{parts}</>;
}

export function GuideCard({ term, onClose }: { term: Term; onClose: () => void }) {
  return (
    <div className="pp-glossary" role="status">
      <div className="pp-stack-s">
        <div className="pp-label" style={{ color: "#5EEAD4" }}>Plain-language guide: {term.term}</div>
        <div className="pp-sm" style={{ fontWeight: 700 }}>{term.title}</div>
        <p className="pp-sm" style={{ margin: 0 }}>{term.text}</p>
      </div>
      <button type="button" aria-label="Close" onClick={onClose}
        style={{ alignSelf: "flex-start", padding: 6, borderRadius: 10, border: 0, background: "#115E59", color: "#fff", cursor: "pointer", display: "flex" }}>
        <X size={16} />
      </button>
    </div>
  );
}

// ---------------------------------------------------------------- lab gauges

type Point = { value: number; date: string; unit: string; lo: number | null; hi: number | null; flag: string; by: string };
type Gauge = { name: string; term?: Term; latest: Point; prev?: Point; status: "in" | "back" | "better" | "out" };

const num = (s: string) => { const n = parseFloat(String(s).replace(/,/g, "")); return Number.isFinite(n) ? n : null; };
function parseRange(r: string): [number | null, number | null] {
  const s = (r || "").replace(/,/g, "");
  let m = s.match(/(-?[\d.]+)\s*[–-]\s*(-?[\d.]+)/);
  if (m) return [parseFloat(m[1]), parseFloat(m[2])];
  m = s.match(/[≥>]=?\s*(-?[\d.]+)/);
  if (m) return [parseFloat(m[1]), null];
  m = s.match(/[≤<]=?\s*(-?[\d.]+)/);
  if (m) return [null, parseFloat(m[1])];
  return [null, null];
}
const distance = (p: Point) => (p.lo !== null && p.value < p.lo ? p.lo - p.value : p.hi !== null && p.value > p.hi ? p.value - p.hi : 0);

export function gauges(reports: Report[]): Gauge[] {
  const series = new Map<string, { name: string; pts: Point[] }>();
  for (const r of reports) {
    for (const x of r.results) {
      const v = num(x.value);
      const [lo, hi] = parseRange(x.range);
      if (v === null || (lo === null && hi === null)) continue;
      const key = x.name.trim().toLowerCase();
      const s = series.get(key) ?? { name: x.name.trim(), pts: [] };
      s.pts.push({ value: v, date: r.date, unit: x.unit, lo, hi, flag: x.flag, by: r.ordered_by });
      series.set(key, s);
    }
  }
  const out: Gauge[] = [];
  for (const { name, pts } of series.values()) {
    pts.sort((a, b) => b.date.localeCompare(a.date));
    const latest = pts[0], prev = pts[1];
    const d = distance(latest);
    const status = d === 0 ? (prev && distance(prev) > 0 ? "back" : "in") : prev && distance(prev) > d ? "better" : "out";
    out.push({ name, term: termFor(name), latest, prev, status });
  }
  // tests done in the last 6 months of the record first, then known tests, then results outside range, then newest
  const newest = out.reduce((m, g) => (g.latest.date > m ? g.latest.date : m), "");
  const recent = (g: Gauge) => Number(new Date(newest).getTime() - new Date(g.latest.date).getTime() < 183 * 864e5);
  return out.sort((a, b) => recent(b) - recent(a) || Number(!!b.term) - Number(!!a.term)
    || Number(b.status !== "in") - Number(a.status !== "in") || b.latest.date.localeCompare(a.latest.date));
}

const STATUS: Record<Gauge["status"], [string, string]> = {
  in: ["In range", "pp-sage"], back: ["Back in range", "pp-sage"], better: ["Getting better", "pp-teal"], out: ["Outside usual range", "pp-amber"],
};
const fmt = (n: number) => (Math.abs(n) >= 1000 ? n.toLocaleString("en-IN") : String(Math.round(n * 100) / 100));
const rangeText = (p: Point) => (p.lo !== null && p.hi !== null ? `${fmt(p.lo)} to ${fmt(p.hi)}` : p.lo !== null ? `${fmt(p.lo)} or more` : `up to ${fmt(p.hi!)}`);

function GaugeCard({ g, onTerm }: { g: Gauge; onTerm: (t: Term) => void }) {
  const p = g.latest;
  const lo = p.lo ?? 0;
  const hi = p.hi ?? lo * 1.6;
  const span = Math.max(hi - lo, Math.abs(hi) * 0.2, 1);
  let min = Math.max(p.lo === null ? 0 : lo - span * 0.7, p.lo === null || lo >= 0 ? 0 : -Infinity), max = hi + span * 0.7;
  min = Math.min(min, p.value, g.prev?.value ?? p.value);
  max = Math.max(max, p.value * 1.05, g.prev?.value ?? 0);
  const at = (v: number) => Math.min(Math.max(((v - min) / (max - min)) * 100, 3), 97);
  const [label, cls] = STATUS[g.status];
  const dot = g.status === "out" ? "var(--amber)" : g.status === "better" ? "var(--teal)" : "var(--sage)";
  const pv = g.prev;
  const words = `Your latest result is ${fmt(p.value)} ${p.unit} (${dmy(p.date)}). The usual range is ${rangeText(p)}${p.unit ? ` ${p.unit}` : ""}.`
    + (pv ? ` Last time (${dmy(pv.date)}) it was ${fmt(pv.value)}.` : "")
    + (g.status === "out" ? " Your doctor has seen this result and will tell you what it means for you." : "");
  return (
    <div className="pp-card pp-stack" style={{ justifyContent: "space-between" }}>
      <div className="pp-stack-s">
        <div className="pp-between" style={{ alignItems: "center" }}>
          <span className={`pp-pill ${cls}`}>{label}</span>
          {g.term && (
            <button type="button" className="pp-link pp-row" style={{ gap: 4, textDecoration: "underline dotted" }} onClick={() => onTerm(g.term!)}>
              <HelpCircle size={14} /> What is {g.term.term}?
            </button>
          )}
        </div>
        <div className="pp-sm" style={{ fontWeight: 700 }}>{g.term?.title ?? g.name}</div>
        {g.term && g.term.title !== g.name && <div className="pp-xs pp-muted" style={{ marginTop: -6 }}>{g.name}</div>}
        <div style={{ fontSize: "1.6rem", fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>
          {fmt(p.value)} <span className="pp-xs pp-muted" style={{ fontWeight: 400 }}>{p.unit}</span>
        </div>
        <div style={{ paddingTop: 6 }}>
          <div className="pp-gauge" role="img" aria-label={`${fmt(p.value)} ${p.unit}; usual range ${rangeText(p)}`}>
            <div className="pp-zone" style={{ left: `${at(lo)}%`, right: `${100 - at(p.hi ?? max)}%` }} />
            {pv && <div className="pp-dot" style={{ left: `${at(pv.value)}%`, width: 10, height: 10, borderWidth: 0, background: "var(--muted)", opacity: 0.6 }} title={`Last time: ${fmt(pv.value)}`} />}
            <div className="pp-dot" style={{ left: `${at(p.value)}%`, background: dot }} />
          </div>
          <div className="pp-between pp-xs pp-muted" style={{ marginTop: 6 }}>
            <span>Low</span><span>Usual range</span><span>High</span>
          </div>
        </div>
        <p className="pp-xs pp-muted" style={{ margin: 0 }}>{words}</p>
      </div>
      <div className="pp-xs" style={{ padding: "8px 10px", borderRadius: 12, background: "var(--sage-soft)", color: "var(--sage)", fontWeight: 600 }}>
        ✓ Reviewed by your doctor{p.by ? ` · ordered by ${p.by}` : ""}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- visits & summaries

export type Visit = {
  id: string; kind: "visit" | "admission" | "discharge"; title: string; title_hi?: string; date: string; end: string | null; ongoing: boolean;
  department: string; facility: string; doctor: string; diagnoses: string[]; advice: string;
  plain_summary?: string; plain_summary_hi?: string;
};
type Item =
  | { key: string; type: "lab" | "report"; date: string; report: Report }
  | { key: string; type: "visit" | "discharge"; date: string; visit: Visit };
type RecFilter = "all" | "lab" | "report" | "visit" | "discharge";
const FILTERS: [RecFilter, string][] = [["all", "All"], ["lab", "Lab reports"], ["report", "Scans & other reports"], ["visit", "OPD visits"], ["discharge", "Discharge summaries"]];
const TYPE_LABEL: Record<Item["type"], string> = { lab: "Lab report", report: "Report", visit: "Visit", discharge: "Discharge summary" };

export function reportSummary(r: Report) {
  const out = r.results.filter((x) => x.flag);
  if (r.results.length) {
    return out.length
      ? `${r.results.length - out.length} of ${r.results.length} results in the usual range; ${out.map((x) => x.name).slice(0, 3).join(", ")} ${out.length === 1 ? "is" : "are"} outside it.`
      : `All ${r.results.length} result${r.results.length > 1 ? "s are" : " is"} in the usual range.`;
  }
  return r.conclusion || r.texts[0]?.text?.slice(0, 180) || "Your report is ready to view.";
}
function visitSummary(v: Visit, lang: "en" | "hi" = "en") {
  if (lang === "hi" && v.plain_summary_hi) return v.plain_summary_hi;
  if (v.plain_summary) return v.plain_summary;
  if (v.kind !== "visit") {
    const stay = v.end ? `${dmy(v.date)} to ${dmy(v.end)}` : `since ${dmy(v.date)}`;
    return `Admitted ${stay}${v.department ? ` under ${v.department}` : ""}.${v.diagnoses.length ? ` Treated for ${v.diagnoses.join(", ").toLowerCase()}.` : ""}`;
  }
  return `Seen${v.doctor ? ` by ${v.doctor}` : ""}${v.department ? ` in ${v.department}` : ""}.${v.diagnoses.length ? ` Noted: ${v.diagnoses.join(", ").toLowerCase()}.` : ""}`;
}

function printNode(title: string, html: string) {
  const w = window.open("", "_blank", "width=800,height=900");
  if (!w) return;
  w.opener = null;
  w.document.write(`<!doctype html><html><head><title>${esc(title)}</title><style>body{font:14px/1.5 system-ui,sans-serif;color:#111;margin:32px}
h1{font-size:18px;margin:0 0 4px}h2{font-size:14px;margin:18px 0 4px}.m{color:#555;font-size:12px}</style></head><body>${html}</body></html>`);
  w.document.close();
  w.focus();
  w.print();
}
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function VisitDetail({ v, patient, lang, onTerm }: { v: Visit; patient: string; lang: "en" | "hi"; onTerm: (t: Term) => void }) {
  const print = () => printNode(v.title, `<h1>${esc(v.title)}</h1><div class="m">${esc(patient)} · ${dmy(v.date)}${v.end ? ` to ${dmy(v.end)}` : ""} · ${esc(v.department)} · ${esc(v.doctor)} · ${esc(v.facility)}</div>`
    + (v.diagnoses.length ? `<h2>Diagnoses</h2><div>${v.diagnoses.map(esc).join("<br>")}</div>` : "")
    + (v.advice ? `<h2>Discharge advice</h2><div style="white-space:pre-wrap">${esc(v.advice)}</div>` : ""));
  return (
    <>
      <div className="pp-subtle pp-sm" style={{ background: "var(--teal-soft)" }}>
        <div className="pp-label" style={{ color: "var(--teal-ink)", marginBottom: 4 }}>In plain words</div>
        <WithTerms text={visitSummary(v, lang)} onTerm={onTerm} />
      </div>
      <div className="pp-subtle pp-sm pp-stack-s">
        <div className="pp-label">Hospital record</div>
        <div><b>When:</b> {dmy(v.date)}{v.end ? ` to ${dmy(v.end)}` : v.ongoing && v.kind !== "visit" ? " (still admitted)" : ""}</div>
        {v.department && <div><b>Department:</b> {v.department}</div>}
        {v.doctor && <div><b>Doctor:</b> {v.doctor}</div>}
        <div><b>Hospital:</b> {v.facility}</div>
        {v.diagnoses.length > 0 && <div><b>Diagnoses:</b> <WithTerms text={v.diagnoses.join("; ")} onTerm={onTerm} /></div>}
        {v.advice && <div><b>Discharge advice:</b><div style={{ whiteSpace: "pre-wrap" }}><WithTerms text={v.advice} onTerm={onTerm} /></div></div>}
      </div>
      <div className="pp-row" style={{ justifyContent: "flex-end" }}>
        <button type="button" className="pp-btn" onClick={print}><Printer size={14} /> Print or save as PDF</button>
      </div>
    </>
  );
}

/** "Lab results & visits": gauges, then the filterable list of reports and visits with a slide-over drawer. */
export function RecordsTab({ patientId, patientName, reports, held, extra }: {
  patientId: string; patientName: string; reports: Report[]; held: ReactNode; extra: ReactNode;
}) {
  const [lang] = usePortalLang();
  const [term, setTerm] = useState<Term | null>(null);
  const [visitsList, setVisits] = useState<Visit[] | null>(null);
  const [filter, setFilter] = useState<RecFilter>("all");
  const [open, setOpen] = useState<Item | null>(null);
  const [all, setAll] = useState(false);
  const [visitsError, setVisitsError] = useState(false);
  const loadVisits = useCallback(() => {
    setVisitsError(false);
    portalApi<{ visits: Visit[] }>(`/api/care_quota/portal/visits/?patient=${patientId}`).then((r) => setVisits(r.visits))
      .catch(() => { setVisits([]); setVisitsError(true); });
  }, [patientId]);
  useEffect(loadVisits, [loadVisits]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  const gs = useMemo(() => gauges(reports), [reports]);
  const items: Item[] = useMemo(() => [
    ...reports.map((r) => ({ key: `r${r.id}`, type: (r.results.length && /lab|patho|micro|bio/i.test(`${r.department} ${r.category}`) ? "lab" : "report") as "lab" | "report", date: r.date, report: r })),
    ...(visitsList ?? []).map((v) => ({ key: `v${v.id}`, type: (v.kind === "visit" ? "visit" : "discharge") as "visit" | "discharge", date: v.date, visit: v })),
  ].sort((a, b) => b.date.localeCompare(a.date)), [reports, visitsList]);
  const shown = items.filter((i) => filter === "all" || i.type === filter);
  const idx = open ? shown.findIndex((i) => i.key === open.key) : -1;

  return (
    <div className="pp-stack" style={{ gap: 22 }}>
      <div>
        <h2 className="pp-h2">Your lab results, explained simply</h2>
        <p className="pp-sm pp-muted" style={{ margin: "2px 0 0" }}>Tap any underlined medical word for a plain-language meaning.</p>
      </div>
      {term && <GuideCard term={term} onClose={() => setTerm(null)} />}
      {held}
      {gs.length > 0 ? (
        <>
          <div className="pp-grid3">{(all ? gs : gs.slice(0, 6)).map((g) => <GaugeCard key={g.name} g={g} onTerm={setTerm} />)}</div>
          {gs.length > 6 && (
            <button type="button" className="pp-link" style={{ alignSelf: "flex-start" }} onClick={() => setAll(!all)}>
              {all ? "Show fewer results" : `Show all ${gs.length} results`}
            </button>
          )}
        </>
      ) : (
        <div className="pp-card pp-sm pp-muted">No lab results with a usual range yet. They appear here after your doctor has reviewed them.</div>
      )}

      <div className="pp-stack">
        <div className="pp-between" style={{ alignItems: "center" }}>
          <h3 className="pp-h3">Hospital visits, reports and summaries</h3>
          <div className="pp-row">
            {FILTERS.map(([k, l]) => (
              <button key={k} type="button" className="pp-filter" aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}</button>
            ))}
          </div>
        </div>
        {visitsList === null && <div className="pp-sm pp-muted">Loading…</div>}
        {visitsError && (
          <div className="pp-card-s pp-sm pp-row" style={{ color: "var(--amber)" }}>
            Your hospital visits could not be loaded just now. <button type="button" className="pp-link" onClick={loadVisits}>Try again</button>
          </div>
        )}
        {visitsList !== null && !shown.length && <div className="pp-card-s pp-sm pp-muted">Nothing here yet.</div>}
        {shown.slice(0, 60).map((i) => {
          const title = "report" in i ? i.report.title : (lang === "hi" && i.visit.title_hi ? i.visit.title_hi : i.visit.title);
          const where = "report" in i ? i.report.department || i.report.category : i.visit.department;
          const text = "report" in i ? reportSummary(i.report) : visitSummary(i.visit, lang);
          const flagged = "report" in i && i.report.results.some((x) => x.flag);
          return (
            <div key={i.key} role="button" tabIndex={0} className="pp-card-s pp-click pp-between" style={{ alignItems: "center", flexWrap: "nowrap" }}
              onClick={() => setOpen(i)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setOpen(i))}>
              <div className="pp-stack-s" style={{ gap: 4 }}>
                <div className="pp-row">
                  <span className="pp-xs" style={{ fontWeight: 700, color: "var(--teal-ink)", fontVariantNumeric: "tabular-nums" }}>{dmy(i.date)}</span>
                  <span className="pp-pill pp-grey">{TYPE_LABEL[i.type]}</span>
                  {flagged && <span className="pp-pill pp-amber">Some results outside range</span>}
                  {where && <span className="pp-xs pp-muted">{where}</span>}
                </div>
                <div className="pp-sm" style={{ fontWeight: 700 }}>{title}</div>
                <div className="pp-xs pp-muted"><WithTerms text={text} onTerm={setTerm} /></div>
              </div>
              <ChevronRight size={20} style={{ color: "var(--muted)", flexShrink: 0 }} />
            </div>
          );
        })}
      </div>
      {extra}

      {open && (
        <div className="pp-overlay" onClick={() => setOpen(null)}>
          <aside className="pp-drawer" role="dialog" aria-modal="true" aria-label="Record" onClick={(e) => e.stopPropagation()}>
            <div className="pp-between" style={{ flexWrap: "nowrap" }}>
              <div>
                <div className="pp-xs" style={{ fontWeight: 700, color: "var(--teal-ink)" }}>{dmy(open.date)} · {TYPE_LABEL[open.type]}</div>
                <h3 className="pp-h2" style={{ marginTop: 2 }}>{"report" in open ? open.report.title : open.visit.title}</h3>
                <div className="pp-xs pp-muted">
                  {"report" in open ? [open.report.ordered_by && `Ordered by ${open.report.ordered_by}`, open.report.department].filter(Boolean).join(" · ")
                    : [open.visit.doctor, open.visit.department].filter(Boolean).join(" · ")}
                </div>
              </div>
              <div className="pp-row" style={{ flexWrap: "nowrap", gap: 6 }}>
                <button type="button" className="pp-iconbtn" disabled={idx <= 0} aria-label="Newer" onClick={() => setOpen(shown[idx - 1])}>‹</button>
                <button type="button" className="pp-iconbtn" disabled={idx < 0 || idx >= shown.length - 1} aria-label="Older" onClick={() => setOpen(shown[idx + 1])}>›</button>
                <button type="button" className="pp-iconbtn" aria-label="Close" onClick={() => setOpen(null)}><X size={16} /></button>
              </div>
            </div>
            {term && <GuideCard term={term} onClose={() => setTerm(null)} />}
            {"report" in open ? (
              <>
                <div className="pp-subtle pp-sm" style={{ background: "var(--teal-soft)" }}>
                  <div className="pp-label" style={{ color: "var(--teal-ink)", marginBottom: 4 }}>In plain words</div>
                  <WithTerms text={reportSummary(open.report)} onTerm={setTerm} />
                </div>
                <div className="pp-label pp-muted">Original hospital report</div>
                <div className="pp-legacy"><ReportsList reports={[open.report]} patient={patientName} /></div>
              </>
            ) : <VisitDetail v={open.visit} patient={patientName} lang={lang} onTerm={setTerm} />}
          </aside>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- medicines

export type Med = {
  id: string; name: string; generic: string; instruction: string; note: string; slots: string[]; taken: string[];
  since: string; ends: string | null; doctor: string; status: string; reason: string; ended?: string; finished?: boolean;
  refill: { id: string; status: string; at: string; reply: string; handled_at: string | null; handled_by: string } | null;
};
export type Meds = { date: string; active: Med[]; stopped: Med[] };
const SLOT_LABEL: Record<string, string> = { morning: "Morning", afternoon: "Afternoon", evening: "Evening", night: "Night", dose: "Dose" };
const SLOT_ORDER = ["morning", "afternoon", "evening", "night", "dose"];
export const scheduleText = (m: Med) => (m.slots.length ? m.slots.map((s) => SLOT_LABEL[s]).join(" & ") : "When needed / as advised");

export function useMeds(patientId?: string) {
  const [meds, setMeds] = useState<Meds | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    if (!patientId) return;
    portalApi<Meds>(`/api/care_quota/portal/medicines/?patient=${patientId}`).then(setMeds).catch((e) => setError((e as Error).message));
  }, [patientId]);
  useEffect(load, [load]);
  const send = async (path: string, body: object) => {
    setError(null);
    try {
      setMeds(await portalApi<Meds>(path, { method: "POST", body: JSON.stringify({ patient: patientId, ...body }) }));
    } catch (e) { setError((e as Error).message); }
  };
  const toggle = (m: Med, slot: string) => {
    const on = !m.taken.includes(slot);
    // tick at once; the server's answer replaces it
    setMeds((old) => old && { ...old, active: old.active.map((x) => (x.id === m.id ? { ...x, taken: on ? [...x.taken, slot] : x.taken.filter((s) => s !== slot) } : x)) });
    return send("/api/care_quota/portal/medicines/taken/", { medicine: m.id, slot, taken: on });
  };
  const refill = (m: Med, note = "") => send("/api/care_quota/portal/medicines/refill/", { medicine: m.id, note });
  const withdraw = (m: Med) => send("/api/care_quota/portal/medicines/refill/", { refill: m.refill?.id, withdraw: true });
  return { meds, error, toggle, refill, withdraw, reload: load };
}

/** Home: today's doses grouped by time of day, each a tick. */
export function TodayMedicines({ m, onAll }: { m: ReturnType<typeof useMeds>; onAll: () => void }) {
  const groups = SLOT_ORDER.map((s) => [s, (m.meds?.active ?? []).filter((x) => x.slots.includes(s))] as const).filter(([, l]) => l.length);
  const doses = groups.reduce((n, [, l]) => n + l.length, 0);
  const done = groups.reduce((n, [s, l]) => n + l.filter((x) => x.taken.includes(s)).length, 0);
  return (
    <section className="pp-card pp-stack">
      <div className="pp-between" style={{ alignItems: "center" }}>
        <h3 className="pp-h3"><Pill size={16} style={{ color: "var(--teal)" }} /> Today's medicines</h3>
        <button type="button" className="pp-link" onClick={onAll}>View all</button>
      </div>
      {m.meds === null ? <div className="pp-sm pp-muted">Loading…</div> : !doses ? (
        <div className="pp-sm pp-muted">No daily medicines on your current prescriptions.</div>
      ) : (
        <>
          <div className="pp-xs pp-muted">{done} of {doses} doses ticked today. Tap a medicine when you have taken it.</div>
          {groups.map(([s, list]) => (
            <div key={s} className="pp-stack-s">
              <div className="pp-label pp-muted">{SLOT_LABEL[s]}</div>
              {list.map((x) => {
                const on = x.taken.includes(s);
                return (
                  <button key={x.id} type="button" className={`pp-medrow ${on ? "pp-medrow-on" : ""}`} aria-pressed={on} onClick={() => m.toggle(x, s)}>
                    <div>
                      <div className="pp-sm" style={{ fontWeight: 700 }}>{x.name}</div>
                      <div className="pp-xs pp-muted">{x.instruction || scheduleText(x)}</div>
                    </div>
                    <span className={`pp-check ${on ? "pp-check-on" : ""}`}>{on && <Check size={14} />}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </>
      )}
      {m.error && <div className="pp-xs" style={{ color: "var(--rose)" }}>{m.error}</div>}
    </section>
  );
}

const REFILL_STATUS: Record<string, [string, string]> = {
  requested: ["Refill requested: waiting for the pharmacy", "pp-amber"],
  approved: ["Refill approved: collect from the pharmacy", "pp-sage"],
  visit: ["Your doctor would like to see you: book a visit", "pp-sky"],
  declined: ["Refill not approved", "pp-grey"],
};

export function MedicinesTab({ m, history, onBook }: { m: ReturnType<typeof useMeds>; history: ReactNode; onBook: () => void }) {
  const [asking, setAsking] = useState<string | null>(null);
  const [note, setNote] = useState("");
  if (!m.meds) return <div className="pp-sm pp-muted">{m.error ?? "Loading…"}</div>;
  return (
    <div className="pp-stack" style={{ gap: 22 }}>
      <div>
        <h2 className="pp-h2">Your current medicines</h2>
        <p className="pp-sm pp-muted" style={{ margin: "2px 0 0" }}>From your hospital prescriptions. Always follow your doctor's latest advice.</p>
      </div>
      {m.error && <div className="pp-card-s pp-sm" style={{ color: "var(--rose)" }}>{m.error}</div>}
      {!m.meds.active.length && <div className="pp-card pp-sm pp-muted">No current medicines on your hospital prescriptions.</div>}
      <div className="pp-grid2">
        {m.meds.active.map((x) => {
          const r = x.refill && (x.refill.status === "requested" || Date.now() - new Date(x.refill.handled_at ?? x.refill.at).getTime() < 30 * 864e5) ? x.refill : null;
          return (
            <div key={x.id} className="pp-card pp-stack" style={{ justifyContent: "space-between" }}>
              <div className="pp-stack-s">
                <div className="pp-between" style={{ alignItems: "center" }}>
                  <span className="pp-pill pp-teal">{scheduleText(x)}</span>
                  {x.generic && <span className="pp-xs pp-muted">{x.generic}</span>}
                </div>
                <h3 className="pp-h3">{x.name}</h3>
                {x.instruction && <p className="pp-sm" style={{ margin: 0 }}>{x.instruction}</p>}
                {x.note && <p className="pp-xs" style={{ margin: 0, color: "var(--teal-ink)", fontWeight: 600 }}>Doctor's note: {x.note}</p>}
                <p className="pp-xs pp-muted" style={{ margin: 0 }}>
                  Since {dmy(x.since)}{x.ends ? ` · until ${dmy(x.ends)}` : ""}{x.doctor ? ` · prescribed by ${x.doctor}` : ""}
                </p>
                {x.slots.length > 0 && (
                  <div className="pp-row" style={{ marginTop: 4 }}>
                    <span className="pp-xs pp-muted">Taken today:</span>
                    {x.slots.map((s) => {
                      const on = x.taken.includes(s);
                      return (
                        <button key={s} type="button" className={`pp-pill ${on ? "pp-sage" : "pp-grey"}`} style={{ border: 0, cursor: "pointer" }}
                          aria-pressed={on} onClick={() => m.toggle(x, s)}>{on ? "✓ " : ""}{SLOT_LABEL[s]}</button>
                      );
                    })}
                  </div>
                )}
              </div>
              {r ? (
                <div className="pp-stack-s">
                  <span className={`pp-pill ${REFILL_STATUS[r.status]?.[1] ?? "pp-grey"}`} style={{ whiteSpace: "normal" }}>{REFILL_STATUS[r.status]?.[0] ?? r.status}</span>
                  {r.reply && <div className="pp-xs pp-muted">Doctor's note: {r.reply}</div>}
                  <div className="pp-row">
                    {r.status === "requested" && <button type="button" className="pp-link" onClick={() => m.withdraw(x)}>Withdraw request</button>}
                    {r.status === "visit" && <button type="button" className="pp-btn" onClick={onBook}>Book an OPD visit</button>}
                    {r.status !== "requested" && <button type="button" className="pp-link" onClick={() => { setAsking(x.id); setNote(""); }}>Ask again</button>}
                  </div>
                </div>
              ) : null}
              {(!r || asking === x.id) && (asking === x.id ? (
                <div className="pp-stack-s">
                  <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500}
                    placeholder="Notes for the pharmacy (optional), e.g. tablets left"
                    style={{ width: "100%", borderRadius: 12, border: "1px solid var(--border)", padding: 8, font: "inherit", fontSize: ".8rem" }} />
                  <div className="pp-row">
                    <button type="button" className="pp-btn" onClick={async () => { await m.refill(x, note); setAsking(null); }}>Send to pharmacy</button>
                    <button type="button" className="pp-btn-o" onClick={() => setAsking(null)}>Cancel</button>
                  </div>
                </div>
              ) : (
                <button type="button" className="pp-btn" onClick={() => { setAsking(x.id); setNote(""); }}>Request a refill</button>
              ))}
            </div>
          );
        })}
      </div>

      {m.meds.stopped.length > 0 && (
        <div className="pp-stack-s">
          <h3 className="pp-label pp-muted" style={{ margin: 0 }}>Stopped medicines (do not take)</h3>
          {m.meds.stopped.map((x) => (
            <div key={x.id} className="pp-card-s" style={{ opacity: 0.8 }}>
              <div className="pp-between" style={{ alignItems: "center" }}>
                <span className="pp-sm pp-strike" style={{ fontWeight: 700 }}>{x.name}</span>
                <span className={`pp-pill ${x.finished ? "pp-grey" : "pp-rose"}`}>{x.finished ? "Course finished" : "Stopped"}</span>
              </div>
              <p className="pp-xs pp-muted" style={{ margin: "4px 0 0" }}>
                {x.finished ? "Finished" : "Stopped"} on {dmy(x.ended ?? x.since)}{x.reason ? ` · ${x.reason}` : ""}{x.note ? ` · ${x.note}` : ""}
                {" "}Do not take it unless your doctor tells you to start again.
              </p>
            </div>
          ))}
        </div>
      )}
      {history}
    </div>
  );
}

/** Home: the most recent released report in plain words. */
export function LatestUpdate({ reports, onOpen }: { reports: Report[]; onOpen: () => void }) {
  const r = reports[0];
  return (
    <section className="pp-card pp-stack">
      <div className="pp-between" style={{ alignItems: "center" }}>
        <h3 className="pp-h3"><Activity size={16} style={{ color: "var(--teal)" }} /> Latest health update</h3>
        {r && <span className="pp-pill pp-sage">Doctor reviewed</span>}
      </div>
      {r ? (
        <div className="pp-subtle pp-stack-s">
          <div className="pp-label" style={{ color: "var(--teal-ink)" }}>{dmy(r.date)} · {r.title}</div>
          <p className="pp-sm" style={{ margin: 0 }}>{reportSummary(r)}</p>
        </div>
      ) : <div className="pp-sm pp-muted">No reports yet. They appear here after your doctor has reviewed them.</div>}
      <button type="button" className="pp-btn-o" style={{ borderColor: "var(--teal-line)", color: "var(--teal-ink)" }} onClick={onOpen}>
        <FlaskConical size={14} /> See lab results, visits and summaries <ChevronRight size={14} />
      </button>
    </section>
  );
}

type PharmacyStockItem = {
  id: string; name: string; product_type: string; unit: string; facility: string;
  locations: string[]; unit_price: number | null;
  prescribed: boolean; in_stock: boolean; availability: string;
};

/** Read-only AIIMS-CARE hospital pharmacy stock & price lookup for patients (MOB-PAT/29). */
export function PharmacyStockCard({ patientId }: { patientId?: string }) {
  const [items, setItems] = useState<PharmacyStockItem[] | null>(null);
  const [q, setQ] = useState("");
  const [onlyPrescribed, setOnlyPrescribed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = (query: string) => {
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (patientId) params.set("patient", patientId);
    portalApi<{ items: PharmacyStockItem[] }>(`/api/care_quota/portal/pharmacy_stock/?${params.toString()}`)
      .then((d) => { setItems(d.items); setError(null); })
      .catch((e) => setError(e instanceof Error ? e.message : "Could not load pharmacy stock."));
  };

  useEffect(() => { load(""); }, [patientId]);

  const shown = (items || []).filter((it) => !onlyPrescribed || it.prescribed);

  return (
    <section className="pp-card pp-stack">
      <div className="pp-between" style={{ alignItems: "center" }}>
        <div>
          <h3 className="pp-h3"><Pill size={16} style={{ color: "var(--teal)" }} /> Hospital pharmacy stock & prices</h3>
          <p className="pp-xs pp-muted" style={{ margin: "2px 0 0" }}>
            Check live medicine availability and unit prices at AIIMS-CARE pharmacy counters.
          </p>
        </div>
        <label className="pp-xs pp-row" style={{ cursor: "pointer" }}>
          <input type="checkbox" checked={onlyPrescribed} onChange={(e) => setOnlyPrescribed(e.target.checked)} />
          My prescribed medicines only
        </label>
      </div>
      <form className="pp-row" onSubmit={(e) => { e.preventDefault(); load(q); }}>
        <input className="pp-input" style={{ flex: 1, minWidth: 180 }} value={q}
          placeholder="Search medicine name (e.g. Metformin, Atorvastatin)"
          onChange={(e) => setQ(e.target.value)} />
        <button type="submit" className="pp-btn">Search</button>
      </form>
      {error && <div className="pp-xs" style={{ color: "var(--amber)" }}>{error}</div>}
      {items === null ? <div className="pp-sm pp-muted">Loading…</div> : !shown.length ? (
        <div className="pp-sm pp-muted">No matching medicines in stock right now.</div>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: ".85rem" }}>
            <thead>
              <tr style={{ borderBottom: "1px solid var(--border)", textAlign: "left" }}>
                <th style={{ padding: "8px 10px" }}>Medicine</th>
                <th style={{ padding: "8px 10px" }}>Location</th>
                <th style={{ padding: "8px 10px" }}>Status</th>
                <th style={{ padding: "8px 10px", textAlign: "right" }}>Price</th>
              </tr>
            </thead>
            <tbody>
              {shown.slice(0, 10).map((it) => (
                <tr key={it.id} style={{ borderBottom: "1px solid var(--border)" }}>
                  <td style={{ padding: "8px 10px", fontWeight: 700 }}>
                    {it.name}
                    {it.prescribed && <span className="pp-pill pp-sage" style={{ marginLeft: 6 }}>Prescribed</span>}
                  </td>
                  <td style={{ padding: "8px 10px" }} className="pp-xs pp-muted">
                    {it.locations.length ? it.locations.join(", ") : it.facility}
                  </td>
                  <td style={{ padding: "8px 10px" }}>
                    <span className={`pp-pill ${it.availability === "Low stock" ? "pp-amber" : "pp-grey"}`}>{it.availability}</span>
                  </td>
                  <td style={{ padding: "8px 10px", textAlign: "right", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
                    {it.unit_price !== null ? `₹${it.unit_price.toFixed(2)} / ${it.unit}` : "Price at counter"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {shown.length > 10 && (
            <div className="pp-xs pp-muted" style={{ marginTop: 6 }}>
              Showing first 10 of {shown.length} medicines. Use search above to find a specific drug.
            </div>
          )}
        </div>
      )}
    </section>
  );
}

type ImmunisationData = {
  patient: { id: string; name: string; uhid: string };
  given: { id: string; vaccine: string; status: string; date: string; facility: string; by: string; note: string }[];
  schedule: { id: string; vaccine: string; forecast_status: string; dose_number: string; series: string; due_date: string | null; overdue_date: string | null; description: string }[];
  qr_payload: string;
};

/** Immunisation schedule (due/overdue doses), given vaccines, and printable card with QR (MOB-PAT/33). */
export function ImmunisationCard({ patientId }: { patientId: string }) {
  const [data, setData] = useState<ImmunisationData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    portalApi<ImmunisationData>(`/api/care_quota/portal/immunisations/?patient=${patientId}`)
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : "Could not load immunisation record."));
  }, [patientId]);

  if (!data && !error) return null;

  const printCard = () => {
    if (!data) return;
    const rows = data.given.map((g) => `<tr><td>${esc(g.vaccine)}</td><td>${dmy(g.date)}</td><td>${esc(g.facility)}</td></tr>`).join("");
    const dueRows = data.schedule.map((s) => `<tr><td>${esc(s.vaccine)}</td><td>${s.due_date ? dmy(s.due_date) : "—"}</td><td>${esc(s.forecast_status)}</td></tr>`).join("");
    printNode(
      `Immunisation Card - ${data.patient.name}`,
      `<h1>AIIMS-CARE Immunisation Card</h1>
       <div class="m">${esc(data.patient.name)}${data.patient.uhid ? ` · UHID: ${esc(data.patient.uhid)}` : ""}</div>
       <h2>Vaccines Given (${data.given.length})</h2>
       ${data.given.length ? `<table border="1" cellspacing="0" cellpadding="6" style="border-collapse:collapse;width:100%"><tr><th>Vaccine</th><th>Date</th><th>Facility</th></tr>${rows}</table>` : "<p>None recorded yet.</p>"}
       <h2>Due / Upcoming Schedule (${data.schedule.length})</h2>
       ${data.schedule.length ? `<table border="1" cellspacing="0" cellpadding="6" style="border-collapse:collapse;width:100%"><tr><th>Vaccine</th><th>Due Date</th><th>Status</th></tr>${dueRows}</table>` : "<p>No pending doses.</p>"}`
    );
  };

  return (
    <section className="pp-card pp-stack">
      <div className="pp-between" style={{ alignItems: "center" }}>
        <div>
          <h3 className="pp-h3"><ShieldCheck size={16} style={{ color: "var(--teal)" }} /> Immunisation schedule & card</h3>
          <p className="pp-xs pp-muted" style={{ margin: "2px 0 0" }}>
            Vaccines received, upcoming due doses, and a scannable QR verification card.
          </p>
        </div>
        {data && (
          <button type="button" className="pp-btn" onClick={printCard}>
            <Printer size={14} /> Print / save card
          </button>
        )}
      </div>
      {error && <div className="pp-xs" style={{ color: "var(--amber)" }}>{error}</div>}
      {data && (
        <>
          <div className="pp-row" style={{ gap: 16, alignItems: "center", background: "#fff", padding: 12, borderRadius: 12, border: "1px solid var(--border, #e2e8f0)" }}>
            <QRCodeSVG value={data.qr_payload} size={96} />
            <div className="pp-stack-s">
              <div className="pp-sm" style={{ fontWeight: 700 }}>{data.patient.name}</div>
              {data.patient.uhid && <div className="pp-xs pp-muted">UHID: {data.patient.uhid}</div>}
              <div className="pp-xs pp-muted">
                {data.given.length} dose(s) given · {data.schedule.length} upcoming/due
              </div>
            </div>
          </div>

          {data.schedule.length > 0 && (
            <div className="pp-stack-s">
              <div className="pp-label pp-muted">Due / upcoming doses</div>
              {data.schedule.map((s) => (
                <div key={s.id} className="pp-card-s pp-between" style={{ alignItems: "center" }}>
                  <div>
                    <div className="pp-sm" style={{ fontWeight: 700 }}>{s.vaccine}{s.dose_number ? ` (Dose ${s.dose_number})` : ""}</div>
                    <div className="pp-xs pp-muted">
                      {s.due_date ? `Due: ${dmy(s.due_date)}` : "Schedule pending"}
                      {s.series ? ` · ${s.series}` : ""}
                    </div>
                  </div>
                  <span className={`pp-pill ${s.forecast_status === "overdue" ? "pp-rose" : "pp-amber"}`}>{s.forecast_status}</span>
                </div>
              ))}
            </div>
          )}

          {data.given.length > 0 ? (
            <div className="pp-stack-s">
              <div className="pp-label pp-muted">Vaccines given</div>
              {data.given.map((g) => (
                <div key={g.id} className="pp-card-s pp-between" style={{ alignItems: "center" }}>
                  <div>
                    <div className="pp-sm" style={{ fontWeight: 700 }}>{g.vaccine}</div>
                    <div className="pp-xs pp-muted">{dmy(g.date)} · {g.facility}{g.by ? ` · ${g.by}` : ""}</div>
                  </div>
                  <span className="pp-pill pp-sage">{g.status}</span>
                </div>
              ))}
            </div>
          ) : <div className="pp-xs pp-muted">No vaccines recorded yet.</div>}
        </>
      )}
    </section>
  );
}

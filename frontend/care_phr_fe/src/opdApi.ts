// Shared helpers for the OPD flow screens (My OPD, patient portal, admission request).

declare global {
  interface Window { CARE_API_URL?: string }
}

const base = () => (window.CARE_API_URL ?? "").replace(/\/$/, "");

function staffToken() {
  return localStorage.getItem("care_access_token") ?? "";
}

function patientToken() {
  try {
    return JSON.parse(localStorage.getItem("care_patient_token") || "{}").token ?? "";
  } catch {
    return "";
  }
}

export function clearPortalSession() {
  localStorage.removeItem("care_patient_token");
  sessionStorage.removeItem("care_portal_session_id");
}

async function call<T>(path: string, token: string, init?: RequestInit, isPortal = false): Promise<T> {
  const res = await fetch(`${base()}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...(init?.headers ?? {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && isPortal) {
      clearPortalSession();
    }
    const msg = body?.detail ?? (Array.isArray(body) ? body[0] : null) ?? body?.non_field_errors?.[0] ?? `Error ${res.status}`;
    throw new Error(typeof msg === "string" ? msg : JSON.stringify(msg));
  }
  return body as T;
}

export const staffApi = <T>(path: string, init?: RequestInit) => call<T>(path, staffToken(), init);

/** Download a file (PDF, JSON export) with the sign-in token and open or save it. */
async function download(path: string, token: string, filename: string, open: boolean) {
  const res = await fetch(`${base()}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body?.detail ?? `Error ${res.status}`);
  }
  const url = URL.createObjectURL(await res.blob());
  if (open) window.open(url, "_blank", "noopener");
  else {
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
  }
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
export const portalDownload = (path: string, filename: string, open = false) => download(path, patientToken(), filename, open);
export const staffDownload = (path: string, filename: string, open = false) => download(path, staffToken(), filename, open);
export const portalApi = <T>(path: string, init?: RequestInit) =>
  call<T>(path, patientToken(), init, true);

/** Patient portal: a multipart form (file uploads); the browser sets the multipart Content-Type itself. */
export async function portalUpload<T>(path: string, form: FormData, method = "POST"): Promise<T> {
  const res = await fetch(`${base()}${path}`, {
    method, body: form, headers: { Authorization: `Bearer ${patientToken()}` },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = body?.detail ?? (Array.isArray(body) ? body[0] : null) ?? `Error ${res.status}`;
    throw new Error(typeof msg === "string" ? msg : JSON.stringify(msg));
  }
  return body as T;
}

export const hhmm = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata" });
export const dmy = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
export const istToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

export type PatientLite = { id: string; name: string; gender: string; age: number | null };
export type Order = {
  id: string; title: string; status: string; category: string; priority: string; ordered: string;
  where: string; ordered_by: string | null; instructions: string;
};
export type TokenRow = {
  id: string; label: string; status: string; category: string; note: string; date: string; queue: string;
  doctor: string; now_serving: string | null; ahead: number; patient: PatientLite | null; arrived: string;
  booking: string | null; slot_start: string | null; visit: string | null; orders?: Order[];
  queue_board?: QueueBoard;
  /** estimated wait (queue_extra.estimate); arrival: joined the queue from home */
  wait?: { minutes: number; at: string; basis: "today" | "usual"; per_patient: number } | null;
  arrival?: { remote: true; joined: string; arrived: string | null; how: string } | null;
  /** help the patient needs, and priority (assist_waitlist.py) */
  assist?: string[];
  stage?: "with_resident" | "ready" | "with_doctor" | "verified" | null; resident?: string | null; resident_level?: string;
};
/** A doctor's queue as the patient portal shows it: token numbers only. */
export type QueueBoard = {
  serving: string[]; waiting: { label: string; you: boolean; review: boolean }[];
  waiting_total: number; position: number | null; seen: number;
};
export type Visit = {
  id: string; status: string; class: string; started: string; patient: PatientLite;
  orders?: Order[]; admission?: string | null; review_of?: string | null;
};
export type AdmissionRequest = { reason: string; ward: string; expected_date: string; notes: string; priority: string;
  requested_by?: string; requested_at?: string };

export const btn = "rounded border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-gray-100 disabled:opacity-50";
export const primaryBtn = "rounded bg-primary-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-primary-800 disabled:opacity-40";
export const card = "rounded-lg border border-gray-200 bg-white p-4 shadow-sm";
export const input = "mt-1 rounded border border-gray-300 px-2 py-1.5 text-sm";

export const orderStatus: Record<string, string> = {
  draft: "Ordered", active: "To be done", on_hold: "On hold", completed: "Done", revoked: "Cancelled",
  entered_in_error: "Entered in error",
};

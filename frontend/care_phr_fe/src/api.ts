const API_BASE = (import.meta.env.VITE_CARE_API_URL || "").replace(/\/$/, "");

export function getPatientToken(): string {
  try {
    return JSON.parse(localStorage.getItem("care_patient_token") || "{}").token ?? "";
  } catch {
    return "";
  }
}

export function setPatientToken(token: string, phone_number: string) {
  localStorage.setItem("care_patient_token", JSON.stringify({ token, phone_number }));
}

export function clearPatientToken() {
  localStorage.removeItem("care_patient_token");
}

export async function apiCall<T>(path: string, init?: RequestInit, auth = true): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json", ...(init?.headers as Record<string, string> ?? {}) };
  if (auth) {
    const tok = getPatientToken();
    if (tok) headers.Authorization = `Bearer ${tok}`;
  }
  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && auth) clearPatientToken();
    const msg = body?.detail ?? (Array.isArray(body) ? body[0] : null) ?? body?.errors?.[0]?.msg ?? `Error ${res.status}`;
    throw new Error(typeof msg === "string" ? msg : JSON.stringify(msg));
  }
  return body as T;
}

export function dmy(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

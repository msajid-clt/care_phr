import { useEffect, useRef, useState } from "react";

import ct from "./assets/pacs-sample-ct.webp";
import mri from "./assets/pacs-sample-mri.webp";
import xray from "./assets/pacs-sample-xray.webp";

export type Modality = "xray" | "ct" | "mri";

const SAMPLE: Record<Modality, { src: string; label: string }> = {
  xray: { src: xray, label: "X-ray" },
  ct: { src: ct, label: "CT scan" },
  mri: { src: mri, label: "MRI" },
};

export const NOT_INTEGRATED =
  "PACS is not integrated yet. This is a sample picture, not your images. It will be replaced with the PACS image " +
  "viewer once the integration is completed.";

/** Notice shown when a sample picture (or "View images") is clicked while the PACS is not integrated. */
export function PacsNotice({ onClose }: { onClose: () => void }) {
  const ok = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    ok.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(15,23,42,0.55)",
      display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="pacs-notice-title" aria-describedby="pacs-notice-text"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: 420, width: "100%", background: "#fff", borderRadius: 10, padding: 20,
          boxShadow: "0 10px 30px rgba(0,0,0,0.25)" }}>
        <h2 id="pacs-notice-title" className="text-base font-semibold text-gray-900">Image viewer not available yet</h2>
        <p id="pacs-notice-text" className="mt-2 text-sm text-gray-700">{NOT_INTEGRATED}</p>
        <div className="mt-4 text-right">
          <button ref={ok} type="button" onClick={onClose}
            className="rounded bg-primary-700 px-4 py-1.5 text-sm font-medium text-white hover:bg-primary-800">OK</button>
        </div>
      </div>
    </div>
  );
}

/** Sample picture for an X-ray, CT or MRI report while the PACS is not integrated. Clicking it explains that. */
export default function PacsPlaceholder({ modality, width = 220 }: { modality: Modality; width?: number }) {
  const [show, setShow] = useState(false);
  const s = SAMPLE[modality];
  return (
    <>
      <button type="button" onClick={() => setShow(true)} aria-label={`${s.label} images: sample picture, PACS not integrated`}
        className="group block overflow-hidden rounded-md border border-gray-300 bg-black text-left"
        style={{ width, maxWidth: "100%" }}>
        <span style={{ position: "relative", display: "block" }}>
          <img src={s.src} alt="" style={{ display: "block", width: "100%", aspectRatio: "16 / 9", objectFit: "cover" }} />
          <span style={{ position: "absolute", left: 6, top: 6, background: "rgba(180,83,9,0.92)", color: "#fff",
            fontSize: 10, fontWeight: 600, padding: "2px 6px", borderRadius: 4, letterSpacing: 0.3 }}>
            SAMPLE · NOT PATIENT IMAGES
          </span>
        </span>
        <span style={{ display: "block", background: "#111827", color: "#f3f4f6", fontSize: 12, padding: "4px 8px" }}>
          {s.label} images · tap to view
        </span>
      </button>
      {show && <PacsNotice onClose={() => setShow(false)} />}
    </>
  );
}

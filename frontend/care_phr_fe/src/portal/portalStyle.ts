// Patient portal, calm design (aiims_structure/EMR Screen Design/04): low-glare daylight / evening themes.
// Plain CSS scoped under .pp: CARE's stylesheet holds only the utilities CARE's own code uses (the dev build does not
// scan plug-ins), and the evening theme must also restyle the portal's older parts (bills, records, ABHA, message
// preferences...), which use CARE's gray / primary utilities.

export const PORTAL_CSS = `
.pp{--canvas:#F7F8FA;--card:#FFFFFF;--border:#E5E7EB;--ink:#2C2C2C;--muted:#64748B;--subtle:var(--sidebar,#F5F5F5);
 --teal:var(--sidebar-primary,#B54321);--teal-h:var(--primary-900,#8F3419);--teal-ink:var(--primary-800,#B54321);--teal-soft:var(--primary-100,#F9EBE5);--teal-line:var(--primary-300,#ECBBA9);
 --sage:#15803D;--sage-soft:rgba(34,197,94,.12);--amber:#B45309;--amber-soft:rgba(245,158,11,.14);
 --rose:#BE123C;--rose-soft:rgba(244,63,94,.10);--sky:#0369A1;--sky-soft:rgba(14,165,233,.10);
 background:var(--canvas);color:var(--ink);border-radius:20px;padding:0 0 24px;margin:0 -4px 24px;
 font-feature-settings:"tnum" 0;transition:background .2s,color .2s}
.pp-evening{--canvas:#121619;--card:#1C2127;--border:#2A313A;--ink:#E2E8F0;--muted:#94A3B8;--subtle:#262626;
 --teal:var(--primary-700,#C04E2B);--teal-h:var(--primary-600,#CC6340);--teal-ink:var(--primary-300,#ECBBA9);--teal-soft:rgba(215,123,91,.16);--teal-line:rgba(215,123,91,.40);
 --sage:#4ADE80;--sage-soft:rgba(74,222,128,.12);--amber:#FBBF24;--amber-soft:rgba(251,191,36,.12);
 --rose:#FB7185;--rose-soft:rgba(251,113,133,.12);--sky:#7DD3FC;--sky-soft:rgba(125,211,252,.10)}
.pp *{box-sizing:border-box}
.pp-head{position:sticky;top:0;z-index:20;padding:14px 20px 10px;border-bottom:1px solid var(--border);
 background:color-mix(in srgb,var(--canvas) 94%,transparent);backdrop-filter:blur(8px);border-radius:20px 20px 0 0}
.pp-wrap{max-width:68rem;margin:0 auto}
.pp-main{max-width:68rem;margin:0 auto;padding:22px 20px 0;display:flex;flex-direction:column;gap:20px}
.pp-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.pp-between{display:flex;flex-wrap:wrap;align-items:flex-start;justify-content:space-between;gap:12px}
.pp-stack{display:flex;flex-direction:column;gap:12px}
.pp-stack-s{display:flex;flex-direction:column;gap:8px}
.pp-grid2{display:grid;grid-template-columns:1fr;gap:18px}
.pp-grid3{display:grid;grid-template-columns:1fr;gap:16px}
@media(min-width:768px){.pp-grid2{grid-template-columns:1fr 1fr}.pp-grid3{grid-template-columns:repeat(3,1fr)}}
.pp-mark{height:40px;width:40px;border-radius:14px;background:var(--teal);color:#fff;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.pp-brand{font-weight:700;font-size:1rem;letter-spacing:-.01em}
.pp-muted{color:var(--muted)}
.pp-xs{font-size:.75rem;line-height:1.1rem}.pp-sm{font-size:.875rem;line-height:1.35rem}
.pp-h1{font-size:1.3rem;font-weight:700;letter-spacing:-.01em;margin:0}
.pp-h2{font-size:1.1rem;font-weight:700;margin:0}
.pp-h3{font-size:1rem;font-weight:700;margin:0;display:flex;align-items:center;gap:8px}
.pp-label{font-size:.7rem;font-weight:700;text-transform:uppercase;letter-spacing:.06em}
.pp-card{background:var(--card);border:1px solid var(--border);border-radius:18px;padding:20px;color:var(--ink)}
.pp-input{border:1px solid var(--border);border-radius:8px;padding:4px 8px;background:var(--card);color:var(--ink);font:inherit}
.pp-card-s{background:var(--card);border:1px solid var(--border);border-radius:16px;padding:14px 16px;color:var(--ink)}
.pp-subtle{background:var(--subtle);border-radius:12px;padding:12px 14px}
.pp-click{cursor:pointer;transition:border-color .15s,box-shadow .15s}
.pp-click:hover{border-color:var(--teal-line)}
.pp-click:focus-visible,.pp button:focus-visible{outline:2px solid var(--teal);outline-offset:2px}
.pp-pill{display:inline-flex;align-items:center;gap:4px;padding:2px 10px;border-radius:999px;font-size:.72rem;font-weight:700;white-space:nowrap}
.pp-teal{background:var(--teal-soft);color:var(--teal-ink)}
.pp-sage{background:var(--sage-soft);color:var(--sage)}
.pp-amber{background:var(--amber-soft);color:var(--amber)}
.pp-rose{background:var(--rose-soft);color:var(--rose)}
.pp-sky{background:var(--sky-soft);color:var(--sky)}
.pp-grey{background:var(--subtle);color:var(--muted)}
.pp-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:9px 16px;border-radius:12px;border:0;
 background:var(--teal);color:#fff;font-weight:700;font-size:.8rem;cursor:pointer}
.pp-btn:hover{background:var(--teal-h)}
.pp-btn:disabled{opacity:.5;cursor:default}
.pp-btn-o{display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:8px 14px;border-radius:12px;
 border:1px solid var(--border);background:var(--card);color:var(--ink);font-weight:600;font-size:.8rem;cursor:pointer}
.pp-btn-o:hover{border-color:var(--teal-line)}
.pp-btn-o:disabled{opacity:.5;cursor:default}
.pp-btn-done{background:var(--sage-soft);color:var(--sage)}
.pp-btn-done:hover{background:var(--sage-soft)}
.pp-link{color:var(--teal-ink);font-weight:700;font-size:.78rem;background:none;border:0;cursor:pointer;padding:0}
.pp-link:hover{text-decoration:underline}
.pp-seg{display:flex;align-items:center;gap:2px;padding:3px;border-radius:12px;border:1px solid var(--border);background:var(--card)}
.pp-seg button{padding:4px 10px;border-radius:9px;font-size:.75rem;font-weight:600;border:0;background:none;color:var(--muted);cursor:pointer}
.pp-seg button[aria-pressed=true]{background:var(--teal);color:#fff}
.pp-tabs{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px;padding-bottom:4px}
.pp-tabs-rows{display:flex;flex-direction:column;gap:8px;margin-top:12px;padding-bottom:4px}
.pp-tabs-row{display:flex;flex-wrap:wrap;gap:8px}
.pp-tab{display:flex;align-items:center;gap:7px;padding:8px 14px;border-radius:12px;font-size:.78rem;font-weight:700;white-space:nowrap;
 border:1px solid transparent;background:var(--subtle);color:var(--ink);cursor:pointer;position:relative;transition:background .15s,color .15s}
.pp-tab:hover{background:var(--sidebar-accent,#ECECEC);color:var(--teal-ink)}
.pp-evening .pp-tab:hover{background:#323232;color:var(--teal-ink)}
.pp-tab[aria-selected=true]{background:var(--teal);color:#fff}
.pp-badge{min-width:18px;height:18px;padding:0 5px;border-radius:999px;background:var(--amber);color:#fff;font-size:.65rem;display:inline-flex;align-items:center;justify-content:center}
.pp-tab[aria-selected=true] .pp-badge{background:#fff;color:var(--teal)}
.pp-check{height:26px;width:26px;border-radius:999px;border:1.5px solid var(--border);display:flex;align-items:center;justify-content:center;flex-shrink:0;color:#fff}
.pp-check-on{background:var(--sage);border-color:var(--sage)}
.pp-evening .pp-check-on{color:#0b1a10}
.pp-medrow{padding:12px;border-radius:14px;border:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;gap:12px;
 cursor:pointer;background:var(--card);width:100%;text-align:left;color:var(--ink)}
.pp-medrow-on{opacity:.72;border-color:color-mix(in srgb,var(--sage) 35%,transparent);background:var(--sage-soft)}
.pp-gauge{position:relative;height:10px;border-radius:999px;background:var(--subtle);border:1px solid var(--border)}
.pp-zone{position:absolute;top:0;bottom:0;border-radius:999px;background:color-mix(in srgb,var(--sage) 35%,transparent)}
.pp-dot{position:absolute;top:50%;width:18px;height:18px;border-radius:999px;transform:translate(-50%,-50%);border:3px solid var(--card);
 box-shadow:0 1px 3px rgba(0,0,0,.25)}
.pp-glossary{background:var(--primary-900,#8F3419);color:#fff;border-radius:18px;padding:16px;display:flex;justify-content:space-between;gap:16px}
.pp-term{color:inherit;text-decoration:underline dotted;text-underline-offset:3px;text-decoration-color:var(--teal);background:none;border:0;
 padding:0;font:inherit;cursor:help}
.pp-term:hover{color:var(--teal-ink)}
.pp-overlay{position:fixed;inset:0;z-index:60;background:rgba(0,0,0,.45);backdrop-filter:blur(2px);display:flex}
.pp-drawer{margin-left:auto;height:100%;width:min(520px,100%);background:var(--card);color:var(--ink);overflow-y:auto;padding:22px;
 display:flex;flex-direction:column;gap:16px;box-shadow:-12px 0 32px rgba(0,0,0,.2)}
.pp-modal{margin:auto;width:min(620px,calc(100% - 24px));max-height:calc(100% - 24px);overflow-y:auto;background:var(--card);color:var(--ink);
 border-radius:20px;padding:22px;display:flex;flex-direction:column;gap:14px}
.pp-iconbtn{padding:6px;border-radius:10px;border:1px solid var(--border);background:var(--card);color:var(--ink);cursor:pointer;display:flex}
.pp-filter{padding:6px 12px;border-radius:999px;border:1px solid var(--border);background:var(--card);color:var(--muted);font-size:.75rem;font-weight:600;cursor:pointer}
.pp-filter[aria-pressed=true]{background:var(--teal);border-color:var(--teal);color:#fff}
.pp-strike{text-decoration:line-through;text-decoration-color:var(--muted)}
.pp-switch{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 14px;border-radius:14px;border:1px solid var(--border);
 cursor:pointer;width:100%;text-align:left;background:var(--card);color:var(--ink)}
.pp-switch-on{border-color:var(--teal-line);background:var(--teal-soft)}
.pp-switch .pp-knob{padding:3px 10px;border-radius:999px;font-size:.68rem;font-weight:800;background:var(--subtle);color:var(--muted)}
.pp-switch-on .pp-knob{background:var(--teal);color:#fff}
.pp-hr{border:0;border-top:1px solid var(--border);margin:4px 0}
.pp-legacy{color:var(--ink)}
.pp-paper{--card:#FFFFFF;--ink:#1E293B;--muted:#64748B;--subtle:#F1F5F9;--border:#E5E7EB;background:#fff;color:#1E293B;border-radius:14px;padding:8px}

/* the portal's older parts inside the new look */
.pp .bg-white{background:var(--card)!important}
.pp .bg-gray-50,.pp .bg-gray-100{background:var(--subtle)!important}
.pp .text-gray-900,.pp .text-gray-800{color:var(--ink)!important}
.pp .text-gray-700,.pp .text-gray-600,.pp .text-gray-500,.pp .text-gray-400{color:var(--muted)!important}
.pp .border-gray-100,.pp .border-gray-200,.pp .border-gray-300{border-color:var(--border)!important}
.pp .divide-gray-100>:not(:first-child),.pp .divide-gray-200>:not(:first-child){border-color:var(--border)!important}
.pp .bg-primary-700,.pp .bg-primary-600{background:var(--teal)!important;border-radius:12px}
.pp .hover\\:bg-primary-800:hover{background:var(--teal-h)!important}
.pp .text-primary-700,.pp .text-primary-800,.pp .text-primary-600{color:var(--teal-ink)!important}
.pp .bg-primary-50,.pp .bg-primary-100{background:var(--teal-soft)!important}
.pp .border-primary-200,.pp .border-primary-300{border-color:var(--teal-line)!important}
.pp .rounded-lg{border-radius:16px}
.pp .rounded-md{border-radius:12px}
.pp .rounded{border-radius:10px}
.pp .shadow-sm{box-shadow:none}
.pp .bg-amber-50{background:var(--amber-soft)!important}.pp .border-amber-200,.pp .border-amber-300{border-color:color-mix(in srgb,var(--amber) 35%,transparent)!important}
.pp .bg-green-50{background:var(--sage-soft)!important}.pp .border-green-200,.pp .border-green-300{border-color:color-mix(in srgb,var(--sage) 35%,transparent)!important}
.pp .bg-sky-50,.pp .bg-blue-50{background:var(--sky-soft)!important}.pp .border-sky-200,.pp .border-blue-200{border-color:color-mix(in srgb,var(--sky) 35%,transparent)!important}
.pp .bg-red-50{background:var(--rose-soft)!important}.pp .border-red-200{border-color:color-mix(in srgb,var(--rose) 35%,transparent)!important}
.pp-evening .text-amber-900,.pp-evening .text-amber-800{color:var(--amber)!important}
.pp-evening .text-green-800,.pp-evening .text-green-700{color:var(--sage)!important}
.pp-evening .text-sky-900,.pp-evening .text-sky-800,.pp-evening .text-blue-800{color:var(--sky)!important}
.pp-evening .text-red-700,.pp-evening .text-red-800{color:var(--rose)!important}
.pp-evening input,.pp-evening select,.pp-evening textarea{background:var(--subtle)!important;color:var(--ink)!important;border-color:var(--border)!important}
.pp-evening option{background:var(--card);color:var(--ink)}
.pp-prep>summary::-webkit-details-marker{display:none}
.pp-prep[open] .pp-prep-chev{transform:rotate(180deg)}
`;

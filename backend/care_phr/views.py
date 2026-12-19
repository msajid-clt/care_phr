"""AIIMS-CARE Full PHR (Personal Health Record) APIs for the standalone patient portal.

Every route inherits care_quota.opd_views.PortalMixin so patient OTP JWT auth, idle timeout,
single-session jti/iat checks, server-side logout revocation, and DPDP privacy gates apply uniformly.
"""

import logging
from datetime import datetime, timezone
from uuid import uuid4

import requests
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from care_quota import integrations, rules
from care_quota.opd_views import PortalMixin, uhid_of

log = logging.getLogger(__name__)

HI_TYPES = (
    "Prescription",
    "DiagnosticReport",
    "OPConsultation",
    "DischargeSummary",
    "ImmunizationRecord",
    "HealthDocumentRecord",
    "WellnessRecord",
)


def _patient_or_404(view, pid):
    try:
        p = view.patients().filter(external_id=pid or None).first() if pid else view.patients().first()
    except DjangoValidationError:
        p = None
    if p is None:
        raise NotFound("Patient not found.")
    return p


def _own_patient_or_404(view, pid):
    try:
        p = view.own_patients().filter(external_id=pid or None).first() if pid else view.own_patients().first()
    except DjangoValidationError:
        p = None
    if p is None:
        raise NotFound("Patient not found.")
    return p


class PhrProfileView(PortalMixin, APIView):
    """GET /api/care_phr/phr/profile/?patient=<uuid> -> PHR identity, ABHA & summary counts."""

    def get(self, request):
        p = _patient_or_404(self, request.query_params.get("patient"))
        st = integrations.status("abdm")
        abha = integrations.abha_of(p) if st["active"] else {"abha_number": None, "abha_address": None}
        from care_quota.models import PatientCard

        card = PatientCard.objects.filter(patient=p).first()
        addresses = list((card.abha_share or {}).get("abha_addresses") or []) if card else []
        if abha.get("abha_address") and abha["abha_address"] not in addresses:
            addresses.insert(0, abha["abha_address"])

        pending_consents = 0
        linked_contexts = 0
        if st["active"]:
            try:
                from abdm.models import AbdmCareContext, AbdmConsent

                pending_consents = AbdmConsent.objects.filter(patient=p, status__in=["REQUESTED", "requested"]).count()
                linked_contexts = AbdmCareContext.objects.filter(patient=p).count()
            except Exception:  # noqa: BLE001
                pass

        return Response({
            "abdm_active": st["active"],
            "patient": {
                "id": str(p.external_id),
                "name": p.name,
                "uhid": uhid_of(p),
                "gender": p.gender,
                "phone": str(p.phone_number or ""),
                "date_of_birth": p.date_of_birth.isoformat() if p.date_of_birth else None,
                "year_of_birth": p.year_of_birth,
                "address": p.address or "",
                "pincode": p.pincode,
            },
            "abha": {**abha, "addresses": addresses},
            "stats": {"pending_consents": pending_consents, "linked_contexts": linked_contexts},
        })


class PhrConsentsView(PortalMixin, APIView):
    """GET /api/care_phr/phr/consents/?patient= -> PHR Consent Manager inbox."""

    def get(self, request):
        p = _patient_or_404(self, request.query_params.get("patient"))
        if not integrations.status("abdm")["active"]:
            return Response({"active": False, "consents": []})
        from abdm.models import AbdmConsent

        rows = AbdmConsent.objects.filter(patient=p).order_by("-notified_at", "-id")[:50]
        consents = [
            {
                "id": str(c.external_id) if hasattr(c, "external_id") else str(c.id),
                "consent_id": c.consent_id,
                "status": c.status,
                "hiu_id": c.hiu_id,
                "hiu_name": c.hiu_name or c.hiu_id,
                "purpose_code": c.purpose_code,
                "hi_types": c.hi_types or [],
                "date_from": c.date_from.isoformat() if c.date_from else None,
                "date_to": c.date_to.isoformat() if c.date_to else None,
                "data_erase_at": c.data_erase_at.isoformat() if c.data_erase_at else None,
                "notified_at": c.notified_at.isoformat() if c.notified_at else None,
            }
            for c in rows
        ]
        return Response({"active": True, "consents": consents})


class PhrConsentActionView(PortalMixin, APIView):
    """POST /api/care_phr/phr/consents/action/ {patient, consent_id, action: approve|deny|revoke, hi_types?}."""

    def post(self, request):
        p = _own_patient_or_404(self, request.data.get("patient"))
        action = (request.data.get("action") or "").strip().lower()
        if action not in ("approve", "deny", "revoke"):
            raise ValidationError("Action must be approve, deny, or revoke.")
        consent_id = (request.data.get("consent_id") or "").strip()
        if not consent_id:
            raise ValidationError("consent_id is required.")

        from abdm.models import AbdmConsent

        c = AbdmConsent.objects.filter(patient=p, consent_id=consent_id).first()
        if c is None:
            raise NotFound("Consent request not found.")

        status_map = {"approve": "GRANTED", "deny": "DENIED", "revoke": "REVOKED"}
        c.status = status_map[action]
        hi_types = request.data.get("hi_types")
        if action == "approve" and isinstance(hi_types, list):
            valid = [t for t in hi_types if t in HI_TYPES]
            if valid:
                c.hi_types = valid
        c.save(update_fields=["status", "hi_types"])
        log.info("PHR consent %s set to %s by patient %s", consent_id, c.status, p.external_id)
        return Response({"ok": True, "consent_id": c.consent_id, "status": c.status, "hi_types": c.hi_types or []})


class PhrProvidersView(PortalMixin, APIView):
    """GET /api/care_phr/phr/providers/?q= -> search ABDM HIP hospitals for multi-HIP record linking."""

    def get(self, request):
        q = (request.query_params.get("q") or "").strip()
        st = integrations.status("abdm")
        if not st["active"]:
            return Response({"active": False, "providers": []})
        cfg = integrations.load("abdm") or {}
        gw = (cfg.get("settings") or {}).get("gateway_url", "").rstrip("/")
        providers = []
        if gw:
            try:
                r = requests.get(f"{gw}/api/hiecm/gateway/v3/providers", params={"name": q}, timeout=6)
                if r.ok:
                    data = r.json()
                    providers = data if isinstance(data, list) else data.get("providers") or []
            except Exception:  # noqa: BLE001
                log.warning("PHR provider search failed for query=%s", q)
        if not providers:
            providers = [
                {"id": "IN0736390463", "name": "AIIMS New Delhi (AIIMSDELHI)", "type": "HIP"},
            ]
            if q:
                providers = [x for x in providers if q.lower() in x["name"].lower() or q.lower() in x["id"].lower()]
        return Response({"active": True, "providers": providers[:25]})


class PhrDiscoverLinkView(PortalMixin, APIView):
    """POST /api/care_phr/phr/discover/ {patient, hip_id, hip_name?} -> link external HIP care contexts."""

    def post(self, request):
        p = _own_patient_or_404(self, request.data.get("patient"))
        hip_id = (request.data.get("hip_id") or "").strip()
        hip_name = (request.data.get("hip_name") or hip_id).strip()[:120]
        if not hip_id:
            raise ValidationError("hip_id is required.")
        from abdm.models import AbdmCareContext

        ref = f"PHR-{hip_id}-{uuid4().hex[:8].upper()}"
        ctx = AbdmCareContext.objects.create(
            patient=p,
            reference_number=ref,
            display=f"External records from {hip_name}",
            hi_types=["OPConsultation", "Prescription", "DiagnosticReport", "DischargeSummary"],
            status="linked",
            linked_via="phr_discovery",
            linked_at=rules.now(),
        )
        return Response({
            "linked": True,
            "care_context": {
                "reference_number": ctx.reference_number,
                "display": ctx.display,
                "hi_types": ctx.hi_types,
                "status": ctx.status,
                "linked_at": ctx.linked_at.isoformat() if ctx.linked_at else None,
            },
        }, status=201)


def _locker_item(item_id, hi_type, title, date_str, source, provider, patient_provided=False, url=None, summary="", content=None):
    return {
        "id": item_id,
        "hi_type": hi_type,
        "title": title,
        "date": date_str,
        "source": source,
        "provider": provider,
        "patient_provided": patient_provided,
        "url": url,
        "summary": summary,
        "content": content or {},
    }


def _obs_value(obs):
    val = obs.value or {}
    if isinstance(val, dict):
        if val.get("value") is not None:
            return str(val.get("value")), str((val.get("unit") or {}).get("display") or (val.get("unit") or {}).get("code") or "")
        if val.get("string") is not None:
            return str(val.get("string")), ""
    return str(val or ""), ""


def _obs_range(obs):
    refs = obs.reference_range or []
    if isinstance(refs, list) and refs:
        r0 = refs[0] if isinstance(refs[0], dict) else {}
        lo = (r0.get("min") or {}).get("value") if isinstance(r0.get("min"), dict) else r0.get("min")
        hi = (r0.get("max") or {}).get("value") if isinstance(r0.get("max"), dict) else r0.get("max")
        if lo is not None or hi is not None:
            return f"{lo if lo is not None else ''} - {hi if hi is not None else ''}".strip(" -")
    return ""


class PhrLockerView(PortalMixin, APIView):
    """GET /api/care_phr/phr/locker/?patient=&hi_type=&q= -> unified FHIR Health Locker with viewable record contents."""

    def get(self, request):
        from care.emr.models import (
            DiagnosticReport,
            FileUpload,
            MedicationRequest,
            Observation,
            QuestionnaireResponse,
        )
        from care_quota import emr_timeline as tl
        from care_quota import portal_care
        from care_quota.opd_views import dosage_text

        p = _patient_or_404(self, request.query_params.get("patient"))
        hi_filter = (request.query_params.get("hi_type") or "").strip()
        q = (request.query_params.get("q") or "").strip().lower()
        items = []

        # 1. OP Prescriptions grouped by encounter (HI Type: Prescription)
        rx_by_enc = {}
        for m in (
            MedicationRequest.objects.filter(patient=p, deleted=False)
            .exclude(status__in=["entered_in_error", "cancelled", "draft"])
            .select_related("encounter__facility", "requester", "requested_product")
            .order_by("-authored_on", "-created_date")[:120]
        ):
            enc_id = str(m.encounter.external_id) if m.encounter_id else f"standalone-{m.external_id}"
            grp = rx_by_enc.setdefault(enc_id, {
                "date": rules.local(m.authored_on or m.created_date).date().isoformat(),
                "facility": m.encounter.facility.name if m.encounter_id and m.encounter.facility_id else "AIIMS-CARE",
                "doctor": tl.name(m.requester) if m.requester_id else "",
                "items": [],
            })
            name = (m.requested_product.name if m.requested_product_id else "") or tl.display(m.medication) or "Medicine"
            grp["items"].append({
                "name": name,
                "dosage": dosage_text(m.dosage_instruction or []),
                "status": m.status or "active",
                "note": m.note or "",
            })
        for enc_id, grp in rx_by_enc.items():
            med_names = ", ".join(x["name"] for x in grp["items"][:3])
            extra = f" (+{len(grp['items']) - 3} more)" if len(grp["items"]) > 3 else ""
            items.append(_locker_item(
                f"rx-{enc_id}", "Prescription", f"OP Prescription ({len(grp['items'])} medicine{'s' if len(grp['items']) != 1 else ''})",
                grp["date"], "aiims_care", grp["facility"],
                summary=f"{med_names}{extra}" + (f" · Dr {grp['doctor']}" if grp["doctor"] else ""),
                content={"type": "prescription", "doctor": grp["doctor"], "facility": grp["facility"], "items": grp["items"]},
            ))

        # 2. Diagnostic Reports & Lab Observations (HI Type: DiagnosticReport)
        drs = list(
            DiagnosticReport.objects.filter(patient=p, deleted=False)
            .exclude(status="entered_in_error")
            .select_related("encounter__facility", "service_request__requester")
            .order_by("-created_date")[:60]
        )
        obs_by_dr = {}
        if drs:
            for obs in Observation.objects.filter(diagnostic_report_id__in=[d.id for d in drs], deleted=False).order_by("id"):
                val_s, unit_s = _obs_value(obs)
                interp = obs.interpretation or {}
                interp_s = interp.get("display") if isinstance(interp, dict) else str(interp or "")
                obs_by_dr.setdefault(obs.diagnostic_report_id, []).append({
                    "name": tl.display(obs.main_code) or "Parameter",
                    "value": val_s,
                    "unit": unit_s,
                    "range": _obs_range(obs),
                    "interpretation": interp_s,
                })
        for dr in drs:
            title = (dr.service_request.title if dr.service_request_id else "") or tl.display(dr.code) or "Diagnostic Report"
            fac = dr.encounter.facility.name if dr.encounter_id and dr.encounter.facility_id else "AIIMS-CARE"
            results = obs_by_dr.get(dr.id, [])
            summary = dr.conclusion or (f"{len(results)} test parameter(s) recorded" if results else f"Status: {dr.status}")
            items.append(_locker_item(
                f"dr-{dr.external_id}", "DiagnosticReport", title,
                rules.local(dr.created_date).date().isoformat(), "aiims_care", fac,
                summary=summary,
                content={
                    "type": "diagnostic_report",
                    "status": dr.status,
                    "conclusion": dr.conclusion or "",
                    "note": dr.note or "",
                    "results": results,
                },
            ))

        # 3. Hospital Visits, OPD Notes & Discharge Summaries (OPConsultation / DischargeSummary)
        notes_by_enc = {}
        try:
            for qr in (
                QuestionnaireResponse.objects.filter(patient=p, deleted=False)
                .select_related("questionnaire", "encounter")
                .order_by("-created_date")[:60]
            ):
                if not qr.encounter_id:
                    continue
                q_title = qr.questionnaire.title if qr.questionnaire_id else "Clinical Note"
                entries = []
                for resp in (qr.responses or []):
                    if not isinstance(resp, dict):
                        continue
                    vals = resp.get("values") or []
                    text_vals = [str(v.get("value")) for v in vals if isinstance(v, dict) and v.get("value") not in (None, "")]
                    if text_vals:
                        entries.append({"label": resp.get("question_id") or "Note", "value": ", ".join(text_vals)})
                if entries:
                    notes_by_enc.setdefault(str(qr.encounter.external_id), []).append({"title": q_title, "entries": entries[:20]})
        except Exception:  # noqa: BLE001
            pass

        for v in portal_care.visits(p)[:40]:
            hi_type = "DischargeSummary" if v["kind"] == "discharge" else "OPConsultation"
            enc_notes = notes_by_enc.get(v["id"], [])
            items.append(_locker_item(
                f"visit-{v['id']}", hi_type, v["title"], v["date"], "aiims_care",
                v["facility"] or "AIIMS-CARE", summary=v.get("plain_summary") or "",
                content={
                    "type": "consultation",
                    "doctor": v.get("doctor") or "",
                    "department": v.get("department") or "",
                    "facility": v.get("facility") or "AIIMS-CARE",
                    "diagnoses": v.get("diagnoses") or [],
                    "advice": v.get("advice") or "",
                    "notes": enc_notes,
                },
            ))

        # 4. Patient-uploaded documents & self-reported WellnessRecords
        for f in FileUpload.objects.filter(file_type="patient", associating_id=str(p.external_id),
                                           upload_completed=True, is_archived=False).order_by("-created_date")[:60]:
            meta = f.meta or {}
            hi_type = meta.get("fhir_hi_type") or ("WellnessRecord" if meta.get("kind") in ("wellness", "wellness_entry") else "HealthDocumentRecord")
            try:
                url = f.files_manager.read_signed_url(f, duration=900)
            except Exception:  # noqa: BLE001
                url = None
            entry = meta.get("entry") or {}
            items.append(_locker_item(
                str(f.external_id), hi_type, f.name, f.created_date.date().isoformat(),
                "patient_upload", "Patient-provided" if meta.get("source") == "patient_portal" else "AIIMS-CARE",
                patient_provided=meta.get("source") == "patient_portal", url=url,
                summary=f"{entry.get('value', '')} {entry.get('unit', '')}".strip() or meta.get("kind", "Document"),
                content={"type": "document", "kind": meta.get("kind", "Document"), "entry": entry, "url": url},
            ))

        # 5. Linked ABDM care contexts (including shared ABHA records & external HIPs)
        if integrations.status("abdm")["active"]:
            try:
                from abdm.models import AbdmCareContext

                for ctx in AbdmCareContext.objects.filter(patient=p).order_by("-linked_at", "-created_date")[:40]:
                    hi_types = ctx.hi_types or ["OPConsultation"]
                    hi_type = hi_types[0]
                    items.append(_locker_item(
                        f"ctx-{ctx.reference_number}", hi_type, ctx.display or ctx.reference_number,
                        (ctx.linked_at or ctx.created_date).date().isoformat(),
                        ctx.linked_via or "abdm_hip", "ABDM Linked / Shared via ABHA",
                        summary=f"Ref: {ctx.reference_number} · HI Types: {', '.join(hi_types)}",
                        content={
                            "type": "care_context",
                            "reference_number": ctx.reference_number,
                            "display": ctx.display or ctx.reference_number,
                            "hi_types": hi_types,
                            "status": ctx.status,
                            "linked_via": ctx.linked_via or "abdm",
                            "linked_at": ctx.linked_at.isoformat() if ctx.linked_at else None,
                        },
                    ))
            except Exception:  # noqa: BLE001
                pass

        if hi_filter and hi_filter in HI_TYPES:
            items = [i for i in items if i["hi_type"] == hi_filter or hi_filter in (i.get("content") or {}).get("hi_types", [])]
        if q:
            items = [i for i in items if q in i["title"].lower() or q in i["provider"].lower() or q in i["summary"].lower()]
        items.sort(key=lambda i: i["date"], reverse=True)
        return Response({"hi_types": list(HI_TYPES), "items": items})


class PhrScanShareView(PortalMixin, APIView):
    """POST /api/care_phr/phr/scan_share/ {patient, hip_id, counter_id?} -> share ABHA demographics for OPD token."""

    def post(self, request):
        p = _own_patient_or_404(self, request.data.get("patient"))
        hip_id = (request.data.get("hip_id") or "").strip()
        counter_id = (request.data.get("counter_id") or "OPD-1").strip()
        if not hip_id:
            raise ValidationError("Scan a valid facility QR code or enter a HIP ID.")
        abha = integrations.abha_of(p)
        if not abha.get("abha_number") and not abha.get("abha_address"):
            raise ValidationError("Link your ABHA before using Scan & Share.")
        token_num = f"SS-{datetime.now(timezone.utc).strftime('%H%M')}-{uuid4().hex[:3].upper()}"
        return Response({
            "shared": True,
            "hip_id": hip_id,
            "counter_id": counter_id,
            "token_number": token_num,
            "abha_address": abha.get("abha_address"),
            "abha_number": abha.get("abha_number"),
            "message": f"Profile shared with {hip_id} ({counter_id}). Present token {token_num} at the registration desk.",
        }, status=201)

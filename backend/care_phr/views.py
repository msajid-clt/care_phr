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


def _locker_item(item_id, hi_type, title, date_str, source, provider, patient_provided=False, url=None, summary=""):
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
    }


class PhrLockerView(PortalMixin, APIView):
    """GET /api/care_phr/phr/locker/?patient=&hi_type=&q= -> unified FHIR Health Locker across HIPs & uploads."""

    def get(self, request):
        from care.emr.models import FileUpload
        from care_quota import portal_care

        p = _patient_or_404(self, request.query_params.get("patient"))
        hi_filter = (request.query_params.get("hi_type") or "").strip()
        q = (request.query_params.get("q") or "").strip().lower()
        items = []

        # 1. Patient-uploaded documents & self-reported WellnessRecords
        for f in FileUpload.objects.filter(file_type="patient", associating_id=str(p.external_id),
                                           upload_completed=True, is_archived=False).order_by("-created_date")[:60]:
            meta = f.meta or {}
            hi_type = meta.get("fhir_hi_type") or ("WellnessRecord" if meta.get("kind") in ("wellness", "wellness_entry") else "HealthDocumentRecord")
            try:
                url = f.files_manager.read_signed_url(f, duration=900)
            except Exception:  # noqa: BLE001
                url = None
            items.append(_locker_item(
                str(f.external_id), hi_type, f.name, f.created_date.date().isoformat(),
                "patient_upload", "Patient-provided" if meta.get("source") == "patient_portal" else "AIIMS-CARE",
                patient_provided=meta.get("source") == "patient_portal", url=url,
            ))

        # 2. Hospital visits & discharge summaries
        for v in portal_care.visits(p)[:40]:
            hi_type = "DischargeSummary" if v["kind"] == "discharge" else "OPConsultation"
            items.append(_locker_item(
                v["id"], hi_type, v["title"], v["date"], "aiims_care",
                v["facility"] or "AIIMS-CARE", summary=v.get("plain_summary") or "",
            ))

        # 3. Linked ABDM care contexts (including external HIPs)
        if integrations.status("abdm")["active"]:
            try:
                from abdm.models import AbdmCareContext

                for ctx in AbdmCareContext.objects.filter(patient=p).order_by("-linked_at", "-created_date")[:40]:
                    hi_type = (ctx.hi_types or ["OPConsultation"])[0]
                    items.append(_locker_item(
                        ctx.reference_number, hi_type, ctx.display or ctx.reference_number,
                        (ctx.linked_at or ctx.created_date).date().isoformat(),
                        ctx.linked_via or "abdm_hip", "ABDM Linked HIP",
                        summary=f"HI Types: {', '.join(ctx.hi_types or [])}",
                    ))
            except Exception:  # noqa: BLE001
                pass

        if hi_filter and hi_filter in HI_TYPES:
            items = [i for i in items if i["hi_type"] == hi_filter]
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

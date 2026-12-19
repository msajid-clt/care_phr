"""Unit tests for care_phr backend PHR views."""

from unittest import TestCase

from care_phr import views
from care_quota.opd_views import PortalMixin


class CarePhrViewTests(TestCase):
    def test_all_phr_views_use_portal_mixin(self):
        for cls in (
            views.PhrProfileView,
            views.PhrConsentsView,
            views.PhrConsentActionView,
            views.PhrProvidersView,
            views.PhrDiscoverLinkView,
            views.PhrLockerView,
            views.PhrScanShareView,
        ):
            self.assertTrue(issubclass(cls, PortalMixin), f"{cls.__name__} must inherit PortalMixin")

    def test_locker_item_format(self):
        item = views._locker_item(
            "id-1", "WellnessRecord", "BP Reading", "2026-12-19",
            "patient_upload", "Patient-provided", patient_provided=True, summary="120/80 mmHg",
        )
        self.assertEqual(item["hi_type"], "WellnessRecord")
        self.assertTrue(item["patient_provided"])
        self.assertEqual(item["summary"], "120/80 mmHg")

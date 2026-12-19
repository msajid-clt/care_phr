from django.urls import path

from care_phr import views

urlpatterns = [
    path("phr/profile/", views.PhrProfileView.as_view(), name="care-phr-profile"),
    path("phr/consents/", views.PhrConsentsView.as_view(), name="care-phr-consents"),
    path("phr/consents/action/", views.PhrConsentActionView.as_view(), name="care-phr-consent-action"),
    path("phr/providers/", views.PhrProvidersView.as_view(), name="care-phr-providers"),
    path("phr/discover/", views.PhrDiscoverLinkView.as_view(), name="care-phr-discover"),
    path("phr/locker/", views.PhrLockerView.as_view(), name="care-phr-locker"),
    path("phr/scan_share/", views.PhrScanShareView.as_view(), name="care-phr-scan-share"),
]

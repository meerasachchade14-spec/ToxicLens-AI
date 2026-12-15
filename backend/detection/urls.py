from django.urls import path

from . import views

urlpatterns = [
    path("preprocess/", views.preprocess_view, name="detection-preprocess"),
    path("analyze/", views.analyze_view, name="detection-analyze"),
    path("ocr/", views.ocr_extract_view, name="detection-ocr"),
    path("history/", views.history_view, name="detection-history"),
    path("history/<str:record_id>/", views.history_detail_view, name="detection-history-detail"),
    path("reports/", views.reports_view, name="detection-reports"),
    path("reports/pdf/", views.reports_pdf_view, name="detection-reports-pdf"),
    path("status/", views.pipeline_status, name="detection-status"),
]

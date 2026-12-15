from django.urls import path

from . import views

urlpatterns = [
    path("preprocess/", views.preprocess_view, name="detection-preprocess"),
    path("analyze/", views.analyze_view, name="detection-analyze"),
    path("ocr/", views.ocr_extract_view, name="detection-ocr"),
    path("status/", views.pipeline_status, name="detection-status"),
]

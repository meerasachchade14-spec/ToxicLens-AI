
from django.urls import path, include

urlpatterns = [
    path("api/auth/", include("authentication.urls")),
    path("api/admin/", include("admin_panel.urls")),
    path("api/detection/", include("detection.urls")),
]

from django.urls import path

from . import views

urlpatterns = [
    path("verify/", views.verify_admin, name="admin-verify"),
    path("dashboard/", views.admin_dashboard, name="admin-dashboard"),
    path("users/", views.admin_users, name="admin-users"),
    path(
        "users/<str:user_id>/role/",
        views.update_user_role,
        name="admin-update-user-role",
    ),
]

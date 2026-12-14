from django.urls import path

from . import views

urlpatterns = [
    path("login/", views.admin_login, name="admin-login"),
    path(
        "forgot-password/",
        views.admin_forgot_password,
        name="admin-forgot-password",
    ),
    path(
        "verify-reset-otp/",
        views.admin_verify_reset_otp,
        name="admin-verify-reset-otp",
    ),
    path(
        "reset-password/",
        views.admin_reset_password,
        name="admin-reset-password",
    ),
    path("verify/", views.verify_admin, name="admin-verify"),
    path("dashboard/", views.admin_dashboard, name="admin-dashboard"),
    path("users/", views.admin_users, name="admin-users"),
    path(
        "users/<str:user_id>/",
        views.admin_user_detail,
        name="admin-user-detail",
    ),
    path(
        "users/<str:user_id>/role/",
        views.update_user_role,
        name="admin-update-user-role",
    ),
    path(
        "users/<str:user_id>/status/",
        views.update_user_status,
        name="admin-update-user-status",
    ),
    path("reports/", views.admin_reports, name="admin-reports"),
]
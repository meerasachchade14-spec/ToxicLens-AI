from datetime import date, datetime

from bson import ObjectId
from bson.errors import InvalidId
from django.views.decorators.csrf import csrf_exempt

from authentication.mongo import get_admin_audit_logs, get_users
from authentication.utils import (
    AUTHORIZED_ADMIN_EMAIL,
    get_effective_role,
    is_authorized_admin_email,
)
from authentication.validators import normalize_email
from authentication.views import (
    get_authenticated_admin,
    get_client_ip,
    get_request_data,
    record_audit_log,
    response,
    serialize_profile,
)


def _serialize_admin_user_row(user):
    created_at = user.get("created_at")
    if isinstance(created_at, datetime):
        joined_date = created_at.date().isoformat()
    elif isinstance(created_at, date):
        joined_date = created_at.isoformat()
    else:
        joined_date = ""

    return {
        "id": str(user["_id"]),
        "name": user.get("name", ""),
        "email": normalize_email(user.get("email", "")),
        "role": get_effective_role(user),
        "verified": bool(user.get("verified", False)),
        "joinedDate": joined_date,
    }


def _serialize_audit_log(doc):
    ts = doc.get("timestamp")
    if isinstance(ts, datetime):
        timestamp_str = ts.strftime("%Y-%m-%d %H:%M")
    else:
        timestamp_str = str(ts or "")

    return {
        "id": str(doc.get("_id", "")),
        "timestamp": timestamp_str,
        "user": doc.get("user", "system"),
        "action": doc.get("action", ""),
        "ip": doc.get("ip", "unknown"),
        "status": doc.get("status", "Success"),
    }


@csrf_exempt
def verify_admin(request):
    """Verify that the authenticated session belongs to the sole authorized Admin."""
    if request.method != "GET":
        return response("Method not allowed", 405)

    admin_user, auth_error = get_authenticated_admin(request)
    if auth_error:
        return auth_error

    return response(
        "Admin access verified",
        200,
        user=serialize_profile(admin_user),
    )


@csrf_exempt
def admin_dashboard(request):
    """Return Admin Dashboard overview metrics, safe user list, and audit logs."""
    if request.method != "GET":
        return response("Method not allowed", 405)

    admin_user, auth_error = get_authenticated_admin(request)
    if auth_error:
        return auth_error

    all_users = list(
        get_users().find(
            {},
            {
                "_id": 1,
                "name": 1,
                "email": 1,
                "role": 1,
                "verified": 1,
                "created_at": 1,
            },
        )
    )
    serialized_users = [_serialize_admin_user_row(u) for u in all_users]

    total_users = len(serialized_users)
    verified_users = sum(1 for u in serialized_users if u["verified"])
    admin_count = sum(1 for u in serialized_users if u["role"] == "admin")
    moderator_count = sum(1 for u in serialized_users if u["role"] == "moderator")
    standard_count = sum(1 for u in serialized_users if u["role"] == "user")

    recent_logs = [
        _serialize_audit_log(doc)
        for doc in get_admin_audit_logs().find().sort("timestamp", -1).limit(25)
    ]

    return response(
        "Admin dashboard data fetched successfully",
        200,
        user=serialize_profile(admin_user),
        stats={
            "totalUsers": total_users,
            "verifiedUsers": verified_users,
            "adminCount": admin_count,
            "moderatorUsers": moderator_count,
            "standardUsers": standard_count,
        },
        users=serialized_users,
        auditLogs=recent_logs,
    )


@csrf_exempt
def admin_users(request):
    """List registered users without exposing sensitive credential fields."""
    if request.method != "GET":
        return response("Method not allowed", 405)

    _, auth_error = get_authenticated_admin(request)
    if auth_error:
        return auth_error

    users = [
        _serialize_admin_user_row(u)
        for u in get_users().find(
            {},
            {
                "_id": 1,
                "name": 1,
                "email": 1,
                "role": 1,
                "verified": 1,
                "created_at": 1,
            },
        )
    ]

    return response("Users fetched successfully", 200, users=users)


@csrf_exempt
def update_user_role(request, user_id):
    """Allow the authorized admin to toggle non-admin roles between user/moderator."""
    if request.method != "PATCH":
        return response("Method not allowed", 405)

    admin_user, auth_error = get_authenticated_admin(request)
    if auth_error:
        return auth_error

    try:
        target_oid = ObjectId(user_id)
    except InvalidId:
        return response("Invalid user ID", 400)

    data = get_request_data(request)
    if data is None:
        return response("Invalid request data", 400)

    requested_role = str(data.get("role", "")).strip().lower()
    if requested_role == "admin":
        return response(
            f"Only {AUTHORIZED_ADMIN_EMAIL} can have Admin access",
            403,
        )

    if requested_role not in ("user", "moderator"):
        return response("Invalid role. Allowed roles: user, moderator", 400)

    target_user = get_users().find_one({"_id": target_oid})
    if not target_user:
        return response("User account not found", 404)

    target_email = normalize_email(target_user.get("email", ""))
    if (
        str(target_user["_id"]) == str(admin_user["_id"])
        or is_authorized_admin_email(target_email)
    ):
        return response("Authorized admin role cannot be modified", 403)

    get_users().update_one(
        {"_id": target_oid},
        {"$set": {"role": requested_role}},
    )

    updated = get_users().find_one({"_id": target_oid})
    record_audit_log(
        admin_user.get("email", AUTHORIZED_ADMIN_EMAIL),
        f"Updated role for {target_email} to {requested_role}",
        status="Success",
        ip=get_client_ip(request),
    )

    return response(
        "User role updated successfully",
        200,
        user=_serialize_admin_user_row(updated),
    )

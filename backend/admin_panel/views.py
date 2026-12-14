from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
import math

from bson import ObjectId
from bson.errors import InvalidId
from django.conf import settings
from django.views.decorators.csrf import csrf_exempt

from authentication.email_service import send_otp_email
from authentication.mongo import (
    get_admin_audit_logs,
    get_db,
    get_password_resets,
    get_pending_registrations,
    get_users,
)
from authentication.utils import (
    AUTHORIZED_ADMIN_EMAIL,
    check_otp,
    create_jwt,
    generate_otp,
    get_effective_role,
    hash_otp,
    hash_password,
    is_authorized_admin_email,
    is_authorized_admin_user,
    is_expired,
    otp_expiry,
    verify_password,
)
from authentication.validators import (
    is_valid_email,
    normalize_email,
    validate_login_fields,
    validate_password,
)
from authentication.views import (
    get_authenticated_admin,
    get_client_ip,
    get_request_data,
    record_audit_log,
    require_post,
    response,
    serialize_profile,
)

ANALYSIS_COLLECTION_CANDIDATES = (
    "analyses",
    "scans",
    "scan_history",
    "detections",
)


def _to_utc_datetime(value):
    if isinstance(value, datetime):
        if value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc)
    if isinstance(value, date):
        return datetime(
            value.year, value.month, value.day, tzinfo=timezone.utc
        )
    if isinstance(value, str) and value.strip():
        raw = value.strip()
        try:
            parsed = datetime.fromisoformat(raw.replace("Z", "+00:00"))
            return _to_utc_datetime(parsed)
        except ValueError:
            try:
                parsed_date = date.fromisoformat(raw[:10])
                return _to_utc_datetime(parsed_date)
            except ValueError:
                return None
    return None


def _format_iso_date(value):
    dt = _to_utc_datetime(value)
    return dt.date().isoformat() if dt else ""


def _format_iso_datetime(value):
    dt = _to_utc_datetime(value)
    return dt.isoformat() if dt else ""


def _serialize_admin_user_row(user):
    return {
        "id": str(user["_id"]),
        "name": user.get("name", ""),
        "email": normalize_email(user.get("email", "")),
        "role": get_effective_role(user),
        "verified": bool(user.get("verified", False)),
        "isActive": user.get("is_active", True) is not False,
        "joinedDate": _format_iso_date(user.get("created_at")),
        "createdAt": _format_iso_datetime(user.get("created_at")),
        "lastLoginAt": _format_iso_datetime(user.get("last_login_at")),
    }


def _serialize_admin_user_detail(user):
    base = _serialize_admin_user_row(user)
    base.update({
        "phone": user.get("phone", ""),
        "dateOfBirth": user.get("dateOfBirth", ""),
        "hasAvatar": bool(user.get("avatar")),
    })
    return base


def _serialize_audit_log(doc):
    ts = _to_utc_datetime(doc.get("timestamp"))
    timestamp_str = ts.strftime("%Y-%m-%d %H:%M") if ts else ""

    return {
        "id": str(doc.get("_id", "")),
        "timestamp": timestamp_str,
        "user": doc.get("user", "system"),
        "action": doc.get("action", ""),
        "ip": doc.get("ip", "unknown"),
        "status": doc.get("status", "Success"),
    }


def _find_analysis_collection():
    db = get_db()
    existing = set(db.list_collection_names())
    for name in ANALYSIS_COLLECTION_CANDIDATES:
        if name in existing:
            return db[name]
    return None


def _in_date_range(dt, start_dt, end_dt):
    if dt is None:
        return start_dt is None and end_dt is None
    if start_dt is not None and dt < start_dt:
        return False
    if end_dt is not None and dt > end_dt:
        return False
    return True


def _aggregate_analyses(analysis_col, start_dt=None, end_dt=None):
    by_severity = {"Low": 0, "Medium": 0, "High": 0, "Extreme": 0}
    by_category = defaultdict(int)
    by_language = defaultdict(int)
    daily = defaultdict(lambda: {"text": 0, "ocr": 0, "bullying": 0, "safe": 0})

    if analysis_col is None:
        return {
            "totalAnalyses": 0,
            "textAnalyses": 0,
            "ocrAnalyses": 0,
            "bullyingCount": 0,
            "safeCount": 0,
            "bySeverity": by_severity,
            "byCategory": {},
            "byLanguage": {},
            "dailyTrend": [],
            "hasServerRecords": False,
        }

    text_count = 0
    ocr_count = 0
    bullying_count = 0
    safe_count = 0

    for doc in analysis_col.find({}):
        record_dt = _to_utc_datetime(
            doc.get("created_at") or doc.get("timestamp")
        )
        if (start_dt or end_dt) and not _in_date_range(record_dt, start_dt, end_dt):
            continue

        analysis_type = str(doc.get("type", "text")).strip().lower()
        if analysis_type == "ocr":
            ocr_count += 1
        else:
            analysis_type = "text"
            text_count += 1

        is_bullying = bool(
            doc.get("isBullying", doc.get("is_bullying", False))
        )
        if is_bullying:
            bullying_count += 1
        else:
            safe_count += 1

        severity = str(doc.get("severity", "")).strip().title()
        if severity in by_severity:
            by_severity[severity] += 1

        category = str(doc.get("category", "")).strip()
        if category:
            by_category[category] += 1

        language = str(doc.get("language", "")).strip()
        if language:
            by_language[language] += 1

        if record_dt is not None:
            day_key = record_dt.date().isoformat()
            daily[day_key][analysis_type] += 1
            if is_bullying:
                daily[day_key]["bullying"] += 1
            else:
                daily[day_key]["safe"] += 1

    total = text_count + ocr_count
    daily_trend = [
        {"date": day, **counts}
        for day, counts in sorted(daily.items())
    ]

    return {
        "totalAnalyses": total,
        "textAnalyses": text_count,
        "ocrAnalyses": ocr_count,
        "bullyingCount": bullying_count,
        "safeCount": safe_count,
        "bySeverity": by_severity,
        "byCategory": dict(sorted(by_category.items())),
        "byLanguage": dict(sorted(by_language.items())),
        "dailyTrend": daily_trend,
        "hasServerRecords": total > 0,
    }


def _parse_int_param(raw_value, default, minimum, maximum):
    if raw_value is None or raw_value == "":
        return default, None
    try:
        parsed = int(raw_value)
    except (TypeError, ValueError):
        return None, "Invalid numeric query parameter"
    return max(minimum, min(maximum, parsed)), None


def _parse_date_range(request):
    raw_range = str(request.GET.get("range", "")).strip().lower()
    raw_start = str(request.GET.get("startDate", "")).strip()
    raw_end = str(request.GET.get("endDate", "")).strip()

    start_dt = None
    end_dt = None

    if raw_start:
        try:
            d = date.fromisoformat(raw_start)
            start_dt = datetime(d.year, d.month, d.day, 0, 0, 0, tzinfo=timezone.utc)
        except ValueError:
            return None, None, None, response("Invalid startDate. Use YYYY-MM-DD.", 400)

    if raw_end:
        try:
            d = date.fromisoformat(raw_end)
            end_dt = datetime(
                d.year, d.month, d.day, 23, 59, 59, 999999, tzinfo=timezone.utc
            )
        except ValueError:
            return None, None, None, response("Invalid endDate. Use YYYY-MM-DD.", 400)

    if start_dt and end_dt and start_dt > end_dt:
        return None, None, None, response("startDate cannot be after endDate.", 400)

    if not raw_start and not raw_end:
        effective_range = raw_range or "30d"
        today = datetime.now(timezone.utc).date()
        if effective_range == "7d":
            start_day = today - timedelta(days=6)
        elif effective_range == "30d":
            start_day = today - timedelta(days=29)
        elif effective_range == "90d":
            start_day = today - timedelta(days=89)
        elif effective_range == "all":
            start_day = None
        else:
            return None, None, None, response(
                "Invalid range. Allowed values: 7d, 30d, 90d, all.",
                400,
            )

        if start_day is not None:
            start_dt = datetime(
                start_day.year, start_day.month, start_day.day, 0, 0, 0, tzinfo=timezone.utc
            )
            end_dt = datetime(
                today.year, today.month, today.day, 23, 59, 59, 999999, tzinfo=timezone.utc
            )
    else:
        effective_range = "custom"

    return start_dt, end_dt, effective_range, None


def _compute_role_counts(users_list):
    counts = {"admin": 0, "moderator": 0, "user": 0}
    for u in users_list:
        role = get_effective_role(u)
        counts[role] = counts.get(role, 0) + 1
    return counts


def _require_authorized_admin_account(email, client_ip):
    """Validate authorized admin email and return the live active, verified admin user."""
    if not is_authorized_admin_email(email):
        record_audit_log(
            email,
            "Unauthorized Admin Access Attempt",
            status="Failed",
            ip=client_ip,
        )
        return None, response(
            "Admin access denied. Only the authorized administrator can access this endpoint.",
            403,
        )

    user = get_users().find_one({"email": email})
    if not user:
        record_audit_log(
            email,
            "Unauthorized Admin Access Attempt",
            status="Failed",
            ip=client_ip,
        )
        return None, response("Admin account not found", 404)

    if not user.get("verified", False):
        record_audit_log(
            email,
            "Unauthorized Admin Access Attempt",
            status="Failed",
            ip=client_ip,
        )
        return None, response(
            "Please verify your email before logging in",
            403,
        )

    if user.get("is_active", True) is False:
        record_audit_log(
            email,
            "Unauthorized Admin Access Attempt",
            status="Failed",
            ip=client_ip,
        )
        return None, response(
            "Your account has been deactivated. Please contact the administrator.",
            403,
        )

    if not is_authorized_admin_user(user):
        record_audit_log(
            email,
            "Unauthorized Admin Access Attempt",
            status="Failed",
            ip=client_ip,
        )
        return None, response(
            "Admin access denied. Only the authorized administrator can access this resource.",
            403,
        )

    return user, None


@csrf_exempt
def admin_login(request):
    """Authenticate the sole authorized administrator and issue an admin JWT."""
    method_error = require_post(request)
    if method_error:
        return method_error

    data = get_request_data(request)
    if data is None:
        return response("Invalid request data", 400)

    valid, error = validate_login_fields(data)
    if not valid:
        return response(error, 400)

    email = normalize_email(data["email"])
    password = data["password"]
    client_ip = get_client_ip(request)

    user, account_error = _require_authorized_admin_account(email, client_ip)
    if account_error:
        return account_error

    if not user.get("password_hash"):
        record_audit_log(
            email,
            "Admin Session Login",
            status="Failed",
            ip=client_ip,
        )
        return response(
            "Admin password is not configured. Set it via manage.py provision_admin or Forgot Password OTP.",
            401,
        )

    if not verify_password(
        password,
        user.get("password_hash", ""),
    ):
        record_audit_log(
            email,
            "Admin Session Login",
            status="Failed",
            ip=client_ip,
        )
        return response("Incorrect password", 401)

    now = datetime.now(timezone.utc)
    get_users().update_one(
        {"_id": user["_id"]},
        {"$set": {"last_login_at": now}},
    )

    token = create_jwt(user)

    record_audit_log(
        email,
        "Admin Session Login",
        status="Success",
        ip=client_ip,
    )

    return response(
        "Login successful",
        200,
        token=token,
        user=serialize_profile(user),
    )


@csrf_exempt
def admin_forgot_password(request):
    """Send a password reset OTP strictly to the sole authorized administrator email."""
    method_error = require_post(request)
    if method_error:
        return method_error

    data = get_request_data(request)
    if data is None:
        return response("Invalid request data", 400)

    email = normalize_email(data.get("email", ""))
    if not email:
        return response("Please fill out all fields", 400)

    if not is_valid_email(email):
        return response("Please enter a valid email address", 400)

    client_ip = get_client_ip(request)
    _, account_error = _require_authorized_admin_account(email, client_ip)
    if account_error:
        return account_error

    otp = generate_otp()
    reset_record = {
        "email": email,
        "otp_hash": hash_otp(otp),
        "expires_at": otp_expiry(),
        "attempts": 0,
        "verified": False,
        "scope": "admin",
        "created_at": datetime.now(timezone.utc),
    }

    get_password_resets().replace_one(
        {"email": email},
        reset_record,
        upsert=True,
    )

    try:
        send_otp_email(email, otp, "password_reset")
    except Exception as exc:
        get_password_resets().delete_one({"email": email})
        print("Admin password reset email error:", str(exc))
        return response(
            "Unable to send OTP email. Please try again.",
            500,
        )

    record_audit_log(
        email,
        "Admin Password Reset OTP Sent",
        status="Success",
        ip=client_ip,
    )

    return response(
        "Admin password reset OTP sent successfully",
        200,
        email=email,
    )


@csrf_exempt
def admin_verify_reset_otp(request):
    """Verify the 6-digit password reset OTP for the sole authorized administrator."""
    method_error = require_post(request)
    if method_error:
        return method_error

    data = get_request_data(request)
    if data is None:
        return response("Invalid request data", 400)

    email = normalize_email(data.get("email", ""))
    raw_otp = data.get("otp", "")
    otp = raw_otp.strip() if isinstance(raw_otp, str) else ""

    if not email or not otp:
        return response("Please fill out all fields", 400)

    client_ip = get_client_ip(request)
    _, account_error = _require_authorized_admin_account(email, client_ip)
    if account_error:
        return account_error

    if len(otp) != 6 or not otp.isdigit():
        return response("OTP must be 6 digits", 400)

    resets = get_password_resets()
    reset = resets.find_one({"email": email})

    if not reset or reset.get("scope") != "admin":
        return response(
            "Reset request not found. Please request OTP again.",
            404,
        )

    if is_expired(reset.get("expires_at")):
        resets.delete_one({"email": email})
        return response("OTP expired. Please request a new OTP.", 400)

    if reset.get("attempts", 0) >= settings.OTP_MAX_ATTEMPTS:
        resets.delete_one({"email": email})
        return response(
            "Too many incorrect attempts. Please request a new OTP.",
            429,
        )

    if not check_otp(otp, reset["otp_hash"]):
        resets.update_one(
            {"email": email},
            {"$inc": {"attempts": 1}},
        )
        return response("Incorrect OTP", 400)

    resets.update_one(
        {"email": email},
        {"$set": {"verified": True}},
    )

    record_audit_log(
        email,
        "Admin Password Reset OTP Verified",
        status="Success",
        ip=client_ip,
    )

    return response("OTP verified successfully", 200)


@csrf_exempt
def admin_reset_password(request):
    """Update the authorized administrator password after OTP verification."""
    method_error = require_post(request)
    if method_error:
        return method_error

    data = get_request_data(request)
    if data is None:
        return response("Invalid request data", 400)

    email = normalize_email(data.get("email", ""))
    password = data.get("password", "")
    confirm_password = data.get("confirmPassword", "")

    if (
        not email
        or not isinstance(password, str)
        or not isinstance(confirm_password, str)
        or not password
        or not confirm_password
    ):
        return response("Please fill out all fields", 400)

    client_ip = get_client_ip(request)
    user, account_error = _require_authorized_admin_account(email, client_ip)
    if account_error:
        return account_error

    valid_pw, pw_error = validate_password(password)
    if not valid_pw:
        return response(pw_error, 400)

    if password != confirm_password:
        return response("Passwords do not match", 400)

    resets = get_password_resets()
    reset = resets.find_one({"email": email})

    if (
        not reset
        or reset.get("scope") != "admin"
        or not reset.get("verified")
    ):
        return response("Please verify your OTP first", 403)

    if is_expired(reset.get("expires_at")):
        resets.delete_one({"email": email})
        return response(
            "OTP expired. Please request a new OTP.",
            400,
        )

    result = get_users().update_one(
        {"_id": user["_id"], "email": AUTHORIZED_ADMIN_EMAIL},
        {"$set": {"password_hash": hash_password(password)}},
    )

    resets.delete_one({"email": email})

    if result.matched_count == 0:
        return response("Admin account not found", 404)

    record_audit_log(
        email,
        "Admin Password Reset Completed",
        status="Success",
        ip=client_ip,
    )

    return response("Admin password reset successful", 200)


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
    """Return real MongoDB-backed Admin Dashboard statistics, recent registrations, and audit logs."""
    if request.method != "GET":
        return response("Method not allowed", 405)

    admin_user, auth_error = get_authenticated_admin(request)
    if auth_error:
        return auth_error

    recent_limit, limit_err = _parse_int_param(
        request.GET.get("recentLimit"), default=5, minimum=1, maximum=25
    )
    if limit_err:
        return response(limit_err, 400)

    all_users = list(
        get_users().find(
            {},
            {
                "_id": 1,
                "name": 1,
                "email": 1,
                "role": 1,
                "verified": 1,
                "is_active": 1,
                "created_at": 1,
                "last_login_at": 1,
            },
        )
    )

    users_by_role = _compute_role_counts(all_users)
    verified_users = sum(1 for u in all_users if bool(u.get("verified", False)))
    active_users = sum(1 for u in all_users if u.get("is_active", True) is not False)
    inactive_users = len(all_users) - active_users

    analysis_stats = _aggregate_analyses(_find_analysis_collection())

    sorted_recent = sorted(
        all_users,
        key=lambda u: _to_utc_datetime(u.get("created_at"))
        or datetime.min.replace(tzinfo=timezone.utc),
        reverse=True,
    )[:recent_limit]
    recent_registrations = [_serialize_admin_user_row(u) for u in sorted_recent]

    recent_logs = [
        _serialize_audit_log(doc)
        for doc in get_admin_audit_logs().find().sort("timestamp", -1).limit(25)
    ]

    return response(
        "Admin dashboard data fetched successfully",
        200,
        user=serialize_profile(admin_user),
        stats={
            "totalUsers": len(all_users),
            "verifiedUsers": verified_users,
            "activeUsers": active_users,
            "inactiveUsers": inactive_users,
            "totalTextAnalyses": analysis_stats["textAnalyses"],
            "totalOcrAnalyses": analysis_stats["ocrAnalyses"],
            "totalAnalyses": analysis_stats["totalAnalyses"],
            "hasServerAnalysisRecords": analysis_stats["hasServerRecords"],
            "usersByRole": users_by_role,
            "pendingRegistrations": get_pending_registrations().count_documents({}),
            "activePasswordResets": get_password_resets().count_documents({}),
        },
        recentRegistrations=recent_registrations,
        auditLogs=recent_logs,
    )


@csrf_exempt
def admin_users(request):
    """List users with pagination, search by name/email, and filtering by role/status."""
    if request.method != "GET":
        return response("Method not allowed", 405)

    _, auth_error = get_authenticated_admin(request)
    if auth_error:
        return auth_error

    page, page_err = _parse_int_param(
        request.GET.get("page"), default=1, minimum=1, maximum=10000
    )
    if page_err:
        return response("Invalid page parameter", 400)

    page_size, size_err = _parse_int_param(
        request.GET.get("pageSize") or request.GET.get("limit"),
        default=10,
        minimum=1,
        maximum=50,
    )
    if size_err:
        return response("Invalid pageSize parameter", 400)

    search = str(request.GET.get("search", "")).strip().lower()
    role_filter = str(request.GET.get("role", "all")).strip().lower()
    status_filter = str(request.GET.get("status", "all")).strip().lower()

    if role_filter not in ("all", "admin", "moderator", "user"):
        return response(
            "Invalid role filter. Allowed values: all, admin, moderator, user.",
            400,
        )

    if status_filter not in ("all", "active", "inactive"):
        return response(
            "Invalid status filter. Allowed values: all, active, inactive.",
            400,
        )

    all_users = list(
        get_users()
        .find(
            {},
            {
                "_id": 1,
                "name": 1,
                "email": 1,
                "role": 1,
                "verified": 1,
                "is_active": 1,
                "created_at": 1,
                "last_login_at": 1,
            },
        )
        .sort("created_at", -1)
    )

    filtered = []
    for u in all_users:
        row = _serialize_admin_user_row(u)
        if search:
            if (
                search not in row["name"].lower()
                and search not in row["email"].lower()
            ):
                continue
        if role_filter != "all" and row["role"] != role_filter:
            continue
        if status_filter == "active" and not row["isActive"]:
            continue
        if status_filter == "inactive" and row["isActive"]:
            continue
        filtered.append(row)

    total_items = len(filtered)
    total_pages = max(1, math.ceil(total_items / page_size))
    safe_page = min(page, total_pages)
    start_idx = (safe_page - 1) * page_size
    paginated_users = filtered[start_idx : start_idx + page_size]

    return response(
        "Users fetched successfully",
        200,
        users=paginated_users,
        pagination={
            "page": safe_page,
            "pageSize": page_size,
            "totalItems": total_items,
            "totalPages": total_pages,
            "hasNext": safe_page < total_pages,
            "hasPrev": safe_page > 1,
        },
    )


@csrf_exempt
def admin_user_detail(request, user_id):
    """Fetch individual user details and activity summary from MongoDB."""
    if request.method != "GET":
        return response("Method not allowed", 405)

    _, auth_error = get_authenticated_admin(request)
    if auth_error:
        return auth_error

    try:
        target_oid = ObjectId(user_id)
    except InvalidId:
        return response("Invalid user ID", 400)

    user = get_users().find_one(
        {"_id": target_oid},
        {"password_hash": 0},
    )
    if not user:
        return response("User account not found", 404)

    user_email = normalize_email(user.get("email", ""))
    user_logs = list(
        get_admin_audit_logs()
        .find({"user": user_email})
        .sort("timestamp", -1)
        .limit(10)
    )
    total_logins = get_admin_audit_logs().count_documents({
        "user": user_email,
        "action": {"$in": ["User Session Login", "Admin Session Login"]},
        "status": "Success",
    })
    failed_admin_attempts = get_admin_audit_logs().count_documents({
        "user": user_email,
        "action": "Unauthorized Admin Access Attempt",
    })
    has_pending_reset = (
        get_password_resets().find_one({"email": user_email}) is not None
    )

    text_count = 0
    ocr_count = 0
    analysis_col = _find_analysis_collection()
    if analysis_col is not None:
        for doc in analysis_col.find(
            {"$or": [{"user_id": str(user["_id"])}, {"email": user_email}]},
            {"type": 1},
        ):
            if str(doc.get("type", "text")).strip().lower() == "ocr":
                ocr_count += 1
            else:
                text_count += 1

    return response(
        "User details fetched successfully",
        200,
        user=_serialize_admin_user_detail(user),
        activity={
            "totalLogins": total_logins,
            "failedAdminAttempts": failed_admin_attempts,
            "hasPendingPasswordReset": has_pending_reset,
            "textAnalysesCount": text_count,
            "ocrAnalysesCount": ocr_count,
        },
        recentLogs=[_serialize_audit_log(doc) for doc in user_logs],
    )


@csrf_exempt
def update_user_role(request, user_id):
    """Allow the authorized admin to update non-admin roles between user/moderator."""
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


@csrf_exempt
def update_user_status(request, user_id):
    """Activate or deactivate a non-admin user account."""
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
    if data is None or not isinstance(data.get("isActive"), bool):
        return response("isActive boolean is required", 400)

    is_active = data["isActive"]

    target_user = get_users().find_one({"_id": target_oid})
    if not target_user:
        return response("User account not found", 404)

    target_email = normalize_email(target_user.get("email", ""))
    if (
        str(target_user["_id"]) == str(admin_user["_id"])
        or is_authorized_admin_email(target_email)
    ):
        return response("Authorized admin account status cannot be modified", 403)

    get_users().update_one(
        {"_id": target_oid},
        {"$set": {"is_active": is_active}},
    )

    updated = get_users().find_one({"_id": target_oid})
    state_label = "activated" if is_active else "deactivated"
    record_audit_log(
        admin_user.get("email", AUTHORIZED_ADMIN_EMAIL),
        f"Account {state_label}: {target_email}",
        status="Success",
        ip=get_client_ip(request),
    )

    return response(
        f"User account {state_label} successfully",
        200,
        user=_serialize_admin_user_row(updated),
    )


@csrf_exempt
def admin_reports(request):
    """Return real MongoDB-backed analysis statistics and user activity summaries with date filters."""
    if request.method != "GET":
        return response("Method not allowed", 405)

    _, auth_error = get_authenticated_admin(request)
    if auth_error:
        return auth_error

    start_dt, end_dt, effective_range, date_error = _parse_date_range(request)
    if date_error:
        return date_error

    all_users = list(
        get_users().find(
            {},
            {
                "_id": 1,
                "email": 1,
                "role": 1,
                "verified": 1,
                "is_active": 1,
                "created_at": 1,
                "last_login_at": 1,
            },
        )
    )

    registration_daily = defaultdict(int)
    new_registrations_in_period = 0
    active_users_in_period = 0

    for u in all_users:
        created_dt = _to_utc_datetime(u.get("created_at"))
        if _in_date_range(created_dt, start_dt, end_dt):
            new_registrations_in_period += 1
            if created_dt is not None:
                registration_daily[created_dt.date().isoformat()] += 1

        last_login_dt = _to_utc_datetime(u.get("last_login_at"))
        if last_login_dt is not None and _in_date_range(
            last_login_dt, start_dt, end_dt
        ):
            active_users_in_period += 1

    registration_trend = [
        {"date": day, "count": count}
        for day, count in sorted(registration_daily.items())
    ]

    log_query = {}
    if start_dt or end_dt:
        ts_filter = {}
        if start_dt:
            ts_filter["$gte"] = start_dt
        if end_dt:
            ts_filter["$lte"] = end_dt
        log_query["timestamp"] = ts_filter

    period_logs = list(
        get_admin_audit_logs().find(log_query).sort("timestamp", -1)
    )

    logins_in_period = sum(
        1
        for log in period_logs
        if log.get("action") in ("User Session Login", "Admin Session Login")
        and log.get("status") == "Success"
    )
    admin_logins_in_period = sum(
        1
        for log in period_logs
        if log.get("action") == "Admin Session Login"
        and log.get("status") == "Success"
    )
    failed_admin_attempts_in_period = sum(
        1
        for log in period_logs
        if log.get("action") == "Unauthorized Admin Access Attempt"
    )
    role_changes_in_period = sum(
        1
        for log in period_logs
        if str(log.get("action", "")).startswith("Updated role for ")
    )
    status_changes_in_period = sum(
        1
        for log in period_logs
        if str(log.get("action", "")).startswith("Account ")
    )

    analysis_stats = _aggregate_analyses(
        _find_analysis_collection(), start_dt=start_dt, end_dt=end_dt
    )

    return response(
        "Admin reports fetched successfully",
        200,
        filters={
            "range": effective_range,
            "startDate": start_dt.date().isoformat() if start_dt else None,
            "endDate": end_dt.date().isoformat() if end_dt else None,
        },
        analysisStats=analysis_stats,
        userActivitySummary={
            "totalRegisteredUsers": len(all_users),
            "newRegistrationsInPeriod": new_registrations_in_period,
            "verifiedUsers": sum(
                1 for u in all_users if bool(u.get("verified", False))
            ),
            "activeUsers": sum(
                1 for u in all_users if u.get("is_active", True) is not False
            ),
            "inactiveUsers": sum(
                1 for u in all_users if u.get("is_active", True) is False
            ),
            "usersByRole": _compute_role_counts(all_users),
            "activeUsersInPeriod": active_users_in_period,
            "loginsInPeriod": logins_in_period,
            "adminLoginsInPeriod": admin_logins_in_period,
            "failedAdminAttemptsInPeriod": failed_admin_attempts_in_period,
            "roleChangesInPeriod": role_changes_in_period,
            "statusChangesInPeriod": status_changes_in_period,
            "registrationTrend": registration_trend,
        },
        auditLogs=[_serialize_audit_log(doc) for doc in period_logs[:25]],
    )
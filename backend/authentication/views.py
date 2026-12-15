
import json
from datetime import date, datetime, timezone
import base64
import re

import jwt
from bson import ObjectId
from bson.errors import InvalidId

from django.conf import settings
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt

from pymongo.errors import DuplicateKeyError

from .mongo import (
    get_users,
    get_pending_registrations,
    get_password_resets,
    get_admin_audit_logs,
    get_analyses,
)
from .validators import (
    normalize_email,
    validate_register_fields,
    validate_login_fields,
    is_valid_email,
)
from .email_service import send_otp_email
from .utils import (
    generate_otp,
    hash_otp,
    check_otp,
    otp_expiry,
    is_expired,
    hash_password,
    verify_password,
    create_jwt,
    is_authorized_admin_email,
    is_authorized_admin_user,
    get_effective_role,
)


def response(message, status=200, **extra):
    return JsonResponse(
        {"message": message, **extra},
        status=status,
    )


def get_request_data(request):
    try:
        data = json.loads(request.body.decode("utf-8"))
        return data if isinstance(data, dict) else None
    except (json.JSONDecodeError, UnicodeDecodeError):
        return None


def require_post(request):
    if request.method != "POST":
        return response("Method not allowed", 405)
    return None


def get_client_ip(request):
    forwarded = request.headers.get("X-Forwarded-For", "")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.META.get("REMOTE_ADDR", "") or "unknown"


def record_audit_log(user_email, action, status="Success", ip="unknown"):
    try:
        get_admin_audit_logs().insert_one({
            "timestamp": datetime.now(timezone.utc),
            "user": normalize_email(user_email) or "anonymous",
            "action": action,
            "ip": ip or "unknown",
            "status": status,
        })
    except Exception:
        pass


def get_authenticated_user_and_payload(request):
    """Return the MongoDB user and decoded JWT payload for the supplied Bearer JWT."""
    auth_header = request.headers.get("Authorization", "")

    if not auth_header.startswith("Bearer "):
        return None, None, response("Authentication required", 401)

    token = auth_header.split(" ", 1)[1].strip()

    try:
        payload = jwt.decode(
            token,
            settings.JWT_SECRET,
            algorithms=[settings.JWT_ALGORITHM],
        )

        user_id = payload.get("user_id")
        if not user_id:
            return None, None, response("Invalid authentication token", 401)

        user = get_users().find_one({"_id": ObjectId(user_id)})
        if not user:
            return None, None, response("User account not found", 404)

        if user.get("is_active", True) is False:
            return None, None, response(
                "Your account has been deactivated. Please contact the administrator.",
                403,
            )

        return user, payload, None

    except (jwt.ExpiredSignatureError, jwt.InvalidTokenError, InvalidId):
        return None, None, response(
            "Invalid or expired token. Please login again.",
            401,
        )


def get_authenticated_user(request):
    """Return the MongoDB user belonging to the supplied Bearer JWT."""
    user, _, auth_error = get_authenticated_user_and_payload(request)
    return user, auth_error


def get_authenticated_admin(request):
    """Verify JWT, live user record, authorized admin email, and admin role."""
    user, payload, auth_error = get_authenticated_user_and_payload(request)
    if auth_error:
        return None, auth_error

    token_email = normalize_email((payload or {}).get("email", ""))
    token_role = str((payload or {}).get("role", "")).strip().lower()
    db_email = normalize_email(user.get("email", ""))

    is_valid_admin = (
        is_authorized_admin_user(user)
        and is_authorized_admin_email(token_email)
        and token_email == db_email
        and token_role == "admin"
    )

    if not is_valid_admin:
        record_audit_log(
            db_email or token_email,
            "Unauthorized Admin Access Attempt",
            status="Failed",
            ip=get_client_ip(request),
        )
        return None, response(
            "Admin access denied. Only the authorized administrator can access this resource.",
            403,
        )

    return user, None


def serialize_profile(user):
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
        "email": user.get("email", ""),
        "phone": user.get("phone", ""),
        "dateOfBirth": user.get("dateOfBirth", ""),
        "role": get_effective_role(user),
        "avatar": user.get("avatar", ""),
        "joinedDate": joined_date,
    }


def validate_avatar(avatar):
    """Validate a PNG, JPEG or WEBP Base64 data URL (max 2 MiB decoded)."""
    if avatar == "":
        return True, ""

    if not isinstance(avatar, str):
        return False, None

    match = re.fullmatch(
        r"data:image/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/]+={0,2})",
        avatar,
    )
    if not match:
        return False, None

    image_type = match.group(1)
    encoded_image = match.group(2)

    try:
        image_bytes = base64.b64decode(encoded_image, validate=True)
    except (ValueError, base64.binascii.Error):
        return False, None

    if not image_bytes or len(image_bytes) > 2 * 1024 * 1024:
        return False, None

    is_png = (
        image_type == "png"
        and image_bytes.startswith(b"\x89PNG\r\n\x1a\n")
    )
    is_jpeg = (
        image_type in ("jpeg", "jpg")
        and image_bytes.startswith(b"\xff\xd8\xff")
    )
    is_webp = (
        image_type == "webp"
        and len(image_bytes) >= 12
        and image_bytes.startswith(b"RIFF")
        and image_bytes[8:12] == b"WEBP"
    )

    if not (is_png or is_jpeg or is_webp):
        return False, None

    return True, avatar


@csrf_exempt
def profile(request):
    """GET the current user's profile or PATCH editable profile fields."""
    if request.method not in ("GET", "PATCH"):
        return response("Method not allowed", 405)

    user, auth_error = get_authenticated_user(request)
    if auth_error:
        return auth_error

    if request.method == "GET":
        return response(
            "Profile fetched successfully",
            user=serialize_profile(user),
        )

    data = get_request_data(request)
    if data is None:
        return response("Invalid request data", 400)

    if "role" in data:
        return response("Role cannot be changed", 403)

    if "verified" in data:
        return response("Verification status cannot be changed", 403)

    if "is_active" in data or "isActive" in data:
        return response("Account status cannot be changed", 403)

    if "email" in data:
        req_email = normalize_email(data.get("email", ""))
        if not req_email or not is_valid_email(req_email):
            return response("Please enter a valid email address", 400)
        if req_email != normalize_email(user.get("email", "")):
            return response("Email address cannot be changed", 400)

    name = data.get("name", user.get("name", ""))
    phone = data.get("phone", user.get("phone", ""))
    date_of_birth = data.get("dateOfBirth", user.get("dateOfBirth", ""))
    avatar = data.get("avatar", user.get("avatar", ""))

    if not isinstance(name, str) or not name.strip():
        return response("Please enter a valid name", 400)

    if len(name.strip()) > 100:
        return response("Name cannot exceed 100 characters", 400)

    if not isinstance(phone, str) or not phone.strip() or len(phone.strip()) > 20:
        return response("Please enter a valid phone number", 400)

    if not isinstance(date_of_birth, str) or not date_of_birth.strip():
        return response("Date of birth is required", 400)

    clean_dob = date_of_birth.strip()
    try:
        parsed_dob = date.fromisoformat(clean_dob)
    except ValueError:
        return response("Please enter a valid date of birth", 400)

    if parsed_dob > date.today():
        return response("Date of birth cannot be in the future", 400)

    valid_avatar, clean_avatar = validate_avatar(avatar)
    if not valid_avatar:
        return response(
            "Invalid image. Use PNG, JPG or WEBP up to 2MB.",
            400,
        )

    result = get_users().update_one(
        {"_id": user["_id"]},
        {
            "$set": {
                "name": name.strip(),
                "phone": phone.strip(),
                "dateOfBirth": parsed_dob.isoformat(),
                "avatar": clean_avatar,
            },
            "$unset": {
                "age": "",
            },
        },
    )

    if result.matched_count == 0:
        return response("User account not found", 404)

    updated_user = get_users().find_one({"_id": user["_id"]})
    if not updated_user:
        return response("User account not found", 404)

    return response(
        "Profile updated successfully",
        user=serialize_profile(updated_user),
    )


@csrf_exempt
def delete_account(request):
    """Permanently delete the authenticated user's account and personal records."""
    if request.method != "DELETE":
        return response("Method not allowed", 405)

    user, auth_error = get_authenticated_user(request)
    if auth_error:
        return auth_error

    if is_authorized_admin_email(user.get("email", "")):
        return response("Authorized admin account cannot be deleted", 403)

    raw_email = user.get("email", "")
    normalized_email = normalize_email(raw_email)
    user_emails = [e for e in {raw_email, normalized_email} if e]

    if user_emails:
        get_pending_registrations().delete_many(
            {"email": {"$in": user_emails}}
        )
        get_password_resets().delete_many(
            {"email": {"$in": user_emails}}
        )

    get_analyses().delete_many({
        "$or": [
            {"user_id": str(user["_id"])},
            {"user_id": {"$exists": False}, "email": {"$in": user_emails}},
        ]
    })

    result = get_users().delete_one({"_id": user["_id"]})
    if result.deleted_count == 0:
        return response("User account not found", 404)

    return response("Account deleted permanently", 200)


# --------------------------------------------------
# REGISTER
# --------------------------------------------------

@csrf_exempt
def register(request):
    method_error = require_post(request)
    if method_error:
        return method_error

    data = get_request_data(request)
    if data is None:
        return response("Invalid request data", 400)

    if "role" in data:
        return response("Role cannot be changed", 403)

    if "verified" in data:
        return response("Verification status cannot be changed", 403)

    if "is_active" in data or "isActive" in data:
        return response("Account status cannot be changed", 403)

    valid, error = validate_register_fields(data)
    if not valid:
        return response(error, 400)

    name = data["name"].strip()
    email = normalize_email(data["email"])
    password = data["password"]

    # Admin email is reserved.
    if is_authorized_admin_email(email) or email == settings.ADMIN_EMAIL:
        return response(
            "This email is reserved for admin",
            403,
        )

    users = get_users()

    # Prevent duplicate registration, regardless of name/password.
    if users.find_one({"email": email}):
        return response(
            "This email is already registered",
            409,
        )

    otp = generate_otp()

    pending = {
        "name": name,
        "email": email,
        "password_hash": hash_password(password),
        "otp_hash": hash_otp(otp),
        "expires_at": otp_expiry(),
        "attempts": 0,
        "created_at": datetime.now(timezone.utc),
    }

    get_pending_registrations().replace_one(
        {"email": email},
        pending,
        upsert=True,
    )

    try:
        send_otp_email(email, otp, "registration")

    except Exception as exc:
        get_pending_registrations().delete_one(
            {"email": email}
        )

        print("Registration email error:", str(exc))

        return response(
            "Unable to send OTP email. Please try again.",
            500,
        )

    return response(
        "Registration OTP sent successfully",
        200,
        email=email,
    )


# --------------------------------------------------
# VERIFY REGISTRATION OTP
# --------------------------------------------------

@csrf_exempt
def verify_register_otp(request):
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

    if is_authorized_admin_email(email) or email == settings.ADMIN_EMAIL:
        return response(
            "This email is reserved for admin",
            403,
        )

    if len(otp) != 6 or not otp.isdigit():
        return response("OTP must be 6 digits", 400)

    pending_collection = get_pending_registrations()
    pending = pending_collection.find_one(
        {"email": email}
    )

    if not pending:
        return response(
            "Registration not found. Please register again.",
            404,
        )

    if is_expired(pending.get("expires_at")):
        pending_collection.delete_one({"email": email})
        return response("OTP expired. Please register again.", 400)

    if pending.get("attempts", 0) >= settings.OTP_MAX_ATTEMPTS:
        pending_collection.delete_one({"email": email})
        return response(
            "Too many incorrect attempts. Please register again.",
            429,
        )

    if not check_otp(otp, pending["otp_hash"]):
        pending_collection.update_one(
            {"email": email},
            {"$inc": {"attempts": 1}},
        )
        return response("Incorrect OTP", 400)

    users = get_users()

    user = {
        "name": pending["name"],
        "email": email,
        "password_hash": pending["password_hash"],
        "role": "user",
        "phone": "",
        "dateOfBirth": "",
        "avatar": "",
        "verified": True,
        "is_active": True,
        "created_at": datetime.now(timezone.utc),
    }

    try:
        users.insert_one(user)

    except DuplicateKeyError:
        pending_collection.delete_one({"email": email})
        return response(
            "This email is already registered",
            409,
        )

    pending_collection.delete_one({"email": email})

    return response(
        "Email verified and registration successful",
        201,
    )


# --------------------------------------------------
# LOGIN
# --------------------------------------------------

@csrf_exempt
def login(request):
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

    user = get_users().find_one({"email": email})

    if not user:
        return response(
            "Account not found. Please register.",
            404,
        )

    if not user.get("verified", False):
        return response(
            "Please verify your email before logging in",
            403,
        )

    if user.get("is_active", True) is False:
        return response(
            "Your account has been deactivated. Please contact the administrator.",
            403,
        )

    if not user.get("password_hash") or not verify_password(
        password,
        user.get("password_hash", ""),
    ):
        return response("Incorrect password", 401)

    now = datetime.now(timezone.utc)
    get_users().update_one(
        {"_id": user["_id"]},
        {"$set": {"last_login_at": now}},
    )

    token = create_jwt(user)

    action_label = (
        "Admin Session Login"
        if is_authorized_admin_user(user)
        else "User Session Login"
    )
    record_audit_log(
        email,
        action_label,
        status="Success",
        ip=get_client_ip(request),
    )

    return response(
        "Login successful",
        200,
        token=token,
        user=serialize_profile(user),
    )


# --------------------------------------------------
# FORGOT PASSWORD - SEND OTP
# --------------------------------------------------

@csrf_exempt
def forgot_password(request):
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

    user = get_users().find_one({"email": email})

    if not user:
        return response("Account not found", 404)

    if not user.get("verified", False):
        return response(
            "Please verify your email before resetting password",
            403,
        )

    otp = generate_otp()

    reset_record = {
        "email": email,
        "otp_hash": hash_otp(otp),
        "expires_at": otp_expiry(),
        "attempts": 0,
        "verified": False,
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
        get_password_resets().delete_one(
            {"email": email}
        )

        print("Password reset email error:", str(exc))

        return response(
            "Unable to send OTP email. Please try again.",
            500,
        )

    return response(
        "Password reset OTP sent successfully",
        200,
        email=email,
    )


# --------------------------------------------------
# VERIFY FORGOT PASSWORD OTP
# --------------------------------------------------

@csrf_exempt
def verify_reset_otp(request):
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

    if len(otp) != 6 or not otp.isdigit():
        return response("OTP must be 6 digits", 400)

    resets = get_password_resets()
    reset = resets.find_one({"email": email})

    if not reset:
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

    return response("OTP verified successfully")


# --------------------------------------------------
# RESET PASSWORD
# --------------------------------------------------

@csrf_exempt
def reset_password(request):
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

    if len(password) < 6:
        return response(
            "Password must be at least 6 characters",
            400,
        )

    if password != confirm_password:
        return response("Passwords do not match", 400)

    resets = get_password_resets()
    reset = resets.find_one({"email": email})

    if not reset or not reset.get("verified"):
        return response(
            "Please verify your OTP first",
            403,
        )

    if is_expired(reset.get("expires_at")):
        resets.delete_one({"email": email})
        return response(
            "OTP expired. Please request a new OTP.",
            400,
        )

    result = get_users().update_one(
        {"email": email},
        {"$set": {"password_hash": hash_password(password)}},
    )

    if result.matched_count == 0:
        resets.delete_one({"email": email})
        return response("Account not found", 404)

    resets.delete_one({"email": email})

    return response("Password reset successful")

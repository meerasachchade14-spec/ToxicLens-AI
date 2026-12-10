from datetime import datetime, timezone
import re

from .mongo import (
    get_admin_audit_logs,
    get_pending_registrations,
    get_users,
)
from .utils import (
    AUTHORIZED_ADMIN_EMAIL,
    hash_password,
    is_authorized_admin_email,
)
from .validators import normalize_email


def revoke_unauthorized_admins():
    """Downgrade any non-authorized account holding an Admin role to 'user'."""
    users = get_users()
    revoked_emails = []

    for user in users.find({}, {"_id": 1, "email": 1, "role": 1}):
        role = str(user.get("role", "")).strip().lower()
        email = user.get("email", "")
        if role == "admin" and not is_authorized_admin_email(email):
            users.update_one(
                {"_id": user["_id"]},
                {"$set": {"role": "user"}},
            )
            revoked_emails.append(normalize_email(email) or str(user["_id"]))

    if revoked_emails:
        try:
            get_admin_audit_logs().insert_one({
                "timestamp": datetime.now(timezone.utc),
                "user": AUTHORIZED_ADMIN_EMAIL,
                "action": f"Revoked unauthorized admin role: {', '.join(revoked_emails)}",
                "ip": "system",
                "status": "Success",
            })
        except Exception:
            pass

    return revoked_emails


def provision_authorized_admin(
    password=None,
    name="ToxicLens Admin",
    reset_password=False,
):
    """
    Ensure the sole authorized admin account exists in MongoDB users with
    role='admin' and verified=True, without hardcoding any password.
    """
    revoked = revoke_unauthorized_admins()
    users = get_users()

    email_pattern = re.compile(
        rf"^\s*{re.escape(AUTHORIZED_ADMIN_EMAIL)}\s*$",
        re.IGNORECASE,
    )
    existing = users.find_one({"email": email_pattern})

    # Clean up any leftover registration attempts for the reserved admin email.
    get_pending_registrations().delete_many({"email": email_pattern})

    if password is not None:
        if not isinstance(password, str) or len(password) < 6:
            raise ValueError("Admin password must be at least 6 characters")

    if existing:
        update_fields = {
            "email": AUTHORIZED_ADMIN_EMAIL,
            "role": "admin",
            "verified": True,
            "is_active": True,
        }
        if not existing.get("name"):
            update_fields["name"] = name.strip() or "ToxicLens Admin"

        password_updated = False
        if password is not None and (
            reset_password or not existing.get("password_hash")
        ):
            update_fields["password_hash"] = hash_password(password)
            password_updated = True

        users.update_one({"_id": existing["_id"]}, {"$set": update_fields})
        action = "updated"
        has_password = bool(
            update_fields.get("password_hash") or existing.get("password_hash")
        )
    else:
        doc = {
            "name": name.strip() or "ToxicLens Admin",
            "email": AUTHORIZED_ADMIN_EMAIL,
            "password_hash": hash_password(password) if password else "",
            "role": "admin",
            "phone": "",
            "dateOfBirth": "",
            "avatar": "",
            "verified": True,
            "is_active": True,
            "created_at": datetime.now(timezone.utc),
        }
        users.insert_one(doc)
        action = "created"
        password_updated = bool(password)
        has_password = bool(password)

    return {
        "email": AUTHORIZED_ADMIN_EMAIL,
        "action": action,
        "password_updated": password_updated,
        "has_password": has_password,
        "revoked_unauthorized_admins": revoked,
    }

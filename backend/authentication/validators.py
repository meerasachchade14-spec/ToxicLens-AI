
import re


def normalize_email(email):
    if not isinstance(email, str):
        return ""
    return email.strip().lower()


def is_valid_email(email):
    if not isinstance(email, str):
        return False
    pattern = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"
    return bool(re.match(pattern, email))


def validate_password(password):
    if not isinstance(password, str) or len(password) < 6:
        return False, "Password must be at least 6 characters"

    return True, ""


def validate_register_fields(data):
    raw_name = data.get("name", "")
    raw_email = data.get("email", "")
    raw_password = data.get("password", "")
    agree_terms = data.get(
        "agreeTerms",
        data.get("agree_terms", False),
    )

    if (
        not isinstance(raw_name, str)
        or not isinstance(raw_email, str)
        or not isinstance(raw_password, str)
    ):
        return False, "Please fill out all fields"

    name = raw_name.strip()
    email = raw_email.strip()
    password = raw_password

    if not name or not email or not password:
        return False, "Please fill out all fields"

    if agree_terms is not True:
        return False, "You must agree to the Terms of Service"

    if not is_valid_email(email):
        return False, "Please enter a valid email address"

    if len(password) < 6:
        return False, "Password must be at least 6 characters"

    return True, ""


def validate_login_fields(data):
    raw_email = data.get("email", "")
    raw_password = data.get("password", "")

    if not isinstance(raw_email, str) or not isinstance(raw_password, str):
        return False, "Please fill out all fields"

    email = raw_email.strip()
    password = raw_password

    if not email or not password:
        return False, "Please fill out all fields"

    if not is_valid_email(email):
        return False, "Please enter a valid email address"

    return True, ""

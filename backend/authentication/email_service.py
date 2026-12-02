
import smtplib

from django.conf import settings
from django.core.mail import get_connection, send_mail


def _send_via_smtp(subject, message, from_email, recipient, **conn_overrides):
    with get_connection(fail_silently=False, **conn_overrides) as connection:
        return send_mail(
            subject,
            message,
            from_email,
            [recipient],
            fail_silently=False,
            connection=connection,
        )


def send_otp_email(email, otp, purpose):
    if not settings.EMAIL_HOST_USER or not settings.EMAIL_HOST_PASSWORD:
        raise ValueError("Gmail SMTP credentials are not configured in .env")

    from_email = settings.DEFAULT_FROM_EMAIL or settings.EMAIL_HOST_USER
    if not from_email:
        raise ValueError("DEFAULT_FROM_EMAIL is not configured in .env")

    if purpose == "registration":
        subject = "ToxicLens AI - Verify Your Email"
        message = (
            f"Hello,\n\n"
            f"Your ToxicLens AI registration verification code is:\n\n"
            f"{otp}\n\n"
            f"This OTP is valid for "
            f"{settings.OTP_EXPIRY_MINUTES} minutes.\n\n"
            f"If you did not request this code, ignore this email.\n\n"
            f"Regards,\nToxicLens AI Team"
        )

    elif purpose == "password_reset":
        subject = "ToxicLens AI - Password Reset OTP"
        message = (
            f"Hello,\n\n"
            f"Your password reset verification code is:\n\n"
            f"{otp}\n\n"
            f"This OTP is valid for "
            f"{settings.OTP_EXPIRY_MINUTES} minutes.\n\n"
            f"If you did not request a password reset, ignore this email.\n\n"
            f"Regards,\nToxicLens AI Team"
        )

    else:
        raise ValueError("Invalid email purpose")

    try:
        result = _send_via_smtp(subject, message, from_email, email)
    except (smtplib.SMTPServerDisconnected, TimeoutError, OSError):
        # Retry once using the alternate Gmail TLS transport if the socket dropped.
        if settings.EMAIL_PORT == 465 and settings.EMAIL_USE_SSL:
            fallback = {"port": 587, "use_tls": True, "use_ssl": False}
        else:
            fallback = {"port": 465, "use_tls": False, "use_ssl": True}
        result = _send_via_smtp(
            subject, message, from_email, email, **fallback
        )

    if result != 1:
        raise RuntimeError("SMTP server did not accept the email message")

    return True

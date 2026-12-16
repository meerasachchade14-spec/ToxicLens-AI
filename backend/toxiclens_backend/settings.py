
import os
from pathlib import Path
from django.core.exceptions import ImproperlyConfigured
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
ENV_PATH = BASE_DIR / ".env"
load_dotenv(dotenv_path=ENV_PATH, override=False)

SECRET_KEY = os.getenv("DJANGO_SECRET_KEY", "development-only-secret")
DEBUG = os.getenv("DEBUG", "True").lower() == "true"

ALLOWED_HOSTS = [
    host.strip()
    for host in os.getenv("ALLOWED_HOSTS", "localhost,127.0.0.1").split(",")
    if host.strip()
]

INSTALLED_APPS = [
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "corsheaders",
    "authentication",
    "admin_panel",
    "detection",
]

MIDDLEWARE = [
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.common.CommonMiddleware",
]

ROOT_URLCONF = "toxiclens_backend.urls"

TEMPLATES = []

WSGI_APPLICATION = "toxiclens_backend.wsgi.application"

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": BASE_DIR / "django_internal.sqlite3",
    }
}

CORS_ALLOWED_ORIGINS = [
    origin.strip()
    for origin in os.getenv(
        "CORS_ALLOWED_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173",
    ).split(",")
    if origin.strip()
]

CORS_ALLOW_CREDENTIALS = (
    os.getenv("CORS_ALLOW_CREDENTIALS", "False").lower() == "true"
)
CSRF_TRUSTED_ORIGINS = list(CORS_ALLOWED_ORIGINS)

# HTTP & Cookie Security Headers
SECURE_CONTENT_TYPE_NOSNIFF = True
X_FRAME_OPTIONS = "DENY"
REFERRER_POLICY = "strict-origin-when-cross-origin"
SESSION_COOKIE_HTTPONLY = True
SECURE_SSL_REDIRECT = os.getenv("SECURE_SSL_REDIRECT", "False").lower() == "true"
SESSION_COOKIE_SECURE = os.getenv("SESSION_COOKIE_SECURE", "False").lower() == "true"
CSRF_COOKIE_SECURE = os.getenv("CSRF_COOKIE_SECURE", "False").lower() == "true"

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# Gmail SMTP
EMAIL_BACKEND = "django.core.mail.backends.smtp.EmailBackend"
EMAIL_HOST = "smtp.gmail.com"
EMAIL_PORT = 465
EMAIL_USE_TLS = False
EMAIL_USE_SSL = True
EMAIL_TIMEOUT = 30

EMAIL_HOST_USER = os.getenv("EMAIL_HOST_USER", "").strip()
EMAIL_HOST_PASSWORD = os.getenv("EMAIL_HOST_PASSWORD", "").strip()

DEFAULT_FROM_EMAIL = (
    os.getenv("DEFAULT_FROM_EMAIL", "").strip() or EMAIL_HOST_USER
)

# MongoDB
MONGO_URI = os.getenv("MONGO_URI", "mongodb://localhost:27017").strip()
MONGO_DATABASE = os.getenv("MONGO_DATABASE", "toxiclens_ai").strip()

# Authentication
AUTHORIZED_ADMIN_EMAIL = "meera.ldrp.7@gmail.com"
ADMIN_EMAIL = AUTHORIZED_ADMIN_EMAIL

JWT_SECRET = os.getenv("JWT_SECRET", SECRET_KEY)
JWT_ALGORITHM = "HS256"
JWT_EXPIRY_MINUTES = 60

if not DEBUG:
    if SECRET_KEY == "development-only-secret" or len(SECRET_KEY.encode("utf-8")) < 32:
        raise ImproperlyConfigured(
            "Production startup blocked: set a strong DJANGO_SECRET_KEY (>= 32 bytes) when DEBUG=False."
        )
    if len(JWT_SECRET.encode("utf-8")) < 32:
        raise ImproperlyConfigured(
            "Production startup blocked: JWT_SECRET must be at least 32 bytes for HS256 when DEBUG=False."
        )

OTP_EXPIRY_MINUTES = 5
OTP_MAX_ATTEMPTS = 5

# Allow profile Base64 image JSON requests and 5MB OCR image uploads cleanly in memory.
DATA_UPLOAD_MAX_MEMORY_SIZE = 6 * 1024 * 1024
FILE_UPLOAD_MAX_MEMORY_SIZE = 6 * 1024 * 1024
OCR_MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024

# AI/ML Toxicity Classification Model
TOXICLENS_MODEL_NAME = os.getenv(
    "TOXICLENS_MODEL_NAME",
    "unitary/toxic-bert",
).strip()
TOXICLENS_MULTILINGUAL_MODEL_NAME = os.getenv(
    "TOXICLENS_MULTILINGUAL_MODEL_NAME",
    "darelphilip/hinglish-toxicity-classifier",
).strip()
TOXICLENS_MULTILINGUAL_FALLBACK_MODEL_NAME = os.getenv(
    "TOXICLENS_MULTILINGUAL_FALLBACK_MODEL_NAME",
    "",
).strip()
TOXICLENS_MODEL_DEVICE = os.getenv("TOXICLENS_MODEL_DEVICE", "").strip() or None
TOXICLENS_MODEL_MAX_LENGTH = int(
    os.getenv("TOXICLENS_MODEL_MAX_LENGTH", "256")
)
TOXICLENS_TOXICITY_THRESHOLD = float(
    os.getenv("TOXICLENS_TOXICITY_THRESHOLD", "0.50")
)
TOXICLENS_CATEGORY_THRESHOLD = float(
    os.getenv("TOXICLENS_CATEGORY_THRESHOLD", "0.50")
)
TOXICLENS_LOCAL_FILES_ONLY = (
    os.getenv("TOXICLENS_LOCAL_FILES_ONLY", "False").lower() == "true"
)

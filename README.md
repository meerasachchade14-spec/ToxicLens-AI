# ToxicLens AI — Cyberbullying & Multilingual Toxicity Detection Platform

ToxicLens AI is a full-stack NLP and OCR toxicity detection platform built with React, TypeScript, Tailwind CSS, Django, MongoDB, PyTorch, Hugging Face Transformers, and RapidOCR. It supports real-time text analysis and screenshot text extraction across **English**, **Hindi (Devanagari)**, and **Romanized Hinglish**, with user-scoped history, PDF reporting, and a role-gated administrative portal.

---

## Features

- **Text Toxicity Detection:** Multi-label transformer classification producing toxicity probability (`toxicityScore`), confidence, severity (`Low`, `Medium`, `High`, `Extreme`), category tags (`Harassment`, `Threat`, `Insult`, `Profanity`, `Identity-Based Hate`, or `Non-Toxic`), per-head scores, and explainable decision summaries.
- **OCR Screenshot Detection:** Validated PNG/JPG/JPEG uploads (max 5 MB, max 25M pixels, magic-byte & Pillow verification) extracted in-memory via RapidOCR (`rapidocr-onnxruntime`) and routed through the same NLP + ML classification pipeline. Blank/textless images return cleanly without saving bogus history records.
- **Multilingual Language-Routed ML Pipeline:** Auto-detects English, Devanagari Hindi, and Romanized Hinglish while preserving negations, context, and emojis, routing English to `unitary/toxic-bert` and Hindi/Hinglish to `darelphilip/hinglish-toxicity-classifier`.
- **Detection History & Actions:** User-isolated paginated history stored in MongoDB (`analyses`), searchable and filterable by severity, category, language, search text, and record ID; bookmark/save toggling without duplicate rows, CSV export, and per-record PDF download from both Text Detection and the History Details modal.
- **Reports Hub:** User-scoped toxicity analytics snapshot, language distribution, on-demand Weekly/Monthly PDF report downloads, and persistent schedule preference saving (`users.reportSchedule`).
- **Authentication & Role-Gated Admin Portal:** JWT (HS256, 60-minute expiry), OTP email registration/password recovery via Gmail SMTP, profile management with validated PNG/JPEG/WEBP avatars, and strict single-admin portal analytics & user moderation.

---

## Tech Stack

- **Frontend (`frontend/`):** React 19, TypeScript 6, Vite 8, Tailwind CSS v4, Lucide Icons.
- **Backend (`backend/`):** Python 3, Django (`>=5.1,<6.0`), PyMongo (`>=4.10`), PyJWT (`>=2.9`), django-cors-headers (`>=4.6`), python-dotenv (`>=1.0`).
- **AI / ML & OCR:** PyTorch (`>=2.10`, tested on `2.15.0+cpu`), Hugging Face Transformers (`>=5.0`, tested on `5.27.1`), SentencePiece (`>=0.2`), Protobuf (`>=4.25`), Pillow (`>=10.0`), RapidOCR ONNX Runtime (`>=1.2`).
- **Database:** MongoDB (`users`, `analyses`, `pending_registrations`, `password_resets`, `admin_audit_logs` collections) + Django internal SQLite DB for Django's test/session internals.

---

## Architecture Overview

```text
React + TypeScript Frontend (Vite :5173)
   │  Authorization: Bearer <JWT>
   ▼
Django REST Endpoints (:8000)
   ├── /api/auth/*       ──► Auth, OTP SMTP, JWT issuance, Profile
   ├── /api/detection/*  ──► Preprocessing ─► Language Router
   │                           ├── English ──────────► unitary/toxic-bert (+ calibration)
   │                           └── Hindi / Hinglish ─► darelphilip/hinglish-toxicity-classifier
   │                                                      ▲
   │                         OCR Upload ─► RapidOCR ──────┘
   │                         Results & Reports ──► MongoDB (analyses, users) + PDF generator
   └── /api/admin/*      ──► Admin verification, user management, date-filtered MongoDB stats
```

- **Strict Multilingual Error Policy:** If the multilingual model fails to load for Hindi or Hinglish inputs and `TOXICLENS_MULTILINGUAL_FALLBACK_MODEL_NAME` is empty, the API returns HTTP `503` rather than silently downgrading to English-only `unitary/toxic-bert`.

---

## Project Structure

```text
ToxicLens-AI/
├── .gitignore
├── README.md
├── backend/
│   ├── .env.example                 # Environment variable template (also legacy ".env .example")
│   ├── manage.py
│   ├── requirements.txt
│   ├── toxiclens_backend/           # Django settings & root URL routing
│   ├── authentication/              # Mongo client, JWT utils, validators, auth & profile views
│   ├── detection/                   # NLP preprocessing, dual-model loader, OCR, inference, history & PDF reports
│   └── admin_panel/                 # Admin auth & MongoDB analytics views
└── frontend/
    ├── package.json
    ├── eslint.config.js
    ├── vite.config.ts
    └── src/
        ├── App.tsx                  # View router & auth guards
        ├── assets/hero.png          # Landing hero illustration
        ├── context/                 # AppContext & ThemeContext
        ├── components/              # Navbar, Sidebar, SplashScreen, GlassCard, Charts, Toast
        └── pages/                   # LandingPage, AuthPages, DashboardHome, TextDetection,
                                     # OcrDetection, History, Reports, Profile, Settings,
                                     # AdminDashboard, AdminPortal
```

> **Note:** No UI screenshot gallery directory exists in the repository; the only image asset checked in is `frontend/src/assets/hero.png`.

---

## Setup & Installation

### Prerequisites

- Python 3.12+ (tested on Python 3.14)
- Node.js 20+ and `npm`
- Running MongoDB instance (default `mongodb://localhost:27017`)
- ~3 GB free disk space for Hugging Face model caches and `>= 4 GB` RAM (see Hardware Requirements)

### 1. Backend Setup

```powershell
cd backend
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
```

Edit `backend/.env` with real values for `DJANGO_SECRET_KEY`, `JWT_SECRET` (at least 32 characters), `MONGO_URI`, `MONGO_DATABASE`, `ADMIN_EMAIL`, and Gmail SMTP credentials (`EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`).

Start the Django server:

```powershell
python manage.py runserver 127.0.0.1:8000
```

### 2. Frontend Setup

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` in your browser. Optionally set `VITE_API_URL` in `frontend/.env` if the backend runs on a different origin (defaults to `http://127.0.0.1:8000`).

### 3. Production Notes

- Set `DEBUG=False`, strong `>= 32`-byte random strings for `DJANGO_SECRET_KEY` and `JWT_SECRET` (startup raises `ImproperlyConfigured` otherwise when `DEBUG=False`), production `ALLOWED_HOSTS`, production `CORS_ALLOWED_ORIGINS`, and HTTPS flags (`SECURE_SSL_REDIRECT=True`, `SESSION_COOKIE_SECURE=True`, `CSRF_COOKIE_SECURE=True`).
- Pre-populate Hugging Face caches for `unitary/toxic-bert` and `darelphilip/hinglish-toxicity-classifier` if deploying with `TOXICLENS_LOCAL_FILES_ONLY=True`.

---

## API Endpoints

### Authentication (`/api/auth/`)
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/auth/register/` | Register user and send registration OTP |
| `POST` | `/api/auth/verify-register-otp/` | Verify registration OTP and activate account |
| `POST` | `/api/auth/login/` | Authenticate user and issue HS256 JWT |
| `POST` | `/api/auth/forgot-password/` | Initiate password reset OTP email |
| `POST` | `/api/auth/verify-reset-otp/` | Verify password reset OTP |
| `POST` | `/api/auth/reset-password/` | Reset password after OTP verification |
| `GET`, `PATCH` | `/api/auth/profile/` | Fetch or update authenticated user profile |
| `DELETE`, `POST` | `/api/auth/delete-account/` | Delete non-admin user account |

### Detection, History & Reports (`/api/detection/`) — Requires `Authorization: Bearer <token>`
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/detection/status/` | Pipeline status, loaded models, and OCR readiness |
| `POST` | `/api/detection/preprocess/` | Run NLP preprocessing without model inference |
| `POST` | `/api/detection/analyze/` | Classify text (`text`, optional `language`) and persist to MongoDB |
| `POST` | `/api/detection/ocr/` | Extract text via RapidOCR (`image`) and classify if non-empty |
| `GET`, `DELETE` | `/api/detection/history/` | List paginated/filtered user scans or purge user history |
| `GET`, `PATCH`, `DELETE` | `/api/detection/history/<record_id>/` | Fetch, bookmark (`isSaved`), or delete a single user record |
| `GET`, `PATCH` | `/api/detection/reports/` | Fetch user analytics snapshot or save report schedule preference |
| `GET` | `/api/detection/reports/pdf/` | Download PDF report (`?type=weekly|monthly` or `?recordId=<id>`) |

### Admin Portal (`/api/admin/`)
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/admin/login/` | Authorized admin login |
| `POST` | `/api/admin/forgot-password/` | Admin password reset OTP request |
| `POST` | `/api/admin/verify-reset-otp/` | Verify admin reset OTP |
| `POST` | `/api/admin/reset-password/` | Complete admin password reset |
| `GET` | `/api/admin/verify/` | Verify admin JWT and permissions |
| `GET` | `/api/admin/dashboard/` | Platform metrics, audit logs, recent registrations |
| `GET` | `/api/admin/users/` | Paginated, searchable, filterable user directory |
| `GET` | `/api/admin/users/<user_id>/` | Individual user detail |
| `PATCH` | `/api/admin/users/<user_id>/role/` | Update user role (non-admin accounts) |
| `PATCH` | `/api/admin/users/<user_id>/status/` | Activate or deactivate user account |
| `GET` | `/api/admin/reports/` | Date-filtered platform analytics |

---

## ML Models, Measured Evaluation Metrics & Hardware Requirements

### Models Used
- **English Primary Classifier:** `unitary/toxic-bert` (6 Jigsaw toxicity heads: `toxic`, `severe_toxic`, `obscene`, `threat`, `insult`, `identity_hate`).
- **Hindi / Hinglish Classifier:** `darelphilip/hinglish-toxicity-classifier` (7-head `XLMRobertaForSequenceClassification`: `profanity_vulgarity`, `targeted_abuse_harassment`, `discriminatory_hate_speech`, `caste`, `communal_religious`, `regional_xenophobic`, `misogyny_gender`), mapped into ToxicLens categories. Also used as an uncorroborated profanity/idiom cross-check on English inputs lacking targeted attack sub-labels.
- **Evaluated & Rejected Candidate:** `unitary/multilingual-toxic-xlm-roberta` (single-label only, dropped overall accuracy on the 54-sample validation set to `77.78%` with false positives on safe Hinglish and English idioms).
- **OCR Engine:** `rapidocr-onnxruntime` (ONNX Runtime).

### Measured Evaluation Results (CPU-Only Labeled Validation Benchmark)

| Dataset | Baseline (`unitary/toxic-bert`) | Upgraded Language-Routed Pipeline |
| :--- | :--- | :--- |
| **Phase 7 Validation Set (`n=54`)** | Acc `79.63%`, Prec `89.47%`, Rec `65.38%`, F1 `75.56%` (`TP=17, TN=26, FP=2, FN=9`) | **Acc `92.59%`, Prec `100.0%`, Rec `84.62%`, F1 `91.67%`** (`TP=22, TN=28, FP=0, FN=4`) |
| **Combined Set (`n=68`: 54 + 14 Hindi/Hinglish)** | Acc `73.53%`, Prec `89.47%`, Rec `51.52%`, F1 `65.38%` (`TP=17, TN=33, FP=2, FN=16`) | **Acc `92.65%`, Prec `100.0%`, Rec `84.85%`, F1 `91.80%`** (`TP=28, TN=35, FP=0, FN=5`) |

Per-slice upgraded metrics on the 68-sample benchmark:
- **English (`n=34`, standard/short/long/emoji):** Acc `100.0%`, Prec `100.0%`, Rec `100.0%`, F1 `100.0%`
- **Hinglish (`n=16`):** Acc `100.0%`, Prec `100.0%`, Rec `100.0%`, F1 `100.0%`
- **Hindi (`n=8`):** Acc `87.50%`, Prec `100.0%`, Rec `75.0%`, F1 `85.71%`
- **Ambiguous English (`n=10`):** Acc `60.0%` (`TN=6, FP=0, FN=4`)

### Resource Footprint & Latency (Measured on `torch 2.15.0+cpu`)
- **Disk Cache Footprint:** `417.91 MB` (`unitary/toxic-bert`) + `2492.7 MB` (`darelphilip/hinglish-toxicity-classifier`) = **`2910.61 MB`** total local Hugging Face cache.
- **Process RAM (WorkingSetSize):** Baseline Django/Python `230.9 MB` → `+toxic-bert` `788.1 MB` → both models loaded concurrently `1080.1 MB` (peak `1578.8 MB`). Recommend **`>= 4 GB` RAM** for backend worker + RapidOCR.
- **Cold Load Time (Offline Cache):** `~20.7s` (`toxic-bert`), `~10.5s` (`hinglish-toxicity-classifier`).
- **Warm CPU Inference Latency:** `63.8–71.4 ms/request` average over repeated English/Hindi/Hinglish API calls (`100–128 ms/sample` batch benchmark). No GPU required.

---

## Known Limitations

1. **Automated Report Email Dispatch Not Implemented:** Saving a schedule in Reports Hub persists preferences in MongoDB (`users.reportSchedule`, `deliveryMode: "preference_saved"`), without a background worker (e.g., Celery/cron) to send recurring scheduled emails; PDFs are downloaded on demand.
2. **Covert Sarcasm & Implicit Threats:** Polite-worded sarcasm without explicit hostility cues and Devanagari physical threats without explicit slurs remain known model false-negative cases (`4/10` ambiguous English sarcastic/coded samples and `1/8` Hindi threat sample).
3. **Devanagari OCR Limitation:** Default RapidOCR ONNX models (`PP-OCR`) recognize English and Romanized Hinglish screenshots reliably, but returned `hasText=False` on an un-tuned Devanagari (`Nirmala UI`) PNG probe.
4. **Session & Deployment Scope:** JWTs are stored in browser `localStorage` with a 60-minute expiry and no `/api/auth/refresh/` endpoint; live interactive browser E2E automation was canceled prior to completion during verification, and no remote production deployment was executed.

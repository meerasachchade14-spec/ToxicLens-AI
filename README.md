# 🛡️ ToxicLens AI
### AI-Based Cyberbullying & Multilingual Toxicity Detection Platform

ToxicLens AI is an AI-powered full-stack platform designed to identify cyberbullying and toxic content across English, Hindi, and Romanized Hinglish. It combines Natural Language Processing (NLP), Machine Learning, and Optical Character Recognition (OCR) to analyze text and screenshot-based content, classify different forms of toxicity, and provide severity-based insights. The platform also includes detection history, reports, analytics, and an admin portal to support a more comprehensive content analysis experience.

## 🚀 Features

- **Multilingual Toxicity Detection:** Detects toxic content across English, Hindi, and Hinglish.
- **Multi-Label Classification:** Identifies harassment, threats, insults, profanity, identity-based hate, and non-toxic content.
- **Severity Analysis:** Classifies detected content into Low, Medium, High, and Extreme severity levels.
- **OCR-Based Detection:** Extracts text from uploaded screenshots and analyzes it for toxicity.
- **Detection History:** Stores, searches, filters, and bookmarks previous analysis records.
- **Reports & Analytics:** Provides user analytics, CSV exports, and downloadable PDF reports.
- **Authentication:** Secure JWT-based authentication with OTP verification and password recovery.
- **Admin Portal:** Role-based administration with user management and audit logs.

## 🛠️ Technology Stack

| Category | Technologies |
|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS v4 |
| Backend | Python, Django, Django REST Framework |
| Database | MongoDB, PyMongo |
| AI/ML | PyTorch, Hugging Face Transformers, NLP |
| OCR | RapidOCR, ONNX Runtime |
| Authentication | JWT, OTP Verification |
| Other Tools | Git, GitHub, VS Code |

## 🧠 AI/ML Models & Techniques

- **English:** `unitary/toxic-bert` for multi-label toxicity classification.
- **Hindi & Hinglish:** `darelphilip/hinglish-toxicity-classifier` for multilingual toxicity detection.
- **OCR:** RapidOCR extracts text from uploaded screenshots before passing it through the detection pipeline.
- **NLP Processing:** Language routing, text preprocessing, classification, confidence scoring, and severity mapping.

## ⚙️ AI/ML Workflow

- **Step 1:** User submits text or uploads a screenshot.
- **Step 2:** OCR extracts text from the uploaded image, if applicable.
- **Step 3:** NLP preprocessing prepares the extracted or entered text.
- **Step 4:** Language detection routes the input to the appropriate model.
- **Step 5:** The selected model performs toxicity classification.
- **Step 6:** Results are mapped into categories, confidence scores, and severity levels.
- **Step 7:** Analysis results are saved and displayed in the user's history and reports.

## 🏗️ System Architecture

```text
             React + TypeScript
                     |
                     v
               Django REST API
                     |
          +----------+----------+
          |                     |
          v                     v
     Text Analysis         OCR Processing
          |                     |
          |                 RapidOCR
          |                     |
          +----------+----------+
                     |
                     v
              NLP Preprocessing
                     |
                     v
              Language Router
                     |
          +----------+----------+
          |                     |
          v                     v
      Toxic-BERT        Hinglish Toxicity
       (English)        Classifier (Hindi/
                         Hinglish)
          |                     |
          +----------+----------+
                     |
                     v
          Classification Results
                     |
          +----------+----------+
          |                     |
          v                     v
       MongoDB             PDF Reports
```

## 📂 Project Structure

```text
ToxicLens-AI/
│
├── backend/
│   ├── toxiclens_backend/
│   ├── authentication/
│   ├── detection/
│   ├── admin_panel/
│   ├── manage.py
│   └── requirements.txt
│
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── context/
│   │   ├── pages/
│   │   ├── assets/
│   │   └── App.tsx
│   ├── package.json
│   └── vite.config.ts
│
└── README.md
```

## 💻 Installation & Setup

### Prerequisites

- Python 3.12+
- Node.js 20+
- MongoDB
- Git

### 1. Clone the Repository

```bash
git clone https://github.com/meerasachchade14-spec/ToxicLens-AI.git
cd ToxicLens-AI
```

### 2. Backend Setup

```bash
cd backend

python -m venv venv
.\venv\Scripts\Activate.ps1

pip install -r requirements.txt
copy .env.example .env
```

Configure the required environment variables in the `.env` file, including Django secret key, JWT secret, MongoDB connection, admin email, and email credentials.

Start the backend:

```bash
python manage.py runserver 127.0.0.1:8000
```

### 3. Frontend Setup

Open another terminal:

```bash
cd frontend

npm install
npm run dev
```

Open the application:

```text
http://localhost:5173
```

## 🔮 Future Scope

- Improve detection of sarcasm, indirect harassment, and context-dependent toxic language.
- Enhance OCR support for Hindi text written in Devanagari script.
- Introduce automated scheduled email delivery for reports.
- Expand multilingual support to additional regional languages.
- Improve model performance using larger and more diverse datasets.
- Explore real-time toxicity monitoring and advanced analytics.
- Implement production deployment with improved scalability and monitoring.

## 👩‍💻 Developed By

**Meera Sachchade**

Final-Year Computer Engineering Student | AI/ML & Full-Stack Development Enthusiast

This project was developed as a personal initiative driven by my interest in Artificial Intelligence, Machine Learning, Natural Language Processing, and Full-Stack Development. I wanted to explore how these technologies could be combined to address a real-world problem like cyberbullying and multilingual online toxicity.

Building ToxicLens AI gave me practical experience in integrating pretrained NLP models, developing a multilingual detection pipeline, implementing OCR-based analysis, and building a complete full-stack application.

For project-related queries, please create an issue in the repository.

⭐ If you find this project interesting, consider giving the repository a star!
